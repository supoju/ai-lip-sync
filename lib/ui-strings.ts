// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
const primary = {
  contactName: 'Name',
  contactEmail: 'Reply email',
  contactMessage: 'Message',
  contactSend: 'Send message',
  contactSending: 'Sending message…',
  contactSent: 'Message received. A reply can be sent to the email you provided.',
  contactRetry: 'Your message was not sent. Try again in a moment.',
  contactRateLimited: 'Too many messages in a short time. Please wait before trying again.',
  contactInvalid: 'Enter a valid reply email and a message between 10 and 4,000 characters.',
  chromeSkip: 'Skip to content',
  chromeNavigation: 'Main navigation',
  chromeMenu: 'Menu',
  chromeFooter: 'Footer navigation',
  homeFaq: 'Frequently asked questions',

  toolLabel: 'Lip sync editor',
  video: 'Source video',
  speech: 'Replacement speech',
  chooseVideo: 'Choose video',
  chooseSpeech: 'Choose audio',
  replaceVideo: 'Replace video',
  replaceSpeech: 'Replace audio',
  videoFormats: 'MP4 video',
  speechFormats: 'WAV, M4A or MP3',
  localHint: 'Your files stay in this browser.',
  addVideo: 'Add a video to start',
  addSpeech: 'Add replacement speech',
  reading: 'Checking file…',
  videoError: 'This video could not be read. Try an H.264 MP4.',
  speechError: 'This recording could not be read. Try a PCM WAV, M4A or MP3.',
  noOverlap: 'Move the speech offset or extend a trim so the tracks overlap.',
  codecError: 'This browser cannot encode MP4 or WebM for these files. Try a current desktop browser.',
  loadError: 'The video editing and export module could not load. Check your connection and try again.',
  retryExportCheck: 'Retry export check',
  retryVideoRead: 'Retry opening video',
  retrySpeechRead: 'Retry opening speech',
  exportCheckError: 'Export support could not be checked. Your files and edits are still here. Try again.',
  renderError: 'The video could not be prepared. Your files and edits are still here. Try again.',
  previewError: 'Playback could not start. Try playing again.',
  start: 'Preview lip sync',
  preparing: 'Preparing preview…',
  openingFiles: 'Checking export support',
  rendering: 'Processing video frames',
  encodingSpeech: 'Encoding replacement speech',
  finalizing: 'Finishing video',
  renderCancelled: 'Preview cancelled. Your edits are unchanged.',
  cancel: 'Cancel preview',
  options: 'More options',
  videoTrimStart: 'Trim start (seconds)',
  videoTrimEnd: 'Video trim end (seconds)',
  speechTrimStart: 'Speech trim start (seconds)',
  speechTrimEnd: 'Speech trim end (seconds)',
  offset: 'Speech offset (seconds)',
  exportFormat: 'Export format',
  webmHint: 'MP4 encoding is unavailable on this device. Choose WebM to continue.',
  selectFormat: 'Choose a format',
  chooseFormat: 'Choose an export format',
  trimVideoPreview: 'Preview video trim',
  trimSpeechPreview: 'Preview speech trim',
  stop: 'Stop',
  play: 'Play comparison',
  pause: 'Pause comparison',
  original: 'Original video',
  replacement: 'Audio-only replacement',
  edited: 'Edited video',
  comparison: 'Compare at one playhead',
  playhead: 'Comparison playhead',
  editRegion: 'Mark the mouth',
  regionHint: 'Pause on a clear frame. Drag a box around the mouth or set its position and size below.',
  openingHint: 'Set an opening at the playhead. The editor blends the change between guides.',
  mouthX: 'Mouth left (%)',
  mouthY: 'Mouth top (%)',
  mouthWidth: 'Mouth width',
  mouthHeight: 'Mouth height (%)',
  mouthOpening: 'Mouth opening',
  setGuide: 'Set guide at playhead',
  removeGuide: 'Remove guide at {time}',
  clearGuides: 'Clear mouth guides',
  regionError: 'Mark a box around the mouth before adding an opening guide.',
  exportVideo: 'Export video',
  updatePreview: 'Refresh preview to apply these edits.',
  videoTrack: 'Video track',
  speechTrack: 'Speech waveform',
  scrollToResult: 'Preview result',
  automaticGenerate: 'Generate',
  automaticDownload: 'Generate runs EDTalk on your device. The first run downloads about 275 MB of approved model files plus the browser runtime. Your media stays here.',
  alignmentResidual: 'Estimated audio timing error: {before} ms before alignment, {after} ms after alignment.',
  automaticNotStarted: 'Generation did not start. This deployment has no valid approved release for EDTalk and its face tracker.',
  automaticMissing: 'The EDTalk model is unavailable.',
  automaticUnavailable: 'Automatic lip sync is unavailable: this deployment does not have approved EDTalk model assets configured.',
  automaticMp4Error: 'This browser could not enable MP4 encoding for EDTalk with these files. Try a current desktop browser with MP4 support.',
  comparisonOptions: 'Comparison options (no AI)',
  manualPreview: 'Preview manual mouth guides',
  manualGuideRequired: 'Mark the mouth and add an opening guide before preparing a manual preview.',
  automaticResult: 'EDTalk lip-sync result',
  manualResult: 'Manual mouth-guide result',
  automaticCompatibility: 'Automatic lip sync requires a secure page and a browser with WebAssembly and MP4 encoding support.',
  automaticLoadError: 'The EDTalk script or WebAssembly runtime could not load. Check your connection and try again.',
  automaticAssetError: 'The approved EDTalk or face tracking files could not load. Check your connection and try again.',
  automaticIntegrityError: 'The EDTalk or face tracking files failed size or integrity verification. Generation stopped. Retry to reload the files.',
  automaticFaceError: 'EDTalk needs one visible face throughout the selected clip. Try a different trim or clip.',
  automaticModelError: 'EDTalk could not process this clip. Your files, edits and last result are unchanged.',
  modelDownload: 'Downloading model files',
  modelCache: 'Verifying locally cached model files',
  modelStore: 'Saving verified model files locally',
  modelRuntime: 'Opening the local runtime',
  modelOpen: 'Opening the verified model',
  modelSpeech: 'Preparing speech locally',
  pricingOpenEditor: 'Open the free editor',
  pricingSalesUnavailable: 'Paid checkout is not available yet.',
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
