"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/SupabaseAuthContext";
import ChatRoom from "@/components/ChatRoom";
import AppLoading from "@/components/AppLoading";
import ProfileLayout from "@/components/ProfileLayout";

export default function ChatPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  if (loading || !user) return <AppLoading />;

  return (
    <ProfileLayout fill containerClassName="max-w-6xl">
      <div className="flex min-h-0 flex-1 flex-col pt-3 md:pt-0">
        <ChatRoom />
      </div>
    </ProfileLayout>
  );
}
