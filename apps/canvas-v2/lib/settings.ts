/**
 * @module settings
 * Store-scoped Canvas V2 app-shell settings. These preferences are separate
 * from editor project JSON so changing the shell UI never mutates page content.
 */
import { getCanvasObjectStorage, type CanvasObjectStorage } from './object-storage';

export type CanvasThemeMode = 'dark' | 'light' | 'system';

export interface CanvasFontSource {
  family: string;
  stylesheetUrl: string;
}

export interface CanvasAppSettings {
  defaultChannelId: number | null;
  fonts: CanvasFontSource[];
  themeMode: CanvasThemeMode;
}

const DEFAULT_SETTINGS: CanvasAppSettings = {
  defaultChannelId: null,
  fonts: [],
  themeMode: 'system',
};

/** Object-storage key for one store's app-shell preferences. */
function settingsKey(storeHash: string): string {
  return `stores/${storeHash}/settings/app-shell.json`;
}

/** Validates theme mode values from client payloads before persistence. */
function parseThemeMode(value: unknown): CanvasThemeMode {
  return value === 'dark' || value === 'light' || value === 'system' ? value : DEFAULT_SETTINGS.themeMode;
}

/** Allows only merchant-hosted stylesheet URLs that can load directly in BC storefronts. */
function normalizeFontUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Normalizes merchant font entries while avoiding duplicate family/url pairs. */
function normalizeFontSources(value: unknown): CanvasFontSource[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const fonts: CanvasFontSource[] = [];
  for (const item of value) {
    const family = typeof item === 'object' && item && 'family' in item ? String(item.family).trim() : '';
    const stylesheetUrl = typeof item === 'object' && item && 'stylesheetUrl' in item ? normalizeFontUrl(item.stylesheetUrl) : null;
    if (!family || !stylesheetUrl) continue;

    const key = `${family.toLowerCase()}|${stylesheetUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fonts.push({ family, stylesheetUrl });
    if (fonts.length >= 20) break;
  }
  return fonts;
}

/** Normalizes untrusted settings payloads into the persisted settings contract. */
export function normalizeCanvasAppSettings(input: Record<string, unknown> | Partial<CanvasAppSettings> | null | undefined): CanvasAppSettings {
  const defaultChannelId = typeof input?.defaultChannelId === 'number' && Number.isInteger(input.defaultChannelId) && input.defaultChannelId > 0
    ? input.defaultChannelId
    : null;

  return {
    defaultChannelId,
    fonts: normalizeFontSources(input?.fonts),
    themeMode: parseThemeMode(input?.themeMode),
  };
}

/** JSON-object backed settings repository for local memory and future R2 storage. */
export class CanvasAppSettingsRepository {
  constructor(private readonly storage: CanvasObjectStorage = getCanvasObjectStorage()) {}

  async getSettings(storeHash: string): Promise<CanvasAppSettings> {
    return normalizeCanvasAppSettings((await this.storage.getJson<CanvasAppSettings>(settingsKey(storeHash)))?.value ?? DEFAULT_SETTINGS);
  }

  async saveSettings(storeHash: string, settings: Record<string, unknown> | Partial<CanvasAppSettings>): Promise<CanvasAppSettings> {
    const normalized = normalizeCanvasAppSettings(settings);
    await this.storage.putJson(settingsKey(storeHash), normalized);
    return normalized;
  }
}

let settingsRepository: CanvasAppSettingsRepository | null = null;

/** Returns the active app-shell settings repository. */
export function getCanvasAppSettingsRepository(): CanvasAppSettingsRepository {
  settingsRepository ??= new CanvasAppSettingsRepository();
  return settingsRepository;
}
