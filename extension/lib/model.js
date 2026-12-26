/*
 * Epic Kütüphane Ayırıcı — turns raw orders and catalogue data into the
 * library the page shows. Pure functions only: no network, no browser APIs.
 *
 * How Epic records an order, as far as this file is concerned:
 *   - every item carries its list price, not what was paid for it;
 *   - the store's own discount (a sale, or the whole price for a giveaway)
 *     is one figure for the order;
 *   - coupons and reward balance are separate figures;
 *   - the order total is what was actually charged.
 * So a giveaway is an item that had a price, in an order whose store
 * discount left nothing to pay.
 *
 * Games go on three shelves by how they were come by. Add-ons are not
 * games and stay off those shelves; the ones that were paid for get a
 * shelf of their own.
 */

/** The shelves, in the order they are shown: three for games, one for add-ons. */
export const GROUPS = ['paid', 'gift', 'free', 'addon'];

/** Bumped whenever the stored library changes shape. */
export const LIBRARY_SCHEMA = 4;

const ADDON_OFFER_TYPES = new Set([
  'DLC',
  'ADD_ON',
  'ADDON',
  'CONSUMABLE',
  'VIRTUAL_CURRENCY',
  'UNLOCKABLE',
  'IN_GAME_PURCHASE',
  'DIGITAL_EXTRA',
  'SUBSCRIPTION',
  'WALLET',
]);

const GAME_OFFER_TYPES = new Set(['BASE_GAME', 'EDITION', 'BUNDLE']);

/** Epic's other shops share the order history. Their goods are not games. */
const NON_GAME_MARKETS = new Set(['UE_MKT']);

/**
 * Namespaces whose purchases the store catalogue does not list and that are
 * never games: Unreal Engine content, and things bought inside Fortnite
 * (Fortnite itself is listed by the store like any other game).
 */
const NON_GAME_NAMESPACES = new Map([
  ['ue', 'other'],
  ['fn', 'addon'],
]);

const REFUND_ORDER = /refund|chargeback|reversal/i;
const VOIDED_STATUS = /refund|cancel|void|fail|declin|chargeback|revers/i;

/**
 * What a listed offer is, as far as the library is concerned.
 *
 *   game   a game, an edition of one, or a bundle of games
 *   addon  DLC, in-game currency, soundtracks and other extras
 *   demo   a demo
 *   other  applications and anything else that is not a game
 *
 * An offer the store could not describe is kept as a game: hiding something
 * the user owns is worse than showing an add-on by mistake.
 */
export function classifyKind(offer) {
  if (!offer) return 'game';

  const type = String(offer.offerType || '').toUpperCase();
  const paths = Array.isArray(offer.categories) ? offer.categories : [];
  const under = (root) => paths.some((path) => path === root || path.startsWith(`${root}/`));

  if (ADDON_OFFER_TYPES.has(type) || under('addons') || under('digitalextras')) return 'addon';
  if (type === 'DEMO' || under('games/demo')) return 'demo';
  if (GAME_OFFER_TYPES.has(type) || under('games') || under('bundles')) return 'game';
  if (!type && paths.length === 0) return 'game';
  return 'other';
}

/**
 * What a purchase is when the store does not list its offer.
 *
 * Usually that is a game the store has since stopped selling, and it is kept.
 * Three signs say otherwise:
 *   - the namespace never holds unlisted games (see NON_GAME_NAMESPACES);
 *   - it was bought more than once: a game is bought once, in-game currency
 *     again and again;
 *   - the store does list a game in the same namespace under another title,
 *     so this is content for that game rather than a game of its own. (Under
 *     the same title it is the game itself, bought through an older offer.)
 *
 * @param {Map<string, Set<string>>} listedGames  folded game titles by namespace
 */
function classifyUnlisted(purchase, listedGames) {
  const { namespace, title } = purchase.item;
  if (NON_GAME_NAMESPACES.has(namespace)) return NON_GAME_NAMESPACES.get(namespace);
  if (purchase.timesBought > 1) return 'addon';
  const titles = listedGames.get(namespace);
  if (titles && !titles.has(foldText(title))) return 'addon';
  return 'game';
}

/**
 * How one item of an order was come by, and what was charged for it.
 *
 *   bought    something was owed for the order after the store's discounts,
 *             whether it was then paid by card, coupon or reward balance
 *   giveaway  it had a price and the store's discount covered the whole order
 *   zero      it had no price at the time
 *   unpriced  nothing was charged and Epic did not say what the price was
 *   unknown   Epic sent no figures to tell by
 *
 * Epic does not say which item of a larger order a store discount belongs
 * to. In an order with something left to pay, every priced item therefore
 * counts as bought, and what was charged for each is not known. Such an
 * item gets an `estimate` instead: its share of what the order came to, in
 * proportion to its list price. The shares of one order add up to exactly
 * what was charged for the order.
 *
 * @returns {{how: string, charged: number|null, estimate?: number|null}}
 */
export function describeAcquisition(order, item) {
  const items = order.items ?? [];
  const alone = items.length === 1;
  const price = Number.isFinite(item.amount) ? item.amount : null;
  const total = Number.isFinite(order.total) ? order.total : null;

  if (price === null) {
    // Without a list price the order total is all there is, and it only
    // speaks for an item that is alone in its order.
    if (!alone || total === null) return { how: 'unknown', charged: null };
    return total > 0 ? { how: 'bought', charged: total } : { how: 'unpriced', charged: 0 };
  }

  if (price === 0) return { how: 'zero', charged: 0 };

  const storeDiscount = order.storeDiscount > 0 ? order.storeDiscount : 0;
  const listTotal = items.reduce(
    (sum, other) => sum + (Number.isFinite(other.amount) ? other.amount : 0),
    0
  );
  if (listTotal - storeDiscount <= 0) return { how: 'giveaway', charged: 0 };

  const undiscounted = storeDiscount === 0 && !(order.otherDiscount > 0);
  if (alone) return { how: 'bought', charged: total ?? (undiscounted ? price : null) };
  if (undiscounted) return { how: 'bought', charged: price };
  return { how: 'bought', charged: null, estimate: shareOfOrder(order, item) };
}

/**
 * An item's share of what its order came to, in proportion to list prices.
 * Rounded down, with the last priced item taking what rounding left over,
 * so that the shares add up to the order's total.
 */
function shareOfOrder(order, item) {
  const total = Number.isFinite(order.total) ? order.total : null;
  const priced = (order.items ?? []).filter(
    (other) => Number.isFinite(other.amount) && other.amount > 0
  );
  const listTotal = priced.reduce((sum, other) => sum + other.amount, 0);
  if (total === null || listTotal <= 0 || !priced.includes(item)) return null;

  let rest = total;
  for (const other of priced.slice(0, -1)) {
    const share = Math.floor((total * other.amount) / listTotal);
    if (other === item) return share;
    rest -= share;
  }
  return rest;
}

/**
 * Which shelf a game belongs on.
 *
 *   paid  it was bought
 *   gift  the store gave it away, or it cost nothing at the time although
 *         the store sells it
 *   free  it cost nothing at the time and the store's regular price is zero
 *
 * @param {string} how  from describeAcquisition
 * @param {object|null} offer  catalogue data; listPrice null means unknown
 */
export function classifyGroup(how, offer) {
  if (how === 'bought') return 'paid';
  if (how === 'giveaway') return 'gift';
  const listPrice = offer?.listPrice ?? null;
  // No price then and none known now: free to play is the likelier story.
  if (how === 'zero') return listPrice > 0 ? 'gift' : 'free';
  // Nothing known about the price then: only a regular price of zero says "free".
  return listPrice === 0 ? 'free' : 'gift';
}

/** Whether an order comes from a shop whose goods are games. */
const sellsGames = (order) => !NON_GAME_MARKETS.has(order.market);

/** Every distinct offer mentioned in the orders, for the catalogue lookup. */
export function collectOfferRefs(orders) {
  const refs = new Map();
  for (const order of orders) {
    if (!sellsGames(order)) continue;
    for (const item of order.items ?? []) {
      if (item.offerId && item.namespace && !refs.has(item.offerId)) {
        refs.set(item.offerId, { offerId: item.offerId, namespace: item.namespace });
      }
    }
  }
  return [...refs.values()];
}

/** Case-, accent- and dotless-i-insensitive text, for matching titles. */
export function foldText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

const itemKey = (item) => (item.offerId ? `o:${item.offerId}` : `t:${foldText(item.title)}`);

/**
 * Pairs refunds with the purchases they undo and returns what is still owned.
 *
 * Epic reports a refund as an order of its own that names the refunded
 * offer; a status on the original order is honoured as well. A game bought
 * or claimed again after a refund counts as owned.
 */
function ownedPurchases(orders, stats) {
  const events = [];
  orders.forEach((order, index) => {
    const items = order.items ?? [];
    if (!sellsGames(order)) {
      stats.otherMarkets += items.length;
      return;
    }
    const refund = REFUND_ORDER.test(order.type);
    const voided = !refund && VOIDED_STATUS.test(order.status);
    for (const item of items) {
      if (!item.offerId && !item.title) continue;
      // Bought as a present for someone else: not in this library.
      if (item.gifted && !refund) {
        stats.giftedAway += 1;
        continue;
      }
      events.push({ order, item, refund, voided, at: order.at ?? 0, index });
    }
  });

  // Oldest first; on a tie a purchase comes before the refund that undoes it.
  // Orders arrive newest first, so a higher index means an older order.
  events.sort(
    (a, b) => a.at - b.at || Number(a.refund) - Number(b.refund) || b.index - a.index
  );

  const open = new Map();

  for (const event of events) {
    if (event.voided) {
      stats.refunded += 1;
      continue;
    }

    if (!event.refund) {
      const key = itemKey(event.item);
      if (!open.has(key)) open.set(key, []);
      open.get(key).push(event);
      continue;
    }

    // A refund names the offer; fall back to the title when it does not.
    const refundTitle = foldText(event.item.title);
    let key = itemKey(event.item);
    if (!open.get(key)?.length) {
      key = refundTitle
        ? [...open.keys()].find(
            (candidate) =>
              open.get(candidate).length > 0 &&
              foldText(open.get(candidate).at(-1).item.title) === refundTitle
          )
        : undefined;
    }
    if (key && open.get(key)?.length) {
      open.get(key).pop();
      stats.refunded += 1;
    }
  }

  const purchases = [];
  for (const stack of open.values()) {
    if (stack.length === 0) continue;
    const described = stack.map((event) => ({
      event,
      ...describeAcquisition(event.order, event.item),
    }));
    const bought = described.filter((acquisition) => acquisition.how === 'bought');
    const currencies = new Set(bought.map((acquisition) => acquisition.event.item.currency || ''));
    const allCharged = bought.every((acquisition) => acquisition.charged !== null);
    // The earliest surviving purchase is when the game entered the library.
    purchases.push({
      order: stack[0].order,
      item: stack[0].item,
      at: stack[0].at,
      how: described[0].how,
      charged: described[0].charged,
      estimate: described[0].estimate ?? null,
      // The paid ones among them, for things that are bought again and
      // again: how often, since when, and what they came to together.
      timesBought: bought.length,
      boughtAt: bought.length > 0 ? bought[0].event.at : null,
      boughtCharged:
        bought.length > 0 && allCharged && currencies.size === 1
          ? bought.reduce((sum, acquisition) => sum + acquisition.charged, 0)
          : null,
      boughtCurrency: bought.length > 0 ? bought[0].event.item.currency || '' : '',
    });
  }
  return purchases;
}

/**
 * Builds the library.
 *
 * @param {object[]} orders   normalized orders from EpicClient.fetchAllOrders
 * @param {Record<string, object|null>} offers  catalogue data keyed by offer id
 * @returns {{entries: object[], stats: object}}
 */
export function buildLibrary(orders, offers = {}) {
  const stats = {
    orders: orders.length,
    refunded: 0,
    otherMarkets: 0,
    giftedAway: 0,
    excluded: { addon: 0, demo: 0, other: 0 },
    excludedUnlisted: 0,
    unknownAmount: 0,
    unresolved: 0,
    duplicates: 0,
    acquired: { bought: 0, giveaway: 0, zero: 0, unpriced: 0 },
    counts: { paid: 0, gift: 0, free: 0, addon: 0 },
  };

  const purchases = ownedPurchases(orders, stats);
  const offerOf = (item) => (item.offerId ? offers[item.offerId] ?? null : null);

  // Games the store lists among the user's purchases, by namespace.
  const listedGames = new Map();
  for (const { item } of purchases) {
    const offer = offerOf(item);
    if (!offer || !item.namespace || classifyKind(offer) !== 'game') continue;
    if (!listedGames.has(item.namespace)) listedGames.set(item.namespace, new Set());
    listedGames.get(item.namespace).add(foldText(offer.title || item.title));
    listedGames.get(item.namespace).add(foldText(item.title));
  }

  const entries = [];
  const seen = new Set();
  const addOns = new Map();

  // Oldest first, so that a duplicate keeps its earliest purchase.
  purchases.sort((a, b) => a.at - b.at);

  for (const purchase of purchases) {
    const { item, order } = purchase;
    const offer = offerOf(item);

    const kind = offer ? classifyKind(offer) : classifyUnlisted(purchase, listedGames);

    // An add-on that was paid for at least once goes on the add-on shelf.
    // Add-ons that only ever cost nothing are left out, like before.
    if (kind === 'addon' && purchase.timesBought > 0) {
      const title = offer?.title || item.title || '';
      const key = item.namespace && title ? `${item.namespace}|${foldText(title)}` : '';
      const earlier = key ? addOns.get(key) : null;
      if (earlier) {
        // The same add-on under a second offer: one card, purchases added up.
        earlier.times += purchase.timesBought;
        earlier.charged =
          earlier.charged !== null &&
          purchase.boughtCharged !== null &&
          earlier.currency === purchase.boughtCurrency
            ? earlier.charged + purchase.boughtCharged
            : null;
        stats.duplicates += 1;
        continue;
      }

      const entry = {
        id: item.offerId || `${order.id}:${foldText(title)}`,
        title,
        group: 'addon',
        // When it was first paid for, and what all its purchases came to.
        at: purchase.boughtAt,
        charged: purchase.boughtCharged,
        times: purchase.timesBought,
        currency: purchase.boughtCurrency,
        cover: offer?.cover || '',
        slug: offer?.slug || '',
      };
      if (key) addOns.set(key, entry);
      if (!offer) stats.unresolved += 1;
      stats.counts.addon += 1;
      entries.push(entry);
      continue;
    }

    if (kind !== 'game') {
      stats.excluded[kind] += 1;
      if (!offer) stats.excludedUnlisted += 1;
      continue;
    }

    if (purchase.how === 'unknown') {
      stats.unknownAmount += 1;
      continue;
    }

    const title = offer?.title || item.title || '';
    const group = classifyGroup(purchase.how, offer);

    // The same game can sit under two offers (a re-issued giveaway, a
    // re-listed edition). One shelf shows it once.
    const duplicateKey = `${group}|${item.namespace}|${foldText(title)}`;
    if (item.namespace && title && seen.has(duplicateKey)) {
      stats.duplicates += 1;
      continue;
    }
    seen.add(duplicateKey);

    if (!offer) stats.unresolved += 1;
    stats.acquired[purchase.how] += 1;
    stats.counts[group] += 1;

    const entry = {
      id: item.offerId || `${order.id}:${foldText(title)}`,
      title,
      group,
      at: order.at ?? null,
      // What was charged for it; null when Epic's figures do not say.
      charged: purchase.charged,
      currency: item.currency || '',
      cover: offer?.cover || '',
      slug: offer?.slug || '',
    };
    // Bought in a larger order whose discount Epic did not split: the share
    // worked out for it, and the order it is a share of.
    if (group === 'paid' && purchase.charged === null && purchase.estimate !== null) {
      entry.estimate = purchase.estimate;
      entry.order = order.id;
      entry.orderTotal = order.total;
    }
    entries.push(entry);
  }

  const collator = new Intl.Collator('tr', { sensitivity: 'base', numeric: true });
  entries.sort((a, b) => collator.compare(a.title, b.title) || (a.at ?? 0) - (b.at ?? 0));

  return { entries, stats };
}

/** The shelves that hold games; the add-on shelf is not one of them. */
const GAME_GROUPS = ['paid', 'gift', 'free'];

/** `2024-06` for a moment in June 2024, by the clock of this computer. */
function monthKey(at) {
  if (!Number.isFinite(at)) return '';
  const date = new Date(at);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * The games month by month: how many were bought, given away and free in
 * each month, and what the month's purchases came to.
 *
 * `money` holds one sum per currency. A purchase whose amount is only an
 * estimate (see describeAcquisition) is counted with that estimate; the
 * month is `approximate` unless every share of that purchase's order is in
 * the same sum, in which case the shares add up to what was really paid.
 * `unknown` counts purchases whose amount is not known at all; they are in
 * the count of games but not in the money.
 *
 * @param {Array<object>} entries  from buildLibrary
 * @returns {{rows: Array<object>, total: object}}  rows newest month first;
 *          a row with key '' holds games whose date is not known, and is last
 */
export function summarizeByMonth(entries) {
  const months = new Map();
  const blank = (key) => ({
    key,
    paid: 0,
    gift: 0,
    free: 0,
    money: {},
    approximate: false,
    unknown: 0,
  });
  const orders = new Map(); // month -> order -> { total, sum of the shares counted }

  for (const entry of entries) {
    if (!GAME_GROUPS.includes(entry.group)) continue;
    const key = monthKey(entry.at);
    if (!months.has(key)) months.set(key, blank(key));
    const row = months.get(key);
    row[entry.group] += 1;
    if (entry.group !== 'paid') continue;

    const estimated = entry.charged === null || entry.charged === undefined;
    const amount = estimated ? entry.estimate ?? null : entry.charged;
    if (!Number.isFinite(amount)) {
      row.unknown += 1;
      continue;
    }
    if (amount > 0) {
      const currency = entry.currency || '';
      row.money[currency] = (row.money[currency] ?? 0) + amount;
    }
    if (estimated) {
      if (!orders.has(key)) orders.set(key, new Map());
      const shares = orders.get(key);
      const order = shares.get(entry.order) ?? { total: entry.orderTotal, sum: 0 };
      order.sum += amount;
      shares.set(entry.order, order);
    }
  }

  for (const [key, shares] of orders) {
    months.get(key).approximate = [...shares.values()].some((order) => order.sum !== order.total);
  }

  const rows = [...months.values()].sort((a, b) => {
    if (a.key === '' || b.key === '') return a.key === '' ? 1 : -1;
    return a.key < b.key ? 1 : -1;
  });

  const total = blank('total');
  for (const row of rows) {
    for (const group of GAME_GROUPS) total[group] += row[group];
    for (const [currency, amount] of Object.entries(row.money)) {
      total.money[currency] = (total.money[currency] ?? 0) + amount;
    }
    total.approximate ||= row.approximate;
    total.unknown += row.unknown;
  }
  return { rows, total };
}

/** Entries of one group whose title matches the search text. */
export function filterEntries(entries, group, query) {
  const needle = foldText(query);
  return entries.filter(
    (entry) => entry.group === group && (!needle || foldText(entry.title).includes(needle))
  );
}
