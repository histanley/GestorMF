import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const SAFE_BREAK_SELECTOR = [
  '.rc-contract-header',
  '.rc-doc-header-official',
  '.rc-title-banner',
  '.rc-title-bar',
  '.rc-parties-grid',
  '.rc-dates-bar',
  '.rc-schedule-strip',
  '.rc-items-section-title',
  '.mpr-doc-section-title',
  'tr',
  '.rc-financial-summary',
  '.rc-clauses-box',
  '.rc-terms-box',
  '.rc-signatures-grid-v2',
].join(', ');

const OVERLAY_EXPAND_CSS = `
  .modal-overlay,
  .rental-contract-overlay,
  .official-statement-overlay {
    position: static !important;
    inset: auto !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    display: block !important;
    padding: 0 !important;
  }
  .rental-contract-modal,
  .official-statement-modal {
    position: static !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    transform: none !important;
    animation: none !important;
  }
  .rc-document-sheet {
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
  }
  .no-print {
    display: none !important;
  }
`;

async function waitForImages(element, timeoutMs = 3000) {
  const images = Array.from(element.querySelectorAll('img'));
  const imgPromises = images.map((img) => {
    if (img.complete) return Promise.resolve();
    return new Promise((resolve) => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    });
  });

  if (imgPromises.length > 0) {
    await Promise.race([
      Promise.all(imgPromises),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }
  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    await document.fonts.ready;
  }
}

function nextAnimationFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function collectSafeBreakOffsetsCss(element) {
  const sheetRect = element.getBoundingClientRect();
  const baseTop = sheetRect.top - element.scrollTop;
  const offsets = new Set();

  element.querySelectorAll(SAFE_BREAK_SELECTOR).forEach((node) => {
    const rect = node.getBoundingClientRect();
    const bottom = rect.bottom - baseTop;
    if (bottom > 0) {
      offsets.add(Math.round(bottom));
    }
  });

  return Array.from(offsets).sort((a, b) => a - b);
}

/**
 * Captura integralmente uma folha de documento (.rc-document-sheet), mesmo dentro de
 * modais com scroll interno, e exporta como PDF A4 multipágina sem cortar linhas ao meio.
 */
export async function exportSheetToMultiPagePdf(element, filename) {
  if (!element) {
    throw new Error('Elemento do documento não encontrado para exportação.');
  }

  await waitForImages(element);

  const prevScrollTop = element.scrollTop;
  element.scrollTop = 0;

  try {
    const fullWidth = element.clientWidth || element.scrollWidth;
    const fullHeight = Math.max(element.scrollHeight, element.offsetHeight);
    const scale = fullHeight > 5000 ? 1.6 : 2;
    const safeBreaksCss = collectSafeBreakOffsetsCss(element);

    const canvas = await html2canvas(element, {
      scale,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: '#ffffff',
      width: fullWidth,
      height: fullHeight,
      windowWidth: Math.max(document.documentElement.clientWidth, fullWidth + 40),
      windowHeight: fullHeight + 120,
      scrollX: 0,
      scrollY: 0,
      onclone: (clonedDoc, clonedElement) => {
        const styleEl = clonedDoc.createElement('style');
        styleEl.textContent = OVERLAY_EXPAND_CSS;
        clonedDoc.head.appendChild(styleEl);

        clonedDoc.documentElement.style.height = 'auto';
        clonedDoc.documentElement.style.overflow = 'visible';
        clonedDoc.body.style.height = 'auto';
        clonedDoc.body.style.overflow = 'visible';

        if (clonedElement) {
          clonedElement.style.boxSizing = 'border-box';
          clonedElement.style.width = `${fullWidth}px`;
          clonedElement.style.height = 'auto';
          clonedElement.style.maxHeight = 'none';
          clonedElement.style.overflow = 'visible';
        }
      },
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const mmPerCanvasPx = pageWidthMm / canvas.width;
    const canvasPxPerCssPx = canvas.height / fullHeight;
    const safeBreaksCanvasPx = safeBreaksCss
      .map((y) => Math.floor(y * canvasPxPerCssPx))
      .filter((y) => y > 0 && y < canvas.height);

    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvas.width;
    const pageCtx = pageCanvas.getContext('2d');

    let cursorY = 0;
    let pageIndex = 0;

    while (cursorY < canvas.height) {
      const topMarginMm = pageIndex === 0 ? 0 : 6;
      const bottomMarginMm = 6;
      const usableHeightMm = pageHeightMm - topMarginMm - bottomMarginMm;
      const maxSlicePx = Math.max(100, Math.floor(usableHeightMm / mmPerCanvasPx));

      let nextY = canvas.height;
      if (cursorY + maxSlicePx < canvas.height) {
        const minAcceptY = cursorY + Math.floor(maxSlicePx * 0.45);
        const maxAcceptY = cursorY + maxSlicePx;
        let chosenBreak = null;
        for (let i = safeBreaksCanvasPx.length - 1; i >= 0; i -= 1) {
          const candidate = safeBreaksCanvasPx[i];
          if (candidate <= maxAcceptY && candidate >= minAcceptY) {
            chosenBreak = candidate;
            break;
          }
        }
        nextY = chosenBreak ?? maxAcceptY;
      }

      const sliceHeightPx = Math.max(1, nextY - cursorY);
      pageCanvas.height = sliceHeightPx;
      if (pageCtx) {
        pageCtx.fillStyle = '#ffffff';
        pageCtx.fillRect(0, 0, pageCanvas.width, sliceHeightPx);
        pageCtx.drawImage(
          canvas,
          0,
          cursorY,
          canvas.width,
          sliceHeightPx,
          0,
          0,
          canvas.width,
          sliceHeightPx
        );
      }

      const pageImgData = pageCanvas.toDataURL('image/jpeg', 0.96);
      const sliceHeightMm = sliceHeightPx * mmPerCanvasPx;

      if (pageIndex > 0) {
        pdf.addPage();
      }
      pdf.addImage(pageImgData, 'JPEG', 0, topMarginMm, pageWidthMm, sliceHeightMm);

      cursorY = nextY;
      pageIndex += 1;
    }

    pdf.save(filename);
    return pageIndex;
  } finally {
    element.scrollTop = prevScrollTop;
  }
}

/**
 * Prepara e dispara a impressão nativa A4 retrato para modais de extrato oficial
 * renderizados via portal no document.body (.official-statement-overlay).
 */
export async function printOfficialSheet(element) {
  if (!element) return;

  await waitForImages(element);

  const prevScrollTop = element.scrollTop;
  element.scrollTop = 0;

  let cleaned = false;
  let fallbackTimer = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    document.body.classList.remove('printing-rental-contract');
    document.body.classList.remove('printing-official-statement');
    element.scrollTop = prevScrollTop;
  };

  document.body.classList.add('printing-official-statement');
  window.addEventListener('afterprint', cleanup, { once: true });
  fallbackTimer = setTimeout(cleanup, 60000);

  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });

  try {
    window.print();
  } catch (err) {
    cleanup();
    throw err;
  }
}

function collectAtomicBlocks(clone, maxSlicePx) {
  const cloneRect = clone.getBoundingClientRect();
  const blocks = [];

  const selectors = [
    'table thead tr',
    'table tbody tr',
    '.rc-doc-header-official',
    '.rc-title-bar',
    '.rc-parties-grid',
    '.rc-schedule-strip',
    '.rc-terms-box',
    '.rc-signatures-grid-v2',
    '.mpr-doc-section-title',
  ];

  const seen = new Set();
  const register = (el) => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    const r = el.getBoundingClientRect();
    const top = Math.max(0, r.top - cloneRect.top);
    const bottom = Math.max(top, r.bottom - cloneRect.top);
    const height = bottom - top;
    if (height > 0 && height <= maxSlicePx * 0.85) {
      blocks.push({ top, bottom, height });
    }
  };

  clone.querySelectorAll(selectors.join(', ')).forEach(register);

  Array.from(clone.children).forEach((child) => {
    if (child.tagName !== 'DIV') return;
    if (
      child.classList.contains('rc-items-section') ||
      child.classList.contains('mpr-doc-section') ||
      child.querySelector('.rc-items-table')
    ) {
      return;
    }
    register(child);
  });

  return blocks;
}

function computePageSlices(totalHeightPx, firstPageMaxPx, nextPageMaxPx, blocks) {
  const slices = [];
  let currentY = 0;

  while (currentY < totalHeightPx - 1) {
    const isFirst = slices.length === 0;
    const maxSlicePx = isFirst ? firstPageMaxPx : nextPageMaxPx;
    const idealCut = currentY + maxSlicePx;

    if (idealCut >= totalHeightPx) {
      slices.push({ startPx: currentY, endPx: totalHeightPx });
      break;
    }

    let cutY = idealCut;
    let earliestTop = Infinity;

    for (const b of blocks) {
      if (b.top < idealCut && b.bottom > idealCut) {
        if (b.top < earliestTop) {
          earliestTop = b.top;
        }
      }
    }

    if (Number.isFinite(earliestTop)) {
      const safeCut = Math.floor(earliestTop) - 4;
      if (safeCut > currentY + maxSlicePx * 0.25) {
        cutY = safeCut;
      }
    }

    if (cutY <= currentY) {
      cutY = idealCut;
    }

    slices.push({ startPx: currentY, endPx: cutY });
    currentY = cutY;
  }

  return slices;
}

/**
 * Exporta um elemento de documento A4 (Proposta, Ordem de Serviço, Relatório ou Contrato)
 * capturando 100% do conteúdo sem cortes de scroll/overflow e paginando automaticamente em múltiplas páginas A4.
 */
export async function exportElementToMultipagePdf(element, filename) {
  if (!element) throw new Error('Elemento do documento não encontrado.');

  await waitForImages(element);

  const captureWidth = Math.max(element.clientWidth || element.offsetWidth || 860, 794);
  const a4PagePx = Math.round(captureWidth * (297 / 210));

  const wrapper = document.createElement('div');
  wrapper.className = 'rental-contract-modal';
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-10000px';
  wrapper.style.top = '0';
  wrapper.style.zIndex = '-1';
  wrapper.style.width = `${captureWidth}px`;
  wrapper.style.maxWidth = 'none';
  wrapper.style.maxHeight = 'none';
  wrapper.style.height = 'auto';
  wrapper.style.overflow = 'visible';
  wrapper.style.background = '#ffffff';
  wrapper.style.border = 'none';
  wrapper.style.boxShadow = 'none';
  wrapper.style.borderRadius = '0';
  wrapper.style.pointerEvents = 'none';

  const clone = element.cloneNode(true);
  clone.style.width = `${captureWidth}px`;
  clone.style.maxWidth = 'none';
  clone.style.overflow = 'visible';
  clone.style.overflowY = 'visible';
  clone.style.maxHeight = 'none';
  clone.style.height = 'auto';
  clone.style.minHeight = 'auto';
  clone.style.boxSizing = 'border-box';

  clone.querySelectorAll('*').forEach((node) => {
    const styleAttr = node.getAttribute('style') || '';
    if (styleAttr.includes('overflow') || styleAttr.includes('max-height')) {
      node.style.overflow = 'visible';
      node.style.overflowY = 'visible';
      node.style.maxHeight = 'none';
    }
  });

  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    await waitForImages(clone);
    await nextAnimationFrame();
    await nextAnimationFrame();

    const naturalHeightPx = Math.ceil(clone.scrollHeight);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();

    if (naturalHeightPx <= a4PagePx + 4) {
      clone.style.minHeight = `${a4PagePx}px`;
      await nextAnimationFrame();

      const singleHeightPx = Math.max(Math.ceil(clone.scrollHeight), a4PagePx);
      const canvas = await html2canvas(clone, {
        scale: 2.2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
        width: captureWidth,
        height: singleHeightPx,
        windowWidth: captureWidth,
        windowHeight: singleHeightPx,
        scrollX: 0,
        scrollY: 0,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.98);
      const imgHeight = Math.min(pdfHeight, (canvas.height * pdfWidth) / canvas.width);
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, imgHeight);
      pdf.save(filename);
      return { pageCount: 1 };
    }

    clone.style.minHeight = 'auto';
    const sigBox = clone.querySelector('.rc-signatures-megaprint');
    if (sigBox) {
      sigBox.style.setProperty('margin-top', '16px', 'important');
    }
    await nextAnimationFrame();
    await nextAnimationFrame();

    const totalHeightPx = Math.ceil(clone.scrollHeight);
    const bottomMarginMm = 10;
    const topMarginMmNext = 10;
    const pxPerMm = captureWidth / pdfWidth;

    const firstPageMaxPx = Math.floor((pdfHeight - bottomMarginMm) * pxPerMm);
    const nextPageMaxPx = Math.floor((pdfHeight - topMarginMmNext - bottomMarginMm) * pxPerMm);

    const atomicBlocks = collectAtomicBlocks(clone, nextPageMaxPx);
    const slices = computePageSlices(totalHeightPx, firstPageMaxPx, nextPageMaxPx, atomicBlocks);

    const scale = Math.min(
      2,
      Math.max(1.2, Math.floor((14000 / Math.max(1, totalHeightPx)) * 100) / 100)
    );

    const fullCanvas = await html2canvas(clone, {
      scale,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: '#ffffff',
      width: captureWidth,
      height: totalHeightPx,
      windowWidth: captureWidth,
      windowHeight: totalHeightPx,
      scrollX: 0,
      scrollY: 0,
    });

    const ratioY = fullCanvas.height / totalHeightPx;

    slices.forEach((slice, idx) => {
      if (idx > 0) {
        pdf.addPage();
      }

      const srcY = Math.max(0, Math.floor(slice.startPx * ratioY));
      const srcEnd = Math.min(fullCanvas.height, Math.ceil(slice.endPx * ratioY));
      const srcH = Math.max(1, srcEnd - srcY);

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = fullCanvas.width;
      pageCanvas.height = srcH;
      const ctx = pageCanvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      ctx.drawImage(
        fullCanvas,
        0,
        srcY,
        fullCanvas.width,
        srcH,
        0,
        0,
        fullCanvas.width,
        srcH
      );

      const pageImg = pageCanvas.toDataURL('image/jpeg', 0.96);
      const yOffsetMm = idx === 0 ? 0 : topMarginMmNext;
      const maxSliceMm = pdfHeight - yOffsetMm - bottomMarginMm;
      const sliceMm = Math.min(maxSliceMm, (srcH * pdfWidth) / fullCanvas.width);

      pdf.addImage(pageImg, 'JPEG', 0, yOffsetMm, pdfWidth, sliceMm);

      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`Página ${idx + 1} de ${slices.length}`, pdfWidth - 10, pdfHeight - 4.5, {
        align: 'right',
      });
    });

    pdf.save(filename);
    return { pageCount: slices.length };
  } finally {
    if (wrapper.parentNode) {
      wrapper.parentNode.removeChild(wrapper);
    }
  }
}

const ISOLATED_PRINT_CSS = `
  @media screen {
    #gestormf-print-root {
      display: none !important;
    }
  }

  @media print {
    @page {
      size: A4 portrait;
      margin: 10mm;
    }

    html,
    body {
      background: #ffffff !important;
      color: #0f172a !important;
      margin: 0 !important;
      padding: 0 !important;
      height: auto !important;
      overflow: visible !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    body.printing-isolated-sheet > *:not(#gestormf-print-root) {
      display: none !important;
    }

    body.printing-isolated-sheet #gestormf-print-root {
      display: block !important;
      position: static !important;
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: none !important;
      box-shadow: none !important;
      background: #ffffff !important;
      overflow: visible !important;
    }

    body.printing-isolated-sheet #gestormf-print-root:not(.is-multipage-print) .rc-document-sheet.rc-document-sheet-megaprint {
      display: flex !important;
      flex-direction: column !important;
      min-height: 274mm !important;
      height: auto !important;
      max-height: none !important;
      padding: 0 !important;
      margin: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      overflow: visible !important;
      font-size: 11px !important;
      line-height: 1.32 !important;
      page-break-inside: auto !important;
      break-inside: auto !important;
      page-break-after: auto !important;
      break-after: auto !important;
      border: none !important;
      box-shadow: none !important;
    }

    body.printing-isolated-sheet #gestormf-print-root:not(.is-multipage-print) .rc-document-sheet.rc-document-sheet-megaprint .rc-signatures-megaprint {
      margin-top: auto !important;
      padding-top: 12px !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    body.printing-isolated-sheet #gestormf-print-root.is-multipage-print .rc-document-sheet,
    body.printing-isolated-sheet #gestormf-print-root.is-multipage-print .rc-document-sheet.rc-document-sheet-megaprint {
      display: block !important;
      min-height: 0 !important;
      height: auto !important;
      max-height: none !important;
      padding: 0 !important;
      margin: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      overflow: visible !important;
      font-size: 11px !important;
      line-height: 1.32 !important;
      page-break-inside: auto !important;
      break-inside: auto !important;
      page-break-after: auto !important;
      break-after: auto !important;
      border: none !important;
      box-shadow: none !important;
    }

    body.printing-isolated-sheet #gestormf-print-root.is-multipage-print .rc-signatures-megaprint {
      margin-top: 16px !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    body.printing-isolated-sheet #gestormf-print-root .rc-document-sheet {
      padding: 0 !important;
      margin: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
      overflow: visible !important;
      font-size: 11px !important;
      line-height: 1.32 !important;
      page-break-inside: auto !important;
      break-inside: auto !important;
      page-break-after: auto !important;
      break-after: auto !important;
      border: none !important;
      box-shadow: none !important;
    }

    body.printing-isolated-sheet #gestormf-print-root thead {
      display: table-header-group !important;
    }

    body.printing-isolated-sheet #gestormf-print-root tr,
    body.printing-isolated-sheet #gestormf-print-root .rc-doc-header-official,
    body.printing-isolated-sheet #gestormf-print-root .rc-title-bar,
    body.printing-isolated-sheet #gestormf-print-root .rc-parties-grid,
    body.printing-isolated-sheet #gestormf-print-root .rc-schedule-strip,
    body.printing-isolated-sheet #gestormf-print-root .rc-terms-box,
    body.printing-isolated-sheet #gestormf-print-root .rc-clauses-box,
    body.printing-isolated-sheet #gestormf-print-root .rc-signatures-grid-v2 {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    body.printing-isolated-sheet #gestormf-print-root .no-print {
      display: none !important;
    }
  }
`;

/**
 * Isola exclusivamente a folha do documento (.rc-document-sheet) na raiz do <body>
 * antes de chamar window.print(), impedindo que o fundo do sistema apareça na impressão
 * e garantindo paginação limpa tanto em 1 quanto em múltiplas páginas A4.
 */
export async function printDocumentSheet(element, { documentTitle = '' } = {}) {
  if (!element) return;

  await waitForImages(element);

  const existingRoot = document.getElementById('gestormf-print-root');
  if (existingRoot && existingRoot.parentNode) {
    existingRoot.parentNode.removeChild(existingRoot);
  }
  const existingStyle = document.getElementById('gestormf-isolated-print-style');
  if (existingStyle && existingStyle.parentNode) {
    existingStyle.parentNode.removeChild(existingStyle);
  }

  const captureWidth = Math.max(element.clientWidth || element.offsetWidth || 860, 794);
  const a4PagePx = Math.round(captureWidth * (297 / 210));
  const isMultiPage = Math.ceil(element.scrollHeight) > a4PagePx + 12;

  const printRoot = document.createElement('div');
  printRoot.id = 'gestormf-print-root';
  printRoot.className = `gestormf-print-root rental-contract-modal${isMultiPage ? ' is-multipage-print' : ''}`;

  const clone = element.cloneNode(true);
  clone.scrollTop = 0;
  clone.style.overflow = 'visible';
  clone.style.overflowY = 'visible';
  clone.style.maxHeight = 'none';
  clone.style.height = 'auto';

  clone.querySelectorAll('*').forEach((node) => {
    const styleAttr = node.getAttribute('style') || '';
    if (styleAttr.includes('overflow') || styleAttr.includes('max-height')) {
      node.style.overflow = 'visible';
      node.style.overflowY = 'visible';
      node.style.maxHeight = 'none';
    }
  });

  printRoot.appendChild(clone);
  document.body.appendChild(printRoot);

  const styleEl = document.createElement('style');
  styleEl.id = 'gestormf-isolated-print-style';
  styleEl.textContent = ISOLATED_PRINT_CSS;
  document.head.appendChild(styleEl);

  const prevTitle = document.title;
  if (documentTitle) {
    document.title = documentTitle;
  }

  document.body.classList.add('printing-isolated-sheet');

  let cleaned = false;
  let fallbackTimer = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    document.body.classList.remove('printing-isolated-sheet');
    if (documentTitle) {
      document.title = prevTitle;
    }
    if (printRoot.parentNode) {
      printRoot.parentNode.removeChild(printRoot);
    }
    if (styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
  };

  window.addEventListener('afterprint', cleanup, { once: true });
  fallbackTimer = setTimeout(cleanup, 60000);

  await waitForImages(printRoot);
  await nextAnimationFrame();
  await nextAnimationFrame();

  try {
    window.print();
  } catch (err) {
    cleanup();
    throw err;
  }
}
