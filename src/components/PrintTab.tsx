import { useRef, useState } from 'react';
import { Settings, Ruler, Grid3X3, Palette, FileDown, Check, X, Smartphone } from 'lucide-react';
import { cn } from '@/utils/cn';
import { PAPER_SIZES } from '@/types';
import { ProgressBar } from '@/components/ProgressBar';
import type { PrintSettings, MTGCard } from '@/types';
import { generatePdf } from '@/services/pdfService';

interface PrintTabProps {
  cards: MTGCard[];
  settings: PrintSettings;
  onSettingsChange: (settings: PrintSettings) => void;
  cardCount: number;
  totalCopies: number;
}

export function PrintTab({ cards, settings, onSettingsChange, cardCount, totalCopies }: PrintTabProps) {
  const [activeSection, setActiveSection] = useState<'paper' | 'layout' | 'style'>('paper');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateProgress, setGenerateProgress] = useState(0);
  const [pdfReady, setPdfReady] = useState(false);
  const [fileName, setFileName] = useState(`mtg-proxies-${new Date().toISOString().slice(0,10)}`);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isPhoneDownloading, setIsPhoneDownloading] = useState(false);
  const pdfBlobRef = useRef<Blob | null>(null);

  const handleChange = <K extends keyof PrintSettings>(
    key: K,
    value: PrintSettings[K]
  ) => {
    onSettingsChange({ ...settings, [key]: value });
    setPdfReady(false); // Reset when settings change
    setLastError(null);
  };

  const isMobile = () => /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  const blobToDataUrl = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsDataURL(blob);
    });


  const triggerAnchorDownload = (blob: Blob, fullFileName: string) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fullFileName;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();

    // На мобильных загрузка может стартовать с задержкой — не ревокаем сразу.
    setTimeout(() => {
      try {
        document.body.removeChild(link);
      } catch {
        // ignore
      }
      window.URL.revokeObjectURL(url);
    }, 60_000);

    return url;
  };

  const mobileSavePdf = async (blob: Blob, fullFileName: string) => {
    // 1) Web Share API (лучший вариант: позволяет выбрать место/приложение)
    try {
      const file = new File([blob], fullFileName, { type: 'application/pdf' });
      const navAny = navigator as any;
      if (navAny?.canShare?.({ files: [file] }) && navAny?.share) {
        await navAny.share({
          files: [file],
          title: fullFileName,
          text: 'PDF файл с прокси-картами MTG',
        });
        return { method: 'share' as const };
      }
    } catch (e) {
      // Web Share может быть запрещен/не поддерживаться
    }

    // 2) Прямая загрузка через <a download> (обычно работает на Android)
    try {
      const url = triggerAnchorDownload(blob, fullFileName);
      return { method: 'download' as const, url };
    } catch (e) {
      // continue
    }

    // 3) iOS/Safari и прочие случаи: открыть PDF во вкладке (пользователь сохранит через Share/Files)
    try {
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
      return { method: 'open' as const, url };
    } catch {
      // 4) Самый последний fallback: DataURL и переход
      const dataUrl = await blobToDataUrl(blob);
      window.location.href = dataUrl;
      return { method: 'dataurl' as const };
    }
  };

  const generatePdfBlob = async (): Promise<Blob> => {
    const result = await generatePdf(cards, settings, (progress) => {
      setGenerateProgress(progress);
    });
    return result.blob;
  };

  // Создание PDF (без скачивания)
  const createPDF = async () => {
    setLastError(null);
    setIsGenerating(true);
    setGenerateProgress(0);
    setPdfReady(false);

    try {
      const blob = await generatePdfBlob();
      pdfBlobRef.current = blob;
      setPdfReady(true);
      setGenerateProgress(100);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Ошибка при генерации PDF';
      console.error('PDF generation error:', error);
      setLastError(msg);
      setPdfReady(false);
    } finally {
      setIsGenerating(false);
    }
  };

  // Создать PDF и сразу сохранить на телефон (максимальная совместимость)
  const downloadToPhone = async () => {
    const safeName = (fileName || 'mtg-proxies').replace(/[^a-zA-Z0-9_-]/g, '') || 'mtg-proxies';
    const fullFileName = `${safeName}.pdf`;

    setLastError(null);
    setIsPhoneDownloading(true);
    setGenerateProgress(0);

    // Важно для iOS/InApp браузеров: заранее открыть вкладку (user-gesture), иначе popups/download могут блокироваться
    let preOpened: Window | null = null;
    if (isMobile()) {
      try {
        preOpened = window.open('', '_blank', 'noopener');
        if (preOpened && !preOpened.closed) {
          preOpened.document.write(
            `<title>Подготовка PDF...</title><p style="font-family: system-ui; padding: 16px;">Подготавливаем PDF… вернитесь назад, если загрузка не начнется автоматически.</p>`
          );
        }
      } catch {
        preOpened = null;
      }
    }

    try {
      const blob = await generatePdfBlob();
      pdfBlobRef.current = blob;
      setPdfReady(true);
      setGenerateProgress(100);

      // Если вкладка уже открыта — просто навигируем её на blob URL.
      if (preOpened && !preOpened.closed) {
        const url = window.URL.createObjectURL(blob);
        try {
          preOpened.location.href = url;
        } catch {
          // ignore
        }
        setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
        return;
      }

      await mobileSavePdf(blob, fullFileName);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Ошибка при скачивании на телефон';
      console.error('downloadToPhone error:', error);
      setLastError(msg);
    } finally {
      setIsPhoneDownloading(false);
    }
  };

  // Скачивание PDF (универсально: десктоп + мобильные)
  const downloadPDF = async () => {
    setLastError(null);

    if (!pdfBlobRef.current) {
      setLastError('Файл ещё не готов. Нажмите «Создать PDF».');
      return;
    }

    const safeName = (fileName || 'mtg-proxies').replace(/[^a-zA-Z0-9_-]/g, '') || 'mtg-proxies';
    const fullFileName = `${safeName}.pdf`;

    // На мобильных лучше использовать mobileSavePdf
    if (isMobile()) {
      try {
        await mobileSavePdf(pdfBlobRef.current, fullFileName);
      } catch (e) {
        setLastError('Не удалось сохранить файл на телефоне. Попробуйте «Скачать на телефон».');
      }
      return;
    }

    // Десктоп: сначала File System Access API, затем обычный download
    try {
      if ('showSaveFilePicker' in window) {
        try {
          const handle = await (window as any).showSaveFilePicker({
            suggestedName: fullFileName,
            types: [
              {
                description: 'PDF файлы',
                accept: { 'application/pdf': ['.pdf'] },
              },
            ],
          });

          const writable = await handle.createWritable();
          await writable.write(pdfBlobRef.current);
          await writable.close();
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
          // fallback
        }
      }

      triggerAnchorDownload(pdfBlobRef.current, fullFileName);
    } catch (error) {
      console.error('downloadPDF error:', error);
      setLastError('Ошибка скачивания. Попробуйте другой браузер.');
    }
  };

  // Calculations
  const cardsPerPage = settings.columns * settings.rows;
  const totalPages = Math.ceil(cardCount / cardsPerPage);
  const cardWidth = 2.5 * (settings.scale / 100);
  const cardHeight = 3.5 * (settings.scale / 100);
  const paperSize = PAPER_SIZES[settings.paperSize];
  const pageWidth = settings.orientation === 'portrait' ? paperSize.width : paperSize.height;
  const pageHeight = settings.orientation === 'portrait' ? paperSize.height : paperSize.width;

  return (
    <div className="flex h-[calc(100vh-200px)] gap-4 p-4">
      {/* Settings Panel */}
      <div className="w-[420px] overflow-y-auto rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h3 className="flex items-center gap-2 font-medium text-slate-900">
            <Settings className="h-4 w-4" />
            Настройки печати
          </h3>
        </div>

        {/* Section Tabs */}
        <div className="space-y-1 p-2">
          <button
            onClick={() => setActiveSection('paper')}
            className={cn(
              'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium',
              activeSection === 'paper' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
            )}
          >
            <Ruler className="h-4 w-4" />
            Бумага и размер
          </button>
          <button
            onClick={() => setActiveSection('layout')}
            className={cn(
              'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium',
              activeSection === 'layout' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
            )}
          >
            <Grid3X3 className="h-4 w-4" />
            Раскладка
          </button>
          <button
            onClick={() => setActiveSection('style')}
            className={cn(
              'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium',
              activeSection === 'style' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
            )}
          >
            <Palette className="h-4 w-4" />
            Оформление
          </button>
        </div>

        <div className="border-t border-slate-200 p-4">
          {/* Paper Section */}
          {activeSection === 'paper' && (
            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Формат бумаги
                </label>
                <select
                  value={settings.paperSize}
                  onChange={(e) => handleChange('paperSize', e.target.value as PrintSettings['paperSize'])}
                  className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  <option value="a4">A4 (210×297 мм)</option>
                  <option value="letter">Letter (8.5×11")</option>
                  <option value="a3">A3 (297×420 мм)</option>
                  <option value="legal">Legal (8.5×14")</option>
                  <option value="custom">Пользовательский</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Ориентация
                </label>
                <select
                  value={settings.orientation}
                  onChange={(e) => handleChange('orientation', e.target.value as PrintSettings['orientation'])}
                  className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  <option value="portrait">Книжная (вертикальная)</option>
                  <option value="landscape">Альбомная (горизонтальная)</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  DPI (качество печати)
                </label>
                <input
                  type="number"
                  min="72"
                  max="600"
                  step="1"
                  value={settings.dpi}
                  onChange={(e) => handleChange('dpi', parseInt(e.target.value) || 300)}
                  className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <p className="mt-1 text-xs text-slate-500">72 - черновик, 300 - стандарт, 600 - высокое</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Верхнее поле (px)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={settings.marginTop}
                    onChange={(e) => handleChange('marginTop', parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Нижнее поле (px)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={settings.marginBottom}
                    onChange={(e) => handleChange('marginBottom', parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Левое поле (px)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={settings.marginLeft}
                    onChange={(e) => handleChange('marginLeft', parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Правое поле (px)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={settings.marginRight}
                    onChange={(e) => handleChange('marginRight', parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Layout Section */}
          {activeSection === 'layout' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Колонок
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="8"
                    value={settings.columns}
                    onChange={(e) => handleChange('columns', parseInt(e.target.value) || 1)}
                    className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Строк
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={settings.rows}
                    onChange={(e) => handleChange('rows', parseInt(e.target.value) || 1)}
                    className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Масштаб карт (%)
                </label>
                <input
                  type="number"
                  min="50"
                  max="150"
                  value={settings.scale}
                  onChange={(e) => handleChange('scale', parseInt(e.target.value) || 100)}
                  className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <p className="mt-1 text-xs text-slate-500">100% = стандартный размер карты (2.5" × 3.5")</p>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Интервал по горизонтали (px)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={settings.horizontalGap}
                  onChange={(e) => handleChange('horizontalGap', parseInt(e.target.value) || 0)}
                  className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Интервал по вертикали (px)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={settings.verticalGap}
                  onChange={(e) => handleChange('verticalGap', parseInt(e.target.value) || 0)}
                  className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Обрезка краёв карты (px)
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={settings.cardBleed || 0}
                  onChange={(e) => handleChange('cardBleed', parseInt(e.target.value) || 0)}
                  className="w-full rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <p className="mt-1 text-xs text-slate-500">Обрезает чёрную рамку карты</p>
              </div>
            </div>
          )}

          {/* Style Section */}
          {activeSection === 'style' && (
            <div className="space-y-4">
              <div className="space-y-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.cropMarks}
                    onChange={(e) => handleChange('cropMarks', e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm font-medium text-slate-700">Метки обрезки</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.cutLines}
                    onChange={(e) => handleChange('cutLines', e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm font-medium text-slate-700">Линии разреза</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.roundedCorners}
                    onChange={(e) => handleChange('roundedCorners', e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm font-medium text-slate-700">Скруглённые углы</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.shadowEffect}
                    onChange={(e) => handleChange('shadowEffect', e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm font-medium text-slate-700">Тень карт</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.includeCardName}
                    onChange={(e) => handleChange('includeCardName', e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm font-medium text-slate-700">Подписи названий</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.includeSetInfo}
                    onChange={(e) => handleChange('includeSetInfo', e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm font-medium text-slate-700">Информация о сете</span>
                </label>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Цвет фона
                </label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={settings.backgroundColor}
                    onChange={(e) => handleChange('backgroundColor', e.target.value)}
                    className="h-10 w-16 cursor-pointer rounded-lg border-2 border-indigo-300"
                  />
                  <input
                    type="text"
                    value={settings.backgroundColor}
                    onChange={(e) => handleChange('backgroundColor', e.target.value)}
                    className="flex-1 rounded-lg border-2 border-indigo-300 px-3 py-2 text-sm font-medium uppercase"
                    placeholder="#FFFFFF"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Preview Panel */}
      <div className="flex-1 rounded-xl border border-slate-200 bg-white p-6">
        {/* Header with Create/Download */}
        <div className="mb-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-lg font-medium text-slate-900">Предпросмотр раскладки</h4>
          </div>
          
          {/* File Name Input */}
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium text-slate-700 whitespace-nowrap">
              Имя файла:
            </label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
              className="flex-1 rounded-lg border-2 border-indigo-300 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              placeholder="mtg-proxies-2024-01-15"
            />
            <span className="text-sm text-slate-500">.pdf</span>
          </div>
          
          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Create Button */}
            <button
              onClick={createPDF}
              disabled={isGenerating || cardCount === 0}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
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
            
            {/* Status Indicator */}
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
            
            {/* Download Button */}
            <button
              onClick={downloadPDF}
              disabled={!pdfReady}
              className={cn(
                'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition-all',
                pdfReady
                  ? 'bg-green-600 text-white hover:bg-green-700 cursor-pointer shadow-md hover:shadow-lg'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              )}
            >
              <FileDown className="h-4 w-4" />
              Скачать
            </button>

            {/* Mobile one-click button */}
            <button
              onClick={downloadToPhone}
              disabled={isGenerating || cardCount === 0 || isPhoneDownloading}
              className={cn(
                'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition-all',
                'bg-amber-600 text-white hover:bg-amber-700 shadow-md hover:shadow-lg',
                (isGenerating || cardCount === 0 || isPhoneDownloading) && 'opacity-50 cursor-not-allowed'
              )}
              title="Создаёт PDF и сразу предлагает сохранить на телефоне"
            >
              {isPhoneDownloading ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Скачивание...
                </>
              ) : (
                <>
                  <Smartphone className="h-4 w-4" />
                  Скачать на телефон
                </>
              )}
            </button>
          </div>
        </div>
        
        {/* Progress Bar */}
        {(isGenerating || isPhoneDownloading) && (
          <div className="mb-4">
            <ProgressBar
              progress={generateProgress}
              label={isPhoneDownloading ? 'Создание PDF и сохранение на телефон...' : 'Генерация PDF...'}
              color={isPhoneDownloading ? 'amber' : 'indigo'}
            />
          </div>
        )}

        {lastError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <strong className="mr-2">Ошибка:</strong>
            {lastError}
          </div>
        )}
        
        {/* Stats */}
        <div className="mb-4 rounded-lg bg-slate-50 p-4 text-sm">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div>
              <span className="text-slate-600">Уникальных:</span>
              <span className="ml-2 font-bold text-slate-900">{cardCount}</span>
            </div>
            <div>
              <span className="text-slate-600">Всего копий:</span>
              <span className="ml-2 font-bold text-slate-900">{totalCopies}</span>
            </div>
            <div>
              <span className="text-slate-600">Страниц:</span>
              <span className="ml-2 font-bold text-slate-900">{totalPages || 0}</span>
            </div>
            <div>
              <span className="text-slate-600">Размер карты:</span>
              <span className="ml-2 font-bold text-slate-900">{cardWidth.toFixed(2)}" × {cardHeight.toFixed(2)}"</span>
            </div>
            <div>
              <span className="text-slate-600">На странице:</span>
              <span className="ml-2 font-bold text-slate-900">{cardsPerPage}</span>
            </div>
          </div>
        </div>

        {/* Visual Preview */}
        <div className="flex items-center justify-center overflow-auto rounded-lg bg-slate-100 p-8" style={{ minHeight: '400px' }}>
          <div
            className="relative bg-white shadow-lg transition-all"
            style={{
              width: `${pageWidth * 40}px`,
              height: `${pageHeight * 40}px`,
              backgroundColor: settings.backgroundColor,
            }}
          >
            {/* Crop Marks */}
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

            {/* Card Grid */}
            {Array.from({ length: settings.rows }).map((_, row) => (
              Array.from({ length: settings.columns }).map((_, col) => {
                const pxToPreview = (px: number) => (px / 96) * 40;
                const x = pxToPreview(settings.marginLeft) + col * (cardWidth * 40 + pxToPreview(settings.horizontalGap));
                const y = pxToPreview(settings.marginTop) + row * (cardHeight * 40 + pxToPreview(settings.verticalGap));
                const cardIndex = row * settings.columns + col;
                const card = cards.filter(c => c.status === 'loaded')[cardIndex];
                
                return (
                  <div
                    key={`${row}-${col}`}
                    className={cn(
                      'absolute overflow-hidden bg-slate-200 flex items-center justify-center',
                      settings.roundedCorners && 'rounded-lg',
                      settings.cutLines && 'border border-dashed border-slate-400'
                    )}
                    style={{
                      left: `${x}px`,
                      top: `${y}px`,
                      width: `${cardWidth * 40}px`,
                      height: `${cardHeight * 40}px`,
                      boxShadow: settings.shadowEffect ? '0 2px 8px rgba(0,0,0,0.15)' : undefined,
                    }}
                  >
                    {card?.imageUrl ? (
                      <img 
                        src={card.imageUrl} 
                        alt="" 
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-slate-400">{cardIndex + 1}</span>
                    )}
                  </div>
                );
              })
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
