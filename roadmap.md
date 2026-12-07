# Native streaming optimization

- [x] Preserve the custom player while fixing buffering, retries, resume, and progress writes.
- [x] Defer native episode prefetch until sustained playback, fetching only the next episode.
- [x] Deliver authorized, short-lived direct Backblaze streams to native apps; preserve web playback.
- [x] Run playback regression checks and deploy the updated stream function.

Device validation: real paid-content playback on installed iOS/Android apps remains unverified; no signed-in account or physical devices are available. Rebuild the native apps to include the player changes.
