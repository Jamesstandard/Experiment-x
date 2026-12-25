// Section operations for the managed homepage (BR-009). The homepage is Markdown.
// A section starts at a level-2 heading ("## Title"). Text before the first section
// is the preamble, which stays editable as text but cannot be moved or deleted.
// Headings inside fenced code blocks do not start sections.

export interface Section { title: string; body: string }
export interface HomepageDoc { preamble: string; sections: Section[] }

export const MAX_SECTIONS = 20;
export const MAX_TITLE = 80;

const HEADING = /^## (.+?)\s*$/;

export function parseHomepage(md: string): HomepageDoc {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const preamble: string[] = [];
  const sections: Section[] = [];
  let current: { title: string; lines: string[] } | null = null;
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence ? HEADING.exec(line) : null;
    if (m) {
      if (current) sections.push({ title: current.title, body: current.lines.join('\n').trim() });
      current = { title: m[1], lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else {
      preamble.push(line);
    }
  }
  if (current) sections.push({ title: current.title, body: current.lines.join('\n').trim() });
  return { preamble: preamble.join('\n').trim(), sections };
}

export function serializeHomepage(doc: HomepageDoc): string {
  const parts: string[] = [];
  if (doc.preamble.trim()) parts.push(doc.preamble.trim());
  for (const s of doc.sections) {
    parts.push(s.body.trim() ? `## ${s.title}\n\n${s.body.trim()}` : `## ${s.title}`);
  }
  return parts.join('\n\n') + '\n';
}

export function cleanTitle(title: string): string {
  return title.replace(/[\r\n]+/g, ' ').replace(/^#+\s*/, '').trim().slice(0, MAX_TITLE);
}

function checkNew(doc: HomepageDoc, title: string): string | null {
  if (!title) return 'Give the section a title.';
  if (doc.sections.some((s) => s.title.toLowerCase() === title.toLowerCase())) return `A section named "${title}" already exists.`;
  if (doc.sections.length >= MAX_SECTIONS) return `A homepage can have at most ${MAX_SECTIONS} sections.`;
  return null;
}

export function addSection(doc: HomepageDoc, title: string, body = ''): { doc: HomepageDoc; error?: string } {
  const t = cleanTitle(title);
  const error = checkNew(doc, t);
  if (error) return { doc, error };
  return { doc: { ...doc, sections: [...doc.sections, { title: t, body }] } };
}

export function removeSection(doc: HomepageDoc, index: number): HomepageDoc {
  return { ...doc, sections: doc.sections.filter((_, i) => i !== index) };
}

export function moveSection(doc: HomepageDoc, index: number, dir: -1 | 1): HomepageDoc {
  const to = index + dir;
  if (index < 0 || to < 0 || to >= doc.sections.length) return doc;
  const sections = [...doc.sections];
  [sections[index], sections[to]] = [sections[to], sections[index]];
  return { ...doc, sections };
}

/** Shipped sections that are not on the page now. */
export function missingShipped(doc: HomepageDoc, shipped: HomepageDoc): Section[] {
  const have = new Set(doc.sections.map((s) => s.title.toLowerCase()));
  return shipped.sections.filter((s) => !have.has(s.title.toLowerCase()));
}

/** Puts a shipped section back, at its shipped position when possible. */
export function restoreSection(doc: HomepageDoc, shipped: HomepageDoc, title: string): { doc: HomepageDoc; error?: string } {
  const error = checkNew(doc, title);
  if (error) return { doc, error };
  const idx = shipped.sections.findIndex((s) => s.title.toLowerCase() === title.toLowerCase());
  if (idx < 0) return { doc, error: `"${title}" is not a shipped section.` };
  const section = shipped.sections[idx];
  const sections = [...doc.sections];
  sections.splice(Math.min(idx, sections.length), 0, { ...section });
  return { doc: { ...doc, sections } };
}
