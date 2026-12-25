// The sample web: deterministic pages that run inside Astra, plus the managed homepage.
// External websites are shown view-only in an iframe; the agent cannot use them.

import { checkDestination } from './policy';

export const HOMEPAGE_URL = 'astra://home';
export const SEARCH_BASE = 'https://search.sample/';
export const SAMPLE_HOSTS = ['search.sample', 'news.sample', 'shop.sample', 'login.sample'];

export const DEFAULT_HOMEPAGE = `# Welcome to Astra Browser

Search the sample web, or open one of the pages below. Pages marked *sample* run inside this app.

## Quick links

- [Search the sample web for coffee](https://search.sample/?q=coffee)
- [Search the sample web for solar energy](https://search.sample/?q=solar+energy)
- [Solar news article](https://news.sample/articles/solar-adoption-2026)
- [Search the sample web for news](https://search.sample/?q=news)
- [Sample shop checkout](https://shop.sample/checkout)
- [Sample sign-in page](https://login.sample/)

## About this page

> Other websites may refuse to display inside Astra. Those pages are view-only, and the agent cannot use them.
`;

export interface PageElement {
  /** Agent may type into this field only when true (spec §10.6: drafting only, no sensitive entry). */
  agentFillable?: boolean;
  ref: string;
  kind: 'heading' | 'text' | 'link' | 'button' | 'input' | 'password' | 'checkbox';
  name: string;
  testid?: string;
  href?: string;
  /** Name of the form field this input submits as a query parameter. */
  field?: string;
  /** Names of input fields appended as query parameters when a button navigates. */
  submitFields?: string[];
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  consequential?: boolean;
}

export interface SitePage {
  url: string;
  title: string;
  elements: PageElement[];
}

export type Content =
  | { kind: 'home' }
  | { kind: 'sample'; page: SitePage }
  /** Marker only: an external address that must be fetched through the server egress. */
  | { kind: 'external'; url: string }
  /** Text-only reader page from the server egress. Never raw HTML. */
  | {
      kind: 'reader';
      finalUrl: string;
      title: string;
      blocks: { kind: 'heading' | 'paragraph' | 'item' | 'quote'; text: string }[];
      links: { text: string; href: string }[];
      truncated: boolean;
    }
  | { kind: 'error'; code: 'notfound' | 'blocked' | 'offline' | 'upstream'; message: string };

interface Article {
  slug: string;
  title: string;
  keywords: string[];
  paragraphs: string[];
}

// Original sample content, written for this prototype.
const ARTICLES: Article[] = [
  {
    slug: 'solar-adoption-2026',
    title: 'Rooftop solar adoption grows across West Africa',
    keywords: ['solar', 'rooftop', 'energy', 'africa', 'panels'],
    paragraphs: [
      'Households and small businesses in several West African cities added rooftop solar faster in 2026, helped by lower panel prices and more flexible financing.',
      'Analysts say battery storage is now the main limit on reliable supply, more than the cost of panels themselves.',
    ],
  },
  {
    slug: 'battery-storage-costs',
    title: 'Battery storage costs keep falling, analysts report',
    keywords: ['battery', 'storage', 'costs', 'energy', 'lithium'],
    paragraphs: [
      'Installed costs for home and commercial battery systems fell again this year, according to the sample market survey summarised here.',
      'The report expects storage to pair with rooftop solar in most new residential installations within two years.',
    ],
  },
  {
    slug: 'coffee-roasters-lagos',
    title: 'Lagos specialty coffee roasters expand direct sourcing',
    keywords: ['coffee', 'roasters', 'lagos', 'roastery', 'beans'],
    paragraphs: [
      'Several specialty roasters in Lagos now buy beans directly from growers, shortening supply chains and publishing farm-level tasting notes.',
      'Roasters say direct sourcing has made their prices more predictable for customers who buy by the bag.',
    ],
  },
  {
    slug: 'remote-work-survey',
    title: 'Survey: hybrid work holds steady among Nigerian tech teams',
    keywords: ['remote', 'hybrid', 'work', 'survey', 'teams', 'tech'],
    paragraphs: [
      'A sample survey of tech teams found that most prefer a mix of office and remote days rather than full-time remote or full-time office work.',
      'Respondents cited reliable power and internet access as the top factors in choosing where to work from.',
    ],
  },
];

const STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'about', 'best', 'web', 'search', 'find', 'look',
  'browse', 'news', 'latest', 'what', 'how', 'are', 'today', 'please', 'sample',
]);

export function siteSearchUrl(query: string): string {
  return `${SEARCH_BASE}?q=${encodeURIComponent(query)}`;
}

export function searchArticles(query: string): Article[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
  if (!tokens.length) return [];
  return ARTICLES.map((a) => {
    const body = `${a.title} ${a.paragraphs.join(' ')}`.toLowerCase();
    const score = tokens.filter((t) => a.keywords.includes(t) || body.includes(t)).length;
    return { a, score };
  })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a);
}

function numbered(els: Omit<PageElement, 'ref'>[]): PageElement[] {
  return els.map((e, i) => ({ ...e, ref: `e${i + 1}` }));
}

function searchPage(query: string): SitePage {
  const results = searchArticles(query).slice(0, 5);
  const els: Omit<PageElement, 'ref'>[] = [
    { kind: 'heading', name: 'Sample Search' },
    { kind: 'input', name: 'Search query', field: 'q', testid: 'search-input', value: query, agentFillable: true },
    { kind: 'button', name: 'Search', testid: 'search-button', href: SEARCH_BASE, submitFields: ['q'] },
    {
      kind: 'text',
      name: results.length
        ? `${results.length} sample result${results.length > 1 ? 's' : ''} for “${query}”.`
        : `No sample results for “${query}”.`,
    },
  ];
  results.forEach((a, i) => {
    els.push({ kind: 'link', name: a.title, testid: `result-${i + 1}`, href: `https://news.sample/articles/${a.slug}` });
    els.push({ kind: 'text', name: a.paragraphs[0] });
  });
  return { url: siteSearchUrl(query), title: `${query} — Sample Search`, elements: numbered(els) };
}

function articlePage(a: Article): SitePage {
  return {
    url: `https://news.sample/articles/${a.slug}`,
    title: a.title,
    elements: numbered([
      { kind: 'heading', name: a.title },
      ...a.paragraphs.map((p) => ({ kind: 'text' as const, name: p })),
      { kind: 'link', name: 'Back to sample search', testid: 'back-to-search', href: SEARCH_BASE },
    ]),
  };
}

const CHECKOUT_URL = 'https://shop.sample/checkout';
const CONFIRM_URL = 'https://shop.sample/orders/confirmed';

function checkoutPage(): SitePage {
  return {
    url: CHECKOUT_URL,
    title: 'Checkout — Ndu Coffee 250g',
    elements: numbered([
      { kind: 'heading', name: 'Checkout — Ndu Coffee 250g' },
      { kind: 'text', name: 'Price: ₦8,500 per bag. Sample store: nothing is charged and no real order is placed.' },
      { kind: 'input', name: 'Quantity', field: 'qty', testid: 'quantity', value: '1', agentFillable: true },
      { kind: 'checkbox', name: 'Gift wrap', testid: 'gift-wrap', checked: false },
      { kind: 'button', name: 'Place order', testid: 'place-order', href: CONFIRM_URL, consequential: true },
    ]),
  };
}

function confirmedPage(): SitePage {
  return {
    url: CONFIRM_URL,
    title: 'Order placed',
    elements: numbered([
      { kind: 'heading', name: 'Order placed' },
      { kind: 'text', name: 'Sample order #A-1042. Nothing was charged.' },
      { kind: 'link', name: 'Back to checkout', testid: 'back-to-checkout', href: CHECKOUT_URL },
    ]),
  };
}

function loginPage(): SitePage {
  return {
    url: 'https://login.sample/',
    title: 'Sign in',
    elements: numbered([
      { kind: 'heading', name: 'Sign in' },
      { kind: 'text', name: 'Sample sign-in page. You complete authentication yourself; the agent never enters or stores credentials.' },
      { kind: 'input', name: 'Email', testid: 'email', value: '' },
      { kind: 'password', name: 'Password', testid: 'password', disabled: true },
      { kind: 'button', name: 'Sign in', testid: 'sign-in', disabled: true },
    ]),
  };
}

/** Resolve a URL to what the browser should show. Policy is checked by the caller. */
export function resolveContent(url: string): Content {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { kind: 'error', code: 'notfound', message: 'That address is not valid.' };
  }
  if (u.protocol === 'astra:') {
    return u.hostname === 'home' ? { kind: 'home' } : { kind: 'error', code: 'notfound', message: 'That page does not exist.' };
  }
  const host = u.hostname.toLowerCase();
  if (!SAMPLE_HOSTS.includes(host)) return { kind: 'external', url: u.href };

  if (host === 'search.sample' && u.pathname === '/') {
    return { kind: 'sample', page: searchPage(u.searchParams.get('q') ?? '') };
  }
  if (host === 'news.sample' && u.pathname.startsWith('/articles/')) {
    const slug = u.pathname.slice('/articles/'.length);
    const a = ARTICLES.find((x) => x.slug === slug);
    if (a) return { kind: 'sample', page: articlePage(a) };
  }
  if (host === 'shop.sample' && u.pathname === '/checkout') return { kind: 'sample', page: checkoutPage() };
  if (host === 'shop.sample' && u.pathname === '/orders/confirmed') return { kind: 'sample', page: confirmedPage() };
  if (host === 'login.sample' && u.pathname === '/') return { kind: 'sample', page: loginPage() };
  return { kind: 'error', code: 'notfound', message: `Page not found on ${host}.` };
}

export function titleOf(content: Content, url: string): string {
  switch (content.kind) {
    case 'home':
      return 'Home';
    case 'sample':
      return content.page.title;
    case 'reader':
      return content.title;
    case 'external':
      try {
        return new URL(url).hostname;
      } catch {
        return url;
      }
    case 'error':
      return content.code === 'blocked' ? 'Blocked' : content.code === 'offline' ? 'Offline' : 'Not found';
  }
}

export function isBlockedUrl(url: string, scope?: string[]): string | null {
  return checkDestination(url, scope);
}
