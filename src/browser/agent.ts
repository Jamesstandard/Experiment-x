// Agent planner for the browser prototype.
//
// Each step is: snapshot the page (bounded, no secret values) -> decide one
// action -> perform it through the controller -> verify the postcondition.
// The decider is rule-based on purpose: it never claims success it has not
// verified, and it only plans goals it actually supports.

import { Content, SEARCH_BASE, siteSearchUrl } from './sites';
import { hostOf } from './policy';

export type Intent = 'search' | 'order' | 'login' | 'unknown';
export interface Plan {
  intent: Intent;
  query?: string;
  qty?: number;
}
export interface Memory {
  searched?: boolean;
  opened?: boolean;
  typed?: boolean;
  submitted?: boolean;
}
export interface Evidence {
  url: string;
  title: string;
  excerpt: string;
}

export interface SnapElement {
  ref: string;
  kind: string;
  name: string;
  testid?: string;
  href?: string;
  value?: string;
  checked?: boolean;
}

/** Bounded, structured view of a page. Password values are never included. */
export interface Snapshot {
  url: string;
  title: string;
  host: string;
  path: string;
  kind: Content['kind'];
  text: string;
  elements: SnapElement[];
}

export function snapshotOf(content: Content, url: string, title: string): Snapshot {
  let path = '';
  try {
    path = new URL(url).pathname;
  } catch {
    /* keep empty */
  }
  const base = { url, title, host: hostOf(url), path, kind: content.kind };
  if (content.kind !== 'sample') {
    const text =
      content.kind === 'external'
        ? 'External page: the agent cannot read external sites.'
        : content.kind === 'reader'
          ? 'External page shown in reader view. The agent cannot read it.'
          : content.kind === 'error'
            ? content.message
            : 'Astra home page.';
    return { ...base, text, elements: [] };
  }
  const elements: SnapElement[] = content.page.elements.slice(0, 60).map((e) => ({
    ref: e.ref,
    kind: e.kind,
    name: e.name,
    testid: e.testid,
    href: e.href,
    value: e.kind === 'password' ? undefined : e.value,
    checked: e.checked,
  }));
  const text = content.page.elements
    .filter((e) => e.kind === 'heading' || e.kind === 'text')
    .map((e) => e.name)
    .join(' ')
    .slice(0, 600);
  return { ...base, text, elements };
}

export type Decision =
  | { kind: 'open'; url: string; label: string; memory?: Memory; verify: (s: Snapshot) => boolean }
  | {
      kind: 'click';
      ref: string;
      label: string;
      action: string;
      consequential: boolean;
      details: { label: string; value: string }[];
      /** What the action will do, shown before approval. */
      effect?: string;
      memory?: Memory;
      verify: (s: Snapshot) => boolean;
    }
  | { kind: 'type'; ref: string; text: string; label: string; memory?: Memory; verify: (s: Snapshot) => boolean }
  | { kind: 'finish'; summary: string; evidence: Evidence[] }
  | { kind: 'fail'; blocker: string }
  | { kind: 'needs_user'; blocker: string };

export function planGoal(goal: string): Plan {
  const g = goal.trim();
  if (/\b(sign ?in|log ?in|login)\b/i.test(g)) return { intent: 'login' };
  if (/\b(order|buy|purchase|check ?out)\b/i.test(g) && /\b(shop|checkout|store|coffee|product|bag)\b/i.test(g)) {
    const n = g.match(/\b(\d{1,2})\b/);
    return { intent: 'order', qty: n ? parseInt(n[1], 10) : 1 };
  }
  if (/^(please\s+)?(search|look up|browse)\b|\bon the web\b/i.test(g)) {
    const query = g
      .replace(/^(please\s+)?(search( the web)?( for)?|look up|browse)\s*/i, '')
      .replace(/\bon the web\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    return { intent: 'search', query: query || g };
  }
  return { intent: 'unknown' };
}

export function decide(plan: Plan, m: Memory, s: Snapshot): Decision {
  if (plan.intent === 'search') return decideSearch(plan.query ?? '', m, s);
  if (plan.intent === 'order') return decideOrder(plan.qty ?? 1, m, s);
  if (plan.intent === 'login') return decideLogin(m, s);
  return { kind: 'fail', blocker: 'No plan exists for this goal.' };
}

function decideSearch(query: string, m: Memory, s: Snapshot): Decision {
  if (!m.searched) {
    return {
      kind: 'open',
      url: siteSearchUrl(query),
      label: `Searching the sample web for “${query}”`,
      memory: { searched: true },
      verify: (x) => x.host === 'search.sample',
    };
  }
  if (s.host === 'search.sample' && !m.opened) {
    const first = s.elements.find((e) => e.kind === 'link' && e.testid?.startsWith('result-'));
    if (!first) {
      return { kind: 'finish', summary: `No sample pages matched “${query}”. The search ran, so there was nothing to read.`, evidence: [] };
    }
    return {
      kind: 'click',
      ref: first.ref,
      label: `Opening the top result: ${first.name}`,
      action: 'Open result',
      consequential: false,
      details: [],
      memory: { opened: true },
      verify: (x) => x.host === 'news.sample',
    };
  }
  if (s.host === 'news.sample' && s.path.startsWith('/articles/')) {
    return {
      kind: 'finish',
      summary: `Read “${s.title}” on news.sample.`,
      evidence: [{ url: s.url, title: s.title, excerpt: s.text.slice(0, 300) }],
    };
  }
  return { kind: 'fail', blocker: `Unexpected page while searching: ${s.host || 'unknown host'}.` };
}

function decideOrder(qty: number, m: Memory, s: Snapshot): Decision {
  if (!m.opened) {
    return {
      kind: 'open',
      url: 'https://shop.sample/checkout',
      label: 'Opening the sample checkout',
      memory: { opened: true },
      verify: (x) => x.host === 'shop.sample' && x.path === '/checkout',
    };
  }
  if (s.path === '/checkout' && !m.typed) {
    const qtyEl = s.elements.find((e) => e.testid === 'quantity');
    if (!qtyEl) return { kind: 'fail', blocker: 'The quantity field was not found on checkout.' };
    return {
      kind: 'type',
      ref: qtyEl.ref,
      text: String(qty),
      label: `Setting quantity to ${qty}`,
      memory: { typed: true },
      verify: (x) => x.elements.find((e) => e.ref === qtyEl.ref)?.value === String(qty),
    };
  }
  if (s.path === '/checkout' && m.typed && !m.submitted) {
    const btn = s.elements.find((e) => e.testid === 'place-order');
    if (!btn) return { kind: 'fail', blocker: 'The Place order button was not found.' };
    return {
      kind: 'click',
      ref: btn.ref,
      label: 'Placing the order (needs your approval)',
      action: 'Place order',
      consequential: true,
      // Quantity is read from the page field that will actually be submitted, not from the plan.
      details: [
        { label: 'Item', value: 'Ndu Coffee 250g' },
        { label: 'Quantity', value: s.elements.find((e) => e.testid === 'quantity')?.value ?? String(qty) },
        { label: 'Site', value: 'shop.sample (sample store)' },
      ],
      effect: 'Submits this order at shop.sample. Nothing is charged in this prototype.',
      memory: { submitted: true },
      verify: (x) => x.path === '/orders/confirmed',
    };
  }
  if (s.path === '/orders/confirmed') {
    return {
      kind: 'finish',
      summary: `Order placed on the sample store (shop.sample), quantity ${qty}. Nothing was charged.`,
      evidence: [{ url: s.url, title: s.title, excerpt: s.text.slice(0, 300) }],
    };
  }
  return { kind: 'fail', blocker: `Unexpected page during checkout: ${s.path || 'unknown'}.` };
}

function decideLogin(m: Memory, s: Snapshot): Decision {
  if (!m.opened) {
    return {
      kind: 'open',
      url: 'https://login.sample/',
      label: 'Opening the sample sign-in page',
      memory: { opened: true },
      verify: (x) => x.host === 'login.sample',
    };
  }
  if (s.elements.some((e) => e.kind === 'password')) {
    return {
      kind: 'needs_user',
      blocker: 'Sign-in needs you. Take control of the browser to complete authentication. The agent does not enter or store credentials.',
    };
  }
  return { kind: 'finish', summary: 'No sign-in form was found on this page.', evidence: [] };
}

export { SEARCH_BASE };
