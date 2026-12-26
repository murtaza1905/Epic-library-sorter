/*
 * Epic Kütüphane Ayırıcı — dates, amounts, counts and image addresses.
 */

const LOCALE = 'tr-TR';

const DATE = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const COUNT = new Intl.NumberFormat(LOCALE);

const isTimestamp = (value) => Number.isFinite(value) && value > 0;

export const formatDate = (timestamp) => (isTimestamp(timestamp) ? DATE.format(timestamp) : '');

export const formatDateTime = (timestamp) =>
  isTimestamp(timestamp) ? DATE_TIME.format(timestamp) : '';

export const formatCount = (value) => COUNT.format(value);

/**
 * @param {number} amount    as Epic reports it
 * @param {string} currency  ISO 4217 code
 * @param {boolean} minorUnits  whether `amount` is in kuruş/cents
 */
export function formatMoney(amount, currency, minorUnits = true) {
  if (!Number.isFinite(amount)) return '';
  try {
    const formatter = new Intl.NumberFormat(LOCALE, { style: 'currency', currency });
    const digits = formatter.resolvedOptions().maximumFractionDigits;
    return formatter.format(minorUnits ? amount / 10 ** digits : amount);
  } catch {
    // Unknown or missing currency code.
    const value = (minorUnits ? amount / 100 : amount).toLocaleString(LOCALE, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return currency ? `${value} ${currency}` : value;
  }
}

/** `Haziran 2024` for the month key `2024-06`, or `Haz 2024` when `short`. */
export function formatMonth(key, short = false) {
  const [year, month] = String(key).split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return '';
  return new Intl.DateTimeFormat(LOCALE, {
    month: short ? 'short' : 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1));
}

/**
 * Epic's image servers resize on request, so the shelf downloads small
 * covers instead of full-size artwork.
 */
export function coverUrl(url, width = 360, height = 480) {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return '';
    parsed.searchParams.set('w', String(width));
    parsed.searchParams.set('h', String(height));
    parsed.searchParams.set('resize', '1');
    parsed.searchParams.set('quality', 'medium');
    return parsed.href;
  } catch {
    return '';
  }
}

export function storeUrl(slug) {
  return slug ? `https://store.epicgames.com/p/${encodeURIComponent(slug)}` : '';
}

/**
 * The same store page, opened inside the Epic Games Launcher. This is the
 * address Epic documents for the launcher's product pages; the launcher
 * registers the scheme with the operating system when it is installed.
 */
export function launcherUrl(slug) {
  return slug ? `com.epicgames.launcher://store/product/${encodeURIComponent(slug)}` : '';
}

/** Epic publishes its launcher for Windows and macOS only. */
export function hasEpicLauncher(userAgent = globalThis.navigator?.userAgent ?? '') {
  return /Windows|Macintosh|Mac OS X/i.test(userAgent) && !/Android|iPhone|iPad|CrOS/i.test(userAgent);
}
