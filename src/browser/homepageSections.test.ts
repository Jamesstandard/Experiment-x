// Homepage section operations (BR-009). Run: npm run test:browser
import { parseHomepage, serializeHomepage, addSection, removeSection, moveSection, missingShipped, restoreSection, MAX_SECTIONS } from './homepageSections';
import { DEFAULT_HOMEPAGE } from './sites';
let f = 0, p = 0;
const last = <T,>(a: T[]) => a[a.length - 1];
const ok = (n: string, c: boolean, x?: unknown) => { if (c) p++; else { f++; console.log('FAIL', n, x ?? ''); } };

const shipped = parseHomepage(DEFAULT_HOMEPAGE);
ok('default has two shipped sections', shipped.sections.map((s) => s.title).join('|') === 'Quick links|About this page', shipped.sections.map((s) => s.title));
ok('default keeps six quick links', (shipped.sections[0].body.match(/^- \[/gm) ?? []).length === 6);
ok('preamble holds the title and intro', shipped.preamble.startsWith('# Welcome to Astra Browser'));

// Round trip keeps content
ok('serialize(parse(default)) keeps the same sections', parseHomepage(serializeHomepage(shipped)).sections.length === 2);

// Headings inside code fences do not start sections
const fenced = parseHomepage('# T\n\n## Real\n\n```\n## not a section\n```\n');
ok('fenced heading is not a section', fenced.sections.length === 1 && fenced.sections[0].body.includes('## not a section'), fenced.sections);

// Add
let d = parseHomepage(DEFAULT_HOMEPAGE);
let r = addSection(d, 'Notes', 'Hello');
ok('add appends', last(r.doc.sections)?.title === 'Notes' && !r.error);
ok('add refuses empty title', !!addSection(d, '   ').error);
ok('add refuses duplicate, case-insensitive', !!addSection(d, 'quick LINKS').error);
ok('add strips newlines and heading marks', last(addSection(d, '## Bad\nTitle').doc.sections)?.title === 'Bad Title');
let many = d;
for (let i = 0; i < 30; i++) { const x = addSection(many, `S${i}`); if (!x.error) many = x.doc; }
ok('section cap enforced', many.sections.length === MAX_SECTIONS, many.sections.length);

// Reorder and delete
const moved = moveSection(d, 0, 1);
ok('move down swaps', moved.sections[0].title === 'About this page' && moved.sections[1].title === 'Quick links');
ok('move past end is a no-op', moveSection(d, 1, 1) === d);
ok('move above start is a no-op', moveSection(d, 0, -1) === d);
ok('delete removes one', removeSection(d, 0).sections.length === 1);

// Restore a shipped section that was deleted, at its shipped position
const withoutQuick = removeSection(d, 0);
ok('missing shipped lists the deleted section', missingShipped(withoutQuick, shipped).map((s) => s.title).join() === 'Quick links');
const back = restoreSection(withoutQuick, shipped, 'Quick links');
ok('restore puts it back first', back.doc.sections[0].title === 'Quick links' && back.doc.sections[0].body.includes('coffee'), back.error);
ok('restore refuses a section already on the page', !!restoreSection(d, shipped, 'Quick links').error);
ok('restore refuses a non-shipped title', !!restoreSection(d, shipped, 'Made up').error);

// Serialized output has the expected structure
const out = serializeHomepage(addSection(d, 'Notes', 'Body').doc);
ok('serialized output has ## headings', /\n## Notes\n\nBody\n$/.test(out), out.slice(-60));

console.log(`homepage section tests: ${p} passed, ${f} failed`);
if (f) process.exit(1);
