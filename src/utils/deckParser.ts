import type { MTGCard } from '@/types';

export interface ParseResult {
  cards: MTGCard[];
  errors: string[];
  warnings: string[];
}

// Regex patterns for different decklist formats
const CARD_LINE_REGEX = /^(?:(\d+)\s+)?(.+?)(?:\s+\(([A-Za-z0-9]{2,5})\))?(?:\s+(\d+[a-zA-Z]?))?\s*$/;

export function parseDecklist(content: string): ParseResult {
  const lines = content.split('\n');
  const cards: MTGCard[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenCards = new Map<string, number>(); // Track duplicates

  lines.forEach((line, index) => {
    const lineNum = index + 1;
    const trimmedLine = line.trim();
    
    // Skip empty lines and comments
    if (!trimmedLine || trimmedLine.startsWith('#') || trimmedLine.startsWith('//')) {
      return;
    }

    // Remove inline comments
    const lineWithoutComments = trimmedLine.split('#')[0].trim();
    if (!lineWithoutComments) return;

    try {
      const parsed = parseCardLine(lineWithoutComments);
      if (parsed && parsed.name) {
        const cacheKey = `${parsed.name}|${parsed.setCode}|${parsed.collectorNumber}`;
        
        if (seenCards.has(cacheKey)) {
          // Merge quantities for duplicates
          const existingIndex = seenCards.get(cacheKey)!;
          cards[existingIndex].quantity += parsed.quantity || 1;
          warnings.push(`Строка ${lineNum}: Дубликат карты "${parsed.name}" объединен с существующей`);
        } else {
          const card: MTGCard = {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            name: parsed.name,
            setCode: parsed.setCode || '',
            collectorNumber: parsed.collectorNumber || '',
            quantity: parsed.quantity || 1,
            isCommander: parsed.isCommander || false,
            isCompanion: parsed.isCompanion || false,
            isToken: parsed.isToken || false,
            layout: parsed.layout || 'normal',
            status: 'pending',
          };
          seenCards.set(cacheKey, cards.length);
          cards.push(card);
        }
      } else {
        warnings.push(`Строка ${lineNum}: Не удалось распознать формат "${trimmedLine}"`);
      }
    } catch (error) {
      errors.push(`Строка ${lineNum}: Ошибка парсинга - ${error}`);
    }
  });

  return { cards, errors, warnings };
}

function parseCardLine(line: string): Partial<MTGCard> | null {
  // Try standard format: "1 Sol Ring (CMM) 123"
  const match = line.match(CARD_LINE_REGEX);
  if (!match) return null;

  const [, quantityStr, name, setCode, collectorNumber] = match;
  const quantity = parseInt(quantityStr || '1', 10);
  
  if (!name || quantity < 1 || quantity > 100) {
    return null;
  }

  // Check for commander/companion/token markers
  const cleanName = name.trim();
  const isCommander = cleanName.toLowerCase().includes('*commander*') || 
                      line.toLowerCase().includes('#commander');
  const isCompanion = cleanName.toLowerCase().includes('*companion*');
  const isToken = cleanName.toLowerCase().includes('*token*') ||
                  cleanName.toLowerCase().includes('token');
  
  // Remove markers from name
  const finalName = cleanName
    .replace(/\*commander\*/gi, '')
    .replace(/\*companion\*/gi, '')
    .replace(/\*token\*/gi, '')
    .trim();

  return {
    name: finalName,
    setCode: setCode?.toUpperCase() || '',
    collectorNumber: collectorNumber || '',
    quantity: Math.min(quantity, 100),
    isCommander,
    isCompanion,
    isToken,
    layout: isToken ? 'token' : 'normal',
  };
}

export function generateDecklistLine(card: MTGCard): string {
  let line = `${card.quantity} ${card.name}`;
  if (card.setCode) {
    line += ` (${card.setCode})`;
    if (card.collectorNumber) {
      line += ` ${card.collectorNumber}`;
    }
  }
  if (card.isCommander) line += ' #commander';
  if (card.isCompanion) line += ' #companion';
  if (card.isToken) line += ' #token';
  return line;
}

export function validateCardData(card: Partial<MTGCard>): string[] {
  const errors: string[] = [];
  
  if (!card.name || card.name.trim().length === 0) {
    errors.push('Отсутствует название карты');
  }
  
  if (card.quantity !== undefined) {
    if (card.quantity < 1) errors.push('Количество должно быть не менее 1');
    if (card.quantity > 100) errors.push('Количество не может превышать 100');
  }
  
  if (card.setCode && !/^[A-Za-z0-9]{2,5}$/.test(card.setCode)) {
    errors.push(`Некорректный код сета: ${card.setCode}`);
  }
  
  if (card.collectorNumber && !/^\d+[a-zA-Z]?$/.test(card.collectorNumber)) {
    errors.push(`Некорректный номер карты: ${card.collectorNumber}`);
  }
  
  return errors;
}

export function detectFormat(content: string): 'text' | 'arena' | 'unknown' {
  const lines = content.split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
  if (lines.length === 0) return 'unknown';
  
  // Check for Arena format (has set codes in parentheses)
  const arenaPattern = /^\d+\s+.+\s+\([A-Z0-9]{3}\)\s*\d*$/;
  const arenaMatches = lines.filter(l => arenaPattern.test(l.trim())).length;
  
  if (arenaMatches > lines.length * 0.5) {
    return 'arena';
  }
  
  // Check for simple text format
  const textPattern = /^\d*\s*.+$/;
  const textMatches = lines.filter(l => textPattern.test(l.trim())).length;
  
  if (textMatches > lines.length * 0.5) {
    return 'text';
  }
  
  return 'unknown';
}
