import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { ScreenOrientation } from "@capacitor/screen-orientation";
import { ExoPlayer } from "@/plugins/exo-player";

export const lockLandscapeOrientation = async (): Promise<void> => {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await Preferences.set({ key: "forceLandscape", value: "true" });
  } catch {
    // Non-fatal; the native screen-orientation plugin is the fallback.
  }

  try {
    if (ExoPlayer && typeof ExoPlayer.lockOrientation === "function") {
      await ExoPlayer.lockOrientation();
    }
  } catch {
    // Non-fatal.
  }

  try {
    if (Capacitor.isPluginAvailable("ScreenOrientation")) {
      await ScreenOrientation.lock({ orientation: "landscape" }).catch(() =>
        ScreenOrientation.lock({ orientation: "landscape-primary" }).catch(
          () => undefined,
        ),
      );
    }
  } catch {
    // Non-fatal.
  }
};

export const restorePortraitOrientation = async (): Promise<void> => {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await Preferences.set({ key: "forceLandscape", value: "false" });
  } catch {
    // Non-fatal; the native screen-orientation plugin is the fallback.
  }

  try {
    if (ExoPlayer && typeof ExoPlayer.unlockOrientation === "function") {
      await ExoPlayer.unlockOrientation();
    }
  } catch {
    // Non-fatal.
  }

  try {
    if (Capacitor.isPluginAvailable("ScreenOrientation")) {
      await ScreenOrientation.lock({ orientation: "portrait" }).catch(() =>
        ScreenOrientation.lock({ orientation: "portrait-primary" }).catch(
          () => ScreenOrientation.unlock().catch(() => undefined),
        ),
      );
    }
  } catch {
    // Non-fatal.
  }
};
