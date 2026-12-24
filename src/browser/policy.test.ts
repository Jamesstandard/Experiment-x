// Regression cases for address classification and destination policy (spec §4.2, §10.2, §10.5).
// Run with:  npm run test:browser   (bundles with esbuild and executes in Node)

import { checkDestination, classifyInput } from './policy';
import { planGoal, decide, snapshotOf } from './agent';
import { resolveContent, SAMPLE_HOSTS } from './sites';

let failures = 0;
let passes = 0;
function check(name: string, cond: boolean) {
  if (cond) passes++;
  else {
    failures++;
    console.log(`FAIL: ${name}`);
  }
}

const SCOPE = SAMPLE_HOSTS;

// Address classification
for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'intent://evil#Intent;end', 'data:text/html,hi', 'https://user:pw@news.sample/']) {
  check(`rejects ${bad}`, classifyInput(bad).kind === 'rejected');
}
check('bare host gets https', classifyInput('news.sample/articles/x').kind === 'url' && (classifyInput('news.sample/articles/x') as any).url === 'https://news.sample/articles/x');
check('multi-word text is a search', classifyInput('coffee roasters lagos').kind === 'search');
check('search disabled rejects plain text', classifyInput('coffee roasters', false).kind === 'rejected');
check('astra home accepted', classifyInput('astra://home').kind === 'url');
check('unknown astra page rejected', classifyInput('astra://settings').kind === 'rejected');
check('localhost with port parsed as host', classifyInput('localhost:3000').kind === 'url');

// Destination policy: special-purpose addresses
const blockedHosts = [
  'http://127.0.0.1/',
  'http://0x7f.0.0.1/', // normalized to 127.0.0.1 by URL parsing
  'http://localhost:8080/',
  'http://printer.local/',
  'http://service.internal/',
  'http://10.0.0.5/',
  'http://172.16.0.1/',
  'http://172.31.255.1/',
  'http://100.64.0.1/',
  'http://192.168.1.1/',
  'http://169.254.169.254/latest/meta-data/',
  'http://192.0.2.10/',
  'http://198.18.0.1/',
  'http://224.0.0.1/',
  'http://[::1]/',
  'http://[fe80::1]/',
  'http://[fd00::5]/',
  'http://[ff02::1]/',
  'http://[::ffff:127.0.0.1]/',
  'http://[::ffff:10.1.2.3]/',
];
for (const u of blockedHosts) check(`blocks ${u}`, checkDestination(u) !== null);

const allowedHosts = ['https://8.8.8.8/', 'https://172.32.0.1/', 'https://[2606:4700::1111]/', 'https://[::ffff:8.8.8.8]/', 'https://example.com/'];
for (const u of allowedHosts) check(`allows ${u}`, checkDestination(u) === null);

check('blocks non-http scheme', checkDestination('ftp://news.sample/') !== null);
check('astra home is internal and allowed', checkDestination('astra://home') === null);

// Task scope (spec §6.3, §10.2)
check('scope allows exact sample host', checkDestination('https://news.sample/articles/x', SCOPE) === null);
check('scope allows subdomain', checkDestination('https://a.news.sample/', SCOPE) === null);
check('scope blocks look-alike host', checkDestination('https://notnews.sample/', SCOPE) !== null);
check('scope blocks outside host', checkDestination('https://evil.example/', SCOPE) !== null);

// Planner
check('plans search', planGoal('search the web for coffee roasters in Lagos').intent === 'search');
check('search query extracted', planGoal('search the web for coffee roasters in Lagos').query === 'coffee roasters in Lagos');
check('plans order with quantity', planGoal('order 3 bags of coffee from the shop').qty === 3);
check('plans sign in', planGoal('sign in to my account').intent === 'login');
check('unsupported goal stays unknown', planGoal('write a poem about rain').intent === 'unknown');
check('research prompt is not browser work', planGoal('Research competitor landing pages and summarize').intent === 'unknown');

// Snapshots never expose password values
const login = resolveContent('https://login.sample/');
const snap = snapshotOf(login, 'https://login.sample/', 'Sign in');
check('password value omitted from snapshot', snap.elements.some((e) => e.kind === 'password' && e.value === undefined));

// Postcondition: decider only finishes once the article is actually loaded
const s0 = snapshotOf(resolveContent('https://search.sample/?q=coffee'), 'https://search.sample/?q=coffee', 'coffee');
const d1 = decide({ intent: 'search', query: 'coffee' }, { searched: true }, s0);
check('search opens top result', d1.kind === 'click');

console.log(`browser policy tests: ${passes} passed, ${failures} failed`);
if (failures > 0) throw new Error(`${failures} browser policy test(s) failed`);
