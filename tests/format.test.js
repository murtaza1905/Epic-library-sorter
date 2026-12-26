import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  formatCount,
  formatDate,
  formatDateTime,
  formatMoney,
  formatMonth,
  hasEpicLauncher,
  launcherUrl,
  storeUrl,
  useFormats,
} from '../extension/lib/format.js';

// Noon on 13 February 2023, by this computer's clock.
const NOON = new Date(2023, 1, 13, 12, 0).getTime();

// Formats put no-break spaces between a currency code and its amount, and
// before "PM"; to a reader they are spaces.
const plain = (text) => text.replace(/\s/gu, ' ');

/** Runs `body` with English formats, then puts the Turkish ones back. */
function inEnglish(locale, body) {
  useFormats('en', locale);
  try {
    body();
  } finally {
    useFormats('tr', 'tr-TR');
  }
}

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const EDGE_WINDOWS = `${CHROME_WINDOWS} Edg/158.0.0.0`;
const FIREFOX_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0';
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const CHROME_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const CHROME_OS =
  'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

test('launcherUrl is the product page address the Epic Games Launcher understands', () => {
  assert.equal(launcherUrl('ornek-oyun-2'), 'com.epicgames.launcher://store/product/ornek-oyun-2');
  assert.equal(launcherUrl(''), '');
  assert.equal(launcherUrl(undefined), '');
});

test('formatMonth names a month the Turkish way', () => {
  assert.equal(formatMonth('2024-06'), 'Haziran 2024');
  assert.equal(formatMonth('2026-12'), 'Aralık 2026');
  assert.equal(formatMonth('2019-01'), 'Ocak 2019');
  assert.equal(formatMonth('2024-06', true), 'Haz 2024');
  assert.equal(formatMonth('2026-12', true), 'Ara 2026');
  assert.equal(formatMonth(''), '');
  assert.equal(formatMonth('total'), '');
});

test('formatMonth names a month in English once English is in use', () => {
  inEnglish('en-GB', () => {
    assert.equal(formatMonth('2024-06'), 'June 2024');
    assert.equal(formatMonth('2026-12', true), 'Dec 2026');
    assert.equal(formatMonth(''), '');
  });
  assert.equal(formatMonth('2024-06'), 'Haziran 2024');
});

test('dates, counts and amounts are written the Turkish way to begin with', () => {
  assert.equal(formatDate(NOON), '13.02.2023');
  assert.equal(formatDateTime(NOON), '13.02.2023 12:00');
  assert.equal(formatCount(15686), '15.686');
  assert.equal(formatMoney(5900, 'TRY'), '₺59,00');
  assert.equal(formatMoney(1568627, 'TRY'), '₺15.686,27');
  assert.equal(formatMoney(5999, 'USD'), '$59,99');
  assert.equal(formatMoney(100, 'JPY'), '¥100');
  assert.equal(formatMoney(59, 'TRY', false), '₺59,00');
  assert.equal(formatMoney(5900, ''), '59,00');
  assert.equal(formatMoney(5900, 'not a currency'), '59,00 not a currency');
  assert.equal(formatMoney(null, 'TRY'), '');
  assert.equal(formatDate(0), '');
  assert.equal(formatDate(undefined), '');
  assert.equal(formatDateTime(null), '');
});

test('English dates name the month, so day and month cannot be mixed up', () => {
  inEnglish('en-GB', () => {
    assert.equal(formatDate(NOON), '13 Feb 2023');
    assert.equal(plain(formatDateTime(NOON)), '13 Feb 2023, 12:00');
  });
  inEnglish('en-US', () => {
    assert.equal(formatDate(NOON), 'Feb 13, 2023');
    assert.equal(plain(formatDateTime(NOON)), 'Feb 13, 2023, 12:00 PM');
  });
});

test('English counts and amounts follow the reader’s kind of English', () => {
  inEnglish('en-GB', () => {
    assert.equal(formatCount(15686), '15,686');
    assert.equal(plain(formatMoney(5900, 'TRY')), 'TRY 59.00');
    assert.equal(plain(formatMoney(1568627, 'TRY')), 'TRY 15,686.27');
    assert.equal(formatMoney(5999, 'GBP'), '£59.99');
    assert.equal(formatMoney(5999, 'USD'), 'US$59.99');
    assert.equal(formatMoney(5900, ''), '59.00');
  });
  inEnglish('en-US', () => {
    assert.equal(formatMoney(5999, 'USD'), '$59.99');
    assert.equal(formatMoney(5999, 'EUR'), '€59.99');
  });
  assert.equal(formatMoney(5900, 'TRY'), '₺59,00');
});

test('storeUrl is the product page on the web', () => {
  assert.equal(storeUrl('ornek-oyun-2'), 'https://store.epicgames.com/p/ornek-oyun-2');
  assert.equal(storeUrl(''), '');
});

test('hasEpicLauncher is true where Epic publishes a launcher', () => {
  assert.equal(hasEpicLauncher(CHROME_WINDOWS), true);
  assert.equal(hasEpicLauncher(EDGE_WINDOWS), true);
  assert.equal(hasEpicLauncher(FIREFOX_WINDOWS), true);
  assert.equal(hasEpicLauncher(CHROME_MAC), true);
});

test('hasEpicLauncher is false where it does not', () => {
  assert.equal(hasEpicLauncher(CHROME_LINUX), false);
  assert.equal(hasEpicLauncher(CHROME_OS), false);
  assert.equal(hasEpicLauncher(''), false);
});
