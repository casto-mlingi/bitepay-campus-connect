import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { isUpdateReady, UPDATE_READY_EVENT } from "@/lib/register-sw";
import { useT } from "@/lib/i18n";

/** Shown when a newer version of the app has been installed while this page was open. Reloading is the user's choice. */
export function UpdateBanner() {
  const { t } = useT();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(isUpdateReady());
    const on = () => setReady(true);
    window.addEventListener(UPDATE_READY_EVENT, on);
    return () => window.removeEventListener(UPDATE_READY_EVENT, on);
  }, []);
  if (!ready) return null;
  return (
    <div role="status" className="bg-primary/10 text-foreground px-4 py-2 text-xs sm:text-sm flex items-center justify-center gap-3 flex-wrap">
      <span className="font-semibold">{t("A new version of the app is ready.")}</span>
      <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-primary text-primary-foreground font-semibold">
        <RefreshCw className="w-3.5 h-3.5" />{t("Update now")}
      </button>
    </div>
  );
}
