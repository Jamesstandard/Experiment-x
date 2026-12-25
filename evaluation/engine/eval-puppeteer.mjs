import puppeteer from 'puppeteer-core';
import { startFixture } from './fixture.mjs';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const exe = 'process.env.CHROME_EXE';
const fx = await startFixture();
const res = {};
const step = async (name, fn) => { try { await fn(); } catch (e) { res[name + '_error'] = String(e).split('\n')[0].slice(0, 160); } };
const t0 = Date.now();
const browser = await puppeteer.launch({ executablePath: exe, headless: 'shell', args: ['--no-sandbox'] });
res.launch_ms = Date.now() - t0;
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
await step('nav', async () => { await page.goto(fx.url + '/', { timeout: 15000 }); res.title = await page.title(); res.url = page.url(); });
await step('a11y', async () => {
  const snap = await page.accessibility.snapshot();
  const flat = JSON.stringify(snap);
  res.a11y_button = /"role":"button"[^}]*"name":"Search"|"name":"Search"[^}]*"role":"button"/.test(flat);
  res.a11y_textbox = flat.includes('Search terms');
});
await step('click_type', async () => {
  await page.type('#q', 'coffee');
  await page.click('#go');
  await page.waitForFunction(() => document.getElementById('out').textContent.startsWith('Clicked'), { timeout: 5000 });
  res.click_result = await page.$eval('#out', (e) => e.textContent);
});
await step('download', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pp-dl-'));
  const bcdp = await browser.target().createCDPSession();
  await bcdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true, browserContextId: ctx.id });
  await page.click('#dl');
  await new Promise((r) => setTimeout(r, 1500));
  const f = readdirSync(dir).find((n) => !n.endsWith('.crdownload'));
  res.download_name = f ?? null;
  res.download_bytes = f ? statSync(path.join(dir, f)).size : 0;
});
await step('block', async () => {
  const p2 = await ctx.newPage();
  const blocked = [];
  const port = new URL(fx.url).port;
  await p2.setRequestInterception(true);
  p2.on('request', (req) => {
    const u = new URL(req.url());
    if (u.hostname !== '127.0.0.1' || u.port !== port) { blocked.push(u.href); return req.abort(); }
    return req.continue();
  });
  await p2.goto(fx.url + '/', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 500));
  res.third_party_requests_blocked = blocked.length;
  res.third_party_blocked_marker = await p2.$eval('body', (b) => b.dataset.thirdParty ?? null);
  await p2.close();
});
await step('isolation', async () => {
  await page.setCookie({ name: 'sid', value: 'a', url: fx.url });
  const ctxB = await browser.createBrowserContext();
  const pB = await ctxB.newPage();
  await pB.goto(fx.url + '/', { timeout: 15000 });
  res.cookie_leaks_to_other_context = (await pB.evaluate(() => document.cookie)).includes('sid=a');
  await ctxB.close();
});
await step('screenshot', async () => { res.screenshot_bytes = (await page.screenshot()).length; });
await browser.close().catch(() => {});
const b2 = await puppeteer.launch({ executablePath: exe, headless: 'shell', args: ['--no-sandbox'] });
await step('crash', async () => {
  const c2 = await b2.createBrowserContext();
  const p3 = await c2.newPage();
  await p3.goto(fx.url + '/', { timeout: 15000 });
  let crashed = false;
  const cdp = await p3.createCDPSession();
  cdp.on('Inspector.targetCrashed', () => { crashed = true; });
  await cdp.send('Inspector.enable').catch(() => {});
  await cdp.send('Page.crash').catch((e) => { res.crash_cmd_error = String(e).slice(0, 120); });
  await new Promise((r) => setTimeout(r, 1000));
  res.crash_event_seen = crashed || p3.isClosed();
  await c2.close().catch(() => {});
  res.browser_connected_after_crash = b2.connected;
  const b3 = await puppeteer.launch({ executablePath: exe, headless: 'shell', args: ['--no-sandbox'] });
  const fresh = await (await b3.createBrowserContext()).newPage();
  await fresh.goto(fx.url + '/', { timeout: 15000 });
  res.recovered_title_after_relaunch = await fresh.title();
  await b3.close().catch(() => {});
});
await b2.close().catch(() => {});
await fx.close();
console.log(JSON.stringify({ engine: 'puppeteer-core', ...res }, null, 1));
process.exit(0);
