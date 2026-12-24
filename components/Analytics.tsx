"use client";

import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

type Clarity = ((...args: unknown[]) => void) & { q?: IArguments[] };

export default function Analytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags;
    if (!tags) return;

    const browser = window as Window & {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
      clarity?: Clarity;
    };

    function load(src: string, attributes: Record<string, string> = {}, bootstrap?: () => void) {
      const url = new URL(src).href;
      if (Array.from(document.scripts).some((script) => script.src === url &&
        Object.entries(attributes).every(([name, value]) => script.getAttribute(name) === value))) return;

      bootstrap?.();
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
      document.head.appendChild(script);
    }

    const { ga4, gtm, clarity, cloudflare, plausible } = tags;
    if (ga4) {
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`, {}, () => {
        const dataLayer = browser.dataLayer = browser.dataLayer || [];
        const gtag = browser.gtag = browser.gtag || function () { dataLayer.push(arguments); };
        gtag("js", new Date());
        gtag("config", ga4);
      });
    }
    if (clarity) {
      load(`https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`, {}, () => {
        const queue: Clarity = function () { (queue.q = queue.q || []).push(arguments); };
        browser.clarity = browser.clarity || queue;
      });
    }
    if (gtm) {
      load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`, {}, () => {
        browser.dataLayer = browser.dataLayer || [];
        browser.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      });
    }
    if (cloudflare) {
      load("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: cloudflare }),
      });
    }
    if (plausible?.src && plausible.domain) {
      try {
        if (new URL(plausible.src).protocol === "https:") {
          load(plausible.src, { "data-domain": plausible.domain });
        }
      } catch {
        // Ignore a malformed configured URL without affecting other tags.
      }
    }
  }, []);

  return null;
}
