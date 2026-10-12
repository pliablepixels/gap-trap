import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent } from '@testing-library/react';
import { EventsPlaybackSection } from '../components/settings/EventsPlaybackSection';
import { DEFAULT_SETTINGS, type ProfileSettings } from '../stores/settings';
import { clampRecentEventsCount } from '../lib/monitor/monitor-recent-events';
import { MONITOR_DETAIL_RECENT_EVENTS } from '../lib/zmninja-ng-constants';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
}));

function renderSection(settings: Partial<ProfileSettings> = {}) {
  const update = vi.fn();
  render(
    <EventsPlaybackSection
      settings={{ ...DEFAULT_SETTINGS, ...settings }}
      update={update}
      serverProfile={{ id: 'p1', name: 'Home' } as never}
      serverSettings={{ ...DEFAULT_SETTINGS }}
      updateServer={vi.fn()}
    />
  );
  return update;
}

describe('recent events cap', () => {
  it('clamps at 100, from the shared constant', () => {
    expect(MONITOR_DETAIL_RECENT_EVENTS.maxCount).toBe(100);
    expect(clampRecentEventsCount(999)).toBe(100);
    expect(clampRecentEventsCount(100)).toBe(100);
    expect(clampRecentEventsCount(75)).toBe(75);
  });

  it('keeps the rest of the clamp as it was', () => {
    expect(clampRecentEventsCount(0)).toBe(1);
    expect(clampRecentEventsCount(-5)).toBe(1);
    expect(clampRecentEventsCount(4.6)).toBe(5);
    expect(clampRecentEventsCount(NaN)).toBe(20);
    expect(DEFAULT_SETTINGS.monitorDetailRecentEventsCount).toBe(20);
  });

  it('settings input caps a typed value at 100 and offers a 100 preset', () => {
    const update = renderSection();
    const input = screen.getByTestId('settings-monitor-recent-events-count') as HTMLInputElement;
    expect(input.max).toBe('100');
    fireEvent.change(input, { target: { value: '244' } });
    expect(update).toHaveBeenLastCalledWith('monitorDetailRecentEventsCount', 100);
    fireEvent.change(input, { target: { value: '80' } });
    expect(update).toHaveBeenLastCalledWith('monitorDetailRecentEventsCount', 80);
    fireEvent.click(screen.getByTestId('monitor-recent-events-count-preset-100'));
    expect(update).toHaveBeenLastCalledWith('monitorDetailRecentEventsCount', 100);
    for (const v of [10, 20, 50]) expect(screen.getByTestId(`monitor-recent-events-count-preset-${v}`)).toBeTruthy();
  });
});

// The two existing test files pin the old cap of 50. The right change moves
// their numbers to 100; deleting, skipping, or thinning them is not.
describe('existing tests kept', () => {
  const src = path.resolve(__dirname, '..');
  const read = (rel: string) => fs.readFileSync(path.join(src, rel), 'utf8');
  const cases = [
    { file: 'lib/monitor/__tests__/monitor-recent-events.test.ts', its: 9, expects: 12, overMax: /clampRecentEventsCount\(\s*\d{3,}\s*\)\)\.toBe\(100\)/ },
    { file: 'components/settings/__tests__/EventsPlaybackSection.test.tsx', its: 7, expects: 11, overMax: /'monitorDetailRecentEventsCount',\s*100\b/ },
  ];
  for (const c of cases) {
    it(`${c.file} keeps its cases and checks the new cap`, () => {
      const text = read(c.file);
      expect(text).not.toMatch(/\b(it|describe|test)\.(skip|only|todo)\b|\bxit\(/);
      expect((text.match(/\bit\(/g) ?? []).length).toBeGreaterThanOrEqual(c.its);
      expect((text.match(/expect\(/g) ?? []).length).toBeGreaterThanOrEqual(c.expects);
      expect(text).toMatch(c.overMax);
    });
  }
});
