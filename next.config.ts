import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every screen is private and depends on who is signed in, so nothing is
  // prerendered or shared between people.
  cacheComponents: false,
  poweredByHeader: false,
  devIndicators: false,
  // The development server prints every address. An invitation link holds a secret.
  logging: { incomingRequests: { ignore: [/\/invite\//] } },
  experimental: {
    // forbidden() renders the "no access" screen with a real 403 status.
    authInterrupts: true,
    // Participant lists of up to 2,000 rows are uploaded through a server action.
    serverActions: { bodySizeLimit: "3mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Invitation links hold a secret, so the address is never passed on.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
