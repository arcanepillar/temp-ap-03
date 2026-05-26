import { describe, expect, it } from 'vitest';
import {
  APP_SESSION_COOKIE,
  createClearSessionCookieHeader,
  createSessionCookieHeader,
  getCookieValue,
  isTokenExpired,
  shouldRedirectToLaunchRequired,
} from './index';

const encodePayload = (payload: unknown) =>
  Buffer.from(JSON.stringify(payload)).toString('base64url');

describe('@arcane/embed token expiry helper', () => {
  it('detects expired unsigned JWT-like payloads', () => {
    const token = `x.${encodePayload({ exp: 1 })}.x`;

    expect(isTokenExpired(token)).toBe(true);
  });

  it('allows future unsigned JWT-like payloads', () => {
    const token = `x.${encodePayload({ exp: Math.floor(Date.now() / 1000) + 60 })}.x`;

    expect(isTokenExpired(token)).toBe(false);
  });
});

describe('@arcane/embed framework-neutral helpers', () => {
  it('serializes and reads the embedded app session cookie', () => {
    const header = createSessionCookieHeader('signed.token.value', APP_SESSION_COOKIE, 'https://apps.example.com/load');

    expect(header).toContain('bc_app_session=signed.token.value');
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=None');
    expect(header).toContain('Secure');
    expect(header).toContain('Partitioned');
    expect(getCookieValue(header, APP_SESSION_COOKIE)).toBe('signed.token.value');
  });

  it('serializes a clearing cookie with Max-Age zero', () => {
    const header = createClearSessionCookieHeader(APP_SESSION_COOKIE, 'https://apps.example.com/load');

    expect(header).toContain('bc_app_session=');
    expect(header).toContain('Max-Age=0');
  });

  it('redirects HTML document requests without a valid session', () => {
    const request = new Request('https://apps.example.com/duplicate', {
      headers: { accept: 'text/html' },
    });

    expect(shouldRedirectToLaunchRequired(request)).toBe(true);
  });

  it('passes non-HTML requests through the embed entry decision', () => {
    const request = new Request('https://apps.example.com/api/plan', {
      headers: { accept: 'application/json' },
    });

    expect(shouldRedirectToLaunchRequired(request)).toBe(false);
  });
});
