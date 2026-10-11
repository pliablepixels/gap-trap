// The ratchet (AGENTS.md C7) inside the unit suite, so `npm test` fails when a count grows.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { baselinePath, check, currentCounts } from '../../scripts/ratchet.mjs';

it('quality counts stay within the baseline', () => {
  const { lines, code } = check(currentCounts(), JSON.parse(readFileSync(baselinePath, 'utf8')));
  expect(code, lines.join('\n')).toBe(0);
});
