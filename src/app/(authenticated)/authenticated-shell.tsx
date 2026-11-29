"use client";
import { useEffect } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { UserButton } from "@clerk/nextjs";
import { api } from "@convex/_generated/api";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { DemoMode } from "@/components/demo-mode";

export function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const currentUser = useQuery(api.users.getCurrent, isAuthenticated ? {} : "skip");
  const upsertCurrentUser = useMutation(api.users.upsertCurrentUser);

  useEffect(() => {
    if (isAuthenticated && currentUser === null) {
      upsertCurrentUser({}).catch(console.error);
    }
  }, [isAuthenticated, currentUser, upsertCurrentUser]);

  if (currentUser && !currentUser.isActive) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="flex max-w-sm flex-col items-center gap-4 text-center">
          <p className="text-base font-semibold">Waiting for access</p>
          <p className="text-sm text-muted-foreground">
            Your account is set up. A BoardRoom Admin needs to activate it in Settings before you can see board materials.
          </p>
          <UserButton />
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <main className="p-8">
          {children}
        </main>
        <DemoMode />
      </SidebarInset>
    </SidebarProvider>
  );
}
