import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  // Next.js bundles server components, route handlers and server-rendered
  // client components separately, which would load three copies of Yjs into
  // one process (Yjs warns about that, since objects from different copies
  // don't recognise each other). Loading it from node_modules gives one copy.
  serverExternalPackages: ["yjs"],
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
