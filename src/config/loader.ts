import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ZodError } from 'zod';
import { GlossrConfigSchema } from './schema';
import type { GlossrConfig } from '../types/config';

const ENV_VAR_RE = /\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g;

export function resolveEnvVar(value: string, fieldLabel: string): string {
  return value.replace(ENV_VAR_RE, (_match, name: string) => {
    const resolved = process.env[name];
    if (resolved === undefined) {
      throw new Error(
        `environment variable $${name} is not set (required by ${fieldLabel})`
      );
    }
    return resolved;
  });
}

export function loadConfig(configPath: string): GlossrConfig {
  const absPath = resolve(configPath);

  let raw: string;
  try {
    raw = readFileSync(absPath, 'utf-8');
  } catch {
    throw new Error(`config file not found: ${configPath}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`config file is not valid JSON: ${configPath}`);
  }

  // Resolve env vars in baseUrl and keys before validation
  // This allows baseUrl to contain $VAR syntax
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    if (obj.baseUrl && typeof obj.baseUrl === 'string') {
      obj.baseUrl = resolveEnvVar(obj.baseUrl, 'baseUrl');
    }
    if (Array.isArray(obj.pulls)) {
      obj.pulls = obj.pulls.map((entry: unknown, i: number) => {
        if (entry && typeof entry === 'object' && 'key' in entry) {
          const e = entry as Record<string, unknown>;
          if (typeof e.key === 'string') {
            e.key = resolveEnvVar(e.key, `pulls[${i}].key`);
          }
        }
        return entry;
      });
    }
  }

  let config: GlossrConfig;
  try {
    config = GlossrConfigSchema.parse(parsed);
  } catch (err) {
    if (err instanceof ZodError) {
      const lines = err.errors.map((e) => `  ${e.path.join('.')}: ${e.message}`);
      throw new Error(`invalid config (${configPath}):\n${lines.join('\n')}`);
    }
    throw err;
  }

  return config;
}
