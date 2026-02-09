import type { MTGCard } from '@/types';

export const expandCardsByQuantity = (cards: MTGCard[]) => {
  const expanded: MTGCard[] = [];
  cards.forEach((card) => {
    const qty = Math.max(1, card.quantity || 1);
    for (let i = 0; i < qty; i += 1) {
      expanded.push({ ...card, id: `${card.id}-${i}`, quantity: 1 });
    }
  });
  return expanded;
};

export const countTotalCopies = (cards: MTGCard[]) =>
  cards.reduce((sum, card) => sum + Math.max(1, card.quantity || 1), 0);
