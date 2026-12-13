"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { OAuthProvider, type Models } from "appwrite";
import { account, db, ID, ownerOnly } from "@/utils/appwrite";
import { readCachedProfile, writeCachedProfile } from "@/utils/profile-cache";

export interface User {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
}

export interface Profile {
  user_id: string;
  name: string;
  role: "student" | "admin" | "teacher";
  custom_bg_url: string | null;
  avatar_url?: string | null;
  name_confirmed?: boolean;
  created_at: string;
}

interface ProfileRow {
  name: string;
  custom_bg_url: string | null;
  avatar_url: string | null;
  name_confirmed: boolean | null;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  profileReady: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (details: { name: string; email: string; password: string }) => Promise<void>;
  signInWithGoogle: (nextPath?: string) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  finishAccount: (details: { name: string; email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Admins are marked with the "admin" label on their Appwrite account. Labels can
// only be set from the Appwrite console or with an API key, so nobody can make
// themselves an admin from the app.
function toUser(raw: Models.User<Models.Preferences>): User {
  return { id: raw.$id, email: raw.email, name: raw.name, isAdmin: raw.labels?.includes("admin") ?? false };
}

function toProfile(user: User, row: ProfileRow & { created_at: string }): Profile {
  return {
    user_id: user.id,
    name: row.name,
    role: user.isAdmin ? "admin" : "student",
    custom_bg_url: row.custom_bg_url ?? null,
    avatar_url: row.avatar_url ?? null,
    name_confirmed: row.name_confirmed ?? false,
    created_at: row.created_at,
  };
}

function fallbackName(user: User) {
  return user.name?.trim() || user.email.split("@")[0] || "Student";
}

/** OAuth comes back as ?userId=&secret= on the page we asked for. Turn it into a session. */
async function finishOAuthRedirect() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  // Password-reset links carry userId and secret too; those belong to /reset.
  if (url.pathname === "/reset") return;
  const userId = url.searchParams.get("userId");
  const secret = url.searchParams.get("secret");
  if (!userId || !secret) return;
  url.searchParams.delete("userId");
  url.searchParams.delete("secret");
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  try {
    await account.createSession({ tokenId: userId, secret });
  } catch (err) {
    console.error("Could not finish Google sign-in:", err);
  }
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileReady, setProfileReady] = useState(false);

  const applyProfile = useCallback((next: Profile | null) => {
    setProfile(next);
    writeCachedProfile(next);
  }, []);

  const loadProfile = useCallback(
    async (current: User) => {
      try {
        const existing = await db.maybe<ProfileRow>("profiles", current.id);
        if (existing.error) {
          console.error("Error fetching profile:", existing.error.message);
          return;
        }
        if (existing.data) {
          applyProfile(toProfile(current, existing.data));
          return;
        }
        const created = await db.create<ProfileRow>(
          "profiles",
          { name: fallbackName(current), name_confirmed: false },
          { id: current.id, permissions: ownerOnly(current.id) },
        );
        if (created.error) {
          console.error("Error creating profile:", created.error.message);
          return;
        }
        applyProfile(toProfile(current, created.data));
      } finally {
        setProfileReady(true);
      }
    },
    [applyProfile],
  );

  const loadSession = useCallback(async () => {
    try {
      const current = toUser(await account.get());
      setUser(current);
      const cached = readCachedProfile();
      if (cached?.user_id === current.id) setProfile({ ...cached, role: current.isAdmin ? "admin" : "student" });
      setLoading(false);
      await loadProfile(current);
      return current;
    } catch {
      setUser(null);
      setProfile(null);
      setProfileReady(true);
      setLoading(false);
      return null;
    }
  }, [loadProfile]);

  useEffect(() => {
    let cancelled = false;
    const failsafe = setTimeout(() => setLoading(false), 12000);
    void (async () => {
      await finishOAuthRedirect();
      if (!cancelled) await loadSession();
    })();
    return () => {
      cancelled = true;
      clearTimeout(failsafe);
    };
  }, [loadSession]);

  const signIn = async (email: string, password: string) => {
    // An old session blocks creating a new one.
    await account.deleteSession({ sessionId: "current" }).catch(() => {});
    await account.createEmailPasswordSession({ email: email.trim().toLowerCase(), password });
    setProfileReady(false);
    await loadSession();
  };

  const signUp = async ({ name, email, password }: { name: string; email: string; password: string }) => {
    await account.deleteSession({ sessionId: "current" }).catch(() => {});
    const cleanEmail = email.trim().toLowerCase();
    const created = await account.create({ userId: ID.unique(), email: cleanEmail, password, name: name.trim() });
    await account.createEmailPasswordSession({ email: cleanEmail, password });
    const current = toUser(created);
    await db.create<ProfileRow>(
      "profiles",
      { name: name.trim(), name_confirmed: true },
      { id: current.id, permissions: ownerOnly(current.id) },
    );
    setProfileReady(false);
    await loadSession();
  };

  const signInWithGoogle = async (nextPath = "/") => {
    const safePath = nextPath.startsWith("/") ? nextPath : "/";
    const back = `${window.location.origin}${safePath}`;
    const failure = `${window.location.origin}/login?error=google`;
    // Token flow: the session is created by our own request after the redirect, so it
    // still works when the browser blocks third-party cookies.
    account.createOAuth2Token({ provider: OAuthProvider.Google, success: back, failure });
  };

  const updateDisplayName = async (name: string) => {
    if (!user) throw new Error("Sign in before choosing a name.");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Enter a name.");
    const res = await db.upsert<ProfileRow>(
      "profiles",
      user.id,
      { name: trimmed, name_confirmed: true },
      ownerOnly(user.id),
    );
    if (res.error) throw new Error(res.error.message);
    await account.updateName({ name: trimmed }).catch(() => {});
    applyProfile(toProfile(user, res.data));
    setProfileReady(true);
  };

  const finishAccount = async ({ name, email, password }: { name: string; email: string; password: string }) => {
    if (!user) throw new Error("Sign in with Google before finishing your account.");
    await account.updatePassword({ password });
    const nextEmail = email.trim().toLowerCase();
    if (nextEmail && nextEmail !== user.email.toLowerCase()) {
      await account.updateEmail({ email: nextEmail, password });
    }
    await updateDisplayName(name);
  };

  const signOut = async () => {
    setLoading(true);
    await account.deleteSession({ sessionId: "current" }).catch((err) => console.error("Error signing out:", err));
    setUser(null);
    applyProfile(null);
    setLoading(false);
    router.push("/login");
  };

  const refreshProfile = async () => {
    if (user) await loadProfile(user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        profileReady,
        signIn,
        signUp,
        signInWithGoogle,
        updateDisplayName,
        finishAccount,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};
