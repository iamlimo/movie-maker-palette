import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { corsHeaders, jsonResponse, handleOptions, errorResponse } from "../_shared/cors.ts";
import { authenticateUser } from "../_shared/auth.ts";

const sliderFields = new Set([
  "title", "description", "poster_url", "content_type", "content_id", "genre", "rating",
  "price", "is_featured", "is_rentable", "sort_order", "status", "promotion_type",
  "release_date", "promotion_badge_text", "promotion_priority", "promotion_starts_at",
  "promotion_ends_at",
]);

function sanitizeSliderFields(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid slider item");
  }

  const result = Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([key]) => sliderFields.has(key)),
  );

  for (const key of ["title", "description", "poster_url", "genre", "rating", "promotion_badge_text"]) {
    const field = result[key];
    if (field !== undefined && field !== null && typeof field !== "string") {
      throw new Error(`Invalid slider ${key}`);
    }
    if (typeof field === "string" && field.length > 2048) {
      throw new Error(`Slider ${key} is too long`);
    }
  }
  if (result.title !== undefined && (!String(result.title).trim() || String(result.title).length > 200)) {
    throw new Error("Invalid slider title");
  }
  if (result.content_type !== undefined && !["movie", "tv_show"].includes(String(result.content_type))) {
    throw new Error("Invalid slider content type");
  }
  if (result.content_id !== undefined && (typeof result.content_id !== "string" || !/^[0-9a-f-]{36}$/i.test(result.content_id))) {
    throw new Error("Invalid slider content identifier");
  }
  if (result.price !== undefined && (typeof result.price !== "number" || !Number.isFinite(result.price) || result.price < 0)) {
    throw new Error("Invalid slider price");
  }
  for (const key of ["sort_order", "promotion_priority"]) {
    if (result[key] !== undefined && (!Number.isInteger(result[key]) || Number(result[key]) < 0)) {
      throw new Error(`Invalid slider ${key}`);
    }
  }
  for (const key of ["is_featured", "is_rentable"]) {
    if (result[key] !== undefined && typeof result[key] !== "boolean") {
      throw new Error(`Invalid slider ${key}`);
    }
  }
  if (result.status !== undefined && !["active", "inactive"].includes(String(result.status))) {
    throw new Error("Invalid slider status");
  }
  if (result.promotion_type !== undefined && !["standard", "promoted", "coming_soon"].includes(String(result.promotion_type))) {
    throw new Error("Invalid slider promotion type");
  }

  return result;
}

serve(async (req) => {
  // Handle CORS preflight
  const optionsResponse = handleOptions(req);
  if (optionsResponse) return optionsResponse;

  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/').pop();

    // GET - Fetch slider items (public access)
    if (req.method === "GET") {
      const { user, supabase } = await authenticateUser(req).catch(() => ({
        user: null,
        supabase: null
      }));
      
      // Create unauthenticated client for public access
      const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.56.0");
      const publicSupabase = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_ANON_KEY") ?? ""
      );

      const now = new Date().toISOString();
      
      const { data, error } = await publicSupabase
        .from("slider_items")
        .select("*")
        .eq("status", "active")
        .or(`promotion_starts_at.is.null,promotion_starts_at.lte.${now}`)
        .or(`promotion_ends_at.is.null,promotion_ends_at.gte.${now}`)
        .order("promotion_priority", { ascending: false })
        .order("sort_order", { ascending: true });

      if (error) throw error;

      return jsonResponse(data);
    }

    // Authenticate user for admin operations
    const { user, supabase } = await authenticateUser(req);

    // Check if user is super admin
    const { data: isAdmin } = await supabase
      .rpc('has_role', { _user_id: user.id, _role: 'super_admin' });

    if (!isAdmin) {
      return errorResponse("Insufficient privileges", 403);
    }

    // POST - Create slider item
    if (req.method === "POST") {
      const body = await req.json();
      const { data, error } = await supabase
        .from("slider_items")
        .insert(sanitizeSliderFields(body))
        .select()
        .single();

      if (error) throw error;

      return jsonResponse(data);
    }

    // PUT - Update slider item
    if (req.method === "PUT" && id) {
      const body = await req.json();
      const { data, error } = await supabase
        .from("slider_items")
        .update(sanitizeSliderFields(body))
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;

      return jsonResponse(data);
    }

    // DELETE - Delete slider item
    if (req.method === "DELETE" && id) {
      const { error } = await supabase
        .from("slider_items")
        .delete()
        .eq("id", id);

      if (error) throw error;

      return jsonResponse({ success: true });
    }

    return errorResponse("Method not allowed", 405);

  } catch (error: any) {
    console.error("Error in slider-items function:", error);
    return errorResponse(error.message || 'Internal server error', 500);
  }
});