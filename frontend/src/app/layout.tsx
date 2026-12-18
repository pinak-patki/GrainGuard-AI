import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GrainGuard AI — Stored Grain & Silo Risk Monitoring",
  description:
    "Monitor stored grain temperature, moisture, relative humidity, and CO2 dynamics with ML risk scoring and operational inspection alerts.",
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
