import { useId } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setAnalyticsEnabled } from "@/lib/analytics";
import { PRIVACY_URL } from "@/lib/links";

const choiceClassName =
  "h-auto min-h-11 flex-1 whitespace-normal border-[color:color-mix(in_srgb,var(--text-secondary)_80%,var(--popover))] bg-transparent px-3 md:min-w-28 md:flex-none";

export function UsageStatsNotice() {
  const titleId = useId();

  return (
    <aside
      aria-labelledby={titleId}
      className="fixed inset-x-3 bottom-14 z-40 ml-auto max-h-[calc(100dvh-4.25rem)] max-w-96 overflow-y-auto overscroll-contain rounded-lg border border-border-color bg-popover p-4 text-text-emphasis shadow-md min-[769px]:bottom-4 min-[769px]:right-4 min-[769px]:max-h-[calc(100dvh-2rem)]"
    >
      <h2
        id={titleId}
        className="text-balance pr-8 text-base font-semibold leading-5 tracking-tight max-[359px]:text-[0.9375rem]"
      >
        Help improve InkPad?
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
      <p className="mt-1 text-pretty text-sm leading-normal text-text-primary">
        Share anonymous stats on feature use and performance. Your writing stays private. Opt out anytime in Settings.{" "}
        <a
          href={PRIVACY_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-block rounded-sm text-text-emphasis underline decoration-text-secondary underline-offset-4 hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Privacy policy
        </a>
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="outline" className={choiceClassName} onClick={() => setAnalyticsEnabled(false)}>
          Don’t share
        </Button>
        <Button type="button" variant="outline" className={choiceClassName} onClick={() => setAnalyticsEnabled(true)}>
          Share stats
        </Button>
      </div>
    </aside>
  );
}
