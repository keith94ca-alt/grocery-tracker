import type { NextConfig } from "next";

// Type errors and lint errors fail the build. v1 had both switched off, which
// is how several runtime bugs shipped unnoticed.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Label reading loads wasm and worker files from node_modules at run time: never bundle these.
  // web-push: plain Node crypto/https, loaded as is.
  serverExternalPackages: ["tesseract.js", "zxing-wasm", "sharp", "web-push"],
  experimental: {
    // Server Actions check that the browser's Origin matches the host. Behind
    // the Cloudflare tunnel the forwarded host may differ, so name our domains.
    serverActions: { allowedOrigins: ["ss.keithkas.cc", "prices.keithkas.cc"] },
  },
};

export default nextConfig;
