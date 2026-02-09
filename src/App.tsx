import { useState } from 'react';
import { Tabs } from '@/components/Tabs';
import { UploadTab } from '@/components/UploadTab';
import { EditorTab } from '@/components/EditorTab';
import { PrintTab } from '@/components/PrintTab';
import { PreviewTab } from '@/components/PreviewTab';
import type { MTGCard, PrintSettings, TabType } from '@/types';
import { DEFAULT_PRINT_SETTINGS } from '@/types';
import { Sparkles } from 'lucide-react';

export function App() {
  const [activeTab, setActiveTab] = useState<TabType>('upload');
  const [cards, setCards] = useState<MTGCard[]>([]);
  const [printSettings, setPrintSettings] = useState<PrintSettings>(DEFAULT_PRINT_SETTINGS);

  const handleCardsLoaded = (newCards: MTGCard[]) => {
    setCards(newCards);
    setActiveTab('editor');
  };

  const handleCardsUpdate = (updatedCards: MTGCard[]) => {
    setCards(updatedCards);
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 shadow-lg shadow-indigo-200">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">MTG Proxies Master</h1>
              <p className="text-sm text-slate-500">Создание прокси-карт для Magic: The Gathering</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right text-sm">
              <span className="text-slate-500">Карт в колоде: </span>
              <span className="font-semibold text-slate-900">{cards.length}</span>
            </div>
            <div className="text-right text-sm">
              <span className="text-slate-500">Готово: </span>
              <span className="font-semibold text-green-600">
                {cards.filter(c => c.status === 'loaded').length}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <Tabs activeTab={activeTab} onTabChange={setActiveTab} />

      {/* Content */}
      <main className="flex-1 overflow-hidden">
        {activeTab === 'upload' && (
          <UploadTab onCardsLoaded={handleCardsLoaded} />
        )}
        {activeTab === 'editor' && (
          <EditorTab cards={cards} onCardsUpdate={handleCardsUpdate} />
        )}
        {activeTab === 'print' && (
          <PrintTab 
            cards={cards}
            settings={printSettings} 
            onSettingsChange={setPrintSettings}
            cardCount={cards.filter(c => c.status === 'loaded').length}
            totalCopies={cards.reduce((sum, card) => sum + Math.max(1, card.quantity || 1), 0)}
          />
        )}
        {activeTab === 'preview' && (
          <PreviewTab cards={cards} settings={printSettings} />
        )}
      </main>
    </div>
  );
}
