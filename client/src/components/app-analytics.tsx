import { useEffect } from "react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { Analytics } from "@vercel/analytics/react";
import {
  isAnalyticsEnabled,
  sanitizeVercelAnalyticsEvent,
  sanitizeVercelSpeedInsightsEvent,
  trackAppLoaded,
  useAnalyticsPreference,
} from "@/lib/analytics";

let hasTrackedAppLoad = false;

const CF_BEACON_SCRIPT_ID = "inkpad-cf-web-analytics";
const CF_BEACON_SRC = "https://static.cloudflareinsights.com/beacon.min.js";

export function isVercelHosted(hostname?: string): boolean {
  const host = (
    hostname
    ?? (typeof window !== "undefined" ? window.location.hostname : "")
  ).toLowerCase();
  return (
    host === "shadowbox.games"
    || host.endsWith(".shadowbox.games")
    || host.endsWith(".vercel.app")
  );
}

export function isMorettaHosted(hostname?: string): boolean {
  const host = (
    hostname
    ?? (typeof window !== "undefined" ? window.location.hostname : "")
  ).toLowerCase();
  return host === "moretta.dev" || host.endsWith(".moretta.dev");
}

function getCloudflareAnalyticsToken(): string | null {
  const token = (import.meta.env.VITE_CF_WEB_ANALYTICS_TOKEN as string | undefined)?.trim();
  return token ? token : null;
}

function startCloudflareAnalytics(token: string) {
  if (document.getElementById(CF_BEACON_SCRIPT_ID)) return;

  // Cloudflare keeps its listeners after the script element is removed. Its
  // beacon reads this configuration before sending each report. Retain the
  // configuration for re-enabling, but hide it immediately on opt-out.
  let configuration: unknown;
  Object.defineProperty(window, "__cfBeacon", {
    configurable: true,
    get: () => isAnalyticsEnabled() ? configuration : undefined,
    set: (value: unknown) => {
      if (isAnalyticsEnabled()) configuration = value;
    },
  });

  const script = document.createElement("script");
  script.id = CF_BEACON_SCRIPT_ID;
  script.defer = true;
  script.src = CF_BEACON_SRC;
  script.setAttribute("data-cf-beacon", JSON.stringify({ token }));
  script.addEventListener("load", () => {
    // Consent may have been withdrawn while the script was loading.
    if (!configuration) script.remove();
  }, { once: true });
  script.addEventListener("error", () => script.remove(), { once: true });
  document.head.appendChild(script);
}

export function AppAnalytics() {
  const enabled = useAnalyticsPreference() === true;
  const vercelHosted = isVercelHosted();
  const morettaHosted = isMorettaHosted();

  useEffect(() => {
    if (!enabled || !vercelHosted || hasTrackedAppLoad) return;
    hasTrackedAppLoad = true;
    trackAppLoaded();
  }, [enabled, vercelHosted]);

  useEffect(() => {
    if (!enabled || !morettaHosted) return;
    const token = getCloudflareAnalyticsToken();
    if (token) startCloudflareAnalytics(token);
  }, [enabled, morettaHosted]);

  if (!enabled || !vercelHosted) return null;
  return (
    <>
      <Analytics beforeSend={sanitizeVercelAnalyticsEvent} />
      <SpeedInsights beforeSend={sanitizeVercelSpeedInsightsEvent} />
    </>
  );
}
