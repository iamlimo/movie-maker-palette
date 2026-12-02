import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { Search, Users as UsersIcon, UserPlus, Shield, ShieldCheck, Crown, MoreHorizontal, Calendar, Mail, Phone, Ban, CheckCircle, Trash2, Eye, Wallet as WalletIcon, Download, Headphones, TrendingUp, Calculator } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatNaira } from '@/lib/priceUtils';
import { CreateUserModal } from '@/components/admin/CreateUserModal';
import { DeleteUserDialog } from '@/components/admin/DeleteUserDialog';
import { UserDetailModal } from '@/components/admin/UserDetailModal';
import { Link } from 'react-router-dom';
import { useRole } from '@/hooks/useRole';
import { ROLE_LABELS, type AppRole } from '@/lib/rbac';
import { writeAuditLog } from '@/lib/auditLog';

// Helper function to convert kobo to naira
const koboToNaira = (kobo: number): number => {
  return kobo / 100;
};

interface UserProfile {
  id: string;
  user_id: string;
  name: string;
  email: string;
  created_at: string;
  country?: string;
  phone_number?: string;
  status?: string;
}

interface UserWallet {
  user_id: string;
  balance: number;
}

interface UserWithRole extends UserProfile {
  role: AppRole;
  wallet_balance: number;
}

const ASSIGNABLE_ROLES: AppRole[] = ['user', 'creator', 'support', 'sales', 'accounting', 'admin', 'super_admin'];

const chunkArray = <T,>(items: T[], chunkSize: number): T[][] => {
  const chunks: T[][] = [];

  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }

  return chunks;
};

// Page size to use when fetching large result sets from Supabase (PostgREST default limit is 1000)
const FETCH_PAGE_SIZE = 1000;
export default function Users() {
  const [users, setUsers] = useState<UserWithRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [jumpToPage, setJumpToPage] = useState('1');
  const [totalUsers, setTotalUsers] = useState(0);
  const [selectedUser, setSelectedUser] = useState<UserWithRole | null>(null);
  const [newRole, setNewRole] = useState<AppRole>('user');
  const [showRoleDialog, setShowRoleDialog] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserWithRole | null>(null);
  const [updating, setUpdating] = useState(false);
  const [metrics, setMetrics] = useState({
    total: 0,
    superAdmins: 0,
    admins: 0,
    regularUsers: 0,
  });
  const { toast } = useToast();
  const { canDo, isSuperAdmin } = useRole();
  const canManageRoles = canDo('manage-roles');

  const fetchAllUsersForExport = async (): Promise<UserWithRole[]> => {
    // Fetch all profiles by paging in batches to avoid PostgREST default limits
    const allProfiles: UserProfile[] = [];
    let offset = 0;
    while (true) {
      const { data: page, error: pageError } = await supabase
        .from('profiles')
        .select('id, user_id, name, email, created_at, country, phone_number, status')
        .order('created_at', { ascending: false })
        .range(offset, offset + FETCH_PAGE_SIZE - 1);

      if (pageError) throw pageError;

      if (page && page.length) {
        allProfiles.push(...page as UserProfile[]);
      }

      if (!page || page.length < FETCH_PAGE_SIZE) break;
      offset += FETCH_PAGE_SIZE;
    }

    const profileUserIds = allProfiles.map(profile => profile.user_id);
    const roleMap = new Map<string, AppRole>();
    const walletMap = new Map<string, number>();

    if (profileUserIds.length > 0) {
      const userIdChunks = chunkArray(profileUserIds, 100);

      await Promise.all(
        userIdChunks.map(async (userIdChunk) => {
          const { data: rolesData, error: rolesError } = await supabase
            .from('user_roles')
            .select('user_id, role')
            .in('user_id', userIdChunk);

          if (rolesError) throw rolesError;

          (rolesData ?? []).forEach((roleRow) => {
            roleMap.set(roleRow.user_id, roleRow.role as AppRole);
          });
        })
      );

      await Promise.all(
        userIdChunks.map(async (userIdChunk) => {
          const { data: walletsData, error: walletsError } = await supabase
            .from('wallets')
            .select('user_id, balance')
            .in('user_id', userIdChunk);

          if (walletsError) {
            console.warn('Warning fetching wallets for export:', walletsError);
            return;
          }

          (walletsData ?? []).forEach((wallet) => {
            walletMap.set(wallet.user_id, wallet.balance);
          });
        })
      );
    }

    return (allProfiles ?? []).map(profile => ({
      ...profile,
      role: roleMap.get(profile.user_id) ?? 'user',
      wallet_balance: walletMap.get(profile.user_id) ?? 0,
    }));
  };

  const exportUsers = async (format: 'csv' | 'xlsx') => {
    try {
      const dataToExport = await fetchAllUsersForExport();

      if (dataToExport.length === 0) {
        toast({ variant: "destructive", title: "No data", description: "No users to export." });
        return;
      }

      const headers = ['Name', 'Email', 'Role', 'Status', 'Country', 'Phone', 'Wallet Balance (₦)', 'Join Date'];
      const rows = dataToExport.map(u => [
        u.name,
        u.email,
        u.role.replace('_', ' '),
        u.status || 'active',
        u.country || '',
        u.phone_number || '',
        koboToNaira(u.wallet_balance),
        new Date(u.created_at).toLocaleDateString(),
      ]);

      if (format === 'csv') {
        const csvCell = (value: unknown) => {
          const text = value === null || value === undefined ? '' : String(value);
          const safeText = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
          return `"${safeText.replace(/"/g, '""')}"`;
        };
        const csvContent = [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `users_export_${new Date().toISOString().split('T')[0]}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      } else {
        // Simple XLSX via XML spreadsheet format
        const xmlRows = rows.map(r =>
          `<Row>${r.map(c => `<Cell><Data ss:Type="String">${String(c).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</Data></Cell>`).join('')}</Row>`
        ).join('');
        const xmlHeader = `<Row>${headers.map(h => `<Cell><Data ss:Type="String">${h}</Data></Cell>`).join('')}</Row>`;
        const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Users"><Table>${xmlHeader}${xmlRows}</Table></Worksheet></Workbook>`;
        const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `users_export_${new Date().toISOString().split('T')[0]}.xls`;
        link.click();
        URL.revokeObjectURL(url);
      }

      toast({ title: "Export Complete", description: `Users exported as ${format.toUpperCase()} successfully.` });
    } catch (error) {
      console.error('Error exporting users:', error);
      toast({
        variant: 'destructive',
        title: 'Export Failed',
        description: 'Unable to export all users from the database. Please try again.'
      });
    }
  };

  const fetchUserMetrics = async () => {
    try {
      // Get exact total count without fetching rows (head:true returns only count)
      const { count } = await supabase.from('profiles').select('id', { head: true, count: 'exact' });

      // Fetch all user_roles in pages to compute role breakdown reliably
      const allRoles: { user_id: string; role: AppRole }[] = [];
      let offset = 0;
      while (true) {
        const { data: rolesPage, error: rolesError } = await supabase
          .from('user_roles')
          .select('user_id, role')
          .range(offset, offset + FETCH_PAGE_SIZE - 1);

        if (rolesError) throw rolesError;

        if (rolesPage && rolesPage.length) {
          allRoles.push(...rolesPage as { user_id: string; role: AppRole }[]);
        }

        if (!rolesPage || rolesPage.length < FETCH_PAGE_SIZE) break;
        offset += FETCH_PAGE_SIZE;
      }

      const roleByUserId = new Map<string, AppRole>();
      allRoles.forEach((roleRow) => {
        roleByUserId.set(roleRow.user_id, roleRow.role as AppRole);
      });

      const nextMetrics = {
        total: count ?? 0,
        superAdmins: 0,
        admins: 0,
        regularUsers: 0,
      };

      // Only iterate user_roles (allRoles) to compute role counts, falling back to total-count for regular users
      allRoles.forEach((r) => {
        if (r.role === 'super_admin') nextMetrics.superAdmins += 1;
        else if (r.role === 'admin') nextMetrics.admins += 1;
        else nextMetrics.regularUsers += 1;
      });

      // It's possible some users have no explicit user_roles row; account for them as regular users
      const usersWithRoleCount = allRoles.length;
      if ((nextMetrics.total ?? 0) > usersWithRoleCount) {
        nextMetrics.regularUsers += (nextMetrics.total ?? 0) - usersWithRoleCount;
      }

      setMetrics(nextMetrics);
    } catch (error) {
      console.error('Error fetching user metrics:', error);
    }
  };

  const fetchUsers = async (pageToLoad = currentPage) => {
    try {
      setLoading(true);

      const startIndex = (pageToLoad - 1) * pageSize;
      const endIndex = startIndex + pageSize - 1;

      let profilesQuery = supabase
        .from('profiles')
        .select('id, user_id, name, email, created_at, country, phone_number, status', { count: 'exact' })
        .order('created_at', { ascending: false });

      if (searchTerm.trim()) {
        const term = searchTerm.trim();
        profilesQuery = profilesQuery.or(`name.ilike.%${term}%,email.ilike.%${term}%,phone_number.ilike.%${term}%`);
      }

      if (statusFilter !== 'all') {
        profilesQuery = profilesQuery.eq('status', statusFilter);
      }

      if (roleFilter !== 'all') {
        const allowedRole = roleFilter as AppRole;
        const { data: roleMatches, error: roleError } = await supabase
          .from('user_roles')
          .select('user_id')
          .eq('role', allowedRole);

        if (roleError) throw roleError;

        const matchingUserIds = roleMatches?.map(item => item.user_id) ?? [];

        if (matchingUserIds.length === 0) {
          setUsers([]);
          setTotalUsers(0);
          setLoading(false);
          return;
        }

        profilesQuery = profilesQuery.in('user_id', matchingUserIds);
      }

      const { data: profiles, error: profilesError, count } = await profilesQuery.range(startIndex, endIndex);

      if (profilesError) throw profilesError;

      const profileUserIds = (profiles ?? []).map(profile => profile.user_id);

      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id, role')
        .in('user_id', profileUserIds.length ? profileUserIds : ['__no_users__']);

      if (rolesError) throw rolesError;

      const { data: wallets, error: walletsError } = await supabase
        .from('wallets')
        .select('user_id, balance')
        .in('user_id', profileUserIds.length ? profileUserIds : ['__no_users__']);

      if (walletsError) {
        console.warn('Warning fetching wallets:', walletsError);
      }

      const walletMap = new Map<string, number>();
      wallets?.forEach(wallet => {
        walletMap.set(wallet.user_id, wallet.balance);
      });

      const usersWithRoles: UserWithRole[] = (profiles ?? []).map(profile => {
        const userRole = roles?.find(role => role.user_id === profile.user_id);
        const walletBalance = walletMap.get(profile.user_id) || 0;

        return {
          ...profile,
          role: userRole?.role || 'user',
          wallet_balance: walletBalance
        };
      });

      setUsers(usersWithRoles);
      setTotalUsers(count ?? usersWithRoles.length);
    } catch (error) {
      console.error('Error fetching users:', error);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to load users. Please try again."
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchUserMetrics();
    void fetchUsers(currentPage);
  }, [currentPage, pageSize, searchTerm, roleFilter, statusFilter]);

  useEffect(() => {
    setJumpToPage(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    if (currentPage > 1 && (totalUsers === 0 || currentPage > Math.ceil(totalUsers / pageSize))) {
      setCurrentPage(1);
    }
  }, [totalUsers, pageSize, currentPage]);

  const totalPages = Math.max(1, Math.ceil(totalUsers / pageSize));
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1);

  const jumpToPageNumber = () => {
    const nextPage = Number(jumpToPage);
    if (!Number.isInteger(nextPage)) {
      setJumpToPage(String(currentPage));
      return;
    }

    const safePage = Math.min(Math.max(1, nextPage), totalPages);
    setCurrentPage(safePage);
  };

  const handleSuspend = async (user: UserWithRole) => {
    try {
      const { data, error } = await supabase.functions.invoke('admin-user-management', {
        body: { action: 'suspend', user_id: user.user_id }
      });

      if (error) throw error;

      if (data?.success) {
        toast({
          title: "User Suspended",
          description: `${user.name} has been suspended`
        });
        await fetchUserMetrics();
        await fetchUsers();
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to suspend user"
      });
    }
  };

  const handleActivate = async (user: UserWithRole) => {
    try {
      const { data, error } = await supabase.functions.invoke('admin-user-management', {
        body: { action: 'activate', user_id: user.user_id }
      });

      if (error) throw error;

      if (data?.success) {
        toast({
          title: "User Activated",
          description: `${user.name} has been activated`
        });
        await fetchUserMetrics();
        await fetchUsers();
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to activate user"
      });
    }
  };

  const handleRoleChange = async () => {
    if (!selectedUser) return;

    try {
      setUpdating(true);

      const rolePayload = {
        _user_id: selectedUser.user_id,
        _role: newRole as 'accounting' | 'admin' | 'creator' | 'sales' | 'super_admin' | 'support' | 'user',
      };

      const { data: rpcData, error: rpcError } = await supabase.rpc('update_user_role', rolePayload);

      if (rpcError) {
        const message = rpcError.message ?? '';
        if (!/duplicate key|user_roles_user_id_role_key/i.test(message)) {
          throw rpcError;
        }
      }

      const rpcSucceeded = rpcData && typeof rpcData === 'object' && 'success' in rpcData && rpcData.success;

      if (!rpcSucceeded) {
        const { error: upsertError } = await supabase.from('user_roles').upsert(
          { user_id: selectedUser.user_id, role: newRole as AppRole },
          { onConflict: 'user_id,role' }
        );

        if (upsertError) throw upsertError;
      }

      toast({
        title: "Success",
        description: `User role updated to ${newRole} successfully.`
      });

      void writeAuditLog({
        action: 'user_role.updated',
        resource_type: 'user_roles',
        resource_id: selectedUser.user_id,
        metadata: {
          target_user_id: selectedUser.user_id,
          target_email: selectedUser.email,
          previous_role: selectedUser.role,
          new_role: newRole,
        },
      });

      setUsers(prev => prev.map(user =>
        user.user_id === selectedUser.user_id
          ? { ...user, role: newRole }
          : user
      ));

      setShowRoleDialog(false);
      setSelectedUser(null);

      await fetchUserMetrics();
      await fetchUsers();
    } catch (error: any) {
      console.error('Error updating user role:', error);
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to update user role. Please try again."
      });
    } finally {
      setUpdating(false);
    }
  };

  const openRoleDialog = (user: UserWithRole) => {
    setSelectedUser(user);
    setNewRole(user.role);
    setShowRoleDialog(true);
  };

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'super_admin':
        return <Crown className="h-4 w-4" />;
      case 'admin':
        return <ShieldCheck className="h-4 w-4" />;
      case 'creator':
        return <Shield className="h-4 w-4" />;
      case 'support':
        return <Headphones className="h-4 w-4" />;
      case 'sales':
        return <TrendingUp className="h-4 w-4" />;
      case 'accounting':
        return <Calculator className="h-4 w-4" />;
      default:
        return <Shield className="h-4 w-4" />;
    }
  };

  const getRoleBadge = (role: string) => {
    const roleStyles: Record<string, string> = {
      super_admin: 'bg-gradient-to-r from-primary/20 to-accent/20 text-primary border-primary/20',
      admin: 'bg-gradient-to-r from-accent/20 to-primary/20 text-accent border-accent/20',
      creator: 'bg-violet-500/15 text-violet-500 border-violet-500/20',
      support: 'bg-blue-500/15 text-blue-500 border-blue-500/20',
      sales: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/20',
      accounting: 'bg-amber-500/15 text-amber-500 border-amber-500/20',
    };
    return (
      <Badge variant="secondary" className={cn('flex items-center gap-1', roleStyles[role])}>
        {getRoleIcon(role)}
        {(ROLE_LABELS[role as AppRole] ?? role).toUpperCase()}
      </Badge>
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-12 bg-muted/20 rounded-xl w-1/3 animate-pulse"></div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="animate-pulse border-0 shadow-card bg-card/50">
              <CardHeader>
                <div className="h-5 bg-muted/30 rounded w-1/2"></div>
                <div className="h-8 bg-muted/30 rounded w-3/4"></div>
              </CardHeader>
            </Card>
          ))}
        </div>
        <Card className="border-0 shadow-card bg-card/50">
          <CardHeader>
            <div className="h-6 bg-muted/30 rounded w-1/4"></div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-16 bg-muted/20 rounded"></div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
            User Management
          </h1>
          <p className="text-muted-foreground">
            Manage user accounts, roles, and permissions
          </p>
        </div>
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => exportUsers('csv')}>
                Export as CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportUsers('xlsx')}>
                Export as Excel
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button 
            onClick={() => setShowCreateModal(true)}
            className="bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90"
          >
            <UserPlus className="h-4 w-4 mr-2" />
            Create User
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-0 shadow-card bg-card/50 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Users</CardTitle>
              <div className="text-3xl font-bold text-foreground">{metrics.total}</div>
            </div>
            <div className="p-3 rounded-xl bg-primary/10">
              <UsersIcon className="h-6 w-6 text-primary" />
            </div>
          </CardHeader>
        </Card>

        <Card className="border-0 shadow-card bg-card/50 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm font-medium text-muted-foreground">Super Admins</CardTitle>
              <div className="text-3xl font-bold text-foreground">{metrics.superAdmins}</div>
            </div>
            <div className="p-3 rounded-xl bg-gradient-to-r from-primary/20 to-accent/20">
              <Crown className="h-6 w-6 text-primary" />
            </div>
          </CardHeader>
        </Card>

        <Card className="border-0 shadow-card bg-card/50 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm font-medium text-muted-foreground">Admins</CardTitle>
              <div className="text-3xl font-bold text-foreground">{metrics.admins}</div>
            </div>
            <div className="p-3 rounded-xl bg-accent/10">
              <ShieldCheck className="h-6 w-6 text-accent" />
            </div>
          </CardHeader>
        </Card>

        <Card className="border-0 shadow-card bg-card/50 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm font-medium text-muted-foreground">Regular Users</CardTitle>
              <div className="text-3xl font-bold text-foreground">{metrics.regularUsers}</div>
            </div>
            <div className="p-3 rounded-xl bg-muted/10">
              <Shield className="h-6 w-6 text-muted-foreground" />
            </div>
          </CardHeader>
        </Card>
      </div>

      {/* Filters and Search */}
      <Card className="border-0 shadow-card bg-card/50 backdrop-blur-sm">
        <CardHeader>
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
            <div>
              <CardTitle className="text-xl font-semibold">Users Directory</CardTitle>
              <CardDescription>Search and manage user accounts</CardDescription>
            </div>
            <div className="flex gap-4 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-80">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={pageSize.toString()} onValueChange={(value) => setPageSize(Number(value))}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 / page</SelectItem>
                  <SelectItem value="20">20 / page</SelectItem>
                  <SelectItem value="50">50 / page</SelectItem>
                </SelectContent>
              </Select>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Filter by role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="creator">Creator</SelectItem>
                  <SelectItem value="support">Support</SelectItem>
                  <SelectItem value="sales">Sales</SelectItem>
                  <SelectItem value="accounting">Accounting</SelectItem>
                  <SelectItem value="user">User</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/5">
                  <TableHead>User</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Country</TableHead>
                  <TableHead>Wallet Balance</TableHead>
                  <TableHead>Join Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id} className="hover:bg-muted/5">
                    <TableCell>
                      <div 
                        className="flex items-center space-x-3 cursor-pointer hover:text-primary"
                        onClick={() => {
                          setSelectedUser(user);
                          setShowDetailModal(true);
                        }}
                      >
                        <div className="w-10 h-10 rounded-full bg-gradient-to-r from-primary/20 to-accent/20 flex items-center justify-center">
                          <span className="text-sm font-medium text-primary">
                            {user.name.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <div className="font-medium">{user.name}</div>
                          <div className="text-sm text-muted-foreground flex items-center gap-1">
                            <Mail className="h-3 w-3" />
                            {user.email}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {getRoleBadge(user.role)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={user.status === 'suspended' ? 'destructive' : 'default'}>
                        {user.status === 'suspended' ? (
                          <><Ban className="h-3 w-3 mr-1" /> Suspended</>
                        ) : (
                          <><CheckCircle className="h-3 w-3 mr-1" /> Active</>
                        )}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {user.phone_number ? (
                        <a
                          href={`tel:${user.phone_number}`}
                          className="text-sm flex items-center gap-1 hover:text-primary"
                        >
                          <Phone className="h-3 w-3" />
                          {user.phone_number}
                        </a>
                      ) : (
                        <span className="text-sm text-muted-foreground">Not provided</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        {user.country || 'Not specified'}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {formatNaira(user.wallet_balance)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(user.created_at).toLocaleDateString()}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => {
                            setSelectedUser(user);
                            setShowDetailModal(true);
                          }}>
                            <Eye className="h-4 w-4 mr-2" />
                            View Details
                          </DropdownMenuItem>
                          {canManageRoles && (
                            <DropdownMenuItem onClick={() => openRoleDialog(user)}>
                              <Shield className="h-4 w-4 mr-2" />
                              Change Role
                            </DropdownMenuItem>
                          )}
                          <Link to={`/admin/wallets?user=${user.user_id}`}>
                            <DropdownMenuItem>
                              <WalletIcon className="h-4 w-4 mr-2" />
                              Manage Wallet
                            </DropdownMenuItem>
                          </Link>
                          <DropdownMenuSeparator />
                          {user.status !== 'suspended' ? (
                            <DropdownMenuItem 
                              className="text-orange-600"
                              onClick={() => handleSuspend(user)}
                            >
                              <Ban className="h-4 w-4 mr-2" />
                              Suspend User
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem 
                              className="text-green-600"
                              onClick={() => handleActivate(user)}
                            >
                              <CheckCircle className="h-4 w-4 mr-2" />
                              Activate User
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem 
                            className="text-destructive"
                            onClick={() => {
                              setUserToDelete(user);
                              setShowDeleteDialog(true);
                            }}
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete User
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          
          {users.length === 0 && (
            <div className="text-center py-12">
              <UsersIcon className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium text-muted-foreground mb-2">No users found</h3>
              <p className="text-sm text-muted-foreground">
                {searchTerm || roleFilter !== 'all' || statusFilter !== 'all'
                  ? 'Try adjusting your search or filter criteria.'
                  : 'No users have been registered yet.'
                }
              </p>
            </div>
          )}

          {totalUsers > 0 && (
            <div className="flex flex-col gap-4 mt-6 pt-4 border-t">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-sm text-muted-foreground">
                  Showing {Math.min((currentPage - 1) * pageSize + 1, totalUsers)} to {' '}
                  {Math.min(currentPage * pageSize, totalUsers)} of {totalUsers}
                </div>

                <div className="flex items-center gap-2 flex-wrap justify-end">
                  <div className="flex items-center gap-1 rounded-md border bg-background px-2 py-1">
                    <label className="text-xs text-muted-foreground">Per page</label>
                    <Select value={pageSize.toString()} onValueChange={(value) => setPageSize(Number(value))}>
                      <SelectTrigger className="h-8 w-20 border-0 bg-transparent shadow-none focus:ring-0 px-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10">10</SelectItem>
                        <SelectItem value="20">20</SelectItem>
                        <SelectItem value="50">50</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={currentPage === 1 || loading}
                  >
                    Previous
                  </Button>

                  <div className="flex items-center gap-1 flex-wrap justify-center">
                    {pageNumbers.map((pageNumber) => (
                      <Button
                        key={pageNumber}
                        variant={pageNumber === currentPage ? 'default' : 'outline'}
                        size="sm"
                        className="h-8 w-8 p-0"
                        onClick={() => setCurrentPage(pageNumber)}
                        disabled={loading}
                      >
                        {pageNumber}
                      </Button>
                    ))}
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                    disabled={currentPage === totalPages || loading}
                  >
                    Next
                  </Button>

                  <div className="flex items-center gap-2 rounded-md border bg-background px-2 py-1">
                    <label className="text-xs text-muted-foreground">Page</label>
                    <Input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={jumpToPage}
                      onChange={(event) => setJumpToPage(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          jumpToPageNumber();
                        }
                      }}
                      className="h-8 w-16 px-2 text-center"
                    />
                    <Button variant="secondary" size="sm" onClick={jumpToPageNumber} disabled={loading}>
                      Go
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Role Change Dialog */}
      <AlertDialog open={showRoleDialog} onOpenChange={setShowRoleDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change User Role</AlertDialogTitle>
            <AlertDialogDescription>
              You are about to change the role for <strong>{selectedUser?.name}</strong> ({selectedUser?.email}).
              This action will immediately update their permissions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          
          <div className="py-4 space-y-2">
            <label className="text-sm font-medium mb-2 block">Select New Role:</label>
            <Select value={newRole} onValueChange={(value: AppRole) => setNewRole(value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSIGNABLE_ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    <div className="flex items-center gap-2">
                      {getRoleIcon(r)}
                      {ROLE_LABELS[r]}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {newRole === 'super_admin' && 'Full access to all admin features and settings.'}
              {newRole === 'admin' && 'Manages content, users, and operations.'}
              {newRole === 'creator' && 'Grants creator access for content publishing and management.'}
              {newRole === 'support' && 'Handles tickets, jobs, and user assistance.'}
              {newRole === 'sales' && 'Manages marketing, sections, banners, and referral codes.'}
              {newRole === 'accounting' && 'Manages payments, payouts, refunds, and wallets.'}
              {newRole === 'user' && 'Standard customer account.'}
            </p>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={updating}>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleRoleChange}
              disabled={updating || newRole === selectedUser?.role}
              className="bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90"
            >
              {updating ? 'Updating...' : 'Update Role'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create User Modal */}
      <CreateUserModal 
        open={showCreateModal}
        onOpenChange={setShowCreateModal}
        onUserCreated={fetchUsers}
      />

      {/* Delete User Dialog */}
      <DeleteUserDialog 
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        user={userToDelete}
        onUserDeleted={fetchUsers}
      />

      {/* User Detail Modal */}
      <UserDetailModal 
        open={showDetailModal}
        onOpenChange={setShowDetailModal}
        user={selectedUser as any}
      />
    </div>
  );
}