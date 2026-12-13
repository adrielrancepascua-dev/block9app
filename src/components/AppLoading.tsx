export default function AppLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[100dvh] items-center justify-center bg-[var(--background)] text-[var(--ink)]"
    >
      <div className="flex flex-col items-center gap-5">
        <p className="animate-breathe text-[1.65rem] font-semibold leading-none tracking-[0.24em]">BLOCK 9</p>
        <span className="relative block h-0.5 w-24 overflow-hidden rounded-full bg-[var(--line)]" aria-hidden="true">
          <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-[var(--accent-text)] motion-safe:animate-[loading-bar_1.1s_ease-in-out_infinite]" />
        </span>
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}
