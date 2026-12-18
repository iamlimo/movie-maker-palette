import { useRef, useCallback, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

interface VideoProgressData {
  contentId: string;
  contentType: 'movie' | 'episode';
  playbackPosition: number;
  videoDuration: number;
  progress: number;
}

const SAVE_INTERVAL_MS = 20000;
const LOCAL_STORAGE_PREFIX = 'watch_progress_';

export const useVideoProgress = (contentId: string, contentType: 'movie' | 'episode') => {
  const { user } = useAuth();
  const intervalRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedPosition = useRef<number>(0);
  const lastRecordedMinuteRef = useRef<number>(-1);
  const playbackElapsedSecondsRef = useRef(0);
  const playbackTickAtRef = useRef<number | null>(null);

  const saveProgressLocally = useCallback((data: VideoProgressData) => {
    const key = `${LOCAL_STORAGE_PREFIX}${data.contentId}`;
    try {
      localStorage.setItem(key, JSON.stringify({
        ...data,
        userId: user?.id,
        savedAt: Date.now()
      }));
    } catch {
      // Local persistence is best-effort; the database remains the source of truth.
    }
  }, [user]);

  const getLocalPosition = useCallback((): number => {
    try {
      const stored = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${contentId}`);
      if (!stored) return 0;
      const data = JSON.parse(stored);
      if (user && data.userId !== user.id) return 0;
      return data.playbackPosition ? Math.max(0, data.playbackPosition - 5) : 0;
    } catch {
      return 0;
    }
  }, [contentId, user]);

  const recordWatchHourSession = useCallback(async (position: number, duration: number) => {
    if (!user || !duration || position < 1) return;

    const elapsedSeconds = Math.max(0, Math.floor(position));
    const eligibleMinutes = Math.max(0, Math.floor(elapsedSeconds / 60));

    if (eligibleMinutes <= 0 || eligibleMinutes <= lastRecordedMinuteRef.current) {
      return;
    }

    const sessionId = `watch-hours-${user.id}-${contentType}-${contentId}`;

    try {
      const { error } = await supabase.rpc('record_watch_hour_session', {
        p_user_id: user.id,
        p_session_id: sessionId,
        p_content_type: contentType,
        p_eligible_minutes: eligibleMinutes,
        p_elapsed_seconds: elapsedSeconds,
        p_movie_id: contentType === 'movie' ? contentId : null,
        p_movie_title: null,
        p_tv_show_id: null,
        p_tv_show_title: null,
        p_season_id: null,
        p_season_number: null,
        p_episode_id: contentType === 'episode' ? contentId : null,
        p_episode_number: null,
        p_rental_reference: null,
        p_entitlement_type: contentType === 'episode' ? 'individual_episode' : 'full_season',
      });

      if (error) {
        console.error('Error recording watch-hour session:', error);
        return;
      }

      lastRecordedMinuteRef.current = eligibleMinutes;
    } catch (error) {
      console.error('Error recording watch-hour session:', error);
    }
  }, [contentId, contentType, user]);

  // Save progress to database
  const saveProgress = useCallback(async (position: number, duration: number) => {
    if (!user || !position || !duration || position < 1) return;

    const progress = Math.round((position / duration) * 100);
    const completed = progress >= 95;

    const data: VideoProgressData = {
      contentId,
      contentType,
      playbackPosition: Math.floor(position),
      videoDuration: Math.floor(duration),
      progress
    };

    // Save locally first for offline support
    saveProgressLocally(data);

    try {
      const { error } = await supabase
        .from('watch_history')
        .upsert({
          user_id: user.id,
          content_type: contentType,
          content_id: contentId,
          progress,
          playback_position: Math.floor(position),
          video_duration: Math.floor(duration),
          completed,
          hidden_from_continue_watching: false,
          last_watched_at: new Date().toISOString()
        }, {
          onConflict: 'user_id,content_type,content_id'
        });

      if (error) {
        console.error('Error saving watch progress:', error);
      } else {
        lastSavedPosition.current = position;
        localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${contentId}`);

        const eligibleMinutes = Math.floor(Math.max(0, position) / 60);
        if (eligibleMinutes > 0) {
          await supabase.rpc('record_watch_hour_session', {
            p_user_id: user.id,
            p_session_id: `watch-hours-${user.id}-${contentType}-${contentId}`,
            p_content_type: contentType,
            p_eligible_minutes: eligibleMinutes,
            p_elapsed_seconds: Math.floor(position),
            p_movie_id: contentType === 'movie' ? contentId : null,
            p_movie_title: null,
            p_tv_show_id: null,
            p_tv_show_title: null,
            p_season_id: null,
            p_season_number: null,
            p_episode_id: contentType === 'episode' ? contentId : null,
            p_episode_number: null,
            p_rental_reference: null,
            p_entitlement_type: contentType === 'episode' ? 'individual_episode' : 'full_season',
          });
        }
      }
    } catch (error) {
      console.error('Error saving progress:', error);
    }
  }, [user, contentId, contentType, saveProgressLocally]);

  // Get last watched position from database
  const getLastPosition = useCallback(async (): Promise<number> => {
    if (!user) {
      // Check local storage for offline position
      return getLocalPosition();
    }

    try {
      const { data, error } = await supabase
        .from('watch_history')
        .select('playback_position, completed')
        .eq('user_id', user.id)
        .eq('content_type', contentType)
        .eq('content_id', contentId)
        .maybeSingle();

      if (error) {
        console.error('Error fetching last position:', error);
        return getLocalPosition();
      }

      // If completed, don't resume from near the end
      if (data?.completed && data.playback_position) {
        return 0; // Start from beginning for completed content
      }

      return data?.playback_position
        ? Math.max(0, data.playback_position - 5)
        : getLocalPosition();
    } catch (error) {
      console.error('Error getting last position:', error);
      return getLocalPosition();
    }
  }, [user, contentId, contentType, getLocalPosition]);

  // Start auto-save interval
  const startAutoSave = useCallback((video: HTMLVideoElement) => {
    videoRef.current = video;
    
    // Clear any existing interval
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    playbackTickAtRef.current = Date.now();

    intervalRef.current = window.setInterval(() => {
      if (videoRef.current && !videoRef.current.paused) {
        const now = Date.now();
        playbackElapsedSecondsRef.current += Math.max(
          0,
          (now - (playbackTickAtRef.current || now)) / 1000,
        );
        playbackTickAtRef.current = now;
        const currentTime = videoRef.current.currentTime;
        const duration = videoRef.current.duration;

        if (
          playbackElapsedSecondsRef.current >= 60 &&
          Math.abs(currentTime - lastSavedPosition.current) > 5
        ) {
          saveProgress(currentTime, duration);
          if (currentTime > 1) {
            void recordWatchHourSession(currentTime, duration);
          }
        }
      }
    }, SAVE_INTERVAL_MS);
  }, [recordWatchHourSession, saveProgress]);

  // Stop auto-save and save final position
  const stopAutoSave = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    // Save final position
    if (videoRef.current) {
      const now = Date.now();
      if (playbackTickAtRef.current !== null) {
        playbackElapsedSecondsRef.current += Math.max(
          0,
          (now - playbackTickAtRef.current) / 1000,
        );
      }
      playbackTickAtRef.current = null;
      const currentTime = videoRef.current.currentTime;
      const duration = videoRef.current.duration;
      if (playbackElapsedSecondsRef.current >= 60) {
        saveProgress(currentTime, duration);
      }
      if (playbackElapsedSecondsRef.current >= 60 && currentTime > 1) {
        void recordWatchHourSession(currentTime, duration);
      }
    }
  }, [recordWatchHourSession, saveProgress]);

  // Sync local progress when coming back online
  const syncLocalProgress = useCallback(async () => {
    if (!user) return;

    const keys = Object.keys(localStorage).filter(k => k.startsWith(LOCAL_STORAGE_PREFIX));
    
    for (const key of keys) {
      try {
        const stored = localStorage.getItem(key);
        if (!stored) continue;
        
        const data = JSON.parse(stored);
        if (data.userId === user.id) {
          await supabase
            .from('watch_history')
            .upsert({
              user_id: user.id,
              content_type: data.contentType,
              content_id: data.contentId,
              progress: data.progress,
              playback_position: data.playbackPosition,
              video_duration: data.videoDuration,
              completed: data.progress >= 95,
              hidden_from_continue_watching: false,
              last_watched_at: new Date().toISOString()
            }, {
              onConflict: 'user_id,content_type,content_id'
            });

          const eligibleMinutes = Math.floor(Math.max(0, data.playbackPosition) / 60);
          if (eligibleMinutes > 0) {
            await supabase.rpc('record_watch_hour_session', {
              p_user_id: user.id,
              p_session_id: `watch-hours-${user.id}-${data.contentType}-${data.contentId}`,
              p_content_type: data.contentType,
              p_eligible_minutes: eligibleMinutes,
              p_elapsed_seconds: data.playbackPosition,
              p_movie_id: data.contentType === 'movie' ? data.contentId : null,
              p_movie_title: null,
              p_tv_show_id: null,
              p_tv_show_title: null,
              p_season_id: null,
              p_season_number: null,
              p_episode_id: data.contentType === 'episode' ? data.contentId : null,
              p_episode_number: null,
              p_rental_reference: null,
              p_entitlement_type: data.contentType === 'episode' ? 'individual_episode' : 'full_season',
            });
          }

          localStorage.removeItem(key);
        }
      } catch (error) {
        console.error('Error syncing local progress:', error);
      }
    }
  }, [user]);

  // Listen for online event to sync
  useEffect(() => {
    window.addEventListener('online', syncLocalProgress);
    
    // Sync on mount if online
    if (navigator.onLine) {
      syncLocalProgress();
    }

    return () => {
      window.removeEventListener('online', syncLocalProgress);
    };
  }, [syncLocalProgress]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  return {
    saveProgress,
    getLastPosition,
    startAutoSave,
    stopAutoSave
  };
};
