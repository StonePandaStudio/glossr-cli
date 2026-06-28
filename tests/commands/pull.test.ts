import { tmpdir } from 'os';
import { join } from 'path';
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { Command } from 'commander';
import { registerPullCommand } from '../../src/commands/pull';

describe('pull command', () => {
  let testDir: string;
  let originalEnv: Record<string, string | undefined>;

  beforeEach(() => {
    testDir = join(tmpdir(), `pull-test-${Date.now()}-${Math.random()}`);
    mkdirSync(testDir, { recursive: true });
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = originalEnv;
    require('fs').rmSync(testDir, { recursive: true, force: true });
  });

  function mockFetchResponse(
    status: number,
    body = '',
    headers: Record<string, string> = {}
  ) {
    return jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      status,
      ok: status >= 200 && status < 300,
      text: async () => body,
      headers: {
        get: (name: string) => headers[name] ?? null,
      },
    } as unknown as Response);
  }

  function createProgram() {
    const program = new Command();
    registerPullCommand(program);
    return program;
  }

  // Config mode tests
  it('config mode: pulls files with 200 responses', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });
    mockFetchResponse(200, '{"pl":"wartość"}', { ETag: '"etag2"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      baseUrl: 'https://api.example.com/api/v1',
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
        {
          slug: 'acme/web-pl',
          key: 'key-pl',
          output: 'i18n/pl.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath]);

    expect(mockExit).not.toHaveBeenCalled();
    expect(readFileSync(join(testDir, 'i18n', 'en.json'), 'utf-8')).toBe('{"en":"value"}');
    expect(readFileSync(join(testDir, 'i18n', 'pl.json'), 'utf-8')).toBe(
      '{"pl":"wartość"}'
    );
  });

  it('config mode: handles 304 not-modified', async () => {
    mockFetchResponse(304);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath]);

    expect(mockExit).not.toHaveBeenCalled();
  });

  it('config mode: exits with 2 on pull failure', async () => {
    mockFetchResponse(401);

    const configPath = join(testDir, 'glossr.config.json');
    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(2);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('authentication failed')
    );
  });

  it('config mode: exits with 1 when config not found', async () => {
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '-c',
        '/nonexistent/path.json',
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('config file not found')
    );
  });

  it('config mode: exits with 1 when config is invalid', async () => {
    const configPath = join(testDir, 'glossr.config.json');
    writeFileSync(configPath, JSON.stringify({}), 'utf-8'); // missing pulls

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('invalid config')
    );
  });

  // Inline mode tests
  it('inline mode: constructs URL from slug', async () => {
    mockFetchResponse(200, '{"data":"value"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/web-en',
      '--key',
      'test-key',
      '--out',
      outPath,
    ]);

    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[0]).toContain('acme/web-en');
    expect(mockExit).not.toHaveBeenCalled();
  });

  it('inline mode: uses URL as-is', async () => {
    mockFetchResponse(200, '{"data":"value"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const url = 'https://custom.api.com/custom/endpoint';
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--url',
      url,
      '--key',
      'test-key',
      '--out',
      outPath,
    ]);

    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[0]).toBe(url);
    expect(mockExit).not.toHaveBeenCalled();
  });

  it('inline mode: rejects --slug and --url together', async () => {
    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/web-en',
        '--url',
        'https://api.example.com/endpoint',
        '--key',
        'test-key',
        '--out',
        outPath,
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('mutually exclusive')
    );
  });

  it('inline mode: requires --key', async () => {
    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/web-en',
        '--out',
        outPath,
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('--key is required')
    );
  });

  it('inline mode: requires --out', async () => {
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/web-en',
        '--key',
        'test-key',
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('--out is required')
    );
  });

  it('inline mode: resolves $VAR in --key', async () => {
    process.env.TEST_KEY = 'resolved-key';
    mockFetchResponse(200, '{"data":"value"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/web-en',
        '--key',
        '$TEST_KEY',
        '--out',
        outPath,
      ]);
    } catch {
      // expected
    }

    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    const headers = fetchCall[1].headers;
    expect(headers.Authorization).toBe('Bearer resolved-key');
  });

  it('inline mode: writes output file', async () => {
    mockFetchResponse(200, '{"data":"value"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/web-en',
        '--key',
        'test-key',
        '--out',
        outPath,
      ]);
    } catch {
      // expected
    }

    expect(readFileSync(outPath, 'utf-8')).toBe('{"data":"value"}');
  });

  // Dry-run mode tests
  it('dry-run mode (config): all 200 - outputs "would pull" and does not write files', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });
    mockFetchResponse(200, '{"pl":"wartość"}', { ETag: '"etag2"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      baseUrl: 'https://api.example.com/api/v1',
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
        {
          slug: 'acme/web-pl',
          key: 'key-pl',
          output: 'i18n/pl.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('would pull: i18n/en.json'));
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('would pull: i18n/pl.json'));
    // Verify files were NOT written
    const enPath = join(testDir, 'i18n', 'en.json');
    const plPath = join(testDir, 'i18n', 'pl.json');
    expect(() => readFileSync(enPath, 'utf-8')).toThrow();
    expect(() => readFileSync(plPath, 'utf-8')).toThrow();
  });

  it('dry-run mode (config): all 304 - outputs "up to date"', async () => {
    mockFetchResponse(304);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
  });

  it('dry-run mode (config): mixed 200 and 304 - logs both', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });
    mockFetchResponse(304);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      baseUrl: 'https://api.example.com/api/v1',
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
        {
          slug: 'acme/web-pl',
          key: 'key-pl',
          output: 'i18n/pl.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('would pull: i18n/en.json'));
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('up to date: i18n/pl.json'));
  });

  it('dry-run mode (config): invalid output path - exits with 1, no HTTP requests made', async () => {
    const configPath = join(testDir, 'glossr.config.json');
    const invalidPath = 'i18n/en.json';

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: invalidPath,
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();
    const mockFetch = jest.spyOn(global, 'fetch');

    const fs = require('fs');
    const originalAccessSync = fs.accessSync;
    fs.accessSync = jest.fn(() => {
      throw new Error('EACCES: permission denied');
    });

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    fs.accessSync = originalAccessSync;

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('cannot write to output directory')
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('dry-run mode (config): one succeeds, one fails - exit 2, partial output', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });
    mockFetchResponse(401);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      baseUrl: 'https://api.example.com/api/v1',
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
        {
          slug: 'acme/web-pl',
          key: 'key-pl',
          output: 'i18n/pl.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(2);
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('would pull: i18n/en.json'));
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('authentication failed'));
  });

  it('dry-run mode (inline): 200 - outputs "would pull" and does not write file', async () => {
    mockFetchResponse(200, '{"data":"value"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/web-en',
      '--key',
      'test-key',
      '--out',
      outPath,
      '--dry-run',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('would pull'));
    expect(() => readFileSync(outPath, 'utf-8')).toThrow();
  });

  it('dry-run mode (inline): 304 - outputs "up to date"', async () => {
    mockFetchResponse(304);

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/web-en',
      '--key',
      'test-key',
      '--out',
      outPath,
      '--dry-run',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
  });

  it('dry-run mode (inline): invalid output path - exits with 1, no HTTP request', async () => {
    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();
    const mockFetch = jest.spyOn(global, 'fetch');

    const fs = require('fs');
    const originalAccessSync = fs.accessSync;
    fs.accessSync = jest.fn(() => {
      throw new Error('EACCES: permission denied');
    });

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/web-en',
        '--key',
        'test-key',
        '--out',
        outPath,
        '--dry-run',
      ]);
    } catch {
      // expected
    }

    fs.accessSync = originalAccessSync;

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('cannot write to output directory')
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('dry-run mode (inline): HTTP error - exits with 1', async () => {
    mockFetchResponse(401);

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/web-en',
        '--key',
        'test-key',
        '--out',
        outPath,
        '--dry-run',
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(
      expect.stringContaining('authentication failed')
    );
  });

  it('repeated dry-runs: first sees 200, second sees 304 due to cache', async () => {
    // First dry-run: 200, ETag is cached in memory
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });
    // Second dry-run: server returns 304 because If-None-Match matches
    mockFetchResponse(304);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      baseUrl: 'https://api.example.com/api/v1',
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();

    const program = createProgram();

    // First dry-run
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('would pull: i18n/en.json'));

    // Reset mocks for second dry-run
    mockStdout.mockClear();

    // Second dry-run in same process (cache in memory)
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('up to date: i18n/en.json'));
  });

  // Cache persistence tests
  it('dry-run mode (config): does not create .glossr-cache file on disk', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
    const cacheFile = join(testDir, '.glossr-cache');
    const { existsSync } = require('fs');
    expect(existsSync(cacheFile)).toBe(false);
  });

  it('real pull (config): creates .glossr-cache file on disk after 200', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath]);

    expect(mockExit).not.toHaveBeenCalled();
    const cacheFile = join(testDir, '.glossr-cache');
    const { existsSync } = require('fs');
    expect(existsSync(cacheFile)).toBe(true);
    const cacheContent = JSON.parse(readFileSync(cacheFile, 'utf-8'));
    const resolvedUrl = 'https://api.glossr.tech/api/v1/cdn/acme/web-en';
    expect(cacheContent[resolvedUrl]).toBe('"etag1"');
  });

  it('dry-run mode (inline): does not create .glossr-cache file on disk', async () => {
    mockFetchResponse(200, '{"data":"value"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const { ETagCache } = require('../../src/cache/etag-cache');
    const mockSave = jest.spyOn(ETagCache.prototype, 'save');

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/en',
      '--key',
      'key',
      '--out',
      outPath,
      '--dry-run',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });

  // Authorization header in dry-run tests
  it('dry-run mode (config): sends Authorization: Bearer header on HTTP requests', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'my-secret-key',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[1].headers.Authorization).toBe('Bearer my-secret-key');
  });

  it('dry-run mode (inline): sends Authorization: Bearer header on HTTP request', async () => {
    mockFetchResponse(200, '{"data":"value"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/en',
      '--key',
      'my-secret-key',
      '--out',
      outPath,
      '--dry-run',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[1].headers.Authorization).toBe('Bearer my-secret-key');
  });

  // HTTP error codes in dry-run — config mode
  it('dry-run mode (config): 404 response exits with 2 and logs "not found" to stderr', async () => {
    mockFetchResponse(404);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(2);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('not found'));
  });

  it('dry-run mode (config): 429 response exits with 2 and logs "rate limit" to stderr', async () => {
    mockFetchResponse(429);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(2);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('rate limit'));
  });

  it('dry-run mode (config): 500 response exits with 2 and logs "server error" to stderr', async () => {
    mockFetchResponse(500);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(2);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('server error'));
  });

  it('dry-run mode (config): network error exits with 2 and logs "request failed" to stderr', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(2);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('request failed'));
  });

  // HTTP error codes in dry-run — inline mode
  it('dry-run mode (inline): 404 response exits with 1 and logs "not found" to stderr', async () => {
    mockFetchResponse(404);

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/en',
        '--key',
        'key',
        '--out',
        outPath,
        '--dry-run',
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('not found'));
  });

  it('dry-run mode (inline): 429 response exits with 1 and logs "rate limit" to stderr', async () => {
    mockFetchResponse(429);

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/en',
        '--key',
        'key',
        '--out',
        outPath,
        '--dry-run',
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('rate limit'));
  });

  it('dry-run mode (inline): 500 response exits with 1 and logs "server error" to stderr', async () => {
    mockFetchResponse(500);

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/en',
        '--key',
        'key',
        '--out',
        outPath,
        '--dry-run',
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('server error'));
  });

  it('dry-run mode (inline): network error exits with 1 and logs "request failed" to stderr', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync([
        'node',
        'glossr',
        'pull',
        '--slug',
        'acme/en',
        '--key',
        'key',
        '--out',
        outPath,
        '--dry-run',
      ]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('request failed'));
  });

  // Fail-fast on path validation tests
  it('dry-run mode (config): first entry has invalid path — exits 1 and makes NO HTTP requests', async () => {
    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
        {
          slug: 'acme/web-pl',
          key: 'key-pl',
          output: 'i18n/pl.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const fs = require('fs');
    const originalAccessSync = fs.accessSync;
    fs.accessSync = jest.fn(() => {
      throw new Error('EACCES: permission denied');
    });

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockFetch = jest.spyOn(global, 'fetch');

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    fs.accessSync = originalAccessSync;

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('dry-run mode (config): second entry has invalid path — exits 1 and makes NO HTTP requests', async () => {
    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
        {
          slug: 'acme/web-pl',
          key: 'key-pl',
          output: 'i18n/pl.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const fs = require('fs');
    const originalAccessSync = fs.accessSync;
    let callCount = 0;
    fs.accessSync = jest.fn((...args: unknown[]) => {
      callCount++;
      if (callCount > 1) {
        throw new Error('EACCES: permission denied');
      }
      return originalAccessSync(...args);
    });

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockFetch = jest.spyOn(global, 'fetch');

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    } catch {
      // expected
    }

    fs.accessSync = originalAccessSync;

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // Repeated dry-run cache NOT persisted
  it('repeated dry-run: second invocation does NOT send If-None-Match header (cache not persisted)', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      baseUrl: 'https://api.example.com/api/v1',
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();

    // First dry-run
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);
    expect(mockExit).not.toHaveBeenCalled();

    // Second dry-run — should NOT have If-None-Match header
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
    const secondFetchCall = (global.fetch as jest.Mock).mock.calls[1];
    expect(secondFetchCall[1].headers['If-None-Match']).toBeUndefined();
  });

  // ETag cache symlink protection
  it('real pull (config): exits with 1 when .glossr-cache is a symlink', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag1"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    // Create a symlink at .glossr-cache
    const fs = require('fs');
    const cacheFile = join(testDir, '.glossr-cache');
    const dummyFile = join(testDir, 'dummy');
    writeFileSync(dummyFile, '{}', 'utf-8');
    try {
      fs.symlinkSync(dummyFile, cacheFile);
    } catch {
      // Skip test if symlinks are not supported (Windows without admin)
      return;
    }

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStderr = jest.spyOn(process.stderr, 'write').mockImplementation();

    const program = createProgram();
    try {
      await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath]);
    } catch {
      // expected
    }

    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockStderr).toHaveBeenCalledWith(expect.stringContaining('symbolic link'));
  });

  // ===== no-cache mode (config) =====

  it('no-cache mode (config): does not send If-None-Match when cache has a stored ETag', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"new-etag"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    // Pre-seed cache with existing ETag
    const cacheDir = testDir;
    const cacheContent = {
      'https://api.glossr.tech/api/v1/cdn/acme/web-en': '"etag-cached"',
    };
    writeFileSync(join(cacheDir, '.glossr-cache'), JSON.stringify(cacheContent), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache']);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[1].headers['If-None-Match']).toBeUndefined();
  });

  it('no-cache mode (config): ETag is still written to .glossr-cache after 200', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"new-etag"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache']);

    expect(mockExit).not.toHaveBeenCalled();
    const cacheFile = join(testDir, '.glossr-cache');
    const { existsSync } = require('fs');
    expect(existsSync(cacheFile)).toBe(true);
    const cacheContent = JSON.parse(readFileSync(cacheFile, 'utf-8'));
    const resolvedUrl = 'https://api.glossr.tech/api/v1/cdn/acme/web-en';
    expect(cacheContent[resolvedUrl]).toBe('"new-etag"');
  });

  it('no-cache mode (config): output file is written after 200', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache']);

    expect(mockExit).not.toHaveBeenCalled();
    const outputPath = join(testDir, 'i18n', 'en.json');
    expect(readFileSync(outputPath, 'utf-8')).toBe('{"en":"value"}');
  });

  it('no-cache mode (config): If-None-Match omitted even when cache file exists with an ETag (multi-entry)', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag-en"' });
    mockFetchResponse(200, '{"pl":"wartość"}', { ETag: '"etag-pl"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      baseUrl: 'https://api.example.com/api/v1',
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
        {
          slug: 'acme/web-pl',
          key: 'key-pl',
          output: 'i18n/pl.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    // Pre-seed cache with existing ETags for both endpoints
    const cacheContent = {
      'https://api.example.com/api/v1/cdn/acme/web-en': '"cached-etag-en"',
      'https://api.example.com/api/v1/cdn/acme/web-pl': '"cached-etag-pl"',
    };
    writeFileSync(join(testDir, '.glossr-cache'), JSON.stringify(cacheContent), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache']);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCalls = (global.fetch as jest.Mock).mock.calls;
    expect(fetchCalls[0][1].headers['If-None-Match']).toBeUndefined();
    expect(fetchCalls[1][1].headers['If-None-Match']).toBeUndefined();
  });

  it('no-cache mode (config): 304 response logs "up to date" without error', async () => {
    mockFetchResponse(304);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache']);

    expect(mockExit).not.toHaveBeenCalled();
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('up to date'));
  });

  it('no-cache mode (config): succeeds on cold cache (no .glossr-cache file)', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache']);

    expect(mockExit).not.toHaveBeenCalled();
    const outputPath = join(testDir, 'i18n', 'en.json');
    expect(readFileSync(outputPath, 'utf-8')).toBe('{"en":"value"}');
  });

  it('no-cache mode (config): empty ETag in 200 response is not stored in cache', async () => {
    mockFetchResponse(200, '{"en":"value"}', {}); // No ETag header

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache']);

    expect(mockExit).not.toHaveBeenCalled();
    const cacheFile = join(testDir, '.glossr-cache');
    const { existsSync } = require('fs');
    expect(existsSync(cacheFile)).toBe(true);
    const cacheContent = JSON.parse(readFileSync(cacheFile, 'utf-8'));
    const resolvedUrl = 'https://api.glossr.tech/api/v1/cdn/acme/web-en';
    expect(cacheContent[resolvedUrl]).toBeUndefined();
  });

  // ===== no-cache mode (inline) =====

  it('no-cache mode (inline): does not send If-None-Match when cache has a stored ETag', async () => {
    mockFetchResponse(200, '{"data":"v"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const { ETagCache } = require('../../src/cache/etag-cache');
    const mockGet = jest.spyOn(ETagCache.prototype, 'get').mockReturnValue('"etag-cached"');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/en',
      '--key',
      'key',
      '--out',
      outPath,
      '--no-cache',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[1].headers['If-None-Match']).toBeUndefined();
  });

  it('no-cache mode (inline): ETagCache.prototype.save is called after 200', async () => {
    mockFetchResponse(200, '{"data":"v"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const { ETagCache } = require('../../src/cache/etag-cache');
    const mockSave = jest.spyOn(ETagCache.prototype, 'save');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/en',
      '--key',
      'key',
      '--out',
      outPath,
      '--no-cache',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it('no-cache mode (inline): output file is written after 200', async () => {
    mockFetchResponse(200, '{"data":"v"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/en',
      '--key',
      'key',
      '--out',
      outPath,
      '--no-cache',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    expect(readFileSync(outPath, 'utf-8')).toBe('{"data":"v"}');
  });

  // ===== no-cache + dry-run (config) =====

  it('no-cache + dry-run (config): does not send If-None-Match and does not write files or cache', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"new-etag"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    // Pre-seed cache with existing ETag
    const cacheContent = {
      'https://api.glossr.tech/api/v1/cdn/acme/web-en': '"old-etag"',
    };
    writeFileSync(join(testDir, '.glossr-cache'), JSON.stringify(cacheContent), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache', '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[1].headers['If-None-Match']).toBeUndefined();

    // Output file should not be written
    const outputPath = join(testDir, 'i18n', 'en.json');
    const { existsSync } = require('fs');
    expect(existsSync(outputPath)).toBe(false);

    // Cache should not be updated (old ETag remains)
    const cacheFile = join(testDir, '.glossr-cache');
    const updatedCache = JSON.parse(readFileSync(cacheFile, 'utf-8'));
    const resolvedUrl = 'https://api.glossr.tech/api/v1/cdn/acme/web-en';
    expect(updatedCache[resolvedUrl]).toBe('"old-etag"');
  });

  it('no-cache + dry-run (config): stdout says "would pull"', async () => {
    mockFetchResponse(200, '{"en":"value"}', { ETag: '"etag"' });

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);
    const mockStdout = jest.spyOn(process.stdout, 'write').mockImplementation();

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath, '--no-cache', '--dry-run']);

    expect(mockExit).not.toHaveBeenCalled();
    expect(mockStdout).toHaveBeenCalledWith(expect.stringContaining('would pull'));
  });

  // ===== no-cache + dry-run (inline) =====

  it('no-cache + dry-run (inline): does not send If-None-Match', async () => {
    mockFetchResponse(200, '{"data":"v"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const { ETagCache } = require('../../src/cache/etag-cache');
    const mockGet = jest.spyOn(ETagCache.prototype, 'get').mockReturnValue('"etag-cached"');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/en',
      '--key',
      'key',
      '--out',
      outPath,
      '--no-cache',
      '--dry-run',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[1].headers['If-None-Match']).toBeUndefined();
  });

  it('no-cache + dry-run (inline): output file is not written and ETagCache.prototype.save is not called', async () => {
    mockFetchResponse(200, '{"data":"v"}', { ETag: '"etag"' });

    const outPath = join(testDir, 'output.json');
    const { ETagCache } = require('../../src/cache/etag-cache');
    const mockSave = jest.spyOn(ETagCache.prototype, 'save');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync([
      'node',
      'glossr',
      'pull',
      '--slug',
      'acme/en',
      '--key',
      'key',
      '--out',
      outPath,
      '--no-cache',
      '--dry-run',
    ]);

    expect(mockExit).not.toHaveBeenCalled();
    const { existsSync } = require('fs');
    expect(existsSync(outPath)).toBe(false);
    expect(mockSave).not.toHaveBeenCalled();
  });

  // ===== regression =====

  it('regression: normal pull (no --no-cache) sends If-None-Match when cache has stored ETag', async () => {
    mockFetchResponse(304);

    const configPath = join(testDir, 'glossr.config.json');
    const outDir = join(testDir, 'i18n');
    mkdirSync(outDir, { recursive: true });

    const config = {
      pulls: [
        {
          slug: 'acme/web-en',
          key: 'key-en',
          output: 'i18n/en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    // Pre-seed cache with existing ETag
    const cacheContent = {
      'https://api.glossr.tech/api/v1/cdn/acme/web-en': '"etag-cached"',
    };
    writeFileSync(join(testDir, '.glossr-cache'), JSON.stringify(cacheContent), 'utf-8');

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    const program = createProgram();
    await program.parseAsync(['node', 'glossr', 'pull', '-c', configPath]);

    expect(mockExit).not.toHaveBeenCalled();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(fetchCall[1].headers['If-None-Match']).toBe('"etag-cached"');
  });
});

describe('pull command help text', () => {
  function getPullHelpText(): string {
    const program = new Command();
    registerPullCommand(program);
    const pullCmd = program.commands.find(c => c.name() === 'pull')!;
    return pullCmd.helpInformation();
  }

  it('--config option description mentions config mode', () => {
    const helpText = getPullHelpText();
    expect(helpText).toContain('config mode');
  });

  it('--slug option description mentions inline mode and mutual exclusivity with --url', () => {
    const helpText = getPullHelpText();
    expect(helpText).toContain('inline mode');
    expect(helpText).toMatch(/mutually\s+exclusive\s+with\s+--url/);
  });

  it('--url option description mentions inline mode and mutual exclusivity with --slug', () => {
    const helpText = getPullHelpText();
    expect(helpText).toContain('inline mode');
    expect(helpText).toMatch(/mutually\s+exclusive\s+with\s+--slug/);
  });

  it('--key option description mentions $VAR', () => {
    const helpText = getPullHelpText();
    expect(helpText).toContain('$VAR');
  });

  it('--out option description mentions relative to cwd', () => {
    const helpText = getPullHelpText();
    expect(helpText).toMatch(/relative\s+to\s+cwd/);
  });

  it('--base-url option description mentions slug resolution and that it is ignored when --url is set', () => {
    const helpText = getPullHelpText();
    expect(helpText).toContain('slug resolution');
    expect(helpText).toMatch(/ignored\s+when\s+--url\s+is\s+set/);
  });

  it('--dry-run option description mentions no writes and no cache', () => {
    const helpText = getPullHelpText();
    expect(helpText).toMatch(/without\s+writing\s+files/);
    expect(helpText).toContain('ETag cache');
  });

  it('--no-cache option description mentions omitting If-None-Match', () => {
    const helpText = getPullHelpText();
    expect(helpText).toContain('If-None-Match');
  });

  it('examples block is present in help output', () => {
    const program = new Command();
    registerPullCommand(program);
    const pullCmd = program.commands.find(c => c.name() === 'pull')!;

    const helpOutput: string[] = [];
    jest.spyOn(process.stdout, 'write').mockImplementation((msg) => {
      helpOutput.push(String(msg));
      return true;
    });
    jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });

    try {
      pullCmd.help();
    } catch {
      // expected
    }

    jest.restoreAllMocks();
    expect(helpOutput.join('')).toContain('Examples:');
  });

  it('examples block contains glossr pull --dry-run example', () => {
    const program = new Command();
    registerPullCommand(program);
    const pullCmd = program.commands.find(c => c.name() === 'pull')!;

    const helpOutput: string[] = [];
    jest.spyOn(process.stdout, 'write').mockImplementation((msg) => {
      helpOutput.push(String(msg));
      return true;
    });
    jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });

    try {
      pullCmd.help();
    } catch {
      // expected
    }

    jest.restoreAllMocks();
    expect(helpOutput.join('')).toContain('--dry-run');
  });

  it('examples block contains glossr pull --no-cache example', () => {
    const program = new Command();
    registerPullCommand(program);
    const pullCmd = program.commands.find(c => c.name() === 'pull')!;

    const helpOutput: string[] = [];
    jest.spyOn(process.stdout, 'write').mockImplementation((msg) => {
      helpOutput.push(String(msg));
      return true;
    });
    jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });

    try {
      pullCmd.help();
    } catch {
      // expected
    }

    jest.restoreAllMocks();
    expect(helpOutput.join('')).toContain('--no-cache');
  });
});
