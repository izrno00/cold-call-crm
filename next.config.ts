import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    serverActions: {
      // The import sends up to 2,000 parsed rows to a Server Action, which
      // can pass the default 1 MB. Vercel's request limit is 4.5 MB.
      bodySizeLimit: "4mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  logging: {
    // Dev logs Server Function arguments by default. Ours carry passwords
    // and personal data (sign-in, invites), so never print them.
    serverFunctions: false,
  },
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
