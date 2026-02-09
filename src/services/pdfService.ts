import { jsPDF } from 'jspdf';
import type { MTGCard, PrintSettings } from '@/types';
import { PAPER_SIZES } from '@/types';
import { imageCache } from '@/services/imageCache';
import { expandCardsByQuantity } from '@/utils/cardUtils';

export type PdfResult = {
  blob: Blob;
};

const pxToIn = (px: number, dpi: number) => px / Math.max(1, dpi);

const pickBestImageUrl = (card: MTGCard) =>
  card.selectedVersion?.imageUris?.png ||
  card.selectedVersion?.imageUris?.large ||
  card.selectedVersion?.imageUris?.normal ||
  card.selectedVersion?.imageUris?.small ||
  card.imageUrl;

export async function generatePdf(
  cards: MTGCard[],
  settings: PrintSettings,
  onProgress?: (progress: number) => void
): Promise<PdfResult> {
  const loadedCards = expandCardsByQuantity(
    cards.filter((c) => c.status === 'loaded' && c.selectedVersion)
  );
  if (loadedCards.length === 0) {
    throw new Error('Нет загруженных карт для экспорта');
  }

  const paperSize = PAPER_SIZES[settings.paperSize];
  const pageWidth = settings.orientation === 'portrait' ? paperSize.width : paperSize.height;
  const pageHeight = settings.orientation === 'portrait' ? paperSize.height : paperSize.width;

  const cardWidth = 2.5 * (settings.scale / 100);
  const cardHeight = 3.5 * (settings.scale / 100);
  const hGap = pxToIn(settings.horizontalGap, settings.dpi);
  const vGap = pxToIn(settings.verticalGap, settings.dpi);
  const mTop = pxToIn(settings.marginTop, settings.dpi);
  const mLeft = pxToIn(settings.marginLeft, settings.dpi);

  const cardsPerPage = settings.columns * settings.rows;
  const totalPages = Math.ceil(loadedCards.length / cardsPerPage);

  const pdf: any = new jsPDF({
    orientation: settings.orientation,
    unit: 'in',
    format: settings.paperSize === 'custom' ? [pageWidth, pageHeight] : settings.paperSize,
    compress: false,
  } as any);

  let processed = 0;
  const total = loadedCards.length;

  for (let page = 0; page < totalPages; page++) {
    if (page > 0) pdf.addPage();

    if (settings.backgroundColor !== '#FFFFFF') {
      pdf.setFillColor(settings.backgroundColor);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');
    }

    if (settings.cropMarks) {
      pdf.setDrawColor(0);
      pdf.setLineWidth(0.01);
      const markLength = 0.2;
      pdf.line(0, markLength, 0, 0);
      pdf.line(markLength, 0, 0, 0);
      pdf.line(pageWidth, markLength, pageWidth, 0);
      pdf.line(pageWidth - markLength, 0, pageWidth, 0);
      pdf.line(0, pageHeight - markLength, 0, pageHeight);
      pdf.line(markLength, pageHeight, 0, pageHeight);
      pdf.line(pageWidth, pageHeight - markLength, pageWidth, pageHeight);
      pdf.line(pageWidth - markLength, pageHeight, pageWidth, pageHeight);
    }

    const pageCards = loadedCards.slice(page * cardsPerPage, (page + 1) * cardsPerPage);

    for (let i = 0; i < pageCards.length; i++) {
      const card = pageCards[i];
      const row = Math.floor(i / settings.columns);
      const col = i % settings.columns;

      const x = mLeft + col * (cardWidth + hGap);
      const y = mTop + row * (cardHeight + vGap);

      if (settings.cutLines) {
        pdf.setDrawColor(200);
        pdf.setLineWidth(0.005);
        pdf.setLineDashPattern([0.05, 0.05], 0);
        pdf.rect(x - 0.02, y - 0.02, cardWidth + 0.04, cardHeight + 0.04);
        pdf.setLineDashPattern([], 0);
      }

      const imageUrl = pickBestImageUrl(card);
      if (imageUrl) {
        try {
          const cached = await imageCache.get(imageUrl);
          const bleedIn = pxToIn(settings.cardBleed || 0, settings.dpi);
          pdf.addImage(
            cached.dataUrl,
            cached.format,
            x + bleedIn,
            y + bleedIn,
            cardWidth - bleedIn * 2,
            cardHeight - bleedIn * 2,
            undefined,
            'NONE'
          );
        } catch {
          pdf.setFillColor(240);
          pdf.rect(x, y, cardWidth, cardHeight, 'F');
          pdf.setFontSize(8);
          pdf.text(card.name, x + cardWidth / 2, y + cardHeight / 2, { align: 'center' });
        }
      }

      if (settings.includeCardName) {
        pdf.setFontSize(6);
        pdf.text(card.name, x + cardWidth / 2, y + cardHeight + 0.15, { align: 'center' });
      }

      if (settings.includeSetInfo && card.selectedVersion) {
        pdf.setFontSize(5);
        const setInfo = `${card.selectedVersion.setCode} #${card.selectedVersion.collectorNumber}`;
        pdf.text(
          setInfo,
          x + cardWidth / 2,
          y + cardHeight + (settings.includeCardName ? 0.25 : 0.15),
          { align: 'center' }
        );
      }

      processed += 1;
      onProgress?.((processed / total) * 100);
    }
  }

  return { blob: pdf.output('blob') };
}
