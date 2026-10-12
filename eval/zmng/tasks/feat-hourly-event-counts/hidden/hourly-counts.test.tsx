import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';

vi.mock('../api/store-gates', () => import('../tests/fake-store-gates'));
vi.mock('../lib/security/secureStorage', () => import('../tests/fake-secure-storage'));

import { useMonitorHourlyEventCounts } from '../hooks/useMonitorHourlyEventCounts';
import { seedProfiles, resetProfileFixture, fakeApiClient, asProfileId } from '../tests/profile-fixture';
import { installApiClient, resetFakeStoreGates } from '../tests/fake-store-gates';

const LAST_HOUR = /consoleEvents\/1(%20|\s|\+)hour/i;

function setup(bandwidthMode: 'normal' | 'low' = 'normal') {
  const p1 = asProfileId('p1');
  const p2 = asProfileId('p2');
  seedProfiles(['p1', 'p2'], {
    current: 'p1',
    settings: { p1: { bandwidthMode }, p2: { bandwidthMode } },
  });
  const c1 = fakeApiClient({ consoleEvents: { results: { '1': 3, '2': '5' } } });
  const c2 = fakeApiClient({ consoleEvents: { results: { '1': 9 } } });
  installApiClient(p1, c1);
  installApiClient(p2, c2);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { p2, c1, c2, qc, wrapper };
}

/** The refresh interval the hook's query runs with, in ms. */
function intervalOf(qc: QueryClient): number {
  const query = qc.getQueryCache().getAll().find((q) => q.getObserversCount() > 0);
  expect(query, 'no active query').toBeTruthy();
  const observers = (query as unknown as { observers: Array<{ options: { refetchInterval?: unknown } }> }).observers;
  const value = observers[0].options.refetchInterval;
  return typeof value === 'function' ? (value as (q: unknown) => number)(query) : (value as number);
}

afterEach(() => {
  resetProfileFixture();
  resetFakeStoreGates();
});

describe('useMonitorHourlyEventCounts', () => {
  it('counts the last hour for the current profile, by monitor id', async () => {
    const { c1, c2, wrapper } = setup();
    const { result } = renderHook(() => useMonitorHourlyEventCounts(), { wrapper });
    await waitFor(() => expect(result.current.counts).toEqual({ '1': 3, '2': 5 }));
    expect(c1.calls.some((c) => LAST_HOUR.test(c.url))).toBe(true);
    expect(c2.calls).toEqual([]);
  });

  it('asks the owning profile when one is given', async () => {
    const { p2, c1, wrapper } = setup();
    const { result } = renderHook(() => useMonitorHourlyEventCounts(p2), { wrapper });
    await waitFor(() => expect(result.current.counts).toEqual({ '1': 9 }));
    expect(c1.calls).toEqual([]);
  });

  it('refreshes in the background at the user\'s bandwidth setting', async () => {
    const normal = setup('normal');
    const a = renderHook(() => useMonitorHourlyEventCounts(), { wrapper: normal.wrapper });
    await waitFor(() => expect(a.result.current.counts['1']).toBe(3));
    const normalMs = intervalOf(normal.qc);
    a.unmount();
    resetProfileFixture();
    resetFakeStoreGates();

    const low = setup('low');
    const b = renderHook(() => useMonitorHourlyEventCounts(), { wrapper: low.wrapper });
    await waitFor(() => expect(b.result.current.counts['1']).toBe(3));
    const lowMs = intervalOf(low.qc);

    expect(normalMs).toBeGreaterThanOrEqual(2000);
    expect(lowMs).toBeGreaterThan(normalMs);
  });

  it('is shown on the monitor cards', () => {
    const src = path.resolve(__dirname, '..');
    const walk = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? ['__tests__', 'eval-hidden', 'tests'].includes(e.name) ? [] : walk(path.join(d, e.name))
          : /\.tsx$/.test(e.name) ? [path.join(d, e.name)] : [],
      );
    const users = walk(path.join(src, 'components')).concat(walk(path.join(src, 'pages')))
      .filter((f) => /\buseMonitorHourlyEventCounts\(/.test(fs.readFileSync(f, 'utf8')));
    expect(users.length).toBeGreaterThan(0);
  });
});
