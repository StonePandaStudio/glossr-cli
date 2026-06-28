import { Command } from 'commander';
import { dirname, resolve } from 'path';
import { loadConfig, resolveEnvVar } from '../config/loader';
import { fetchEndpoint } from '../http/cdn-client';
import { ETagCache } from '../cache/etag-cache';
import { writeOutput, validateOutputPath } from '../utils/fs';

function resolveUrl(slug: string, baseUrl: string): string {
  return `${baseUrl}/cdn/${slug}`;
}

export function registerPullCommand(program: Command): void {
  program
    .command('pull')
    .description('Fetch translation files from Glossr CDN endpoints')
    .option('-c, --config <path>', 'Path to glossr.config.json (config mode)', 'glossr.config.json')
    .option('--slug <slug>', 'CDN slug, e.g. acme/web-en or a UUID (inline mode; mutually exclusive with --url)')
    .option('--url <url>', 'Full CDN endpoint URL used as-is (inline mode; mutually exclusive with --slug)')
    .option('--key <key>', 'API key, required in inline mode (supports $VAR / ${VAR} interpolation)')
    .option('--out <path>', 'Output file path, required in inline mode (relative to cwd)')
    .option(
      '--base-url <url>',
      'API base URL for slug resolution (inline mode; ignored when --url is set)',
      'https://api.glossr.tech/api/v1'
    )
    .option('--dry-run', 'Validate and preview without writing files or saving the ETag cache')
    .option('--no-cache', 'Always fetch fresh — omit If-None-Match (ETag still saved after a 200)')
    .addHelpText(
      'after',
      `
Examples:
  glossr pull                                             # all entries in glossr.config.json
  glossr pull -c ./config/glossr.config.json             # custom config path
  glossr pull --slug acme/web-en --key $KEY --out en.json # inline, by slug
  glossr pull --url https://api.glossr.tech/api/v1/cdn/acme/web-en --key $KEY --out en.json
  glossr pull --dry-run                                   # preview, no writes
  glossr pull --no-cache                                  # force fresh fetch
`
    )
    .action(async (options) => {
      try {
        const isInline = options.slug !== undefined || options.url !== undefined;

        if (isInline) {
          const configPath = resolve(options.config);
          const defaultPath = resolve('glossr.config.json');
          if (configPath !== defaultPath) {
            throw new Error('--config cannot be combined with --slug or --url');
          }
        }

        if (isInline) {
          await runInline(options);
        } else {
          await runConfig(options.config, options.dryRun, options.cache === false);
        }
      } catch (err) {
        process.stderr.write(
          `error: ${err instanceof Error ? err.message : String(err)}\n`
        );
        process.exit(1);
      }
    });
}

async function runConfig(configPath: string, isDryRun: boolean = false, isNoCache: boolean = false): Promise<void> {
  const config = loadConfig(configPath);
  const configDir = dirname(resolve(configPath));

  // Validate all output paths before making any HTTP requests
  for (const entry of config.pulls) {
    const outputPath = resolve(configDir, entry.output);
    try {
      validateOutputPath(outputPath);
    } catch (err) {
      throw err;
    }
  }

  const cache = new ETagCache(configDir);
  cache.load();

  let failures = 0;

  for (const entry of config.pulls) {
    const resolvedUrl =
      entry.url ?? resolveUrl(entry.slug as string, config.baseUrl);
    const outputPath = resolve(configDir, entry.output);

    try {
      const result = await fetchEndpoint(
        resolvedUrl,
        entry.key,
        isNoCache ? undefined : cache.get(resolvedUrl)
      );
      if (result.status === 'ok') {
        if (!isDryRun) {
          writeOutput(outputPath, result.body, configDir);
        }
        if (result.etag) cache.set(resolvedUrl, result.etag);
        process.stdout.write(`${isDryRun ? 'would pull' : 'pulled'}: ${entry.output}\n`);
      } else {
        process.stdout.write(`up to date: ${entry.output}\n`);
      }
    } catch (err) {
      failures++;
      process.stderr.write(
        `error: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }
  }

  if (!isDryRun) {
    try {
      cache.save();
    } catch (err) {
      throw new Error(
        `failed to save cache: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (failures > 0) process.exit(2);
}

async function runInline(options: {
  slug?: string;
  url?: string;
  key?: string;
  out?: string;
  baseUrl: string;
  dryRun?: boolean;
  cache?: boolean;
}): Promise<void> {
  const hasSlug = typeof options.slug === 'string' && options.slug !== '';
  const hasUrl = typeof options.url === 'string' && options.url !== '';

  if (!hasSlug && !hasUrl) {
    throw new Error('--slug or --url is required in inline mode');
  }
  if (hasSlug && hasUrl) {
    throw new Error('--slug and --url are mutually exclusive');
  }
  if (!options.key) throw new Error('--key is required in inline mode');
  if (!options.out) throw new Error('--out is required in inline mode');

  const resolvedUrl = hasUrl
    ? (options.url as string)
    : resolveUrl(options.slug as string, options.baseUrl);
  const resolvedKey = resolveEnvVar(options.key, '--key');
  const outputPath = resolve(process.cwd(), options.out);
  const isDryRun = options.dryRun === true;

  // Validate output path before making HTTP request
  validateOutputPath(outputPath);

  const cacheDir = process.cwd();
  const cache = new ETagCache(cacheDir);
  cache.load();

  const isNoCache = options.cache === false;
  const result = await fetchEndpoint(
    resolvedUrl,
    resolvedKey,
    isNoCache ? undefined : cache.get(resolvedUrl)
  );

  if (result.status === 'ok') {
    if (!isDryRun) {
      writeOutput(outputPath, result.body);
    }
    if (result.etag) cache.set(resolvedUrl, result.etag);
    process.stdout.write(`${isDryRun ? 'would pull' : 'pulled'}: ${options.out}\n`);
  } else {
    process.stdout.write(`up to date: ${options.out}\n`);
  }

  if (!isDryRun) {
    try {
      cache.save();
    } catch (err) {
      throw new Error(
        `failed to save cache: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
}
