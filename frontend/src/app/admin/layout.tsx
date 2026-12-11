import React from "react";
import { WorkspaceLayoutClient } from "@/components/layout/WorkspaceLayoutClient";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceLayoutClient>{children}</WorkspaceLayoutClient>;
}
