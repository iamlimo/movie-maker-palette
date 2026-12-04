import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.56.0";
import { corsHeaders } from "../_shared/cors.ts";
import { authenticateUser } from "../_shared/auth.ts";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const VIDEO_EXTENSIONS = new Set(["mp4", "m4v", "mov", "webm", "mkv"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function safeExtension(file: File, kind: "image" | "video"): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const allowedExtensions = kind === "image" ? IMAGE_EXTENSIONS : VIDEO_EXTENSIONS;
  if (!allowedExtensions.has(extension)) return null;

  const mimeType = file.type.toLowerCase();
  if (kind === "image" && mimeType && !IMAGE_MIME_TYPES.has(mimeType)) return null;
  if (kind === "video" && mimeType && mimeType !== "application/octet-stream" && !mimeType.startsWith("video/")) return null;

  return extension;
}

function contentTypeFor(file: File, extension: string, kind: "image" | "video") {
  if (file.type) return file.type;
  if (kind === "image") return extension === "jpg" || extension === "jpeg" ? "image/jpeg" : `image/${extension}`;
  if (extension === "mov") return "video/quicktime";
  if (extension === "mkv") return "video/x-matroska";
  if (extension === "webm") return "video/webm";
  return "video/mp4";
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { user, supabase } = await authenticateUser(req);
    
    // Check if user is super admin
    const { data: userRole } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .single();
    
    if (userRole?.role !== 'super_admin') {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: Super admin access required' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const formData = await req.formData();
    const seasonId = formData.get('season_id') as string;
    const episodeNumber = parseInt(formData.get('episode_number') as string);
    const title = formData.get('title') as string;
    const description = formData.get('description') as string;
    const duration = parseInt(formData.get('duration') as string || '0');
    const price = parseFloat(formData.get('price') as string || '0');
    const videoEntry = formData.get('video');
    const thumbnailEntry = formData.get('thumbnail');
    const videoFile = videoEntry instanceof File ? videoEntry : null;
    const thumbnailFile = thumbnailEntry instanceof File ? thumbnailEntry : null;

    if (!seasonId || !episodeNumber || !title || !videoFile || !thumbnailFile) {
      return new Response(
        JSON.stringify({ error: 'Season ID, episode number, title, video, and thumbnail are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const videoExtension = safeExtension(videoFile, "video");
    const thumbnailExtension = safeExtension(thumbnailFile, "image");
    if (!videoExtension || !thumbnailExtension) {
      return new Response(
        JSON.stringify({ error: 'Use MP4, MOV, WebM, or MKV video and JPEG, PNG, or WebP thumbnails' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (videoFile.size <= 0 || videoFile.size > MAX_UPLOAD_BYTES || thumbnailFile.size <= 0 || thumbnailFile.size > MAX_UPLOAD_BYTES) {
      return new Response(
        JSON.stringify({ error: 'Each upload must be no larger than 50 MB' }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verify season exists
    const { data: season, error: seasonError } = await supabase
      .from('seasons')
      .select('id')
      .eq('id', seasonId)
      .single();

    if (seasonError || !season) {
      return new Response(
        JSON.stringify({ error: 'Season not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if episode already exists
    const { data: existingEpisode } = await supabase
      .from('episodes')
      .select('id')
      .eq('season_id', seasonId)
      .eq('episode_number', episodeNumber)
      .single();

    if (existingEpisode) {
      return new Response(
        JSON.stringify({ error: 'Episode number already exists for this season' }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let videoUrl = '';
    let thumbnailUrl = '';

    // Upload video to tv-episodes bucket (private)
    const videoFileName = `${crypto.randomUUID()}.${videoExtension}`;
    const { data: videoData, error: videoError } = await supabase.storage
      .from('tv-episodes')
      .upload(videoFileName, videoFile, { contentType: contentTypeFor(videoFile, videoExtension, "video") });

    if (videoError) {
      console.error('Video upload error:', videoError);
      return new Response(
        JSON.stringify({ error: 'Failed to upload video' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    videoUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/tv-episodes/${videoData.path}`;

    // Upload thumbnail to episode-thumbnails bucket (public)
    const thumbnailFileName = `${crypto.randomUUID()}.${thumbnailExtension}`;
    const { data: thumbnailData, error: thumbnailError } = await supabase.storage
      .from('episode-thumbnails')
      .upload(thumbnailFileName, thumbnailFile, { contentType: contentTypeFor(thumbnailFile, thumbnailExtension, "image") });

    if (thumbnailError) {
      console.error('Thumbnail upload error:', thumbnailError);
      return new Response(
        JSON.stringify({ error: 'Failed to upload thumbnail' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    thumbnailUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/episode-thumbnails/${thumbnailData.path}`;

    // Create episode record
    // Convert price from naira to kobo (admin enters naira, DB stores kobo)
    const priceInKobo = price > 0 ? Math.round(price * 100) : 0;
    const { data: episode, error: episodeError } = await supabase
      .from('episodes')
      .insert({
        season_id: seasonId,
        episode_number: episodeNumber,
        title,
        description: description || null,
        duration: duration || null,
        price: priceInKobo,
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl,
        status: 'approved'
      })
      .select()
      .single();

    if (episodeError) {
      console.error('Episode creation error:', episodeError);
      return new Response(
        JSON.stringify({ error: 'Failed to create episode' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        episode,
        message: 'Episode uploaded successfully'
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in upload-episode:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});