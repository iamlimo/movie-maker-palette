import { useState, useEffect, useRef } from "react";
import { useParams, useLocation, useNavigate, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { VideoPlayer } from "@/components/VideoPlayer";
import { usePlatform } from "@/hooks/usePlatform";
import { Loader2 } from "lucide-react";
import { resolveWatchPath } from "@/lib/watchPaths";

const STREAM_URL_CACHE_PREFIX = "signature_tv_stream_url:v2:";
const STREAM_URL_CACHE_TTL_MS = 90 * 60 * 1000;

const getCachedStreamUrl = (contentId: string, scope = "web") => {
  try {
    const raw = window.sessionStorage.getItem(
      `${STREAM_URL_CACHE_PREFIX}${scope}:${contentId}`,
    );
    if (!raw) return null;
    const cached = JSON.parse(raw) as { url?: string; expiresAt?: number };
    if (cached.url && cached.expiresAt && cached.expiresAt > Date.now()) {
      return cached.url;
    }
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

const clearCachedStreamUrl = (contentId: string, scope = "web") => {
  try {
    window.sessionStorage.removeItem(`${STREAM_URL_CACHE_PREFIX}${scope}:${contentId}`);
  } catch {
    // Session storage is an optimization; playback must not depend on it.
  }
};

const Watch = () => {
  const { contentType, contentId } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { isNative, isIOS, isAndroid } = usePlatform();
  const streamScope = isNative ? `native-direct:${user?.id ?? ""}` : "web";
  const prefetchRequestRef = useRef<number | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState("Access Denied");
  const [retryAttempt, setRetryAttempt] = useState<number | null>(null);
  const [content, setContent] = useState<unknown>(null);
  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);

  // Prevent in-flight async calls from older route params overwriting newer UI state
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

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
  }, [user, contentType, contentId, navigate]);

  const resolveVideoUrlSafely = async (
    request: Promise<{ data?: any; error?: { message?: string } | null }>,
    fallbackUrl: string | null,
    requestLabel: string,
  ): Promise<{ url: string } | null> => {
    try {
      const { data, error } = await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          setTimeout(() => {
            reject(new Error(`${requestLabel} timed out`));
          }, 8000);
        }),
      ]);

      const raw = data as Record<string, unknown> | null;
      if (error) {
        console.warn(`[Watch] ${requestLabel} failed:`, {
          error,
          response: raw,
        });
        const signedUrlFromError =
          typeof raw?.signedUrl === "string"
            ? raw.signedUrl
            : null;
        if (signedUrlFromError) {
          return { url: signedUrlFromError };
        }
        // Native direct playback must not be blocked by signing-service errors.
        // Rental entitlement was already validated by rental-access and get-video-url.
        return fallbackUrl ? { url: fallbackUrl } : null;
      }

      const signedUrl =
        typeof raw?.signedUrl === "string"
          ? raw.signedUrl
          : typeof raw?.data === "object" && raw.data && typeof (raw.data as { signedUrl?: unknown }).signedUrl === "string"
            ? (raw.data as { signedUrl: string }).signedUrl
            : null;
      const expiresAt =
        typeof raw?.expiresAt === "string"
          ? raw.expiresAt
          : typeof raw?.data === "object" && raw.data && typeof (raw.data as { expiresAt?: unknown }).expiresAt === "string"
            ? (raw.data as { expiresAt: string }).expiresAt
            : undefined;

      const resolvedUrl = signedUrl || fallbackUrl;
      if (resolvedUrl && signedUrl && contentId) {
        cacheStreamUrl(contentId, resolvedUrl, expiresAt, streamScope);
      }
      return resolvedUrl ? { url: resolvedUrl } : null;
    } catch (error) {
      console.warn(`[Watch] ${requestLabel} timed out or failed:`, error);
      const cachedUrl = contentId ? getCachedStreamUrl(contentId, streamScope) : null;
      return cachedUrl ? { url: cachedUrl } : fallbackUrl ? { url: fallbackUrl } : null;
    }
  };

  const checkAccessAndLoad = async (requestId: number) => {
    try {
      if (!guardSetState(requestId)) return;

      let hasAccess = false;
      let retryCount = 0;
      const routeState = location.state as { fromSeasonId?: string } | null;
      const fromSeasonId = routeState?.fromSeasonId;

      // Entitlements may be written slightly after checkout/webhook completes.
      // Season rentals are more prone to this race condition, so we give them
      // a longer retry window before showing Access Denied.
      const isSeasonWatch = contentType === "season";
      const isEpisodeAfterSeasonRedirect =
        contentType === "episode" && !!fromSeasonId;
      const maxRetries = isSeasonWatch || isEpisodeAfterSeasonRedirect ? 20 : 8;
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
        const { data: accessData, error: accessError } =
          await supabase.functions.invoke("rental-access", {
            body: {
              content_id: contentId,
              content_type: contentType,
            },
            headers: { Authorization: `Bearer ${accessToken}` },
          });

        // expose retry progress for UI feedback
        if (guardSetState(requestId)) setRetryAttempt(retryCount + 1);

        const hasAccessNow = (() => {
          if (!accessData || typeof accessData !== "object") return false;
          const row = accessData as Record<string, unknown>;
          return row["has_access"] === true;
        })();

        if (!accessError && hasAccessNow) {
          hasAccess = true;
          break;
        }

        if (contentType === "episode") {
          const seasonId =
            fromSeasonId ||
            (await (async () => {
              const { data: episodeData } = await supabase
                .from("episodes")
                .select("season_id")
                .eq("id", contentId)
                .maybeSingle();
              return episodeData?.season_id || null;
            })());

          if (seasonId) {
            const { data: seasonAccessData, error: seasonAccessError } =
              await supabase.functions.invoke("rental-access", {
                body: {
                  content_id: seasonId,
                  content_type: "season",
                },
                headers: { Authorization: `Bearer ${accessToken}` },
              });

            const hasSeasonAccess =
              !seasonAccessError &&
              !!seasonAccessData &&
              typeof seasonAccessData === "object" &&
              (seasonAccessData as Record<string, unknown>)["has_access"] ===
                true;

            if (hasSeasonAccess) {
              hasAccess = true;
              break;
            }
          }
        }

        if (retryCount === 0) {
          const now = new Date().toISOString();

          if (contentType === "movie") {
            const [{ data: movieRental }, { data: moviePurchase }] = await Promise.all([
              supabase
                .from("rental_access")
                .select("id, expires_at")
                .eq("user_id", user.id)
                .eq("movie_id", contentId)
                .eq("status", "paid")
                .is("revoked_at", null)
                .gt("expires_at", now)
                .limit(1)
                .maybeSingle(),
              supabase
                .from("purchases")
                .select("id")
                .eq("user_id", user.id)
                .eq("content_id", contentId)
                .eq("content_type", "movie")
                .limit(1)
                .maybeSingle(),
            ]);

            if (movieRental || moviePurchase) {
              hasAccess = true;
              break;
            }
          }

          if (contentType === "episode") {
            const { data: episodeData } = await supabase
              .from("episodes")
              .select("season_id")
              .eq("id", contentId)
              .maybeSingle();

            const [{ data: episodeRental }, { data: episodePurchase }, { data: seasonRental }] =
              await Promise.all([
                supabase
                  .from("rental_access")
                  .select("id, expires_at")
                  .eq("user_id", user.id)
                  .eq("episode_id", contentId)
                  .eq("status", "paid")
                  .is("revoked_at", null)
                  .gt("expires_at", now)
                  .limit(1)
                  .maybeSingle(),
                supabase
                  .from("purchases")
                  .select("id")
                  .eq("user_id", user.id)
                  .eq("content_id", contentId)
                  .eq("content_type", "episode")
                  .limit(1)
                  .maybeSingle(),
                episodeData?.season_id
                  ? supabase
                      .from("rental_access")
                      .select("id, expires_at")
                      .eq("user_id", user.id)
                      .eq("season_id", episodeData.season_id)
                      .eq("status", "paid")
                      .is("revoked_at", null)
                      .gt("expires_at", now)
                      .limit(1)
                      .maybeSingle()
                  : Promise.resolve({ data: null, error: null }),
              ]);

            if (episodeRental || episodePurchase || seasonRental) {
              hasAccess = true;
              break;
            }
          }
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

      // 2. Fetch content details with relational joins to prevent metadata gaps
      let contentData: unknown = null;
      if (contentType === "movie") {
        const { data } = await supabase
          .from("movies")
          .select("*")
          .eq("id", contentId)
          .single();
        contentData = data;
      } else if (contentType === "episode") {
        // FIXED: Relational nested fetch to grab parent TV Show details natively
        const { data } = await supabase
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
          .single();
        contentData = data;
      } else if (contentType === "season") {
        const { data: seasonData, error: seasonError } = await supabase
          .from("seasons")
          .select("id, season_number, tv_show_id")
          .eq("id", contentId)
          .single();

        if (seasonError || !seasonData) {
          if (!guardSetState(requestId)) return;
          setErrorTitle("Video Unavailable");
          setError("Season not found");
          setLoading(false);
          return;
        }

        const { data: episodesData, error: episodesError } = await supabase
          .from("episodes")
          .select("id, episode_number")
          .eq("season_id", contentId)
          .order("episode_number", { ascending: true });

        if (episodesError || !episodesData || episodesData.length === 0) {
          if (!guardSetState(requestId)) return;
          const { data: showData } = await supabase
            .from("tv_shows")
            .select("slug")
            .eq("id", seasonData.tv_show_id)
            .maybeSingle();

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

        const resolvedPath = await resolveWatchPath(
          "season",
          contentId,
          user.id,
        );
        navigate(resolvedPath, {
          replace: true,
          state: { fromSeasonId: contentId },
        });
        return;
      }

      if (!contentData) {
        if (!guardSetState(requestId)) return;
        setErrorTitle("Video Unavailable");
        setError("Content metadata record could not be resolved");
        setLoading(false);
        return;
      }

      setContent(contentData);

      // 3. Resolve Media Asset Streams
      let videoUrlData: { url: string } | null = null;

      const typedContentData = contentData as { video_url?: string } | null;
      const fallbackUrl = typedContentData?.video_url ?? null;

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
          fallbackUrl,
          "movie stream lookup",
        );

        if (!result) {
          if (!guardSetState(requestId)) return;
          setErrorTitle("Video Unavailable");
          setError("Stream URI resolution failed");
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
            fallbackUrl,
            "episode stream lookup",
          );

          if (!result) {
            if (!guardSetState(requestId)) return;
            setErrorTitle("Video Unavailable");
            setError("Secure token generation failed for media stream");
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
      setError("An unexpected error occurred while setting up the player");
      setLoading(false);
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
        .eq("status", "approved")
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
            if (error) throw error;
            const signedUrl =
              typeof data?.signedUrl === "string" ? data.signedUrl : null;
            if (signedUrl) {
              cacheStreamUrl(id, signedUrl, undefined, streamScope);
            }
          } catch (error) {
            console.warn(`[Watch] prefetch stream lookup failed for ${id}:`, error);
          }
        }),
      );
    } catch (error) {
      console.warn("[Watch] prefetchAdjacentEpisodeStreams failed:", error);
    }
  };

  const handleRetry = () => {
    setError(null);
    setErrorTitle("Access Denied");
    setLoading(true);
    checkAccessAndLoad(requestIdRef.current);
  };

  const handlePlaybackError = () => {
    if (contentId) clearCachedStreamUrl(contentId, streamScope);
    const newRequestId = requestIdRef.current + 1;
    requestIdRef.current = newRequestId;
    setLoading(true);
    setError(null);
    setRetryAttempt(null);
    void checkAccessAndLoad(newRequestId);
  };

  const isEmbedded = location.pathname.startsWith("/embed/");

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-4 text-center">
        <h1 className="text-xl font-semibold text-red-600">{errorTitle}</h1>
        <p className="mt-2 text-sm text-gray-600">{error}</p>
        <button
          onClick={handleRetry}
          className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-primary rounded-md shadow-sm hover:bg-primary/90"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!content) {
    return null;
  }

  const typedContent = content as {
    title?: string;
    episode_number?: number;
    thumbnail_url?: string;
    seasons?: Array<{
      season_number?: number;
      episodes?: Array<{
        id?: string;
        episode_number?: number;
      }>;
    }>;
  };

  const hasSeasons = Array.isArray(typedContent.seasons) && typedContent.seasons.length > 0;
  const firstSeason = hasSeasons ? typedContent.seasons[0] : null;
  const hasEpisodes = Array.isArray(firstSeason?.episodes) && firstSeason.episodes.length > 0;

  const handleWatchNext = async () => {
    if (!hasEpisodes) return;
    const nextEpisode = firstSeason.episodes.find(
      (ep) => ep.id !== contentId && ep.episode_number === (typedContent.episode_number ?? 0) + 1,
    );
    if (!nextEpisode) return;
    const nextEpisodeId = nextEpisode.id;

    setLoading(true);
    setError(null);
    setErrorTitle("Access Denied");

    // Prefetch the next episode stream in the background
    prefetchAdjacentEpisodeStreams(nextEpisodeId, (await supabase.auth.getSession()).data.session.access_token, true);

    // Navigate to the next episode directly
    navigate(`/watch/episode/${nextEpisodeId}`, {
      replace: true,
      state: { fromSeasonId: contentId },
    });
  };

  return (
    <div className={isNative ? "fixed inset-0 h-screen w-screen bg-black" : "flex flex-col h-full"}>
      <div className={isNative ? "h-full w-full" : "flex-1"}>
        <VideoPlayer
          key={videoUrl}
          src={videoUrl ?? ""}
          contentId={contentId ?? ""}
          contentType={contentType as "movie" | "episode"}
          title={typedContent.title}
          poster={typedContent.thumbnail_url}
          autoPlay
          immersive={isNative}
          className="h-full w-full"
          onPlaybackError={handlePlaybackError}
        />
      </div>

      {!isNative && (
        <div className="p-4">
          <h1 className="text-2xl font-bold">{typedContent.title}</h1>

          {hasSeasons && (
            <div className="mt-4">
              <h2 className="text-xl font-semibold">Seasons</h2>
              <div className="mt-2 space-y-2">
                {typedContent.seasons.map((season) => (
                  <div
                    key={season.season_number}
                    className="p-4 bg-gray-100 rounded-lg shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-sm font-semibold text-gray-700">
                          Season {season.season_number}
                        </span>
                      </div>
                      <div>
                        <button
                          onClick={handleWatchNext}
                          className="px-3 py-1 text-sm font-semibold text-white bg-primary rounded-md shadow-sm hover:bg-primary/90"
                        >
                          Watch Next Episode
                        </button>
                      </div>
                    </div>

                    {season.episodes && season.episodes.length > 0 && (
                      <div className="mt-2">
                        {season.episodes.map((episode) => (
                          <div
                            key={episode.id}
                            className="flex items-center justify-between p-2 bg-white rounded-md shadow-sm"
                          >
                            <div>
                              <span className="text-sm font-semibold text-gray-800">
                                Episode {episode.episode_number}
                              </span>
                            </div>
                            <div>
                              <Link
                                to={`/watch/episode/${episode.id}`}
                                className="px-3 py-1 text-xs font-semibold text-white bg-primary rounded-md shadow-sm hover:bg-primary/90"
                              >
                                Watch Now
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Watch;
