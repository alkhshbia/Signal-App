// Rich text (HTML) editor for email templates and messages: formatting toolbar, links, images (URL or upload, resized and
// embedded), HTML source view. Output is sanitised to a safe subset of HTML.
import { h, toast } from '../ui.js';
import { t } from '../i18n.js';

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
async function resizeImage(file, maxW = 720) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sc = Math.min(1, maxW / img.naturalWidth); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { src: c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82), w: c.width };
  } finally { URL.revokeObjectURL(url); }
}

// Returns a wrapper element with .getHtml(), .setHtml(), .getText(); `name` is set on a hidden input for formValues().
export function richEditor(name, value = '', { placeholders = [], minHeight = 220 } = {}) {
  const hidden = h('input', { type: 'hidden', name });
  const area = h('div', { class: 'rte-area', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', style: { minHeight: minHeight + 'px' } });
  const src = h('textarea', { class: 'rte-src mono', rows: 10, hidden: true });
  const set = (html) => { area.innerHTML = sanitizeHtml(isHtml(html) ? html : textToHtml(html)); sync(); };
  const sync = () => { hidden.value = sanitizeHtml(src.hidden ? area.innerHTML : src.value); };
  const cmd = (c, v) => { area.focus(); document.execCommand(c, false, v); sync(); };
  const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = fileIn.files[0]; if (!f) return; if (f.size > 5e6) { toast(t('imageTooLarge'), 'error'); return; } const r = await resizeImage(f); cmd('insertHTML', `<img src="${r.src}" alt="${f.name.replace(/"/g, '')}" style="max-width: 100%" width="${r.w}">`); toast(t('imageEmbeddedNote'), 'warn', 8000); fileIn.value = ''; } });
  const btn = (label, title, fn) => h('button', { type: 'button', class: 'rte-btn', title, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
  const colorIn = h('input', { type: 'color', class: 'rte-color', value: '#c62828', title: t('textColor'), onchange: () => cmd('foreColor', colorIn.value) });
  const phSel = placeholders.length ? h('select', { class: 'rte-ph', onchange: (e) => { if (e.target.value) { cmd('insertText', `{{${e.target.value}}}`); e.target.value = ''; } } }, h('option', { value: '' }, t('insertPlaceholder')), placeholders.map(p => h('option', { value: p }, `{{${p}}}`))) : null;
  const toolbar = h('div', { class: 'rte-toolbar' },
    btn('B', t('bold'), () => cmd('bold')), btn(h('i', null, 'I'), t('italic'), () => cmd('italic')), btn(h('u', null, 'U'), t('underline'), () => cmd('underline')),
    btn('H2', t('heading'), () => cmd('formatBlock', '<h2>')), btn('H3', t('subheading'), () => cmd('formatBlock', '<h3>')), btn('¶', t('paragraph'), () => cmd('formatBlock', '<p>')),
    btn('• ' + t('list'), t('bulletList'), () => cmd('insertUnorderedList')), btn('1.', t('numberedList'), () => cmd('insertOrderedList')), colorIn,
    btn('🔗', t('link'), () => { const u = prompt(t('linkUrl'), 'https://'); if (u && /^(https?:|mailto:)/i.test(u)) cmd('createLink', u); }),
    btn('🖼 URL', t('imageUrl'), () => { const u = prompt(t('imageUrlPrompt'), 'https://'); if (u && /^https?:/i.test(u)) cmd('insertHTML', `<img src="${u.replace(/"/g, '')}" alt="" style="max-width: 100%">`); }),
    btn('🖼 ⬆', t('imageUpload'), () => fileIn.click()), btn('⌫', t('clearFormat'), () => cmd('removeFormat')), phSel,
    btn('</>', t('htmlSource'), () => { if (src.hidden) { src.value = area.innerHTML; src.hidden = false; area.hidden = true; } else { area.innerHTML = sanitizeHtml(src.value); src.hidden = true; area.hidden = false; } sync(); }));
  area.addEventListener('input', sync); src.addEventListener('input', sync);
  area.addEventListener('paste', (e) => { const html = e.clipboardData.getData('text/html'); if (html) { e.preventDefault(); document.execCommand('insertHTML', false, sanitizeHtml(html)); sync(); } });
  const wrap = h('div', { class: 'rte' }, toolbar, area, src, hidden, fileIn);
  wrap.getHtml = () => { sync(); return hidden.value; }; wrap.setHtml = set; wrap.getText = () => htmlToText(wrap.getHtml()); wrap.input = area;
  set(value);
  return wrap;
}

// Email-safe wrapper with inline styles.
export function emailHtml(bodyHtml, { title = '', footer = '' } = {}) {
  return `<div style="max-width: 680px; font-size: 14px; color: #263238">${title ? `<div style="background-color: #1f3a60; color: #ffffff; padding: 12px 16px; font-weight: bold">${title}</div>` : ''}<div style="padding: 12px 16px; border: 1px solid #cfd8dc">${bodyHtml}</div>${footer ? `<div style="color: #78909c; font-size: 12px; padding: 8px 16px">${footer}</div>` : ''}</div>`;
}
