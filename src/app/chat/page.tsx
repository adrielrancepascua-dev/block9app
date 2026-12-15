"use client";

import { signedOutPath } from "@/utils/auth-entry";
import React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import ChatRoom from "@/components/ChatRoom";
import AppLoading from "@/components/AppLoading";
import ProfileLayout from "@/components/ProfileLayout";

export default function ChatPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (!loading && !user) router.replace(signedOutPath());
  }, [user, loading, router]);

  if (loading || !user) return <AppLoading />;

  return (
    <ProfileLayout fill containerClassName="max-w-6xl">
      <div className="flex min-h-0 flex-1 flex-col">
        <ChatRoom />
      </div>
    </ProfileLayout>
  );
}
