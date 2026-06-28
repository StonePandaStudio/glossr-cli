# glossr

CLI tool for fetching translations from [Glossr](https://glossr.tech) CDN endpoints into your project.

## Install

```bash
npm install -g @punxnotdead/glossr
# or use without installing
npx @punxnotdead/glossr <command>
```

## Quick Start

### With a Config File

Create a `glossr.config.json` in your project root:

```json
{
  "pulls": [
    { "slug": "acme/web-app-en", "key": "$GLOSSR_API_KEY", "output": "src/assets/i18n/en.json" },
    { "slug": "acme/web-app-pl", "key": "$GLOSSR_API_KEY", "output": "src/assets/i18n/pl.json" }
  ]
}
```

Then pull your translations:

```bash
glossr pull
```

### Without a Config File (Inline Mode)

Fetch a single translation file using CLI flags — no config file needed. Useful for CI/CD pipelines, debugging, or one-shot pulls:

```bash
# Using a slug (human-readable or UUID)
glossr pull --slug acme/web-app-en --key $GLOSSR_API_KEY --out src/assets/i18n/en.json

# Using a full CDN URL
glossr pull --url https://api.glossr.tech/api/v1/cdn/acme/web-app-en \
  --key $GLOSSR_API_KEY --out src/assets/i18n/en.json

# Using a custom CDN endpoint (e.g., staging)
glossr pull --slug acme/web-app-en --key $GLOSSR_API_KEY --out src/assets/i18n/en.json \
  --base-url https://staging.api.glossr.tech/api/v1
```

## Key Features

- **Pipeline-friendly** — structured exit codes (`0` success, `1` error, `2` partial failure), errors to stderr
- **Env var interpolation** — `$VAR` references in config resolved at runtime, keys never committed
- **ETag caching** — skips unchanged files on repeat pulls, reducing CI build time
- **Flexible endpoint addressing** — supports both human-readable slugs and UUID config IDs
- **Config-optional** — use a config file for multiple pulls or CLI flags for single pulls
- **Auto directory creation** — output directories created automatically if they don't exist
- **Dry-run mode** — preview what would be pulled without writing files or updating cache (use `--dry-run`)
- **Force-fresh mode** — bypass ETag caching to always fetch the latest version (use `--no-cache`)

## Command Reference

### `glossr pull [options]`

#### Config Mode

Fetch all pulls defined in `glossr.config.json`:

```bash
glossr pull
glossr pull --config ./path/to/glossr.config.json
```

**Options:**
- `-c, --config <path>` — Path to config file (default: `glossr.config.json`)

#### Inline Mode

Fetch a single translation file without a config file. All parameters passed as CLI flags:

```bash
glossr pull --slug <slug> --key <key> --out <path> [--base-url <url>]
glossr pull --url <url> --key <key> --out <path>
```

**Options:**
- `--slug <slug>` — CDN slug: human-readable (`acme/web-app-en`) or UUID v4
- `--url <url>` — Full CDN URL (takes precedence over `--slug` + `--base-url`)
- `--key <key>` — API key (required in inline mode; supports `$VAR` interpolation)
- `--out <path>` — Output file path (required in inline mode)
- `--base-url <url>` — API base URL for slug resolution (default: `https://api.glossr.tech/api/v1`, ignored when `--url` is set)

**Notes:**
- `--slug` and `--url` are mutually exclusive
- Cannot combine `--config` with `--slug` or `--url`
- Env vars like `$GLOSSR_KEY` are resolved at runtime

#### Dry-Run Mode

Preview what would be pulled without writing files or updating the cache:

```bash
glossr pull --dry-run
glossr pull --slug acme/web-en --key $KEY --out en.json --dry-run
```

Validates config, checks endpoints, and prints `would pull: <path>` or `up to date: <path>` for each entry — but never writes files or saves ETags. Use in CI to validate config without side effects.

#### No-Cache Mode

Force fresh downloads by skipping the ETag cache:

```bash
glossr pull --no-cache
glossr pull --slug acme/web-en --key $KEY --out en.json --no-cache
```

Omits the `If-None-Match` header, so the server always returns a full 200 response (never 304). The returned ETag is still saved for future runs. Combine with `--dry-run` to preview without writing.

## CI/CD Usage

```bash
GLOSSR_API_KEY=your-key npx @punxnotdead/glossr pull --config glossr.config.json
```

## Requirements

Node.js 18+
