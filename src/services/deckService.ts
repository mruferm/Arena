import type { MTGCard } from '@/types';
import { scryfallService } from '@/services/scryfall';
import { expandCardsByQuantity } from '@/utils/cardUtils';

export async function resolveCardList(
  cards: MTGCard[],
  onProgress?: (progress: number) => void
): Promise<MTGCard[]> {
  const expanded = expandCardsByQuantity(cards);
  const updated = [...expanded];

  for (let i = 0; i < updated.length; i++) {
    const card = updated[i];

    const version = await scryfallService.searchBestPrint(card.name, card.setCode);
    if (version) {
      updated[i] = {
        ...card,
        status: 'loaded',
        selectedVersion: version,
        imageUrl: version.imageUris.png || version.imageUris.large || version.imageUris.normal,
        qualityScore: version.qualityScore,
        setCode: version.setCode.toUpperCase(),
        collectorNumber: version.collectorNumber,
      };
    } else {
      updated[i] = {
        ...card,
        status: 'error',
        errorMessage: 'Карта не найдена',
      };
    }

    onProgress?.(((i + 1) / updated.length) * 100);
  }

  return updated;
}
