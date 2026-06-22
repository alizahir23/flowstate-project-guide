import { chapters, intro, siteMeta } from './content.js';
import { renderMarkdown, estimateReadTime } from './markdown.js';

const nav = document.getElementById('nav');
const content = document.getElementById('content');
const welcome = document.getElementById('welcome');
const searchInput = document.getElementById('search');
const progressEl = document.getElementById('progress');
const readProgressEl = document.getElementById('read-progress');
const categoryCards = document.getElementById('category-cards');
const learningPathEl = document.getElementById('learning-path');
const expandAllBtn = document.getElementById('expand-all');
const collapseAllBtn = document.getElementById('collapse-all');

const collapsed = new Set();
const READ_KEY = 'flowstate-guide-read';
const readSet = new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]'));

const totalSections = chapters.reduce((n, c) => n + c.sections.length, 0);
document.getElementById('site-title').textContent = siteMeta?.title || 'Flowstate';
document.getElementById('site-subtitle').textContent = siteMeta?.subtitle || 'Interview guide';
document.getElementById('welcome-title').textContent = siteMeta?.title || 'Flowstate';
document.getElementById('welcome-tagline').textContent = intro?.slice(0, 220) || siteMeta?.tagline || '';

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function priorityBadge(p) {
  const map = { critical: 'badge-critical', high: 'badge-high', medium: 'badge-medium', low: 'badge-low' };
  return `<span class="badge ${map[p] || 'badge-medium'}">${p || 'medium'}</span>`;
}

function sectionIcon(type) {
  const icons = { overview: '📖', concept: '💡', code: '⌨️', interview: '🎤', recap: '✅' };
  return icons[type] || '•';
}

function updateProgressUI() {
  progressEl.textContent = `${chapters.length} chapters · ${totalSections} sections`;
  const readCount = [...readSet].filter(k => k.includes(':')).length;
  readProgressEl.textContent = readCount ? `${readCount} sections reviewed` : '';
}

function markRead(chapterId, sectionId) {
  readSet.add(`${chapterId}:${sectionId}`);
  localStorage.setItem(READ_KEY, JSON.stringify([...readSet]));
  updateProgressUI();
}

function findChapter(id) {
  return chapters.find(c => c.id === id);
}

function findSection(chapterId, sectionId) {
  return findChapter(chapterId)?.sections.find(s => s.id === sectionId);
}

function applyCollapse() {
  document.querySelectorAll('.category-block').forEach(el => {
    el.classList.toggle('collapsed', collapsed.has(el.dataset.chapter));
  });
}

function renderSidebar(filter = '') {
  const q = filter.toLowerCase().trim();
  nav.innerHTML = chapters.map(ch => {
    const sections = ch.sections.filter(s =>
      !q || s.title.toLowerCase().includes(q) || ch.title.toLowerCase().includes(q) ||
      s.markdown.toLowerCase().includes(q) || (ch.description || '').toLowerCase().includes(q)
    );
    if (q && sections.length === 0) return '';

    const isCollapsed = q ? false : collapsed.has(ch.id);

    return `
      <div class="category-block${isCollapsed ? ' collapsed' : ''}" data-chapter="${ch.id}">
        <div class="category-row">
          <button type="button" class="category-toggle" data-action="toggle" data-id="${ch.id}">▼</button>
          <button type="button" class="category-title" data-action="chapter" data-id="${ch.id}">
            <span class="chapter-num">${String(ch.order || '').padStart(2, '0') || '·'}</span>
            <span class="chapter-name">${escapeHtml(ch.title.replace(/^\d+\.\s*/, ''))}</span>
            <span class="category-count">${sections.length}</span>
          </button>
        </div>
        <ul class="problem-list">
          ${sections.map(s => {
            const read = readSet.has(`${ch.id}:${s.id}`);
            return `
            <li>
              <a class="problem-link${read ? ' read' : ''}" data-action="section" data-chapter="${ch.id}" data-id="${s.id}">
                <span class="section-icon" title="${s.type || 'concept'}">${sectionIcon(s.type)}</span>
                ${escapeHtml(s.title)}
              </a>
            </li>`;
          }).join('')}
        </ul>
      </div>`;
  }).join('');
}

function renderWelcome() {
  categoryCards.innerHTML = chapters.map(ch => {
    const mins = ch.sections.reduce((n, s) => n + estimateReadTime(s.markdown), 0);
    return `
    <div class="category-card" data-action="chapter" data-id="${ch.id}">
      <div class="card-top">${priorityBadge(ch.priority)} <span class="read-time">~${mins} min</span></div>
      <h3>${escapeHtml(ch.title.replace(/^\d+\.\s*/, ''))}</h3>
      <p>${escapeHtml(ch.description || `${ch.sections.length} sections`)}</p>
      <div class="card-meta">${ch.sections.length} sections</div>
    </div>`;
  }).join('');
}

function renderLearningPath() {
  const phases = ['Pitch', 'Architecture', 'Data', 'API & Auth', 'Cloud', 'Interview'];
  learningPathEl.innerHTML = `
    <h3 class="section-label">Recommended learning path</h3>
    <div class="path-steps">
      ${phases.map((phase, i) => `
        <div class="path-step">
          <div class="path-num">${i + 1}</div>
          <div class="path-label">${phase}</div>
        </div>
      `).join('<div class="path-arrow">→</div>')}
    </div>`;
}

function buildToc(sections) {
  return `<nav class="page-toc"><div class="toc-title">On this page</div><ul>` +
    sections.map(s => `<li><a href="#" data-action="section" data-chapter="" data-id="${s.id}" class="toc-link">${escapeHtml(s.title)}</a></li>`).join('') +
    `</ul></nav>`;
}

function setActive(chapterId, sectionId = null) {
  document.querySelectorAll('.category-title').forEach(el => {
    el.classList.toggle('active', el.dataset.id === chapterId && !sectionId);
  });
  document.querySelectorAll('.problem-link').forEach(el => {
    el.classList.toggle('active', el.dataset.chapter === chapterId && el.dataset.id === sectionId);
  });
}

function showChapter(chapterId) {
  const ch = findChapter(chapterId);
  if (!ch) return;

  welcome.classList.add('hidden');
  content.classList.remove('hidden');
  setActive(chapterId);
  location.hash = chapterId;

  const mins = ch.sections.reduce((n, s) => n + estimateReadTime(s.markdown), 0);
  const body = ch.sections.map(s => `
    <section class="md-section" id="sec-${s.id}">
      <div class="section-head">
        <h3>${sectionIcon(s.type)} ${escapeHtml(s.title)}</h3>
        <span class="section-meta">${estimateReadTime(s.markdown)} min · ${s.type || 'concept'}</span>
      </div>
      <div class="md-body">${renderMarkdown(s.markdown)}</div>
    </section>
  `).join('');

  content.innerHTML = `
    <div class="content-layout">
      <div class="content-main">
        <div class="content-header">
          <div class="breadcrumb"><span data-action="home">Home</span> / ${escapeHtml(ch.title)}</div>
          <h2>${escapeHtml(ch.title)}</h2>
          ${ch.description ? `<p class="chapter-desc">${escapeHtml(ch.description)}</p>` : ''}
          <div class="header-meta">${priorityBadge(ch.priority)} <span>~${mins} min read</span> <span>${ch.sections.length} sections</span></div>
        </div>
        <div class="article">${body}</div>
      </div>
      <aside class="content-toc">${buildToc(ch.sections).replace(/data-chapter=""/g, `data-chapter="${chapterId}"`)}</aside>
    </div>`;

  content.querySelectorAll('.toc-link').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const id = link.dataset.id;
      document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function showSection(chapterId, sectionId) {
  const ch = findChapter(chapterId);
  const sec = findSection(chapterId, sectionId);
  if (!ch || !sec) return;

  markRead(chapterId, sectionId);
  location.hash = `${chapterId}/${sectionId}`;
  welcome.classList.add('hidden');
  content.classList.remove('hidden');
  setActive(chapterId, sectionId);

  const navSections = ch.sections;
  const idx = navSections.findIndex(s => s.id === sectionId);
  const prev = navSections[idx - 1];
  const next = navSections[idx + 1];

  content.innerHTML = `
    <div class="content-layout single">
      <div class="content-main">
        <div class="content-header">
          <div class="breadcrumb">
            <span data-action="home">Home</span> /
            <span data-action="chapter" data-id="${ch.id}">${escapeHtml(ch.title)}</span> /
            ${escapeHtml(sec.title)}
          </div>
          <h2>${escapeHtml(sec.title)}</h2>
          <div class="header-meta">${priorityBadge(ch.priority)} <span>${sectionIcon(sec.type)} ${sec.type || 'concept'}</span> <span>${estimateReadTime(sec.markdown)} min read</span></div>
        </div>
        <div class="article">${renderMarkdown(sec.markdown)}</div>
        <div class="section-nav">
          ${prev ? `<button class="nav-btn" data-action="section" data-chapter="${chapterId}" data-id="${prev.id}">← ${escapeHtml(prev.title)}</button>` : '<span></span>'}
          ${next ? `<button class="nav-btn nav-btn-next" data-action="section" data-chapter="${chapterId}" data-id="${next.id}">${escapeHtml(next.title)} →</button>` : ''}
        </div>
      </div>
    </div>`;

  renderSidebar(searchInput.value);
}

function showHome() {
  welcome.classList.remove('hidden');
  content.classList.add('hidden');
  content.innerHTML = '';
  document.querySelectorAll('.category-title, .problem-link').forEach(el => el.classList.remove('active'));
}

function handleClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;

  const action = el.dataset.action;
  if (action === 'toggle') {
    const id = el.dataset.id;
    collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
    applyCollapse();
    return;
  }
  if (action === 'home') showHome();
  else if (action === 'chapter') showChapter(el.dataset.id);
  else if (action === 'section') showSection(el.dataset.chapter, el.dataset.id);
}

nav.addEventListener('click', handleClick);
content.addEventListener('click', handleClick);
categoryCards.addEventListener('click', handleClick);
expandAllBtn.addEventListener('click', () => { collapsed.clear(); applyCollapse(); });
collapseAllBtn.addEventListener('click', () => { collapsed.clear(); chapters.forEach(c => collapsed.add(c.id)); applyCollapse(); });
searchInput.addEventListener('input', e => renderSidebar(e.target.value));

renderSidebar();
renderWelcome();
renderLearningPath();
updateProgressUI();

const hash = location.hash.slice(1);
if (hash.includes('/')) {
  const [ch, sec] = hash.split('/');
  if (findChapter(ch)) showSection(ch, sec);
} else if (hash && findChapter(hash)) {
  showChapter(hash);
}

window.addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (!h) { showHome(); return; }
  if (h.includes('/')) {
    const [ch, sec] = h.split('/');
    showSection(ch, sec);
  } else {
    showChapter(h);
  }
});
