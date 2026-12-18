import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowLeft } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import {
  MediaPlayer,
  MediaProvider,
  Track,
  type MediaPlayerInstance,
} from "@vidstack/react";
import "@vidstack/react/player/styles/default/theme.css";
import {
  DefaultVideoLayout,
  defaultLayoutIcons,
} from "@vidstack/react/player/layouts/default";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  lockLandscapeOrientation,
  restorePortraitOrientation,
} from "@/lib/deviceOrientation";

interface VideoPlayerProps {
  src?: string;
  movieId?: string;
  contentId?: string;
  contentType?: string;
  title?: string;
  poster?: string;
  className?: string;
  subtitleUrl?: string;
  autoPlay?: boolean;
  immersive?: boolean;
  cast?: string[];
  director?: string;
  description?: string;
  episodeTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  hasNextEpisode?: boolean;
  onNextEpisode?: () => void;
  availableQualities?: string[];
  availableSubtitles?: { code: string; label: string }[];
  onBack?: () => void;
  initialPlaybackPosition?: number;
  onProgressSave?: (position: number, duration: number) => void | Promise<void>;
  onPlaybackError?: () => void;
  onRetry?: () => void;
}

export const VideoPlayer = ({
  src,
  title,
  poster,
  className = "",
  subtitleUrl,
  autoPlay = false,
  immersive = false,
  cast,
  director,
  description,
  episodeTitle,
  seasonNumber,
  episodeNumber,
  contentType,
  contentId,
  onBack,
  initialPlaybackPosition = 0,
  onProgressSave,
  onPlaybackError,
  onRetry,
}: VideoPlayerProps) => {
  const [isPaused, setIsPaused] = useState(!autoPlay);
  const [playerError, setPlayerError] = useState("");
  const [isMuted, setIsMuted] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<MediaPlayerInstance | null>(null);
  const progressCallbackRef = useRef(onProgressSave);
  const playbackStartedAtRef = useRef<number | null>(null);
  const playedSecondsRef = useRef(0);
  const saveIntervalRef = useRef<number | null>(null);
  const resumeAppliedRef = useRef(false);

  progressCallbackRef.current = onProgressSave;

  const accumulatePlaybackTime = useCallback(() => {
    if (playbackStartedAtRef.current === null) return;
    playedSecondsRef.current += Math.max(
      0,
      (Date.now() - playbackStartedAtRef.current) / 1000,
    );
    playbackStartedAtRef.current = Date.now();
  }, []);

  const flushProgress = useCallback(() => {
    accumulatePlaybackTime();
    const player = playerRef.current;
    if (
      playedSecondsRef.current < 60 ||
      !player ||
      !contentId ||
      (contentType !== "movie" && contentType !== "episode") ||
      !Number.isFinite(player.currentTime) ||
      !Number.isFinite(player.duration) ||
      player.currentTime < 1
    ) {
      return;
    }
    void progressCallbackRef.current?.(player.currentTime, player.duration);
  }, [accumulatePlaybackTime, contentId, contentType]);

  const handlePlay = useCallback(() => {
    setIsPaused(false);
    playbackStartedAtRef.current = Date.now();
    if (saveIntervalRef.current !== null) {
      window.clearInterval(saveIntervalRef.current);
    }
    saveIntervalRef.current = window.setInterval(() => {
      accumulatePlaybackTime();
      if (playedSecondsRef.current >= 60) flushProgress();
    }, 20000);
  }, [accumulatePlaybackTime, flushProgress]);

  const handlePause = useCallback(() => {
    accumulatePlaybackTime();
    playbackStartedAtRef.current = null;
    setIsPaused(true);
    flushProgress();
    if (saveIntervalRef.current !== null) {
      window.clearInterval(saveIntervalRef.current);
      saveIntervalRef.current = null;
    }
  }, [accumulatePlaybackTime, flushProgress]);

  const handleClose = useCallback(async () => {
    flushProgress();
    try {
      await playerRef.current?.pause();
    } catch {
      // Non-fatal; navigation and orientation cleanup continue.
    }
    await restorePortraitOrientation();

    if (onBack) {
      onBack();
      return;
    }

    if (window.history.length > 1) {
      window.history.back();
      return;
    }

    window.location.href = "/";
  }, [flushProgress, onBack]);

  useEffect(() => {
    resumeAppliedRef.current = false;
    // An existing resume point means this title already crossed the one-minute
    // admission threshold, so later short sessions still persist immediately.
    playedSecondsRef.current = initialPlaybackPosition > 0 ? 60 : 0;
    playbackStartedAtRef.current = null;
  }, [src, initialPlaybackPosition]);

  useEffect(() => {
    const saveOnExit = () => {
      flushProgress();
      void playerRef.current?.pause();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") saveOnExit();
    };

    window.addEventListener("pagehide", saveOnExit);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    let appStateListener: { remove: () => Promise<void> } | null = null;
    let disposed = false;

    if (Capacitor.isNativePlatform()) {
      void import("@capacitor/app").then(({ App }) => {
        App.addListener("appStateChange", ({ isActive }) => {
          if (!isActive) saveOnExit();
        }).then((listener) => {
          if (disposed) {
            void listener.remove();
          } else {
            appStateListener = listener;
          }
        });
      }).catch(() => undefined);
    }

    return () => {
      disposed = true;
      window.removeEventListener("pagehide", saveOnExit);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (appStateListener) void appStateListener.remove();
      if (saveIntervalRef.current !== null) {
        window.clearInterval(saveIntervalRef.current);
        saveIntervalRef.current = null;
      }
      saveOnExit();
    };
  }, [flushProgress]);

  const isTypingTarget = (target: EventTarget | null) => {
    const node = target as HTMLElement | null;
    if (!node) return false;
    const tag = node.tagName?.toLowerCase();
    const isEditable = node.isContentEditable;
    return tag === "input" || tag === "textarea" || isEditable;
  };

  useEffect(() => {
    if (!src) {
      setPlayerError("Video is not available right now.");
      return;
    }

    setPlayerError("");
  }, [src]);

  useEffect(() => {
    // Always leave native players in portrait when this component unmounts.
    return () => {
      void restorePortraitOrientation();
    };
  }, []);

  useEffect(() => {
    // When in immersive mode on native platforms, request a strict landscape
    // fullscreen experience and hide the status bar. Cleanup restores defaults.
    const native = Capacitor.isNativePlatform && Capacitor.isNativePlatform();
    if (!native || !immersive) return;

    try {
      if (Capacitor.isPluginAvailable("StatusBar")) {
        StatusBar.setOverlaysWebView({ overlay: true });
        StatusBar.setStyle({ style: Style.Dark });
        StatusBar.hide();
      }

      void lockLandscapeOrientation();
    } catch (e) {
      // non-fatal
    }

    return () => {
      void restorePortraitOrientation();

      try {
        if (Capacitor.isPluginAvailable("StatusBar")) {
          StatusBar.show();
          StatusBar.setStyle({ style: Style.Light });
        }
      } catch (e) {
        // ignore
      }
    };
  }, [immersive]);

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!containerRef.current || !target) return;
      if (containerRef.current.contains(target)) {
        event.preventDefault();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (isTypingTarget(event.target)) return;

      if (event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        if (playerRef.current) {
          if (playerRef.current.paused) {
            void playerRef.current.play();
          } else {
            void playerRef.current.pause();
          }
        }
        return;
      }

      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        if (!containerRef.current) return;
        if (document.fullscreenElement) {
          void document.exitFullscreen();
        } else {
          void containerRef.current.requestFullscreen();
        }
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (playerRef.current) {
          playerRef.current.currentTime = Math.min(
            playerRef.current.currentTime + 10,
            playerRef.current.duration || 0,
          );
        }
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (playerRef.current) {
          playerRef.current.currentTime = Math.max(
            playerRef.current.currentTime - 10,
            0,
          );
        }
      }

      if (event.key.toLowerCase() === "m") {
        event.preventDefault();
        const nextValue = !isMuted;
        if (playerRef.current) {
          playerRef.current.muted = nextValue;
        }
        setIsMuted(nextValue);
      }
    };

    const current = containerRef.current;
    current?.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("keydown", handleKeyDown, { passive: false });

    return () => {
      current?.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMuted]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let listener: { remove: () => Promise<void> } | null = null;
    void import("@capacitor/app")
      .then(({ App }) => {
        App.addListener("backButton", () => {
          void handleClose();
        }).then((handle) => {
          listener = handle;
        });
      })
      .catch(() => undefined);

    return () => {
      if (listener) void listener.remove();
    };
  }, [handleClose]);

  const label = [
    title,
    episodeTitle,
    seasonNumber && episodeNumber
      ? `S${seasonNumber} • E${episodeNumber}`
      : null,
  ]
    .filter(Boolean)
    .join(" • ");

  const mediaHeader =
    contentType === "episode"
      ? "Episode"
      : contentType === "season"
      ? "Season"
      : contentType === "movie"
      ? "Movie"
      : "Watch";

  const playerStyle: CSSProperties & Record<`--${string}`, string | number> = {
    ["--media-brand" as `--${string}`]: "#FD8208",
    ["--media-brand-hover" as `--${string}`]: "#FF9C3A",
    ["--media-focus-ring-color" as `--${string}`]: "#FD8208",
    ["--media-slider-track-fill-bg" as `--${string}`]: "#FD8208",
    ["--media-slider-track-buffer-bg" as `--${string}`]:
      "rgba(255,255,255,0.3)",
    ["--media-slider-thumb-bg" as `--${string}`]: "#ffffff",
    ["--media-menu-bg" as `--${string}`]: "rgba(9, 9, 11, 0.94)",
    ["--media-menu-item-hover-bg" as `--${string}`]: "rgba(253, 130, 8, 0.16)",
    ["--media-control-hover-bg" as `--${string}`]: "rgba(253, 130, 8, 0.18)",
    ["--media-control-color" as `--${string}`]: "#ffffff",
    ["--media-button-bg" as `--${string}`]: "transparent",
    ["--media-button-hover-bg" as `--${string}`]: "rgba(255,255,255,0.12)",
    ["--media-button-text" as `--${string}`]: "#fff",
    ["--media-text-color" as `--${string}`]: "#fff",
    ["--media-range-track-height" as `--${string}`]: "3px",
    ["--media-range-thumb-size" as `--${string}`]: "0.7rem",
  };

  return (
    <div
      ref={containerRef}
      className={`group relative overflow-hidden rounded-2xl bg-black shadow-[0_16px_50px_rgba(0,0,0,0.45)] ${
        immersive ? "h-screen w-full" : "aspect-video w-full"
      } ${className}`}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onFocus={() => setIsHovering(true)}
      onBlur={() => setIsHovering(false)}
      aria-label={`Video player for ${title ?? "content"}`}
    >
      <div className="absolute inset-0 z-10 bg-gradient-to-t from-black/45 via-transparent to-black/25 pointer-events-none" />

      <button
        type="button"
        onClick={handleClose}
        className={`absolute left-4 top-4 z-30 inline-flex items-center gap-2 rounded-full bg-black/40 px-3 py-1.5 text-[13px] font-medium text-white backdrop-blur-md transition-all duration-200 hover:bg-black/60 ${
          immersive || isHovering
            ? "opacity-100 translate-y-0"
            : "pointer-events-none opacity-0 -translate-y-2"
        }`}
        aria-label="Go back"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div
        className={`absolute right-4 top-4 z-30 flex items-center gap-2 transition-opacity duration-200 ${
          isHovering ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-semibold tracking-[0.18em] text-white/70 backdrop-blur-md">
          HD
        </div>
      </div>

      {playerError ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/85 px-6">
          <div className="max-w-md rounded-2xl border border-white/10 bg-white/5 p-6 text-center backdrop-blur-sm">
            <p className="text-sm font-medium uppercase tracking-[0.24em] text-[#FD8208]">
              Playback error
            </p>
            <h3 className="mt-4 text-2xl font-semibold text-white">
              Video unavailable
            </h3>
            <p className="mt-2 text-sm text-slate-300">{playerError}</p>
            <Button
              onClick={onRetry ?? (() => window.location.reload())}
              className="mt-6 bg-[#FD8208] text-black hover:bg-[#ff9b4a]"
            >
              Refresh
            </Button>
          </div>
        </div>
      ) : (
        <MediaPlayer
          ref={playerRef}
          src={src}
          title={title || "Signature TV"}
          poster={poster}
          className={
            immersive ? "sig-player sig-player-native h-full w-full" : "sig-player h-full w-full"
          }
          style={playerStyle}
          playsInline
          preload="metadata"
          autoPlay={autoPlay}
          onPlay={handlePlay}
          onPause={handlePause}
          onLoadedMetadata={() => {
            if (resumeAppliedRef.current || initialPlaybackPosition <= 0) return;
            const player = playerRef.current;
            if (!player || !Number.isFinite(player.duration) || player.duration <= 0) return;
            player.currentTime = Math.min(initialPlaybackPosition, Math.max(0, player.duration - 1));
            resumeAppliedRef.current = true;
          }}
          onError={(event) => {
            const safeSource = (() => {
              if (!src) return "unavailable";
              try {
                const parsedSource = new URL(src);
                return `${parsedSource.origin}${parsedSource.pathname}`;
              } catch {
                return "unavailable";
              }
            })();
            console.error("[VideoPlayer] Playback error", {
              platform: Capacitor.isNativePlatform() ? Capacitor.getPlatform() : "web",
              source: safeSource,
              code: event?.code,
              message: event?.message,
              nativeError: event?.error?.message,
            });
            const playbackErrorMessage = event?.code === 2
              ? "The video stream could not be reached. Check your connection and retry."
              : event?.code === 3 || event?.code === 4
                ? "This video format is not supported on this device."
                : "Playback failed. The stream may have expired; retry to request a fresh source.";
            setPlayerError(playbackErrorMessage);
            if (Capacitor.isNativePlatform() && contentId) {
              try {
                Object.keys(window.sessionStorage)
                  .filter((key) => key.startsWith("signature_tv_stream_url:v2:native-direct:") && key.endsWith(`:${contentId}`))
                  .forEach((key) => window.sessionStorage.removeItem(key));
              } catch {
                // Cache cleanup is best-effort.
              }
            }
            setPlayerError("This video could not be loaded.");
            onPlaybackError?.();
          }}
        >
          <MediaProvider>
            {subtitleUrl && (
              <Track
                kind="subtitles"
                src={subtitleUrl}
                lang="en"
                label="English"
                default
              />
            )}
          </MediaProvider>
          <DefaultVideoLayout
            icons={defaultLayoutIcons}
            className="!absolute inset-0"
          />
        </MediaPlayer>
      )}

      {!playerError && isPaused && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-end p-5 md:p-8">
          <div className="max-w-xl rounded-2xl border border-white/10 bg-black/35 p-4 shadow-[0_16px_32px_rgba(0,0,0,0.4)] backdrop-blur-md md:p-5">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.26em] text-[#FD8208]">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#FD8208]" />
              {mediaHeader}
            </div>
            <h2 className="mt-3 text-2xl font-semibold text-white md:text-4xl">
              {title}
            </h2>
            {(episodeTitle || description) && (
              <p className="mt-2 max-w-lg text-sm text-slate-200 md:text-base">
                {episodeTitle || description}
              </p>
            )}
            {(seasonNumber || episodeNumber) && (
              <p className="mt-3 text-xs font-medium uppercase tracking-[0.2em] text-slate-300">
                {seasonNumber ? `Season ${seasonNumber}` : "Season"}
                {episodeNumber ? ` • Episode ${episodeNumber}` : ""}
              </p>
            )}
          </div>
        </div>
      )}

      {!poster && !src && !playerError && (
        <div className="absolute inset-0 z-10 bg-black/30">
          <Skeleton className="h-full w-full rounded-none" />
        </div>
      )}
    </div>
  );
};
