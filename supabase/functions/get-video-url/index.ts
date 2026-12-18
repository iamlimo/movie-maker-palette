import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.56.0'
import {
  b2FilePath,
  buildB2DirectDownloadUrl,
  buildB2DownloadUrl,
  nativeStreamLifetime,
} from '../_shared/native-stream.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, range, accept',
  'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified, X-Signed-Url-Expires',
}

const BACKBLAZE_API_URL = 'https://api.backblazeb2.com';

interface B2AuthResponse {
  authorizationToken: string;
  apiUrl: string;
  downloadUrl: string;
  allowed?: {
    bucketId?: string | null;
    bucketName?: string | null;
  };
}

interface B2SignedUrlResponse {
  authorizationToken: string;
}

interface B2BucketListResponse {
  buckets?: Array<{
    bucketId: string;
    bucketName: string;
  }>;
}

interface B2FileInfoResponse {
  fileId: string;
  fileName: string;
  bucketId: string;
}

type VideoContentType = 'movie' | 'episode';

interface VideoContent {
  id: string;
  video_url: string | null;
  status: string | null;
  contentType: VideoContentType;
  season_id?: string | null;
}

interface StreamTokenPayload {
  userId: string;
  contentId: string;
  contentType: VideoContentType;
  exp: number;
}

function base64UrlEncode(value: string) {
  return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value: string) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  return atob(padded);
}

async function signStreamToken(payload: StreamTokenPayload, secret: string) {
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
  const encodedSignature = base64UrlEncode(String.fromCharCode(...new Uint8Array(signature)));
  return `${encodedPayload}.${encodedSignature}`;
}

async function verifyStreamToken(token: string | null, secret: string): Promise<StreamTokenPayload | null> {
  try {
    if (!token || !token.includes('.')) return null;

    const [encodedPayload, encodedSignature] = token.split('.');
    if (!encodedPayload || !encodedSignature) return null;

    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as StreamTokenPayload;
    const expectedToken = await signStreamToken(payload, secret);
    const expectedSignature = expectedToken.split('.')[1];
    if (expectedSignature !== encodedSignature) return null;

    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (!payload.contentId || (payload.contentType !== 'movie' && payload.contentType !== 'episode')) return null;

    return payload;
  } catch {
    return null;
  }
}

function buildStreamUrl(req: Request, contentId: string, contentType: VideoContentType, token: string) {
  const streamUrl = new URL(req.url);
  streamUrl.search = '';
  streamUrl.searchParams.set('stream', 'true');
  streamUrl.searchParams.set('token', token);
  streamUrl.searchParams.set('contentId', contentId);
  streamUrl.searchParams.set('contentType', contentType);
  return streamUrl.toString();
}

function getB2Credentials() {
  return {
    keyId:
      Deno.env.get('BACKBLAZE_B2_APPLICATION_KEY_ID') ||
      Deno.env.get('BACKBLAZE_API_KEY_ID'),
    appKey:
      Deno.env.get('BACKBLAZE_B2_APPLICATION_KEY') ||
      Deno.env.get('BACKBLAZE_API_KEY'),
    bucketName: Deno.env.get('BACKBLAZE_B2_BUCKET_NAME'),
    bucketId: Deno.env.get('BACKBLAZE_B2_BUCKET_ID') ?? null,
  };
}

function buildVideoProxyHeaders(req: Request, authorization?: string) {
  const headers: Record<string, string> = {
    'User-Agent': req.headers.get('User-Agent') || 'Supabase-Video-Proxy/1.0',
    'Accept': req.headers.get('Accept') || '*/*',
  };

  const range = req.headers.get('Range');
  if (range) headers.Range = range;
  if (authorization) headers.Authorization = authorization;

  return headers;
}

// Bandwidth tracking - stored in-memory for this function instance
const bandwidthTracker = {
  dailyDownloads: 0,
  lastReset: new Date().toDateString(),
  limit: 1024 * 1024 * 1024, // 1 GB in bytes

  reset() {
    const today = new Date().toDateString();
    if (today !== this.lastReset) {
      this.dailyDownloads = 0;
      this.lastReset = today;
      console.log('Daily bandwidth counter reset');
    }
  },

  addDownload(bytes: number) {
    this.reset();
    this.dailyDownloads += bytes;
    return this.dailyDownloads;
  },

  getRemainingBandwidth(): number {
    this.reset();
    return Math.max(0, this.limit - this.dailyDownloads);
  },

  isLimitExceeded(): boolean {
    this.reset();
    return this.dailyDownloads >= this.limit;
  }
};

const b2AuthCache = new Map<string, { data: B2AuthResponse; expiresAt: number }>();

async function getCachedB2Authorization(keyId: string, appKey: string): Promise<B2AuthResponse> {
  const cacheKey = `${keyId}:${appKey}`;
  const cached = b2AuthCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const response = await fetch(`${BACKBLAZE_API_URL}/b2api/v2/b2_authorize_account`, {
    method: 'GET',
    headers: { 'Authorization': `Basic ${btoa(`${keyId}:${appKey}`)}` },
  });
  if (!response.ok) {
    throw new Error(`Backblaze authorization failed: ${response.status}`);
  }

  const data = await response.json() as B2AuthResponse;
  b2AuthCache.set(cacheKey, { data, expiresAt: Date.now() + 50 * 60 * 1000 });
  return data;
}

async function getB2DownloadAuthorization(
  authData: B2AuthResponse,
  bucketId: string,
  filePath: string,
  validDurationInSeconds: number,
): Promise<string> {
  const response = await fetch(`${authData.apiUrl}/b2api/v2/b2_get_download_authorization`, {
    method: 'POST',
    headers: {
      'Authorization': authData.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bucketId,
      fileNamePrefix: filePath,
      validDurationInSeconds,
    }),
  });
  if (!response.ok) {
    const errorBody = await response.json().catch(() => null) as {
      code?: unknown;
      message?: unknown;
    } | null;
    const errorCode = typeof errorBody?.code === 'string' ? errorBody.code : '';
    const errorMessage = typeof errorBody?.message === 'string' ? errorBody.message : '';

    if (response.status === 401) {
      throw new Error('Backblaze download authorization requires the shareFiles key capability');
    }

    throw new Error(
      `Backblaze download authorization failed: ${response.status}${errorCode ? ` (${errorCode})` : ''}${errorMessage ? ` - ${errorMessage}` : ''}`,
    );
  }

  const data = await response.json() as B2SignedUrlResponse;
  return data.authorizationToken;
}

async function getB2FileInfo(
  authData: B2AuthResponse,
  fileId: string,
): Promise<B2FileInfoResponse> {
  const response = await fetch(`${authData.apiUrl}/b2api/v2/b2_get_file_info`, {
    method: 'POST',
    headers: {
      'Authorization': authData.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fileId }),
  });

  if (!response.ok) {
    throw new Error(`Backblaze file lookup failed: ${response.status}`);
  }

  return await response.json() as B2FileInfoResponse;
}

async function resolveB2BucketId(
  authData: B2AuthResponse,
  configuredBucketName: string,
  configuredBucketId: string | null,
): Promise<string | null> {
  if (configuredBucketId) return configuredBucketId;

  const allowed = authData.allowed;
  if (
    allowed?.bucketId &&
    (!allowed.bucketName || allowed.bucketName === configuredBucketName)
  ) {
    return allowed.bucketId;
  }

  const response = await fetch(`${authData.apiUrl}/b2api/v2/b2_list_buckets`, {
    method: 'POST',
    headers: {
      'Authorization': authData.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ bucketName: configuredBucketName }),
  });

  if (!response.ok) {
    throw new Error(`Backblaze bucket lookup failed: ${response.status}`);
  }

  const data = await response.json() as B2BucketListResponse;
  const match = data.buckets?.find((bucket) => bucket.bucketName === configuredBucketName);
  return match?.bucketId || null;
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const url = new URL(req.url);
    const movieIdFromUrl = url.searchParams.get('movieId');
    const episodeIdFromUrl = url.searchParams.get('episodeId');
    const contentIdFromUrl = url.searchParams.get('contentId');
    const isStreamingRequest = url.searchParams.get('stream') === 'true';
    const streamToken = url.searchParams.get('token');
    const requestedContentType = url.searchParams.get('contentType');

    // Get content identifier from either URL params (for streaming) or request body
    let contentId = contentIdFromUrl || episodeIdFromUrl || movieIdFromUrl;
    let contentType: VideoContentType =
      requestedContentType === 'episode' || episodeIdFromUrl ? 'episode' : 'movie';
    let expiryHours = 24;
    let user: { id: string } | null = null;
    let directDelivery = false;
    let entitlementExpiresAt: number | null = null;
    let streamTokenExpiresAt: number | null = null;

    if (isStreamingRequest) {
      const verifiedToken = await verifyStreamToken(streamToken, supabaseKey);
      if (!verifiedToken) {
        return new Response(
          JSON.stringify({ error: 'Invalid or expired stream token' }),
          { status: 401, headers: corsHeaders }
        );
      }

      contentId = verifiedToken.contentId;
      contentType = verifiedToken.contentType;
      user = { id: verifiedToken.userId };
      streamTokenExpiresAt = verifiedToken.exp * 1000;
    } else {
      // Verify authentication for URL generation requests.
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(
          JSON.stringify({ error: 'Missing Authorization header' }),
          { status: 401, headers: corsHeaders }
        );
      }

      const token = authHeader.replace('Bearer ', '');
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser(token);

      if (authError || !authUser) {
        return new Response(
          JSON.stringify({ error: 'Invalid authentication token' }),
          { status: 401, headers: corsHeaders }
        );
      }

      user = authUser;
    }

    if (!contentId && !isStreamingRequest) {
      // Try to get from request body
      const body = await req.json().catch(() => ({}));
      contentId = body.movieId || body.contentId || body.episodeId;
      contentType = body.contentType === 'episode' ? 'episode' : 'movie';
      expiryHours = body.expiryHours || 24;
      directDelivery = body.delivery === 'direct';
    }

    if (!contentId) {
      return new Response(
        JSON.stringify({ error: 'Content ID is required' }),
        { status: 400, headers: corsHeaders }
      );
    }

    if (!user) {
      return new Response(
        JSON.stringify({ error: 'Unable to resolve authenticated user' }),
        { status: 401, headers: corsHeaders }
      );
    }

    let content: VideoContent | null = null;
    let contentError: unknown = null;

    if (contentType === 'episode') {
      const { data, error } = await supabase
        .from('episodes')
        .select('id, video_url, status, season_id')
        .eq('id', contentId)
        .single();

      content = data ? { ...data, contentType: 'episode' } : null;
      contentError = error;
    } else {
      const { data, error } = await supabase
        .from('movies')
        .select('id, video_url, status, price')
        .eq('id', contentId)
        .single();

      content = data ? { ...data, contentType: 'movie' } : null;
      contentError = error;
    }

    console.log('Video content lookup:', {
      contentId,
      contentType,
      found: !!content,
      status: content?.status,
      hasVideoUrl: !!content?.video_url,
      contentError: contentError ? {
        code: (contentError as { code?: string }).code,
        message: (contentError as { message?: string }).message
      } : null
    });

    if (contentError || !content) {
      return new Response(
        JSON.stringify({ error: 'Content not found' }),
        { status: 404, headers: corsHeaders }
      );
    }

    if (content.status !== 'approved') {
      return new Response(
        JSON.stringify({ error: 'Content not available', status: content.status }),
        { status: 403, headers: corsHeaders }
      );
    }

    // Check user access - super admin has full access
    const { data: roleData, error: roleError } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();

    if (roleError && roleError.code !== 'PGRST116') {
      console.error('Role check error:', roleError);
    }

    const isSuperAdmin = roleData?.role === 'super_admin';

    if (!isSuperAdmin) {
      let purchase = null;
      let purchaseError = null;

      if (contentType === 'movie') {
        const result = await supabase
          .from('purchases')
          .select('id')
          .eq('user_id', user.id)
          .eq('content_id', contentId)
          .eq('content_type', 'movie')
          .maybeSingle();
        purchase = result.data;
        purchaseError = result.error;
      } else {
        const episodePurchase = await supabase
          .from('purchases')
          .select('id')
          .eq('user_id', user.id)
          .eq('content_id', contentId)
          .eq('content_type', 'episode')
          .maybeSingle();
        purchase = episodePurchase.data;
        purchaseError = episodePurchase.error;

        if (!purchase && content.season_id) {
          const seasonPurchase = await supabase
            .from('purchases')
            .select('id')
            .eq('user_id', user.id)
            .eq('content_id', content.season_id)
            .eq('content_type', 'season')
            .maybeSingle();
          purchase = seasonPurchase.data;
          purchaseError = seasonPurchase.error;

          if (!purchase) {
            const { data: season } = await supabase
              .from('seasons')
              .select('tv_show_id')
              .eq('id', content.season_id)
              .maybeSingle();
            if (season?.tv_show_id) {
              const showPurchase = await supabase
                .from('purchases')
                .select('id')
                .eq('user_id', user.id)
                .eq('content_id', season.tv_show_id)
                .in('content_type', ['tv', 'tv_show'])
                .maybeSingle();
              purchase = showPurchase.data;
              purchaseError = showPurchase.error;
            }
          }
        }
      }

      if (purchaseError && purchaseError.code !== 'PGRST116') {
        console.error('Purchase check error:', purchaseError);
      }

      // PHASE 6: Check canonical rental_access table first
      // This is the source of truth for active rental access
      const now = new Date().toISOString();
      let rentalAccess = null;
      let rentalAccessError = null;

      if (contentType === 'episode') {
        const { data, error } = await supabase
          .from('rental_access')
          .select('id, expires_at, status')
          .eq('user_id', user.id)
          .eq('episode_id', contentId)
          .eq('status', 'paid')
          .is('revoked_at', null)
          .gt('expires_at', now)
          .maybeSingle();

        rentalAccess = data;
        rentalAccessError = error;

        if (!rentalAccess && content.season_id) {
          const { data: seasonRental, error: seasonRentalError } = await supabase
            .from('rental_access')
            .select('id, expires_at, status')
            .eq('user_id', user.id)
            .eq('season_id', content.season_id)
            .eq('status', 'paid')
            .is('revoked_at', null)
            .gt('expires_at', now)
            .maybeSingle();

          rentalAccess = seasonRental;
          rentalAccessError = seasonRentalError;
        }
      } else {
        const { data, error } = await supabase
        .from('rental_access')
        .select('id, expires_at, status')
        .eq('user_id', user.id)
          .eq('movie_id', contentId)
        .eq('status', 'paid')
        .is('revoked_at', null)
        .gt('expires_at', now)
        .maybeSingle();

        rentalAccess = data;
        rentalAccessError = error;
      }

      if (rentalAccessError && rentalAccessError.code !== 'PGRST116') {
        console.error('Rental access check error:', rentalAccessError);
      }

      // Match rental-access' legacy compatibility for both movies and episodes.
      let legacyRental = null;
      if (!rentalAccess) {
        const { data: rental, error: rentalError } = await supabase
          .from('rentals')
          .select('id, expires_at, user_id, content_id, content_type, status')
          .eq('user_id', user.id)
          .eq('content_id', contentId)
          .eq('content_type', contentType)
          .in('status', ['completed', 'active', 'paid'])
          .gte('expires_at', now)
          .maybeSingle();

        if (rentalError && rentalError.code !== 'PGRST116') {
          console.error('Legacy rental check error:', rentalError);
        }
        legacyRental = rental;
      }

      console.log('Access check for user:', {
        userId: user.id,
        contentId,
        contentType,
        hasRentalAccess: !!rentalAccess,
        hasLegacyRental: !!legacyRental,
        hasPurchase: !!purchase,
        currentTime: now
      });

      if (!purchase && !rentalAccess && !legacyRental) {
        console.error('Access denied:', {
          userId: user.id,
          contentId,
          contentType,
          hasPurchase: !!purchase,
          hasRentalAccess: !!rentalAccess,
          hasLegacyRental: !!legacyRental,
        });

        // Build a more informative error message
        const errorDetails = {
          error: 'Access denied. Purchase or rent this content to watch.',
          debug: {
            contentId,
            contentType,
            hasPurchase: !!purchase,
            hasRentalAccess: !!rentalAccess,
            hasLegacyRental: !!legacyRental,
          }
        };

        return new Response(
          JSON.stringify(errorDetails),
          { status: 403, headers: corsHeaders }
        );
      }
      if (!purchase) {
        entitlementExpiresAt = Date.parse(rentalAccess?.expires_at || legacyRental?.expires_at || '');
        if (!Number.isFinite(entitlementExpiresAt)) entitlementExpiresAt = Date.now();
      }
    }

    if (!content.video_url) {
      return new Response(
        JSON.stringify({ error: 'Video file not available' }),
        { status: 404, headers: corsHeaders }
      );
    }

    const videoUrl = content.video_url;

    // Check if it's a Backblaze URL (must contain backblaze domains)
    const isBackblazeUrl = videoUrl.includes('backblazeb2.com') || videoUrl.includes('b2cdn.com');

    if (isBackblazeUrl) {
      const {
        keyId: b2KeyId,
        appKey: b2AppKey,
        bucketName: b2BucketName,
        bucketId: configuredB2BucketId,
      } = getB2Credentials();
      let filePath = b2BucketName ? b2FilePath(videoUrl, b2BucketName) : null;
      let fileId: string | null = null;
      try {
        const parsedVideoUrl = new URL(videoUrl);
        if (parsedVideoUrl.pathname.includes('b2_download_file_by_id')) {
          fileId = parsedVideoUrl.searchParams.get('fileId');
        }
      } catch {
        fileId = null;
      }
      const now = Date.now();
      const streamTokenLifetime = streamTokenExpiresAt
        ? Math.floor((streamTokenExpiresAt - now) / 1000)
        : null;
      const requestedLifetime = directDelivery || isStreamingRequest
        ? nativeStreamLifetime(entitlementExpiresAt)
        : Math.max(1, Math.floor(expiryHours * 3600));
      const entitlementLifetime = entitlementExpiresAt === null
        ? requestedLifetime
        : Math.floor((entitlementExpiresAt - now) / 1000);
      const lifetime = Math.min(
        requestedLifetime,
        entitlementLifetime,
        streamTokenLifetime ?? Number.POSITIVE_INFINITY,
      );

      if (lifetime < 1) {
        return new Response(JSON.stringify({ error: 'Rental access expired' }), { status: 403, headers: corsHeaders });
      }

      if ((filePath || fileId) && b2KeyId && b2AppKey && b2BucketName) {
        try {
          const authData = await getCachedB2Authorization(b2KeyId, b2AppKey);
          let resolvedFilePath = filePath;
          let resolvedB2BucketId: string | null = configuredB2BucketId;

          if (fileId) {
            const fileInfo = await getB2FileInfo(authData, fileId);
            resolvedFilePath = fileInfo.fileName;
            resolvedB2BucketId = fileInfo.bucketId;
          } else {
            resolvedB2BucketId = await resolveB2BucketId(
              authData,
              b2BucketName,
              configuredB2BucketId,
            );
          }

          if (!resolvedFilePath || !resolvedB2BucketId) {
            throw new Error('Could not resolve Backblaze file or bucket');
          }

          const downloadAuthorization = await getB2DownloadAuthorization(
            authData,
            resolvedB2BucketId,
            resolvedFilePath,
            lifetime,
          );
          // Private download authorizations from b2_get_download_authorization
          // are for by-name downloads. The by-id API endpoint does not support
          // browser CORS for private buckets, so resolve the ID and serve by name.
          const signedUrl = fileId
            ? buildB2DownloadUrl(
                authData.downloadUrl,
                b2BucketName,
                resolvedFilePath,
                downloadAuthorization,
              )
            : new URL(videoUrl).pathname.includes('/file/')
              ? buildB2DirectDownloadUrl(videoUrl, downloadAuthorization)
              : buildB2DownloadUrl(
                  authData.downloadUrl,
                  b2BucketName,
                  resolvedFilePath,
                  downloadAuthorization,
                );
          const expiresAt = new Date(now + lifetime * 1000).toISOString();
          const streamToken = directDelivery
            ? await signStreamToken({
                userId: user.id,
                contentId,
                contentType,
                exp: Math.floor((now + lifetime * 1000) / 1000),
              }, supabaseKey)
            : null;

          if (isStreamingRequest) {
            return new Response(null, {
              status: 302,
              headers: {
                ...corsHeaders,
                Location: signedUrl,
                'Cache-Control': 'private, no-store',
                'X-Signed-Url-Expires': expiresAt,
              },
            });
          }

          return new Response(
            JSON.stringify({
              success: true,
              signedUrl,
              streamUrl: streamToken
                ? buildStreamUrl(req, contentId, contentType, streamToken)
                : undefined,
              expiresAt,
              message: 'Authorized Backblaze stream URL generated successfully',
              source: 'backblaze-signed',
            }),
            {
              headers: {
                ...corsHeaders,
                'Cache-Control': 'private, no-store',
                'X-Signed-Url-Expires': expiresAt,
              },
            },
          );
        } catch (signingError) {
          const detail = signingError instanceof Error ? signingError.message : String(signingError);
          const missingShareFiles = detail.includes('requires the shareFiles key capability');
          console.error('Backblaze signing failed:', {
            contentId,
            contentType,
            error: detail,
          });
          return new Response(JSON.stringify({
            error: 'Unable to authorize this Backblaze stream',
            source: 'backblaze-signing-unavailable',
            reason: missingShareFiles
              ? 'backblaze_share_files_permission_required'
              : 'backblaze_signing_failed',
            detail: missingShareFiles
              ? 'The Backblaze application key must include shareFiles and readFiles capabilities.'
              : detail,
          }), {
            status: 503,
            headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          });
        }
      }

      if (isStreamingRequest || directDelivery) {
        if (!filePath) {
          console.error('Backblaze file path could not be resolved:', {
            contentId,
            contentType,
            videoUrl,
            bucketName: b2BucketName,
          });
          return new Response(JSON.stringify({
            error: 'Unable to map this media URL to the configured Backblaze bucket',
            source: 'backblaze-file-path-unavailable',
            reason: 'invalid_backblaze_file_path',
          }), {
            status: 503,
            headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          });
        }

        if (!b2KeyId || !b2AppKey || !b2BucketName) {
          console.error('Backblaze signing configuration is incomplete:', {
            contentId,
            contentType,
            missing: {
              keyId: !b2KeyId,
              appKey: !b2AppKey,
              bucketName: !b2BucketName,
            },
          });
          return new Response(JSON.stringify({
            error: 'Native video signing is not configured',
            source: 'backblaze-signing-unavailable',
            reason: 'missing_backblaze_configuration',
          }), {
            status: 503,
            headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          });
        }
      }

      return new Response(JSON.stringify({
        error: 'Unable to generate a Backblaze stream URL',
        source: 'backblaze-signing-unavailable',
      }), {
        status: 503,
        headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
      });
    }

    if (!isBackblazeUrl) {
      // Legacy Supabase storage support
      const requestedLifetime = directDelivery
        ? nativeStreamLifetime(entitlementExpiresAt)
        : Math.max(1, Math.floor(expiryHours * 3600));
      const entitlementLifetime = entitlementExpiresAt === null
        ? requestedLifetime
        : Math.floor((entitlementExpiresAt - Date.now()) / 1000);
      const expiresIn = Math.min(requestedLifetime, entitlementLifetime);
      if (expiresIn < 1) {
        return new Response(JSON.stringify({ error: 'Rental access expired' }), { status: 403, headers: corsHeaders });
      }
      const { data: signedUrlData, error: signedUrlError } = await supabase.storage
        .from('videos')
        .createSignedUrl(videoUrl, expiresIn);

      if (signedUrlError) {
        console.error('Signed URL creation error:', signedUrlError);
        return new Response(
          JSON.stringify({ error: 'Failed to generate video URL' }),
          { status: 500, headers: corsHeaders }
        );
      }

      const expiresAt = new Date(Date.now() + (expiresIn * 1000)).toISOString();
      const streamToken = directDelivery
        ? await signStreamToken({
            userId: user.id,
            contentId,
            contentType,
            exp: Math.floor((Date.now() + expiresIn * 1000) / 1000),
          }, supabaseKey)
        : null;

      if (isStreamingRequest) {
        return new Response(null, {
          status: 302,
          headers: {
            ...corsHeaders,
            Location: signedUrlData.signedUrl,
            'Cache-Control': 'private, no-store',
            'X-Signed-Url-Expires': expiresAt,
          },
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          signedUrl: signedUrlData.signedUrl,
          streamUrl: streamToken
            ? buildStreamUrl(req, contentId, contentType, streamToken)
            : undefined,
          expiresAt,
          message: 'Video URL generated successfully (Supabase)',
          source: 'supabase'
        }),
        {
          headers: {
            ...corsHeaders,
            'Cache-Control': 'private, no-store',
            'X-Signed-Url-Expires': expiresAt
          }
        }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Unsupported video URL format' }),
      { status: 400, headers: corsHeaders }
    );

  } catch (error) {
    console.error('Get video URL function error:', {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      type: typeof error
    });
    return new Response(
      JSON.stringify({
        error: 'Internal server error',
        details: error instanceof Error ? error.message : String(error)
      }),
      { status: 500, headers: corsHeaders }
    );
  }
});
