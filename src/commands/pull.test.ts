import { tmpdir } from 'os';
import { join } from 'path';
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { Command } from 'commander';
import { registerPullCommand } from './pull';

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
});
