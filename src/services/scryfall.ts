import type { CardVersion } from '@/types';

const SCRYFALL_API_BASE = 'https://api.scryfall.com';
const CACHE_DURATION = 7 * 24 * 60 * 60 * 1000; // 7 days

class ScryfallService {
  private cache: Map<string, { data: any; timestamp: number }> = new Map();
  private lastRequestTime = 0;
  private readonly minRequestInterval = 100; // 100ms between requests

  private async rateLimitDelay(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    if (timeSinceLastRequest < this.minRequestInterval) {
      await new Promise(resolve => setTimeout(resolve, this.minRequestInterval - timeSinceLastRequest));
    }
    this.lastRequestTime = Date.now();
  }

  private async fetchWithRetry(url: string, retries = 3): Promise<any> {
    for (let i = 0; i < retries; i++) {
      try {
        await this.rateLimitDelay();
        const response = await fetch(url);
        
        if (response.status === 429) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          continue;
        }
        
        if (!response.ok) {
          if (response.status >= 500 && i < retries - 1) {
            await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
            continue;
          }
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        return await response.json();
      } catch (error) {
        if (i === retries - 1) throw error;
        await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
      }
    }
    throw new Error('Max retries exceeded');
  }

  private getCacheKey(setCode: string, collectorNumber: string): string {
    return `${setCode.toLowerCase()}/${collectorNumber.toLowerCase()}`;
  }

  private getFromCache(key: string): any | null {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
      return cached.data;
    }
    return null;
  }

  private setCache(key: string, data: any): void {
    this.cache.set(key, { data, timestamp: Date.now() });
  }

  async getCardBySetNumber(setCode: string, collectorNumber: string): Promise<CardVersion | null> {
    const cacheKey = this.getCacheKey(setCode, collectorNumber);
    const cached = this.getFromCache(cacheKey);
    if (cached) return this.parseCardVersion(cached);

    try {
      const data = await this.fetchWithRetry(
        `${SCRYFALL_API_BASE}/cards/${setCode.toLowerCase()}/${collectorNumber.toLowerCase()}`
      );
      this.setCache(cacheKey, data);
      return this.parseCardVersion(data);
    } catch (error) {
      // Try searching by set and name if direct lookup fails
      return null;
    }
  }

  async searchCardByName(name: string, setCode?: string): Promise<CardVersion | null> {
    const cacheKey = `search:${name.toLowerCase()}:${setCode?.toLowerCase() || 'any'}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return this.parseCardVersion(cached);

    try {
      let query = `!"${name}"`;
      if (setCode) query += ` set:${setCode}`;

      const data = await this.fetchWithRetry(
        `${SCRYFALL_API_BASE}/cards/search?q=${encodeURIComponent(query)}&unique=prints`
      );

      if (data.data && data.data.length > 0) {
        // Sort by quality and return best version
        const versions = data.data.map((c: any) => this.parseCardVersion(c));
        const bestVersion = versions.sort((a: CardVersion, b: CardVersion) =>
          b.qualityScore - a.qualityScore
        )[0];
        this.setCache(cacheKey, data.data[0]);
        return bestVersion;
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  async searchBestPrint(name: string, setCode?: string): Promise<CardVersion | null> {
    const cacheKey = `best:${name.toLowerCase()}:${setCode?.toLowerCase() || 'any'}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return this.parseCardVersion(cached);

    const all = await this.getAllPrintings(name, setCode);
    if (all.length === 0) return null;

    const best = all.sort((a, b) => b.qualityScore - a.qualityScore)[0];
    this.setCache(cacheKey, {
      id: best.id,
      set: best.setCode,
      set_name: best.setName,
      collector_number: best.collectorNumber,
      image_uris: best.imageUris,
      highres_image: best.highresImage,
      lang: best.lang,
      released_at: best.releasedAt,
      border_color: best.borderColor,
      frame: best.frame,
      digital: best.digital,
      nonfoil: best.nonfoil,
      rarity: best.rarity,
    });
    return best;
  }

  async getAllPrintings(name: string, setCode?: string): Promise<CardVersion[]> {
    try {
      const query = setCode ? `!"${name}" set:${setCode}` : `!"${name}"`;
      let url = `${SCRYFALL_API_BASE}/cards/search?q=${encodeURIComponent(query)}&unique=prints&order=released&dir=desc`;

      const all: CardVersion[] = [];
      let safety = 0;

      while (url && safety < 10) {
        const data = await this.fetchWithRetry(url);
        if (data.data && data.data.length > 0) {
          all.push(...data.data.map((c: any) => this.parseCardVersion(c)));
        }
        url = data.has_more ? data.next_page : '';
        safety += 1;
      }

      return all.sort((a: CardVersion, b: CardVersion) => b.qualityScore - a.qualityScore);
    } catch (error) {
      return [];
    }
  }

  private parseCardVersion(data: any): CardVersion {
    const imageUris = data.image_uris || data.card_faces?.[0]?.image_uris || {};
    
    return {
      id: data.id,
      setCode: data.set,
      setName: data.set_name,
      collectorNumber: data.collector_number,
      imageUris: {
        small: imageUris.small,
        normal: imageUris.normal,
        large: imageUris.large,
        png: imageUris.png,
        border_crop: imageUris.border_crop,
      },
      highresImage: data.highres_image || false,
      lang: data.lang || 'en',
      releasedAt: data.released_at,
      borderColor: data.border_color,
      frame: data.frame,
      digital: data.digital || false,
      nonfoil: data.nonfoil !== false,
      rarity: data.rarity,
      qualityScore: this.calculateQualityScore(data),
    };
  }

  private calculateQualityScore(data: any): number {
    let score = 0;
    
    // High resolution bonus
    if (data.highres_image) score += 100;
    
    // PNG format bonus
    if (data.image_uris?.png) score += 50;
    
    // Border color
    if (data.border_color === 'black') score += 20;
    else if (data.border_color === 'white') score += 10;
    
    // Frame version
    if (data.frame === '2015') score += 15;
    else if (data.frame === 'future') score += 10;
    
    // Not digital
    if (!data.digital) score += 10;
    
    // Language preference (English base, Russian bonus for some users)
    if (data.lang === 'en') score += 5;
    else if (data.lang === 'ru') score += 3;
    
    // Nonfoil preference for proxies
    if (data.nonfoil !== false) score += 5;
    
    // Recency bonus
    if (data.released_at) {
      const year = new Date(data.released_at).getFullYear();
      score += Math.max(0, (year - 2000) * 0.5);
    }
    
    return Math.round(score);
  }

  clearCache(): void {
    this.cache.clear();
  }

  getCacheStats(): { size: number; entries: number } {
    return {
      size: JSON.stringify(this.cache).length,
      entries: this.cache.size,
    };
  }
}

export const scryfallService = new ScryfallService();
