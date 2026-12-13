"use client";

import { useState } from "react";
import { account } from "@/utils/appwrite";
import { AuthError, AuthField, AuthScreen, AuthSwitch, PrimaryButton, readableAuthError } from "@/components/auth-ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError("Enter the email you sign in with.");
      return;
    }
    setError("");
    setPending(true);
    try {
      await account.createRecovery({ email: address, url: `${window.location.origin}/reset` });
      setSentTo(address);
    } catch (err: unknown) {
      const type = (err as { type?: string } | null)?.type;
      // Don't reveal whether an account exists: treat "not found" as sent.
      if (type === "user_not_found") setSentTo(address);
      else setError(readableAuthError(err));
    } finally {
      setPending(false);
    }
  };

  if (sentTo) {
    return (
      <AuthScreen subtitle="Check your inbox.">
        <p className="rounded-2xl bg-white/10 px-4 py-3.5 text-sm leading-relaxed text-white/90">
          If <span className="font-semibold text-white">{sentTo}</span>{" "}has a Block 9 account, a reset link is on its way.
          It works for one hour. Check spam if you don&apos;t see it.
        </p>
        <AuthSwitch prompt="Remembered it?" href="/login" label="Back to sign in" />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen subtitle="Forgot your password? We'll email you a link to set a new one.">
      {error ? <AuthError>{error}</AuthError> : null}
      <form onSubmit={submit} className="space-y-3.5">
        <AuthField
          label="Email"
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError("");
          }}
          autoComplete="email"
          inputMode="email"
          required
          placeholder="you@gmail.com"
        />
        <div className="pt-1">
          <PrimaryButton pending={pending} pendingLabel="Sending">
            Send reset link
          </PrimaryButton>
        </div>
      </form>
      <AuthSwitch prompt="Remembered it?" href="/login" label="Back to sign in" />
    </AuthScreen>
  );
}
