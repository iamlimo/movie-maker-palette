import "../deno.d.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { jsonResponse, handleOptions, errorResponse } from "../_shared/cors.ts";
import { authenticateUser } from "../_shared/auth.ts";

interface ContinueWatchingItem {
  id: string;
  user_id: string;
  content_type: "movie" | "episode";
  content_id: string;
  progress: number;
  completed: boolean;
  last_watched_at: string;
  playback_position?: number;
  video_duration?: number;
  hidden_from_continue_watching?: boolean;
  season_id?: string;
  title?: string;
  thumbnail_url?: string;
  duration?: number;
  price?: number;
  genre?: string;
  preview_slug?: string;
  rental_status: "active" | "expired" | "none";
  expires_at?: string;
  time_remaining?: {
    hours: number;
    minutes: number;
    formatted: string;
  };
}

serve(async (req: Request) => {
  const optionsResponse = handleOptions(req);
  if (optionsResponse) return optionsResponse;

  try {
    const { user, supabase } = await authenticateUser(req);

    // Get watch history with content details
    const { data: watchHistory, error: historyError } = await supabase
      .from("watch_history")
      .select(`
        id,
        user_id,
        content_type,
        content_id,
        progress,
        completed,
        last_watched_at,
        playback_position,
        video_duration,
        hidden_from_continue_watching
      `)
      .eq("user_id", user.id)
      .eq("completed", false)
      .eq("hidden_from_continue_watching", false)
      .gt("progress", 0)
      .order("last_watched_at", { ascending: false });

    if (historyError) {
      console.error("Error fetching watch history:", historyError);
      return errorResponse("Failed to fetch watch history", 500);
    }

    if (!watchHistory || watchHistory.length === 0) {
      return jsonResponse([]);
    }

    // Enrich with content details and rental status
    const enrichedItems: ContinueWatchingItem[] = [];

    for (const item of watchHistory) {
      let contentDetails: any = {};
      let rentalStatus: "active" | "expired" | "none" = "none";
      let expiresAt: string | undefined;
      let timeRemaining: any;

      try {
        // Get content details
        if (item.content_type === "movie") {
          const { data: movieData } = await supabase
            .from("movies")
            .select("title, slug, thumbnail_url, duration, price, genre_id, genres(name)")
            .eq("id", item.content_id)
            .single();

          if (movieData) {
            contentDetails = {
              title: movieData.title,
              preview_slug: movieData.slug,
              thumbnail_url: movieData.thumbnail_url,
              duration: movieData.duration,
              price: movieData.price,
              genre: movieData.genres?.name,
            };
          }
        } else if (item.content_type === "episode") {
          const { data: episodeData } = await supabase
            .from("episodes")
            .select(`
              title,
              duration,
              price,
              season_id
            `)
            .eq("id", item.content_id)
            .single();

          if (episodeData) {
            const { data: seasonData } = await supabase
              .from("seasons")
              .select("id, tv_show_id")
              .eq("id", episodeData.season_id)
              .maybeSingle();

            const { data: showData } = seasonData?.tv_show_id
              ? await supabase
                  .from("tv_shows")
                  .select("title, thumbnail_url, genre_id, genres(name)")
                  .eq("id", seasonData.tv_show_id)
                  .maybeSingle()
              : { data: null };

            contentDetails = {
              title: `${showData?.title || "Episode"} - ${episodeData.title}`,
              thumbnail_url: showData?.thumbnail_url,
              duration: episodeData.duration,
              price: episodeData.price,
              genre: showData?.genres?.name,
              season_id: episodeData.season_id || seasonData?.id,
            };
            if (seasonData?.tv_show_id) {
              const { data: showRoute } = await supabase
                .from("tv_shows")
                .select("slug")
                .eq("id", seasonData.tv_show_id)
                .maybeSingle();
              contentDetails.preview_slug = showRoute?.slug;
            }
          }
        }

        // Check rental access
        const { data: accessData, error: accessError } = await supabase.rpc("has_active_rental_access", {
          p_user_id: user.id,
          p_content_id: item.content_id,
          p_content_type: item.content_type,
        });

        if (accessError) {
          console.error(`Error checking rental access for item ${item.content_id}:`, {
            errorCode: accessError.code,
            errorMessage: accessError.message,
            errorDetails: accessError.details,
          });
        }

        // Handle RPC response - might be array or single object
        let access = null;
        if (accessData) {
          if (Array.isArray(accessData) && accessData.length > 0) {
            access = accessData[0];
          } else if (!Array.isArray(accessData)) {
            access = accessData;
          }
        }

        let directRentalExpiry: string | undefined;
        if (!access || !access.has_access) {
          const rentalColumn = item.content_type === "movie" ? "movie_id" : "episode_id";
          const { data: directRental } = await supabase
            .from("rental_access")
            .select("expires_at")
            .eq("user_id", user.id)
            .eq(rentalColumn, item.content_id)
            .eq("status", "paid")
            .is("revoked_at", null)
            .gt("expires_at", new Date().toISOString())
            .order("expires_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          directRentalExpiry = directRental?.expires_at;
        }

        if (
          !access?.has_access &&
          item.content_type === "episode" &&
          contentDetails.season_id
        ) {
          const { data: seasonRental } = await supabase
            .from("rental_access")
            .select("expires_at")
            .eq("user_id", user.id)
            .eq("season_id", contentDetails.season_id)
            .eq("status", "paid")
            .is("revoked_at", null)
            .gt("expires_at", new Date().toISOString())
            .order("expires_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          directRentalExpiry = directRentalExpiry || seasonRental?.expires_at;
        }

        if ((!accessError && access && access.has_access) || directRentalExpiry) {
          rentalStatus = "active";
          expiresAt = access?.expires_at || directRentalExpiry;

            // Calculate time remaining
            if (expiresAt) {
              const now = new Date().getTime();
              const expiry = new Date(expiresAt).getTime();
              const remaining = expiry - now;

              if (remaining > 0) {
                const hours = Math.floor(remaining / (1000 * 60 * 60));
                const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));

                let formatted = '';
                if (hours > 24) {
                  const days = Math.floor(hours / 24);
                  formatted = `${days}d ${hours % 24}h remaining`;
                } else if (hours > 0) {
                  formatted = `${hours}h ${minutes}m remaining`;
                } else {
                  formatted = `${minutes}m remaining`;
                }

                timeRemaining = { hours, minutes, formatted };
              } else {
                rentalStatus = "expired";
              }
            }
        } else if (!accessError && access && !access.has_access) {
          // User has no access or access has expired
          rentalStatus = "expired";
        } else {
          // No error but no access data, or error occurred
          rentalStatus = "none";
        }

        // Keep progress visible after a rental expires so it can be resumed
        // after re-renting. Playback itself still checks entitlement in Watch.
        if (rentalStatus !== "none") {
          enrichedItems.push({
            ...item,
            ...contentDetails,
            rental_status: rentalStatus,
            expires_at: expiresAt,
            time_remaining: timeRemaining,
          });
        }

      } catch (error) {
        console.error(`Error processing item ${item.id}:`, error);
        // Still include the item but with minimal data
        enrichedItems.push({
          ...item,
          ...contentDetails,
          rental_status: "none",
        });
      }
    }

    return jsonResponse(enrichedItems);

  } catch (error: unknown) {
    console.error("Error in get-continue-watching:", error);
    return errorResponse("An unexpected error occurred", 500);
  }
});
