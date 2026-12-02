import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.56.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function sanitizeAssignment(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid content assignment');
  }
  const record = value as Record<string, unknown>;
  const contentId = record.content_id;
  const contentType = record.content_type;
  const sectionId = record.section_id;
  const displayOrder = record.display_order;
  if (typeof contentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(contentId)) {
    throw new Error('Invalid content identifier');
  }
  if (contentType !== 'movie' && contentType !== 'tv_show') {
    throw new Error('Invalid content type');
  }
  if (typeof sectionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(sectionId)) {
    throw new Error('Invalid section identifier');
  }
  if (displayOrder !== undefined && (!Number.isInteger(displayOrder) || Number(displayOrder) < 0)) {
    throw new Error('Invalid display order');
  }

  return {
    content_id: contentId,
    content_type: contentType,
    section_id: sectionId,
    ...(displayOrder === undefined ? {} : { display_order: displayOrder }),
  };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Get authenticated user
    const authHeader = req.headers.get('Authorization')!;
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token);

    if (authError || !user) {
      console.error('Authentication error:', authError);
      throw new Error('User not authenticated');
    }

    // Check if user has super_admin role for modification operations
    if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
      const { data: userRole, error: roleError } = await supabaseClient
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .single();

      if (roleError || !userRole || userRole.role !== 'super_admin') {
        console.error('Role check failed:', { userId: user.id, userRole, roleError });
        throw new Error('Insufficient permissions - super admin required');
      }
    }

    const method = req.method;
    const requestData = method !== 'GET' ? await req.json() : null;

    switch (method) {
      case 'GET':
        const url = new URL(req.url);
        const sectionId = url.searchParams.get('sectionId');
        
        let query = supabaseClient
          .from('content_sections')
          .select(`
            *,
            sections(title)
          `)
          .order('display_order');

        if (sectionId) {
          query = query.eq('section_id', sectionId);
        }

        const { data: contentSections, error } = await query;
        if (error) throw error;

        return new Response(JSON.stringify(contentSections), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

      case 'POST':
        // Handle both array and single object
        const assignments = Array.isArray(requestData) ? requestData : [requestData];
        if (assignments.length > 500) throw new Error('Too many content assignments');
        const dataToInsert = assignments.map(sanitizeAssignment);
        
        const { data: newAssignments, error: createError } = await supabaseClient
          .from('content_sections')
          .insert(dataToInsert)
          .select();

        if (createError) throw createError;
        
        // Return single object if input was single, array if input was array
        const result = Array.isArray(requestData) ? newAssignments : newAssignments[0];
        
        return new Response(JSON.stringify(result), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

      case 'PUT':
        const { reorder } = requestData;
        
        if (reorder && Array.isArray(reorder)) {
          if (reorder.length > 500 || reorder.some((item: any) =>
            !item || typeof item.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(item.id) ||
            !Number.isInteger(item.display_order) || item.display_order < 0
          )) {
            throw new Error('Invalid content reorder data');
          }
          // Bulk reorder
          const updates = reorder.map((item: any) => 
            supabaseClient
              .from('content_sections')
              .update({ display_order: item.display_order })
              .eq('id', item.id)
          );

          const results = await Promise.all(updates);
          const errors = results.filter(result => result.error);
          
          if (errors.length > 0) {
            throw new Error('Failed to reorder some items');
          }

          return new Response(JSON.stringify({ success: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        } else {
          throw new Error('Invalid PUT request data');
        }

      case 'DELETE':
        const { content_id, content_type, section_id } = requestData || {};
        
        let deleteQuery = supabaseClient.from('content_sections').delete();
        
        if (content_id && content_type) {
          deleteQuery = deleteQuery
            .eq('content_id', content_id)
            .eq('content_type', content_type);
          
          if (section_id) {
            deleteQuery = deleteQuery.eq('section_id', section_id);
          }
        } else if (requestData?.id) {
          deleteQuery = deleteQuery.eq('id', requestData.id);
        } else {
          throw new Error('Invalid delete parameters - need content_id + content_type or id');
        }

        const { error: deleteError } = await deleteQuery;
        if (deleteError) throw deleteError;

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

      default:
        throw new Error(`Method ${method} not allowed`);
    }
  } catch (error) {
    console.error('Error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    });
  }
});