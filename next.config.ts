import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Links used by the rider app that also arrive as notifications in the browser
  async redirects() {
    return [
      { source: '/returns', destination: '/orders?return=all', permanent: false },
      {
        source: '/onboarding/application-status',
        destination: '/delivery-partner/application-status',
        permanent: false,
      },
      { source: '/wallet/:path*', destination: '/delivery', permanent: false },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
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
