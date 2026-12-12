import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Inter } from "next/font/google";
import "./globals.css";
import { OfflineBanner, ServiceWorker } from "@/components/pwa";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/install-capture";
import { THEME_SCRIPT } from "@/lib/theme";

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
  // Browser bar colour; follows the device setting (a theme picked in Settings can't change it before load).
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#131c2e" },
  ],
  // Draw edge to edge; the bottom bar pads itself clear of the iPhone home indicator.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script sets class="dark" before React loads, so the class can differ from the server's.
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Plain inline script in <head>: runs before the first paint, so there's no flash of the light theme. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full font-sans">
        <Script id="install-capture" strategy="beforeInteractive">{INSTALL_CAPTURE_SCRIPT}</Script>
        {children}
        <OfflineBanner />
        <ServiceWorker />
      </body>
    </html>
  );
}
