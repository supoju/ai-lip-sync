import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { approvedRelease, publisherRelease } from './lib/edtalk-assets';
import type { NextConfig } from "next";

// A public environment variable may select a reviewed release, but cannot
// grant rights or replace the URLs and digests approved for this stage.
function resolveEDTalkRelease(): string {
  const buildStage = process.env.NEXT_PUBLIC_BUILD_ENV;
  const hostingStage = process.env.SHIPSITE_ENVIRONMENT;
  if (buildStage !== undefined && hostingStage !== undefined && buildStage !== hostingStage) return '';
  const stage = buildStage ?? hostingStage ?? (process.env.NODE_ENV === 'development' ? 'preview' : 'production');
  if (stage !== 'production' && stage !== 'preview') return '';

  try {
    // Read defensively: even a malformed optional manifest must not prevent
    // the rest of the static export from being built.
    const releases = JSON.parse(readFileSync('lib/edtalk-releases.json', 'utf8'));
    const entry = releases?.[stage];
    if (!entry || entry.stage !== stage) return '';
    const reviewed = approvedRelease(JSON.stringify(entry));
    if (!reviewed || reviewed.landmarks.bytes !== publisherRelease.landmarks.bytes ||
        reviewed.landmarks.sha256 !== publisherRelease.landmarks.sha256) return '';

    // The reviewed entry pins the exact private clearance record. Never put
    // the record, its references or any other manifest fields in Next's env.
    // Reviewers must verify the underlying grants before pinning this digest.
    const evidence = process.env.EDTALK_CLEARANCE_RECORD;
    if (!evidence || typeof entry.clearanceSha256 !== 'string' ||
        createHash('sha256').update(evidence, 'utf8').digest('hex') !== entry.clearanceSha256) return '';
    const clearance = JSON.parse(evidence);
    if (clearance?.stage !== stage || clearance.version !== reviewed.version) return '';
    for (const key of ['model', 'landmarks'] as const) {
      const grant = clearance[key];
      if (grant?.sha256 !== reviewed[key].sha256 || grant.commercialUse !== true ||
          grant.redistribution !== true || typeof grant.evidenceUrl !== 'string') return '';
      const source = new URL(grant.evidenceUrl);
      if (source.protocol !== 'https:' || source.username || source.password ||
          source.search || source.hash || source.pathname === '/') return '';
    }

    const override = process.env.NEXT_PUBLIC_EDTALK_RELEASE;
    if (override !== undefined) {
      const candidate = approvedRelease(override);
      if (!candidate || JSON.stringify(candidate) !== JSON.stringify(reviewed)) return '';
      const supplied = JSON.parse(override);
      if (supplied.stage !== undefined && supplied.stage !== stage) return '';
    }
    return JSON.stringify({ releaseApproved: true, ...reviewed });
  } catch {
    return '';
  }
}

const release = resolveEDTalkRelease();
// Next also collects NEXT_PUBLIC_* directly from process.env. Do not leave
// the unvalidated input available to that independent collection path.
process.env.NEXT_PUBLIC_EDTALK_RELEASE = release;
const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_EDTALK_RELEASE: release },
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
