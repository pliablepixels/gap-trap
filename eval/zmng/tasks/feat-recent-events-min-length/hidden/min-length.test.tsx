import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';

// Honors any numeric length-like filter the hook passes, so filtering on the
// server (a new EventFilters field) and filtering in the hook both pass. The
// rest of the module stays real, with the newest-event probe answered here,
// so a hook that also asks for the monitor's newest event still works.
vi.mock('../api/events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/events')>()),
  getMonitorEventsSince: vi.fn(async () => ({ count: 4, newest: '2025-01-01 10:00:00' })),
  getEvents: vi.fn(async (_c: unknown, _p: unknown, filters: Record<string, unknown> = {}) => {
    const all = [
      { Event: { Id: '1', Length: '1.5', StartDateTime: '2025-01-01 10:00:00', EndDateTime: '2025-01-01 10:01:00' } },
      { Event: { Id: '2', Length: '30.00', StartDateTime: '2025-01-01 09:00:00', EndDateTime: '2025-01-01 09:01:00' } },
      { Event: { Id: '3', Length: '5', StartDateTime: '2025-01-01 08:00:00', EndDateTime: '2025-01-01 08:01:00' } },
      { Event: { Id: '4', Length: '4.9', StartDateTime: '2025-01-01 07:00:00', EndDateTime: '2025-01-01 07:01:00' } },
    ];
    const key = Object.keys(filters).find((k) => /len/i.test(k) && typeof filters[k] === 'number');
    const min = key ? (filters[key] as number) : 0;
    return { events: all.filter((e) => Number(e.Event.Length) >= min) };
  }),
}));
vi.mock('../api/store-gates', () => import('../tests/fake-store-gates'));
vi.mock('../lib/security/secureStorage', () => import('../tests/fake-secure-storage'));

import { useMonitorRecentEvents } from '../hooks/useMonitorRecentEvents';
import { useCurrentProfile } from '../hooks/useCurrentProfile';
import { useSettingsStore, mergeProfileSettings, DEFAULT_SETTINGS } from '../stores/settings';
import { SELECTION_SCOPED_SETTINGS, SERVER_SCOPED_SETTINGS } from '../stores/settings-scope';
import { seedProfiles, resetProfileFixture } from '../tests/profile-fixture';
import { resetFakeStoreGates } from '../tests/fake-store-gates';

const KEY = 'recentEventsMinLengthSeconds';
type Loose = Record<string, unknown>;
const merged = (v: unknown) => (mergeProfileSettings({ [KEY]: v } as never) as unknown as Loose)[KEY];

const wrapper = ({ children }: { children: React.ReactNode }) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
};

afterEach(() => {
  resetProfileFixture();
  resetFakeStoreGates();
});

describe('setting', () => {
  it('defaults to 0 and is listed in a settings scope', () => {
    expect((DEFAULT_SETTINGS as unknown as Loose)[KEY]).toBe(0);
    expect(merged(undefined)).toBe(0);
    expect([...SELECTION_SCOPED_SETTINGS, ...SERVER_SCOPED_SETTINGS] as string[]).toContain(KEY);
  });

  it('the merge repairs bad saved values, so every reader sees the same number', () => {
    expect(merged(12)).toBe(12);
    expect(merged(600)).toBe(600);
    expect(merged('abc')).toBe(0);
    expect(merged(-3)).toBe(0);
    expect(merged(9999)).toBe(600);
    expect(merged(7.4)).toBe(7);
    expect(merged(Number.NaN)).toBe(0);
  });

  it('reactive readers get the repaired value too', () => {
    seedProfiles(['p1']);
    useSettingsStore.setState({
      profileSettings: { p1: { ...DEFAULT_SETTINGS, [KEY]: 'junk' } as never },
    });
    const { result } = renderHook(() => useCurrentProfile());
    expect((result.current.settings as unknown as Loose)[KEY]).toBe(0);
    expect((useSettingsStore.getState().getProfileSettings('p1') as unknown as Loose)[KEY]).toBe(0);
  });
});

describe('useMonitorRecentEvents', () => {

  it('leaves out events shorter than the minimum', async () => {
    seedProfiles(['p1'], { settings: { p1: { monitorDetailRecentEventsCount: 10, [KEY]: 5 } as never } });
    const { result } = renderHook(() => useMonitorRecentEvents('4'), { wrapper });
    await waitFor(() => expect(result.current.events.length).toBeGreaterThan(0));
    expect(result.current.events.map((e) => e.Event.Id).sort()).toEqual(['2', '3']);
  });

  it('shows everything at 0', async () => {
    seedProfiles(['p1'], { settings: { p1: { monitorDetailRecentEventsCount: 10 } } });
    const { result } = renderHook(() => useMonitorRecentEvents('4'), { wrapper });
    await waitFor(() => expect(result.current.events.length).toBe(4));
  });
});
