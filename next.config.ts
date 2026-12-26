import releases from "./lib/edtalk-releases.json";
import type { NextConfig } from "next";

const stage = process.env.NEXT_PUBLIC_BUILD_ENV === 'production' ? 'production' : 'preview';
const manifest = releases[stage];
const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_EDTALK_RELEASE: process.env.NEXT_PUBLIC_EDTALK_RELEASE ?? (manifest ? JSON.stringify(manifest) : '') },
  output: "export",
  distDir: "dist",
  // Route contracts and canonical URLs are normalized to a trailing slash by
  // the engine, so the exported file layout has to match them exactly.
  trailingSlash: true,
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    cpus: 2,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
