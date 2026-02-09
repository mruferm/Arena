import { cn } from '@/utils/cn';
import { FileUp, Edit3, Printer, Eye } from 'lucide-react';
import type { TabType } from '@/types';

interface TabsProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
}

const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
  { id: 'upload', label: 'Загрузка', icon: FileUp },
  { id: 'editor', label: 'Редактор', icon: Edit3 },
  { id: 'print', label: 'Печать', icon: Printer },
  { id: 'preview', label: 'Предпросмотр', icon: Eye },
];

export function Tabs({ activeTab, onTabChange }: TabsProps) {
  return (
    <div className="flex border-b border-slate-200 bg-white">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={cn(
              'flex items-center gap-2 px-6 py-4 text-sm font-medium transition-colors',
              'hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-inset',
              activeTab === tab.id
                ? 'border-b-2 border-indigo-600 text-indigo-600'
                : 'text-slate-600'
            )}
          >
            <Icon className="h-4 w-4" />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
