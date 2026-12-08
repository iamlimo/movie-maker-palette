import { Browser } from "@capacitor/browser";
import { usePlatform } from "@/hooks/usePlatform";

const WHATSAPP_URL =
  "https://wa.me/2349054364168?text=" +
  encodeURIComponent("Hello Signature TV, I need help with a complaint or request.");

export function WhatsAppSupportButton() {
  const { isNative } = usePlatform();

  const openWhatsApp = async () => {
    if (isNative) {
      await Browser.open({
        url: WHATSAPP_URL,
        windowName: "_system",
      });
      return;
    }

    window.open(WHATSAPP_URL, "_blank", "noopener,noreferrer");
  };

  return (
    <button
      type="button"
      onClick={openWhatsApp}
      className="fixed bottom-20 right-4 z-[60] flex items-center gap-2 rounded-full bg-[#25D366] px-3 py-3 text-white shadow-lg transition-transform hover:scale-105 active:scale-95 md:bottom-6 md:right-6 md:px-4"
      aria-label="Chat with us"
    >
      <svg
        viewBox="0 0 32 32"
        className="h-6 w-6 shrink-0"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M16.04 3C8.86 3 3.03 8.82 3.03 16c0 2.29.6 4.53 1.74 6.5L3 29l6.67-1.75A13 13 0 1 0 16.04 3Zm0 23.78a10.7 10.7 0 0 1-5.46-1.49l-.39-.23-3.96 1.04 1.06-3.86-.25-.4A10.73 10.73 0 1 1 16.04 26.78Zm5.89-8.03c-.32-.16-1.91-.94-2.21-1.05-.29-.11-.51-.16-.72.16-.21.32-.83 1.05-1.02 1.27-.19.21-.38.24-.7.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.9-1.78-2.22-.19-.32-.02-.49.14-.65.14-.14.32-.38.48-.57.16-.19.21-.32.32-.54.11-.21.05-.4-.03-.57-.08-.16-.72-1.74-.99-2.38-.26-.62-.52-.54-.72-.55h-.62c-.21 0-.57.08-.86.4-.29.32-1.13 1.1-1.13 2.68 0 1.59 1.16 3.12 1.32 3.34.16.21 2.28 3.48 5.52 4.88.77.33 1.37.53 1.84.68.77.25 1.48.21 2.03.13.62-.09 1.91-.78 2.18-1.54.27-.75.27-1.4.19-1.54-.08-.13-.29-.21-.62-.38Z" />
      </svg>
      <span className="hidden text-sm font-semibold md:inline">Chat with us</span>
    </button>
  );
}

export { WHATSAPP_URL };
