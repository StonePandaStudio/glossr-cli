export type FetchResult =
  | { status: 'ok'; body: string; etag: string }
  | { status: 'not-modified' };

export async function fetchEndpoint(
  url: string,
  key: string,
  cachedEtag?: string
): Promise<FetchResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
  };
  if (cachedEtag) {
    headers['If-None-Match'] = cachedEtag;
  }

  let response: Response;
  try {
    response = await fetch(url, { headers });
  } catch (err) {
    throw new Error(
      `request failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (response.status === 304) {
    return { status: 'not-modified' };
  }

  if (response.ok) {
    const body = await response.text();
    const etag = response.headers.get('ETag') ?? '';
    return { status: 'ok', body, etag };
  }

  switch (response.status) {
    case 401:
    case 403:
      throw new Error('authentication failed — check your API key');
    case 404:
      throw new Error(
        'endpoint not found — check slug/url and API key belong to the same project'
      );
    case 429:
      throw new Error('rate limit exceeded — reduce request frequency');
    default:
      if (response.status >= 500) {
        throw new Error(
          `server error (HTTP ${response.status}) — try again later`
        );
      }
      throw new Error(`unexpected response: HTTP ${response.status}`);
  }
}
