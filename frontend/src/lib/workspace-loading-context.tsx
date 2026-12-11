"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

interface WorkspaceLoadingContextValue {
  pageLoading: boolean;
  setPageLoading: (loading: boolean) => void;
}

const WorkspaceLoadingContext = createContext<WorkspaceLoadingContextValue>({
  pageLoading: false,
  setPageLoading: () => undefined,
});

export function WorkspaceLoadingProvider({ children }: { children: React.ReactNode }) {
  const [pageLoading, setPageLoadingState] = useState(false);

  const setPageLoading = useCallback((loading: boolean) => {
    setPageLoadingState(loading);
  }, []);

  return (
    <WorkspaceLoadingContext.Provider value={{ pageLoading, setPageLoading }}>
      {children}
    </WorkspaceLoadingContext.Provider>
  );
}

/**
 * Syncs an inner route's async loading state to the persistent layout's
 * content-area top progress bar without re-mounting the sidebar.
 */
export function useWorkspaceLoading(isLoading: boolean): void {
  const { setPageLoading } = useContext(WorkspaceLoadingContext);

  useEffect(() => {
    setPageLoading(isLoading);
    return () => {
      setPageLoading(false);
    };
  }, [isLoading, setPageLoading]);
}

export function useWorkspaceLoadingState(): boolean {
  return useContext(WorkspaceLoadingContext).pageLoading;
}
