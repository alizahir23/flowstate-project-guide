export function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineFormat(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return s;
}

function parseTableRow(line) {
  return line.split('|').slice(1, -1).map(c => c.trim());
}

function isTableSep(line) {
  return /^\|?[\s\-:|]+\|?$/.test(line.trim());
}

function renderCallout(type, body) {
  const labels = {
    tip: '💡 Key takeaway',
    warning: '⚠️ Common mistake',
    interview: '🎤 Interview tip',
    mental: '🧠 Mental model',
    example: '📝 Example',
  };
  return `<div class="callout callout-${type}"><div class="callout-label">${labels[type] || type}</div><div class="callout-body">${renderMarkdown(body.trim())}</div></div>`;
}

function renderQA(lines) {
  let html = '<div class="qa-block">';
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('**Q:') || line.startsWith('**Q1:') || line.startsWith('**Q2:')) {
      html += `<div class="qa-item"><div class="qa-q">${inlineFormat(line.replace(/^\*\*|\*\*$/g, ''))}</div>`;
      i++;
      const answer = [];
      while (i < lines.length && !lines[i].startsWith('**Q') && lines[i].trim() !== '---') {
        if (lines[i].startsWith('**Follow-up:**')) {
          html += `<div class="qa-a">${renderMarkdown(answer.join('\n'))}</div><div class="qa-followup">${inlineFormat(lines[i].replace(/\*\*/g, ''))}</div></div>`;
          answer.length = 0;
          i++;
          continue;
        }
        if (lines[i].startsWith('**A:') || lines[i].startsWith('**A1:')) {
          answer.push(lines[i].replace(/^\*\*A\d?:\*\*\s*/, ''));
        } else {
          answer.push(lines[i]);
        }
        i++;
      }
      if (answer.length) {
        html += `<div class="qa-a">${renderMarkdown(answer.join('\n').replace(/^\*\*A:\*\*\s*/, ''))}</div></div>`;
      }
      continue;
    }
    i++;
  }
  html += '</div>';
  return html;
}

export function renderMarkdown(md) {
  if (!md) return '';
  const lines = md.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Callout blocks :::type ... :::
    if (line.startsWith(':::')) {
      const type = line.slice(3).trim() || 'tip';
      const body = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(':::')) {
        body.push(lines[i]);
        i++;
      }
      i++;
      out.push(renderCallout(type, body.join('\n')));
      continue;
    }

    // Q&A clusters starting with **Q:
    if (line.startsWith('**Q:') || line.startsWith('**Q1:')) {
      const qaLines = [];
      while (i < lines.length && (lines[i].startsWith('**Q') || lines[i].startsWith('**A') || lines[i].startsWith('**Follow-up') || (lines[i].trim() && !lines[i].startsWith('##') && !lines[i].startsWith(':::')))) {
        if (lines[i].trim() === '---') break;
        if (lines[i].startsWith('##') || lines[i].startsWith(':::')) break;
        qaLines.push(lines[i]);
        i++;
      }
      out.push(renderQA(qaLines));
      continue;
    }

    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const code = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        code.push(lines[i]);
        i++;
      }
      const langClass = lang ? ` language-${lang}` : '';
      out.push(`<div class="code-wrap"><div class="code-lang">${escapeHtml(lang || 'code')}</div><pre class="code-block${langClass}"><code>${escapeHtml(code.join('\n'))}</code></pre></div>`);
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      const id = line.slice(4).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      out.push(`<h4 id="${id}">${inlineFormat(line.slice(4))}</h4>`);
      i++;
      continue;
    }

    if (line.startsWith('#### ')) {
      out.push(`<h5>${inlineFormat(line.slice(5))}</h5>`);
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      const quote = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        quote.push(lines[i].slice(2));
        i++;
      }
      const text = quote.join(' ');
      if (text.includes('Mental model') || text.includes('60-second')) {
        out.push(`<div class="callout callout-mental"><div class="callout-body">${inlineFormat(text)}</div></div>`);
      } else {
        out.push(`<blockquote>${inlineFormat(text)}</blockquote>`);
      }
      continue;
    }

    if (line.startsWith('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const headers = parseTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      out.push('<div class="table-wrap"><table><thead><tr>' +
        headers.map(h => `<th>${inlineFormat(h)}</th>`).join('') +
        '</tr></thead><tbody>' +
        rows.map(r => '<tr>' + r.map(c => `<td>${inlineFormat(c)}</td>`).join('') + '</tr>').join('') +
        '</tbody></table></div>');
      continue;
    }

    if (/^[-*] /.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*] /.test(lines[i])) {
        items.push(lines[i].slice(2));
        i++;
      }
      out.push('<ul>' + items.map(it => `<li>${inlineFormat(it)}</li>`).join('') + '</ul>');
      continue;
    }

    if (/^\d+\. /.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\. /, ''));
        i++;
      }
      out.push('<ol>' + items.map(it => `<li>${inlineFormat(it)}</li>`).join('') + '</ol>');
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      out.push('<hr>');
      i++;
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    const para = [line];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !lines[i].startsWith('#') &&
           !lines[i].startsWith('```') && !lines[i].startsWith('|') &&
           !lines[i].startsWith('> ') && !lines[i].startsWith(':::') &&
           !lines[i].startsWith('**Q') && !/^[-*] /.test(lines[i]) && !/^\d+\. /.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    out.push(`<p>${inlineFormat(para.join(' '))}</p>`);
  }

  return out.join('\n');
}

export function estimateReadTime(markdown) {
  const words = markdown.split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}
