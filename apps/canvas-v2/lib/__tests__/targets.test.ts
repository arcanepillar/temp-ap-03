import { describe, expect, it } from 'vitest';
import { buildTargetKey, parseTargetKind, requiresStorewidePublishWarning } from '../targets';

describe('Canvas V2 targets', () => {
  it('validates target kinds and storewide warning requirements', () => {
    expect(parseTargetKind('product')).toBe('product');
    expect(parseTargetKind('order')).toBeNull();
    expect(requiresStorewidePublishWarning('product')).toBe(true);
    expect(requiresStorewidePublishWarning('content_page')).toBe(false);
    expect(buildTargetKey(2, 'blog_post', '15')).toBe('channel_2/blog_post/15');
  });
});
