import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const SAFE_BREAK_SELECTOR = [
  '.rc-contract-header',
  '.rc-title-banner',
  '.rc-parties-grid',
  '.rc-dates-bar',
  '.rc-items-section-title',
  'tr',
  '.rc-financial-summary',
  '.rc-clauses-box',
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

async function waitForImages(element) {
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    images.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = resolve;
      });
    })
  );
  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    await document.fonts.ready;
  }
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
