import { describe, expect, it } from 'vitest';
import { resolvePreviewUrl } from '../client/App';

describe('Canvas V2 client preview links', () => {
  it('keeps absolute preview URLs unchanged', () => {
    expect(resolvePreviewUrl('https://store.example.test/about/', 'https://other.example.test')).toBe('https://store.example.test/about/');
  });

  it('resolves relative preview paths against the selected channel site URL', () => {
    expect(resolvePreviewUrl('/about/', 'https://store.example.test')).toBe('https://store.example.test/about/');
  });

  it('falls back to the adapter URL when no channel site URL is available', () => {
    expect(resolvePreviewUrl('/about/', null)).toBe('/about/');
  });
});
