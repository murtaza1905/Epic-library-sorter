/*
 * Epic Kütüphane Ayırıcı — the diagnostics file.
 *
 * It describes how the last refresh went: which route worked, how many
 * records were read, which field names Epic sent. It holds no game titles,
 * order numbers, amounts or account details, so it is safe to share when
 * something looks wrong.
 */
import { EXTENSION_VERSION } from './browser.js';
import { TEXT } from './strings.js';

export function buildDiagnostics(lastRefresh) {
  return {
    tool: 'Epic Kütüphane Ayırıcı',
    version: EXTENSION_VERSION,
    createdAt: new Date().toISOString(),
    browser: navigator.userAgent,
    language: navigator.language,
    note: TEXT.diagnostics.note,
    lastRefresh: lastRefresh ?? null,
  };
}

export function downloadDiagnostics(lastRefresh) {
  const json = JSON.stringify(buildDiagnostics(lastRefresh), null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  const day = new Date().toISOString().slice(0, 10);
  link.download = `epic-kutuphane-ayirici-${TEXT.diagnostics.fileName}-${day}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
