import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ASTRA English",
  description: "Твоя особиста голосова школа англійської",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "ASTRA English",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#4f5dff",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uk" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
