import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildLibrary,
  classifyGroup,
  classifyKind,
  collectOfferRefs,
  describeAcquisition,
  filterEntries,
  foldText,
  summarizeByMonth,
} from '../extension/lib/model.js';

/* Helpers ---------------------------------------------------------------- */

const DAY = 86_400_000;
let nextId = 1;

/**
 * A normalized order, as EpicClient.fetchAllOrders returns it. Amounts are
 * list prices; `sale` is the store's discount on the whole order, `coupon`
 * and `reward` are what the buyer brought along. The total is derived the
 * way Epic derives it, unless given.
 */
function order(items, { at, type = 'PURCHASE', status = '', market = 'EGS_MKT', sale = 0, coupon = 0, reward = 0, total } = {}) {
  const list = [].concat(items).map((item) => ({
    offerId: '',
    namespace: 'ns',
    title: '',
    amount: 0,
    currency: 'TRY',
    gifted: false,
    ...item,
  }));
  const listTotal = list.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const id = nextId++;
  return {
    id: `order-${id}`,
    at: at ?? id * DAY,
    type,
    status,
    market,
    total: total === undefined ? listTotal - sale - coupon - reward : total,
    storeDiscount: sale,
    otherDiscount: coupon + reward,
    items: list,
  };
}

/** A weekly giveaway: priced, and the store's discount is the whole price. */
const claimed = (item, options = {}) => order(item, { ...options, sale: item.amount });

const game = (extra = {}) => ({
  title: '',
  offerType: 'BASE_GAME',
  categories: ['games', 'games/edition/base', 'applications'],
  cover: '',
  slug: '',
  listPrice: 59900,
  ...extra,
});

const titlesOf = (library, group) =>
  library.entries.filter((entry) => entry.group === group).map((entry) => entry.title);

/** The games, whatever shelf they are on; add-ons are told apart by `titlesOf(…, 'addon')`. */
const gameTitles = (library) =>
  library.entries.filter((entry) => entry.group !== 'addon').map((entry) => entry.title);

/* classifyKind ----------------------------------------------------------- */

test('classifyKind recognises games, editions and bundles', () => {
  assert.equal(classifyKind(game()), 'game');
  assert.equal(classifyKind(game({ offerType: 'OTHERS' })), 'game');
  assert.equal(classifyKind(game({ offerType: 'EDITION', categories: ['games/edition'] })), 'game');
  assert.equal(classifyKind({ offerType: 'BUNDLE', categories: ['bundles', 'bundles/games'] }), 'game');
  assert.equal(classifyKind({ offerType: 'BASE_GAME', categories: ['applications', 'games'] }), 'game');
});

test('classifyKind sets add-ons, currency and extras apart', () => {
  assert.equal(classifyKind({ offerType: 'DLC', categories: ['addons', 'applications'] }), 'addon');
  assert.equal(classifyKind({ offerType: 'ADD_ON', categories: ['addons', 'addons/durable'] }), 'addon');
  assert.equal(classifyKind({ offerType: 'OTHERS', categories: ['addons/durable'] }), 'addon');
  assert.equal(classifyKind({ offerType: 'VIRTUAL_CURRENCY', categories: [] }), 'addon');
  assert.equal(classifyKind({ offerType: 'OTHERS', categories: ['digitalextras/soundtrack'] }), 'addon');
  // An upgrade to an edition is filed under both; it is still an add-on.
  assert.equal(classifyKind({ offerType: 'ADD_ON', categories: ['addons', 'addons/durable', 'games', 'games/edition'] }), 'addon');
});

test('classifyKind sets demos and applications apart', () => {
  assert.equal(classifyKind({ offerType: 'BASE_GAME', categories: ['applications', 'games', 'games/demo'] }), 'demo');
  assert.equal(classifyKind({ offerType: 'OTHERS', categories: ['applications'] }), 'other');
  assert.equal(classifyKind({ offerType: 'OTHERS', categories: ['applications', 'editors', 'engines'] }), 'other');
});

test('classifyKind keeps an offer the store could not describe', () => {
  assert.equal(classifyKind(null), 'game');
  assert.equal(classifyKind({ offerType: '', categories: [] }), 'game');
});

/* describeAcquisition ---------------------------------------------------- */

const acquisitionOf = (anOrder, index = 0) => describeAcquisition(anOrder, anOrder.items[index]);

test('a priced item whose order the store discounted to nothing is a giveaway', () => {
  assert.deepEqual(acquisitionOf(claimed({ amount: 17800 })), { how: 'giveaway', charged: 0 });
});

test('a full-price purchase is bought for its price', () => {
  assert.deepEqual(acquisitionOf(order({ amount: 34900 })), { how: 'bought', charged: 34900 });
});

test('a purchase on sale is bought for the order total', () => {
  assert.deepEqual(acquisitionOf(order({ amount: 179900 }, { sale: 89950 })), { how: 'bought', charged: 89950 });
});

test('coupons and reward balance lower the charge but do not make a giveaway', () => {
  assert.deepEqual(acquisitionOf(order({ amount: 179900 }, { reward: 10712 })), { how: 'bought', charged: 169188 });
  assert.deepEqual(acquisitionOf(order({ amount: 40000 }, { sale: 20000, coupon: 15000 })), { how: 'bought', charged: 5000 });
});

test('a purchase fully covered by reward balance is bought for nothing', () => {
  assert.deepEqual(acquisitionOf(order({ amount: 9900 }, { reward: 9900 })), { how: 'bought', charged: 0 });
  assert.deepEqual(acquisitionOf(order({ amount: 9900 }, { sale: 5000, reward: 4900 })), { how: 'bought', charged: 0 });
});

test('an item without a price at the time is neither bought nor given away', () => {
  assert.deepEqual(acquisitionOf(order({ amount: 0 })), { how: 'zero', charged: 0 });
});

test('every priced item of a cart with something left to pay counts as bought', () => {
  const cart = order([{ amount: 174900 }, { amount: 149900 }], { sale: 218368 });

  assert.equal(acquisitionOf(cart, 0).how, 'bought');
  assert.equal(acquisitionOf(cart, 1).how, 'bought');
  // Epic does not say what each item of such a cart was charged.
  assert.equal(acquisitionOf(cart, 0).charged, null);
  assert.equal(acquisitionOf(cart, 1).charged, null);
});

test('an item of a discounted cart gets its share of what the cart came to', () => {
  // 3,248.00 of games for 1,064.32: shares follow the list prices.
  const cart = order([{ amount: 174900 }, { amount: 149900 }], { sale: 218368 });

  assert.equal(cart.total, 106432);
  assert.equal(acquisitionOf(cart, 0).estimate, 57312);
  assert.equal(acquisitionOf(cart, 1).estimate, 49120);
});

test('the shares of a cart add up to exactly what was charged for it', () => {
  const carts = [
    order([{ amount: 1700 }, { amount: 37200 }, { amount: 800 }, { amount: 5400 }], { sale: 26270, reward: 1200 }),
    order([{ amount: 999 }, { amount: 999 }, { amount: 999 }], { sale: 1000 }),
    order([{ amount: 100 }, { amount: 0 }, { amount: 300 }], { coupon: 1 }),
  ];

  for (const cart of carts) {
    const shares = cart.items.map((_, index) => acquisitionOf(cart, index)).map((acquisition) => acquisition.estimate ?? 0);
    assert.equal(shares.reduce((sum, share) => sum + share, 0), cart.total);
    assert.ok(shares.every((share) => Number.isInteger(share) && share >= 0));
  }
});

test('nothing is estimated where the figures already say what was charged', () => {
  assert.equal('estimate' in acquisitionOf(order({ amount: 34900 })), false);
  assert.equal('estimate' in acquisitionOf(order({ amount: 179900 }, { sale: 89950 })), false);
  assert.equal('estimate' in acquisitionOf(order([{ amount: 5000 }, { amount: 7000 }]), 0), false);
  // The free item of a discounted cart cost nothing; no share for it.
  assert.deepEqual(acquisitionOf(order([{ amount: 100 }, { amount: 0 }], { coupon: 10 }), 1), { how: 'zero', charged: 0 });
  // Without the order's total there is nothing to share out.
  assert.equal(acquisitionOf(order([{ amount: 100 }, { amount: 300 }], { sale: 50, total: null }), 0).estimate, null);
});

test('items of an undiscounted cart are bought for their own prices', () => {
  const cart = order([{ amount: 5000 }, { amount: 7000 }, { amount: 0 }]);

  assert.deepEqual(acquisitionOf(cart, 0), { how: 'bought', charged: 5000 });
  assert.deepEqual(acquisitionOf(cart, 1), { how: 'bought', charged: 7000 });
  assert.deepEqual(acquisitionOf(cart, 2), { how: 'zero', charged: 0 });
});

test('every priced item of a cart the store discounted to nothing is a giveaway', () => {
  const cart = order([{ amount: 117894 }, { amount: 530731 }, { amount: 589707 }], { sale: 1238332 });

  assert.deepEqual(acquisitionOf(cart, 1), { how: 'giveaway', charged: 0 });
});

test('without a list price the order total speaks for a lone item only', () => {
  assert.deepEqual(acquisitionOf(order({ amount: null }, { total: 700 })), { how: 'bought', charged: 700 });
  assert.deepEqual(acquisitionOf(order({ amount: null }, { total: 0 })), { how: 'unpriced', charged: 0 });
  assert.deepEqual(acquisitionOf(order({ amount: null }, { total: null })), { how: 'unknown', charged: null });
  assert.deepEqual(
    acquisitionOf(order([{ amount: null }, { amount: null }], { total: 900 })),
    { how: 'unknown', charged: null }
  );
});

/* classifyGroup ---------------------------------------------------------- */

test('classifyGroup puts purchases on the paid shelf, whatever the game costs today', () => {
  assert.equal(classifyGroup('bought', game()), 'paid');
  assert.equal(classifyGroup('bought', game({ listPrice: 0 })), 'paid');
  assert.equal(classifyGroup('bought', null), 'paid');
});

test('classifyGroup keeps a giveaway a gift even if the game is free today', () => {
  assert.equal(classifyGroup('giveaway', game()), 'gift');
  assert.equal(classifyGroup('giveaway', game({ listPrice: 0 })), 'gift');
  assert.equal(classifyGroup('giveaway', null), 'gift');
});

test('classifyGroup splits unpriced claims by what the store asks today', () => {
  assert.equal(classifyGroup('zero', game({ listPrice: 0 })), 'free');
  assert.equal(classifyGroup('zero', game({ listPrice: 59900 })), 'gift');
  // Free then, and nothing known now: free to play is the likelier story.
  assert.equal(classifyGroup('zero', game({ listPrice: null })), 'free');
  assert.equal(classifyGroup('zero', null), 'free');
});

test('classifyGroup calls a claim free only on evidence when its old price is unknown', () => {
  assert.equal(classifyGroup('unpriced', game({ listPrice: 0 })), 'free');
  assert.equal(classifyGroup('unpriced', game({ listPrice: null })), 'gift');
  assert.equal(classifyGroup('unpriced', null), 'gift');
});

/* buildLibrary ----------------------------------------------------------- */

test('buildLibrary splits a library into the three groups', () => {
  const orders = [
    order({ offerId: 'bought', title: 'Bought Game', amount: 34900 }),
    order({ offerId: 'on-sale', title: 'Bought On Sale', amount: 179900 }, { sale: 89950 }),
    claimed({ offerId: 'claimed', title: 'Claimed Game', amount: 17800 }),
    order({ offerId: 'f2p', title: 'Free To Play', amount: 0 }),
  ];
  const offers = {
    bought: game({ title: 'Bought Game' }),
    'on-sale': game({ title: 'Bought On Sale' }),
    claimed: game({ title: 'Claimed Game' }),
    f2p: game({ title: 'Free To Play', listPrice: 0 }),
  };

  const library = buildLibrary(orders, offers);

  assert.deepEqual(titlesOf(library, 'paid'), ['Bought Game', 'Bought On Sale']);
  assert.deepEqual(titlesOf(library, 'gift'), ['Claimed Game']);
  assert.deepEqual(titlesOf(library, 'free'), ['Free To Play']);
  assert.deepEqual(library.stats.counts, { paid: 2, gift: 1, free: 1, addon: 0 });
  assert.deepEqual(library.stats.acquired, { bought: 2, giveaway: 1, zero: 1, unpriced: 0 });
});

test('buildLibrary tells a giveaway from a purchase by the discount, not by the list price', () => {
  // The exact mistake of version 1.0: both items carry a price.
  const orders = [
    claimed({ offerId: 'gift', title: 'Given Away', amount: 17800 }),
    order({ offerId: 'paid', title: 'Paid For', amount: 17800 }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(titlesOf(library, 'gift'), ['Given Away']);
  assert.deepEqual(titlesOf(library, 'paid'), ['Paid For']);
});

test('buildLibrary records what was charged for a purchase', () => {
  const orders = [
    order({ offerId: 'full', title: 'A Full Price', amount: 34900 }),
    order({ offerId: 'sale', title: 'B On Sale', amount: 179900 }, { sale: 89950, reward: 10000 }),
    order({ offerId: 'balance', title: 'C With Balance', amount: 9900 }, { reward: 9900 }),
    order([{ offerId: 'cart-1', title: 'D In A Cart', amount: 174900 }, { offerId: 'cart-2', title: 'E In A Cart', amount: 149900 }], { sale: 218368 }),
    claimed({ offerId: 'gift', title: 'F Given Away', amount: 17800 }),
  ];

  const charged = Object.fromEntries(buildLibrary(orders, {}).entries.map((entry) => [entry.title, entry.charged]));

  assert.deepEqual(charged, {
    'A Full Price': 34900,
    'B On Sale': 79950,
    'C With Balance': 0,
    'D In A Cart': null,
    'E In A Cart': null,
    'F Given Away': 0,
  });
});

test('buildLibrary notes the estimated share of a game bought in a discounted cart', () => {
  const cart = order(
    [{ offerId: 'cart-1', title: 'D In A Cart', amount: 174900 }, { offerId: 'cart-2', title: 'E In A Cart', amount: 149900 }],
    { sale: 218368 }
  );
  const alone = order({ offerId: 'full', title: 'A Full Price', amount: 34900 });

  const byTitle = Object.fromEntries(buildLibrary([cart, alone], {}).entries.map((entry) => [entry.title, entry]));

  assert.deepEqual(
    [byTitle['D In A Cart'].charged, byTitle['D In A Cart'].estimate, byTitle['D In A Cart'].order, byTitle['D In A Cart'].orderTotal],
    [null, 57312, cart.id, 106432]
  );
  assert.equal(byTitle['E In A Cart'].estimate, 49120);
  assert.equal('estimate' in byTitle['A Full Price'], false);
  assert.equal('order' in byTitle['A Full Price'], false);
});

test('buildLibrary puts a purchase covered by reward balance on the paid shelf', () => {
  const orders = [order({ offerId: 'balance', title: 'With Balance', amount: 9900 }, { reward: 9900 })];

  assert.deepEqual(titlesOf(buildLibrary(orders, { balance: game({ title: 'With Balance' }) }), 'paid'), ['With Balance']);
});

test('buildLibrary files an unpriced claim of a game the store now sells under gifts', () => {
  const orders = [order({ offerId: 'was-free', title: 'Was Free', amount: 0 })];

  assert.deepEqual(titlesOf(buildLibrary(orders, { 'was-free': game({ title: 'Was Free' }) }), 'gift'), ['Was Free']);
});

test('buildLibrary keeps add-ons, demos and applications off the game shelves', () => {
  const orders = [
    order({ offerId: 'game', title: 'Game', amount: 100 }),
    order({ offerId: 'dlc', title: 'Game - Season Pass', amount: 100 }),
    claimed({ offerId: 'pack', title: 'Game - Free Pack', amount: 100 }),
    order({ offerId: 'bonus', title: 'Game - Bonus Skin', amount: 0 }),
    order({ offerId: 'vbucks', title: '1,000 V-Bucks', amount: 100 }),
    order({ offerId: 'demo', title: 'Game Demo', amount: 0 }),
    order({ offerId: 'app', title: 'Some App', amount: 0 }),
  ];
  const offers = {
    game: game({ title: 'Game' }),
    dlc: { title: 'Game - Season Pass', offerType: 'DLC', categories: ['addons'], listPrice: 100 },
    pack: { title: 'Game - Free Pack', offerType: 'ADD_ON', categories: ['addons', 'addons/durable'], listPrice: 100 },
    bonus: { title: 'Game - Bonus Skin', offerType: 'ADD_ON', categories: ['addons'], listPrice: 0 },
    vbucks: { title: '1,000 V-Bucks', offerType: 'VIRTUAL_CURRENCY', categories: ['addons'], listPrice: 100 },
    demo: { title: 'Game Demo', offerType: 'BASE_GAME', categories: ['games', 'games/demo'], listPrice: 0 },
    app: { title: 'Some App', offerType: 'OTHERS', categories: ['applications'], listPrice: 0 },
  };

  const library = buildLibrary(orders, offers);

  assert.deepEqual(gameTitles(library), ['Game']);
  assert.deepEqual(library.stats.counts, { paid: 1, gift: 0, free: 0, addon: 2 });
  // The two add-ons that cost nothing, the demo and the application.
  assert.deepEqual(library.stats.excluded, { addon: 2, demo: 1, other: 1 });
});

test('buildLibrary puts add-ons that were paid for on a shelf of their own', () => {
  const orders = [
    order({ offerId: 'game', title: 'Game', amount: 59900 }, { at: 1 * DAY }),
    order({ offerId: 'dlc', title: 'Game - Season Pass', amount: 29900 }, { at: 2 * DAY, sale: 9900 }),
    order({ offerId: 'upgrade', title: 'Game - Deluxe Upgrade', amount: 8900 }, { at: 3 * DAY, reward: 450 }),
    claimed({ offerId: 'pack', title: 'Game - Free Pack', amount: 4900 }, { at: 4 * DAY }),
    order({ offerId: 'bonus', title: 'Game - Bonus Skin', amount: 0 }, { at: 5 * DAY }),
  ];
  const addOn = (title) => ({ title, offerType: 'ADD_ON', categories: ['addons', 'addons/durable'], cover: `https://cdn.example/${title}.jpg`, slug: 'game', listPrice: 100 });
  const offers = {
    game: game({ title: 'Game' }),
    dlc: { ...addOn('Game - Season Pass'), offerType: 'DLC' },
    upgrade: addOn('Game - Deluxe Upgrade'),
    pack: addOn('Game - Free Pack'),
    bonus: addOn('Game - Bonus Skin'),
  };

  const library = buildLibrary(orders, offers);
  const addOns = library.entries.filter((entry) => entry.group === 'addon');

  assert.deepEqual(titlesOf(library, 'paid'), ['Game']);
  assert.deepEqual(addOns.map((entry) => [entry.title, entry.at, entry.charged, entry.times]), [
    ['Game - Deluxe Upgrade', 3 * DAY, 8450, 1],
    ['Game - Season Pass', 2 * DAY, 20000, 1],
  ]);
  assert.equal(addOns[0].cover, 'https://cdn.example/Game - Deluxe Upgrade.jpg');
  assert.equal(addOns[0].currency, 'TRY');
  assert.equal(library.stats.excluded.addon, 2);
});

test('buildLibrary shows an add-on bought again and again once, with its purchases added up', () => {
  const orders = [
    order({ offerId: 'coins', title: '1,000 Coins', amount: 7900 }, { at: 3 * DAY }),
    order({ offerId: 'coins', title: '1,000 Coins', amount: 7900 }, { at: 9 * DAY, sale: 1900 }),
    order({ offerId: 'coins', title: '1,000 Coins', amount: 7900 }, { at: 6 * DAY }),
  ];
  const offers = { coins: { title: '1,000 Coins', offerType: 'VIRTUAL_CURRENCY', categories: ['addons'], listPrice: 100 } };

  const [entry] = buildLibrary(orders, offers).entries;

  assert.equal(entry.group, 'addon');
  assert.equal(entry.times, 3);
  assert.equal(entry.at, 3 * DAY);
  assert.equal(entry.charged, 7900 + 7900 + 6000);
});

test('buildLibrary does not guess what repeated purchases came to when one of them is unknown', () => {
  const orders = [
    order({ offerId: 'coins', title: '1,000 Coins', amount: 7900 }, { at: 1 * DAY }),
    order([{ offerId: 'coins', title: '1,000 Coins', amount: 7900 }, { offerId: 'other', title: 'Other Pack', amount: 5000 }], { at: 2 * DAY, sale: 3000 }),
  ];
  const addOn = (title) => ({ title, offerType: 'ADD_ON', categories: ['addons'], listPrice: 100 });
  const library = buildLibrary(orders, { coins: addOn('1,000 Coins'), other: addOn('Other Pack') });
  const byTitle = Object.fromEntries(library.entries.map((entry) => [entry.title, entry]));

  assert.equal(byTitle['1,000 Coins'].times, 2);
  assert.equal(byTitle['1,000 Coins'].charged, null);
  assert.equal(byTitle['Other Pack'].charged, null);
});

test('buildLibrary counts an add-on as paid for when it was claimed for nothing first and bought later', () => {
  const orders = [
    claimed({ offerId: 'crate', title: 'Supply Crate', amount: 2000 }, { at: 1 * DAY }),
    order({ offerId: 'crate', title: 'Supply Crate', amount: 2000 }, { at: 8 * DAY }),
  ];
  const offers = { crate: { title: 'Supply Crate', offerType: 'CONSUMABLE', categories: ['addons'], listPrice: 100 } };

  const [entry] = buildLibrary(orders, offers).entries;

  assert.deepEqual([entry.group, entry.times, entry.at, entry.charged], ['addon', 1, 8 * DAY, 2000]);
});

test('buildLibrary merges an add-on that sits under two offers', () => {
  const orders = [
    order({ offerId: 'old-offer', namespace: 'game-ns', title: 'Expansion', amount: 5000 }, { at: 1 * DAY }),
    order({ offerId: 'new-offer', namespace: 'game-ns', title: 'Expansion', amount: 6000 }, { at: 5 * DAY }),
  ];
  const addOn = { title: 'Expansion', offerType: 'DLC', categories: ['addons'], listPrice: 100 };

  const library = buildLibrary(orders, { 'old-offer': addOn, 'new-offer': addOn });

  assert.equal(library.entries.length, 1);
  assert.deepEqual([library.entries[0].times, library.entries[0].at, library.entries[0].charged], [2, 1 * DAY, 11000]);
  assert.equal(library.stats.counts.addon, 1);
  assert.equal(library.stats.duplicates, 1);
});

test('buildLibrary leaves a refunded add-on off the add-on shelf', () => {
  const orders = [
    order({ offerId: 'dlc', title: 'Returned Pack', amount: 4000 }, { at: 1 * DAY }),
    order({ offerId: 'dlc', title: 'Returned Pack', amount: 4000 }, { at: 2 * DAY, type: 'REFUND' }),
  ];
  const offers = { dlc: { title: 'Returned Pack', offerType: 'DLC', categories: ['addons'], listPrice: 100 } };

  const library = buildLibrary(orders, offers);

  assert.deepEqual(library.entries, []);
  assert.equal(library.stats.refunded, 1);
});

test('buildLibrary leaves out orders from Epic\'s other shops', () => {
  const assets = Array.from({ length: 49 }, (_, index) => ({
    offerId: `asset-${index}`,
    namespace: 'ue',
    title: `Asset ${index}`,
    amount: 0,
  }));
  const orders = [
    order({ offerId: 'game', title: 'Game', amount: 100 }),
    order(assets, { market: 'UE_MKT' }),
    order([{ offerId: 'pack-1', namespace: 'x'.repeat(32), title: 'Priced Pack', amount: 117894 }], { market: 'UE_MKT', sale: 117894 }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(library.entries.map((entry) => entry.title), ['Game']);
  assert.equal(library.stats.otherMarkets, 50);
});

test('buildLibrary leaves out games bought as a present for someone else', () => {
  const orders = [
    order({ offerId: 'mine', title: 'Mine', amount: 100 }),
    order({ offerId: 'present', title: 'A Present', amount: 100, gifted: true }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(library.entries.map((entry) => entry.title), ['Mine']);
  assert.equal(library.stats.giftedAway, 1);
});

test('buildLibrary drops a game refunded on the day it was bought', () => {
  const orders = [
    order({ offerId: 'returned', title: 'Returned', amount: 83900 }, { at: 5 * DAY + 1000, type: 'REFUND' }),
    order({ offerId: 'returned', title: 'Returned', amount: 83900 }, { at: 5 * DAY }),
    order({ offerId: 'kept', title: 'Kept', amount: 500 }, { at: 1 * DAY }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(library.entries.map((entry) => entry.title), ['Kept']);
  assert.equal(library.stats.refunded, 1);
});

test('buildLibrary files a game refunded and later claimed for free under gifts', () => {
  const orders = [
    claimed({ offerId: 'twice', title: 'Twice', amount: 32970 }, { at: 500 * DAY }),
    order({ offerId: 'twice', title: 'Twice', amount: 32970 }, { at: 38 * DAY, type: 'REFUND' }),
    order({ offerId: 'twice', title: 'Twice', amount: 32970 }, { at: 35 * DAY }),
  ];

  const [entry] = buildLibrary(orders, {}).entries;

  assert.equal(entry.group, 'gift');
  assert.equal(entry.at, 500 * DAY);
});

test('buildLibrary counts a game bought again after a refund, at the later price', () => {
  const orders = [
    order({ offerId: 'again', title: 'Again', amount: 107608 }, { at: 300 * DAY, sale: 53804 }),
    order({ offerId: 'again', title: 'Again', amount: 74950 }, { at: 39 * DAY + 5000, type: 'REFUND' }),
    order({ offerId: 'again', title: 'Again', amount: 74950 }, { at: 39 * DAY }),
  ];

  const library = buildLibrary(orders, {});

  assert.equal(library.entries.length, 1);
  assert.equal(library.entries[0].group, 'paid');
  assert.equal(library.entries[0].charged, 53804);
  assert.equal(library.entries[0].at, 300 * DAY);
});

test('buildLibrary matches a refund that names only the title', () => {
  const orders = [
    order({ offerId: 'returned', title: 'Returned Game', amount: 900 }, { at: 1 * DAY }),
    order({ offerId: '', title: 'returned game', amount: 900 }, { at: 2 * DAY, type: 'REFUND' }),
  ];

  assert.equal(buildLibrary(orders, {}).entries.length, 0);
});

test('buildLibrary ignores a refund that matches nothing', () => {
  const orders = [
    order({ offerId: 'kept', title: 'Kept', amount: 500 }, { at: 1 * DAY }),
    order({ offerId: 'unknown', title: '', amount: 100 }, { at: 2 * DAY, type: 'REFUND' }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(library.entries.map((entry) => entry.title), ['Kept']);
  assert.equal(library.stats.refunded, 0);
});

test('buildLibrary puts a refund after its purchase when both carry the same time', () => {
  const orders = [
    order({ offerId: 'returned', title: 'Returned', amount: 900 }, { at: 5 * DAY, type: 'REFUND' }),
    order({ offerId: 'returned', title: 'Returned', amount: 900 }, { at: 5 * DAY }),
  ];

  assert.equal(buildLibrary(orders, {}).entries.length, 0);
});

test('buildLibrary drops a purchase whose own record says it was undone', () => {
  // Epic sends refunds as orders of their own; a status on the purchase is
  // not something it sends today, and is honoured should it ever appear.
  const orders = [
    order({ offerId: 'kept', title: 'Kept', amount: 500 }),
    order({ offerId: 'undone', title: 'Undone', amount: 900 }, { status: 'REFUNDED' }),
    order({ offerId: 'stopped', title: 'Stopped', amount: 900 }, { status: 'CANCELLED' }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(library.entries.map((entry) => entry.title), ['Kept']);
  assert.equal(library.stats.refunded, 2);
});

test('buildLibrary leaves out records Epic sent no figures for', () => {
  const orders = [
    order({ offerId: 'single', title: 'Single', amount: null }, { total: 700 }),
    order(
      [
        { offerId: 'first', title: 'First', amount: null },
        { offerId: 'second', title: 'Second', amount: null },
      ],
      { total: 900 }
    ),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(library.entries.map((entry) => [entry.title, entry.group]), [['Single', 'paid']]);
  assert.equal(library.stats.unknownAmount, 2);
});

test('buildLibrary shows a game once when it sits under two offers on one shelf', () => {
  const orders = [
    claimed({ offerId: 'first-offer', namespace: 'same', title: 'Twice', amount: 100 }, { at: 1 * DAY }),
    claimed({ offerId: 'second-offer', namespace: 'same', title: 'Twice', amount: 100 }, { at: 9 * DAY }),
  ];

  const library = buildLibrary(orders, {});

  assert.equal(library.entries.length, 1);
  assert.equal(library.entries[0].at, 1 * DAY);
  assert.equal(library.stats.duplicates, 1);
});

test('buildLibrary keeps the same title on two shelves when one was bought', () => {
  const orders = [
    claimed({ offerId: 'standard', namespace: 'same', title: 'Game', amount: 2000 }),
    order({ offerId: 'deluxe', namespace: 'same', title: 'Game', amount: 3000 }),
  ];

  assert.deepEqual(buildLibrary(orders, {}).stats.counts, { paid: 1, gift: 1, free: 0, addon: 0 });
});

test('buildLibrary keeps games the store no longer lists', () => {
  const orders = [
    order({ offerId: 'gone-paid', namespace: 'a', title: 'Delisted Purchase', amount: 1200 }),
    claimed({ offerId: 'gone-gift', namespace: 'b', title: 'Delisted Giveaway', amount: 1200 }),
    order({ offerId: 'gone-free', namespace: 'c', title: 'Delisted Free Game', amount: 0 }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(titlesOf(library, 'paid'), ['Delisted Purchase']);
  assert.deepEqual(titlesOf(library, 'gift'), ['Delisted Giveaway']);
  assert.deepEqual(titlesOf(library, 'free'), ['Delisted Free Game']);
  assert.equal(library.stats.unresolved, 3);
});

test('buildLibrary treats unlisted purchases made inside a listed game as add-ons', () => {
  const orders = [
    order({ offerId: 'base', namespace: 'arena', title: 'Arena', amount: 0 }),
    order({ offerId: 'coins', namespace: 'arena', title: 'Arena - 500 Coins', amount: 4900 }),
    order({ offerId: 'lonely', namespace: 'other', title: 'Lonely Delisted Game', amount: 4900 }),
  ];
  const offers = { base: game({ title: 'Arena', listPrice: 0 }) };

  const library = buildLibrary(orders, offers);

  assert.deepEqual(gameTitles(library), ['Arena', 'Lonely Delisted Game']);
  assert.deepEqual(titlesOf(library, 'addon'), ['Arena - 500 Coins']);
  assert.equal(library.stats.excluded.addon, 0);
  assert.equal(library.stats.excludedUnlisted, 0);
});

test('buildLibrary leaves out unlisted things inside a listed game that cost nothing', () => {
  const orders = [
    order({ offerId: 'base', namespace: 'arena', title: 'Arena', amount: 0 }),
    claimed({ offerId: 'skin', namespace: 'arena', title: 'Arena - Welcome Skin', amount: 900 }),
  ];
  const offers = { base: game({ title: 'Arena', listPrice: 0 }) };

  const library = buildLibrary(orders, offers);

  assert.deepEqual(library.entries.map((entry) => entry.title), ['Arena']);
  assert.equal(library.stats.excluded.addon, 1);
  assert.equal(library.stats.excludedUnlisted, 1);
});

test('buildLibrary keeps a game bought through an older, unlisted offer', () => {
  const orders = [
    order({ offerId: 'old-offer', namespace: 'saga', title: 'Saga', amount: 9900 }, { at: 1 * DAY }),
    claimed({ offerId: 'new-offer', namespace: 'saga', title: 'Saga', amount: 9900 }, { at: 9 * DAY }),
  ];
  const offers = { 'new-offer': game({ title: 'Saga' }) };

  assert.deepEqual(buildLibrary(orders, offers).stats.counts, { paid: 1, gift: 1, free: 0, addon: 0 });
});

test('buildLibrary treats unlisted things that were bought more than once as add-ons', () => {
  const orders = [
    order({ offerId: 'tokens', namespace: 'tokens-ns', title: 'Mystery Tokens', amount: 1900 }),
    order({ offerId: 'tokens', namespace: 'tokens-ns', title: 'Mystery Tokens', amount: 1900 }),
    claimed({ offerId: 'reissued', namespace: 'gift-ns', title: 'Reissued Giveaway', amount: 500 }),
    claimed({ offerId: 'reissued', namespace: 'gift-ns', title: 'Reissued Giveaway', amount: 500 }),
  ];

  const library = buildLibrary(orders, {});

  assert.deepEqual(gameTitles(library), ['Reissued Giveaway']);
  const [tokens] = library.entries.filter((entry) => entry.group === 'addon');
  assert.deepEqual([tokens.title, tokens.times, tokens.charged], ['Mystery Tokens', 2, 3800]);
  assert.equal(library.stats.excluded.addon, 0);
});

test('buildLibrary treats unlisted Fortnite purchases as add-ons and leaves out Unreal Engine content', () => {
  const orders = [
    order({ offerId: 'fortnite', namespace: 'fn', title: 'Fortnite', amount: 0 }),
    order({ offerId: 'pack', namespace: 'fn', title: 'Some Fortnite Pack', amount: 9900 }),
    order({ offerId: 'asset', namespace: 'ue', title: 'Stylized Forest Pack', amount: 0 }),
  ];
  const offers = { fortnite: game({ title: 'Fortnite', listPrice: 0 }) };

  const library = buildLibrary(orders, offers);

  assert.deepEqual(library.entries.map((entry) => [entry.title, entry.group]), [
    ['Fortnite', 'free'],
    ['Some Fortnite Pack', 'addon'],
  ]);
  assert.deepEqual(library.stats.excluded, { addon: 0, demo: 0, other: 1 });
});

test('buildLibrary prefers the catalogue title and carries cover and slug', () => {
  const orders = [order({ offerId: 'game', title: 'game (order text)', amount: 100 })];
  const offers = {
    game: game({ title: 'Game', cover: 'https://cdn.example/cover.jpg', slug: 'game' }),
  };

  const [entry] = buildLibrary(orders, offers).entries;

  assert.equal(entry.title, 'Game');
  assert.equal(entry.cover, 'https://cdn.example/cover.jpg');
  assert.equal(entry.slug, 'game');
  assert.equal(entry.currency, 'TRY');
});

test('buildLibrary sorts titles the Turkish way', () => {
  const orders = ['Zula', 'Çark', 'Cities', 'İnce', 'Ion', 'Şehir', 'Sable'].map((title) =>
    order({ offerId: title, namespace: title, title, amount: 100 })
  );

  const titles = buildLibrary(orders, {}).entries.map((entry) => entry.title);

  assert.deepEqual(titles, ['Cities', 'Çark', 'Ion', 'İnce', 'Sable', 'Şehir', 'Zula']);
});

test('buildLibrary copes with an empty history', () => {
  const library = buildLibrary([], {});

  assert.deepEqual(library.entries, []);
  assert.deepEqual(library.stats.counts, { paid: 0, gift: 0, free: 0, addon: 0 });
});

/* summarizeByMonth -------------------------------------------------------- */

/** Noon on a day of this computer's calendar, so that the month never depends on the time zone. */
const on = (year, month, day) => new Date(year, month - 1, day, 12).getTime();

const summaryOf = (orders, offers = {}) => summarizeByMonth(buildLibrary(orders, offers).entries);

test('summarizeByMonth counts the games of each month shelf by shelf, newest month first', () => {
  const orders = [
    order({ offerId: 'a', title: 'Bought In June', amount: 10000 }, { at: on(2024, 6, 3) }),
    claimed({ offerId: 'b', title: 'Given In June', amount: 5000 }, { at: on(2024, 6, 20) }),
    claimed({ offerId: 'c', title: 'Given In June Too', amount: 5000 }, { at: on(2024, 6, 27) }),
    order({ offerId: 'd', title: 'Free In May', amount: 0 }, { at: on(2024, 5, 9) }),
    claimed({ offerId: 'e', title: 'Given Last Year', amount: 5000 }, { at: on(2023, 12, 31) }),
  ];

  const offers = {
    a: game({ title: 'Bought In June' }),
    b: game({ title: 'Given In June' }),
    c: game({ title: 'Given In June Too' }),
    d: game({ title: 'Free In May', listPrice: 0 }),
    e: game({ title: 'Given Last Year' }),
  };

  const { rows } = summaryOf(orders, offers);

  assert.deepEqual(
    rows.map((row) => [row.key, row.paid, row.gift, row.free]),
    [
      ['2024-06', 1, 2, 0],
      ['2024-05', 0, 0, 1],
      ['2023-12', 0, 1, 0],
    ]
  );
});

test('summarizeByMonth adds up what the purchases of a month came to', () => {
  const orders = [
    order({ offerId: 'a', title: 'Full Price', amount: 34900 }, { at: on(2024, 6, 3) }),
    order({ offerId: 'b', title: 'On Sale', amount: 179900 }, { at: on(2024, 6, 9), sale: 89950, reward: 10000 }),
    order({ offerId: 'c', title: 'With Balance', amount: 9900 }, { at: on(2024, 6, 12), reward: 9900 }),
    claimed({ offerId: 'd', title: 'Given Away', amount: 17800 }, { at: on(2024, 6, 13) }),
    order({ offerId: 'e', title: 'Another Month', amount: 5000 }, { at: on(2024, 7, 1) }),
  ];

  const { rows, total } = summaryOf(orders);
  const june = rows.find((row) => row.key === '2024-06');

  assert.deepEqual(june.money, { TRY: 34900 + 79950 });
  assert.equal(june.paid, 3);
  assert.equal(june.approximate, false);
  assert.equal(june.unknown, 0);
  assert.deepEqual(total.money, { TRY: 34900 + 79950 + 5000 });
  assert.deepEqual([total.paid, total.gift, total.free], [4, 1, 0]);
});

test('summarizeByMonth leaves a month without purchases without money', () => {
  const { rows } = summaryOf([claimed({ offerId: 'a', title: 'Given Away', amount: 17800 }, { at: on(2024, 6, 13) })]);

  assert.deepEqual(rows[0].money, {});
});

test('summarizeByMonth is exact for a discounted cart whose items are all bought games', () => {
  const orders = [
    order(
      [{ offerId: 'x', title: 'First Of Two', amount: 174900 }, { offerId: 'y', title: 'Second Of Two', amount: 149900 }],
      { at: on(2023, 6, 5), sale: 218368 }
    ),
    order({ offerId: 'z', title: 'Alone', amount: 1000 }, { at: on(2023, 6, 6) }),
  ];

  const { rows, total } = summaryOf(orders);

  assert.deepEqual(rows[0].money, { TRY: 106432 + 1000 });
  assert.equal(rows[0].approximate, false);
  assert.equal(total.approximate, false);
});

test('summarizeByMonth marks a month approximate when a cart mixed a game with add-ons', () => {
  const orders = [
    order(
      [
        { offerId: 'pack-1', title: 'Game - Night Pack', amount: 1700 },
        { offerId: 'game', title: 'Game', amount: 37200 },
        { offerId: 'pack-2', title: 'Game - Paint Pack', amount: 800 },
        { offerId: 'pack-3', title: 'Game - Track Pack', amount: 5400 },
      ],
      { at: on(2024, 11, 27), sale: 26270, reward: 1200 }
    ),
  ];
  const addOn = (title) => ({ title, offerType: 'ADD_ON', categories: ['addons'], listPrice: 100 });
  const offers = {
    game: game({ title: 'Game' }),
    'pack-1': addOn('Game - Night Pack'),
    'pack-2': addOn('Game - Paint Pack'),
    'pack-3': addOn('Game - Track Pack'),
  };

  const { rows, total } = summaryOf(orders, offers);

  // 176.30 for the cart; the game's share by list price is 145.41.
  assert.equal(rows[0].paid, 1);
  assert.deepEqual(rows[0].money, { TRY: 14541 });
  assert.equal(rows[0].approximate, true);
  assert.equal(total.approximate, true);
});

test('summarizeByMonth counts a purchase of unknown amount among the games but not in the money', () => {
  const orders = [
    order([{ offerId: 'x', title: 'First', amount: 100 }, { offerId: 'y', title: 'Second', amount: 300 }], { at: on(2024, 3, 2), sale: 50, total: null }),
    order({ offerId: 'z', title: 'Known', amount: 700 }, { at: on(2024, 3, 9) }),
  ];

  const { rows, total } = summaryOf(orders);

  assert.equal(rows[0].paid, 3);
  assert.deepEqual(rows[0].money, { TRY: 700 });
  assert.equal(rows[0].unknown, 2);
  assert.equal(total.unknown, 2);
});

test('summarizeByMonth keeps currencies apart', () => {
  const orders = [
    order({ offerId: 'a', title: 'In Lira', amount: 10000 }, { at: on(2024, 6, 3) }),
    order({ offerId: 'b', title: 'In Dollars', amount: 599, currency: 'USD' }, { at: on(2024, 6, 4) }),
    order({ offerId: 'c', title: 'In Dollars Later', amount: 1000, currency: 'USD' }, { at: on(2024, 8, 4) }),
  ];

  const { rows, total } = summaryOf(orders);

  assert.deepEqual(rows.find((row) => row.key === '2024-06').money, { TRY: 10000, USD: 599 });
  assert.deepEqual(total.money, { USD: 1599, TRY: 10000 });
});

test('summarizeByMonth leaves add-ons out', () => {
  const orders = [
    order({ offerId: 'game', title: 'Game', amount: 10000 }, { at: on(2024, 6, 3) }),
    order({ offerId: 'dlc', title: 'Game - Season Pass', amount: 29900 }, { at: on(2024, 6, 4) }),
  ];
  const offers = {
    game: game({ title: 'Game' }),
    dlc: { title: 'Game - Season Pass', offerType: 'DLC', categories: ['addons'], listPrice: 100 },
  };

  const { rows, total } = summaryOf(orders, offers);

  assert.deepEqual([rows.length, rows[0].paid], [1, 1]);
  assert.deepEqual(total.money, { TRY: 10000 });
});

test('summarizeByMonth puts games without a date in a row of their own, last', () => {
  const entries = [
    { title: 'Dated', group: 'gift', at: on(2020, 1, 5), charged: 0, currency: 'TRY' },
    { title: 'Undated', group: 'gift', at: null, charged: 0, currency: 'TRY' },
    { title: 'Older', group: 'free', at: on(2019, 3, 5), charged: 0, currency: 'TRY' },
  ];

  assert.deepEqual(summarizeByMonth(entries).rows.map((row) => row.key), ['2020-01', '2019-03', '']);
});

test('summarizeByMonth copes with an empty library', () => {
  const { rows, total } = summarizeByMonth([]);

  assert.deepEqual(rows, []);
  assert.deepEqual([total.paid, total.gift, total.free, total.money], [0, 0, 0, {}]);
});

/* collectOfferRefs, filterEntries, foldText ------------------------------- */

test('collectOfferRefs lists each offer once and skips what it cannot or need not look up', () => {
  const orders = [
    order({ offerId: 'a', namespace: 'one' }),
    order([{ offerId: 'a', namespace: 'one' }, { offerId: 'b', namespace: 'two' }]),
    order({ offerId: '', namespace: 'three' }),
    order({ offerId: 'c', namespace: '' }),
    order({ offerId: 'asset', namespace: 'ue' }, { market: 'UE_MKT' }),
  ];

  assert.deepEqual(collectOfferRefs(orders), [
    { offerId: 'a', namespace: 'one' },
    { offerId: 'b', namespace: 'two' },
  ]);
});

test('foldText ignores case, accents and the dotless i', () => {
  assert.equal(foldText('  The WITCHER  3 '), 'the witcher 3');
  assert.equal(foldText('Pokémon'), 'pokemon');
  assert.equal(foldText('Işık'), foldText('isik'));
  assert.equal(foldText('İstanbul'), foldText('istanbul'));
});

test('filterEntries narrows one group by search text', () => {
  const entries = [
    { title: 'The Witcher 3', group: 'paid' },
    { title: 'Control', group: 'paid' },
    { title: 'Witch It', group: 'gift' },
  ];

  assert.deepEqual(filterEntries(entries, 'paid', 'WITCH').map((entry) => entry.title), ['The Witcher 3']);
  assert.equal(filterEntries(entries, 'paid', '').length, 2);
  assert.equal(filterEntries(entries, 'free', '').length, 0);
});
