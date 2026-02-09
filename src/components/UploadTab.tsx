import { useState, useRef, useCallback } from 'react';
import { Upload, FileText, AlertCircle, CheckCircle, FileCode, Coins } from 'lucide-react';
import { cn } from '@/utils/cn';
import { parseDecklist, detectFormat } from '@/utils/deckParser';
import { resolveCardList } from '@/services/deckService';
import { ProgressBar } from '@/components/ProgressBar';
import type { MTGCard } from '@/types';

interface UploadTabProps {
  onCardsLoaded: (cards: MTGCard[]) => void;
}

export function UploadTab({ onCardsLoaded }: UploadTabProps) {
  const [content, setContent] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [parseResult, setParseResult] = useState<{
    cards: MTGCard[];
    errors: string[];
    warnings: string[];
    format: string;
  } | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [convertProgress, setConvertProgress] = useState(0);
  const [isSearchingTokens, setIsSearchingTokens] = useState(false);
  const [tokenProgress, setTokenProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      setContent(text);
      processContent(text);
    };
    reader.readAsText(file);
  }, []);

  const processContent = (text: string) => {
    const result = parseDecklist(text);
    const format = detectFormat(text);
    setParseResult({
      cards: result.cards,
      errors: result.errors,
      warnings: result.warnings,
      format,
    });
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.type === 'text/plain' || file.name.endsWith('.txt'))) {
      handleFile(file);
    }
  }, [handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleLoadCards = async () => {
    if (parseResult && parseResult.cards.length > 0) {
      setIsConverting(true);
      setConvertProgress(0);
      const resolved = await resolveCardList(parseResult.cards, setConvertProgress);
      onCardsLoaded(resolved);
      setIsConverting(false);
      setConvertProgress(100);
    }
  };

  const exampleContent = `1 Sol Ring (CMM) 123
2 Arcane Signet (CMM) 1
1 Commander's Plate (CMM) 387
# Комментарий - это будет проигнорировано
1 Cyclonic Rift (2X2) 50
1 Rhystic Study (JMP) 25`;

  const loadExample = () => {
    setContent(exampleContent);
    processContent(exampleContent);
  };

  // Конвертация в формат Arena - ищет лучшие версии карт в Scryfall
  const convertToArenaFormat = async () => {
    if (!parseResult || parseResult.cards.length === 0) return;

    setIsConverting(true);
    setConvertProgress(0);

          const resolved = await resolveCardList(parseResult.cards, setConvertProgress);

      const arenaLines = resolved.map((card) => {
        const best = card.selectedVersion;
        const setCode = best?.setCode?.toUpperCase() || card.setCode;
        const number = best?.collectorNumber || card.collectorNumber;
        const name = card.name;
        let line = `${card.quantity} ${name}`;
        if (setCode) {
          line += ` (${setCode})`;
          if (number) line += ` ${number}`;
        }
        if (card.isCommander) line += ' #commander';
        if (card.isCompanion) line += ' #companion';
        if (card.isToken) line += ' #token';
        return line;
      });

    const arenaFormat = arenaLines.join('\n');
    setContent(arenaFormat);
    processContent(arenaFormat);

    setIsConverting(false);
    setConvertProgress(100);
  };

  // Автоматический поиск токенов - добавляет в список в формате Arena
  const addTokens = async () => {
    if (!parseResult || parseResult.cards.length === 0) {
      alert('Сначала загрузите список карт');
      return;
    }

    setIsSearchingTokens(true);
    setTokenProgress(0);

    try {
      const tokensToAdd: string[] = [];
      const seenTokenNames = new Set<string>();
      const total = parseResult.cards.length;

      for (let i = 0; i < parseResult.cards.length; i++) {
        const card = parseResult.cards[i];
        
        try {
          const response = await fetch(
            `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(card.name)}`
          );
          
          if (response.ok) {
            const data = await response.json();
            
            // Проверяем all_parts для связанных токенов
            if (data.all_parts) {
              const tokens = data.all_parts.filter((p: any) => p.component === 'token');
              
              for (const token of tokens) {
                if (!seenTokenNames.has(token.name)) {
                  seenTokenNames.add(token.name);
                  
                  // Получаем данные токена
                  const tokenRes = await fetch(token.uri);
                  if (tokenRes.ok) {
                    const tokenData = await tokenRes.json();
                    const tokenLine = `1 ${tokenData.name} (${tokenData.set.toUpperCase()}) ${tokenData.collector_number} #token`;
                    tokensToAdd.push(tokenLine);
                  }
                  
                  await new Promise(r => setTimeout(r, 100));
                }
              }
            }
          }
        } catch (err) {
          console.error(`Error fetching card ${card.name}:`, err);
        }
        
        setTokenProgress(((i + 1) / total) * 100);
        await new Promise(r => setTimeout(r, 100));
      }

      if (tokensToAdd.length > 0) {
        const newContent = content + '\n\n# Токены\n' + tokensToAdd.join('\n');
        setContent(newContent);
        processContent(newContent);
        alert(`Найдено и добавлено токенов: ${tokensToAdd.length}`);
      } else {
        alert('Токены не найдены в ваших картах');
      }
    } catch (error) {
      console.error('Error searching tokens:', error);
      alert('Ошибка при поиске токенов');
    } finally {
      setIsSearchingTokens(false);
      setTokenProgress(100);
    }
  };

  return (
    <div className="space-y-6 p-6">
      {/* Upload Area */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={cn(
          'rounded-xl border-2 border-dashed p-8 text-center transition-colors',
          isDragging
            ? 'border-indigo-500 bg-indigo-50'
            : 'border-slate-300 hover:border-slate-400'
        )}
      >
        <Upload className="mx-auto h-12 w-12 text-slate-400" />
        <h3 className="mt-4 text-lg font-medium text-slate-900">
          Перетащите файл сюда или нажмите для выбора
        </h3>
        <p className="mt-2 text-sm text-slate-500">
          Поддерживаются .txt файлы с колодами в формате Arena
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt"
          onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          className="hidden"
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Выбрать файл
        </button>
      </div>

      {/* Progress Bars */}
      {isConverting && (
        <ProgressBar 
          progress={convertProgress} 
          label="Конвертация в формат Arena..." 
          color="indigo"
        />
      )}
      
      {isSearchingTokens && (
        <ProgressBar 
          progress={tokenProgress} 
          label="Поиск токенов в базе Scryfall..." 
          color="amber"
        />
      )}

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={loadExample}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Загрузить пример
        </button>
        <button
          onClick={convertToArenaFormat}
          disabled={!parseResult || parseResult.cards.length === 0 || isConverting}
          className="flex items-center gap-2 rounded-lg border border-indigo-300 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
        >
          <FileCode className="h-4 w-4" />
          Конвертировать в формат Arena
        </button>
        <button
          onClick={addTokens}
          disabled={!parseResult || parseResult.cards.length === 0 || isSearchingTokens}
          className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100 disabled:opacity-50"
        >
          <Coins className="h-4 w-4" />
          Добавить токены
        </button>
        {parseResult && parseResult.cards.length > 0 && (
          <button
            onClick={handleLoadCards}
            className="ml-auto rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Перейти к редактору ({parseResult.cards.length} карт)
          </button>
        )}
      </div>

      {/* Preview */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">
            Содержимое файла
          </label>
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              processContent(e.target.value);
            }}
            className="h-80 w-full rounded-lg border border-slate-300 p-4 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            placeholder="1 Sol Ring (CMM) 123
2 Arcane Signet (CMM) 1"
          />
        </div>

        <div className="space-y-4">
          {/* Parse Results */}
          {parseResult && (
            <>
              <div className="rounded-lg bg-slate-50 p-4">
                <h4 className="flex items-center gap-2 font-medium text-slate-900">
                  <FileText className="h-4 w-4" />
                  Результат парсинга
                </h4>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Формат:</span>
                    <span className="font-medium text-slate-900">
                      {parseResult.format === 'arena' ? 'MTG Arena' : 
                       parseResult.format === 'text' ? 'Текстовый' : 'Неизвестный'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Карт найдено:</span>
                    <span className="font-medium text-slate-900">{parseResult.cards.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Токенов:</span>
                    <span className="font-medium text-purple-600">
                      {parseResult.cards.filter(c => c.isToken).length}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Ошибки:</span>
                    <span className={parseResult.errors.length > 0 ? 'font-medium text-red-600' : 'font-medium text-green-600'}>
                      {parseResult.errors.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {parseResult.warnings.length > 0 && (
                <div className="rounded-lg bg-amber-50 p-4">
                  <h4 className="flex items-center gap-2 font-medium text-amber-900">
                    <AlertCircle className="h-4 w-4" />
                    Предупреждения ({parseResult.warnings.length})
                  </h4>
                  <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-sm text-amber-800">
                    {parseResult.warnings.slice(0, 5).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                    {parseResult.warnings.length > 5 && (
                      <li>...и еще {parseResult.warnings.length - 5}</li>
                    )}
                  </ul>
                </div>
              )}

              {/* Errors */}
              {parseResult.errors.length > 0 && (
                <div className="rounded-lg bg-red-50 p-4">
                  <h4 className="flex items-center gap-2 font-medium text-red-900">
                    <AlertCircle className="h-4 w-4" />
                    Ошибки ({parseResult.errors.length})
                  </h4>
                  <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-sm text-red-800">
                    {parseResult.errors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Success */}
              {parseResult.cards.length > 0 && parseResult.errors.length === 0 && (
                <div className="rounded-lg bg-green-50 p-4">
                  <h4 className="flex items-center gap-2 font-medium text-green-900">
                    <CheckCircle className="h-4 w-4" />
                    Готово к загрузке
                  </h4>
                  <p className="mt-1 text-sm text-green-700">
                    Найдено {parseResult.cards.length} карт. Нажмите "Перейти к редактору" для продолжения.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
