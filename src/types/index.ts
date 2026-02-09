export interface MTGCard {
  id: string;
  name: string;
  setCode: string;
  collectorNumber: string;
  quantity: number;
  isCommander: boolean;
  isCompanion: boolean;
  isToken: boolean;
  layout: string;
  oracleId?: string;
  imageUrl?: string;
  imageUris?: CardImageUris;
  highresImage?: boolean;
  lang?: string;
  releasedAt?: string;
  borderColor?: string;
  frame?: string;
  digital?: boolean;
  nonfoil?: boolean;
  rarity?: string;
  qualityScore?: number;
  selectedVersion?: CardVersion;
  allVersions?: CardVersion[];
  status: 'loading' | 'loaded' | 'error' | 'pending';
  errorMessage?: string;
  bleed?: number; // Add bleed per card if needed, but we'll use global
}

export interface CardImageUris {
  small?: string;
  normal?: string;
  large?: string;
  png?: string;
  border_crop?: string;
}

export interface CardVersion {
  id: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  imageUris: CardImageUris;
  highresImage: boolean;
  lang: string;
  releasedAt: string;
  borderColor: string;
  frame: string;
  digital: boolean;
  nonfoil: boolean;
  rarity: string;
  qualityScore: number;
}

export interface PrintSettings {
  paperSize: 'a4' | 'letter' | 'a3' | 'legal' | 'custom';
  orientation: 'portrait' | 'landscape';
  customWidth: number;
  customHeight: number;
  dpi: number;
  scale: number;
  bleed: number;
  columns: number;
  rows: number;
  horizontalGap: number;
  verticalGap: number;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  backgroundColor: string;
  cropMarks: boolean;
  cutLines: boolean;
  roundedCorners: boolean;
  shadowEffect: boolean;
  includeCardName: boolean;
  includeSetInfo: boolean;
  cardBleed: number; // Pixels to crop from card edges
}

export interface CachedCard {
  data: CardVersion;
  timestamp: number;
}

export type TabType = 'upload' | 'editor' | 'print' | 'preview';

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperSize: 'a4',
  orientation: 'portrait',
  customWidth: 8.27,
  customHeight: 11.69,
  dpi: 300,
  scale: 100,
  bleed: 0,
  columns: 3,
  rows: 3,
  horizontalGap: 10,
  verticalGap: 10,
  marginTop: 50,
  marginBottom: 50,
  marginLeft: 50,
  marginRight: 50,
  backgroundColor: '#FFFFFF',
  cropMarks: true,
  cutLines: false,
  roundedCorners: false,
  shadowEffect: false,
  includeCardName: false,
  includeSetInfo: false,
  cardBleed: 0,
};

export const PAPER_SIZES: Record<string, { width: number; height: number; name: string }> = {
  a4: { width: 8.27, height: 11.69, name: 'A4' },
  letter: { width: 8.5, height: 11, name: 'Letter' },
  a3: { width: 11.69, height: 16.54, name: 'A3' },
  legal: { width: 8.5, height: 14, name: 'Legal' },
  custom: { width: 8.27, height: 11.69, name: 'Custom' },
};
