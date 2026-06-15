import { describe, expect, it } from 'vitest';
import { buildEditedMediaFilename, canEditMediaAsset } from '../client/image-editing';

describe('Canvas V2 client image editing helpers', () => {
  it('allows ready raster images with public URLs', () => {
    expect(canEditMediaAsset({ contentType: 'image/jpeg', filename: 'hero.jpg', publicUrl: '/hero.jpg', status: 'ready' })).toBe(true);
    expect(canEditMediaAsset({ contentType: 'image/png', filename: 'hero.png', publicUrl: '/hero.png', status: 'ready' })).toBe(true);
    expect(canEditMediaAsset({ contentType: 'image/webp', filename: 'hero.webp', publicUrl: '/hero.webp', status: 'ready' })).toBe(true);
  });

  it('blocks pending, URL-less, and unsupported image assets', () => {
    expect(canEditMediaAsset({ contentType: 'image/png', filename: 'hero.png', publicUrl: '/hero.png', status: 'pending' })).toBe(false);
    expect(canEditMediaAsset({ contentType: 'image/png', filename: 'hero.png', publicUrl: null, status: 'ready' })).toBe(false);
    expect(canEditMediaAsset({ contentType: 'image/gif', filename: 'hero.gif', publicUrl: '/hero.gif', status: 'ready' })).toBe(false);
    expect(canEditMediaAsset({ contentType: 'image/svg+xml', filename: 'hero.svg', publicUrl: '/hero.svg', status: 'ready' })).toBe(false);
  });

  it('builds deterministic edited filenames', () => {
    expect(buildEditedMediaFilename('Hero Image.Final.png', 'resize-1200')).toBe('Hero-Image.Final-1200w.webp');
    expect(buildEditedMediaFilename('Hero Image.Final.png', 'square')).toBe('Hero-Image.Final-square.webp');
    expect(buildEditedMediaFilename('$$$$.jpg', 'square', 'png')).toBe('image-square.png');
  });
});
