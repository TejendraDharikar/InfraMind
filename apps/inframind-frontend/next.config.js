/** @type {import('next').NextConfig} */

// Where the Next.js server forwards /api/* (server side, read at build time).
const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";

const nextConfig = {
  reactStrictMode: true,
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
