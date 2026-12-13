"use client";

import { useEffect, useState } from "react";

/** Renders `value` as a crisp SVG QR code. The encoder loads only when this mounts. */
export default function QrCode({ value, size = 168, className = "" }: { value: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("qrcode")
      .then((qr) => qr.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1626", light: "#00000000" } }))
      .then((markup) => {
        if (!cancelled) setSvg(markup);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <div
      role="img"
      aria-label={`QR code for ${value}`}
      className={`[&>svg]:h-full [&>svg]:w-full ${className}`}
      style={{ width: size, height: size }}
      // The SVG is generated locally from `value`, not from user HTML.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
