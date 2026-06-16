import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve, relative } from 'path';

function validatePathInBounds(filePath: string, basePath: string): void {
  const abs = resolve(filePath);
  const base = resolve(basePath);
  const rel = relative(base, abs);

  if (rel.startsWith('..')) {
    throw new Error(`output path cannot traverse outside base directory: ${filePath}`);
  }
}

export function validateOutputPath(filePath: string): void {
  const abs = resolve(filePath);
  const dir = dirname(abs);
  try {
    mkdirSync(dir, { recursive: true });
  } catch (err) {
    throw new Error(
      `cannot write to output directory: ${dir} (${err instanceof Error ? err.message : String(err)})`
    );
  }
}

export function writeOutput(filePath: string, content: string, basePath: string = process.cwd()): void {
  validatePathInBounds(filePath, basePath);
  const abs = resolve(filePath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content, 'utf-8');
}
