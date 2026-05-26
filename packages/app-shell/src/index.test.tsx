import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  AppShellProvider,
  parseInitialChannelId,
  useAppShell,
} from './index';

afterEach(() => {
  cleanup();
  window.history.pushState({}, '', '/');
});

function Probe() {
  const { channelId, plan, setChannelId } = useAppShell<{ tier: string }>();

  return (
    <button type="button" onClick={() => setChannelId(channelId + 1)}>
      {channelId}:{plan?.tier ?? 'none'}
    </button>
  );
}

describe('parseInitialChannelId', () => {
  it('parses channel ID from URL search params', () => {
    expect(parseInitialChannelId('?channel=12', 1)).toBe(12);
    expect(parseInitialChannelId(new URLSearchParams('channel=3'), 1)).toBe(3);
  });

  it('uses the fallback when channel is missing or invalid', () => {
    expect(parseInitialChannelId('', 4)).toBe(4);
    expect(parseInitialChannelId('?channel=not-a-number', 4)).toBe(4);
  });
});

describe('AppShellProvider', () => {
  it('seeds channel state from the current URL and propagates plan data', () => {
    window.history.pushState({}, '', '/?channel=7');

    render(
      <AppShellProvider plan={{ tier: 'pro' }} defaultChannelId={1}>
        <Probe />
      </AppShellProvider>,
    );

    expect(screen.getByRole('button').textContent).toBe('7:pro');
  });

  it('re-renders consumers when the active channel changes', () => {
    window.history.pushState({}, '', '/');

    render(
      <AppShellProvider plan={{ tier: 'starter' }} defaultChannelId={2}>
        <Probe />
      </AppShellProvider>,
    );

    const button = screen.getByRole('button');

    expect(button.textContent).toBe('2:starter');

    fireEvent.click(button);

    expect(button.textContent).toBe('3:starter');
  });

  it('propagates plan changes without resetting channel state', () => {
    window.history.pushState({}, '', '/?channel=5');

    const { rerender } = render(
      <AppShellProvider plan={{ tier: 'starter' }} defaultChannelId={1}>
        <Probe />
      </AppShellProvider>,
    );

    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('6:starter');

    rerender(
      <AppShellProvider plan={{ tier: 'plus' }} defaultChannelId={1}>
        <Probe />
      </AppShellProvider>,
    );

    expect(screen.getByRole('button').textContent).toBe('6:plus');
  });
});
