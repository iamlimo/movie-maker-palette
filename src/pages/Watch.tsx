import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { VideoPlayer } from "@/components/VideoPlayer";
import { usePlatform } from "@/hooks/usePlatform";
import { Loader2 } from "lucide-react";
import { resolveWatchPath } from "@/lib/watchPaths";
import { useVideoProgress } from "@/hooks/useVideoProgress";

const STREAM_URL_CACHE_PREFIX = "signature_tv_stream_url:v3:";
const STREAM_URL_CACHE_TTL_MS = 90 * 60 * 1000;

const isUnsupportedB2ByIdUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.hostname.endsWith(".backblazeb2.com") &&
      /\/b2api\/v\d+\/b2_download_file_by_id$/.test(url.pathname);
  } catch {
    return false;
  }
};

type StreamResolution = { url: string } | { error: string };

const getSafeStreamError = async (error: unknown): Promise<string> => {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    const body = await context.clone().json().catch(() => null) as {
      error?: unknown;
      reason?: unknown;
    } | null;
    if (body?.reason === "backblaze_share_files_permission_required") {
      return "Backblaze key is missing the shareFiles permission. Update the key and redeploy get-video-url.";
    }
    const allowedMessages = new Set([
      "Invalid authentication token",
      "Content not found",
      "Content not available",
      "Access denied. Purchase or rent this content to watch.",
      "Rental access expired",
      "Video file not available",
      "Unable to authorize this Backblaze stream",
      "Native video signing is not configured",
      "Failed to generate video URL",
    ]);
    const message = typeof body?.error === "string" && allowedMessages.has(body.error)
      ? body.error
      : "Stream authorization was rejected by the server";
    return `${message} (HTTP ${context.status})`;
  }

  return error instanceof Error
    ? `Stream authorization request failed: ${error.message}`
    : "Stream authorization request failed. Check your connection and retry.";
};

const parseStreamResponse = (value: unknown): Record<string, unknown> | null => {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return null;
    }
  }

  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
};

const withTimeout = <T,>(
  promise: PromiseLike<T>,
  label: string,
  timeoutMs: number,
  onTimeout?: () => void,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timeoutId = window.setTimeout(
      () => {
        onTimeout?.();
        reject(new Error(`${label} timed out after ${timeoutMs}ms`));
      },
      timeoutMs,
    );

    Promise.resolve(promise).then(
      (value) => {
        window.clearTimeout(timeoutId);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timeoutId);
        reject(error);
      },
    );
  });

const getCachedStreamUrl = (contentId: string, scope = "web") => {
  try {
    const raw = window.sessionStorage.getItem(
      `${STREAM_URL_CACHE_PREFIX}${scope}:${contentId}`,
    );
    if (!raw) return null;
    const cached = JSON.parse(raw) as { url?: string; expiresAt?: number };
    if (
      cached.url &&
      !isUnsupportedB2ByIdUrl(cached.url) &&
      cached.expiresAt &&
      cached.expiresAt > Date.now()
    ) {
      return cached.url;
    }
    window.sessionStorage.removeItem(`${STREAM_URL_CACHE_PREFIX}${scope}:${contentId}`);
  } catch {
    // Session storage is an optimization; playback must not depend on it.
  }
  return null;
};

const cacheStreamUrl = (
  contentId: string,
  url: string,
  expiresAt?: string,
  scope = "web",
) => {
  try {
    const parsedExpiry = expiresAt
      ? Date.parse(expiresAt)
      : Date.now() + STREAM_URL_CACHE_TTL_MS;
    window.sessionStorage.setItem(
      `${STREAM_URL_CACHE_PREFIX}${scope}:${contentId}`,
      JSON.stringify({
        url,
        expiresAt:
          Number.isFinite(parsedExpiry) && parsedExpiry > Date.now()
            ? parsedExpiry
            : Date.now() + STREAM_URL_CACHE_TTL_MS,
      }),
    );
  } catch {
    // Ignore private-mode/storage failures.
  }
};

const Watch = () => {
  const { contentType, contentId } = useParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isNative } = usePlatform();
  const isRestartRequested = searchParams.get("restart") === "1";
  const progressContentType = contentType === "episode" ? "episode" : "movie";
  const { getLastPosition, saveProgress } = useVideoProgress(
    contentId ?? "",
    progressContentType,
  );
  const streamScope = isNative ? `native-direct:${user?.id ?? ""}` : "web";
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState("Access Denied");
  const [retryAttempt, setRetryAttempt] = useState<number | null>(null);
  const [content, setContent] = useState<unknown>(null);
  const [resumePosition, setResumePosition] = useState(0);
  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);

  // Prevent in-flight async calls from older route params overwriting newer UI state
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const nativePlaybackRetryRef = useRef(false);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const guardSetState = (requestId: unknown) => {
    return (
      isMountedRef.current &&
      typeof requestId === "number" &&
      requestId === requestIdRef.current
    );
  };

  useEffect(() => {
    // New params => invalidate previous async work
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;

    // Reset UI to avoid showing stale Access Denied while new check starts
    setLoading(true);
    setError(null);
    setErrorTitle("Access Denied");
    setContent(null);
    setVideoUrl(null);
    setResumePosition(0);
    setRetryAttempt(null);
    nativePlaybackRetryRef.current = false;

    if (authLoading) return;

    if (!user) {
      navigate("/auth");
      return;
    }

    if (!contentType || !contentId) {
      if (guardSetState(requestId)) {
        setErrorTitle("Access Denied");
        setError("Invalid content");
        setLoading(false);
      }
      return;
    }

    checkAccessAndLoad(requestId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user, contentType, contentId, navigate, isRestartRequested]);

  const resolveVideoUrlSafely = async (
    request: Promise<{ data?: unknown; error?: { message?: string } | null }>,
    requestLabel: string,
  ): Promise<StreamResolution> => {
    try {
      const { data, error } = await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          setTimeout(() => {
            reject(new Error(`${requestLabel} timed out`));
          }, 8000);
        }),
      ]);

      if (error) {
        const safeError = await getSafeStreamError(error);
        console.warn(`[Watch] ${requestLabel} failed:`, {
          error: safeError,
        });
        return { error: safeError };
      }

      const raw = parseStreamResponse(data);
      const rawData = parseStreamResponse(raw?.data);
      const signedUrl =
        typeof raw?.signedUrl === "string"
          ? raw.signedUrl
          : typeof rawData?.signedUrl === "string"
            ? rawData.signedUrl
            : null;
      const streamUrl =
        typeof raw?.streamUrl === "string"
          ? raw.streamUrl
          : typeof rawData?.streamUrl === "string"
            ? rawData.streamUrl
            : null;
      const expiresAt =
        typeof raw?.expiresAt === "string"
          ? raw.expiresAt
          : typeof rawData?.expiresAt === "string"
            ? rawData.expiresAt
            : undefined;
      // Native WebViews should fetch the signed object URL directly. Routing
      // every media byte-range request through the Edge Function redirect is
      // fragile on WKWebView and Android WebView.
      const resolvedUrl = signedUrl || streamUrl;
      if (resolvedUrl && isUnsupportedB2ByIdUrl(resolvedUrl)) {
        console.error(
          "[Watch] get-video-url returned a private Backblaze by-ID URL, which cannot be played in a browser.",
        );
        return {
          error: "The video service returned an unsupported Backblaze by-ID URL. Redeploy get-video-url and retry.",
        };
      }
      if (resolvedUrl && signedUrl && contentId) {
        cacheStreamUrl(contentId, resolvedUrl, expiresAt, streamScope);
      }
      return resolvedUrl
        ? { url: resolvedUrl }
        : { error: "The server returned no authorized playback URL." };
    } catch (error) {
      console.warn(`[Watch] ${requestLabel} timed out or failed:`, error);
      const cachedUrl = contentId ? getCachedStreamUrl(contentId, streamScope) : null;
      return cachedUrl
        ? { url: cachedUrl }
        : {
            error: error instanceof Error && error.message.includes("timed out")
              ? "Stream authorization timed out. Check your connection and retry."
              : "Stream authorization failed. Check your connection and retry.",
          };
    }
  };

  const checkAccessAndLoad = async (requestId: number) => {
    try {
      if (!guardSetState(requestId)) return;

      let hasAccess = false;
      let retryCount = 0;
      // Entitlements may be written slightly after checkout/webhook completes.
      // Season rentals are more prone to this race condition, so we give them
      // a longer retry window before showing Access Denied.
      const maxRetries = isNative ? 4 : 1;
      const baseDelay = 500;

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const accessToken = session?.access_token;

      if (!accessToken) {
        if (guardSetState(requestId)) {
          setErrorTitle("Access Denied");
          setError("Please sign in again to continue");
          setLoading(false);
        }
        return;
      }

      // 1. Access Guard (edge function is the canonical entitlement checker)
      // This avoids false negatives caused by RPC timing/episode delegation.
      while (retryCount < maxRetries) {
        if (guardSetState(requestId)) setRetryAttempt(retryCount + 1);

        let accessData: unknown = null;
        let accessError: { message?: string } | null = null;
        try {
          const controller = new AbortController();
          const result = await withTimeout(
            supabase.functions.invoke("rental-access", {
              body: {
                content_id: contentId,
                content_type: contentType,
              },
              headers: { Authorization: `Bearer ${accessToken}` },
              signal: controller.signal,
            }),
            "Rental verification",
            10000,
            () => controller.abort(),
          );
          accessData = result.data;
          accessError = result.error;
        } catch (verificationError) {
          console.warn("[Watch] rental-access request failed:", verificationError);
          accessError = {
            message: verificationError instanceof Error
              ? verificationError.message
              : String(verificationError),
          };
        }

        const hasAccessNow = (() => {
          if (!accessData || typeof accessData !== "object") return false;
          const row = accessData as Record<string, unknown>;
          return row["has_access"] === true;
        })();

        if (!accessError && hasAccessNow) {
          hasAccess = true;
          if (guardSetState(requestId)) setRetryAttempt(null);
          break;
        }

        retryCount++;
        if (retryCount < maxRetries) {
          // exponential backoff with cap
          const nextDelay = Math.min(
            2000,
            Math.round(baseDelay * Math.pow(1.5, retryCount)),
          );
          await new Promise((resolve) => setTimeout(resolve, nextDelay));
        }
      }

      if (!hasAccess) {
        if (!guardSetState(requestId)) return;
        setErrorTitle("Verification timed out");
        setError(
          "We couldn't confirm your rental yet. You can retry verification or return to the previous page.",
        );
        setLoading(false);
        setRetryAttempt(null);
        return;
      }

      const savedPosition = isRestartRequested ? 0 : await getLastPosition();
      if (guardSetState(requestId)) setResumePosition(savedPosition);

      // 2. Fetch content details with relational joins to prevent metadata gaps
      let contentData: unknown = null;
      if (contentType === "movie") {
        const { data } = await withTimeout(
          supabase
            .from("movies")
            .select("*")
            .eq("id", contentId)
            .single(),
          "Movie details",
          15000,
        );
        contentData = data;
      } else if (contentType === "episode") {
        // FIXED: Relational nested fetch to grab parent TV Show details natively
        const { data } = await withTimeout(
          supabase
            .from("episodes")
            .select(
              `
              *,
              seasons!inner (
                season_number,
                tv_shows!inner (
                  title,
                  thumbnail_url
                )
              )
            `,
            )
            .eq("id", contentId)
            .single(),
          "Episode details",
          15000,
        );
        contentData = data;
      } else if (contentType === "season") {
        const { data: seasonData, error: seasonError } = await withTimeout(
          supabase
            .from("seasons")
            .select("id, season_number, tv_show_id")
            .eq("id", contentId)
            .single(),
          "Season details",
          15000,
        );

        if (seasonError || !seasonData) {
          if (!guardSetState(requestId)) return;
          setErrorTitle("Video Unavailable");
          setError("Season not found");
          setLoading(false);
          return;
        }

        const { data: episodesData, error: episodesError } = await withTimeout(
          supabase
            .from("episodes")
            .select("id, episode_number")
            .eq("season_id", contentId)
            .order("episode_number", { ascending: true }),
          "Season episodes",
          15000,
        );

        if (episodesError || !episodesData || episodesData.length === 0) {
          if (!guardSetState(requestId)) return;
          const { data: showData } = await withTimeout(
            supabase
              .from("tv_shows")
              .select("slug")
              .eq("id", seasonData.tv_show_id)
              .maybeSingle(),
            "Show details",
            15000,
          );

          if (showData?.slug) {
            navigate(`/tvshow/${showData.slug}`);
            return;
          }
          if (!guardSetState(requestId)) return;
          setErrorTitle("Video Unavailable");
          setError("Season content structural mismatch");
          setLoading(false);
          return;
        }

        const resolvedPath = await withTimeout(
          resolveWatchPath("season", contentId, user.id),
          "Season playback route",
          15000,
        );
        navigate(resolvedPath, {
          replace: true,
        });
        return;
      }

      if (!contentData) {
        if (!guardSetState(requestId)) return;
        setErrorTitle("Video Unavailable");
        setError("Content metadata record could not be resolved");
        setLoading(false);
        setRetryAttempt(null);
        return;
      }

      setContent(contentData);

      // 3. Resolve Media Asset Streams
      let videoUrlData: { url: string } | null = null;

      if (contentType === "movie") {
        const cachedUrl = getCachedStreamUrl(contentId, streamScope);
        if (cachedUrl) {
          setVideoUrl(cachedUrl);
          setLoading(false);
          return;
        }

        const result = await resolveVideoUrlSafely(
          supabase.functions.invoke("get-video-url", {
            body: { movieId: contentId, delivery: isNative ? "direct" : "proxy" },
            headers: { Authorization: `Bearer ${accessToken}` },
          }),
          "movie stream lookup",
        );

        if ("error" in result) {
          if (!guardSetState(requestId)) return;
          setErrorTitle("Video Unavailable");
          setError(result.error);
          setLoading(false);
          return;
        }

        videoUrlData = result;
      } else if (contentType === "episode") {
        const cachedUrl = getCachedStreamUrl(contentId, streamScope);
        if (cachedUrl) {
          videoUrlData = { url: cachedUrl };
        } else {
          const result = await resolveVideoUrlSafely(
            supabase.functions.invoke("get-video-url", {
              body: {
                contentId,
                episodeId: contentId,
                contentType: "episode",
                expiryHours: 24,
                delivery: isNative ? "direct" : "proxy",
              },
              headers: { Authorization: `Bearer ${accessToken}` },
            }),
            "episode stream lookup",
          );

          if ("error" in result) {
            if (!guardSetState(requestId)) return;
            setErrorTitle("Video Unavailable");
            setError(result.error);
            setLoading(false);
            return;
          }

          videoUrlData = result;
        }

        if (!isNative) void prefetchAdjacentEpisodeStreams(contentId, accessToken);
      }

      if (!videoUrlData?.url) {
        if (!guardSetState(requestId)) return;
        setErrorTitle("Video Unavailable");
        setError("Stream URI resolution failed");
        setLoading(false);
        return;
      }

      if (!guardSetState(requestId)) return;
      setVideoUrl(videoUrlData.url);
      setRetryAttempt(null);
      setLoading(false);
    } catch (err) {
      if (!guardSetState(requestId)) return;
      console.error("Critical crash inside playback thread:", err);
      setErrorTitle("Video Unavailable");
      setError(
        err instanceof Error && err.message.includes("timed out")
          ? "Playback setup timed out. Check your connection and retry."
          : "An unexpected error occurred while setting up the player",
      );
      setLoading(false);
      setRetryAttempt(null);
    }
  };

  const prefetchAdjacentEpisodeStreams = async (
    episodeId: string,
    accessToken: string,
    nextOnly = false,
    requestId = requestIdRef.current,
  ) => {
    try {
      const { data: currentEpisode } = await supabase
        .from("episodes")
        .select("season_id, episode_number")
        .eq("id", episodeId)
        .maybeSingle();

      if (!currentEpisode?.season_id || !guardSetState(requestId)) return;

      const { data: siblings } = await supabase
        .from("episodes")
        .select("id, episode_number")
        .eq("season_id", currentEpisode.season_id)
        .order("episode_number", { ascending: true });

      const currentIndex = siblings?.findIndex((episode) => episode.id === episodeId) ?? -1;
      if (currentIndex < 0 || !siblings) return;
      if (!guardSetState(requestId)) return;

      const adjacentIds = siblings
        .slice(nextOnly ? currentIndex + 1 : Math.max(0, currentIndex - 1), nextOnly ? currentIndex + 2 : currentIndex + 3)
        .map((episode) => episode.id)
        .filter((id) => id !== episodeId && !getCachedStreamUrl(id, streamScope));

      await Promise.all(
        adjacentIds.map(async (id) => {
          try {
            const { data, error } = await supabase.functions.invoke("get-video-url", {
              body: { contentId: id, episodeId: id, contentType: "episode", expiryHours: 24, delivery: nextOnly ? "direct" : "proxy" },
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!error) {
              const signedUrl =
                typeof data?.signedUrl === "string" ? data.signedUrl : null;
              if (signedUrl) {
                cacheStreamUrl(id, signedUrl, undefined, streamScope);
              }
            }
          } catch (err) {
            console.warn("Adjacent stream prefetch error:", err);
          }
        }),
      );
    } catch (err) {
      console.warn("Adjacent stream prefetch error:", err);
    }
  };

  const manualRetry = () => {
    if (contentId) {
      try {
        window.sessionStorage.removeItem(
          `${STREAM_URL_CACHE_PREFIX}${streamScope}:${contentId}`,
        );
      } catch {
        // Cache cleanup is best-effort; the resolver can still fetch a fresh URL.
      }
    }
    const newRequestId = requestIdRef.current + 1;
    requestIdRef.current = newRequestId;
    setLoading(true);
    setError(null);
    setErrorTitle("Access Denied");
    setRetryAttempt(null);
    void checkAccessAndLoad(newRequestId);
  };

  const retryNativePlaybackOnce = () => {
    if (!isNative || nativePlaybackRetryRef.current) return;
    nativePlaybackRetryRef.current = true;
    manualRetry();
  };

  const retryPlayerManually = () => {
    nativePlaybackRetryRef.current = false;
    manualRetry();
  };

  const isLoading = loading || retryAttempt !== null;
  const typedContent = content as null | {
    title?: string;
    thumbnail_url?: string;
    subtitle_url?: string;
    episode_number?: number | string;
    seasons?: {
      season_number?: number | string;
      tv_shows?: { title?: string; thumbnail_url?: string };
    };
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 flex h-screen w-screen items-center justify-center bg-black text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">
            {retryAttempt ? `Verifying rental (${retryAttempt})...` : "Preparing video..."}
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="fixed inset-0 z-50 flex h-screen w-screen items-center justify-center bg-black px-6 text-white">
        <div className="w-full max-w-md rounded-xl border border-white/10 bg-zinc-950 p-6 text-center">
          <h1 className="text-xl font-semibold">{errorTitle}</h1>
          <p className="mt-2 text-sm text-zinc-300">{error}</p>
          <div className="mt-5 flex justify-center gap-3">
            <button type="button" onClick={() => navigate(-1)} className="rounded-md border border-white/20 px-4 py-2 text-sm">
              Go Back
            </button>
            <button type="button" onClick={manualRetry} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!typedContent) {
    return (
      <div className="fixed inset-0 z-50 flex h-screen w-screen items-center justify-center bg-black px-6 text-white">
        <div className="text-center">
          <h1 className="text-xl font-semibold">Video Unavailable</h1>
          <p className="mt-2 text-sm text-zinc-300">Content metadata could not be loaded.</p>
        </div>
      </div>
    );
  }

  const contentTitle = contentType === "movie"
    ? typedContent.title ?? "Untitled Movie"
    : `${typedContent.seasons?.tv_shows?.title ?? "Show"} - S${typedContent.seasons?.season_number ?? ""}E${typedContent.episode_number ?? ""}: ${typedContent.title ?? "Untitled Episode"}`;

  const contentPoster = contentType === "movie"
    ? typedContent.thumbnail_url ?? ""
    : typedContent.seasons?.tv_shows?.thumbnail_url ?? typedContent.thumbnail_url ?? "";

  return (
    <div className={isNative ? "fixed inset-0 h-screen w-screen bg-black" : "flex h-full flex-col"}>
      <div className={isNative ? "h-full w-full" : "flex-1"}>
        <VideoPlayer
          key={videoUrl}
          src={videoUrl ?? ""}
          contentId={contentId ?? ""}
          contentType={contentType === "episode" ? "episode" : "movie"}
          initialPlaybackPosition={resumePosition}
          onProgressSave={saveProgress}
          title={contentTitle}
          poster={contentPoster}
          subtitleUrl={typedContent.subtitle_url}
          autoPlay={!isNative}
          immersive={isNative}
          className="h-full w-full"
          onPlaybackError={isNative ? retryNativePlaybackOnce : undefined}
          onRetry={retryPlayerManually}
        />
      </div>
      {!isNative && <div className="p-4"><h1 className="text-2xl font-bold">{contentTitle}</h1></div>}
    </div>
  );
};

export default Watch;
