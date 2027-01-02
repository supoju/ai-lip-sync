// The lockfile pins the npm tarball URLs and SRI. Verify the extracted files too.
// No model weights are downloaded or included by this build step.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import nextEnv from '@next/env';

// npm starts postbuild in a separate process. Read the same production
// env files as next build before checking the public release manifest.
nextEnv.loadEnvConfig(process.cwd(), false);
const base = 'dist/edtalk-runtime/v1';
const assets = [
  ['onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.mjs', '1cbcba8f2c769c1eecbab66a1b1e55ef11704515bf4306373e3db3c37cf6dcd8'],
  ['onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.wasm', 'b45970d0632383a057c27ca5b660b216f8e00c17cf8db9f6207b5e4abc839368'],
  ['@mediapipe/tasks-vision/wasm/vision_wasm_internal.js', 'vision/vision_wasm_internal.js', '4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb'],
  ['@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm', 'vision/vision_wasm_internal.wasm', 'f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7'],
  ['@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js', 'vision/vision_wasm_nosimd_internal.js', '927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f'],
  ['@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm', 'vision/vision_wasm_nosimd_internal.wasm', '3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4'],
];

// Use the same release validator as the browser so invalid or absent config
// cannot distribute runtimes or enable a broken public workflow.
const source = await readFile('lib/edtalk-assets.ts', 'utf8');
const ts = await import('typescript');
const js = ts.default.transpile(source, { module: ts.default.ModuleKind.ESNext, target: ts.default.ScriptTarget.ES2022 });
const { approvedRelease } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
await rm(base, { recursive: true, force: true });
// Read Next's resolved config so dotenv and checked-in releases match the client.
const { default: loadConfig } = await import('next/dist/server/config.js');
const config = await loadConfig.default('phase-production-build', process.cwd());
const raw = config.env?.NEXT_PUBLIC_EDTALK_RELEASE;
// Pass an explicit empty string rather than allowing the browser validator's
// default argument to read a separate, potentially unreviewed environment value.
const release = approvedRelease(typeof raw === 'string' ? raw : '');
if (!release) {
  console.warn('EDTalk unavailable: missing or invalid stage release, clearance or asset metadata. Runtime omitted.');
} else {
  try {
    for (const [input, output, sha256] of assets) {
      const bytes = await readFile(`node_modules/${input}`);
      if (bytes.length > 25 * 1024 * 1024 || createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`Unexpected EDTalk runtime artifact: ${input}`);
      const path = `${base}/${output}`;
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    }
    console.info(`EDTalk ${release.version}: verified ${assets.length} runtime files.`);
  } catch (error) {
    // Never leave a partially prepared inference runtime in the export.
    await rm(base, { recursive: true, force: true });
    console.warn('EDTalk unavailable: runtime preparation failed; runtime omitted.', error instanceof Error ? error.message : 'Unknown error');
  }
}
