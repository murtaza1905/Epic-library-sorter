/*
 * Epic Kütüphane Ayırıcı — the extension API, under one name.
 * Firefox exposes it as `browser`, Chrome and Edge as `chrome`. In Manifest
 * V3 both return promises, so no further wrapping is needed.
 */
export const api = globalThis.browser ?? globalThis.chrome;

export const EXTENSION_VERSION = api?.runtime?.getManifest?.().version ?? '';
