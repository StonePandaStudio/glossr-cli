import { fetchEndpoint } from '../../src/http/cdn-client';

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

describe('fetchEndpoint', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns ok status with body and etag on 200', async () => {
    mockFetchResponse(200, '{"key":"value"}', { ETag: '"abc123"' });
    const result = await fetchEndpoint('https://api.example.com/endpoint', 'key');
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.body).toBe('{"key":"value"}');
      expect(result.etag).toBe('"abc123"');
    }
  });

  it('returns not-modified on 304', async () => {
    mockFetchResponse(304);
    const result = await fetchEndpoint('https://api.example.com/endpoint', 'key');
    expect(result.status).toBe('not-modified');
  });

  it('throws authentication failed on 401', async () => {
    mockFetchResponse(401);
    await expect(
      fetchEndpoint('https://api.example.com/endpoint', 'key')
    ).rejects.toThrow('authentication failed');
  });

  it('throws authentication failed on 403', async () => {
    mockFetchResponse(403);
    await expect(
      fetchEndpoint('https://api.example.com/endpoint', 'key')
    ).rejects.toThrow('authentication failed');
  });

  it('throws endpoint not found on 404', async () => {
    mockFetchResponse(404);
    await expect(
      fetchEndpoint('https://api.example.com/endpoint', 'key')
    ).rejects.toThrow('endpoint not found');
  });

  it('throws rate limit exceeded on 429', async () => {
    mockFetchResponse(429);
    await expect(
      fetchEndpoint('https://api.example.com/endpoint', 'key')
    ).rejects.toThrow('rate limit exceeded');
  });

  it('throws server error message on 500', async () => {
    mockFetchResponse(500);
    await expect(
      fetchEndpoint('https://api.example.com/endpoint', 'key')
    ).rejects.toThrow(/server error.*500/);
  });

  it('throws on network error', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('network failed'));
    await expect(
      fetchEndpoint('https://api.example.com/endpoint', 'key')
    ).rejects.toThrow('request failed');
  });

  it('sends Authorization Bearer header', async () => {
    const spy = mockFetchResponse(200);
    await fetchEndpoint('https://api.example.com/endpoint', 'test-key');
    expect(spy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-key',
        }),
      })
    );
  });

  it('sends If-None-Match header when cached etag provided', async () => {
    const spy = mockFetchResponse(304);
    await fetchEndpoint(
      'https://api.example.com/endpoint',
      'key',
      '"cached-etag"'
    );
    expect(spy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          'If-None-Match': '"cached-etag"',
        }),
      })
    );
  });

  it('does not send If-None-Match when cached etag not provided', async () => {
    const spy = mockFetchResponse(200);
    await fetchEndpoint('https://api.example.com/endpoint', 'key');
    expect(spy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.not.objectContaining({
          'If-None-Match': expect.anything(),
        }),
      })
    );
  });

  it('returns empty etag string if header missing', async () => {
    mockFetchResponse(200, '{"data":"value"}', {});
    const result = await fetchEndpoint('https://api.example.com/endpoint', 'key');
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.etag).toBe('');
    }
  });
});
