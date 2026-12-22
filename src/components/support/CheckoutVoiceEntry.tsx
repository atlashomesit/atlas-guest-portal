import { useEffect, useState } from "react";
import { useTranslation } from "@/hooks/useTranslation";
import { OPEN_VOICE_EVENT, VOICE_ENABLED_BODY_ATTR } from "@/components/property/propertyHelpEvents";

/**
 * The "Talk to us" entry on the checkout page (768px and up). It sits in the page instead of floating,
 * so it can never cover a form field or the Pay button. Drawn only when the voice widget is enabled.
 */
export default function CheckoutVoiceEntry() {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(() => document.body.hasAttribute(VOICE_ENABLED_BODY_ATTR));

  useEffect(() => {
    const read = () => setEnabled(document.body.hasAttribute(VOICE_ENABLED_BODY_ATTR));
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.body, { attributes: true, attributeFilter: [VOICE_ENABLED_BODY_ATTR] });
    return () => observer.disconnect();
  }, []);

  if (!enabled) return null;
  return (
    <button
      type="button"
      data-testid="checkout-talk-to-us"
      className="hidden md:inline-flex min-h-[44px] items-center rounded-full border border-border-subtle bg-bg-surface px-4 mb-4 text-sm font-semibold"
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_VOICE_EVENT))}
    >
      {t("sweep.talkToUs")}
    </button>
  );
}
