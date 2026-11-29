import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlagPilot — AI rollout agent for Flagsmith",
  description:
    "Turn a plain-English feature request into a safe, approval-gated Flagsmith rollout. Toggle Wars 2026, Track 02.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
