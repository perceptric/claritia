import type { NextConfig } from "next";

// On every answer, published forms included. The rules for the app's own pages are in src/proxy.ts. Camera, microphone,
// location and payments stay on: forms ask for them.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Permissions-Policy", value: "usb=(), serial=(), hid=(), midi=(), bluetooth=(), display-capture=()" },
      ],
    },
  ],
};

export default nextConfig;
