import { chromium } from 'playwright';
import { startFixture } from './fixture.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const exe = 'process.env.CHROME_EXE';
const fx = await startFixture();
const res = {};
const step = async (name, fn) => { try { await fn(); } catch (e) { res[name + '_error'] = String(e).split('\n')[0].slice(0, 160); } };
const t0 = Date.now();
const browser = await chromium.launch({ executablePath: exe });
res.launch_ms = Date.now() - t0;
const ctx = await browser.newContext({ acceptDownloads: true });
const page = await ctx.newPage();
await step('nav', async () => { await page.goto(fx.url + '/', { timeout: 15000 }); res.title = await page.title(); res.url = page.url(); });
await step('a11y', async () => {
  const snap = await page.locator('body').ariaSnapshot();
  res.a11y_button = snap.includes('button "Search"');
  res.a11y_textbox = snap.includes('textbox "Search terms"');
});
await step('click_type', async () => {
  await page.getByLabel('Search terms').fill('coffee', { timeout: 5000 });
  await page.getByRole('button', { name: 'Search' }).click({ timeout: 5000 });
  res.click_result = await page.locator('#out').textContent({ timeout: 5000 });
});
await step('download', async () => {
  const dlP = page.waitForEvent('download', { timeout: 15000 });
  await page.locator('#dl').click({ timeout: 5000 });
  const d = await dlP;
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'pw-dl-')), d.suggestedFilename());
  await d.saveAs(file);
  res.download_name = d.suggestedFilename();
  res.download_bytes = readFileSync(file).length;
});
await step('block', async () => {
  const p2 = await ctx.newPage();
  const blocked = [];
  const port = new URL(fx.url).port;
  await p2.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== '127.0.0.1' || u.port !== port) { blocked.push(u.href); return route.abort(); }
    return route.continue();
  });
  await p2.goto(fx.url + '/', { timeout: 15000 });
  await p2.waitForTimeout(500);
  res.third_party_requests_blocked = blocked.length;
  res.third_party_blocked_marker = await p2.evaluate(() => document.body.dataset.thirdParty ?? null);
  await p2.close();
});
await step('isolation', async () => {
  await ctx.addCookies([{ name: 'sid', value: 'a', url: fx.url }]);
  const ctxB = await browser.newContext();
  const pB = await ctxB.newPage();
  await pB.goto(fx.url + '/', { timeout: 15000 });
  res.cookie_leaks_to_other_context = (await pB.evaluate(() => document.cookie)).includes('sid=a');
  await ctxB.close();
});
await step('screenshot', async () => { res.screenshot_bytes = (await page.screenshot({ timeout: 15000 })).length; });
await browser.close().catch(() => {});
// Crash: separate browser so the crash cannot affect the checks above
const b2 = await chromium.launch({ executablePath: exe });
await step('crash', async () => {
  const c2 = await b2.newContext();
  const p3 = await c2.newPage();
  await p3.goto(fx.url + '/', { timeout: 15000 });
  let crashed = false;
  p3.on('crash', () => { crashed = true; });
  const cdp = await c2.newCDPSession(p3);
  await cdp.send('Page.crash').catch((e) => { res.crash_cmd_error = String(e).slice(0, 120); });
  await new Promise((r) => setTimeout(r, 1000));
  res.crash_event_seen = crashed;
  await c2.close().catch(() => {});
  const c3 = await b2.newContext();
  const fresh = await c3.newPage();
  await fresh.goto(fx.url + '/', { timeout: 15000 });
  res.recovered_title_new_context = await fresh.title();
});
await b2.close().catch(() => {});
await fx.close();
console.log(JSON.stringify({ engine: 'playwright', ...res }, null, 1));
process.exit(0);
