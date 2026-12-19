// Pure rich-text helpers (sanitize, convert, email wrapper). No editor UI.
const ALLOWED = { P: [], BR: [], B: [], STRONG: [], I: [], EM: [], U: [], H1: [], H2: [], H3: [], H4: [], UL: [], OL: [], LI: [], A: ['href', 'title', 'target'], IMG: ['src', 'alt', 'width', 'height', 'style'], SPAN: ['style'], DIV: ['style'], TABLE: ['style', 'border', 'cellpadding', 'cellspacing', 'width'], THEAD: [], TBODY: [], TR: [], TD: ['style', 'colspan', 'width'], TH: ['style', 'colspan'], BLOCKQUOTE: [], HR: [], FONT: ['color'], SMALL: [] };
const SAFE_STYLE = /^(color|background-color|font-weight|font-style|text-align|text-decoration|font-size|width|max-width|height|border|border-collapse|padding|margin)\s*:/i;
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) continue;
      if (ch.nodeType !== 1) { ch.remove(); continue; }
      const tag = ch.tagName; const allow = ALLOWED[tag];
      if (!allow) { if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'SVG', 'MATH'].includes(tag)) { ch.remove(); continue; } walk(ch); ch.replaceWith(...ch.childNodes); continue; }
      for (const at of [...ch.attributes]) {
        const n = at.name.toLowerCase(); let v = at.value;
        if (!allow.includes(n)) { ch.removeAttribute(at.name); continue; }
        if (n === 'href' && !/^(https?:|mailto:|#)/i.test(v.trim())) ch.removeAttribute(at.name);
        if (n === 'src' && !/^(https?:|data:image\/(png|jpe?g|gif|webp);base64,)/i.test(v.trim())) ch.removeAttribute(at.name);
        if (n === 'style') { v = v.split(';').map(x => x.trim()).filter(x => SAFE_STYLE.test(x) && !/url\(|expression/i.test(x)).join('; '); if (v) ch.setAttribute('style', v); else ch.removeAttribute('style'); }
      }
      if (tag === 'A') { ch.setAttribute('target', '_blank'); ch.setAttribute('rel', 'noopener noreferrer'); }
      walk(ch);
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
export const isHtml = (s) => /<\/?(p|br|b|strong|i|em|u|h[1-4]|ul|ol|li|a|img|div|span|table)\b/i.test(String(s || ''));
export function textToHtml(s) { const esc = String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); return esc.split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join(''); }
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(`<body>${String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-4]|li|tr)>/gi, '\n')}</body>`, 'text/html');
  doc.querySelectorAll('a').forEach(a => { const href = a.getAttribute('href'); if (href && href !== a.textContent) a.textContent = `${a.textContent} (${href})`; });
  doc.querySelectorAll('img').forEach(i => i.replaceWith(`[${i.getAttribute('alt') || 'image'}]`));
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function emailHtml(bodyHtml, { title = '', footer = '' } = {}) {
  const safeTitle = title ? escHtml(title) : '';
  const safeFooter = footer ? escHtml(footer) : '';
  return `<div style="max-width: 680px; font-size: 14px; color: #263238">${safeTitle ? `<div style="background-color: #1f3a60; color: #ffffff; padding: 12px 16px; font-weight: bold">${safeTitle}</div>` : ''}<div style="padding: 12px 16px; border: 1px solid #cfd8dc">${bodyHtml}</div>${safeFooter ? `<div style="color: #78909c; font-size: 12px; padding: 8px 16px">${safeFooter}</div>` : ''}</div>`;
}

