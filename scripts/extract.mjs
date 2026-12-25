import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ACTOR = 'xsi~sitemap-url-extractor';
const token = process.env.APIFY_TOKEN ?? '';

function safe(value) {
  return String(value ?? '').replaceAll(token || '\0', '[REDACTED]').replace(/[\r\n]+/g, ' ');
}

function fail(message) {
  console.log('::error::' + safe(message));
  process.exit(1);
}

function parseNumber(value, name, min, max, integer = false) {
  const number = Number(value);
  if (!String(value).trim() || !Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    fail(name + ' must be ' + (integer ? 'an integer' : 'a number') + ' from ' + min + ' to ' + max);
  }
  return number;
}

function lines(value) {
  return String(value || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

function parseTargets() {
  const items = lines(process.env.INPUT_URLS);
  if (!items.length) fail('urls must contain at least one website, sitemap or robots.txt');
  if (items.length > 500) fail('urls accepts at most 500 entries per run');
  const seen = new Set();
  for (const line of items) {
    if (/\s/.test(line)) fail('not a valid website or URL: ' + line);
    if (line.includes('://')) {
      let url;
      try { url = new URL(line); } catch { fail('not a valid URL: ' + line); }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        fail('links must be public HTTP(S) URLs without credentials: ' + line);
      }
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(line)) {
      fail('links must be public HTTP(S) URLs or a domain: ' + line);
    }
    if (seen.has(line)) fail('duplicate entry: ' + line);
    seen.add(line);
  }
  return items;
}

function parseBool(value, name) {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === '' || v === 'false') return false;
  if (v === 'true') return true;
  fail(name + ' must be true or false');
}

function buildInput(urls) {
  const input = { urls };
  input.maxUrlsPerSite = parseNumber(process.env.INPUT_MAX_URLS_PER_SITE || '5000', 'max-urls-per-site', 1, 1000000, true);
  input.checkStatus = parseBool(process.env.INPUT_CHECK_STATUS || 'false', 'check-status');
  const include = lines(process.env.INPUT_INCLUDE_PATTERNS);
  if (include.length) input.includePatterns = include;
  const exclude = lines(process.env.INPUT_EXCLUDE_PATTERNS);
  if (exclude.length) input.excludePatterns = exclude;
  const since = (process.env.INPUT_LASTMOD_SINCE || '').trim();
  if (since) input.lastmodSince = since;
  return input;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(60000),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = '';
    try { detail = JSON.parse(text)?.error?.message || ''; } catch {}
    fail('Apify API returned HTTP ' + response.status + (detail ? ': ' + detail : ''));
  }
  try { return JSON.parse(text); } catch { fail('Apify API returned invalid JSON'); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TERMINAL = ['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'];

async function datasetItems(datasetId) {
  const rows = [];
  const limit = 1000;
  let offset = 0;
  for (;;) {
    const page = await api('https://api.apify.com/v2/datasets/' + datasetId + '/items?format=json&clean=true&limit=' + limit + '&offset=' + offset);
    if (!Array.isArray(page)) fail('Apify dataset response was not an array');
    rows.push(...page);
    if (page.length < limit) break;
    offset += page.length;
    if (offset > 2000000) fail('dataset is larger than the Action will download');
  }
  return rows;
}

async function runActor(input, maxCharge, timeoutSecs) {
  const base = 'https://api.apify.com/v2';
  const started = await api(base + '/acts/' + ACTOR + '/runs?maxTotalChargeUsd=' + encodeURIComponent(maxCharge) + '&timeout=' + timeoutSecs, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  let run = started?.data;
  if (!run?.id) fail('Apify did not return a run ID');
  console.log('Actor run started: https://console.apify.com/actors/runs/' + run.id);
  const deadline = Date.now() + (timeoutSecs + 120) * 1000;
  while (!TERMINAL.includes(run.status)) {
    if (Date.now() > deadline) fail('Actor run did not finish within ' + (timeoutSecs + 120) + ' seconds');
    await sleep(5000);
    run = (await api(base + '/actor-runs/' + run.id))?.data;
    if (!run || typeof run.status !== 'string') fail('Apify returned an invalid run status');
  }
  if (run.status !== 'SUCCEEDED') fail('Actor run ended with status ' + run.status);
  if (!run.defaultDatasetId) fail('Apify run did not return a dataset ID');
  const rows = await datasetItems(run.defaultDatasetId);
  return { run, rows };
}

function cell(value) {
  return safe(value ?? '').replaceAll('|', '&#124;') || '-';
}

async function main() {
  if (!token.trim()) fail('apify-token is required');
  const urls = parseTargets();
  const input = buildInput(urls);
  const maxCharge = parseNumber(process.env.INPUT_MAX_CHARGE_USD || '1', 'max-charge-usd', 0.01, 1000);
  const timeoutSecs = parseNumber(process.env.INPUT_TIMEOUT_SECONDS || '600', 'timeout-seconds', 30, 3600, true);
  const outDir = path.resolve(process.env.GITHUB_WORKSPACE || process.cwd(), (process.env.INPUT_OUTPUT_DIR || 'sitemap-urls').trim() || 'sitemap-urls');

  const { rows } = await runActor(input, maxCharge, timeoutSecs);
  await mkdir(outDir, { recursive: true });

  const pageUrls = [];
  let errors = 0;
  for (const row of rows) {
    const item = row || {};
    if (item.error || item.errorType) errors += 1;
    if (typeof item.url === 'string' && item.url.trim() && !item.error && !item.errorType) pageUrls.push(item.url.trim());
  }

  const resultsPath = path.join(outDir, 'results.json');
  const urlsPath = path.join(outDir, 'urls.txt');
  await writeFile(resultsPath, JSON.stringify(rows, null, 2) + '\n');
  await writeFile(urlsPath, pageUrls.length ? pageUrls.join('\n') + '\n' : '');

  const summary = [
    '## Sitemap URL Extractor',
    '',
    'Wrote ' + pageUrls.length + ' URL(s) from ' + rows.length + ' dataset row(s) with [xsi/sitemap-url-extractor](https://apify.com/xsi/sitemap-url-extractor) on Apify.',
    '',
    '| # | URL | Lastmod | Status | Note |',
    '|---|---|---|---|---|',
    ...rows.slice(0, 50).map((row, i) => {
      const item = row || {};
      return '| ' + (i + 1) + ' | ' + cell(item.url) + ' | ' + cell(item.lastmod) + ' | ' + cell(item.status) + ' | ' + cell(item.error || item.errorType) + ' |';
    }),
    '',
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary);

  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, [
      'url-count=' + pageUrls.length,
      'row-count=' + rows.length,
      'error-count=' + errors,
      'results-json=' + resultsPath,
      'urls-txt=' + urlsPath,
      'output-dir=' + outDir,
      '',
    ].join('\n'));
  }
}

main().catch((error) => fail(error?.message || String(error)));
