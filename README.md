# glossr

CLI tool for fetching translations from [Glossr](https://glossr.tech) CDN endpoints into your project.

## Install

```bash
npm install -g glossr
# or use without installing
npx glossr <command>
```

## Quick Start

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

## Key Features

- **Pipeline-friendly** — structured exit codes (`0` success, `1` error, `2` partial failure), errors to stderr
- **Env var interpolation** — `$VAR` references in config resolved at runtime, keys never committed
- **ETag caching** — skips unchanged files on repeat pulls, reducing CI build time
- **Flexible endpoint addressing** — supports both human-readable slugs and UUID config IDs
- **Auto directory creation** — output directories created automatically if they don't exist

## CI/CD Usage

```bash
GLOSSR_API_KEY=your-key npx glossr pull --config glossr.config.json
```

## Requirements

Node.js 18+
