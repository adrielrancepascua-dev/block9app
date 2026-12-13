"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { AuthError, AuthField, AuthScreen, PrimaryButton, readableAuthError } from "@/components/auth-ui";
import AppLoading from "@/components/AppLoading";

export default function WelcomePage() {
  const { user, profile, loading, profileReady, finishAccount } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    if (!loading && profileReady && !user) {
      router.replace("/login");
    }
  }, [loading, profileReady, user, router]);

  useEffect(() => {
    if (seeded || !user || !profileReady) return;
    const gmail = user.email ?? "";
    const localPart = gmail.split("@")[0];
    if (profile?.name && profile.name !== localPart) {
      setName(profile.name);
    }
    setEmail(gmail);
    setSeeded(true);
  }, [profile?.name, profileReady, seeded, user]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter the name you want people to see.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter the email you want to sign in with.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters for the password.");
      return;
    }
    if (!code.trim()) {
      setError("Enter the class code from your class group chat.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const check = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secretCode: code.trim() }),
      });
      if (!check.ok) {
        const body = await check.json().catch(() => ({}));
        throw new Error(body.message || "That class code isn't right.");
      }
      await finishAccount({ name: trimmed, email, password });
      router.replace("/");
    } catch (err: unknown) {
      setError(err instanceof Error ? readableAuthError(err) : "Could not finish your account.");
      setSaving(false);
    }
  };

  if (loading || !profileReady || !user) {
    return <AppLoading label="Getting your account" />;
  }

  return (
    <AuthScreen subtitle="You're in with Google. Pick the name classmates see, a password for next time, and enter the class code.">
      {error ? <AuthError>{error}</AuthError> : null}
      <form onSubmit={save} className="space-y-3.5">
        <AuthField
          label="Your name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError("");
          }}
          autoComplete="nickname"
          maxLength={80}
          placeholder="What classmates will see"
        />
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
          placeholder="you@gmail.com"
          hint="From the Gmail you just used. You'll sign in with this next time."
        />
        <AuthField
          label="Password"
          type="password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (error) setError("");
          }}
          autoComplete="new-password"
          placeholder="At least 8 characters"
        />
        <AuthField
          label="Class code"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            if (error) setError("");
          }}
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="From the class group chat"
          hint="Keeps Block 9 to our section."
        />
        <div className="pt-1">
          <PrimaryButton pending={saving} pendingLabel="Saving">
            Save and continue
          </PrimaryButton>
        </div>
      </form>
    </AuthScreen>
  );
}
