"use client";

import { useEffect } from "react";
import { applyChromeColor, chromeColorFromImage } from "@/utils/chrome-color";

/**
 * Matches the phone's status bar and the page edge to what's on screen.
 * `source` is a hex color, an image URL (sampled), or "page" for the theme background.
 */
export default function ChromeTint({ source }: { source: string }) {
  useEffect(() => {
    let cancelled = false;

    if (source === "page") {
      const apply = () => {
        const color = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
        if (color) applyChromeColor(color);
      };
      apply();
      const observer = new MutationObserver(apply);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      return () => observer.disconnect();
    }

    if (source.startsWith("#")) {
      applyChromeColor(source);
      return;
    }

    chromeColorFromImage(source)
      .then((color) => {
        if (!cancelled) applyChromeColor(color);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [source]);

  return null;
}
