/*
 * Epic Kütüphane Ayırıcı — the diagnostics file.
 *
 * It describes how the last refresh went: which route worked, how many
 * records were read, which field names Epic sent. It holds no game titles,
 * order numbers, amounts or account details, so it is safe to share when
 * something looks wrong.
 */
import { EXTENSION_VERSION } from './browser.js';

export function buildDiagnostics(lastRefresh) {
  return {
    tool: 'Epic Kütüphane Ayırıcı',
    version: EXTENSION_VERSION,
    createdAt: new Date().toISOString(),
    browser: navigator.userAgent,
    language: navigator.language,
    note: 'Bu dosyada oyun adı, sipariş numarası, tutar ya da hesap bilgisi yoktur.',
    lastRefresh: lastRefresh ?? null,
  };
}

export function downloadDiagnostics(lastRefresh) {
  const json = JSON.stringify(buildDiagnostics(lastRefresh), null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `epic-kutuphane-ayirici-tanilama-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
