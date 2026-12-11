import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `npm run dev` only: let phones reach the dev server through a Cloudflare tunnel or over home Wi-Fi.
  allowedDevOrigins: ["*.trycloudflare.com", "192.168.*.*"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The service worker must always be fetched fresh, so app updates reach installed phones.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  experimental: {
    // Taps and form submits made with no signal wait and retry once the phone is back online.
    useOffline: true,
    serverActions: {
      // Room for a photo attached to a post.
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
