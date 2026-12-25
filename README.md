# Sitemap URL Extractor (Apify)

Product page: https://xsi-hq.github.io/paid-apify-catalog/sitemap-url-extractor/

GitHub Action that extracts the page URLs of a website from its sitemaps and writes `results.json` plus `urls.txt`, and a job summary table.

It runs the public Apify Actor [xsi/sitemap-url-extractor](https://apify.com/xsi/sitemap-url-extractor): robots.txt discovery, nested sitemap indexes, .gz, text sitemaps, RSS/Atom, lastmod, and an optional live HTTP status check. The Actor is paid per event on Apify and is billed to the Apify account whose token you provide. No Base USDC wallet is needed.

## Usage

```yaml
name: Extract sitemap URLs
on:
  workflow_dispatch:

jobs:
  extract:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - id: sitemap
        uses: xsi-hq/sitemap-url-extractor-action@v1
        with:
          apify-token: ${{ secrets.APIFY_TOKEN }}
          urls: |
            docs.apify.com
          output-dir: sitemap-urls
          max-charge-usd: '0.50'
      - uses: actions/upload-artifact@v4
        with:
          name: sitemap-urls
          path: sitemap-urls
```

Store your Apify API token as a repository secret named `APIFY_TOKEN` (Settings, Secrets and variables, Actions). You can create a free Apify account and copy the token from Apify Console, Settings, API & Integrations.

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `apify-token` | yes | | Apify API token of the account that runs and pays for the Actor. |
| `urls` | yes | | Websites, sitemap URLs or robots.txt URLs, one per line, up to 500. A domain such as `docs.apify.com` is enough. |
| `output-dir` | no | `sitemap-urls` | Where `results.json` and `urls.txt` are written. |
| `max-urls-per-site` | no | `5000` | Stops each site at this many URLs. |
| `check-status` | no | `false` | `true` or `false`. When true, each URL is requested for its HTTP status. |
| `include-patterns` | no | | Optional glob or /regex/ patterns, one per line. |
| `exclude-patterns` | no | | Optional glob or /regex/ patterns, one per line. |
| `lastmod-since` | no | | Optional date or period, for example `7 days`. |
| `max-charge-usd` | no | `1` | Maximum USD the run may charge to your Apify account (at least 0.01). Sent as `maxTotalChargeUsd`. |
| `timeout-seconds` | no | `600` | Maximum run time on Apify. |

## Outputs

| Output | Description |
|---|---|
| `url-count` | Number of page URLs written to `urls.txt`. |
| `row-count` | Number of dataset rows written to `results.json`. |
| `error-count` | Number of dataset rows that carry an error. |
| `results-json` | Path of `results.json`. |
| `urls-txt` | Path of `urls.txt`. |
| `output-dir` | Directory with the result files. |

## Price

Pricing is set by the Actor on Apify and can change: see the [pricing page](https://apify.com/xsi/sitemap-url-extractor/pricing). On the FREE plan, read from the public Apify API on 2026-12-25, one returned URL costs $0.0002, and one returned URL with a status check costs $0.0005. Sites without a readable sitemap, unreachable sites, invalid input, duplicates and URLs removed by filters are free. `max-charge-usd` caps what one run can charge.

## Links

- Actor on the Apify Store: https://apify.com/xsi/sitemap-url-extractor
- Apify MCP tool for AI agents: `https://mcp.apify.com?tools=xsi/sitemap-url-extractor`
- XSI-Ai: https://xsi-ai.com


## n8n workflow

Importable n8n workflow: [n8n/sitemap-url-extractor-n8n.json](n8n/sitemap-url-extractor-n8n.json). It calls the public paid Apify Actor [xsi/sitemap-url-extractor](https://apify.com/xsi/sitemap-url-extractor) at `https://api.apify.com/v2/acts/xsi~sitemap-url-extractor/run-sync-get-dataset-items` with a `maxTotalChargeUsd` cap. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required. This file is not an n8n library listing.

## Make blueprint

Importable Make blueprint: [make/sitemap-url-extractor-make.json](make/sitemap-url-extractor-make.json). In the Make Scenario Builder, open the three dots menu, choose Import blueprint, and select this file. It uses the Make HTTP module to call the public paid Apify Actor [xsi/sitemap-url-extractor](https://apify.com/xsi/sitemap-url-extractor) at `https://api.apify.com/v2/acts/xsi~sitemap-url-extractor/run-sync-get-dataset-items` with `maxTotalChargeUsd=1`. Replace `YOUR_APIFY_TOKEN` in the Authorization header with your own Apify API token. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required.

## Activepieces flow

Importable Activepieces flow: [activepieces/sitemap-url-extractor-activepieces.json](activepieces/sitemap-url-extractor-activepieces.json). In Activepieces, open Automations, choose Import Flow, and select this file. It uses the Activepieces HTTP piece to POST to the public paid Apify Actor [xsi/sitemap-url-extractor](https://apify.com/xsi/sitemap-url-extractor) at `https://api.apify.com/v2/acts/xsi~sitemap-url-extractor/run-sync-get-dataset-items` with `maxTotalChargeUsd=1`. Replace `YOUR_APIFY_TOKEN` in the Authorization header with your own Apify API token. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required.

## License

MIT
