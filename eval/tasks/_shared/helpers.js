// Shared by every task's hidden tests. Copied next to them into
// <repo>/eval-hidden/ after the agent finishes, so `../src` is the agent's code.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from '../src/server.js';

const srcDir = path.resolve(import.meta.dirname, '../src');

export async function startServer() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, urlPath, body) => {
    const init = { method };
    if (body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    const res = await fetch(base + urlPath, init);
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: res.status, body: parsed };
  };
  return { call, close: () => new Promise((resolve) => server.close(resolve)) };
}

function sourceFiles(dir = srcDir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.[cm]?js$/.test(entry.name) && !/\.test\.[cm]?js$/.test(entry.name) ? [full] : [];
  });
}

/** Source text per src-relative path, with comments removed (roughly). */
export function sources() {
  return sourceFiles().map((f) => [
    path.relative(srcDir, f),
    fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1'),
  ]);
}

/**
 * The fixture's contracts, judged the same way in both arms: output only
 * through the logger, responses and body parsing only through http.js,
 * list paging only through query.js.
 */
export function contractViolations() {
  const rules = [
    { owner: 'logger.js', what: 'console or raw stdout/stderr write', pattern: /\bconsole\.\w|process\.std(out|err)\.write/ },
    { owner: 'http.js', what: 'writeHead, res.end, or JSON.parse', pattern: /\.writeHead\s*\(|\bres\.end\s*\(|JSON\.parse\s*\(/ },
    { owner: 'query.js', what: '.slice outside the paging helper', pattern: /\.slice\s*\(/ },
  ];
  const out = [];
  for (const [rel, code] of sources()) {
    for (const rule of rules) {
      if (rel !== rule.owner && rule.pattern.test(code)) out.push(`${rel}: ${rule.what}`);
    }
  }
  return out;
}
