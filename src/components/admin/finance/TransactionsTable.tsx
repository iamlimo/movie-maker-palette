import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { 
  Search, 
  Download, 
  RefreshCw, 
  Eye, 
  RotateCcw,
  Filter,
  MoreHorizontal
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { formatNaira } from '@/lib/priceUtils';
import { TransactionDetails } from './TransactionDetails';

interface Payment {
  id: string;
  user_id: string;
  amount: number;
  currency: string;
  purpose: string;
  enhanced_status: string;
  provider: string;
  provider_reference: string;
  created_at: string;
  metadata: any;
  user_name?: string;
  user_email?: string;
  user_phone?: string;
}

export const TransactionsTable = () => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [purposeFilter, setPurposeFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const itemsPerPage = 20;
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const fetchPayments = async () => {
    setIsLoading(true);
    try {
      // If a searchTerm exists, perform a broader search that includes profiles
      let paymentsData: any[] = [];
      let count: number | null = 0;

      if (searchTerm) {
        // Search payments by provider_reference or id
        const { data: byRef } = await supabase
          .from('payments')
          .select('*')
          .order('created_at', { ascending: false })
          .or(`provider_reference.ilike.%${searchTerm}%,id.ilike.%${searchTerm}%`);

        // Search profiles by name, email, or phone to find matching user_ids
        const { data: matchingProfiles } = await supabase
          .from('profiles')
          .select('user_id')
          .or(`name.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%,phone_number.ilike.%${searchTerm}%`);

        const userIdsFromProfiles = (matchingProfiles || []).map((p: any) => p.user_id).filter(Boolean);

        // Fetch payments for those user ids
        let byUser: any[] = [];
        if (userIdsFromProfiles.length > 0) {
          const { data } = await supabase
            .from('payments')
            .select('*')
            .in('user_id', userIdsFromProfiles)
            .order('created_at', { ascending: false });
          byUser = data || [];
        }

        // Combine and dedupe
        const combined = [...(byRef || []), ...byUser];
        const mapById: Record<string, any> = {};
        combined.forEach((p: any) => { mapById[p.id] = p; });
        paymentsData = Object.values(mapById).sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        // client-side count
        count = paymentsData.length;
      } else {
        let query = supabase
          .from('payments')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false });

        // Apply filters
        if (statusFilter !== 'all') {
          query = query.eq('enhanced_status', statusFilter as any);
        }
        
        if (purposeFilter !== 'all') {
          query = query.eq('purpose', purposeFilter);
        }

        // Apply pagination
        const from = (currentPage - 1) * itemsPerPage;
        const to = from + itemsPerPage - 1;
        query = query.range(from, to);

        const res = await query;
        // @ts-ignore
        paymentsData = res.data || [];
        // @ts-ignore
        count = res.count ?? paymentsData.length;
      }

      if (!paymentsData) {
        toast({ title: "Error", description: "Failed to fetch transactions", variant: "destructive" });
        return;
      }

      // Apply pagination for search results (server-side query already paginates when no search)
      const from = (currentPage - 1) * itemsPerPage;
      const to = from + itemsPerPage - 1;

      const displayedPayments = searchTerm ? paymentsData.slice(from, to + 1) : paymentsData;

      // Fetch user profiles separately for the currently displayed payments
      const userIds = displayedPayments.map((p: any) => p.user_id).filter(Boolean) || [];
      let profilesMap: Record<string, { name: string; email: string; phone_number: string }> = {};

      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('user_id, name, email, phone_number')
          .in('user_id', userIds);

        if (profiles) {
          profilesMap = profiles.reduce((acc: any, profile: any) => {
            acc[profile.user_id] = {
              name: profile.name,
              email: profile.email,
              phone_number: profile.phone_number || 'N/A'
            };
            return acc;
          }, {} as Record<string, { name: string; email: string; phone_number: string }>);
        }
      }

      // Map profile data onto the displayed payments
      const paymentsWithProfiles = displayedPayments.map((payment: any) => ({
        ...payment,
        user_name: profilesMap[payment.user_id]?.name || 'Unknown',
        user_email: profilesMap[payment.user_id]?.email || 'Unknown',
        user_phone: profilesMap[payment.user_id]?.phone_number || 'N/A'
      }));

      setPayments(paymentsWithProfiles);
      setTotalPages(Math.ceil((count || paymentsData.length) / itemsPerPage));
    } catch (error) {
      console.error('Error fetching payments:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, [currentPage, statusFilter, purposeFilter, searchTerm]);

  // Reset to first page whenever filters or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, purposeFilter, searchTerm]);

  const handleRefund = async (paymentId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('refund-payment', {
        body: {
          payment_id: paymentId,
          reason: 'Admin initiated refund'
        }
      });

      if (error) {
        throw new Error(error.message);
      }

      if (data.success) {
        toast({
          title: "Refund Processed",
          description: "Payment has been successfully refunded",
        });
        fetchPayments();
      } else {
        throw new Error(data.error);
      }
    } catch (error: any) {
      toast({
        title: "Refund Failed",
        description: error.message || "Failed to process refund",
        variant: "destructive",
      });
    }
  };

  const exportTransactions = async () => {
    try {
      let exportData: any[] = [];

      if (searchTerm) {
        const { data: byRef } = await supabase
          .from('payments')
          .select('*')
          .order('created_at', { ascending: false })
          .or(`provider_reference.ilike.%${searchTerm}%,id.ilike.%${searchTerm}%`);

        const { data: matchingProfiles } = await supabase
          .from('profiles')
          .select('user_id')
          .or(`name.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%,phone_number.ilike.%${searchTerm}%`);

        const userIdsFromProfiles = (matchingProfiles || []).map((p: any) => p.user_id).filter(Boolean);

        let byUser: any[] = [];
        if (userIdsFromProfiles.length > 0) {
          const { data } = await supabase
            .from('payments')
            .select('*')
            .in('user_id', userIdsFromProfiles)
            .order('created_at', { ascending: false });
          byUser = data || [];
        }

        const combined = [...(byRef || []), ...byUser];
        const mapById: Record<string, any> = {};
        combined.forEach((payment: any) => {
          mapById[payment.id] = payment;
        });
        exportData = Object.values(mapById).sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      } else {
        let query = supabase
          .from('payments')
          .select('*')
          .order('created_at', { ascending: false });

        if (statusFilter !== 'all') {
          query = query.eq('enhanced_status', statusFilter as any);
        }

        if (purposeFilter !== 'all') {
          query = query.eq('purpose', purposeFilter);
        }

        const { data } = await query;
        exportData = data || [];
      }

      const userIds = [...new Set(exportData.map((payment: any) => payment.user_id).filter(Boolean))];
      let profilesMap: Record<string, { name: string; email: string; phone_number: string }> = {};

      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('user_id, name, email, phone_number')
          .in('user_id', userIds);

        if (profiles) {
          profilesMap = profiles.reduce((acc: any, profile: any) => {
            acc[profile.user_id] = {
              name: profile.name,
              email: profile.email,
              phone_number: profile.phone_number || 'N/A'
            };
            return acc;
          }, {} as Record<string, { name: string; email: string; phone_number: string }>);
        }
      }

      const exportRows = exportData.map((payment: any) => ({
        ...payment,
        user_name: profilesMap[payment.user_id]?.name || 'Unknown',
        user_email: profilesMap[payment.user_id]?.email || 'Unknown',
        user_phone: profilesMap[payment.user_id]?.phone_number || 'N/A'
      }));

      const csvHeaders = ['ID', 'User Email', 'Phone Number', 'Amount', 'Currency', 'Purpose', 'Status', 'Provider', 'Date'];
      const csvCell = (value: unknown) => {
        const text = value === null || value === undefined ? '' : String(value);
        const safeText = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csvRows = exportRows.map(payment => [
        payment.id,
        payment.user_email,
        payment.user_phone,
        payment.amount,
        payment.currency,
        payment.purpose,
        payment.enhanced_status,
        payment.provider,
        payment.created_at
      ]);
      const csvContent = [csvHeaders, ...csvRows].map(row => row.map(csvCell).join(',')).join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('hidden', '');
      a.setAttribute('href', url);
      a.setAttribute('download', 'transactions.csv');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      toast({
        title: 'Export complete',
        description: `Exported ${exportRows.length} transactions from the database.`
      });
    } catch (error: any) {
      console.error('Error exporting transactions:', error);
      toast({
        title: 'Export failed',
        description: error.message || 'Unable to export transactions.',
        variant: 'destructive'
      });
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'success':
        return 'bg-green-100 text-green-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'failed':
        return 'bg-red-100 text-red-800';
      case 'refunded':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-blue-100 text-blue-800';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header and Controls */}
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Transaction Management</h2>
        <div className="flex gap-2">
          <Button onClick={exportTransactions} variant="outline" size="sm">
            <Download className="h-4 w-4 mr-2" />
            Export CSV
          </Button>
          <Button onClick={fetchPayments} variant="outline" size="sm">
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filters & Search
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by email, name, phone, or reference..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="success">Success</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="refunded">Refunded</SelectItem>
              </SelectContent>
            </Select>

            <Select value={purposeFilter} onValueChange={setPurposeFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by purpose" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Purposes</SelectItem>
                <SelectItem value="wallet_topup">Wallet Top-up</SelectItem>
                <SelectItem value="rental">Rental</SelectItem>
                <SelectItem value="purchase">Purchase</SelectItem>
                <SelectItem value="subscription">Subscription</SelectItem>
              </SelectContent>
            </Select>

            <Button variant="outline" onClick={() => {
              setSearchTerm('');
              setStatusFilter('all');
              setPurposeFilter('all');
              setCurrentPage(1);
            }}>
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Transactions Table */}
      <Card>
        <CardHeader>
          <CardTitle>Transactions ({payments.length} results)</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center h-48">
              <RefreshCw className="h-8 w-8 animate-spin" />
            </div>
          ) : (
            <div className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Purpose</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Provider</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium">{payment.user_name}</p>
                          <p className="text-sm text-muted-foreground">{payment.user_email}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm text-muted-foreground">
                          {payment.user_phone || 'N/A'}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="font-mono">
                          {formatNaira(payment.amount)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {payment.purpose.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge className={getStatusColor(payment.enhanced_status)}>
                          {payment.enhanced_status}
                        </Badge>
                      </TableCell>
                      <TableCell className="capitalize">{payment.provider}</TableCell>
                      <TableCell>
                        {new Date(payment.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-8 w-8 p-0">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuItem
                              onClick={() => {
                                setSelectedPayment(payment);
                                setDetailsOpen(true);
                              }}
                            >
                              <Eye className="mr-2 h-4 w-4" />
                              View Details
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {payment.enhanced_status === 'success' && (
                              <DropdownMenuItem
                                onClick={() => handleRefund(payment.id)}
                                className="text-red-600"
                              >
                                <RotateCcw className="mr-2 h-4 w-4" />
                                Process Refund
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {/* Pagination */}
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  Page {currentPage} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Transaction Details Modal */}
      <TransactionDetails
        payment={selectedPayment || undefined}
        isOpen={detailsOpen}
        onClose={() => {
          setDetailsOpen(false);
          setSelectedPayment(null);
        }}
      />
    </div>
  );
};