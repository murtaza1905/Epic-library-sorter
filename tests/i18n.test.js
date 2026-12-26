import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatMonth } from '../extension/lib/format.js';
import { LANGUAGES, LANGUAGE_NAMES, languageFor, localeFor, useLanguage } from '../extension/lib/i18n.js';
import { TEXT } from '../extension/lib/strings.js';

test('the page speaks Turkish to a Turkish browser and English to every other', () => {
  for (const tag of ['tr', 'tr-TR', 'TR-tr', 'tr_TR', 'tr-CY']) assert.equal(languageFor(tag), 'tr', tag);
  for (const tag of ['en', 'en-US', 'en-GB', 'de', 'de-DE', 'fr-FR', 'az-AZ', 'trv', '', null, undefined]) {
    assert.equal(languageFor(tag), 'en', String(tag));
  }
});

test('each language is offered under its own name', () => {
  assert.deepEqual(LANGUAGES, ['tr', 'en']);
  assert.deepEqual(LANGUAGE_NAMES, { tr: 'Türkçe', en: 'English' });
});

test('Turkish is always written the Turkish way', () => {
  assert.equal(localeFor('tr', ['en-US', 'en']), 'tr-TR');
  assert.equal(localeFor('tr', []), 'tr-TR');
});

test('English follows the reader’s own kind of English when the browser names one', () => {
  assert.equal(localeFor('en', ['en-US', 'en']), 'en-US');
  assert.equal(localeFor('en', ['tr-TR', 'tr', 'en-AU', 'en']), 'en-AU');
  assert.equal(localeFor('en', ['en']), 'en');
  assert.equal(localeFor('en', ['de-DE', 'de']), 'en-GB');
  assert.equal(localeFor('en', []), 'en-GB');
  // Not a language tag at all.
  assert.equal(localeFor('en', ['en-!!']), 'en-GB');
});

test('useLanguage switches words and formats together', () => {
  assert.equal(useLanguage('en'), 'en');
  assert.equal(TEXT.summary.total, 'Total');
  assert.equal(formatMonth('2024-06'), 'June 2024');

  assert.equal(useLanguage('tr'), 'tr');
  assert.equal(TEXT.summary.total, 'Toplam');
  assert.equal(formatMonth('2024-06'), 'Haziran 2024');

  // A language the page does not speak falls back to English.
  assert.equal(useLanguage('de'), 'en');
  assert.equal(TEXT.summary.total, 'Total');
  useLanguage('tr');
});
