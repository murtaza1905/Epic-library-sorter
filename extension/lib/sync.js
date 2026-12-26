/*
 * Epic Kütüphane Ayırıcı — one full refresh of the library.
 *
 * Order history first, then catalogue details, then grouping. Each network
 * step is tried directly from this page; if Epic refuses, the same step is
 * repeated from an Epic tab. The order-history tab doubles as the sign-in
 * flow: a signed-out user is shown Epic's own sign-in page there.
 *
 * Catalogue details from earlier refreshes fill in for offers the store
 * does not answer for this time, so one bad day at the store does not undo
 * a library that was already sorted.
 */
import { api } from './browser.js';
import { LIBRARY_SCHEMA, buildLibrary, collectOfferRefs } from './model.js';
import { runInEpicTab } from './tab-runner.js';

/** Every Epic address the extension may talk to. */
export const EPIC_ORIGINS = ['https://*.epicgames.com/*'];

const ACCOUNT_HOST = 'accounts.epicgames.com';
export const ACCOUNT_URL = 'https://accounts.epicgames.com/account/transactions/purchases';
const STORE_HOST = 'store.epicgames.com';
const STORE_URL = 'https://store.epicgames.com/';

const ORDER_LOCALE = 'en-US';
// Any country works for telling a free-to-play game (regular price zero)
// from a paid one; the US store carries the widest catalogue.
const PRICE_COUNTRY = 'US';

/**
 * code is one of:
 *   sign-in  the user is signed out and did not sign in
 *   orders   the order history could not be read
 */
export class SyncError extends Error {
  constructor(code, trace) {
    super(code);
    this.name = 'SyncError';
    this.code = code;
    this.trace = trace;
  }
}

const brief = (error) => ({
  code: error?.code || error?.name || 'unknown',
  message: String(error?.message ?? error ?? '').slice(0, 300),
  status: error?.status ?? null,
});

function mergeCatalogs(...parts) {
  const merged = { offers: {}, unresolved: [], priceSupported: true, transport: null };
  for (const part of parts) {
    if (!part) continue;
    Object.assign(merged.offers, part.offers);
    merged.unresolved.push(...(part.unresolved ?? []));
    if (part.priceSupported === false) merged.priceSupported = false;
    merged.transport = part.transport ?? merged.transport;
  }
  return merged;
}

/** Today's answer wins; an earlier answer fills what today's leaves blank. */
function withEarlierDetails(fresh, earlier) {
  if (!fresh) return earlier ?? null;
  if (!earlier) return fresh;
  return {
    ...fresh,
    cover: fresh.cover || earlier.cover || '',
    slug: fresh.slug || earlier.slug || '',
    listPrice: fresh.listPrice ?? earlier.listPrice ?? null,
  };
}

async function readOrders(report, trace, ownTabId) {
  const client = globalThis.EpicClient;
  const onProgress = (progress) => report({ step: 'orders', ...progress });

  try {
    const result = await client.fetchAllOrders({ locale: ORDER_LOCALE, onProgress });
    trace.orders.via = 'direct';
    return result;
  } catch (error) {
    trace.orders.attempts.push({ via: 'direct', ...brief(error) });
  }

  let signInShown = false;
  try {
    const result = await runInEpicTab({
      url: ACCOUNT_URL,
      host: ACCOUNT_HOST,
      job: { kind: 'orders', locale: ORDER_LOCALE },
      onProgress,
      onSignInNeeded: () => {
        signInShown = true;
        report({ step: 'sign-in' });
      },
      onSignedIn: () => report({ step: 'orders', pages: 0, orders: 0, total: null }),
      returnToTabId: ownTabId,
    });
    trace.orders.via = 'tab';
    return result;
  } catch (error) {
    trace.orders.attempts.push({ via: 'tab', ...brief(error) });
    const signedOut =
      error?.code === 'not-signed-in' ||
      error?.code === 'sign-in-timeout' ||
      (signInShown && error?.code === 'tab-closed');
    throw new SyncError(signedOut ? 'sign-in' : 'orders', trace);
  }
}

async function readCatalog(refs, report, trace) {
  const client = globalThis.EpicClient;
  trace.catalog.requested = refs.length;
  if (refs.length === 0) return mergeCatalogs();

  let direct = null;
  try {
    const result = await client.fetchOffers(refs, {
      country: PRICE_COUNTRY,
      onProgress: (progress) => report({ step: 'offers', ...progress }),
    });
    // Answers for nothing at all mean the store did not take the questions
    // seriously, whatever status it sent. Ask again from its own page.
    if (Object.keys(result.offers).length > 0) {
      trace.catalog.via = 'direct';
      return result;
    }
    trace.catalog.attempts.push({ via: 'direct', code: 'empty', message: '', status: null });
  } catch (error) {
    trace.catalog.attempts.push({ via: 'direct', ...brief(error) });
    direct = error?.partial ?? null;
  }

  // Keep what the direct attempt already resolved; ask the tab for the rest.
  const settled = new Set([...Object.keys(direct?.offers ?? {}), ...(direct?.unresolved ?? [])]);
  const remaining = refs.filter((ref) => !settled.has(ref.offerId));

  try {
    const result = await runInEpicTab({
      url: STORE_URL,
      host: STORE_HOST,
      job: { kind: 'offers', refs: remaining, country: PRICE_COUNTRY },
      onProgress: (progress) =>
        report({ step: 'offers', done: settled.size + progress.done, total: refs.length }),
    });
    trace.catalog.via = 'tab';
    return mergeCatalogs(direct, result);
  } catch (error) {
    trace.catalog.attempts.push({ via: 'tab', ...brief(error) });
    trace.catalog.via = 'none';
    trace.catalog.incomplete = true;
    return mergeCatalogs(direct, error?.partial ?? null);
  }
}

/**
 * @param {object} options
 * @param {(step: object) => void} [options.onStep]
 * @param {Record<string, object>} [options.knownOffers]  catalogue details kept from earlier refreshes
 * @returns {Promise<{library: object, offers: Record<string, object>, trace: object, shape: object}>}
 */
export async function syncLibrary({ onStep, knownOffers = {} } = {}) {
  const report = (step) => onStep?.(step);
  const trace = {
    startedAt: Date.now(),
    finishedAt: null,
    orders: { via: null, pages: 0, count: 0, origin: null, attempts: [] },
    catalog: {
      via: null,
      transport: null,
      requested: 0,
      resolved: 0,
      unresolved: 0,
      fromEarlier: 0,
      missing: 0,
      priceSupported: null,
      incomplete: false,
      attempts: [],
    },
    stats: null,
  };

  const ownTab = await api.tabs.getCurrent().catch(() => null);

  const history = await readOrders(report, trace, ownTab?.id);
  trace.orders.pages = history.pages;
  trace.orders.count = history.orders.length;
  trace.orders.origin = history.origin ?? null;

  const refs = collectOfferRefs(history.orders);
  const catalog = await readCatalog(refs, report, trace);
  trace.catalog.transport = catalog.transport;
  trace.catalog.resolved = Object.keys(catalog.offers).length;
  trace.catalog.unresolved = catalog.unresolved.length;
  trace.catalog.priceSupported = catalog.priceSupported;

  // What is known about each offer after this refresh: its details, or null
  // when the store has said it does not list the offer. An offer the store
  // was never able to answer for is left out, and counted as missing.
  const answered = new Set([...Object.keys(catalog.offers), ...catalog.unresolved]);
  const offers = {};
  for (const { offerId } of refs) {
    const fresh = catalog.offers[offerId] ?? null;
    const earlier = knownOffers[offerId];
    const details = withEarlierDetails(fresh, earlier ?? null);
    if (details) offers[offerId] = details;
    else if (answered.has(offerId) || earlier === null) offers[offerId] = null;
    if (!fresh && earlier) trace.catalog.fromEarlier += 1;
    if (!(offerId in offers)) trace.catalog.missing += 1;
  }

  report({ step: 'grouping' });
  const { entries, stats } = buildLibrary(history.orders, offers);
  trace.stats = stats;
  trace.finishedAt = Date.now();

  // Epic reports amounts in minor units (kuruş, cents). Should it ever send
  // fractions, the figures are already whole units and are shown as they are.
  const amountsInMinorUnits = history.orders.every((order) =>
    order.items.every((item) => item.amount === null || Number.isInteger(item.amount))
  );

  const library = {
    schema: LIBRARY_SCHEMA,
    syncedAt: trace.finishedAt,
    entries,
    stats,
    amountsInMinorUnits,
    catalogIncomplete: trace.catalog.incomplete && trace.catalog.missing > 0,
    priceSupported: catalog.priceSupported,
  };

  return { library, offers, trace, shape: history.shape ?? null };
}
