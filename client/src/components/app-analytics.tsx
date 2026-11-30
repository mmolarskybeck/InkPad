import { useEffect, useState } from "react";
import { Analytics } from "@vercel/analytics/react";
import {
  ANALYTICS_ENABLED_STORAGE_KEY,
  isAnalyticsEnabled,
  sanitizeVercelAnalyticsEvent,
  trackAppLoaded,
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

export function AppAnalytics() {
  const [enabled, setEnabled] = useState(isAnalyticsEnabled);
  const vercelHosted = isVercelHosted();
  const morettaHosted = isMorettaHosted();

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === ANALYTICS_ENABLED_STORAGE_KEY) {
        setEnabled(isAnalyticsEnabled());
      }
    };

    const handlePreferenceChange = () => {
      setEnabled(isAnalyticsEnabled());
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("inkpad:analytics-preference-change", handlePreferenceChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("inkpad:analytics-preference-change", handlePreferenceChange);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !vercelHosted || hasTrackedAppLoad) return;
    hasTrackedAppLoad = true;
    trackAppLoaded();
  }, [enabled, vercelHosted]);

  useEffect(() => {
    if (!morettaHosted) return;
    const token = getCloudflareAnalyticsToken();
    const existing = document.getElementById(CF_BEACON_SCRIPT_ID);

    if (!enabled || !token) {
      existing?.remove();
      return;
    }

    if (existing) return;

    const script = document.createElement("script");
    script.id = CF_BEACON_SCRIPT_ID;
    script.defer = true;
    script.src = CF_BEACON_SRC;
    script.setAttribute("data-cf-beacon", JSON.stringify({ token }));
    document.head.appendChild(script);

    return () => {
      script.remove();
    };
  }, [enabled, morettaHosted]);

  if (!enabled || !vercelHosted) return null;

  return <Analytics beforeSend={sanitizeVercelAnalyticsEvent} />;
}
