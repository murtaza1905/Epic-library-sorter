/*
 * Epic Kütüphane Ayırıcı — dates, amounts, counts and image addresses.
 *
 * Dates, amounts and counts are written the way the page's language writes
 * them; `useFormats` changes the language.
 */

// A Turkish date is all figures. An English one names the month, because
// 03/04 is March to some readers and April to others.
const DATE_STYLES = {
  tr: { day: '2-digit', month: '2-digit', year: 'numeric' },
  en: { day: 'numeric', month: 'short', year: 'numeric' },
};
const TIME_STYLE = { hour: '2-digit', minute: '2-digit' };

function createFormats(language, locale) {
  const dateStyle = DATE_STYLES[language] ?? DATE_STYLES.en;
  return {
    locale,
    date: new Intl.DateTimeFormat(locale, dateStyle),
    dateTime: new Intl.DateTimeFormat(locale, { ...dateStyle, ...TIME_STYLE }),
    count: new Intl.NumberFormat(locale),
    month: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }),
    shortMonth: new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }),
  };
}

let formats = createFormats('tr', 'tr-TR');

/**
 * From here on, dates, amounts and counts are written for `language`
 * ('tr' or 'en'), with the conventions of `locale` (such as 'en-GB').
 */
export function useFormats(language, locale) {
  formats = createFormats(language, locale);
}

const isTimestamp = (value) => Number.isFinite(value) && value > 0;

export const formatDate = (timestamp) =>
  isTimestamp(timestamp) ? formats.date.format(timestamp) : '';

export const formatDateTime = (timestamp) =>
  isTimestamp(timestamp) ? formats.dateTime.format(timestamp) : '';

export const formatCount = (value) => formats.count.format(value);

/**
 * @param {number} amount    as Epic reports it
 * @param {string} currency  ISO 4217 code
 * @param {boolean} minorUnits  whether `amount` is in kuruş/cents
 */
export function formatMoney(amount, currency, minorUnits = true) {
  if (!Number.isFinite(amount)) return '';
  try {
    const formatter = new Intl.NumberFormat(formats.locale, { style: 'currency', currency });
    const digits = formatter.resolvedOptions().maximumFractionDigits;
    return formatter.format(minorUnits ? amount / 10 ** digits : amount);
  } catch {
    // Unknown or missing currency code.
    const value = (minorUnits ? amount / 100 : amount).toLocaleString(formats.locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return currency ? `${value} ${currency}` : value;
  }
}

/**
 * The name of the month with the key `2024-06`: `Haziran 2024` or
 * `June 2024`, and `Haz 2024` or `Jun 2024` when `short`.
 */
export function formatMonth(key, short = false) {
  const [year, month] = String(key).split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return '';
  return (short ? formats.shortMonth : formats.month).format(new Date(year, month - 1, 1));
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
