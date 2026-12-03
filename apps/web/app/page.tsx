"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) {
      return;
    }
    router.replace(user ? "/chat" : "/login");
  }, [isLoading, router, user]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#09090b] text-sm text-zinc-400">
      Loading Cortex…
    </main>
  );
}
