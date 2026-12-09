import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { ScreenOrientation } from "@capacitor/screen-orientation";
import { ExoPlayer } from "@/plugins/exo-player";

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
