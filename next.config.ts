import type { NextConfig } from "next";

// Type errors and lint errors fail the build. v1 had both switched off, which
// is how several runtime bugs shipped unnoticed.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Server Actions check that the browser's Origin matches the host. Behind
    // the Cloudflare tunnel the forwarded host may differ, so name our domains.
    serverActions: { allowedOrigins: ["ss.keithkas.cc", "prices.keithkas.cc"] },
  },
};

export default nextConfig;
