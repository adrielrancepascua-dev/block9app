"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { account } from "@/utils/appwrite";
import { AuthError, AuthField, AuthScreen, AuthSwitch, PrimaryButton, readableAuthError } from "@/components/auth-ui";

const noSubscribe = () => () => {};
const readSearch = () => window.location.search;

export default function ResetPasswordPage() {
  const search = useSyncExternalStore(noSubscribe, readSearch, () => "");
  const params = new URLSearchParams(search);
  const userId = params.get("userId") ?? "";
  const secret = params.get("secret") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setError("");
    setPending(true);
    try {
      await account.updateRecovery({ userId, secret, password });
      setDone(true);
    } catch (err: unknown) {
      const type = (err as { type?: string } | null)?.type ?? "";
      if (/user_invalid_token|token/i.test(type)) {
        setError("This link has expired or was already used. Ask for a new one.");
      } else {
        setError(readableAuthError(err));
      }
    } finally {
      setPending(false);
    }
  };

  if (done) {
    return (
      <AuthScreen subtitle="Password updated.">
        <Link
          href="/login"
          className="flex min-h-12 w-full items-center justify-center rounded-full bg-white text-sm font-semibold text-slate-900 transition active:scale-[0.98]"
        >
          Sign in with your new password
        </Link>
      </AuthScreen>
    );
  }

  if (search && (!userId || !secret)) {
    return (
      <AuthScreen subtitle="This reset link is incomplete.">
        <p className="text-sm text-white/85">Open the link from the email again, or ask for a new one.</p>
        <AuthSwitch prompt="Need a new link?" href="/forgot" label="Send another" />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen subtitle="Pick a new password for Block 9.">
      {error ? <AuthError>{error}</AuthError> : null}
      <form onSubmit={submit} className="space-y-3.5">
        <AuthField
          label="New password"
          type="password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (error) setError("");
          }}
          autoComplete="new-password"
          required
          placeholder="At least 8 characters"
        />
        <AuthField
          label="Type it again"
          type="password"
          value={confirm}
          onChange={(event) => {
            setConfirm(event.target.value);
            if (error) setError("");
          }}
          autoComplete="new-password"
          required
        />
        <div className="pt-1">
          <PrimaryButton pending={pending} pendingLabel="Saving">
            Save new password
          </PrimaryButton>
        </div>
      </form>
      {error.includes("expired") ? <AuthSwitch prompt="Need a new link?" href="/forgot" label="Send another" /> : null}
    </AuthScreen>
  );
}
