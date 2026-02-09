import { useState, useRef } from 'react';
import { Download, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, FileImage, Check, X, FileDown } from 'lucide-react';
import { cn } from '@/utils/cn';
import { jsPDF } from 'jspdf';
import { ProgressBar } from '@/components/ProgressBar';
import type { MTGCard, PrintSettings } from '@/types';
import { PAPER_SIZES } from '@/types';
import { expandCardsByQuantity } from '@/utils/cardUtils';

interface PreviewTabProps {
  cards: MTGCard[];
  settings: PrintSettings;
}

export function PreviewTab({ cards, settings }: PreviewTabProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(0.6);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateProgress, setGenerateProgress] = useState(0);
  const [pdfReady, setPdfReady] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const pdfBlobRef = useRef<Blob | null>(null);

  const loadedCards = expandCardsByQuantity(
    cards.filter(c => c.status === 'loaded' && c.selectedVersion)
  );
  const cardsPerPage = settings.columns * settings.rows;
  const totalPages = Math.ceil(loadedCards.length / cardsPerPage);

  const paperSize = PAPER_SIZES[settings.paperSize];
  const pageWidth = settings.orientation === 'portrait' ? paperSize.width : paperSize.height;
  const pageHeight = settings.orientation === 'portrait' ? paperSize.height : paperSize.width;
  const cardWidth = 2.5 * (settings.scale / 100);
  const cardHeight = 3.5 * (settings.scale / 100);

  const pxToIn = (px: number) => px / 96;

  const createPDF = async () => {
    if (loadedCards.length === 0) return;
    
    setIsGenerating(true);
    setGenerateProgress(0);
    setPdfReady(false);
    
    try {
      const hGap = pxToIn(settings.horizontalGap);
      const vGap = pxToIn(settings.verticalGap);
      const mTop = pxToIn(settings.marginTop);
      const mLeft = pxToIn(settings.marginLeft);

      const pdf: any = new jsPDF({
        orientation: settings.orientation,
        unit: 'in',
        format: settings.paperSize === 'custom' ? [pageWidth, pageHeight] : settings.paperSize,
      } as any);

      let processedCards = 0;
      const totalCardsCount = loadedCards.length;

      for (let page = 0; page < totalPages; page++) {
        if (page > 0) {
          pdf.addPage();
        }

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

          if (card.selectedVersion?.imageUris?.large || card.selectedVersion?.imageUris?.normal) {
            const imageUrl = card.selectedVersion.imageUris.large || card.selectedVersion.imageUris.normal;
            try {
              const response = await fetch(imageUrl!);
              const blob = await response.blob();
              const base64 = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
              });
              
              const bleed = pxToIn(settings.cardBleed || 0);
              pdf.addImage(base64, 'JPEG', x + bleed, y + bleed, cardWidth - bleed * 2, cardHeight - bleed * 2);
            } catch (error) {
              pdf.setFillColor(240);
              pdf.rect(x, y, cardWidth, cardHeight, 'F');
              pdf.setFontSize(8);
              pdf.text(card.name, x + cardWidth/2, y + cardHeight/2, { align: 'center' });
            }
          }

          if (settings.includeCardName) {
            pdf.setFontSize(6);
            pdf.text(card.name, x + cardWidth/2, y + cardHeight + 0.15, { align: 'center' });
          }

          if (settings.includeSetInfo && card.selectedVersion) {
            pdf.setFontSize(5);
            const setInfo = `${card.selectedVersion.setCode} #${card.selectedVersion.collectorNumber}`;
            pdf.text(setInfo, x + cardWidth/2, y + cardHeight + (settings.includeCardName ? 0.25 : 0.15), { align: 'center' });
          }
          
          processedCards++;
          setGenerateProgress((processedCards / totalCardsCount) * 100);
        }
      }

      pdfBlobRef.current = pdf.output('blob');
      setPdfReady(true);
      setGenerateProgress(100);
    } catch (error) {
      console.error('PDF generation error:', error);
      alert('Ошибка при генерации PDF');
      setPdfReady(false);
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadPDF = () => {
    if (!pdfBlobRef.current) return;
    
    try {
      const url = window.URL.createObjectURL(pdfBlobRef.current);
      const link = document.createElement('a');
      link.style.display = 'none';
      link.href = url;
      link.download = `mtg-proxies-${new Date().toISOString().slice(0,10)}.pdf`;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      }, 100);
    } catch (e) {
      console.error(e);
      window.open(URL.createObjectURL(pdfBlobRef.current));
    }
  };

  const exportImages = async () => {
    if (loadedCards.length === 0) return;
    
    setIsExporting(true);
    setExportProgress(0);
    
    try {
      for (let i = 0; i < loadedCards.length; i++) {
        const card = loadedCards[i];
        const imageUrl = card.selectedVersion?.imageUris?.png || 
                        card.selectedVersion?.imageUris?.large ||
                        card.selectedVersion?.imageUris?.normal;
        
        if (imageUrl) {
          const response = await fetch(imageUrl);
          const blob = await response.blob();
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${card.name.replace(/[^a-z0-9]/gi, '_')}_${card.selectedVersion?.setCode}.jpg`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          window.URL.revokeObjectURL(url);
          
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        
        setExportProgress(((i + 1) / loadedCards.length) * 100);
      }
    } catch (error) {
      console.error('Export error:', error);
      alert('Ошибка при экспорте изображений');
    } finally {
      setIsExporting(false);
    }
  };

  const previewCards = loadedCards.slice((currentPage - 1) * cardsPerPage, currentPage * cardsPerPage);

  return (
    <div className="flex h-[calc(100vh-200px)] flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-4">
          <span className="text-sm text-slate-600">
            Копий: <strong className="text-slate-900">{loadedCards.length}</strong>
            {' • '}
            Страниц: <strong className="text-slate-900">{totalPages}</strong>
          </span>
        </div>

        {/* Zoom */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setZoom(z => Math.max(0.25, z - 0.15))}
            className="rounded-lg p-2 hover:bg-slate-100"
          >
            <ZoomOut className="h-5 w-5 text-slate-600" />
          </button>
          <span className="min-w-[60px] text-center text-sm font-medium">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom(z => Math.min(2, z + 0.15))}
            className="rounded-lg p-2 hover:bg-slate-100"
          >
            <ZoomIn className="h-5 w-5 text-slate-600" />
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <button
            onClick={exportImages}
            disabled={isExporting || loadedCards.length === 0}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <FileImage className="h-4 w-4" />
            Сохранить картинки
          </button>
          
          <button
            onClick={createPDF}
            disabled={isGenerating || loadedCards.length === 0}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {isGenerating ? (
              <>
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Создание...
              </>
            ) : (
              <>
                <FileDown className="h-4 w-4" />
                Создать PDF
              </>
            )}
          </button>
          
          <div className={cn(
            'flex h-10 w-10 items-center justify-center rounded-full',
            pdfReady ? 'bg-green-100' : 'bg-red-100'
          )}>
            {pdfReady ? (
              <Check className="h-5 w-5 text-green-600" />
            ) : (
              <X className="h-5 w-5 text-red-500" />
            )}
          </div>
          
          <button
            onClick={downloadPDF}
            disabled={!pdfReady}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold',
              pdfReady
                ? 'bg-green-600 text-white hover:bg-green-700'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            )}
          >
            <Download className="h-4 w-4" />
            Скачать
          </button>
        </div>
      </div>

      {/* Progress Bars */}
      {isGenerating && (
        <div className="px-4 py-2 bg-slate-50">
          <ProgressBar progress={generateProgress} label="Генерация PDF..." color="indigo" />
        </div>
      )}
      {isExporting && (
        <div className="px-4 py-2 bg-slate-50">
          <ProgressBar progress={exportProgress} label="Экспорт изображений..." color="green" />
        </div>
      )}

      {/* Page Navigation */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2">
          <button
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="flex items-center gap-1 rounded px-3 py-1 text-sm font-medium disabled:opacity-50 hover:bg-slate-200"
          >
            <ChevronLeft className="h-4 w-4" />
            Назад
          </button>
          <span className="text-sm text-slate-600">
            Страница <strong className="text-slate-900">{currentPage}</strong> из {totalPages}
          </span>
          <button
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="flex items-center gap-1 rounded px-3 py-1 text-sm font-medium disabled:opacity-50 hover:bg-slate-200"
          >
            Вперёд
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Preview Canvas */}
      <div className="flex-1 overflow-auto bg-slate-100 p-8">
        {loadedCards.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-slate-400">
            <FileImage className="mb-4 h-16 w-16" />
            <p className="text-lg">Нет загруженных карт</p>
            <p className="text-sm">Перейдите в "Редактор" и дождитесь загрузки</p>
          </div>
        ) : (
          <div
            className="mx-auto bg-white shadow-xl transition-all"
            style={{
              width: `${pageWidth * 96 * zoom}px`,
              height: `${pageHeight * 96 * zoom}px`,
              position: 'relative',
              backgroundColor: settings.backgroundColor,
            }}
          >
            {settings.cropMarks && (
              <>
                <div className="absolute -left-3 top-0 h-6 w-0.5 bg-black" />
                <div className="absolute left-0 -top-3 h-0.5 w-6 bg-black" />
                <div className="absolute -right-3 top-0 h-6 w-0.5 bg-black" />
                <div className="absolute right-0 -top-3 h-0.5 w-6 bg-black" />
                <div className="absolute -left-3 bottom-0 h-6 w-0.5 bg-black" />
                <div className="absolute left-0 -bottom-3 h-0.5 w-6 bg-black" />
                <div className="absolute -right-3 bottom-0 h-6 w-0.5 bg-black" />
                <div className="absolute right-0 -bottom-3 h-0.5 w-6 bg-black" />
              </>
            )}

            {previewCards.map((card, i) => {
              const row = Math.floor(i / settings.columns);
              const col = i % settings.columns;
              const hGap = pxToIn(settings.horizontalGap);
              const vGap = pxToIn(settings.verticalGap);
              const mTop = pxToIn(settings.marginTop);
              const mLeft = pxToIn(settings.marginLeft);
              
              const x = (mLeft + col * (cardWidth + hGap)) * 96 * zoom;
              const y = (mTop + row * (cardHeight + vGap)) * 96 * zoom;
              const w = cardWidth * 96 * zoom;
              const h = cardHeight * 96 * zoom;

              return (
                <div key={card.id}>
                  {settings.cutLines && (
                    <div
                      className="absolute border border-dashed border-slate-400"
                      style={{ left: `${x - 2}px`, top: `${y - 2}px`, width: `${w + 4}px`, height: `${h + 4}px` }}
                    />
                  )}
                  <div
                    className={cn(
                      'absolute overflow-hidden bg-slate-100',
                      settings.roundedCorners && 'rounded-lg'
                    )}
                    style={{
                      left: `${x}px`,
                      top: `${y}px`,
                      width: `${w}px`,
                      height: `${h}px`,
                      boxShadow: settings.shadowEffect ? '0 2px 8px rgba(0,0,0,0.2)' : undefined,
                    }}
                  >
                    {card.imageUrl ? (
                      <img src={card.imageUrl} alt={card.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-400">
                        {card.name}
                      </div>
                    )}
                  </div>
                  {settings.includeCardName && (
                    <div
                      className="absolute truncate text-center text-slate-700"
                      style={{
                        left: `${x}px`,
                        top: `${y + h + 4}px`,
                        width: `${w}px`,
                        fontSize: `${10 * zoom}px`,
                      }}
                    >
                      {card.name}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
