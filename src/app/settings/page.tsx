"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/SupabaseAuthContext";
import { useTheme, type ThemeChoice } from "@/context/ThemeContext";
import { CLASS_PHOTO } from "@/utils/brand";
import ProfileLayout from "@/components/ProfileLayout";
import { supabase } from "@/utils/supabase";
import { toast } from "sonner";
import { Camera, ImageIcon, Loader2, LogOut, Moon, Sun, SunMoon, Trash2, UserRound } from "lucide-react";
import AppLoading from "@/components/AppLoading";
import InstallCard from "@/components/InstallCard";

export default function SettingsPage() {
  const { user, profile, loading, signOut, refreshProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const router = useRouter();

  const [name, setName] = useState("");
  const [customBgUrl, setCustomBgUrl] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [backgroundFile, setBackgroundFile] = useState<File | null>(null);
  const [backgroundPreviewUrl, setBackgroundPreviewUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }

    if (profile) {
      setName(profile.name || "");
      setCustomBgUrl(profile.custom_bg_url || "");
      setAvatarUrl(profile.avatar_url || "");
    }
  }, [profile, loading, user, router]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) {
        URL.revokeObjectURL(avatarPreviewUrl);
      }
      if (backgroundPreviewUrl) {
        URL.revokeObjectURL(backgroundPreviewUrl);
      }
    };
  }, [avatarPreviewUrl, backgroundPreviewUrl]);

  const releasePreviewUrl = (url: string | null) => {
    if (url) {
      URL.revokeObjectURL(url);
    }
  };

  const uploadMediaFile = async (file: File, folder: "avatars" | "backgrounds") => {
    if (!user) throw new Error("User not authenticated");

    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const safeExtension = extension.replace(/[^a-z0-9]/g, "") || "jpg";
    const randomPart = Math.random().toString(36).slice(2, 9);
    const path = `${user.id}/${folder}/${Date.now()}-${randomPart}.${safeExtension}`;

    const { error: uploadError } = await supabase.storage
      .from("profile-media")
      .upload(path, file, {
        upsert: false,
        cacheControl: "3600",
        contentType: file.type || undefined,
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data } = supabase.storage.from("profile-media").getPublicUrl(path);
    return data.publicUrl;
  };

  const onAvatarFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }

    releasePreviewUrl(avatarPreviewUrl);
    const preview = URL.createObjectURL(file);
    setAvatarFile(file);
    setAvatarPreviewUrl(preview);
    setRemoveAvatar(false);
  };

  const onBackgroundFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }

    releasePreviewUrl(backgroundPreviewUrl);
    const preview = URL.createObjectURL(file);
    setBackgroundFile(file);
    setBackgroundPreviewUrl(preview);
  };

  const clearAvatarSelection = () => {
    setAvatarFile(null);
    releasePreviewUrl(avatarPreviewUrl);
    setAvatarPreviewUrl(null);
  };

  const clearBackgroundSelection = () => {
    setBackgroundFile(null);
    releasePreviewUrl(backgroundPreviewUrl);
    setBackgroundPreviewUrl(null);
  };

  const handleSave = async () => {
    if (!user) {
      toast.error("User not authenticated");
      return;
    }

    if (!name.trim()) {
      toast.error("Please enter a name");
      return;
    }

    setIsSaving(true);

    try {
      let nextAvatarUrl = removeAvatar ? null : avatarUrl || null;
      let nextBackgroundUrl = customBgUrl.trim() || null;

      if (avatarFile) {
        nextAvatarUrl = await uploadMediaFile(avatarFile, "avatars");
      }

      if (backgroundFile) {
        nextBackgroundUrl = await uploadMediaFile(backgroundFile, "backgrounds");
      }

      const baseUpdates = {
        name: name.trim(),
        custom_bg_url: nextBackgroundUrl,
      };

      let avatarColumnMissing = false;

      const { error: primaryError } = await supabase
        .from("profiles")
        .update({
          ...baseUpdates,
          avatar_url: nextAvatarUrl,
        })
        .eq("user_id", user.id);

      if (primaryError?.code === "42703") {
        avatarColumnMissing = true;
        const { error: fallbackError } = await supabase
          .from("profiles")
          .update(baseUpdates)
          .eq("user_id", user.id);

        if (fallbackError) {
          throw fallbackError;
        }
      } else if (primaryError) {
        throw primaryError;
      }

      setAvatarUrl(nextAvatarUrl || "");
      setCustomBgUrl(nextBackgroundUrl || "");
      setRemoveAvatar(false);
      clearAvatarSelection();
      clearBackgroundSelection();
      void refreshProfile();

      if (avatarColumnMissing) {
        toast.success("Settings saved. Profile photo is temporarily unavailable.");
      } else {
        toast.success("Saved.");
      }
    } catch (err: any) {
      console.error("Error saving settings:", err.message);
      if (/bucket|storage|not found/i.test(err?.message || "")) {
        toast.error("Media upload is temporarily unavailable. Please try again later.");
      } else {
        toast.error(`Failed to save settings: ${err.message || "Unknown error"}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const resolvedAvatarPreview = removeAvatar
    ? ""
    : avatarPreviewUrl || avatarUrl || "";


  if (loading) {
    return (
      <AppLoading />
    );
  }

  const backgroundPreview = backgroundPreviewUrl || (customBgUrl.trim().startsWith("http") ? customBgUrl : CLASS_PHOTO);
  const themeOptions: { id: ThemeChoice; label: string; icon: typeof Sun }[] = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "Auto", icon: SunMoon },
  ];

  // Only show Save when something changed, so the page stays calm.
  const dirty =
    name.trim() !== (profile?.name ?? "").trim() ||
    Boolean(avatarFile) ||
    (removeAvatar && Boolean(profile?.avatar_url)) ||
    Boolean(backgroundFile) ||
    customBgUrl.trim() !== (profile?.custom_bg_url ?? "").trim();

  const discard = () => {
    setName(profile?.name || "");
    setCustomBgUrl(profile?.custom_bg_url || "");
    setRemoveAvatar(false);
    clearAvatarSelection();
    clearBackgroundSelection();
  };

  const card = "rounded-[1.5rem] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]";
  const label = "text-xs font-bold tracking-wide text-[var(--muted)] uppercase";
  const quietButton =
    "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--quiet)] px-4 text-sm font-semibold text-[var(--ink)] transition hover:brightness-95 disabled:opacity-50";

  return (
    <ProfileLayout>
      <div className="space-y-4">
        <h1 className="px-1 text-[1.85rem] font-semibold tracking-tight">Me</h1>

        <section className={`${card} flex flex-col items-center text-center`}>
          <div className="relative">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-[var(--accent)] text-3xl font-semibold text-white ring-4 ring-[var(--accent-soft)]">
              {resolvedAvatarPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolvedAvatarPreview} alt="" className="h-full w-full object-cover" />
              ) : name.trim() ? (
                name.trim().charAt(0).toUpperCase()
              ) : (
                <UserRound className="h-10 w-10" />
              )}
            </div>
            <label
              className="absolute -right-1 -bottom-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 border-[var(--surface)] bg-[var(--ink)] text-[var(--surface)] shadow-md transition hover:scale-105"
              aria-label="Change photo"
            >
              <Camera className="h-4 w-4" />
              <input type="file" accept="image/*" onChange={onAvatarFileChange} className="sr-only" disabled={isSaving} />
            </label>
          </div>
          <p className="mt-3 text-xl font-semibold tracking-tight">{name.trim() || "Your name"}</p>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            {profile?.role === "admin" ? "Admin · can add and edit classes" : "Student"}
          </p>
          {resolvedAvatarPreview ? (
            <button
              type="button"
              onClick={() => {
                setRemoveAvatar(true);
                clearAvatarSelection();
              }}
              disabled={isSaving}
              className="mt-1 text-xs font-semibold text-[var(--muted)] underline-offset-2 hover:text-[var(--danger)] hover:underline"
            >
              Remove photo
            </button>
          ) : null}

          <div className="mt-5 w-full text-left">
            <label htmlFor="name" className={label}>
              Display name
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="The name classmates see"
              maxLength={80}
              className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--quiet)] px-4 py-3 text-base text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>
        </section>

        <section className={card}>
          <h2 className={label}>Header photo</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Shown at the top of Today.</p>
          <div
            className="mt-3 h-32 rounded-2xl border border-[var(--line)] bg-cover bg-[center_35%]"
            style={{ backgroundImage: `url('${backgroundPreview}')` }}
            role="img"
            aria-label="Header photo preview"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <label className={quietButton}>
              <ImageIcon className="h-4 w-4" />
              Choose photo
              <input type="file" accept="image/*" onChange={onBackgroundFileChange} className="sr-only" disabled={isSaving} />
            </label>
            {backgroundFile || customBgUrl.trim() ? (
              <button
                type="button"
                onClick={() => {
                  clearBackgroundSelection();
                  setCustomBgUrl("");
                }}
                className={quietButton}
              >
                <Trash2 className="h-4 w-4" />
                Use class photo
              </button>
            ) : null}
          </div>
        </section>

        <section className={card}>
          <h2 className={label}>Appearance</h2>
          <div role="radiogroup" aria-label="Theme" className="mt-3 grid grid-cols-3 gap-2">
            {themeOptions.map((option) => {
              const Icon = option.icon;
              const on = theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setTheme(option.id)}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border text-sm font-semibold transition ${
                    on
                      ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--line)] text-[var(--muted)] hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>

        <InstallCard />

        <button
          type="button"
          onClick={() => void signOut()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[1.5rem] border border-[var(--line)] bg-[var(--surface)] text-sm font-semibold text-[var(--danger)] transition hover:bg-[var(--quiet)]"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
        {dirty ? <div className="h-16" aria-hidden="true" /> : null}
      </div>

      {dirty ? (
        <div className="animate-rise fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5 pl-5 shadow-[var(--shadow-raised)] md:bottom-6">
          <span className="flex-1 text-sm font-semibold">Unsaved changes</span>
          <button
            type="button"
            onClick={discard}
            disabled={isSaving}
            className="min-h-10 rounded-full px-4 text-sm font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save
          </button>
        </div>
      ) : null}
    </ProfileLayout>
  );
}
