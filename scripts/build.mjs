import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const chaptersDir = path.join(root, 'content', 'chapters');
const legacyGuide = path.join(root, 'content', 'GUIDE.md');
const metaPath = path.join(root, 'content', 'meta.json');
const outPath = path.join(root, 'js', 'content.js');

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/^\d+\.\s*/, '')
    .replace(/[`'"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { meta: {}, body: raw };

  const meta = {};
  for (const line of match[1].split('\n')) {
    const m = line.match(/^(\w+):\s*(.+)$/);
    if (!m) continue;
    let val = m[2].trim();
    if (val.startsWith('[')) {
      try { val = JSON.parse(val.replace(/'/g, '"')); } catch { /* keep string */ }
    } else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    meta[m[1]] = val;
  }
  return { meta, body: match[2] };
}

function parseSections(body) {
  const lines = body.split('\n');
  const sections = [];
  let section = null;
  let buf = [];

  const flush = () => {
    if (section && buf.join('\n').trim()) {
      sections.push({
        id: slugify(section.title),
        title: section.title,
        type: section.type,
        markdown: buf.join('\n').trim(),
      });
    }
    buf = [];
  };

  for (const line of lines) {
    const h2 = line.match(/^## (.+)$/);
    if (h2) {
      flush();
      const title = h2[1].trim();
      let type = 'concept';
      const lower = title.toLowerCase();
      if (lower.includes('interview') || lower.includes('q&a')) type = 'interview';
      else if (lower.includes('recap') || lower.includes('cheat')) type = 'recap';
      else if (lower.includes('code') || lower.includes('practice')) type = 'code';
      else if (lower.includes('overview') || lower.includes('mental model')) type = 'overview';
      section = { title, type };
      continue;
    }
    if (section) buf.push(line);
  }
  flush();
  return sections;
}

function loadChapterFiles() {
  if (!fs.existsSync(chaptersDir)) return [];

  return fs.readdirSync(chaptersDir)
    .filter(f => f.endsWith('.md') && !f.startsWith('_'))
    .sort()
    .map(file => {
      const raw = fs.readFileSync(path.join(chaptersDir, file), 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      const num = parseInt(file, 10) || 999;
      const title = meta.title || file.replace('.md', '');
      return {
        id: slugify(title),
        file,
        order: num,
        title,
        description: meta.description || '',
        priority: meta.priority || 'medium',
        tags: meta.tags || [],
        sections: parseSections(body),
      };
    })
    .sort((a, b) => a.order - b.order);
}

function loadLegacyGuide() {
  if (!fs.existsSync(legacyGuide)) return { intro: '', chapters: [] };

  const HEADER_FIXES = [
    ['## V8 pipeline (simplified)', '# 2. How JavaScript runs\n\n## V8 pipeline (simplified)'],
    ['## Four rules of `this`', '# 4. `this`, objects & prototypes\n\n## Four rules of `this`'],
    ['## Callback → Promise → async/await', '# 5. Async JavaScript\n\n## Callback → Promise → async/await'],
    ['## REST conventions', '# 8. Building APIs\n\n## REST conventions'],
    ['## SQL vs NoSQL', '# 9. Databases & data modeling\n\n## SQL vs NoSQL'],
    ['## Cache-aside pattern', '# 10. Caching & performance\n\n## Cache-aside pattern'],
    ['## Authentication vs authorization', '# 11. Security\n\n## Authentication vs authorization'],
    ['## Testing pyramid', '# 12. Testing & DevOps\n\n## Testing pyramid'],
    ['## Double-entry ledger', '# 14. Fintech concepts\n\n## Double-entry ledger'],
  ];

  let md = fs.readFileSync(legacyGuide, 'utf8');
  for (const [needle, replacement] of HEADER_FIXES) {
    if (md.includes(needle) && !md.includes(replacement.split('\n')[0])) {
      md = md.replace(needle, replacement);
    }
  }

  const lines = md.split('\n');
  const chapters = [];
  let current = null;
  let section = null;
  let buf = [];
  let intro = [];

  const flushSection = () => {
    if (current && section && buf.join('\n').trim()) {
      current.sections.push({
        id: slugify(section.title),
        title: section.title,
        type: inferType(section.title),
        markdown: buf.join('\n').trim(),
      });
    }
    buf = [];
  };

  const flushChapter = () => {
    flushSection();
    if (current) {
      current.order = parseInt(current.title, 10) || chapters.length + 1;
      chapters.push(current);
    }
    current = null;
    section = null;
  };

  for (const line of lines) {
    const isH1 = /^# (.+)$/.test(line) && !line.startsWith('##');
    const h2 = line.match(/^## (.+)$/);
    const h3 = line.match(/^### (.+)$/);

    if (isH1) {
      const title = line.slice(2).trim();
      if (/revision guide/i.test(title) && !/^\d+\./.test(title)) { intro.push(line); continue; }
      flushChapter();
      current = {
        id: slugify(title),
        title,
        description: '',
        priority: 'medium',
        tags: [],
        sections: [],
      };
      continue;
    }

    if ((h2 || h3) && current) {
      flushSection();
      const title = (h2 || h3)[1].trim();
      section = { title };
      continue;
    }

    if (current) {
      if (!section && line.trim()) section = { title: 'Questions & answers' };
      if (section) buf.push(line);
    } else if (!/^#/.test(line)) intro.push(line);
  }
  flushChapter();

  return { intro: intro.join('\n').trim(), chapters };
}

function inferType(title) {
  const lower = title.toLowerCase();
  if (lower.includes('interview') || lower.includes('q&a')) return 'interview';
  if (lower.includes('recap') || lower.includes('cheat') || lower.includes('checklist')) return 'recap';
  if (lower.includes('60-second')) return 'interview';
  return 'concept';
}

const chapterFiles = loadChapterFiles();
const legacy = loadLegacyGuide();
const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};

const chapters = chapterFiles.length > 0 ? chapterFiles : legacy.chapters;

// Enrich with meta.json overrides
for (const ch of chapters) {
  const m = meta[ch.id];
  if (m) Object.assign(ch, m);
}

const intro = meta.siteIntro || legacy.intro || 'Complete study guide for JavaScript, Node.js, and backend engineering interviews.';

const output = `// Auto-generated by scripts/build.mjs
export const siteMeta = ${JSON.stringify(meta.site || { title: 'JS, Node & Backend', subtitle: 'Complete interview study guide' }, null, 2)};
export const intro = ${JSON.stringify(intro)};
export const chapters = ${JSON.stringify(chapters, null, 2)};
export default chapters;
`;

fs.writeFileSync(outPath, output);
const sections = chapters.reduce((n, c) => n + c.sections.length, 0);
console.log(`Built ${chapters.length} chapters, ${sections} sections → js/content.js`);
