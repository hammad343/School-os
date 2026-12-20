import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // School OS is an always-dynamic, session-gated dashboard: every route
  // reads per-user data (cookies + Postgres), so the static prerender /
  // cache-components model does not fit. Disable it; pages use
  // `export const dynamic = "force-dynamic"` instead.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
