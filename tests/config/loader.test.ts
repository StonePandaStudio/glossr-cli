import { tmpdir } from 'os';
import { join } from 'path';
import { writeFileSync, mkdirSync } from 'fs';
import { loadConfig, resolveEnvVar } from '../../src/config/loader';

describe('resolveEnvVar', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('resolves $VAR syntax', () => {
    process.env.TEST_VAR = 'test-value';
    const result = resolveEnvVar('prefix-$TEST_VAR-suffix', 'testField');
    expect(result).toBe('prefix-test-value-suffix');
  });

  it('resolves ${VAR} syntax', () => {
    process.env.TEST_VAR = 'test-value';
    const result = resolveEnvVar('prefix-${TEST_VAR}-suffix', 'testField');
    expect(result).toBe('prefix-test-value-suffix');
  });

  it('resolves multiple variables', () => {
    process.env.VAR1 = 'value1';
    process.env.VAR2 = 'value2';
    const result = resolveEnvVar('$VAR1-$VAR2', 'testField');
    expect(result).toBe('value1-value2');
  });

  it('throws when variable is unset', () => {
    delete process.env.UNSET_VAR;
    expect(() => resolveEnvVar('$UNSET_VAR', 'testField')).toThrow(
      /UNSET_VAR/
    );
    expect(() => resolveEnvVar('$UNSET_VAR', 'testField')).toThrow(
      /testField/
    );
  });

  it('returns unchanged string if no variables present', () => {
    const result = resolveEnvVar('no-variables-here', 'testField');
    expect(result).toBe('no-variables-here');
  });
});

describe('loadConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('loads valid JSON file', () => {
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    const config = {
      baseUrl: 'https://api.glossr.tech/api/v1',
      pulls: [{ slug: 'acme/web-en', key: 'test-key', output: 'en.json' }],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    try {
      const result = loadConfig(configPath);
      expect(result.pulls).toHaveLength(1);
      expect(result.pulls[0].slug).toBe('acme/web-en');
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });

  it('throws when config file not found', () => {
    expect(() => loadConfig('/nonexistent/path/config.json')).toThrow(
      /config file not found/
    );
  });

  it('throws when config file is not valid JSON', () => {
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    writeFileSync(configPath, 'not valid json', 'utf-8');

    try {
      expect(() => loadConfig(configPath)).toThrow(
        /is not valid JSON/
      );
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });

  it('throws when schema validation fails', () => {
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    const invalidConfig = {
      pulls: [], // empty array violates min(1)
    };
    writeFileSync(configPath, JSON.stringify(invalidConfig), 'utf-8');

    try {
      expect(() => loadConfig(configPath)).toThrow(/invalid config/);
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });

  it('resolves $VAR in key field', () => {
    process.env.TEST_KEY = 'resolved-key';
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    const config = {
      pulls: [{ slug: 'acme/web-en', key: '$TEST_KEY', output: 'en.json' }],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    try {
      const result = loadConfig(configPath);
      expect(result.pulls[0].key).toBe('resolved-key');
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });

  it('resolves $VAR in baseUrl field', () => {
    process.env.TEST_URL = 'https://custom.example.com';
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    const config = {
      baseUrl: '$TEST_URL',
      pulls: [{ slug: 'acme/web-en', key: 'key', output: 'en.json' }],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    try {
      const result = loadConfig(configPath);
      expect(result.baseUrl).toBe('https://custom.example.com');
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });

  it('does not resolve $VAR in slug field', () => {
    process.env.SLUG_VAR = 'value';
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    const config = {
      pulls: [{ slug: '$SLUG_VAR', key: 'key', output: 'en.json' }],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    try {
      const result = loadConfig(configPath);
      expect(result.pulls[0].slug).toBe('$SLUG_VAR');
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });

  it('does not resolve $VAR in url field', () => {
    process.env.URL_VAR = 'value';
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    const config = {
      pulls: [
        {
          url: 'https://api.example.com/$URL_VAR',
          key: 'key',
          output: 'en.json',
        },
      ],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    try {
      const result = loadConfig(configPath);
      expect(result.pulls[0].url).toBe('https://api.example.com/$URL_VAR');
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });

  it('does not resolve $VAR in output field', () => {
    process.env.OUTPUT_VAR = 'value';
    const tmpDir = tmpdir();
    const configPath = join(tmpDir, `config-${Date.now()}.json`);
    const config = {
      pulls: [{ slug: 'acme/web-en', key: 'key', output: '$OUTPUT_VAR/en.json' }],
    };
    writeFileSync(configPath, JSON.stringify(config), 'utf-8');

    try {
      const result = loadConfig(configPath);
      expect(result.pulls[0].output).toBe('$OUTPUT_VAR/en.json');
    } finally {
      require('fs').unlinkSync(configPath);
    }
  });
});
