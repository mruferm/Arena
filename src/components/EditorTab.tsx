import { useState, useEffect } from 'react';
import { Search, RefreshCw, AlertTriangle, ImageOff, Check, ExternalLink, Grid, List, X, ChevronLeft, ChevronRight, Sparkles, Undo2 } from 'lucide-react';
import { cn } from '@/utils/cn';
import { scryfallService } from '@/services/scryfall';
import { ProgressBar } from '@/components/ProgressBar';
import type { MTGCard, CardVersion } from '@/types';

interface EditorTabProps {
  cards: MTGCard[];
  onCardsUpdate: (cards: MTGCard[]) => void;
}

export function EditorTab({ cards, onCardsUpdate }: EditorTabProps) {
  const [selectedCard, setSelectedCard] = useState<MTGCard | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [actionHistory, setActionHistory] = useState<MTGCard[][]>([]);
  const [autoImproveRunning, setAutoImproveRunning] = useState(false);
  
  // Modal state
  const [showVariants, setShowVariants] = useState(false);
  const [variants, setVariants] = useState<CardVersion[]>([]);
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [variantsProgress, setVariantsProgress] = useState(0);
  
  // Undo / auto improve
  const pushHistory = (next: MTGCard[]) => {
    setActionHistory((prev) => [next, ...prev].slice(0, 20));
  };

  const handleUndo = () => {
    const [latest, ...rest] = actionHistory;
    if (latest) {
      onCardsUpdate(latest);
      setActionHistory(rest);
    }
  };

  const handleAutoImprove = async () => {
    if (autoImproveRunning) return;
    setAutoImproveRunning(true);
    const updated = [...cards];
    for (let i = 0; i < updated.length; i++) {
      const card = updated[i];
      if (card.status !== 'loaded') continue;
      try {
        const best = await scryfallService.searchBestPrint(card.name, card.setCode);
        if (best && best.id !== card.selectedVersion?.id) {
          updated[i] = {
            ...card,
            selectedVersion: best,
            imageUrl: best.imageUris.png || best.imageUris.large || best.imageUris.normal,
            qualityScore: best.qualityScore,
            setCode: best.setCode.toUpperCase(),
            collectorNumber: best.collectorNumber,
            status: 'loaded',
          };
        }
      } catch {
        // ignore
      }
    }
    pushHistory(cards);
    onCardsUpdate(updated);
    setAutoImproveRunning(false);
  };
  
  // Filters and pagination
  const [filterHighRes, setFilterHighRes] = useState(false);
  const [filterLang, setFilterLang] = useState('all');
  const [sortBy, setSortBy] = useState<'quality' | 'date'>('date');
  const [currentPage, setCurrentPage] = useState(1);
  const CARDS_PER_PAGE = 9;

  // Load card data from Scryfall
  useEffect(() => {
    const loadCards = async () => {
      const pendingCards = cards.filter(c => c.status === 'pending');
      if (pendingCards.length === 0) return;

      setLoading(true);
      setLoadProgress(0);

      const updatedCards = [...cards];
      
      for (let i = 0; i < pendingCards.length; i++) {
        const card = pendingCards[i];
        const index = updatedCards.findIndex(c => c.id === card.id);
        
        if (index === -1) continue;

        updatedCards[index] = { ...updatedCards[index], status: 'loading' };
        onCardsUpdate([...updatedCards]);

        try {
          let version: CardVersion | null = null;

          if (card.setCode && card.collectorNumber) {
            version = await scryfallService.getCardBySetNumber(
              card.setCode,
              card.collectorNumber
            );
          }

          if (!version) {
            version = await scryfallService.searchBestPrint(card.name, card.setCode);
          }

          if (version) {
            updatedCards[index] = {
              ...updatedCards[index],
              status: 'loaded',
              selectedVersion: version,
              imageUrl: version.imageUris.png || version.imageUris.large || version.imageUris.normal,
              qualityScore: version.qualityScore,
              setCode: version.setCode.toUpperCase(),
              collectorNumber: version.collectorNumber,
            };
          } else {
            updatedCards[index] = {
              ...updatedCards[index],
              status: 'error',
              errorMessage: 'Карта не найдена',
            };
          }
        } catch (error) {
          updatedCards[index] = {
            ...updatedCards[index],
            status: 'error',
            errorMessage: 'Ошибка загрузки',
          };
        }

        setLoadProgress(((i + 1) / pendingCards.length) * 100);
        onCardsUpdate([...updatedCards]);
      }

      setLoading(false);
    };

    loadCards();
  }, []);

  const handleFindVariants = async (card: MTGCard) => {
    setLoadingVariants(true);
    setShowVariants(true);
    setSelectedCard(card);
    setCurrentPage(1);
    setVariantsProgress(0);
    
    try {
      const allVersions = await scryfallService.getAllPrintings(card.name);
      // Сортировка от новых к старым по умолчанию
      allVersions.sort((a, b) => new Date(b.releasedAt).getTime() - new Date(a.releasedAt).getTime());
      setVariants(allVersions);
      setVariantsProgress(100);
    } catch (error) {
      setVariants([]);
    } finally {
      setLoadingVariants(false);
    }
  };

  const handleSelectVariant = (variant: CardVersion) => {
    if (!selectedCard) return;

    const updatedCards = cards.map(c =>
      c.id === selectedCard.id
        ? {
            ...c,
            selectedVersion: variant,
            imageUrl: variant.imageUris.png || variant.imageUris.large || variant.imageUris.normal,
            qualityScore: variant.qualityScore,
            setCode: variant.setCode.toUpperCase(),
            collectorNumber: variant.collectorNumber,
            status: 'loaded' as const,
          }
        : c
    );

    pushHistory(cards);
    onCardsUpdate(updatedCards);
    setShowVariants(false);
    setSelectedCard(null);
  };

  const closeModal = () => {
    setShowVariants(false);
    setSelectedCard(null);
    setVariants([]);
  };

  const getFilteredAndSortedVariants = () => {
    let filtered = [...variants];
    
    if (filterHighRes) {
      filtered = filtered.filter(v => v.highresImage);
    }
    if (filterLang !== 'all') {
      filtered = filtered.filter(v => v.lang === filterLang);
    }
    
    if (sortBy === 'quality') {
      filtered.sort((a, b) => b.qualityScore - a.qualityScore);
    } else {
      filtered.sort((a, b) => new Date(b.releasedAt).getTime() - new Date(a.releasedAt).getTime());
    }
    
    return filtered;
  };

  const filteredVariants = getFilteredAndSortedVariants();
  const totalPages = Math.ceil(filteredVariants.length / CARDS_PER_PAGE);
  const paginatedVariants = filteredVariants.slice(
    (currentPage - 1) * CARDS_PER_PAGE,
    currentPage * CARDS_PER_PAGE
  );

  const getStatusIcon = (status: MTGCard['status']) => {
    switch (status) {
      case 'loaded':
        return <Check className="h-4 w-4 text-green-500" />;
      case 'loading':
        return <RefreshCw className="h-4 w-4 animate-spin text-indigo-500" />;
      case 'error':
        return <AlertTriangle className="h-4 w-4 text-red-500" />;
      default:
        return <div className="h-4 w-4 rounded-full bg-slate-300" />;
    }
  };

  return (
    <div className="flex h-[calc(100vh-200px)] gap-4 p-4">
      {/* Main Content Area */}
      <div className="flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-slate-900">
              Список карт ({cards.length})
            </h3>
            <div className="flex items-center gap-3">
              {loading && (
                <span className="text-sm text-slate-600">
                  Загрузка: {Math.round(loadProgress)}%
                </span>
              )}
              <div className="hidden items-center gap-2 md:flex">
                <button
                  onClick={handleAutoImprove}
                  disabled={autoImproveRunning}
                  className="flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-60"
                  title="Автоматически заменить карты на лучшие версии"
                >
                  <Sparkles className="h-4 w-4" />
                  Автоулучшить
                </button>
                <button
                  onClick={handleUndo}
                  disabled={actionHistory.length === 0}
                  className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  title="Отменить последнее действие"
                >
                  <Undo2 className="h-4 w-4" />
                  Отменить
                </button>
              </div>
              {/* View Mode Toggle */}
              <div className="flex rounded-lg border border-slate-300 bg-white p-1">
                <button
                  onClick={() => setViewMode('grid')}
                  className={cn(
                    'rounded-md px-3 py-1 text-sm font-medium transition-colors',
                    viewMode === 'grid' 
                      ? 'bg-indigo-600 text-white' 
                      : 'text-slate-600 hover:bg-slate-100'
                  )}
                >
                  <Grid className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={cn(
                    'rounded-md px-3 py-1 text-sm font-medium transition-colors',
                    viewMode === 'table' 
                      ? 'bg-indigo-600 text-white' 
                      : 'text-slate-600 hover:bg-slate-100'
                  )}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
          
          {/* Loading Progress */}
          {loading && (
            <div className="mt-3">
              <ProgressBar progress={loadProgress} label="Загрузка изображений..." />
            </div>
          )}
        </div>
        
        <div className="h-full overflow-y-auto pb-20">
          {viewMode === 'grid' ? (
            /* Grid View */
            <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {cards.map((card) => (
                <div
                  key={card.id}
                  className={cn(
                    'group relative cursor-pointer rounded-xl border-2 bg-white p-2 transition-all hover:shadow-lg',
                    selectedCard?.id === card.id
                      ? 'border-indigo-500 ring-2 ring-indigo-200'
                      : 'border-slate-200 hover:border-indigo-300'
                  )}
                  onClick={() => setSelectedCard(card)}
                >
                  {/* Status Badge */}
                  <div className="absolute right-3 top-3 z-10">
                    {getStatusIcon(card.status)}
                  </div>
                  
                  {/* Token Badge */}
                  {card.isToken && (
                    <div className="absolute left-3 top-3 z-10 rounded bg-purple-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      TOKEN
                    </div>
                  )}
                  
                  {/* Card Image */}
                  <div className="aspect-[63/88] overflow-hidden rounded-lg bg-slate-100">
                    {card.imageUrl ? (
                      <img
                        src={card.imageUrl}
                        alt={card.name}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : card.status === 'loading' ? (
                      <div className="flex h-full items-center justify-center">
                        <RefreshCw className="h-8 w-8 animate-spin text-indigo-400" />
                      </div>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center p-2 text-center">
                        <ImageOff className="mb-2 h-8 w-8 text-slate-300" />
                        <span className="text-xs text-slate-400">{card.name}</span>
                      </div>
                    )}
                  </div>
                  
                  {/* Card Info */}
                  <div className="mt-2 space-y-1">
                    <p className="truncate text-sm font-medium text-slate-900" title={card.name}>
                      {card.name}
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-500">
                        {card.setCode} #{card.collectorNumber}
                      </span>
                      <span className="text-xs font-medium text-slate-600">
                        ×{card.quantity}
                      </span>
                    </div>
                    {card.qualityScore && (
                      <span className={cn(
                        'inline-block rounded px-1.5 py-0.5 text-xs font-medium',
                        card.qualityScore >= 150 ? 'bg-green-100 text-green-700' :
                        card.qualityScore >= 100 ? 'bg-blue-100 text-blue-700' :
                        'bg-slate-100 text-slate-700'
                      )}>
                        Качество: {card.qualityScore}
                      </span>
                    )}
                  </div>
                  
                  {/* Replace Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleFindVariants(card);
                    }}
                    disabled={card.status === 'loading'}
                    className="mt-2 w-full rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Search className="mr-1 inline h-3 w-3" />
                    Заменить
                  </button>
                </div>
              ))}
            </div>
          ) : (
            /* Table View */
            <table className="w-full">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-2">№</th>
                  <th className="px-4 py-2">Превью</th>
                  <th className="px-4 py-2">Статус</th>
                  <th className="px-4 py-2">Кол-во</th>
                  <th className="px-4 py-2">Название</th>
                  <th className="px-4 py-2">Сет</th>
                  <th className="px-4 py-2">Номер</th>
                  <th className="px-4 py-2">Качество</th>
                  <th className="px-4 py-2">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cards.map((card, index) => (
                  <tr
                    key={card.id}
                    className={cn(
                      'hover:bg-slate-50 cursor-pointer transition-colors',
                      selectedCard?.id === card.id && 'bg-indigo-50'
                    )}
                    onClick={() => setSelectedCard(card)}
                  >
                    <td className="px-4 py-3 text-sm text-slate-500">{index + 1}</td>
                    <td className="px-4 py-3">
                      <div className="h-16 w-12 overflow-hidden rounded bg-slate-100">
                        {card.imageUrl ? (
                          <img src={card.imageUrl} className="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <div className="flex h-full items-center justify-center">
                            <ImageOff className="h-4 w-4 text-slate-300" />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">{getStatusIcon(card.status)}</td>
                    <td className="px-4 py-3 text-sm font-medium">{card.quantity}</td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">
                      <div className="flex flex-col">
                        <span>{card.name}</span>
                        {card.isToken && (
                          <span className="text-[10px] font-bold uppercase text-purple-600">Token</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600">{card.setCode}</td>
                    <td className="px-4 py-3 text-sm text-slate-600">{card.collectorNumber}</td>
                    <td className="px-4 py-3">
                      {card.qualityScore ? (
                        <span className={cn(
                          'rounded px-2 py-1 text-xs font-medium',
                          card.qualityScore >= 150 ? 'bg-green-100 text-green-700' :
                          card.qualityScore >= 100 ? 'bg-blue-100 text-blue-700' :
                          'bg-slate-100 text-slate-700'
                        )}>
                          {card.qualityScore}
                        </span>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFindVariants(card);
                        }}
                        disabled={card.status === 'loading'}
                        className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <Search className="mr-1 inline h-3 w-3" />
                        Заменить
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Preview Panel */}
      <div className="w-80 rounded-xl border border-slate-200 bg-white p-4">
        {selectedCard ? (
          <div className="space-y-4">
            <div className="aspect-[63/88] overflow-hidden rounded-xl bg-slate-100">
              {selectedCard.imageUrl ? (
                <img
                  src={selectedCard.imageUrl}
                  alt={selectedCard.name}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-slate-400">
                  <ImageOff className="mb-2 h-12 w-12" />
                  <span className="text-sm">Нет изображения</span>
                </div>
              )}
            </div>
            
            <div>
              <h4 className="font-semibold text-slate-900">{selectedCard.name}</h4>
              <p className="text-sm text-slate-500">
                {selectedCard.setCode} • #{selectedCard.collectorNumber}
              </p>
              {selectedCard.isToken && (
                <span className="mt-1 inline-block rounded bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-700">
                  TOKEN
                </span>
              )}
            </div>

            {selectedCard.selectedVersion && (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Сет:</span>
                  <span className="font-medium">{selectedCard.selectedVersion.setName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Язык:</span>
                  <span className="font-medium uppercase">{selectedCard.selectedVersion.lang}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Рамка:</span>
                  <span>{selectedCard.selectedVersion.frame}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">HD:</span>
                  <span>{selectedCard.selectedVersion.highresImage ? '✓ Да' : '✗ Нет'}</span>
                </div>
              </div>
            )}

            <button
              onClick={() => handleFindVariants(selectedCard)}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700"
            >
              <Search className="mr-2 inline h-4 w-4" />
              Найти варианты замены
            </button>

            <a
              href={`https://scryfall.com/search?q=!"${encodeURIComponent(selectedCard.name)}"`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-4 w-4" />
              Открыть на Scryfall
            </a>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-slate-400">
            <ImageOff className="mb-2 h-12 w-12" />
            <p className="text-sm">Выберите карту для просмотра</p>
          </div>
        )}
      </div>

      {/* Variants Modal */}
      {showVariants && selectedCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Выбор версии: {selectedCard.name}
                </h3>
                <p className="text-sm text-slate-500">
                  Найдено {filteredVariants.length} вариантов
                </p>
              </div>
              <button
                onClick={closeModal}
                className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {/* Filters */}
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-3">
              <div className="flex flex-wrap items-center gap-4">
                {/* High Res Filter */}
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={filterHighRes}
                    onChange={(e) => {
                      setFilterHighRes(e.target.checked);
                      setCurrentPage(1);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>Только HD</span>
                </label>

                {/* Language Filter */}
                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-600">Язык:</span>
                  <select
                    value={filterLang}
                    onChange={(e) => {
                      setFilterLang(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="all">Все</option>
                    <option value="en">English</option>
                    <option value="ru">Русский</option>
                    <option value="ja">日本語</option>
                    <option value="de">Deutsch</option>
                    <option value="fr">Français</option>
                    <option value="it">Italiano</option>
                    <option value="es">Español</option>
                    <option value="pt">Português</option>
                    <option value="ko">한국어</option>
                    <option value="zhs">简体中文</option>
                    <option value="zht">繁體中文</option>
                  </select>
                </div>

                {/* Sort */}
                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-600">Сортировка:</span>
                  <select
                    value={sortBy}
                    onChange={(e) => {
                      setSortBy(e.target.value as 'quality' | 'date');
                      setCurrentPage(1);
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="date">По дате (новые→старые)</option>
                    <option value="quality">По качеству</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Variants Grid */}
            <div className="max-h-[50vh] overflow-y-auto p-6">
              {loadingVariants ? (
                <div className="py-12">
                  <ProgressBar progress={variantsProgress} label="Загрузка вариантов..." />
                </div>
              ) : paginatedVariants.length > 0 ? (
                <div className="grid grid-cols-3 gap-4">
                  {paginatedVariants.map((variant) => (
                    <button
                      key={variant.id}
                      onClick={() => handleSelectVariant(variant)}
                      className={cn(
                        'group relative rounded-xl border-2 p-3 text-left transition-all hover:shadow-lg',
                        selectedCard.selectedVersion?.id === variant.id
                          ? 'border-green-500 bg-green-50 ring-2 ring-green-200'
                          : 'border-slate-200 hover:border-indigo-400'
                      )}
                    >
                      {/* Current badge */}
                      {selectedCard.selectedVersion?.id === variant.id && (
                        <div className="absolute -right-2 -top-2 z-10 rounded-full bg-green-500 p-1">
                          <Check className="h-4 w-4 text-white" />
                        </div>
                      )}
                      
                      <div className="aspect-[63/88] overflow-hidden rounded-lg bg-slate-100">
                        {variant.imageUris.small || variant.imageUris.normal ? (
                          <img
                            src={variant.imageUris.normal || variant.imageUris.small}
                            alt={variant.setName}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-slate-400">
                            <ImageOff className="h-8 w-8" />
                          </div>
                        )}
                      </div>
                      
                      <div className="mt-3 space-y-1">
                        <p className="truncate text-sm font-medium text-slate-900" title={variant.setName}>
                          {variant.setName}
                        </p>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>{variant.setCode.toUpperCase()} #{variant.collectorNumber}</span>
                          <span className="uppercase">{variant.lang}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500">
                            {new Date(variant.releasedAt).getFullYear()}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className={cn(
                              'rounded px-1.5 py-0.5 font-medium',
                              variant.qualityScore >= 150 ? 'bg-green-100 text-green-700' :
                              variant.qualityScore >= 100 ? 'bg-blue-100 text-blue-700' :
                              'bg-slate-100 text-slate-600'
                            )}>
                              {variant.qualityScore}
                            </span>
                            {variant.highresImage && (
                              <span className="rounded bg-purple-100 px-1.5 py-0.5 font-medium text-purple-700">
                                HD
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-slate-500">
                  {variants.length > 0 
                    ? 'Нет карт, соответствующих фильтрам' 
                    : 'Варианты не найдены'}
                </div>
              )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-4 border-t border-slate-200 bg-slate-50 px-6 py-3">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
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
                  className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                >
                  Вперёд
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
