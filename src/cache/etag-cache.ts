import { readFileSync, writeFileSync, lstatSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';

type ETagStore = Record<string, string>;

export class ETagCache {
  private store: ETagStore = {};

  constructor(private readonly dir: string) {}

  load(): void {
    const filePath = join(this.dir, '.glossr-cache');
    try {
      const raw = readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        this.store = parsed as ETagStore;
      }
    } catch {
      this.store = {};
    }
  }

  get(url: string): string | undefined {
    return this.store[url];
  }

  set(url: string, etag: string): void {
    this.store[url] = etag;
  }

  save(): void {
    const filePath = join(this.dir, '.glossr-cache');

    try {
      const stats = lstatSync(filePath);
      if (stats.isSymbolicLink()) {
        throw new Error('.glossr-cache is a symbolic link; refusing to overwrite');
      }
    } catch (err) {
      const error = err as NodeJS.ErrnoException;
      if (error.code !== 'ENOENT') {
        throw err;
      }
    }

    const dir = dirname(filePath);
    mkdirSync(dir, { recursive: true });
    writeFileSync(filePath, JSON.stringify(this.store, null, 2), 'utf-8');
  }
}
