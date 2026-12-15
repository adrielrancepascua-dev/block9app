"use client";

import { signedOutPath } from "@/utils/auth-entry";
import React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import FreedomWall from "@/components/FreedomWall";
import AppLoading from "@/components/AppLoading";
import ChromeTint from "@/components/ChromeTint";

export default function FreedomWallPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (!loading && !user) {
      router.replace(signedOutPath());
    }
  }, [user, loading, router]);

  if (loading || !user) return <AppLoading />;

  return (
    <div className="fixed inset-0 z-10 pt-[var(--install-prompt-bottom,0px)] md:pt-[max(4rem,var(--install-prompt-bottom,0px))]">
      <ChromeTint source="#c07a3d" />
      <FreedomWall />
    </div>
  );
}
