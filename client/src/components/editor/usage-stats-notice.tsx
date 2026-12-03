import { useId } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setAnalyticsEnabled } from "@/lib/analytics";
import { PRIVACY_URL } from "@/lib/links";

export function UsageStatsNotice() {
  const titleId = useId();

  return (
    <aside
      aria-labelledby={titleId}
      className="fixed inset-x-3 bottom-14 z-40 rounded-lg border border-border-color bg-popover p-4 text-text-emphasis shadow-lg md:bottom-4 md:left-auto md:right-4 md:w-96"
    >
      <h2 id={titleId} className="pr-10 text-sm font-semibold">
        Share anonymous usage stats?
      </h2>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute right-1 top-1 h-11 w-11 text-text-secondary"
        aria-label="Dismiss metrics prompt"
        onClick={() => setAnalyticsEnabled(false)}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
      <p className="mt-2 text-sm text-text-secondary">
        Feature use and page performance help improve InkPad. Your writing stays private.
        Change your choice anytime in Settings.{" "}
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          Privacy policy
        </a>
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setAnalyticsEnabled(false)}>
          Don’t share
        </Button>
        <Button type="button" className="min-h-11" onClick={() => setAnalyticsEnabled(true)}>
          Share stats
        </Button>
      </div>
    </aside>
  );
}
