import assert from 'node:assert/strict';
import test from 'node:test';

test('PDF export loads vendor libraries once, rejects empty output and saves JPEG pages', async () => {
  const appendedScripts = [];
  const saved = [];
  const images = [];
  const renderedBlocks = [];
  const pageTexts = [];
  let pageCount = 1;
  let failPdfLibraryOnce = true;
  globalThis.window = {};
  globalThis.document = {
    documentElement: { clientWidth: 1200 },
    head: {
      appendChild(script) {
        appendedScripts.push(script.src);
        queueMicrotask(() => {
          if (script.src.endsWith('html2canvas.min.js')) {
            window.html2canvas = async (block, options) => {
              renderedBlocks.push({ block, options });
              return {
                width: 100,
                height: block.canvasHeight,
                toDataURL: (type) => `data:${type};base64,${block.dataset?.fixture || block.lang || 'synthetic'}`,
              };
            };
            script.onload();
          } else {
            if (failPdfLibraryOnce) {
              failPdfLibraryOnce = false;
              script.onerror();
              return;
            }
            window.jspdf = { jsPDF: FakePdf };
            script.onload();
          }
        });
      },
    },
    createElement(name) {
      if (name === 'script') {
        return { set src(value) { this._src = value; }, get src() { return this._src; } };
      }
      if (name === 'canvas') {
        return {
          width: 100,
          height: 0,
          getContext: () => ({ drawImage() {} }),
          toDataURL: (type) => `data:${type};base64,synthetic-slice`,
        };
      }
      throw new Error(`Unexpected element ${name}`);
    },
  };
  class FakePdf {
    constructor() { this.internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } }; }
    addPage() { pageCount += 1; }
    addImage(data, type, x, y, width, height) { images.push({ data, type, page: pageCount, x, y, width, height }); }
    getNumberOfPages() { return pageCount; }
    setPage() {}
    setFontSize() {}
    setTextColor() {}
    text(value) { pageTexts.push({ value, page: pageCount }); }
    save(filename) { saved.push(filename); }
  }

  const { pdfLibs, blocksToPdf } = await import('./pdf.js');
  await assert.rejects(blocksToPdf([], 'empty.pdf'), /no visible report content/i);
  await assert.rejects(pdfLibs(), /could not load vendor\/jspdf/i);
  const [first, second] = await Promise.all([pdfLibs(), pdfLibs()]);
  assert.equal(first, second);
  assert.deepEqual(appendedScripts, [
    'vendor/html2canvas.min.js',
    'vendor/jspdf.umd.min.js',
    'vendor/jspdf.umd.min.js',
  ]);

  const english = { offsetHeight: 20, canvasHeight: 80, tagName: 'H1', lang: 'en', textContent: 'English report '.repeat(120) };
  const french = { offsetHeight: 20, canvasHeight: 80, tagName: 'P', lang: 'fr', textContent: 'Rapport français '.repeat(120) };
  const arabic = { offsetHeight: 20, canvasHeight: 80, tagName: 'P', lang: 'ar', dir: 'rtl', textContent: 'تقرير باللغة العربية '.repeat(120) };
  const pageBreak = { classList: { contains: (name) => name === 'page-break' } };
  const map = { offsetHeight: 320, canvasHeight: 100, tagName: 'DIV', dataset: { fixture: 'map' } };
  const tallBlock = { offsetHeight: 2000, canvasHeight: 1800, tagName: 'DIV', textContent: 'Oversized synthetic chart' };
  await blocksToPdf([english, french, arabic, pageBreak, map, tallBlock], 'report.pdf', { title: 'Synthetic report' });
  assert.deepEqual(saved, ['report.pdf']);
  assert.ok(pageCount > 1);
  assert.ok(images.length > 1);
  assert.ok(images.every(({ type, data }) => type === 'JPEG' && data.startsWith('data:image/jpeg;')));
  assert.deepEqual(renderedBlocks.map(({ block }) => block.lang).filter(Boolean), ['en', 'fr', 'ar']);
  assert.ok(renderedBlocks.some(({ block }) => block.dataset?.fixture === 'map'));
  assert.ok(renderedBlocks.every(({ options }) => options.useCORS === true));
  const arabicPage = images.find(({ data }) => data.includes('ar'))?.page;
  const mapPage = images.find(({ data }) => data.includes('map'))?.page;
  assert.ok(mapPage > arabicPage, 'explicit page break starts map block on a new page');
  assert.ok(images.some(({ data }) => data.includes('en') || data.includes('fr') || data.includes('ar')));
  assert.ok(images.some(({ height }) => height < 200), 'oversized content is sliced to fit page bounds');
  assert.ok(pageTexts.some(({ value }) => value.includes('Synthetic report')));
  assert.ok(pageTexts.some(({ value }) => value.includes(`${pageCount}/${pageCount}`)));
});

test('PDF export reports a missing rasterizer asset and retries the failed load', async () => {
  const attempted = [];
  globalThis.window = {};
  globalThis.document = {
    head: {
      appendChild(script) {
        attempted.push(script.src);
        queueMicrotask(() => script.onerror());
      },
    },
    createElement(name) {
      if (name !== 'script') {throw new Error(`Unexpected element ${name}`);}
      return { set src(value) { this._src = value; }, get src() { return this._src; } };
    },
  };

  const { pdfLibs } = await import('./pdf.js?missing-rasterizer');
  await assert.rejects(pdfLibs(), /could not load vendor\/html2canvas\.min\.js/);
  await assert.rejects(pdfLibs(), /could not load vendor\/html2canvas\.min\.js/);
  assert.deepEqual(attempted, ['vendor/html2canvas.min.js', 'vendor/html2canvas.min.js']);
});
