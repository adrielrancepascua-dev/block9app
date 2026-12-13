"use client";

import { ReactNode } from "react";
import ChromeTint from "@/components/ChromeTint";

/**
 * The app's page frame: a calm, solid background with room for the nav bars.
 * `fill` makes the page exactly one screen tall (chat), otherwise it scrolls.
 */
export default function ProfileLayout({
  children,
  containerClassName,
  fill = false,
  tint = "page",
}: {
  children: ReactNode;
  containerClassName?: string;
  fill?: boolean;
  /** Status-bar color: "page", a hex color, or an image URL. */
  tint?: string;
}) {
  const widthClass = containerClassName?.trim() || "max-w-2xl";

  return (
    <div className={`relative w-full bg-[var(--background)] text-[var(--ink)] ${fill ? "flex min-h-0 flex-1 flex-col" : "min-h-[100dvh]"}`}>
      <ChromeTint source={tint} />
      <main
        className={`relative mx-auto flex w-full flex-col ${widthClass} ${
          fill
            ? "h-[100dvh] pt-[max(env(safe-area-inset-top),var(--install-prompt-bottom,0px))] pb-[calc(68px+env(safe-area-inset-bottom))] md:h-[calc(100dvh-4rem)] md:px-6 md:pt-[max(1rem,var(--install-prompt-inset,0px))] md:pb-4"
            : "min-h-[100dvh] px-4 pt-[max(calc(env(safe-area-inset-top)+1rem),var(--install-prompt-bottom,0px))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 md:pt-[max(2rem,var(--install-prompt-inset,0px))] md:pb-12"
        }`}
      >
        {children}
      </main>
    </div>
  );
}
