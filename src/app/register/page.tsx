"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { GOOGLE_SIGN_IN_ENABLED } from "@/utils/appwrite-config";
import {
  AuthDivider,
  AuthError,
  AuthField,
  AuthScreen,
  AuthSwitch,
  GoogleButton,
  PrimaryButton,
  readableAuthError,
} from "@/components/auth-ui";

export default function RegisterPage() {
  const router = useRouter();
  const { signUp, signInWithGoogle } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"email" | "google" | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setPending("email");
    try {
      const check = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secretCode: code }),
      });
      if (!check.ok) {
        const body = await check.json().catch(() => ({}));
        throw new Error(body.message || "That class code isn't right.");
      }
      await signUp({ name, email, password });
      localStorage.setItem("block9-login-method", "email");
      router.replace("/");
    } catch (err: unknown) {
      setPending(null);
      setError(readableAuthError(err));
    }
  };

  const startGoogle = async () => {
    setError("");
    setPending("google");
    try {
      await signInWithGoogle("/welcome");
    } catch (err: unknown) {
      setPending(null);
      setError(readableAuthError(err));
    }
  };

  return (
    <AuthScreen subtitle="Join the block. Ask your class rep for the class code.">
      {error ? <AuthError>{error}</AuthError> : null}

      <form onSubmit={submit} className="space-y-3">
        <AuthField
          label="Your name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          required
          maxLength={80}
          placeholder="What classmates call you"
        />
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
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="At least 8 characters"
        />
        <AuthField
          label="Class code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          required
          placeholder="From your class rep"
        />
        <div className="pt-1">
          <PrimaryButton pending={pending === "email"} pendingLabel="Creating your account">
            Create account
          </PrimaryButton>
        </div>
      </form>

      {GOOGLE_SIGN_IN_ENABLED ? (
        <>
          <AuthDivider>or</AuthDivider>
          <GoogleButton label="Sign up with Google" pending={pending === "google"} onClick={() => void startGoogle()} />
        </>
      ) : null}

      <AuthSwitch prompt="Already joined?" href="/login" label="Sign in" />
    </AuthScreen>
  );
}
