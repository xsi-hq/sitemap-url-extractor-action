import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'extract.mjs');

function run(env, preload) {
  return new Promise((resolve) => {
    const args = preload ? ['--import', preload, script] : [script];
    const child = spawn(process.execPath, args, { env: { ...process.env, ...env } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('missing token fails before any network call', async () => {
  const r = await run({ APIFY_TOKEN: '', INPUT_URLS: 'docs.apify.com' });
  assert.equal(r.code, 1);
  assert.match(r.out, /apify-token is required/);
});

test('empty urls fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: '   ' });
  assert.equal(r.code, 1);
  assert.match(r.out, /urls must contain/);
});

test('non-http url fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: 'file:///etc/passwd' });
  assert.equal(r.code, 1);
  assert.match(r.out, /HTTP/);
});

test('bad check-status value fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: 'docs.apify.com', INPUT_CHECK_STATUS: 'maybe' });
  assert.equal(r.code, 1);
  assert.match(r.out, /check-status must be/);
});

test('charge cap below 0.01 fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_URLS: 'docs.apify.com', INPUT_MAX_CHARGE_USD: '0' });
  assert.equal(r.code, 1);
  assert.match(r.out, /max-charge-usd/);
});

test('mocked successful run writes urls and results and caps the charge', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'sitemap-'));
  const preload = path.join(dir, 'mock.mjs');
  await writeFile(preload, [
    "const rows = [{ url: 'https://docs.apify.com/', site: 'docs.apify.com', lastmod: '2026-12-01', charged: true }, { url: null, input: 'missing.example', errorType: 'no_sitemap', error: 'No readable sitemap', charged: false }];",
    "globalThis.fetch = async (url, options = {}) => {",
    "  const u = String(url);",
    "  if (!String(u).startsWith('https://api.apify.com/')) throw new Error('unexpected host ' + u);",
    "  if (options.headers.Authorization !== 'Bearer dummy') return new Response('{}', { status: 401 });",
    "  if (u.includes('/acts/xsi~sitemap-url-extractor/runs?')) {",
    "    if (!u.includes('maxTotalChargeUsd=0.5')) return new Response(JSON.stringify({ error: { message: 'missing charge cap' } }), { status: 400 });",
    "    globalThis.__body = options.body;",
    "    return Response.json({ data: { id: 'run123', status: 'RUNNING', defaultDatasetId: 'ds123' } });",
    "  }",
    "  if (u.includes('/actor-runs/')) return Response.json({ data: { id: 'run123', status: 'SUCCEEDED', defaultDatasetId: 'ds123' } });",
    "  if (u.includes('/datasets/')) return Response.json(rows);",
    "  return new Response('{}', { status: 404 });",
    "};",
  ].join('\n'));
  const outFile = path.join(dir, 'gh_output');
  const r = await run({
    APIFY_TOKEN: 'dummy',
    INPUT_URLS: 'docs.apify.com',
    INPUT_OUTPUT_DIR: 'out',
    GITHUB_WORKSPACE: dir,
    GITHUB_OUTPUT: outFile,
    INPUT_MAX_CHARGE_USD: '0.5',
    INPUT_CHECK_STATUS: 'false',
  }, preload);
  assert.equal(r.code, 0, r.out);
  const files = await readdir(path.join(dir, 'out'));
  assert.ok(files.includes('results.json'));
  assert.ok(files.includes('urls.txt'));
  assert.equal((await readFile(path.join(dir, 'out', 'urls.txt'), 'utf8')).trim(), 'https://docs.apify.com/');
  const results = JSON.parse(await readFile(path.join(dir, 'out', 'results.json'), 'utf8'));
  assert.equal(results.length, 2);
  const outputs = await readFile(outFile, 'utf8');
  assert.match(outputs, /url-count=1/);
  assert.match(outputs, /row-count=2/);
  assert.match(outputs, /error-count=1/);
  assert.doesNotMatch(r.out, /dummy/);
});
