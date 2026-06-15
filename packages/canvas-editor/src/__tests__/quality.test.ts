import { describe, expect, it } from 'vitest';
import { analyzeCanvasQuality } from '../quality';

describe('Canvas quality analysis', () => {
  it('blocks unsafe output and scores warning-only output', () => {
    expect(analyzeCanvasQuality('<script>alert(1)</script>', '').snapshot.grade).toBe('blocked');
    const report = analyzeCanvasQuality('<img src="/x.jpg"><p>Lorem ipsum</p>', '');
    expect(report.snapshot.warningCount).toBe(2);
    expect(report.snapshot.score).toBe(80);
  });
});
