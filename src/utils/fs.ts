import { mkdirSync, writeFileSync, accessSync, existsSync, constants } from 'fs';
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
  const targetDir = dirname(resolve(filePath));
  // Walk up to the nearest existing ancestor to check writability without creating dirs
  let dir = targetDir;
  while (!existsSync(dir)) {
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  try {
    accessSync(dir, constants.W_OK);
  } catch (err) {
    throw new Error(
      `cannot write to output directory: ${targetDir} (${err instanceof Error ? err.message : String(err)})`
    );
  }
}

export function writeOutput(filePath: string, content: string, basePath?: string): void {
  if (basePath !== undefined) {
    validatePathInBounds(filePath, basePath);
  }
  const abs = resolve(filePath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content, 'utf-8');
}
