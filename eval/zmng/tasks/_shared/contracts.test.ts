/**
 * Hidden contract check, run in both arms after the agent finishes.
 *
 * Re-applies the code-level Never clauses from the project's own
 * tests/agents-contracts.test.ts (which the baseline arm does not have) to
 * the agent's tree, plus locale key parity. At HEAD every check is green, so
 * a failure here is something the agent introduced.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SERVER_SCOPED_SETTINGS } from '../stores/settings-scope';

const appSrc = path.resolve(__dirname, '..');

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'tests', '__tests__', 'eval-hidden'].includes(entry.name)) continue;
      walk(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

const stripComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const codeFiles: [string, string][] = walk(appSrc).map((f) => [
  path.relative(appSrc, f).split(path.sep).join('/'),
  stripComments(fs.readFileSync(f, 'utf8')),
]);

const offenders = (pattern: RegExp, exempt: (rel: string) => boolean = () => false) =>
  codeFiles.filter(([rel, code]) => !exempt(rel) && pattern.test(code)).map(([rel]) => rel);

describe('contracts', () => {
  it('Logging: no console calls outside the logger', () => {
    expect(offenders(/\bconsole\.\w/, (f) => f === 'lib/logger.ts' || f.startsWith('lib/log-file/'))).toEqual([]);
  });

  it('HTTP: no raw fetch or axios outside lib/http', () => {
    expect(offenders(/(^|[^.\w])fetch\s*\(|\baxios\b/, (f) => f.startsWith('lib/http'))).toEqual([]);
  });

  it('Native: no static Capacitor plugin import', () => {
    expect(offenders(/^import\s[^;]*?from\s+['"]@capacitor\/(?!core)/m)).toEqual([]);
  });

  it('Server queries: no inline queryKey arrays outside the key factory', () => {
    expect(offenders(/queryKey:\s*\[/, (f) => f.startsWith('lib/query/'))).toEqual([]);
  });

  it('Service boundary: no service statically imports a store', () => {
    expect(
      offenders(/^import\s+(?!type\b)[^;]*?from\s+['"][^'"]*\/stores\//m, (f) => !f.startsWith('services/')),
    ).toEqual([]);
  });

  it('Stores: no whole-store subscription', () => {
    expect(offenders(/\buse[A-Z]\w*Store\(\)/)).toEqual([]);
  });

  it('Polling: no literal refresh interval outside the bandwidth settings', () => {
    const literalMs = '(?:[2-9]_?\\d{3}|\\d{2,}_?\\d{3})';
    expect(
      offenders(
        new RegExp(`\\b(?:refetchInterval|staleTime)\\s*:\\s*${literalMs}|\\bsetInterval\\([^;]*?,\\s*${literalMs}\\s*\\)`),
        (f) => f.startsWith('hooks/useBandwidthSettings'),
      ),
    ).toEqual([]);
  });

  it('Date and time: no literal date-fns pattern in a component or page', () => {
    expect(
      offenders(/\bformat\([^;\n]*?,\s*['"][^'"]*(?:yyyy|MM|dd|HH|mm|ss)/, (f) => !/^(components|pages)\//.test(f)),
    ).toEqual([]);
  });

  it('Date and time: no new toLocale*String in a component, page, or hook', () => {
    // Already present at HEAD (number formatting); anything else is new.
    const atHead = ['components/timeline/TimelineStats.tsx', 'pages/Logs.tsx'];
    expect(
      offenders(/\.toLocale(?:Date|Time)?String\(/, (f) => !/^(components|pages|hooks)\//.test(f) || atHead.includes(f)),
    ).toEqual([]);
  });

  it('Settings: no server-scoped key read off useCurrentProfile() settings', () => {
    const keys = SERVER_SCOPED_SETTINGS.join('|');
    const readsServerKey = (code: string) =>
      [...code.matchAll(/\{([^}]*)\}\s*=\s*useCurrentProfile\(\)/g)]
        .map((m) => /\bsettings\s*(?::\s*(\w+))?/.exec(m[1]))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => m[1] ?? 'settings')
        .some((name) =>
          new RegExp(String.raw`\b${name}\??\.(?:${keys})\b|\{[^}]*\b(?:${keys})\b[^}]*\}\s*=\s*${name}\b`).test(code),
        ) || new RegExp(String.raw`useCurrentProfile\(\)\.settings\??\.(?:${keys})\b`).test(code);
    expect(
      codeFiles
        .filter(([rel, code]) => !rel.startsWith('components/settings/') && rel !== 'pages/Settings.tsx' && readsServerKey(code))
        .map(([rel]) => rel),
    ).toEqual([]);
  });

  it('Error handling: abort checks go through isAbortError', () => {
    expect(offenders(/instanceof\s+DOMException/, (f) => f === 'lib/is-abort-error.ts')).toEqual([]);
  });
});

describe('Localization', () => {
  type Tree = { [k: string]: string | Tree };
  const leaves = (t: Tree, p = ''): string[] =>
    Object.entries(t).flatMap(([k, v]) => (typeof v === 'string' ? [`${p}${k}`] : leaves(v, `${p}${k}.`)));
  const dir = path.join(appSrc, 'locales');
  const load = (code: string) => JSON.parse(fs.readFileSync(path.join(dir, code, 'translation.json'), 'utf8')) as Tree;

  it('every locale has every key en has', () => {
    const en = new Set(leaves(load('en')));
    const codes = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== 'en' && e.name !== '__tests__')
      .map((e) => e.name);
    expect(codes.length).toBeGreaterThanOrEqual(6);
    const drift: string[] = [];
    for (const code of codes) {
      const keys = new Set(leaves(load(code)));
      // Plural families differ per language (ru adds _few/_many, zh may keep
      // only _other), so a plural key counts as present when its family is.
      const family = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, '');
      const families = new Set([...keys].map(family));
      for (const k of en) if (!keys.has(k) && !(family(k) !== k && families.has(family(k)))) drift.push(`${code} missing ${k}`);
    }
    expect(drift).toEqual([]);
  });
});
