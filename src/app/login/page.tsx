"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronDown, Smartphone } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { AuthDivider, AuthError, AuthField, AuthScreen, GoogleButton, PrimaryButton, readableAuthError } from "@/components/auth-ui";
import { useInstallState } from "@/components/InstallPrompt";
import { GOOGLE_SIGN_IN_ENABLED } from "@/utils/appwrite-config";

const METHOD_KEY = "block9-login-method";
const noSubscribe = () => () => {};
const readLastMethod = () => localStorage.getItem(METHOD_KEY);

export default function LoginPage() {
  const { signIn, signInWithGoogle } = useAuth();
  const install = useInstallState();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"email" | "google" | null>(null);
  const [emailOpened, setShowEmail] = useState(false);
  // Open the email form straight away for people who signed in with it last time.
  const lastMethod = useSyncExternalStore(noSubscribe, readLastMethod, () => null);
  const showEmail = !GOOGLE_SIGN_IN_ENABLED || emailOpened || lastMethod === "email";

  const startGoogle = async (nextPath: string) => {
    setError("");
    setPending("google");
    localStorage.setItem(METHOD_KEY, "google");
    try {
      await signInWithGoogle(nextPath);
    } catch (err: unknown) {
      setPending(null);
      setError(readableAuthError(err));
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setPending("email");
    try {
      await signIn(email.trim(), password);
      localStorage.setItem(METHOD_KEY, "email");
    } catch (err: unknown) {
      setPending(null);
      setError(readableAuthError(err));
    }
  };

  return (
    <AuthScreen subtitle="Class schedule, freedom wall and chat for the block.">
      {error ? <AuthError>{error}</AuthError> : null}

      {GOOGLE_SIGN_IN_ENABLED ? (
        <GoogleButton label="Continue with Google" pending={pending === "google"} onClick={() => void startGoogle("/")} />
      ) : null}

      {showEmail ? (
        <>
          {GOOGLE_SIGN_IN_ENABLED ? <AuthDivider>or with your email</AuthDivider> : null}
          <form onSubmit={submit} className="space-y-3">
            <AuthField
              label="Email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              inputMode="email"
              required
              placeholder="you@gmail.com"
            />
            <AuthField
              label="Password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              placeholder="Your password"
            />
            <div className="pt-1">
              <PrimaryButton pending={pending === "email"} pendingLabel="Signing in">
                Sign in
              </PrimaryButton>
            </div>
            <p className="text-center">
              <Link href="/forgot" className="text-sm font-medium text-white/75 underline decoration-white/30 underline-offset-4 hover:text-white">
                Forgot password?
              </Link>
            </p>
          </form>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setShowEmail(true)}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full border border-white/30 text-sm font-semibold text-white transition hover:bg-white/10 active:scale-[0.98]"
        >
          Sign in with email
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      <p className="mt-6 text-center text-sm text-white/75">
        New here?{" "}
        <Link href="/register" className="font-semibold text-white underline decoration-white/40 underline-offset-4">
          Create an account
        </Link>
      </p>

      {install.ready && !install.standalone ? (
        <Link
          href="/get"
          className="mx-auto mt-4 flex w-fit items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/85 transition hover:bg-white/15 hover:text-white"
        >
          <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
          Get the app
        </Link>
      ) : null}
    </AuthScreen>
  );
}
