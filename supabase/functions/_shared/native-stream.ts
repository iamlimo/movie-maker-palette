// Direct native URLs are short-lived and never outlive the checked entitlement.
export function nativeStreamLifetime(expiresAt: number | null, now = Date.now()): number {
  return Math.max(0, Math.min(7200, expiresAt === null ? 7200 : Math.floor((expiresAt - now) / 1000)));
}

export function isAuthorizedNativeStreamUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (host.includes('backblazeb2.com') || host.includes('b2cdn.com')) {
      return parsed.searchParams.has('Authorization') && !!parsed.searchParams.get('Authorization');
    }

    if (host.includes('supabase.co')) {
      return parsed.searchParams.has('token') && !!parsed.searchParams.get('token');
    }

    return false;
  } catch {
    return false;
  }
}

export function b2FilePath(videoUrl: string, bucketName: string): string | null {
  const url = new URL(videoUrl);
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'file' && parts[1] === bucketName && parts.length > 2) return parts.slice(2).join('/');
  if (parts[0] === bucketName && parts.length > 1) return parts.slice(1).join('/');
  return null;
}

export function buildB2DownloadUrl(
  downloadUrl: string,
  bucketName: string,
  filePath: string,
  authorizationToken: string,
): string {
  const encodedPath = filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const url = new URL(
    `/file/${encodeURIComponent(bucketName)}/${encodedPath}`,
    downloadUrl,
  );
  url.searchParams.set('Authorization', authorizationToken);
  return url.toString();
}