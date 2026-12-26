/*
 * Epic Kütüphane Ayırıcı — shared Epic client.
 *
 * This file runs unchanged in two places:
 *   1. the extension's own page, where it calls Epic directly, and
 *   2. an Epic tab, injected as a content script, when Epic refuses the
 *      direct calls.
 * It is a classic script on purpose: content scripts cannot be ES modules.
 *
 * Both endpoints are undocumented and can change without notice, so every
 * read below is defensive and only the fields the extension needs are kept.
 */
(() => {
  'use strict';

  if (globalThis.EpicClient) return;

  const ORDER_PATH = '/account/v2/payment/ajaxGetOrderHistory';
  const ORDER_ORIGINS = ['https://accounts.epicgames.com', 'https://www.epicgames.com'];
  const STORE_GRAPHQL_URL = 'https://store.epicgames.com/graphql';

  const MAX_ORDER_PAGES = 500;
  const PAUSE_BETWEEN_PAGES_MS = 120;
  const OFFERS_PER_REQUEST = 20;
  const PAUSE_BETWEEN_BATCHES_MS = 80;
  // When the store refuses POST, offers are asked for one by one with GET,
  // this many at a time.
  const SINGLE_REQUESTS_AT_ONCE = 4;
  const POST_REFUSED = new Set([403, 405]);
  const RETRY_DELAYS_MS = [800, 2500];
  // How many single offers must fail with prices and succeed without them
  // before prices are given up for the rest of the run.
  const PRICE_STRIKES_BEFORE_GIVING_UP = 3;

  /* ------------------------------------------------------------------ */
  /* Errors                                                              */
  /* ------------------------------------------------------------------ */

  /**
   * code is one of:
   *   not-signed-in  Epic sent the request to its sign-in flow
   *   network        the request never got an answer
   *   http           Epic answered with an error status
   *   bad-response   the answer was not the expected JSON
   *   blocked        the store refused the request (bot check, rate limit)
   *   query          the store rejected the GraphQL document itself
   */
  class EpicError extends Error {
    constructor(code, message, details = {}) {
      super(message || code);
      this.name = 'EpicError';
      this.code = code;
      this.status = details.status ?? null;
      if (details.partial) this.partial = details.partial;
    }
  }

  /** Errors cross the tab/page boundary as plain objects. */
  function toPlainError(error) {
    if (!error) return { code: 'unknown', message: '', status: null };
    const aborted = error.name === 'AbortError';
    return {
      code: error.code || (aborted ? 'aborted' : 'unknown'),
      message: String(error.message ?? error).slice(0, 400),
      status: error.status ?? null,
      partial: error.partial ?? null,
    };
  }

  function fromPlainError(plain) {
    return new EpicError(plain?.code || 'unknown', plain?.message || '', {
      status: plain?.status ?? null,
      partial: plain?.partial ?? null,
    });
  }

  const isAbort = (error) => error?.name === 'AbortError';

  /** Courtesy pauses are short; waits before a retry are not. */
  const COURTESY_PAUSE_MAX_MS = 500;

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }
      // Browsers slow timers down in tabs that are not in front, to as little
      // as one a minute. Requests are not slowed, so a courtesy pause is
      // skipped there instead of stalling the whole run.
      if (ms <= COURTESY_PAUSE_MAX_MS && globalThis.document?.hidden) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      function onAbort() {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      }
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  /** Retries what is worth retrying: no answer, rate limit, server error. */
  async function withRetry(task, signal) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await task();
      } catch (error) {
        const retriable =
          error?.code === 'network' || error?.status === 429 || (error?.status ?? 0) >= 500;
        if (isAbort(error) || !retriable || attempt >= RETRY_DELAYS_MS.length) throw error;
        await sleep(RETRY_DELAYS_MS[attempt], signal);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Small value readers                                                 */
  /* ------------------------------------------------------------------ */

  const text = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value));

  function number(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value);
    }
    return null;
  }

  function firstNumber(...values) {
    for (const value of values) {
      const found = number(value);
      if (found !== null) return found;
    }
    return null;
  }

  function millis(value) {
    const numeric = number(value);
    if (numeric !== null) return numeric;
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) return parsed;
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Response shape, for the diagnostics file                            */
  /* ------------------------------------------------------------------ */

  // Field names and value types only. The one exception is short, all-letter
  // constants such as PURCHASE or TRY, and only in fields whose name says
  // they hold one. Ids, titles, names and amounts are never recorded.
  const CONSTANT_FIELD = /(type|status|state|kind|group|currency|platform|source)$/i;
  const CONSTANT_LIKE = /^[A-Z][A-Z_]{1,39}$/;
  const MAX_CONSTANTS_PER_FIELD = 12;

  const typeOf = (value) =>
    value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;

  function noteField(bucket, key, value) {
    const slot = (bucket[key] ??= { types: {}, constants: [] });
    const type = typeOf(value);
    slot.types[type] = (slot.types[type] ?? 0) + 1;
    if (
      type === 'string' &&
      CONSTANT_FIELD.test(key) &&
      CONSTANT_LIKE.test(value) &&
      slot.constants.length < MAX_CONSTANTS_PER_FIELD &&
      !slot.constants.includes(value)
    ) {
      slot.constants.push(value);
    }
  }

  function noteShape(bucket, object, skip = []) {
    for (const [key, value] of Object.entries(object)) {
      if (skip.includes(key)) continue;
      noteField(bucket, key, value);
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [inner, innerValue] of Object.entries(value)) {
          noteField(bucket, `${key}.${inner}`, innerValue);
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Order history                                                       */
  /* ------------------------------------------------------------------ */

  function looksLikeSignIn(url) {
    try {
      const { pathname } = new URL(url);
      return /^\/id\//i.test(pathname) || /\/(login|signin)(\/|$)/i.test(pathname);
    } catch {
      return false;
    }
  }

  async function fetchOrderPage(origin, pageToken, locale, signal) {
    const url = new URL(origin + ORDER_PATH);
    url.searchParams.set('sortDir', 'DESC');
    url.searchParams.set('sortBy', 'DATE');
    url.searchParams.set('nextPageToken', pageToken);
    url.searchParams.set('locale', locale);

    let response;
    try {
      response = await fetch(url.href, {
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal,
      });
    } catch (cause) {
      if (isAbort(cause)) throw cause;
      throw new EpicError('network', String(cause?.message ?? cause));
    }

    // A signed-out request is redirected into the sign-in flow, which fetch
    // follows on its own. The final address is the reliable signal.
    if (looksLikeSignIn(response.url) || response.status === 401) {
      throw new EpicError('not-signed-in', 'Epic asked for sign-in', { status: response.status });
    }
    if (!response.ok) {
      throw new EpicError('http', `Order history answered HTTP ${response.status}`, {
        status: response.status,
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new EpicError('bad-response', 'Order history did not answer with JSON', {
        status: response.status,
      });
    }
    if (!payload || !Array.isArray(payload.orders)) {
      throw new EpicError('bad-response', 'Order history answer has no "orders" list', {
        status: response.status,
      });
    }
    return payload;
  }

  /** A figure Epic sends either bare or wrapped as { amount, currency }. */
  const figure = (value) =>
    value && typeof value === 'object' ? number(value.amount) : number(value);

  // Discounts the buyer brings along. Every other kind is the store's own:
  // a sale price, or the whole price when a game is given away.
  const BUYERS_DISCOUNT = /coupon|reward|voucher|wallet|credit|balance|point/i;

  /**
   * Keeps only what the extension uses; everything else stays with Epic.
   *
   * An item's amount is its list price. What the order came to is spread
   * over `promotions` (one figure per kind of discount, for the whole order)
   * and `total` (what was charged).
   */
  function normalizeOrder(raw) {
    const items = Array.isArray(raw.items) ? raw.items : [];
    const promotions = Array.isArray(raw.promotions) ? raw.promotions : [];

    let storeDiscount = 0;
    let otherDiscount = 0;
    for (const promotion of promotions) {
      const amount = number(promotion?.amount) ?? 0;
      if (BUYERS_DISCOUNT.test(text(promotion?.type))) otherDiscount += amount;
      else storeDiscount += amount;
    }

    return {
      id: text(raw.orderId ?? raw.id),
      at: millis(raw.createdAtMillis ?? raw.createdAt ?? raw.orderDate),
      type: text(raw.orderType),
      status: text(raw.orderStatus ?? raw.status),
      // Which of Epic's shops the order belongs to.
      market: text(raw.merchantGroup),
      total: figure(raw.total) ?? firstNumber(raw.presentmentTotal, raw.totalAmount),
      storeDiscount,
      otherDiscount,
      items: items
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          offerId: text(item.offerId),
          namespace: text(item.namespace),
          title: text(item.description ?? item.title ?? item.name),
          amount: number(item.amount),
          currency: text(item.currency ?? raw.currency ?? raw.presentmentCurrency),
          // Bought as a present for somebody else.
          gifted: text(item.giftRecipient) !== '',
        })),
    };
  }

  async function readOrderHistory(origin, { locale, onProgress, signal }) {
    const orders = [];
    const seen = new Set();
    const shape = { response: {}, order: {}, item: {}, promotion: {} };
    let pageToken = '';
    let pages = 0;
    let announced = null;

    while (pages < MAX_ORDER_PAGES) {
      const token = pageToken;
      const payload = await withRetry(() => fetchOrderPage(origin, token, locale, signal), signal);
      pages += 1;
      noteShape(shape.response, payload, ['orders']);
      if (number(payload.total) !== null) announced = number(payload.total);

      let added = 0;
      for (const raw of payload.orders) {
        if (!raw || typeof raw !== 'object') continue;
        noteShape(shape.order, raw, ['items']);
        for (const item of Array.isArray(raw.items) ? raw.items : []) {
          if (item && typeof item === 'object') noteShape(shape.item, item);
        }
        for (const promotion of Array.isArray(raw.promotions) ? raw.promotions : []) {
          if (promotion && typeof promotion === 'object') noteShape(shape.promotion, promotion);
        }
        const order = normalizeOrder(raw);
        // A refund may carry the number of the order it undoes, so the number
        // alone does not tell two entries apart.
        const key = [
          order.id || `${order.at}|${order.items.map((item) => item.offerId).join(',')}`,
          order.type,
          order.status,
        ].join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        orders.push(order);
        added += 1;
      }

      onProgress?.({ phase: 'orders', pages, orders: orders.length, total: announced });

      const next = payload.nextPageToken == null ? '' : String(payload.nextPageToken);
      // Stop at the last page, and also if the token ever stops advancing.
      if (!next || next === pageToken || added === 0) break;
      pageToken = next;
      await sleep(PAUSE_BETWEEN_PAGES_MS, signal);
    }

    return { orders, pages, shape, origin };
  }

  function orderOrigins(preferOrigin) {
    if (preferOrigin && ORDER_ORIGINS.includes(preferOrigin)) {
      return [preferOrigin, ...ORDER_ORIGINS.filter((origin) => origin !== preferOrigin)];
    }
    return ORDER_ORIGINS;
  }

  /**
   * Reads the whole order history, newest first.
   *
   * @returns {Promise<{orders: object[], pages: number, shape: object, origin: string}>}
   */
  async function fetchAllOrders({
    locale = 'en-US',
    preferOrigin = null,
    onProgress = null,
    signal = null,
  } = {}) {
    let lastError = null;
    for (const origin of orderOrigins(preferOrigin)) {
      try {
        return await readOrderHistory(origin, { locale, onProgress, signal });
      } catch (error) {
        if (isAbort(error)) throw error;
        lastError = error;
        // Being signed out is the same answer on every address.
        if (error.code === 'not-signed-in') break;
      }
    }
    throw lastError;
  }

  /* ------------------------------------------------------------------ */
  /* Store catalogue                                                     */
  /* ------------------------------------------------------------------ */

  const OFFER_FIELDS = [
    'id',
    'namespace',
    'title',
    'offerType',
    'productSlug',
    'categories { path }',
    'keyImages { type url }',
    'offerMappings { pageSlug pageType }',
    'catalogNs { mappings { pageSlug pageType } }',
  ].join(' ');

  const PRICE_FIELDS =
    'price(country: $country) { totalPrice { originalPrice discountPrice currencyCode } }';

  /** Tall box art first: it is what a library shelf is made of. */
  const COVER_TYPES = [
    'OfferImageTall',
    'DieselStoreFrontTall',
    'DieselGameBoxTall',
    'CodeRedemption_340x440',
    'Thumbnail',
    'OfferImageWide',
    'DieselStoreFrontWide',
    'DieselGameBox',
  ];

  function buildOfferQuery(batch, withPrice, country) {
    const declarations = [];
    const selections = [];
    const variables = {};
    if (withPrice) {
      declarations.push('$country: String!');
      variables.country = country;
    }
    batch.forEach((ref, index) => {
      declarations.push(`$ns${index}: String!`, `$id${index}: String!`);
      selections.push(
        `o${index}: catalogOffer(namespace: $ns${index}, id: $id${index}) { ${OFFER_FIELDS}${
          withPrice ? ` ${PRICE_FIELDS}` : ''
        } }`
      );
      variables[`ns${index}`] = ref.namespace;
      variables[`id${index}`] = ref.offerId;
    });
    return {
      query: `query EkaOffers(${declarations.join(', ')}) { Catalog { ${selections.join(' ')} } }`,
      variables,
    };
  }

  function pickCover(keyImages) {
    const images = Array.isArray(keyImages) ? keyImages.filter((image) => image?.url) : [];
    for (const type of COVER_TYPES) {
      const match = images.find((image) => image.type === type);
      if (match) return text(match.url);
    }
    return images.length > 0 ? text(images[0].url) : '';
  }

  /**
   * The store address of an offer. Only the "productHome" page mapping and
   * productSlug are trusted; urlSlug often holds an internal value that
   * leads to a not-found page.
   */
  function pickSlug(raw) {
    const home = (mappings) =>
      Array.isArray(mappings)
        ? text(mappings.find((mapping) => mapping?.pageType === 'productHome')?.pageSlug)
        : '';
    const fromProductSlug = text(raw.productSlug).split('/')[0];
    const candidates = [home(raw.offerMappings), home(raw.catalogNs?.mappings), fromProductSlug];
    return candidates.find((slug) => /^[a-z0-9][a-z0-9-]*$/i.test(slug)) ?? '';
  }

  function normalizeOffer(raw, priced) {
    if (!raw || typeof raw !== 'object') return null;
    const listPrice = priced ? number(raw.price?.totalPrice?.originalPrice) : null;
    return {
      title: text(raw.title),
      offerType: text(raw.offerType),
      categories: (Array.isArray(raw.categories) ? raw.categories : [])
        .map((category) => text(category?.path))
        .filter(Boolean),
      cover: pickCover(raw.keyImages),
      slug: pickSlug(raw),
      // null means "unknown", never "free".
      listPrice,
    };
  }

  /**
   * One catalogue request. POST carries a whole batch; GET puts the document
   * in the address and is only used for single offers.
   */
  async function requestOffers(batch, withPrice, country, method, signal) {
    const operation = buildOfferQuery(batch, withPrice, country);
    const headers = { Accept: 'application/json' };
    let address = STORE_GRAPHQL_URL;
    const init = { method, credentials: 'include', headers, signal };

    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(operation);
    } else {
      const url = new URL(STORE_GRAPHQL_URL);
      url.searchParams.set('query', operation.query);
      url.searchParams.set('variables', JSON.stringify(operation.variables));
      address = url.href;
    }

    let response;
    try {
      response = await fetch(address, init);
    } catch (cause) {
      if (isAbort(cause)) throw cause;
      throw new EpicError('network', String(cause?.message ?? cause));
    }

    let payload = null;
    try {
      payload = JSON.parse(await response.text());
    } catch {
      payload = null;
    }

    const status = response.status;
    if (!payload || typeof payload !== 'object') {
      // An HTML page instead of JSON is a bot check, not an answer.
      throw new EpicError('blocked', `Store answered HTTP ${status} without JSON`, { status });
    }

    const catalog = payload.data?.Catalog;
    if (catalog && typeof catalog === 'object') return catalog;

    const reason = text(payload.errors?.[0]?.message || payload.message || `HTTP ${status}`);
    if (status === 401 || status === 403 || status === 405 || status === 429 || status >= 500) {
      throw new EpicError('blocked', reason, { status });
    }
    throw new EpicError('query', reason, { status });
  }

  /**
   * Looks up catalogue details for many offers.
   *
   * Offers are aliased into one GraphQL document per batch and sent with
   * POST. Three things can go wrong, each with its own way out:
   *
   *   - The store rejects a document. The batch is halved until the offending
   *     offer is isolated; that offer is retried without price fields. If
   *     prices turn out to be the problem for every offer, they are dropped
   *     for the rest of the run and `priceSupported` comes back false.
   *   - The store refuses POST. The rest of the run asks offer by offer with
   *     GET.
   *   - The store refuses everything (bot check, rate limit). The run ends
   *     with a "blocked" error that carries what was resolved so far, and the
   *     caller may try again from an Epic tab.
   *
   * @param {{offerId: string, namespace: string}[]} refs
   * @returns {Promise<{offers: Record<string, object>, unresolved: string[],
   *   priceSupported: boolean, transport: 'POST' | 'GET'}>}
   */
  async function fetchOffers(refs, { country = 'US', onProgress = null, signal = null } = {}) {
    const offers = {};
    const unresolved = [];
    const settled = new Set();
    const total = refs.length;
    let method = 'POST';
    let usePrice = true;
    let pricedOk = 0;
    let priceStrikes = 0;

    const settle = (ref, offer) => {
      if (settled.has(ref.offerId)) return;
      settled.add(ref.offerId);
      if (offer) offers[ref.offerId] = offer;
      else unresolved.push(ref.offerId);
    };

    const keep = (batch, catalog, priced) => {
      batch.forEach((ref, index) => settle(ref, normalizeOffer(catalog[`o${index}`], priced)));
      onProgress?.({ phase: 'offers', done: settled.size, total });
    };

    const request = (batch, priced) =>
      withRetry(() => requestOffers(batch, priced, country, method, signal), signal);

    async function resolve(batch) {
      const priced = usePrice;
      try {
        keep(batch, await request(batch, priced), priced);
        if (priced) pricedOk += batch.length;
        return;
      } catch (error) {
        // Anything but a rejected document is not this batch's fault.
        if (isAbort(error) || error.code !== 'query') throw error;
      }

      if (batch.length > 1) {
        const middle = Math.ceil(batch.length / 2);
        await resolve(batch.slice(0, middle));
        await resolve(batch.slice(middle));
        return;
      }

      if (priced) {
        try {
          keep(batch, await request(batch, false), false);
          priceStrikes += 1;
          if (pricedOk === 0 && priceStrikes >= PRICE_STRIKES_BEFORE_GIVING_UP) usePrice = false;
          return;
        } catch (error) {
          if (isAbort(error) || error.code !== 'query') throw error;
        }
      }

      keep(batch, {}, false);
    }

    try {
      let index = 0;
      while (index < refs.length) {
        const size = method === 'POST' ? OFFERS_PER_REQUEST : SINGLE_REQUESTS_AT_ONCE;
        const pending = refs.slice(index, index + size).filter((ref) => !settled.has(ref.offerId));

        if (method === 'POST') {
          try {
            if (pending.length > 0) await resolve(pending);
          } catch (error) {
            if (!isAbort(error) && error.code === 'blocked' && POST_REFUSED.has(error.status)) {
              // Same offers again, this time one by one with GET.
              method = 'GET';
              continue;
            }
            throw error;
          }
        } else {
          await Promise.all(pending.map((ref) => resolve([ref])));
        }

        index += size;
        if (index < refs.length) await sleep(PAUSE_BETWEEN_BATCHES_MS, signal);
      }
    } catch (error) {
      if (!isAbort(error)) {
        error.partial = { offers, unresolved, priceSupported: usePrice, transport: method };
      }
      throw error;
    }

    return { offers, unresolved, priceSupported: usePrice, transport: method };
  }

  globalThis.EpicClient = {
    EpicError,
    toPlainError,
    fromPlainError,
    fetchAllOrders,
    fetchOffers,
    // Exposed for tests.
    internals: { buildOfferQuery, normalizeOrder, normalizeOffer, looksLikeSignIn },
  };
})();
