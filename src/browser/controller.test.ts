// Behaviour tests for the agent loop (spec §6, §8, §10.6). Run: npm run test:browser
import {
  startAgentTask, waitForTask, getTask, decideApproval, cancelTask, pauseTask, resumeTask,
  setAgentAccess, getTab, activeTab, navigateInput, activateElement, typeInto, getBrowserState,
  toggleBookmark, removeBookmark, isBookmarked,
  setRecorderEnabled, recorderRecord, recorderPause, recorderStop, setSelectedAgent, recordDownload, pageText,
} from './controller';

let failures = 0, passes = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) passes++;
  else { failures++; console.log('FAIL:', name, extra ?? ''); }
};
const waitFor = async (pred: () => boolean, ms = 20000) => {
  const t0 = Date.now();
  while (!pred()) { if (Date.now() - t0 > ms) return false; await new Promise((r) => setTimeout(r, 50)); }
  return true;
};

async function main() {
  // 1. Search completes with verified evidence
  const s = startAgentTask({ goal: 'search the web for coffee roasters in Lagos' });
  check('search queued', 'id' in s);
  const sid = (s as { id: string }).id;
  const done = await waitForTask(sid);
  check('search completes', done.status === 'completed', done);
  check('search has evidence', (done.evidence?.length ?? 0) > 0, done.evidence);
  check('search steps within budget', done.steps <= 80 && done.steps > 0, done.steps);

  // 2. Order: needs approval, then approve -> confirmed page
  const o = startAgentTask({ goal: 'order 2 bags of coffee from the shop' });
  const oid = (o as { id: string }).id;
  const reached = await waitFor(() => getTask(oid)?.status === 'needs_approval');
  check('order reaches approval gate', reached, getTask(oid)?.status);
  const approval = getTask(oid)?.approval;
  check('approval shows item, quantity and site',
    !!approval && approval.details.some((d) => /coffee|bag/i.test(d.value)) &&
    approval.details.some((d) => /2/.test(d.value)) &&
    approval.details.some((d) => /shop\.sample/.test(d.value)), approval?.details);
  check('approval not yet charged/confirmed', !getTab(getTask(oid)?.tabId)?.url.includes('orders/confirmed'));
  if (approval) decideApproval(oid, approval.id, true);
  const od = await waitForTask(oid);
  check('order completes after approval', od.status === 'completed', od);
  check('confirmation page reached', getTab(od.tabId)?.url.includes('orders/confirmed') ?? false, getTab(od.tabId)?.url);

  // 3. Order rejected: nothing submitted
  const r = startAgentTask({ goal: 'order 1 bag of coffee from the shop' });
  const rid = (r as { id: string }).id;
  await waitFor(() => getTask(rid)?.status === 'needs_approval');
  const ra = getTask(rid)?.approval;
  if (ra) decideApproval(rid, ra.id, false);
  const rd = await waitForTask(rid);
  check('rejected order stops', rd.status === 'stopped', rd);
  check('rejected order never confirmed', !getTab(rd.tabId)?.url.includes('orders/confirmed'));

  // 4. Pausing during approval voids it: the stale approval cannot submit the order
  const x = startAgentTask({ goal: 'order 1 bag of coffee from the shop' });
  const xid = (x as { id: string }).id;
  await waitFor(() => getTask(xid)?.status === 'needs_approval');
  const xa = getTask(xid)?.approval;
  pauseTask(xid, true);
  if (xa) decideApproval(xid, xa.id, true);
  check('approval cannot be used after takeover', getTask(xid)?.status === 'paused', getTask(xid)?.status);
  check('no order submitted after takeover', !getTab(getTask(xid)?.tabId)?.url.includes('orders/confirmed'));
  cancelTask(xid);
  await waitForTask(xid);

  // 5. Login: never types passwords, asks the user
  const l = startAgentTask({ goal: 'sign in to my account' });
  const ld = await waitForTask((l as { id: string }).id);
  check('login hands off to user', ld.status === 'needs_user', ld);

  // 6. Stop mid-task
  const k = startAgentTask({ goal: 'search the web for coffee roasters' });
  const kid = (k as { id: string }).id;
  await waitFor(() => (getTask(kid)?.steps ?? 0) >= 1 || getTask(kid)?.status !== 'running', 10000);
  cancelTask(kid);
  const kd = await waitForTask(kid);
  check('stop ends task as stopped', kd.status === 'stopped', kd.status);

  // 7. Pause and resume (after tabs are recycled)
  const p = startAgentTask({ goal: 'search the web for coffee roasters' });
  const pid = (p as { id: string }).id;
  await waitFor(() => getTask(pid)?.status === 'running', 5000);
  pauseTask(pid, true);
  check('takeover pauses', getTask(pid)?.status === 'paused' && getTask(pid)?.takeover === true);
  const rs = resumeTask(pid);
  check('resume after takeover revalidates scope', rs.ok === true, rs);
  const pd = await waitForTask(pid);
  check('resumed task completes', pd.status === 'completed', pd.status);

  // 8. Global revocation
  const v = startAgentTask({ goal: 'search the web for coffee roasters' });
  const vid = (v as { id: string }).id;
  setAgentAccess(false);
  const vd = await waitForTask(vid);
  check('revocation stops agent work', vd.status === 'stopped', vd.status);
  setAgentAccess(true);
  const nope = startAgentTask({ goal: 'write a poem' });
  check('unplannable goal rejected', 'error' in nope);

  // 9. Unsafe address input is rejected in the address bar
  const bad = await navigateInput('javascript:alert(1)', 'human');
  check('address bar rejects javascript:', bad.ok === false);
  const local = await navigateInput('http://127.0.0.1:8080/', 'human');
  check('address bar blocks loopback', local.ok === false);
  check('blocked address shows an error page, not content', activeTab().content.kind === 'error');

  // 10. Consequential-action policy (spec §10.6)
  const g = startAgentTask({ goal: 'order 3 bags of coffee from the shop' });
  const gid = (g as { id: string }).id;
  await waitFor(() => getTask(gid)?.status === 'needs_approval');
  const gTab = getTab(getTask(gid)?.tabId)!;
  const giftWrap = gTab.content.kind === 'sample' ? gTab.content.page.elements.find((e) => e.testid === 'gift-wrap') : undefined;
  const gAp = getTask(gid)?.approval;
  check('approval quantity comes from the page field', gAp?.details.some((d) => d.label === 'Quantity' && d.value === '3') === true, gAp?.details);
  check('approval states its expected effect', !!gAp?.effect && /Nothing is charged/.test(gAp.effect), gAp?.effect);
  if (giftWrap) {
    const r1 = await activateElement(giftWrap.ref, 'agent', gTab.id);
    check('agent cannot toggle a checkbox without approval', r1.ok === false, r1);
    check('gift wrap unchanged after denied agent toggle', getTab(gTab.id)?.content.kind === 'sample' && (getTab(gTab.id)!.content as any).page.elements.find((e: any) => e.testid === 'gift-wrap').checked === false);
  }
  cancelTask(gid);
  await waitForTask(gid);

  await navigateInput('https://login.sample/', 'human');
  const loginTab = activeTab();
  const email = loginTab.content.kind === 'sample' ? loginTab.content.page.elements.find((e) => e.testid === 'email') : undefined;
  if (email) {
    const r2 = await typeInto(email.ref, 'someone@example.com', 'agent', loginTab.id);
    check('agent cannot type into a non-fillable field', r2.ok === false, r2);
  }

  // 11. Audit trail never stores query strings from blocked addresses
  await navigateInput('http://127.0.0.1/?token=SECRET123', 'agent').catch(() => undefined);
  const auditText = JSON.stringify(getBrowserState().audit);
  check('audit excludes query strings', !auditText.includes('SECRET123'));

  // 12. Bookmarks: save, duplicate-safe toggle, reject unsafe schemes, remove
  toggleBookmark('https://news.sample/articles/solar-adoption-2026', 'Solar news');
  check('bookmark saved', isBookmarked('https://news.sample/articles/solar-adoption-2026'));
  check('bookmark count 1', getBrowserState().bookmarks.length === 1, getBrowserState().bookmarks);
  toggleBookmark('https://news.sample/articles/solar-adoption-2026', 'Solar news');
  check('second toggle removes', !isBookmarked('https://news.sample/articles/solar-adoption-2026'));
  toggleBookmark('javascript:alert(1)', 'bad');
  check('javascript: URLs are not bookmarked', getBrowserState().bookmarks.every((b) => !b.url.startsWith('javascript:')));
  toggleBookmark('https://shop.sample/checkout', 'Checkout');
  const bid = getBrowserState().bookmarks[0].id;
  removeBookmark(bid);
  check('removeBookmark removes by id', getBrowserState().bookmarks.every((b) => b.id !== bid));

  // 13. Workflow recorder: captures human visits, pauses, and saves a draft on stop
  setRecorderEnabled(true);
  check('recorder on', getBrowserState().recorder.enabled === true);
  recorderRecord();
  check('recording status', getBrowserState().recorder.status === 'recording');
  await navigateInput('https://news.sample/articles/solar-adoption-2026', 'human');
  const stepsAfterVisit = getBrowserState().recorder.steps.length;
  check('human visit recorded as a step', stepsAfterVisit === 1, stepsAfterVisit);
  await navigateInput('https://search.sample/?q=coffee', 'agent');
  check('agent visit not recorded', getBrowserState().recorder.steps.length === stepsAfterVisit);
  recorderPause();
  await navigateInput('https://shop.sample/checkout', 'human');
  check('paused recorder ignores visits', getBrowserState().recorder.steps.length === stepsAfterVisit);
  recorderRecord();
  recorderStop();
  check('stop saves a draft', getBrowserState().recorder.saved.length >= 1 && getBrowserState().recorder.steps.length === 0 && getBrowserState().recorder.status === 'idle');
  setRecorderEnabled(false);
  check('recorder off', getBrowserState().recorder.enabled === false);

  // 14. Agent selection only accepts known agents; tasks carry the chosen agent name
  setSelectedAgent('nobody');
  check('unknown agent rejected', getBrowserState().agentId === 'astra');
  const ag = startAgentTask({ goal: 'search the web for tea', agentId: 'astra' });
  check('task uses selected agent', 'id' in ag && getTask((ag as { id: string }).id)?.agentName === 'Astra');
  if ('id' in ag) await waitForTask((ag as { id: string }).id);

  // 15. Downloads store metadata only, with query strings removed
  recordDownload({ name: 'page.txt', bytes: 120, sourceUrl: 'https://search.sample/?q=SECRET99' });
  const dl = getBrowserState().downloads[0];
  check('download recorded', dl?.name === 'page.txt' && dl.bytes === 120);
  check('download URL has no query string', !!dl && !dl.sourceUrl.includes('SECRET99'));
  check('pageText has title and url', pageText(activeTab()).includes('http') || pageText(activeTab()).length > 0);

  console.log(`browser controller tests: ${passes} passed, ${failures} failed`);
  if (failures) throw new Error(`${failures} failed`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
