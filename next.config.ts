import type { NextConfig } from "next";

/** No other site may frame the app (clickjacking) or have its responses MIME-sniffed. */
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const nextConfig: NextConfig = {
  /** Applied used to be its own page; it's now a tab on Jobs. Request query params (?q=, ?page=) carry over. */
  async redirects() {
    return [{ source: "/applied", destination: "/jobs?view=applied", permanent: false }];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  cacheComponents: true,
  partialPrefetching: true,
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
