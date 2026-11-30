import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: false,
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
};

export default nextConfig;
