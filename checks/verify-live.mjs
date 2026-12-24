import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit } from 'playwright';
import { Input, ALL_FORMATS, BufferSource } from 'mediabunny';

const origin = new URL(process.env.SHIPSITE_URL).origin;
const isWebKit = process.env.SHIPSITE_BROWSER === 'webkit';
const browser = await (isWebKit ? webkit : chromium).launch();
let stage = "startup";
const report = {controls:[], downloads:[], realInput:[], overflow:[], consoleErrors:[], failedRequests:[]};
const fit = async (page) => {
  const {scroll, width} = await page.evaluate(() => ({scroll:document.documentElement.scrollWidth,width:innerWidth}));
  if (scroll > width) report.overflow.push({path:new URL(page.url()).pathname, scroll, width});
};
async function open(width, route) {
  const phone = width === 390;
  const page = await browser.newPage({viewport:{width,height:phone?844:900}, isMobile:phone, hasTouch:phone, acceptDownloads:true});
  if (phone) await page.addInitScript(() => { delete Navigator.prototype.gpu; });
  page.on('console', m => { if(m.type() === 'error' && !/\[Report Only\]|delivered in report-only mode/i.test(m.text())) report.consoleErrors.push(m.text()); });
  page.on('pageerror', e => report.consoleErrors.push(e.message));
  page.on('response', r => { if(r.url().startsWith(origin + '/') && r.status() >= 400) report.failedRequests.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', r => { if(r.url().startsWith(origin + '/') && r.failure()?.errorText !== 'net::ERR_ABORTED') report.failedRequests.push(`${r.failure()?.errorText} ${r.url()}`); });
  assert.equal((await page.goto(origin + route)).status(), 200);
  await fit(page);
  return page;
}
const inspect = async bytes => new Input({source:new BufferSource(bytes),formats:ALL_FORMATS});
async function exportAndCompare({width, source, speech, expected, mode, guides, name}) {
  stage = `${width} editor: open`;
  const page = await open(width, '/');
  try {
    const run = page.locator('[data-tool-action=run]');
    await run.click({force:true});
    stage = `${width} editor: inputs and format`;
    await page.locator('#video').setInputFiles(source);
    await page.locator('#speech').setInputFiles(speech);
    await page.waitForFunction(() => document.querySelector('#lip-format option[value="webm"]') || document.querySelector('[data-tool-action=run]')?.getAttribute('aria-disabled') === 'false');
    const format = page.locator('#lip-format');
    if (await format.count()) {
      const options = await format.locator('option').evaluateAll(nodes => nodes.map(n=>n.value));
      const choice = options.includes(mode) ? mode : options.includes('mp4') ? 'mp4' : options.includes('webm') ? 'webm' : '';
      assert.ok(choice, 'No usable export format');
      if (await format.inputValue() !== choice) await format.selectOption(choice);
    }
    await page.waitForFunction(() => document.querySelector('[data-tool-action=run]')?.getAttribute('aria-disabled') === 'false');
    const bounds = await run.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= (width === 390 ? 844 : 900), 'Start is below the fold');
    const more = page.locator('summary').filter({hasText:'More options'});
    stage = `${width} editor: guides`;
    if (guides) {
      await more.click();
      const mouthWidth = page.locator('#mouth-width');
      await mouthWidth.fill('25');
      await page.locator('#mouth-opening').fill('70');
      await page.getByRole('button',{name:'Set guide at playhead'}).click();
      await page.getByRole('button',{name:/Remove guide at/}).click();
      await page.getByRole('button',{name:'Set guide at playhead'}).click();
      await more.click();
    }
    await page.evaluate(() => {
      window.renderProgress = [];
      new MutationObserver(() => { const p = document.querySelector('.lip-progress p')?.textContent?.match(/(\d+)%/); if(p) window.renderProgress.push(+p[1]); }).observe(document.body,{subtree:true,childList:true,characterData:true});
    });
    stage = `${width} editor: render`;
    await run.click();
    await page.waitForFunction(() => ['result','error'].includes(document.querySelector('[data-capability=lip-sync]')?.dataset.state), null, {timeout:guides?120_000:480_000});
    assert.equal(await page.locator('[data-capability=lip-sync]').getAttribute('data-state'),'result', await page.locator('.lip-error').allTextContents());
    assert.ok(await page.evaluate(() => window.renderProgress.length && window.renderProgress.every(p=>p>=0&&p<=100)), 'No valid progress updates');
    if (guides) for (const label of ['Original video','Audio-only replacement','Edited video']) {
      stage = `${width} editor: ${label} playback and seek`;
      await page.getByRole('button',{name:label,exact:true}).click();
      await page.waitForFunction(() => document.querySelector('.lip-result video')?.readyState >= 1);
      await page.getByRole('button',{name:'Play comparison'}).click();
      await page.getByRole('button',{name:'Pause comparison'}).waitFor();
      await page.waitForFunction(() => {const v=document.querySelector('.lip-result video');return !v.paused && v.currentTime > .1;});
      await page.getByRole('button',{name:'Pause comparison'}).click();
      const scrub = page.locator('#result-scrub');
      await scrub.focus(); await scrub.press('End');
      await page.waitForFunction(() => { const v=document.querySelector('.lip-result video'); return v.paused && v.currentTime>1; });
      await scrub.press('Home');
      report.controls.push({name:`${width} ${label}`,ok:true,detail:'Play, pause and seek'});
    }
    stage = `${width} editor: export`;
    const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'Export video'}).click()]);
    const bytes = await readFile(await download.path());
    const webm = download.suggestedFilename().endsWith('.webm');
    assert.equal(webm ? bytes.subarray(0,4).toString('hex') : bytes.toString('ascii',4,8),webm?'1a45dfa3':'ftyp');
    const media = await inspect(bytes);
    const duration = await media.computeDuration();
    assert.ok(Math.abs(expected-duration)<.12, `${duration} vs ${expected}`);
    assert.equal((await media.getPrimaryVideoTrack()).codec,webm?'vp8':'avc');
    assert.equal((await media.getPrimaryAudioTrack()).codec,webm?'opus':'aac');
    report.downloads.push({name,ok:true,type:webm?'WebM/VP8/Opus':'MP4/H.264/AAC',bytes:bytes.length,detail:`${duration.toFixed(2)} s`});
    await fit(page);
    return duration;
  } finally { await page.close(); }
}

try {
  const source = '.cache/fixtures/source.mp4';
  const shortSpeech = '.cache/fixtures/dialogue.wav';
  const videoDuration = await (await inspect(await readFile(source))).computeDuration();
  if (!isWebKit && process.env.SHIPSITE_FIXTURES) {
    const raw = process.env.SHIPSITE_FIXTURES;
    const manifest = JSON.parse(raw.trim().startsWith('{') ? raw : await readFile(raw, 'utf8'));
    const assignment = manifest.assignments.find(a=>a.tool==='lip-sync'&&a.input==='speech');
    assert.ok(assignment,'Required real speech fixture missing');
    const speech = path.resolve(manifest.dir,manifest.fixtures[assignment.fixture].file);
    const expected = Math.min(videoDuration,await (await inspect(await readFile(speech))).computeDuration());
    const started = Date.now();
    const duration = await exportAndCompare({width:1440,source,speech,expected,mode:'mp4',guides:false,name:'real speech'});
    report.realInput.push({tool:'lip-sync',fixtures:[assignment.fixture],ok:true,finished:true,seconds:(Date.now()-started)/1000,detail:`${duration.toFixed(2)} s overlap with source video`});
  }
  const expected = Math.min(videoDuration,await (await inspect(await readFile(shortSpeech))).computeDuration());
  for (const width of isWebKit?[1440]:[1440,390]) {
    await exportAndCompare({width,source,speech:shortSpeech,expected,mode:width===390?'webm':'mp4',guides:true,name:`${width} comparison export`});
    for (const route of ['/privacy/','/pricing/','/terms/','/cookies/','/refund/']) await (await open(width,route)).close();
    stage = `${width} contact`;
    const contact = await open(width,'/contact/');
    await contact.locator('[name=name]').fill('Release QA');
    await contact.locator('[name=email]').fill('qa@example.com');
    await contact.locator('[name=message]').fill('Automated release verification of the contact form. No reply needed.');
    await contact.locator('[data-shipsite-contact] button[type=submit]').click();
    await contact.waitForFunction(() => /sent|received|stored/i.test(document.querySelector('[data-shipsite-status]')?.textContent||''));
    report.controls.push({name:`${width} contact`,ok:true,detail:'Worker acknowledged form submission'});
    await contact.close();
  }
  assert.equal(report.overflow.length + report.consoleErrors.length + report.failedRequests.length,0);
} catch (error) {
  report.controls.push({name:'verification',ok:false,detail:`${stage}: ${error.message}`});
  process.exitCode = 1;
} finally {
  await browser.close();
  console.log('VERIFY_LIVE '+JSON.stringify(report));
}
