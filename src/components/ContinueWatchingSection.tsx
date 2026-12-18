import { memo, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  Clock3,
  EyeOff,
  LockKeyhole,
  Play,
  RotateCcw,
} from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { useWatchHistory, type WatchHistoryItem } from "@/hooks/useWatchHistory";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

interface ContinueWatchingCardProps {
  item: WatchHistoryItem;
  onResume: (item: WatchHistoryItem) => void;
  onRestart: (item: WatchHistoryItem) => void;
  onHide: (item: WatchHistoryItem) => void;
}

const formatRemaining = (item: WatchHistoryItem) => {
  const duration = item.video_duration;
  const position = item.playback_position;
  if (!duration || duration <= 0 || position === undefined) return null;

  const remaining = Math.max(0, Math.ceil(duration - position));
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.ceil((remaining % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${Math.max(1, minutes)}m left`;
};

const ContinueWatchingCard = memo(({
  item,
  onResume,
  onRestart,
  onHide,
}: ContinueWatchingCardProps) => {
  const isActive = item.rental_status === "active";
  const progress = Math.min(100, Math.max(0, item.progress || 0));
  const remaining = formatRemaining(item);

  return (
    <article className="group relative w-[min(82vw,340px)] flex-none snap-start overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm transition duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl">
      <div className="relative aspect-video overflow-hidden bg-muted">
        {item.thumbnail_url ? (
          <img
            src={item.thumbnail_url}
            alt=""
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-primary/20 via-muted to-accent/20">
            <Play className="h-9 w-9 text-muted-foreground" aria-hidden="true" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-black/20" />

        <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
          {isActive ? (
            <><BadgeCheck className="h-3.5 w-3.5 text-emerald-400" /> Ready to watch</>
          ) : (
            <><LockKeyhole className="h-3.5 w-3.5 text-amber-300" /> Rental expired</>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onHide(item)}
          className="absolute right-2 top-2 h-9 w-9 rounded-full bg-black/50 text-white opacity-100 backdrop-blur transition hover:bg-black/75 hover:text-white sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          aria-label={`Hide ${item.title || "title"} from Continue Watching`}
          title="Hide from Continue Watching"
        >
          <EyeOff className="h-4 w-4" />
        </Button>

        <div className="absolute inset-x-0 bottom-0 p-4 text-white">
          <h3 className="line-clamp-1 text-base font-semibold drop-shadow">
            {item.title || "Untitled"}
          </h3>
          <div className="mt-3 space-y-1.5">
            <Progress value={progress} className="h-1.5 bg-white/25 [&>div]:bg-primary" />
            <div className="flex items-center justify-between gap-2 text-xs text-white/80">
              <span>{Math.round(progress)}% watched</span>
              <span className="inline-flex items-center gap-1">
                {remaining && <Clock3 className="h-3 w-3" aria-hidden="true" />}
                {remaining || "Progress saved"}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 p-3">
        {isActive ? (
          <>
            <Button
              type="button"
              onClick={() => onResume(item)}
              className="h-10 flex-1 rounded-xl font-semibold"
            >
              <Play className="mr-2 h-4 w-4 fill-current" /> Resume
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onRestart(item)}
              className="h-10 rounded-xl px-3"
              aria-label={`Restart ${item.title || "title"} from the beginning`}
              title="Start from the beginning"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => onResume(item)}
            className="h-10 w-full rounded-xl font-semibold"
          >
            Rent again to continue
          </Button>
        )}
      </div>
    </article>
  );
});

ContinueWatchingCard.displayName = "ContinueWatchingCard";

const ContinueWatchingSection: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    continueWatching,
    loading,
    hideFromContinueWatching,
  } = useWatchHistory();

  const visibleItems = useMemo(
    () => continueWatching.filter((item) =>
      !item.completed &&
      (item.rental_status === "active" || item.rental_status === "expired") &&
      (item.playback_position == null || item.playback_position >= 60),
    ),
    [continueWatching],
  );

  const handleResume = useCallback((item: WatchHistoryItem) => {
    if (item.rental_status !== "active") {
      const route = item.preview_slug
        ? item.content_type === "movie"
          ? `/movie/${item.preview_slug}`
          : `/tvshow/${item.preview_slug}`
        : item.content_type === "movie" ? "/movies" : "/tvshows";
      navigate(route);
      return;
    }

    navigate(`/watch/${item.content_type}/${item.content_id}`);
  }, [navigate]);

  const handleRestart = useCallback((item: WatchHistoryItem) => {
    if (item.rental_status !== "active") return;
    navigate(`/watch/${item.content_type}/${item.content_id}?restart=1`);
  }, [navigate]);

  const handleHide = useCallback((item: WatchHistoryItem) => {
    void hideFromContinueWatching(item.id);
  }, [hideFromContinueWatching]);

  if (!user || loading || visibleItems.length === 0) return null;

  return (
    <section className="py-8 md:py-10" aria-labelledby="continue-watching-title">
      <div className="container mx-auto px-4">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              Pick up where you left off
            </p>
            <h2 id="continue-watching-title" className="text-2xl font-bold tracking-tight text-foreground md:text-3xl">
              Continue Watching
            </h2>
          </div>
          <span className="hidden rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground sm:inline-flex">
            {visibleItems.length} {visibleItems.length === 1 ? "title" : "titles"}
          </span>
        </div>

        <div
          className={cn(
            "-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-5 scroll-smooth",
            "[scrollbar-width:thin] [scrollbar-color:theme(colors.border)_transparent]",
          )}
          aria-label="Your in-progress movies and episodes"
        >
          {visibleItems.map((item) => (
            <ContinueWatchingCard
              key={item.id}
              item={item}
              onResume={handleResume}
              onRestart={handleRestart}
              onHide={handleHide}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

export default ContinueWatchingSection;
