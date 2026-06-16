import { PullEntrySchema, GlossrConfigSchema } from '../../src/config/schema';

describe('PullEntrySchema', () => {
  it('accepts valid entry with slug', () => {
    const valid = {
      slug: 'acme/web-en',
      key: 'test-key',
      output: 'en.json',
    };
    const result = PullEntrySchema.parse(valid);
    expect(result.slug).toBe('acme/web-en');
    expect(result.key).toBe('test-key');
    expect(result.output).toBe('en.json');
  });

  it('accepts valid entry with url', () => {
    const valid = {
      url: 'https://api.glossr.tech/api/v1/cdn/acme/web-en',
      key: 'test-key',
      output: 'en.json',
    };
    const result = PullEntrySchema.parse(valid);
    expect(result.url).toBe('https://api.glossr.tech/api/v1/cdn/acme/web-en');
    expect(result.key).toBe('test-key');
  });

  it('rejects entry with both slug and url', () => {
    const invalid = {
      slug: 'acme/web-en',
      url: 'https://api.glossr.tech/api/v1/cdn/acme/web-en',
      key: 'test-key',
      output: 'en.json',
    };
    expect(() => PullEntrySchema.parse(invalid)).toThrow(
      /exactly one of 'slug' or 'url'/
    );
  });

  it('rejects entry with neither slug nor url', () => {
    const invalid = {
      key: 'test-key',
      output: 'en.json',
    };
    expect(() => PullEntrySchema.parse(invalid)).toThrow(
      /exactly one of 'slug' or 'url'/
    );
  });

  it('rejects entry with missing key', () => {
    const invalid = {
      slug: 'acme/web-en',
      output: 'en.json',
    };
    expect(() => PullEntrySchema.parse(invalid)).toThrow(/key/i);
  });

  it('rejects entry with missing output', () => {
    const invalid = {
      slug: 'acme/web-en',
      key: 'test-key',
    };
    expect(() => PullEntrySchema.parse(invalid)).toThrow(/output/i);
  });

  it('rejects entry with empty key', () => {
    const invalid = {
      slug: 'acme/web-en',
      key: '',
      output: 'en.json',
    };
    expect(() => PullEntrySchema.parse(invalid)).toThrow();
  });

  it('rejects entry with invalid url', () => {
    const invalid = {
      url: 'not-a-url',
      key: 'test-key',
      output: 'en.json',
    };
    expect(() => PullEntrySchema.parse(invalid)).toThrow(/url/i);
  });
});

describe('GlossrConfigSchema', () => {
  it('accepts valid config with slug entries', () => {
    const valid = {
      baseUrl: 'https://api.glossr.tech/api/v1',
      pulls: [
        { slug: 'acme/web-en', key: 'key-en', output: 'en.json' },
        { slug: 'acme/web-pl', key: 'key-pl', output: 'pl.json' },
      ],
    };
    const result = GlossrConfigSchema.parse(valid);
    expect(result.pulls).toHaveLength(2);
    expect(result.pulls[0].slug).toBe('acme/web-en');
  });

  it('accepts valid config with url entries', () => {
    const valid = {
      baseUrl: 'https://api.glossr.tech/api/v1',
      pulls: [
        {
          url: 'https://api.glossr.tech/api/v1/cdn/acme/web-en',
          key: 'key-en',
          output: 'en.json',
        },
      ],
    };
    const result = GlossrConfigSchema.parse(valid);
    expect(result.pulls[0].url).toBeDefined();
  });

  it('accepts config with mixed slug and url entries', () => {
    const valid = {
      pulls: [
        { slug: 'acme/web-en', key: 'key-en', output: 'en.json' },
        {
          url: 'https://api.glossr.tech/api/v1/cdn/acme/web-pl',
          key: 'key-pl',
          output: 'pl.json',
        },
      ],
    };
    const result = GlossrConfigSchema.parse(valid);
    expect(result.pulls).toHaveLength(2);
  });

  it('defaults baseUrl to production URL when omitted', () => {
    const valid = {
      pulls: [{ slug: 'acme/web-en', key: 'key', output: 'en.json' }],
    };
    const result = GlossrConfigSchema.parse(valid);
    expect(result.baseUrl).toBe('https://api.glossr.tech/api/v1');
  });

  it('rejects config with empty pulls array', () => {
    const invalid = {
      pulls: [],
    };
    expect(() => GlossrConfigSchema.parse(invalid)).toThrow();
  });

  it('rejects config with missing pulls', () => {
    const invalid = {};
    expect(() => GlossrConfigSchema.parse(invalid)).toThrow();
  });

  it('rejects config with invalid baseUrl', () => {
    const invalid = {
      baseUrl: 'not-a-url',
      pulls: [{ slug: 'acme/web-en', key: 'key', output: 'en.json' }],
    };
    expect(() => GlossrConfigSchema.parse(invalid)).toThrow();
  });
});
