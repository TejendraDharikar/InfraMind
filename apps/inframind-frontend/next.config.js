// A CommonJS file, so there is no import to use instead.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("path");

/** @type {import('next').NextConfig} */

// Where the Next.js server forwards /api/* (server side, read at build time).
const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";

const nextConfig = {
  reactStrictMode: true,
  // Only for the Docker image, which then needs no node_modules. The root is
  // the monorepo's, where the dependencies and the contract are.
  ...(process.env.NEXT_STANDALONE && {
    output: "standalone",
    outputFileTracingRoot: path.join(__dirname, "../.."),
  }),
  async rewrites() {
    return [
      {
        // Proxy the API through this origin so the session cookie is first-party.
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
