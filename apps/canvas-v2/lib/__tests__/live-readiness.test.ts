import { describe, expect, it } from 'vitest';
import { getCanvasLiveReadinessReport } from '../live-readiness';

/** Builds the minimum live env shape without leaking real credentials into tests. */
function liveEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    AUTH_CALLBACK: 'https://canvas-v2.example.test/api/auth',
    CANVAS_V2_TARGET_ADAPTER: 'bigcommerce',
    CLIENT_ID: 'client-id',
    CLIENT_SECRET: 'client-secret',
    CANVAS_V2_STORAGE_ADAPTER: 'r2',
    DATABASE_URL: 'postgres://user:pass@example.test:5432/canvas',
    JWT_KEY: 'x'.repeat(32),
    R2_ACCESS_KEY_ID: 'key',
    R2_BUCKET: 'bucket',
    R2_ENDPOINT: 'https://r2.example.test',
    R2_SECRET_ACCESS_KEY: 'secret',
    TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    ...overrides,
  };
}

describe('Canvas V2 live readiness', () => {
  it('reports fixture mode as not ready for BigCommerce smoke tests', () => {
    const report = getCanvasLiveReadinessReport({});

    expect(report.mode).toBe('fixture');
    expect(report.readyForBigCommerceSmoke).toBe(false);
    expect(report.checks.find((check) => check.key === 'target-adapter')).toMatchObject({
      ok: false,
    });
  });

  it('reports live mode ready when required env shape is present', () => {
    const report = getCanvasLiveReadinessReport(liveEnv());

    expect(report.mode).toBe('bigcommerce');
    expect(report.readyForBigCommerceSmoke).toBe(true);
  });

  it('requires R2 env when BigCommerce live mode is enabled', () => {
    const report = getCanvasLiveReadinessReport(liveEnv({
      R2_ACCESS_KEY_ID: '',
      R2_BUCKET: '',
      R2_ENDPOINT: '',
      R2_SECRET_ACCESS_KEY: '',
    }));

    expect(report.readyForBigCommerceSmoke).toBe(false);
    expect(report.checks.filter((check) => check.key.startsWith('env:R2_')).map((check) => check.ok)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
});
