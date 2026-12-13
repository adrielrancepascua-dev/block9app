"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import AuthBackdrop from "@/components/AuthBackdrop";

/**
 * Sign-in layout: the class photo stays visible, with a glass panel over it.
 * On phones the panel sits at the bottom like a sheet so faces aren't covered;
 * on wider screens it centers.
 */
export function AuthScreen({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-[100dvh] items-end justify-center overflow-x-hidden px-3 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:px-8 sm:py-12">
      <AuthBackdrop />
      <main className="auth-card relative z-10 w-full max-w-[24rem] rounded-[1.9rem] px-6 pt-7 pb-6 text-white motion-safe:animate-[auth-rise_0.5s_cubic-bezier(0.2,0.8,0.2,1)_both] sm:px-8 sm:pt-9 sm:pb-8">
        <div className="mb-7 text-center">
          <Image
            src="/icon-192.png"
            alt=""
            width={56}
            height={56}
            priority
            className="mx-auto mb-4 h-14 w-14 rounded-[1.05rem] shadow-[0_10px_24px_rgba(0,0,0,0.3)]"
          />
          <h1 className="text-[1.9rem] font-semibold leading-none tracking-[0.2em] sm:text-[2.2rem]">BLOCK 9</h1>
          <p className="mx-auto mt-3 max-w-[17rem] text-sm leading-relaxed text-white/75">{subtitle}</p>
        </div>
        {children}
        <p className="mt-5 text-center text-xs text-white/50">
          <Link href="/privacy" className="underline decoration-white/25 underline-offset-4 hover:text-white/80">
            Privacy
          </Link>
        </p>
      </main>
    </div>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="mb-4 flex items-start gap-2 rounded-2xl border border-rose-200/30 bg-rose-500/25 px-3 py-2.5 text-sm text-rose-50">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export function AuthField({
  label,
  hint,
  type = "text",
  ...input
}: { label: string; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const [reveal, setReveal] = useState(false);
  const isPassword = type === "password";

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-white/90">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && reveal ? "text" : type}
          className={`w-full rounded-2xl border border-white/25 bg-white/10 px-4 py-3.5 text-base text-white outline-none transition placeholder:text-white/45 focus:border-white/70 focus:bg-white/15 focus:ring-2 focus:ring-white/20 ${
            isPassword ? "pr-12" : ""
          }`}
          {...input}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setReveal((value) => !value)}
            aria-label={reveal ? "Hide password" : "Show password"}
            aria-pressed={reveal}
            className="absolute inset-y-0 right-1 my-auto flex h-10 w-10 items-center justify-center rounded-full text-white/60 transition hover:text-white"
          >
            {reveal ? <EyeOff className="h-[1.1rem] w-[1.1rem]" /> : <Eye className="h-[1.1rem] w-[1.1rem]" />}
          </button>
        ) : null}
      </div>
      {hint ? <p className="mt-1.5 text-xs leading-relaxed text-white/60">{hint}</p> : null}
    </div>
  );
}

export function PrimaryButton({ pending, pendingLabel, children }: { pending: boolean; pendingLabel: string; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1d4f91] px-4 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(7,17,31,0.25)] transition hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {pending ? pendingLabel : children}
    </button>
  );
}

export function GoogleButton({ label, pending, onClick }: { label: string; pending: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-white px-4 text-sm font-semibold text-[#142033] shadow-[0_10px_24px_rgba(7,17,31,0.22)] transition hover:bg-white/90 active:scale-[0.98] disabled:cursor-wait disabled:opacity-80"
    >
      {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleMark />}
      {pending ? "Opening Google" : label}
    </button>
  );
}

export function AuthDivider({ children }: { children: ReactNode }) {
  return (
    <div className="my-5 flex items-center gap-3 text-xs font-medium text-white/55">
      <span className="h-px flex-1 bg-white/20" />
      {children}
      <span className="h-px flex-1 bg-white/20" />
    </div>
  );
}

export function AuthSwitch({ prompt, href, label }: { prompt: string; href: string; label: string }) {
  return (
    <p className="mt-6 text-center text-sm text-white/75">
      {prompt}{" "}
      <Link href={href} className="font-semibold text-white underline decoration-white/40 underline-offset-4">
        {label}
      </Link>
    </p>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.05l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

/** Turn Appwrite and network errors into something a classmate can act on. */
export function readableAuthError(err: unknown) {
  const message = err instanceof Error ? err.message : "Could not sign in.";
  const type = (err as { type?: string } | null)?.type ?? "";
  if (/provider.*(disabled|not enabled)|unsupported provider/i.test(message) || type === "project_provider_disabled") {
    return "Google sign-in isn't turned on yet. Use your email for now.";
  }
  if (message === "Failed to fetch" || /network/i.test(message)) {
    return "Could not reach Block 9. Check your connection and try again.";
  }
  if (type === "user_invalid_credentials" || /invalid credentials/i.test(message)) {
    return "That email and password do not match.";
  }
  if (type === "user_already_exists" || /already exists/i.test(message)) {
    return "That email already has an account. Sign in instead.";
  }
  if (type === "general_rate_limit_exceeded" || /rate limit/i.test(message)) {
    return "Too many tries. Wait a minute and try again.";
  }
  if (/password/i.test(message) && /8/.test(message)) {
    return "Use a password with at least 8 characters.";
  }
  return message;
}
