import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.56.0";
import { corsHeaders } from "../_shared/cors.ts";
import { authenticateUser } from "../_shared/auth.ts";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "m4v", "mov", "webm", "mkv"]);
const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

// Helper function to get file extension and MIME type
function getContentTypeFromFile(file: File): string {
  if (file.type) return file.type;
  
  const ext = file.name.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'mp4':
    case 'm4v':
      return 'video/mp4';
    case 'mov':
      return 'video/quicktime';
    case 'mkv':
      return 'video/x-matroska';
    case 'webm':
      return 'video/webm';
    default:
      return 'application/octet-stream';
  }
}

// Helper function to validate file types
function validateFileType(file: File, expectedType: 'image' | 'video'): boolean {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const contentType = getContentTypeFromFile(file).toLowerCase();

  if (expectedType === 'image') {
    return IMAGE_EXTENSIONS.has(extension) && IMAGE_MIME_TYPES.has(contentType);
  }

  return VIDEO_EXTENSIONS.has(extension) && contentType.startsWith('video/');
}

function safeUploadName(file: File): string {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return `${crypto.randomUUID()}.${extension}`;
}

// Safe JSON array parsing for geographic fields
function parseStringArray(value: FormDataEntryValue | null): string[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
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
        JSON.stringify({ 
          success: false,
          error: 'Unauthorized: Super admin access required' 
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Parse form data
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch (error) {
      console.error('Failed to parse form data:', error);
      return new Response(
        JSON.stringify({ 
          success: false,
          error: 'Invalid form data format' 
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Extract form fields
    const title = formData.get('title') as string;
    const description = formData.get('description') as string;
    const genres = JSON.parse(formData.get('genres') as string || '[]');
    const genreId = formData.get('genre_id') as string;
    const releaseDate = formData.get('release_date') as string;
    const language = formData.get('language') as string;
    const rating = formData.get('rating') as string;
    const priceNaira = parseFloat(formData.get('price') as string || '0');
    // Convert from naira to kobo (admin enters naira, DB stores kobo)
    const price = priceNaira > 0 ? Math.round(priceNaira * 100) : 0;
    
    // Extract files and URLs (new upload flow)
    const posterValue = formData.get('poster');
    const bannerValue = formData.get('banner');
    const trailerValue = formData.get('trailer');
    const posterFile = posterValue instanceof File ? posterValue : null;
    const bannerFile = bannerValue instanceof File ? bannerValue : null;
    const trailerFile = trailerValue instanceof File ? trailerValue : null;
    const posterUrl = formData.get('poster_url') as string;
    const bannerUrl = formData.get('banner_url') as string;
    const trailerUrl = formData.get('trailer_url') as string;

    // Parse and validate geographic arrays
    const continents = parseStringArray(formData.get('continents'));
    const regions = parseStringArray(formData.get('regions'));
    const territories = parseStringArray(formData.get('territories'));

    // Validate required fields
    if (!title || (!posterFile && !posterUrl) || territories.length === 0) {
      return new Response(
        JSON.stringify({ 
          success: false,
          error: 'Title, poster and at least one territory are required'
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const uploadedFiles = [posterFile, bannerFile, trailerFile].filter((file): file is File => file !== null);
    if (uploadedFiles.some((file) => file.size > MAX_UPLOAD_BYTES)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Each upload must be no larger than 50 MB' }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let finalPosterUrl = '';
    let finalBannerUrl = '';
    let finalTrailerUrl = '';

    // Handle poster (required)
    if (posterUrl) {
      // Use already uploaded poster URL
      finalPosterUrl = posterUrl;
      console.log('Using pre-uploaded poster URL:', finalPosterUrl);
    } else if (posterFile) {
      // Validate and upload poster file
      if (!validateFileType(posterFile, 'image')) {
        return new Response(
          JSON.stringify({ 
            success: false,
            error: 'Poster must be an image file (JPEG, PNG, WebP)' 
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (posterFile.size <= 0) {
        return new Response(
          JSON.stringify({ success: false, error: 'Poster file is empty' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const posterFileName = safeUploadName(posterFile);
      const posterContentType = getContentTypeFromFile(posterFile);
      const posterArrayBuffer = await posterFile.arrayBuffer();
      const posterUint8Array = new Uint8Array(posterArrayBuffer);

      console.log(`Uploading poster: ${posterFileName}, content-type: ${posterContentType}, size: ${posterUint8Array.length}`);

      const { data: posterData, error: posterError } = await supabase.storage
        .from('tv-show-posters')
        .upload(posterFileName, posterUint8Array, {
          contentType: posterContentType,
          upsert: false
        });

      if (posterError) {
        console.error('Poster upload error:', posterError);
        return new Response(
          JSON.stringify({ 
            success: false,
            error: `Failed to upload poster: ${posterError.message}` 
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      finalPosterUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/tv-show-posters/${posterData.path}`;
    }

    // Handle banner (optional)
    if (bannerUrl) {
      // Use already uploaded banner URL
      finalBannerUrl = bannerUrl;
      console.log('Using pre-uploaded banner URL:', finalBannerUrl);
    } else if (bannerFile && bannerFile.size > 0) {
      // Validate and upload banner file
      if (!validateFileType(bannerFile, 'image')) {
        console.error('Banner validation failed, using poster as fallback');
        finalBannerUrl = finalPosterUrl;
      } else {
        const bannerFileName = safeUploadName(bannerFile);
        const bannerContentType = getContentTypeFromFile(bannerFile);
        const bannerArrayBuffer = await bannerFile.arrayBuffer();
        const bannerUint8Array = new Uint8Array(bannerArrayBuffer);

        console.log(`Uploading banner: ${bannerFileName}, content-type: ${bannerContentType}, size: ${bannerUint8Array.length}`);

        const { data: bannerData, error: bannerError } = await supabase.storage
          .from('tv-show-posters')
          .upload(bannerFileName, bannerUint8Array, {
            contentType: bannerContentType,
            upsert: false
          });

        if (bannerError) {
          console.error('Banner upload error:', bannerError);
          finalBannerUrl = finalPosterUrl; // Use poster as fallback
        } else {
          finalBannerUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/tv-show-posters/${bannerData.path}`;
        }
      }
    } else {
      // Use poster as banner if no banner provided
      finalBannerUrl = finalPosterUrl;
    }

    // Handle trailer (optional)
    if (trailerUrl) {
      // Use already uploaded trailer URL
      finalTrailerUrl = trailerUrl;
      console.log('Using pre-uploaded trailer URL:', finalTrailerUrl);
    } else if (trailerFile && trailerFile.size > 0) {
      // Validate and upload trailer file
      if (!validateFileType(trailerFile, 'video')) {
        console.error('Trailer validation failed, skipping trailer upload');
      } else {
        const trailerFileName = safeUploadName(trailerFile);
        const trailerContentType = getContentTypeFromFile(trailerFile);
        const trailerArrayBuffer = await trailerFile.arrayBuffer();
        const trailerUint8Array = new Uint8Array(trailerArrayBuffer);

        console.log(`Uploading trailer: ${trailerFileName}, content-type: ${trailerContentType}, size: ${trailerUint8Array.length}`);

        const { data: trailerData, error: trailerError } = await supabase.storage
          .from('tv-trailers')
          .upload(trailerFileName, trailerUint8Array, {
            contentType: trailerContentType,
            upsert: false
          });

        if (trailerError) {
          console.error('Trailer upload error:', trailerError);
          // Continue without trailer
        } else {
          finalTrailerUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/tv-trailers/${trailerData.path}`;
        }
      }
    }

    // Create TV show record
    const { data: tvShow, error: tvShowError } = await supabase
      .from('tv_shows')
      .insert({
        title,
        description,
        genres,
        genre_id: genreId || null,
        release_date: releaseDate || null,
        language,
        rating,
        price,
        thumbnail_url: finalPosterUrl,
        landscape_poster_url: finalBannerUrl,
        slider_cover_url: finalBannerUrl,
        trailer_url: finalTrailerUrl || null,
        continents,
        regions,
        territories,
      })
      .select()
      .single();

    if (tvShowError) {
      console.error('TV show creation error:', tvShowError);
      return new Response(
        JSON.stringify({ 
          success: false,
          error: `Failed to create TV show: ${tvShowError.message}` 
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Normalize content availability into territory records.
    if (territories.length > 0) {
      const { data: territoryRows, error: territoryError } = await supabase
        .from('geographic_territories')
        .select('code,name,region_name,continent_name')
        .in('code', territories);

      if (territoryError) {
        throw new Error(`Failed to resolve territories: ${territoryError.message}`);
      }

      const availabilityRows = (territoryRows || []).map((territory) => ({
        content_type: 'tv_show',
        content_id: tvShow.id,
        continent: territory.continent_name,
        region: territory.region_name,
        territory_code: territory.code,
        territory_name: territory.name,
      }));

      if (availabilityRows.length > 0) {
        const { error: availabilityError } = await supabase
          .from('content_availability')
          .insert(availabilityRows);

        if (availabilityError) {
          throw new Error(`Failed to normalize content availability: ${availabilityError.message}`);
        }
      }
    }

    console.log('TV show created successfully:', tvShow.title);

    return new Response(
      JSON.stringify({ 
        success: true, 
        tvShow,
        message: 'TV show created successfully'
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in create-tv-show:', error);
    return new Response(
      JSON.stringify({ 
        success: false,
        error: 'Internal server error' 
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});