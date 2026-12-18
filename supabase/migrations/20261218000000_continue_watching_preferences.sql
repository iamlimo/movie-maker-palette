ALTER TABLE public.watch_history
ADD COLUMN IF NOT EXISTS hidden_from_continue_watching boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.watch_history.hidden_from_continue_watching IS
  'Hides a watch-progress record from Continue Watching without deleting playback history.';