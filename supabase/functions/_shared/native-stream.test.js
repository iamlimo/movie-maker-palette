import { describe, expect, test } from 'bun:test';
import { b2FilePath, buildB2DownloadUrl, isAuthorizedNativeStreamUrl, nativeStreamLifetime } from './native-stream';

describe('native direct stream authorization', () => {
  test('limits direct playback to two hours', () => {
    expect(nativeStreamLifetime(null, 1000)).toBe(7200);
  });
  test('never signs beyond rental expiry', () => {
    expect(nativeStreamLifetime(61000, 1000)).toBe(60);
    expect(nativeStreamLifetime(999, 1000)).toBe(0);
  });
  test('extracts and decodes only the configured bucket path', () => {
    expect(b2FilePath('https://f001.backblazeb2.com/file/videos/show/episode%201.mp4', 'videos')).toBe('show/episode 1.mp4');
    expect(b2FilePath('https://f001.backblazeb2.com/file/other/episode.mp4', 'videos')).toBeNull();
  });
  test('builds a bucket-scoped download URL with encoded paths and authorization', () => {
    const url = new URL(buildB2DownloadUrl(
      'https://f001.backblazeb2.com',
      'videos',
      'show/episode 1.mp4',
      'short-lived-token',
    ));

    expect(url.pathname).toBe('/file/videos/show/episode%201.mp4');
    expect(url.searchParams.get('Authorization')).toBe('short-lived-token');
  });
  test('rejects public Backblaze URLs', () => {
    expect(isAuthorizedNativeStreamUrl('https://f001.backblazeb2.com/file/videos/show/episode%201.mp4')).toBe(false);
  });
  test('requires authorized direct links', () => {
    expect(isAuthorizedNativeStreamUrl('https://f001.backblazeb2.com/file/videos/show/episode%201.mp4?Authorization=short-lived-token')).toBe(true);
  });
});