import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Inter } from "next/font/google";
import "./globals.css";
import { OfflineBanner, ServiceWorker } from "@/components/pwa";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/install-capture";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SchoolsOS",
  description: "One place for your school community: announcements, events and class updates.",
  applicationName: "SchoolsOS",
  // Home-screen app on iPhone: full screen, with a normal status bar above it.
  appleWebApp: { capable: true, title: "SchoolsOS", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  // Draw edge to edge; the bottom bar pads itself clear of the iPhone home indicator.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <Script id="install-capture" strategy="beforeInteractive">{INSTALL_CAPTURE_SCRIPT}</Script>
        {children}
        <OfflineBanner />
        <ServiceWorker />
      </body>
    </html>
  );
}
