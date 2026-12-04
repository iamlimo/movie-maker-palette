import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.56.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const bannerFields = new Set([
  'title', 'subtitle', 'image_url', 'cta_text', 'cta_link', 'display_order', 'is_visible',
]);

function sanitizeBannerFields(value: unknown, requireTitle = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid banner data');
  }

  const record = value as Record<string, unknown>;
  const result = Object.fromEntries(
    Object.entries(record).filter(([key]) => bannerFields.has(key)),
  );

  for (const key of ['title', 'subtitle', 'image_url', 'cta_text', 'cta_link']) {
    const field = result[key];
    if (field !== undefined && field !== null && typeof field !== 'string') {
      throw new Error(`Invalid banner ${key}`);
    }
    if (typeof field === 'string' && field.length > 2048) {
      throw new Error(`Banner ${key} is too long`);
    }
  }
  if (requireTitle && (typeof result.title !== 'string' || !result.title.trim() || result.title.length > 200)) {
    throw new Error('A valid banner title is required');
  }
  if (result.title !== undefined && (typeof result.title !== 'string' || !result.title.trim() || result.title.length > 200)) {
    throw new Error('A valid banner title is required');
  }
  if (result.display_order !== undefined && (!Number.isInteger(result.display_order) || Number(result.display_order) < 0)) {
    throw new Error('Invalid banner display order');
  }
  if (result.is_visible !== undefined && typeof result.is_visible !== 'boolean') {
    throw new Error('Invalid banner visibility');
  }

  return result;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    );

    // Get authenticated user
    const authHeader = req.headers.get('Authorization')!;
    const token = authHeader.replace('Bearer ', '');
    const { data } = await supabaseClient.auth.getUser(token);
    const user = data.user;

    if (!user) {
      throw new Error('User not authenticated');
    }

    const method = req.method;
    const url = new URL(req.url);
    const bannerId = url.pathname.split('/').pop();

    switch (method) {
      case 'GET':
        if (bannerId && bannerId !== 'banners') {
          // Get single banner
          const { data: banner, error } = await supabaseClient
            .from('banners')
            .select('*')
            .eq('id', bannerId)
            .single();

          if (error) throw error;
          return new Response(JSON.stringify(banner), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        } else {
          // Get all banners
          const { data: banners, error } = await supabaseClient
            .from('banners')
            .select('*')
            .order('display_order');

          if (error) throw error;
          return new Response(JSON.stringify(banners), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

      case 'POST':
        const createData = await req.json();
        const { data: newBanner, error: createError } = await supabaseClient
          .from('banners')
          .insert(sanitizeBannerFields(createData, true))
          .select()
          .single();

        if (createError) throw createError;
        return new Response(JSON.stringify(newBanner), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

      case 'PUT':
        if (!bannerId) throw new Error('Banner ID required');
        const updateData = await req.json();
        
        if (updateData.reorder && Array.isArray(updateData.reorder)) {
          // Bulk reorder
          if (updateData.reorder.length > 500 || updateData.reorder.some((item: any) =>
            !item || typeof item.id !== 'string' || !Number.isInteger(item.display_order) || item.display_order < 0
          )) {
            throw new Error('Invalid banner reorder data');
          }
          const updates = updateData.reorder.map((item: any) =>
            supabaseClient
              .from('banners')
              .update({ display_order: item.display_order })
              .eq('id', item.id)
          );

          const results = await Promise.all(updates);
          const errors = results.filter(result => result.error);
          
          if (errors.length > 0) {
            throw new Error('Failed to reorder some banners');
          }

          return new Response(JSON.stringify({ success: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        } else {
          // Single update
          const { data: updatedBanner, error: updateError } = await supabaseClient
            .from('banners')
            .update(sanitizeBannerFields(updateData))
            .eq('id', bannerId)
            .select()
            .single();

          if (updateError) throw updateError;
          return new Response(JSON.stringify(updatedBanner), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

      case 'DELETE':
        if (!bannerId) throw new Error('Banner ID required');
        const { error: deleteError } = await supabaseClient
          .from('banners')
          .delete()
          .eq('id', bannerId);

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