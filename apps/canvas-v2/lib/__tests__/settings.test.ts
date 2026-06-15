import { describe, expect, it } from 'vitest';
import { CanvasAppSettingsRepository, normalizeCanvasAppSettings } from '../settings';
import { MemoryCanvasObjectStorage } from '../object-storage';

describe('Canvas V2 app settings', () => {
  it('normalizes invalid settings payloads', () => {
    expect(normalizeCanvasAppSettings({
      defaultChannelId: -1,
      fonts: [
        { family: 'Montserrat', stylesheetUrl: 'http://fonts.example.test/montserrat.css' },
        { family: 'Inter', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Inter' },
        { family: '', stylesheetUrl: 'https://example.test/empty.css' },
      ],
      themeMode: 'purple' as 'light',
    })).toEqual({
      defaultChannelId: null,
      fonts: [{ family: 'Inter', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Inter' }],
      themeMode: 'system',
    });
  });

  it('persists store-scoped shell preferences', async () => {
    const repository = new CanvasAppSettingsRepository(new MemoryCanvasObjectStorage());
    const storeHash = `test${crypto.randomUUID().slice(0, 8)}`;

    await expect(repository.getSettings(storeHash)).resolves.toEqual({
      defaultChannelId: null,
      fonts: [],
      themeMode: 'system',
    });
    await expect(repository.saveSettings(storeHash, {
      defaultChannelId: 3,
      fonts: [{ family: 'Montserrat', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Montserrat' }],
      themeMode: 'dark',
    })).resolves.toEqual({
      defaultChannelId: 3,
      fonts: [{ family: 'Montserrat', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Montserrat' }],
      themeMode: 'dark',
    });
    await expect(repository.getSettings(storeHash)).resolves.toEqual({
      defaultChannelId: 3,
      fonts: [{ family: 'Montserrat', stylesheetUrl: 'https://fonts.googleapis.com/css2?family=Montserrat' }],
      themeMode: 'dark',
    });
  });
});
