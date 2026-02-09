type CachedImage = {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  timestamp: number;
};

const CACHE_TTL = 1000 * 60 * 60 * 24; // 24 hours

class ImageCache {
  private cache = new Map<string, CachedImage>();
  private pending = new Map<string, Promise<CachedImage>>();

  private async blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsDataURL(blob);
    });
  }

  private guessFormat(blob: Blob, url?: string): 'PNG' | 'JPEG' {
    if (blob.type === 'image/png') return 'PNG';
    if (blob.type === 'image/jpeg') return 'JPEG';
    if (url && url.toLowerCase().includes('.png')) return 'PNG';
    return 'JPEG';
  }

  private isFresh(entry: CachedImage) {
    return Date.now() - entry.timestamp < CACHE_TTL;
  }

  async get(url: string): Promise<CachedImage> {
    const cached = this.cache.get(url);
    if (cached && this.isFresh(cached)) {
      return cached;
    }

    const pending = this.pending.get(url);
    if (pending) return pending;

    const promise = (async () => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Image fetch failed: ${response.status}`);
      }
      const blob = await response.blob();
      const dataUrl = await this.blobToDataUrl(blob);
      const format = this.guessFormat(blob, url);
      const entry = { dataUrl, format, timestamp: Date.now() };
      this.cache.set(url, entry);
      this.pending.delete(url);
      return entry;
    })();

    this.pending.set(url, promise);
    return promise;
  }

  clear() {
    this.cache.clear();
    this.pending.clear();
  }
}

export const imageCache = new ImageCache();
export type { CachedImage };
