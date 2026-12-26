import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import '../extension/lib/epic-client.js';

const client = globalThis.EpicClient;
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

/* Helpers ---------------------------------------------------------------- */

/** A stand-in for a fetch Response, with the final address under control. */
function reply(body, { status = 200, url = '' } = {}) {
  const textBody = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: new Headers(),
    text: async () => textBody,
    json: async () => JSON.parse(textBody),
  };
}

const money = (amount) => ({ amount, currency: 'TRY' });

/** An order the way Epic sends it: list prices on the items, discounts beside them. */
function rawOrder(number, items, { promotions = [], orderType = 'PURCHASE', merchantGroup = 'EGS_MKT' } = {}) {
  const listTotal = items.reduce((sum, item) => sum + item.amount, 0);
  const discount = promotions.reduce((sum, promotion) => sum + promotion.amount, 0);
  return {
    orderId: `A${String(number).padStart(10, '0')}`,
    orderType,
    createdAtMillis: 1_700_000_000_000 + number,
    marketplaceName: 'Epic Games Store',
    merchantGroup,
    canSendReceipt: true,
    items,
    promotions,
    subtotal: money(listTotal - discount),
    tax: { ...money(0), status: 'NOT_APPLICABLE' },
    convenienceFee: money(0),
    total: money(listTotal - discount),
    transactions: listTotal - discount > 0 ? [{ transactionId: 'T-1', billingAccountName: 'Someone', paymentMethodType: 'CREDITCARD', ...money(listTotal - discount) }] : [],
  };
}

const rawItem = (offerId, description, amount) => ({
  offerId,
  namespace: `ns-${offerId}`,
  description,
  amount,
  currency: 'TRY',
  quantity: 1,
  giftRecipient: '',
});

const promotion = (type, amount, index) => ({ type, amount, index, currency: 'TRY', title: '' });

/** Serves `orders` in pages of `size`, keyed by nextPageToken. */
function orderHistoryFetch(orders, size, calls = []) {
  return async (address) => {
    const url = new URL(address);
    calls.push(url);
    const start = Number(url.searchParams.get('nextPageToken') || 0);
    const next = start + size < orders.length ? String(start + size) : null;
    return reply(
      { orders: orders.slice(start, start + size), nextPageToken: next, total: orders.length },
      { url: address }
    );
  };
}

const offerRefs = (count) =>
  Array.from({ length: count }, (_, index) => ({ offerId: `offer-${index}`, namespace: `ns-${index}` }));

/** The GraphQL document of a catalogue request, whether sent by POST or GET. */
function documentOf(request, address = '') {
  if (request.body) return JSON.parse(request.body);
  const url = new URL(address);
  return {
    query: url.searchParams.get('query'),
    variables: JSON.parse(url.searchParams.get('variables')),
  };
}

/** Answers a catalogue request the way the store does, from its variables. */
function catalogReply(request, describe, address) {
  const { variables } = documentOf(request, address);
  const catalog = {};
  for (let index = 0; `id${index}` in variables; index += 1) {
    catalog[`o${index}`] = describe(variables[`id${index}`], variables[`ns${index}`]);
  }
  return reply({ data: { Catalog: catalog } });
}

const storeOffer = (id, extra = {}) => ({
  id,
  namespace: `ns-${id}`,
  title: `Title of ${id}`,
  offerType: 'BASE_GAME',
  productSlug: `${id}/home`,
  categories: [{ path: 'games' }],
  keyImages: [
    { type: 'OfferImageWide', url: `https://cdn.example/${id}-wide.jpg` },
    { type: 'OfferImageTall', url: `https://cdn.example/${id}-tall.jpg` },
  ],
  offerMappings: [],
  catalogNs: { mappings: [] },
  price: { totalPrice: { originalPrice: 59900, discountPrice: 59900, currencyCode: 'USD' } },
  ...extra,
});

/* Order history ---------------------------------------------------------- */

test('fetchAllOrders follows the page token to the end', async () => {
  const orders = Array.from({ length: 5 }, (_, index) =>
    rawOrder(index, [rawItem(`offer-${index}`, `Game ${index}`, index * 100)])
  );
  const calls = [];
  globalThis.fetch = orderHistoryFetch(orders, 2, calls);
  const progress = [];

  const result = await client.fetchAllOrders({ onProgress: (step) => progress.push(step) });

  assert.equal(result.pages, 3);
  assert.equal(result.orders.length, 5);
  assert.deepEqual(calls.map((url) => url.searchParams.get('nextPageToken')), ['', '2', '4']);
  assert.equal(calls[0].origin, 'https://accounts.epicgames.com');
  assert.deepEqual(progress.at(-1), { phase: 'orders', pages: 3, orders: 5, total: 5 });
});

test('fetchAllOrders keeps only the fields the extension uses', async () => {
  globalThis.fetch = orderHistoryFetch([rawOrder(7, [rawItem('offer-7', 'Game 7', 14900)])], 20);

  const { orders } = await client.fetchAllOrders();

  assert.deepEqual(orders, [
    {
      id: 'A0000000007',
      at: 1_700_000_000_007,
      type: 'PURCHASE',
      status: '',
      market: 'EGS_MKT',
      total: 14900,
      storeDiscount: 0,
      otherDiscount: 0,
      items: [
        {
          offerId: 'offer-7',
          namespace: 'ns-offer-7',
          title: 'Game 7',
          amount: 14900,
          currency: 'TRY',
          gifted: false,
        },
      ],
    },
  ]);
});

test('fetchAllOrders reads a giveaway as a list price with a store discount of the same size', async () => {
  const giveaway = rawOrder(1, [rawItem('offer-1', 'Given Away', 17800)], {
    promotions: [promotion('PROMOTION_RULE', 17800, 0)],
  });
  globalThis.fetch = orderHistoryFetch([giveaway], 20);

  const [order] = (await client.fetchAllOrders()).orders;

  assert.equal(order.items[0].amount, 17800);
  assert.equal(order.storeDiscount, 17800);
  assert.equal(order.otherDiscount, 0);
  assert.equal(order.total, 0);
});

test('fetchAllOrders keeps store discounts apart from coupons and reward balance', async () => {
  const purchase = rawOrder(2, [rawItem('offer-2', 'On Sale', 40000)], {
    promotions: [
      promotion('PROMOTION_RULE', 20000, 0),
      promotion('COUPON', 5000, 2),
      promotion('EPIC_REWARD', 1200, 3),
    ],
  });
  globalThis.fetch = orderHistoryFetch([purchase], 20);

  const [order] = (await client.fetchAllOrders()).orders;

  assert.equal(order.storeDiscount, 20000);
  assert.equal(order.otherDiscount, 6200);
  assert.equal(order.total, 13800);
});

test('fetchAllOrders treats a kind of discount it has never seen as the store\'s own', async () => {
  const giveaway = rawOrder(3, [rawItem('offer-3', 'Given Away', 9900)], {
    promotions: [promotion('SOME_NEW_GIVEAWAY_KIND', 9900, 7)],
  });
  globalThis.fetch = orderHistoryFetch([giveaway], 20);

  const [order] = (await client.fetchAllOrders()).orders;

  assert.equal(order.storeDiscount, 9900);
});

test('fetchAllOrders notes the shop an order belongs to and presents bought for others', async () => {
  const assets = rawOrder(4, [rawItem('asset', 'Asset Pack', 0)], { merchantGroup: 'UE_MKT' });
  const present = rawOrder(5, [{ ...rawItem('offer-5', 'A Present', 5000), giftRecipient: 'a friend' }]);
  globalThis.fetch = orderHistoryFetch([assets, present], 20);

  const { orders } = await client.fetchAllOrders();

  assert.equal(orders[0].market, 'UE_MKT');
  assert.equal(orders[0].items[0].gifted, false);
  assert.equal(orders[1].items[0].gifted, true);
});

test('fetchAllOrders still reads a bare number as the order total', async () => {
  const older = { orderId: 'B1', orderType: 'PURCHASE', createdAtMillis: 5, total: 700, items: [{ offerId: 'x', namespace: 'y', description: 'Older Shape' }] };
  globalThis.fetch = orderHistoryFetch([older], 20);

  const [order] = (await client.fetchAllOrders()).orders;

  assert.equal(order.total, 700);
  assert.equal(order.items[0].amount, null);
});

test('fetchAllOrders records field names for diagnostics, never ids, titles or amounts', async () => {
  globalThis.fetch = orderHistoryFetch(
    [
      rawOrder(1, [rawItem('0a1b2c3d4e5f', 'Secret Game Title', 14900)], {
        promotions: [promotion('PROMOTION_RULE', 4900, 0)],
      }),
    ],
    20
  );

  const { shape } = await client.fetchAllOrders();

  assert.deepEqual(shape.order.orderType, { types: { string: 1 }, constants: ['PURCHASE'] });
  assert.deepEqual(shape.order.orderId, { types: { string: 1 }, constants: [] });
  assert.deepEqual(shape.order['total.amount'], { types: { number: 1 }, constants: [] });
  assert.deepEqual(shape.order.transactions, { types: { array: 1 }, constants: [] });
  assert.deepEqual(shape.promotion.type, { types: { string: 1 }, constants: ['PROMOTION_RULE'] });
  assert.deepEqual(shape.item.currency, { types: { string: 1 }, constants: ['TRY'] });
  assert.deepEqual(shape.item.amount, { types: { number: 1 }, constants: [] });
  const flat = JSON.stringify(shape);
  for (const secret of ['A0000000001', '0a1b2c3d4e5f', 'Secret Game Title', '14900', '4900', 'Someone', 'T-1']) {
    assert.ok(!flat.includes(secret), `shape leaks ${secret}`);
  }
});

test('fetchAllOrders records constants only from fields named for them', async () => {
  const order = {
    ...rawOrder(1, [{ ...rawItem('offer-1', 'Game', 0), itemType: 'DURABLE' }]),
    accountName: 'SOMEONE',
    billing: { country: 'TR', paymentMethodType: 'CARD' },
  };
  globalThis.fetch = orderHistoryFetch([order], 20);

  const { shape } = await client.fetchAllOrders();

  assert.deepEqual(shape.order.accountName, { types: { string: 1 }, constants: [] });
  assert.deepEqual(shape.order['billing.country'], { types: { string: 1 }, constants: [] });
  assert.deepEqual(shape.order['billing.paymentMethodType'].constants, ['CARD']);
  assert.deepEqual(shape.order.merchantGroup.constants, ['EGS_MKT']);
  assert.deepEqual(shape.item.itemType.constants, ['DURABLE']);
});

test('fetchAllOrders keeps a refund that carries the number of the order it undoes', async () => {
  const purchase = rawOrder(5, [rawItem('offer-5', 'Game 5', 900)]);
  const refund = { ...purchase, orderType: 'REFUND', reason: 'Requested', createdAtMillis: purchase.createdAtMillis + 1000 };
  globalThis.fetch = orderHistoryFetch([refund, purchase], 20);

  const { orders } = await client.fetchAllOrders();

  assert.deepEqual(orders.map((order) => order.type), ['REFUND', 'PURCHASE']);
});

test('fetchAllOrders reports a redirect into sign-in as not-signed-in', async () => {
  globalThis.fetch = async () =>
    reply('<html>Sign in</html>', { url: 'https://www.epicgames.com/id/login?redirectUrl=x' });

  await assert.rejects(client.fetchAllOrders(), { code: 'not-signed-in' });
});

test('fetchAllOrders reports HTTP 401 as not-signed-in', async () => {
  globalThis.fetch = async (address) => reply({ error: 'unauthorized' }, { status: 401, url: address });

  await assert.rejects(client.fetchAllOrders(), { code: 'not-signed-in' });
});

test('fetchAllOrders tries the second address when the first one fails', async () => {
  const orders = [rawOrder(1, [rawItem('offer-1', 'Game 1', 0)])];
  const origins = [];
  globalThis.fetch = async (address) => {
    const url = new URL(address);
    origins.push(url.origin);
    if (url.origin === 'https://accounts.epicgames.com') return reply('gone', { status: 404, url: address });
    return reply({ orders, nextPageToken: null }, { url: address });
  };

  const result = await client.fetchAllOrders();

  assert.deepEqual(origins, ['https://accounts.epicgames.com', 'https://www.epicgames.com']);
  assert.equal(result.orders.length, 1);
  assert.equal(result.origin, 'https://www.epicgames.com');
});

test('fetchAllOrders starts with the address it is running on', async () => {
  const origins = [];
  globalThis.fetch = async (address) => {
    origins.push(new URL(address).origin);
    return reply({ orders: [], nextPageToken: null }, { url: address });
  };

  await client.fetchAllOrders({ preferOrigin: 'https://www.epicgames.com' });

  assert.deepEqual(origins, ['https://www.epicgames.com']);
});

test('fetchAllOrders rejects an answer that is not an order list', async () => {
  globalThis.fetch = async (address) => reply({ message: 'hello' }, { url: address });

  await assert.rejects(client.fetchAllOrders(), { code: 'bad-response' });
});

test('fetchAllOrders stops when the page token stops advancing', async () => {
  let calls = 0;
  globalThis.fetch = async (address) => {
    calls += 1;
    return reply(
      { orders: [rawOrder(1, [rawItem('offer-1', 'Game 1', 0)])], nextPageToken: 'same' },
      { url: address }
    );
  };

  const result = await client.fetchAllOrders();

  assert.equal(result.orders.length, 1);
  assert.equal(calls, 2);
});

test('fetchAllOrders can be aborted', async () => {
  const orders = Array.from({ length: 6 }, (_, index) => rawOrder(index, []));
  const controller = new AbortController();
  globalThis.fetch = orderHistoryFetch(orders, 2);

  const pending = client.fetchAllOrders({
    signal: controller.signal,
    onProgress: () => controller.abort(),
  });

  await assert.rejects(pending, { name: 'AbortError' });
});

/* Catalogue -------------------------------------------------------------- */

test('fetchOffers asks in batches and normalizes what comes back', async () => {
  const requests = [];
  globalThis.fetch = async (address, request) => {
    requests.push({ address, body: JSON.parse(request.body) });
    return catalogReply(request, (id) => storeOffer(id));
  };
  const progress = [];

  const result = await client.fetchOffers(offerRefs(25), {
    onProgress: (step) => progress.push(step.done),
  });

  assert.equal(requests.length, 2);
  assert.equal(requests[0].address, 'https://store.epicgames.com/graphql');
  assert.equal(requests[0].body.variables.country, 'US');
  assert.match(requests[0].body.query, /price\(country: \$country\)/);
  assert.equal(Object.keys(result.offers).length, 25);
  assert.deepEqual(result.unresolved, []);
  assert.equal(result.priceSupported, true);
  assert.deepEqual(progress, [20, 25]);
  assert.deepEqual(result.offers['offer-3'], {
    title: 'Title of offer-3',
    offerType: 'BASE_GAME',
    categories: ['games'],
    cover: 'https://cdn.example/offer-3-tall.jpg',
    slug: 'offer-3',
    listPrice: 59900,
  });
});

test('fetchOffers prefers the product-home page for the store address', async () => {
  globalThis.fetch = async (_address, request) =>
    catalogReply(request, (id) =>
      storeOffer(id, {
        productSlug: 'internal-value/home',
        offerMappings: [
          { pageSlug: 'some-news-page', pageType: 'news' },
          { pageSlug: 'real-game-page', pageType: 'productHome' },
        ],
      })
    );

  const { offers } = await client.fetchOffers(offerRefs(1));

  assert.equal(offers['offer-0'].slug, 'real-game-page');
});

test('fetchOffers reads a regular price of zero as zero and a missing price as unknown', async () => {
  globalThis.fetch = async (_address, request) =>
    catalogReply(request, (id) =>
      id === 'offer-0'
        ? storeOffer(id, { price: { totalPrice: { originalPrice: 0, discountPrice: 0 } } })
        : storeOffer(id, { price: null })
    );

  const { offers } = await client.fetchOffers(offerRefs(2));

  assert.equal(offers['offer-0'].listPrice, 0);
  assert.equal(offers['offer-1'].listPrice, null);
});

test('fetchOffers lists offers the store does not know as unresolved', async () => {
  globalThis.fetch = async (_address, request) =>
    catalogReply(request, (id) => (id === 'offer-1' ? null : storeOffer(id)));

  const result = await client.fetchOffers(offerRefs(3));

  assert.deepEqual(Object.keys(result.offers), ['offer-0', 'offer-2']);
  assert.deepEqual(result.unresolved, ['offer-1']);
});

test('fetchOffers gives up on prices when the store rejects the price fields', async () => {
  let pricedRequests = 0;
  globalThis.fetch = async (_address, request) => {
    const { query } = JSON.parse(request.body);
    if (query.includes('price(')) {
      pricedRequests += 1;
      return reply({ errors: [{ message: 'Cannot query field "price" on type "Offer".' }] }, { status: 400 });
    }
    return catalogReply(request, (id) => storeOffer(id, { price: undefined }));
  };

  const result = await client.fetchOffers(offerRefs(45));

  assert.equal(result.priceSupported, false);
  assert.equal(Object.keys(result.offers).length, 45);
  assert.deepEqual(result.unresolved, []);
  assert.ok(Object.values(result.offers).every((offer) => offer.listPrice === null));
  // Prices are abandoned after a few single offers, not retried for all 45.
  assert.ok(pricedRequests < 12, `${pricedRequests} priced requests`);
});

test('fetchOffers isolates one offer the store chokes on and keeps prices for the rest', async () => {
  globalThis.fetch = async (_address, request) => {
    const { variables } = JSON.parse(request.body);
    if (Object.values(variables).includes('offer-13')) {
      return reply({ errors: [{ message: 'Internal resolver error' }] }, { status: 400 });
    }
    return catalogReply(request, (id) => storeOffer(id));
  };

  const result = await client.fetchOffers(offerRefs(30));

  assert.equal(result.priceSupported, true);
  assert.deepEqual(result.unresolved, ['offer-13']);
  assert.equal(Object.keys(result.offers).length, 29);
  assert.ok(Object.values(result.offers).every((offer) => offer.listPrice === 59900));
});

test('fetchOffers stops with "blocked" on a bot check and hands back what it has', async () => {
  let calls = 0;
  globalThis.fetch = async (_address, request) => {
    calls += 1;
    if (calls === 1) return catalogReply(request, (id) => storeOffer(id));
    return reply('<html>Just a moment...</html>', { status: 403 });
  };

  await assert.rejects(client.fetchOffers(offerRefs(30)), (error) => {
    assert.equal(error.code, 'blocked');
    assert.equal(error.status, 403);
    assert.equal(Object.keys(error.partial.offers).length, 20);
    return true;
  });
});

test('fetchOffers answers at once when there is nothing to look up', async () => {
  globalThis.fetch = async () => {
    throw new Error('no request expected');
  };

  assert.deepEqual(await client.fetchOffers([]), {
    offers: {},
    unresolved: [],
    priceSupported: true,
    transport: 'POST',
  });
});

test('fetchOffers asks offer by offer with GET when the store refuses POST', async () => {
  const methods = [];
  globalThis.fetch = async (address, request) => {
    methods.push(request.method);
    if (request.method === 'POST') return reply({ message: 'Method not allowed' }, { status: 405 });
    const { variables } = documentOf(request, address);
    assert.equal('id1' in variables, false, 'a GET request carries one offer');
    return catalogReply(request, (id) => storeOffer(id), address);
  };
  const progress = [];

  const result = await client.fetchOffers(offerRefs(9), {
    onProgress: (step) => progress.push(step.done),
  });

  assert.equal(result.transport, 'GET');
  assert.equal(Object.keys(result.offers).length, 9);
  assert.deepEqual(result.unresolved, []);
  assert.equal(result.offers['offer-8'].listPrice, 59900);
  assert.deepEqual(methods.filter((method) => method === 'POST').length, 1);
  assert.equal(methods.filter((method) => method === 'GET').length, 9);
  assert.equal(progress.at(-1), 9);
});

test('fetchOffers keeps what POST resolved when it switches to GET mid-run', async () => {
  let posts = 0;
  const askedByGet = [];
  globalThis.fetch = async (address, request) => {
    if (request.method === 'POST') {
      posts += 1;
      if (posts > 1) return reply('<html>blocked</html>', { status: 403 });
      return catalogReply(request, (id) => storeOffer(id));
    }
    askedByGet.push(documentOf(request, address).variables.id0);
    return catalogReply(request, (id) => storeOffer(id), address);
  };
  const progress = [];

  const result = await client.fetchOffers(offerRefs(26), {
    onProgress: (step) => progress.push(step.done),
  });

  assert.equal(result.transport, 'GET');
  assert.equal(Object.keys(result.offers).length, 26);
  assert.deepEqual(askedByGet.sort(), ['offer-20', 'offer-21', 'offer-22', 'offer-23', 'offer-24', 'offer-25']);
  assert.equal(progress.at(-1), 26);
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b), 'progress never goes back');
});

/* Errors across the tab boundary ----------------------------------------- */

test('errors survive the trip between tab and page', () => {
  const original = new client.EpicError('blocked', 'Store answered HTTP 403 without JSON', {
    status: 403,
    partial: { offers: { a: {} }, unresolved: [], priceSupported: true },
  });

  const copy = client.fromPlainError(JSON.parse(JSON.stringify(client.toPlainError(original))));

  assert.equal(copy.code, 'blocked');
  assert.equal(copy.status, 403);
  assert.deepEqual(copy.partial.offers, { a: {} });
});
