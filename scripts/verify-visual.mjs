import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SINGLE_HTML = path.join(ROOT, 'dist-single', 'eternal-rose-confession.html');
const QA_DIR = 'C:\\Users\\admin\\.gemini\\antigravity\\brain\\bb7c355e-b948-451f-b1a2-de921271a432\\scratch\\qa';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

fs.mkdirSync(QA_DIR, { recursive: true });

// 1. Static offline compliance audit
if (!fs.existsSync(SINGLE_HTML)) {
  throw new Error(`Missing built single-file HTML: ${SINGLE_HTML}`);
}
const htmlContent = fs.readFileSync(SINGLE_HTML, 'utf8');
const sizeKb = (Buffer.byteLength(htmlContent, 'utf8') / 1024).toFixed(1);
console.log(`[Audit] Single-file HTML size: ${sizeKb} KB`);
if (/<script[^>]+type\s*=\s*["']module["']/i.test(htmlContent)) {
  throw new Error('Static audit FAILED: <script type="module"> found!');
}
if (/<(?:script|link)\b[^>]*\bcrossorigin\b/i.test(htmlContent)) {
  throw new Error('Static audit FAILED: crossorigin attribute found on HTML <script>/<link> tag!');
}
if (/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*["']https?:\/\//i.test(htmlContent)) {
  throw new Error('Static audit FAILED: external HTTP(S) resource found!');
}
console.log('[Audit] Static offline IIFE checks PASSED (0 module tags, 0 crossorigin, 0 external deps)');

const fileUrl = pathToFileURL(SINGLE_HTML).href;

const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

async function waitAppReady(page) {
  await page.waitForFunction(() => Boolean(window.__CONFESSION_APP__), { timeout: 20000 });
  await page.waitForTimeout(900);
}

async function assertLayoutClean(page, label, viewportW, viewportH) {
  const layout = await page.evaluate(() => {
    const overflowX = document.documentElement.scrollWidth - window.innerWidth;
    const buttons = Array.from(document.querySelectorAll('button')).filter((b) => {
      const style = window.getComputedStyle(b);
      if (style.visibility === 'hidden' || parseFloat(style.opacity) < 0.1 || style.display === 'none') return false;
      const parentHidden = b.closest('.hidden');
      return !parentHidden;
    });
    const outOfBounds = [];
    for (const btn of buttons) {
      const r = btn.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) {
        outOfBounds.push({ id: btn.id || btn.textContent.trim(), rect: [r.left, r.top, r.right, r.bottom] });
      }
    }
    return {
      overflowX,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      outOfBounds,
    };
  });
  if (layout.overflowX > 0) {
    throw new Error(`[${label}] Horizontal overflow detected: scrollWidth=${layout.scrollWidth} > innerWidth=${layout.innerWidth}`);
  }
  if (layout.outOfBounds.length > 0) {
    throw new Error(`[${label}] Visible button out of bounds (${viewportW}x${viewportH}): ${JSON.stringify(layout.outOfBounds)}`);
  }
}

async function runDesktopPass() {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(fileUrl, { waitUntil: 'load' });
  await waitAppReady(page);

  const info = await page.evaluate(() => ({
    isMobile: window.__CONFESSION_APP__.isMobile,
    useComposer: window.__CONFESSION_APP__.useComposer,
    cadNodes: window.__CONFESSION_APP__.cadNodes,
  }));
  console.log('[Desktop] App initialized:', JSON.stringify(info));
  if (!info.cadNodes || info.cadNodes.length < 7) {
    throw new Error(`[Desktop] Expected >= 7 CAD GLB nodes loaded, got: ${JSON.stringify(info.cadNodes)}`);
  }

  // 01 Curtain
  const dLum = await page.evaluate(() => window.__CONFESSION_APP__.sampleCenterBrightness());
  console.log('[Desktop] WebGL center luminance:', JSON.stringify(dLum));
  if (dLum.maxLum < 35) {
    throw new Error(`[Desktop] WebGL canvas rendered blank/black! centerLum=${JSON.stringify(dLum)}`);
  }
  await assertLayoutClean(page, 'desktop_curtain', 1440, 900);
  await page.screenshot({ path: path.join(QA_DIR, '01_desktop_curtain.png') });

  // 02 Start -> Act I
  await page.click('#btn-start-sound');
  await page.waitForTimeout(1600);
  await assertLayoutClean(page, 'desktop_act1', 1440, 900);
  await page.screenshot({ path: path.join(QA_DIR, '02_desktop_act1.png') });

  // 03 Wind Checkpoint
  await page.evaluate(() => window.__CONFESSION_APP__.jumpToStage('WAIT_WIND'));
  await page.waitForTimeout(700);
  await assertLayoutClean(page, 'desktop_wind', 1440, 900);
  await page.screenshot({ path: path.join(QA_DIR, '03_desktop_wind_checkpoint.png') });

  // Click checkpoint pill -> verify transition to ACT2
  await page.click('#btn-checkpoint');
  await page.waitForTimeout(1300);
  const stAfterWind = await page.evaluate(() => window.__CONFESSION_APP__.getState().stage);
  if (stAfterWind !== 'ACT2') {
    throw new Error(`[Desktop] Expected stage ACT2 after wind key click, got ${stAfterWind}`);
  }

  // 04 Dome checkpoint -> click to bloom & lift dome -> Act III
  await page.evaluate(() => window.__CONFESSION_APP__.jumpToStage('WAIT_DOME'));
  await page.waitForTimeout(500);
  await page.click('#btn-checkpoint');
  await page.waitForTimeout(2600);
  const stAfterDome = await page.evaluate(() => window.__CONFESSION_APP__.getState());
  if (stAfterDome.stage !== 'ACT3' || stAfterDome.bloom < 0.9) {
    throw new Error(`[Desktop] Expected ACT3 & bloom >= 0.9 after dome lift, got ${JSON.stringify(stAfterDome)}`);
  }
  await assertLayoutClean(page, 'desktop_bloom_act3', 1440, 900);
  await page.screenshot({ path: path.join(QA_DIR, '04_desktop_bloom_act3.png') });

  // 05 Proposal Card
  await page.evaluate(() => window.__CONFESSION_APP__.jumpToStage('PROPOSAL'));
  await page.waitForTimeout(800);
  await assertLayoutClean(page, 'desktop_proposal', 1440, 900);
  await page.screenshot({ path: path.join(QA_DIR, '05_desktop_proposal.png') });

  // 06 Accept -> Streaky 3D Fireworks Grand Salute + "K A Y" Heart Constellation
  await page.click('#btn-accept');
  await page.waitForTimeout(700);
  await page.click('#btn-letter-close');
  await page.evaluate(() => {
    window.__CONFESSION_APP__.launchGrandSalute(true);
    window.__CONFESSION_APP__.launchShootingStar();
  });
  await page.waitForTimeout(480);
  await assertLayoutClean(page, 'desktop_celebration', 1440, 900);
  await page.screenshot({ path: path.join(QA_DIR, '06_desktop_celebration.png') });

  // Verify Fireworks & Mood buttons + Secret Whisper work cleanly
  await page.click('#btn-mood');
  await page.waitForTimeout(180);
  await page.click('#btn-mood');
  await page.waitForTimeout(180);
  await page.click('#btn-mood'); // back to Velvet
  await page.evaluate(() => window.__CONFESSION_APP__.triggerRoseSecret());
  await page.waitForTimeout(350);

  // 07 Rear 360° high-pitch inspection
  await page.evaluate(() => {
    window.__CONFESSION_APP__.setCameraPose({ yaw: 2.65, pitch: 0.56, dist: 5.0, lookY: -0.1 });
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(QA_DIR, '07_desktop_rear_360.png') });

  // 08 Memory Modal
  await page.evaluate(() => window.__CONFESSION_APP__.openMemory(0));
  await page.waitForTimeout(500);
  await assertLayoutClean(page, 'desktop_memory', 1440, 900);
  await page.screenshot({ path: path.join(QA_DIR, '08_desktop_memory_modal.png') });

  // 16 Macro Close-up of 56-Petal Velvet SSS Rose, Real Brushed 18K Gold, Coin-Edge Bezel & Balance Wheel
  await page.evaluate(() => {
    window.__CONFESSION_APP__.closeMemory();
    window.__CONFESSION_APP__.setCameraPose({ yaw: 0.30, pitch: 0.42, dist: 2.95, lookY: 0.14 });
  });
  await page.waitForTimeout(650);
  await page.screenshot({ path: path.join(QA_DIR, '16_desktop_rose_macro.png') });

  // Verify English + Kay personalization
  const titleText = await page.textContent('#curtain-title');
  const recText = await page.textContent('#curtain-recipient');
  if (!titleText || !/Starlight Cloche/i.test(titleText) || !recText || !/Kay/i.test(recText)) {
    throw new Error(`[Desktop] Expected English/Kay copy, got title="${titleText}", recipient="${recText}"`);
  }

  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    throw new Error(`[Desktop] Runtime errors: console=${JSON.stringify(consoleErrors)}, page=${JSON.stringify(pageErrors)}`);
  }
  await ctx.close();
  console.log('[Desktop] 9 screenshots (incl. macro) & assertions PASSED (0 console/page errors)');
}

async function runMobilePass() {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 700 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.48',
  });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(fileUrl, { waitUntil: 'load' });
  await waitAppReady(page);

  const info = await page.evaluate(() => ({
    isMobile: window.__CONFESSION_APP__.isMobile,
    useComposer: window.__CONFESSION_APP__.useComposer,
    cadNodes: window.__CONFESSION_APP__.cadNodes,
  }));
  console.log('[Mobile 390x700] App initialized:', JSON.stringify(info));
  if (!info.isMobile || info.useComposer) {
    throw new Error(`[Mobile] Expected isMobile=true & useComposer=false for bulletproof mobile WebView rendering, got ${JSON.stringify(info)}`);
  }

  // 09 Mobile Curtain
  const mLum = await page.evaluate(() => window.__CONFESSION_APP__.sampleCenterBrightness());
  console.log('[Mobile 390x700] WebGL center luminance:', JSON.stringify(mLum));
  if (mLum.maxLum < 35) {
    throw new Error(`[Mobile] WebGL canvas rendered blank/black! centerLum=${JSON.stringify(mLum)}`);
  }
  await assertLayoutClean(page, 'mobile_curtain', 390, 700);
  await page.screenshot({ path: path.join(QA_DIR, '09_mobile_curtain.png') });

  // 10 Mobile Act I
  await page.tap('#btn-start-sound');
  await page.waitForTimeout(1600);
  await assertLayoutClean(page, 'mobile_act1', 390, 700);
  await page.screenshot({ path: path.join(QA_DIR, '10_mobile_act1.png') });

  // 11 Mobile Wind Checkpoint
  await page.evaluate(() => window.__CONFESSION_APP__.jumpToStage('WAIT_WIND'));
  await page.waitForTimeout(700);
  await assertLayoutClean(page, 'mobile_wind', 390, 700);
  await page.screenshot({ path: path.join(QA_DIR, '11_mobile_wind_checkpoint.png') });

  // Tap wind checkpoint -> jump to dome -> tap dome -> capture blooming rose
  await page.tap('#btn-checkpoint');
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__CONFESSION_APP__.jumpToStage('WAIT_DOME'));
  await page.waitForTimeout(450);
  await page.tap('#btn-checkpoint');
  await page.waitForTimeout(2600);
  await assertLayoutClean(page, 'mobile_bloom', 390, 700);
  await page.screenshot({ path: path.join(QA_DIR, '12_mobile_bloom_open.png') });

  // 13 Mobile Proposal Card + shy button progression check
  await page.evaluate(() => window.__CONFESSION_APP__.jumpToStage('PROPOSAL'));
  await page.waitForTimeout(800);
  await assertLayoutClean(page, 'mobile_proposal', 390, 700);
  await page.screenshot({ path: path.join(QA_DIR, '13_mobile_proposal_card.png') });

  const shyBefore = await page.textContent('#btn-shy');
  await page.tap('#btn-shy');
  await page.waitForTimeout(250);
  await page.tap('#btn-shy');
  await page.waitForTimeout(250);
  const shyAfter = await page.textContent('#btn-shy');
  if (shyBefore === shyAfter) {
    throw new Error(`[Mobile] Shy button did not morph text on tap: "${shyBefore}"`);
  }
  await assertLayoutClean(page, 'mobile_proposal_after_shy', 390, 700);

  // 14 Tap Accept -> Letter Modal
  await page.tap('#btn-accept');
  await page.waitForTimeout(800);
  await assertLayoutClean(page, 'mobile_letter', 390, 700);
  await page.screenshot({ path: path.join(QA_DIR, '14_mobile_accepted_letter.png') });

  // 15 Dismiss letter -> Free celebration streaky fireworks + "K A Y" Heart Constellation + Surprise Pills
  await page.tap('#btn-letter-close');
  await page.evaluate(() => {
    window.__CONFESSION_APP__.launchGrandSalute(true);
    window.__CONFESSION_APP__.launchShootingStar();
    window.__CONFESSION_APP__.triggerRoseSecret();
  });
  await page.waitForTimeout(480);
  await assertLayoutClean(page, 'mobile_fireworks', 390, 700);
  await page.screenshot({ path: path.join(QA_DIR, '15_mobile_free_fireworks.png') });

  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    throw new Error(`[Mobile] Runtime errors: console=${JSON.stringify(consoleErrors)}, page=${JSON.stringify(pageErrors)}`);
  }
  await ctx.close();
  console.log('[Mobile 390x700] 7 screenshots & assertions PASSED (0 console/page errors, 0 overflow)');
}

try {
  await runDesktopPass();
  await runMobilePass();
  console.log(`[Verify] ALL 16 screenshots saved to ${QA_DIR}`);
} finally {
  await browser.close();
}
