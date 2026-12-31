import "leaflet/dist/leaflet.css";
import "./street.css";
import RecoveryBoundary from "./RecoveryBoundary";
import type { Metadata } from "next";
import "./globals.css";
import "./journey-summary.css";
import "./pickup-map.css";
import "./stop-input.css";
import "./ride-planner.css";
import "./commute.css";
import "./bookings.css";
import "./mobile-shell.css";
import "./premium.css";
import "./tokens.css";
import "./theme.css";

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  title: "Wayfolk · Community rides",
  icons: { icon: "/favicon.svg" },
  description: "Share your commute across Whitefield.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased"><RecoveryBoundary>{children}</RecoveryBoundary></body>
    </html>
  );
}
