import createMDX from "@next/mdx";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.E2E_DIST_DIR || undefined,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
    // E2E starts a fresh server and never restores this cache in CI. Avoid
    // expensive disk-cache writes competing with browser interaction checks.
    turbopackFileSystemCacheForDev: process.env.E2E_DIST_DIR ? false : undefined,
  },
  headers: async () => [
    {
      source: "/sw.js",
      headers: [
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
      ],
    },
    {
      source: "/(.*)",
      headers: [
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        {
          key: "Permissions-Policy",
          value:
            "camera=(), microphone=(), geolocation=(), local-network=(self), loopback-network=(self)",
        },
      ],
    },
  ],
};

const withMDX = createMDX({ options: { remarkPlugins: ["remark-gfm"] } });

export default withMDX(nextConfig);
