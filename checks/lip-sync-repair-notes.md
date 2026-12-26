# Lip sync repair acceptance notes

## Research (B1–B14)

These are observed offers and intent hypotheses, not independently measured demand, Google positions, or performance comparisons.

| Source | Observed offer | What to keep or test here |
| --- | --- | --- |
| [LipSync.Video](https://lipsync.video/) | Video, photo or avatar with audio; entry uploader shows up to 30 seconds for audio; advertises watermark-free downloads. | Make the supported inputs and the actual overlap obvious. Do not promise photo animation. |
| [FreeLipSync](https://freelipsync.com/) | Quick free generation with a displayed 20-second plan limit; free sign-in unlocks a watermark-free low-resolution download. | Preserve the local no-account workflow and explain the export limit beside it. |
| [Sync](https://sync.so/) | Model-led automatic dialogue sync, Studio and API integrations. | Later benchmark the same authorized real take; a guided local edit is not equivalent to automatic lip sync. |

The owner's US Semrush notes cite 247 terms with missing KD and roughly 4,610 combined monthly searches. The available records lack the 247-row term export and measured KD values. Do not assign difficulty from snippets or search volume. Next: obtain the source export, query matching market and date, and retain distinct missing and zero values. Direct US-English Google requests (`hl=en`, `gl=us`, `pws=0`) for `ai lip sync video generator free`, `free lip sync ai`, and `video lip sync ai` each returned HTTP 429. No result ordering or URL overlap was verified; the general web-search results are not Google SERPs. Keep the core cluster on one page pending evidence.

| Query | User job and validation before expansion |
| --- | --- |
| ai video translation with lip sync | Translate and dub while preserving the speaker. Validate translation, timing, and rights separately; the editor only uses supplied dialogue. |
| cartoon character lip sync ai | Animate a stylized mouth. Requires cartoon-specific inputs and evaluation; no capability claim. |
| ai pet lip sync generator | Animate a non-human mouth. Requires non-human fixtures and a suitable model; no capability claim. |
| multi character lip sync ai | Track and assign audio to multiple speakers, preserve other faces and shot boundaries; not a single-speaker workflow. |
| image to video lip sync ai | Animate a still, not edit an existing video; no page without a working pipeline. |
| ai video lip sync with audio | Match supplied speech to mouth movement in existing video. Core homepage intent; existing editor is manual/guided. |
| lip sync ai local | Keep source media on-device. Distinguish the local guided editor from future local model inference. |
| free lip sync ai without watermark | Verify the download itself has no imposed marks before making the claim. Same core intent. |
| lip sync ai online free no sign up | Finish a real export without an account. Same core intent. |
| lip sync ai free unlimited | Distinguish account limits, clip limits and browser memory. Do not market unlimited output. |
| lip sync ai free long video | Sustained dubbed takes. General search shows longer tiers advertised, not proven capacity or free availability. Test real duration, memory, speed and export; no new page. |

## Release and infrastructure (B15–B25)

- The repair retains the guided free editor; it does not turn on paid checkout or change prices or entitlements. HD, long video, and batch are not new supported capabilities.
- [Upstream EDTalk](https://github.com/tanshuai0219/EDTalk), [license discussion](https://github.com/tanshuai0219/EDTalk/issues/54), [FaceFusion](https://github.com/facefusion/facefusion), and the [EDTalk 256 artifact](https://huggingface.co/facefusion/models-3.3.0/blob/main/edtalk_256.onnx) identify the implementation and 270,681,365-byte artifact, but do not supply verified redistribution and commercial clearance for these exact converted weights and their dependencies. Do not publish or download the artifact as part of this repair. Real-person inference, preservation of the scene, ordinary-computer timings, and WebGPU and WASM coverage remain unverified. The free guide-based editor is not a substitute for any of those tests.
- The current deploy configuration is Workers. Account inventory did not establish a site-authorized R2 model object, model hostname, CDN rule, or Pages target for migration. No domain, storage, CDN or deployment migration was attempted. [Cloudflare cache limits](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/) make the artifact size eligible on Free, not automatically cacheable; use a narrow ONNX path rule on an approved custom hostname and verify GET responses and repeat edge hits before claiming it works.
- Future release gate: approved versioned URL and integrity metadata, no model fetch until local inputs are decoded, compatibility is known and the visitor triggers generation; real download and render progress; best-effort durable browser storage with quota/failure fallback and clear/retry. Browser persistence may be revoked or cleared. Confirm repeat cache hits, no upload, and playable MP4 from authorized local real-person fixtures before changing the public workflow. No browser model cache is claimed in this repair.

## Local browser checks

- On the built homepage in Chromium at 1440px and 390px: zero ONNX requests and zero editor-module requests before selection. Blocking both module-load attempts produced a connection error. Unblocking and retrying without reselecting the file reached the decoder, which correctly rejected an intentionally invalid WAV with a distinct unreadable-file error. Network capture showed no file upload during these checks; normal site event telemetry is not media transfer. This does not verify a successful export, failure after an existing export, or automatic generation.

## EDTalk preview repair (orq_r1qic5kviw)

- The primary action now requests EDTalk, not a soundtrack swap. Audio-only and manual guide exports are explicitly labeled comparisons. Neither is an automatic fallback. A successful automatic result requires the awaited MP4 export with the EDTalk frame transform.
- Local preview blocker: `NEXT_PUBLIC_EDTALK_RELEASE` is not configured with an approved manifest. The release check intentionally omits the `/edtalk-runtime/v1/` files from this build, so a direct request to that runtime path returns 404. A bundled ONNX Runtime asset alone does not enable the tool. The local browser showed the missing-approval reason at 390px. Remote preview/dev probes did not get an HTTP response; remote asset readiness was not established.
- Source reference: [FaceFusion lip-sync implementation](https://github.com/facefusion/facefusion/blob/master/facefusion/processors/modules/lip_syncer.py) shows the EDTalk `source` audio and `target` face feeds, a 16-column audio window at 25 fps, RGB NCHW face data normalized to [0, 1], and conversion of the returned image to 8-bit pixels before compositing. Source inspection does not establish graph IO or numerical preprocessing parity; those require the exact approved conversion and an end-to-end fixture.
- Real model generation is **not verified**. Needed: explicit release approval and integrity metadata for the exact model and required dependencies, plus a consented talking-head clip and deliberately different replacement speech. Actual execution provider, measured time, same-time articulation versus audio-only, playable model MP4 and no-upload behavior during real inference remain unmeasured. No charging or domain changes.

- Confirmed on the built homepage in Chromium (390px) that the missing-approval explanation is visible, with no initial model request. Direct probes for the same-origin ORT module, ORT WASM and vision WASM returned 404 on the unconfigured build, as intended by the release gate.
