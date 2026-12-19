// PDF export: rasterises each block of a report or dashboard with html2canvas and lays the blocks out on A4 pages with
// jsPDF, breaking pages between blocks (tall blocks are sliced). Libraries are vendored and loaded on first use.
let libs = null;
let libsPromise = null;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`PDF export could not load ${src}. Check that the app's vendor assets are installed.`));
    document.head.appendChild(script);
  });
}
export async function pdfLibs() {
  if (libs) return libs;
  if (!libsPromise) {
    libsPromise = (async () => {
      // Vendored libs are shipped in public/vendor (app root when installed in DHIS2).
      const base = 'vendor/';
      if (!window.html2canvas) await loadScript(base + 'html2canvas.min.js');
      if (!window.jspdf) await loadScript(base + 'jspdf.umd.min.js');
      if (typeof window.html2canvas !== 'function' || typeof window.jspdf?.jsPDF !== 'function') {
        throw new Error('PDF export could not initialize its vendor libraries. Reload the app or contact the administrator.');
      }
      libs = { html2canvas: window.html2canvas, jsPDF: window.jspdf.jsPDF };
      return libs;
    })().catch((error) => {
      libsPromise = null;
      throw error;
    });
  }
  return libsPromise;
}

export async function blocksToPdf(blocks, filename, { title = '', landscape = false, footer = '' } = {}) {
  blocks = Array.from(blocks || []);
  if (!blocks.some((block) => block && (!block.classList || !block.classList.contains('page-break')) && block.offsetHeight)) {
    throw new Error('PDF export has no visible report content. No file was created.');
  }
  const { html2canvas, jsPDF } = await pdfLibs();
  const pdf = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
  const PW = pdf.internal.pageSize.getWidth(), PH = pdf.internal.pageSize.getHeight(); const M = 12, TOP = 14, BOT = 12; const W = PW - 2 * M, AVAIL = PH - TOP - BOT;
  // Render every block first so headings can be kept with the block that follows them.
  const items = [];
  for (const b of blocks) {
    if (!b) continue;
    if (b.classList && b.classList.contains('page-break')) { items.push({ brk: true }); continue; }
    if (!b.offsetHeight) continue;
    const canvas = await html2canvas(b, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true, windowWidth: Math.max(document.documentElement.clientWidth, 1100) });
    items.push({ canvas, hmm: canvas.height * (W / canvas.width), heading: /^H[1-4]$/.test(b.tagName) });
  }
  let y = TOP; let first = true;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.brk) { pdf.addPage(); y = TOP; first = true; continue; }
    const { canvas, hmm } = it;
    const next = items[i + 1] && !items[i + 1].brk ? Math.min(items[i + 1].hmm, AVAIL * 0.5) : 0;
    if (hmm <= AVAIL) {
      if (!first && (y + hmm > PH - BOT || (it.heading && y + hmm + next > PH - BOT))) { pdf.addPage(); y = TOP; }
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', M, y, W, hmm, undefined, 'FAST'); y += hmm + 3;
    } else { // slice
      const pxPerMm = canvas.width / W; let sy = 0;
      while (sy < canvas.height) {
        const room = (PH - BOT - y); if (room < 30) { pdf.addPage(); y = TOP; continue; }
        const sh = Math.min(canvas.height - sy, Math.floor(room * pxPerMm));
        const part = document.createElement('canvas'); part.width = canvas.width; part.height = sh; part.getContext('2d').drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);
        pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', M, y, W, sh / pxPerMm, undefined, 'FAST'); sy += sh; y += sh / pxPerMm + 3;
        if (sy < canvas.height) { pdf.addPage(); y = TOP; }
      }
    }
    first = false;
  }
  const n = pdf.getNumberOfPages(); const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  for (let i = 1; i <= n; i++) {
    pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(120, 144, 156);
    if (title) pdf.text(String(title).slice(0, 110), M, 8);
    pdf.text(`${footer || title} · ${stamp} · ${i}/${n}`, PW / 2, PH - 5, { align: 'center' });
  }
  pdf.save(filename);
}

// Dashboards: each direct child (filters excluded) is a block.
export async function elementToPdf(el, filename, opts = {}) {
  const blocks = [...el.children].filter(c => !c.classList.contains('filters')).flatMap(c => c.classList.contains('grid2') || c.classList.contains('kpis') ? [c] : [c]);
  document.body.classList.add('pdf-capture');
  try { await blocksToPdf(blocks, filename, { landscape: true, ...opts }); } finally { document.body.classList.remove('pdf-capture'); }
}
