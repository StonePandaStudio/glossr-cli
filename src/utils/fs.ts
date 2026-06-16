import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve, relative } from 'path';

function validateOutputPath(filePath: string, basePath: string): void {
  const abs = resolve(filePath);
  const base = resolve(basePath);
  const rel = relative(base, abs);

  if (rel.startsWith('..')) {
    throw new Error(`output path cannot traverse outside base directory: ${filePath}`);
  }
}

export function writeOutput(filePath: string, content: string, basePath: string = process.cwd()): void {
  validateOutputPath(filePath, basePath);
  const abs = resolve(filePath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content, 'utf-8');
}
