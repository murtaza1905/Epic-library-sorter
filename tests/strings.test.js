import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TEXT, TEXTS, useTexts } from '../extension/lib/strings.js';

/** Every entry of a language: its path, and whether it is a text or a function of n arguments. */
function entriesOf(texts, prefix = '') {
  return Object.entries(texts).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'function') return [`${path} (function of ${value.length})`];
    if (typeof value === 'string') return [`${path} (text)`];
    return entriesOf(value, path);
  });
}

/** Every text of a language that is not built at run time. */
function fixedTexts(texts) {
  return Object.values(texts).flatMap((value) => {
    if (typeof value === 'string') return [value];
    return typeof value === 'function' ? [] : fixedTexts(value);
  });
}

/** Runs `body` with English texts, then puts the Turkish ones back. */
function inEnglish(body) {
  useTexts('en');
  try {
    body();
  } finally {
    useTexts('tr');
  }
}

test('Turkish and English have the same entries', () => {
  assert.deepEqual(entriesOf(TEXTS.en).sort(), entriesOf(TEXTS.tr).sort());
  assert.ok(entriesOf(TEXTS.tr).length > 50);
});

test('no text is empty in either language', () => {
  for (const [language, texts] of Object.entries(TEXTS)) {
    for (const text of fixedTexts(texts)) assert.notEqual(text.trim(), '', language);
  }
});

test('the two languages differ wherever a text is made of words', () => {
  const same = entriesOf(TEXTS.tr)
    .filter((entry) => entry.endsWith('(text)'))
    .map((entry) => entry.replace(' (text)', ''))
    .filter((path) => {
      const at = (texts) => path.split('.').reduce((value, key) => value[key], texts);
      return at(TEXTS.tr) === at(TEXTS.en);
    });
  // Signs, not words.
  assert.deepEqual(same.sort(), ['summary.marks.approximate', 'summary.marks.unknown', 'summary.none']);
});

test('TEXT is the set of the language in use', () => {
  assert.equal(TEXT.refresh.idle, 'Güncelle');
  inEnglish(() => assert.equal(TEXT.refresh.idle, 'Refresh'));
  assert.equal(TEXT.refresh.idle, 'Güncelle');
  // A language the page does not speak leaves it in Turkish.
  useTexts('de');
  assert.equal(TEXT.refresh.idle, 'Güncelle');
});

test('Turkish counts keep the noun singular', () => {
  assert.equal(TEXT.tabLabel('paid', 19), 'Satın aldıklarım: 19 oyun');
  assert.equal(TEXT.tabLabel('gift', 1), 'Epic’in bedava verdikleri: 1 oyun');
  assert.equal(TEXT.tabLabel('addon', 10), 'Satın aldığım eklentiler: 10 eklenti');
  assert.equal(TEXT.empty.group('free'), 'Bu grupta oyun yok.');
  assert.equal(TEXT.empty.search('addon', 'zzz'), 'Bu grupta “zzz” ile eşleşen eklenti yok.');
  assert.equal(TEXT.notices.unknownAmount(3), '3 kaydın fiyat bilgisi okunamadı; bu kayıtlar hiçbir gruba eklenmedi.');
});

test('English counts tell one from several', () => {
  inEnglish(() => {
    assert.equal(TEXT.tabLabel('paid', 19), 'Games I bought: 19 games');
    assert.equal(TEXT.tabLabel('paid', 1), 'Games I bought: 1 game');
    assert.equal(TEXT.tabLabel('free', 0), 'Always free: 0 games');
    assert.equal(TEXT.tabLabel('addon', 1), 'Add-ons I bought: 1 add-on');
    assert.equal(TEXT.tabLabel('addon', 10), 'Add-ons I bought: 10 add-ons');
    assert.equal(TEXT.empty.group('gift'), 'No games in this group.');
    assert.equal(TEXT.empty.group('addon'), 'No add-ons in this group.');
    assert.equal(TEXT.empty.search('paid', 'zzz'), 'No games in this group match “zzz”.');
    assert.equal(TEXT.notices.unknownAmount(1), 'The price of 1 record could not be read; it was not added to any group.');
    assert.equal(TEXT.notices.unknownAmount(3), 'The price of 3 records could not be read; they were not added to any group.');
    assert.equal(TEXT.progress.orders(1, null), 'Reading purchase history: 1 order');
    assert.equal(TEXT.progress.orders(40, null), 'Reading purchase history: 40 orders');
    assert.equal(TEXT.progress.orders(40, 85), 'Reading purchase history: 40 of 85 orders');
    assert.equal(TEXT.progress.orders(0, null), 'Reading purchase history');
  });
});

test('what a card says about its purchase reads as a sentence in both languages', () => {
  assert.equal(TEXT.tooltip.acquiredPaid('13.02.2023', '₺59,00'), '13.02.2023 tarihinde alındı, ₺59,00 ödendi');
  assert.equal(TEXT.tooltip.boughtTimes(2, '13.02.2023', '₺158,00'), '2 kez satın alındı; ilk alım 13.02.2023; toplam ₺158,00 ödendi');
  assert.equal(TEXT.tooltip.boughtTimes(2, '', ''), '2 kez satın alındı');
  inEnglish(() => {
    assert.equal(TEXT.tooltip.acquired('13 Feb 2023'), 'Acquired on 13 Feb 2023');
    assert.equal(TEXT.tooltip.acquiredPaid('13 Feb 2023', 'TRY 59.00'), 'Bought on 13 Feb 2023 for TRY 59.00');
    assert.equal(TEXT.tooltip.acquiredWithBalance('13 Feb 2023'), 'Bought on 13 Feb 2023 with a coupon or rewards balance');
    assert.equal(TEXT.tooltip.boughtTimes(2, '13 Feb 2023', 'TRY 158.00'), 'Bought 2 times; first on 13 Feb 2023; TRY 158.00 paid in total');
    assert.equal(TEXT.tooltip.boughtTimes(2, '', ''), 'Bought 2 times');
  });
});
