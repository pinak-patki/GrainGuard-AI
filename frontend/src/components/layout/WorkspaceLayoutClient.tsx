"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { AuthProfileProvider, useAuthProfile } from "@/lib/use-auth-profile";
import {
  useWorkspaceLoadingState,
  WorkspaceLoadingProvider,
} from "@/lib/workspace-loading-context";

function WorkspaceShellFrame({ children }: { children: React.ReactNode }) {
  const { profile, accessToken, loading: authLoading } = useAuthProfile();
  const pageLoading = useWorkspaceLoadingState();

  return (
    <AppShell
      profile={profile}
      accessToken={accessToken}
      isLoading={authLoading || pageLoading}
    >
      {children}
    </AppShell>
  );
}

export function WorkspaceLayoutClient({ children }: { children: React.ReactNode }) {
  return (
    <AuthProfileProvider>
      <WorkspaceLoadingProvider>
        <WorkspaceShellFrame>{children}</WorkspaceShellFrame>
      </WorkspaceLoadingProvider>
    </AuthProfileProvider>
  );
}
