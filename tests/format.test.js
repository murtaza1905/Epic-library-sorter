import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatMonth, hasEpicLauncher, launcherUrl, storeUrl } from '../extension/lib/format.js';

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
