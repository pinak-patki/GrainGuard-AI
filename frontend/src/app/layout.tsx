import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GrainGuard AI — Smart Hermetic Grain Silo & Moisture Monitoring",
  description:
    "Intelligent grain storage monitoring, environmental risk assessment, virtual simulation, and decision support.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
