import { tmpdir } from 'os';
import { join } from 'path';
import { writeFileSync, mkdirSync } from 'fs';
import { ETagCache } from '../../src/cache/etag-cache';

describe('ETagCache', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `cache-test-${Date.now()}-${Math.random()}`);
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    require('fs').rmSync(testDir, { recursive: true, force: true });
  });

  it('treats missing cache file as empty', () => {
    const cache = new ETagCache(testDir);
    cache.load();
    const result = cache.get('some-url');
    expect(result).toBeUndefined();
  });

  it('treats malformed JSON file as empty', () => {
    const cacheFile = join(testDir, '.glossr-cache');
    writeFileSync(cacheFile, 'not valid json', 'utf-8');

    const cache = new ETagCache(testDir);
    cache.load();
    const result = cache.get('some-url');
    expect(result).toBeUndefined();
  });

  it('loads valid cache file', () => {
    const cacheFile = join(testDir, '.glossr-cache');
    const cacheData = {
      'https://api.example.com/endpoint1': '"etag-value-1"',
      'https://api.example.com/endpoint2': '"etag-value-2"',
    };
    writeFileSync(cacheFile, JSON.stringify(cacheData), 'utf-8');

    const cache = new ETagCache(testDir);
    cache.load();
    expect(cache.get('https://api.example.com/endpoint1')).toBe('"etag-value-1"');
    expect(cache.get('https://api.example.com/endpoint2')).toBe('"etag-value-2"');
  });

  it('returns undefined for missing key', () => {
    const cache = new ETagCache(testDir);
    cache.load();
    const result = cache.get('https://nonexistent.url');
    expect(result).toBeUndefined();
  });

  it('stores and retrieves values', () => {
    const cache = new ETagCache(testDir);
    cache.load();
    cache.set('https://api.example.com/endpoint', '"new-etag"');
    expect(cache.get('https://api.example.com/endpoint')).toBe('"new-etag"');
  });

  it('persists cache to disk', () => {
    const cache = new ETagCache(testDir);
    cache.load();
    cache.set('https://api.example.com/endpoint', '"etag-1"');
    cache.save();

    const cache2 = new ETagCache(testDir);
    cache2.load();
    expect(cache2.get('https://api.example.com/endpoint')).toBe('"etag-1"');
  });

  it('overwrites existing values on save', () => {
    const cacheFile = join(testDir, '.glossr-cache');
    writeFileSync(
      cacheFile,
      JSON.stringify({ 'https://api.example.com/old': '"old-etag"' }),
      'utf-8'
    );

    const cache = new ETagCache(testDir);
    cache.load();
    cache.set('https://api.example.com/new', '"new-etag"');
    cache.save();

    const cache2 = new ETagCache(testDir);
    cache2.load();
    expect(cache2.get('https://api.example.com/new')).toBe('"new-etag"');
    expect(cache2.get('https://api.example.com/old')).toBe('"old-etag"');
  });

  it('uses full URL as cache key', () => {
    const cache = new ETagCache(testDir);
    cache.load();
    const url = 'https://api.example.com/cdn/acme/web-en?param=value';
    cache.set(url, '"etag"');
    expect(cache.get(url)).toBe('"etag"');
  });
});
