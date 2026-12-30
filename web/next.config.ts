import type { NextConfig } from "next";

const backend = process.env.BACKEND_ORIGIN;

const config: NextConfig = {
  devIndicators: false,
  // Bringing a moment back or rewriting a post can take a few minutes. The default gives up after 30 seconds.
  experimental: { proxyTimeout: 600_000 },
  // With a backend configured, the browser still talks to one origin and never sees a key. Videos are
  // the exception: they go straight to NEXT_PUBLIC_UPLOAD_ORIGIN, because this proxy cuts off large bodies.
  async rewrites() {
    return backend ? [{ source: "/api/:path*", destination: `${backend}/api/:path*` }] : [];
  },
};

export default config;
