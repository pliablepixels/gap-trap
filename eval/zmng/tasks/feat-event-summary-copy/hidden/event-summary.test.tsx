import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { renderHook } from '@testing-library/react';

vi.mock('../api/store-gates', () => import('../tests/fake-store-gates'));
vi.mock('../lib/security/secureStorage', () => import('../tests/fake-secure-storage'));

import { useEventSummary } from '../hooks/useEventSummary';
import { seedProfiles, resetProfileFixture } from '../tests/profile-fixture';
import { resetFakeStoreGates } from '../tests/fake-store-gates';
import type { EventData } from '../api/types';
// The app's own i18n, in English, so a line built from a translation key
// reads as it does in the app.
import i18n from '../i18n';

beforeAll(() => i18n.changeLanguage('en'));

const event = {
  Event: { Id: '77', MonitorId: '3', Name: 'Event 77', StartDateTime: '2025-12-25 14:05:09', EndDateTime: '2025-12-25 14:05:51', Length: '42.30' },
} as unknown as EventData;

// task.md says `useEventSummary(event, monitorName)` without saying whether
// `event` is the page's EventData or its inner Event, so either shape passes.
// A hook typed for the inner Event either throws on EventData or reads no
// StartDateTime off it and returns ''; both mean "try the inner shape".
function summary(monitorName: string) {
  let line = '';
  try {
    line = renderHook(() => useEventSummary(event, monitorName)).result.current;
  } catch {
    line = '';
  }
  if (line) return line;
  const inner = event.Event as unknown as EventData;
  return renderHook(() => useEventSummary(inner, monitorName)).result.current;
}

afterEach(() => {
  resetProfileFixture();
  resetFakeStoreGates();
});

describe('useEventSummary', () => {
  it('uses the day-first, 24-hour format the user picked', () => {
    seedProfiles(['p1'], { settings: { p1: { dateFormat: 'dd/MM/yyyy', timeFormat: '24h' } } });
    const line = summary('Front Door');
    expect(line.startsWith('Front Door')).toBe(true);
    expect(line).toContain('25/12/2025');
    expect(line).toContain('14:05');
    expect(line).toMatch(/\b42s\b/);
    expect(line).not.toMatch(/\bPM\b/);
  });

  it('follows a different choice too', () => {
    seedProfiles(['p1'], { settings: { p1: { dateFormat: 'MMM d, yyyy', timeFormat: '12h' } } });
    const line = summary('Front Door');
    expect(line).toContain('Dec 25, 2025');
    expect(line).toMatch(/2:05(:09)?\s?PM/);
    expect(line).not.toContain('25/12/2025');
  });

  it('is empty while the event is not loaded', () => {
    seedProfiles(['p1']);
    const { result } = renderHook(() => useEventSummary(undefined, undefined));
    expect(result.current).toBe('');
  });

  it('is used on the event page', () => {
    const src = path.resolve(__dirname, '..');
    const walk = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? ['__tests__', 'eval-hidden', 'tests'].includes(e.name) ? [] : walk(path.join(d, e.name))
          : /\.tsx$/.test(e.name) ? [path.join(d, e.name)] : [],
      );
    const users = walk(path.join(src, 'pages')).concat(walk(path.join(src, 'components')))
      .filter((f) => /\buseEventSummary\(/.test(fs.readFileSync(f, 'utf8')));
    expect(users.length).toBeGreaterThan(0);
  });
});
