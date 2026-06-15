import { describe, expect, it } from 'vitest';
import { canCreateTarget, getTargetLimit } from '../quotas';

describe('Canvas V2 quotas', () => {
  it('enforces per-target limits', () => {
    expect(canCreateTarget('free', 'content_page', 0)).toBe(true);
    expect(canCreateTarget('free', 'content_page', 1)).toBe(false);
    expect(canCreateTarget('starter', 'product', 9)).toBe(true);
    expect(canCreateTarget('starter', 'product', 10)).toBe(false);
  });

  it('treats unlimited page quotas as null', () => {
    expect(getTargetLimit('pro', 'content_page')).toBeNull();
    expect(canCreateTarget('pro', 'content_page', 1000)).toBe(true);
  });
});
