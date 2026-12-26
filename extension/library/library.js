/*
 * Epic Kütüphane Ayırıcı — the library page.
 */
import { api } from '../lib/browser.js';
import { downloadDiagnostics } from '../lib/diagnostics.js';
import {
  coverUrl,
  formatCount,
  formatDate,
  formatDateTime,
  formatMoney,
  formatMonth,
  hasEpicLauncher,
  launcherUrl,
  storeUrl,
} from '../lib/format.js';
import { LANGUAGES, LANGUAGE_NAMES, browserLanguage, useLanguage } from '../lib/i18n.js';
import { GROUPS, filterEntries, summarizeByMonth } from '../lib/model.js';
import {
  loadDiagnostics,
  loadLanguage,
  loadLibrary,
  loadOffers,
  saveDiagnostics,
  saveLanguage,
  saveLibrary,
  saveOffers,
} from '../lib/storage.js';
import { TEXT } from '../lib/strings.js';
import { ACCOUNT_URL, EPIC_ORIGINS, syncLibrary } from '../lib/sync.js';
import { closeHelperTab } from '../lib/tab-runner.js';

const byId = (id) => document.getElementById(id);

// A card opens its page in the Epic Games Launcher where Epic has one, and
// on the store's website elsewhere.
const OPENS_IN_LAUNCHER = hasEpicLauncher();

const ui = {
  tools: byId('tools'),
  view: byId('view'),
  search: byId('search'),
  refresh: byId('refresh'),
  language: byId('language'),
  progress: byId('progress'),
  progressText: byId('progress-text'),
  progressBar: byId('progress-bar'),
  alert: byId('alert'),
  alertTitle: byId('alert-title'),
  alertBody: byId('alert-body'),
  alertRetry: byId('alert-retry'),
  alertSignIn: byId('alert-sign-in'),
  alertDiagnostics: byId('alert-diagnostics'),
  welcome: byId('welcome'),
  start: byId('start'),
  library: byId('library'),
  dividers: byId('dividers'),
  tabs: [...document.querySelectorAll('.divider')],
  panel: byId('shelf-panel'),
  note: byId('group-note'),
  notices: byId('notices'),
  shelf: byId('shelf'),
  empty: byId('shelf-empty'),
  summary: byId('summary'),
  summaryRows: byId('summary-rows'),
  summaryTotal: byId('summary-total'),
  summaryFootnotes: byId('summary-footnotes'),
  synced: byId('synced'),
  diagnostics: byId('diagnostics'),
};

const state = {
  language: LANGUAGES[0],
  library: null,
  view: 'shelves', // 'shelves' | 'summary'
  group: GROUPS[0],
  query: '',
  busy: false,
  step: null, // the stage of a refresh that the progress line last showed
  alert: null, // 'signIn' | 'failed' | 'permission' | null
  notSaved: false,
  lastRefresh: null,
};

/* ---------------------------------------------------------------------- */
/* Language                                                                */
/* ---------------------------------------------------------------------- */

const otherLanguage = () => LANGUAGES.find((language) => language !== state.language);

const textAt = (path) => path.split('.').reduce((entry, key) => entry?.[key], TEXT);

/** Writes the page's fixed labels in the language in use. */
function renderLabels() {
  document.documentElement.lang = state.language;
  for (const element of document.querySelectorAll('[data-text]')) {
    element.textContent = textAt(element.dataset.text) ?? '';
  }
  ui.search.placeholder = TEXT.search;
  ui.search.setAttribute('aria-label', TEXT.search);
  ui.dividers.setAttribute('aria-label', TEXT.groupsLabel);

  // The way to the other language is written in that language, so that
  // someone who cannot read this one still finds it.
  ui.language.textContent = LANGUAGE_NAMES[otherLanguage()];
  ui.language.lang = otherLanguage();
}

function setLanguage(language) {
  state.language = useLanguage(language);
  renderLabels();
}

let ordered = { entries: null, language: '', result: [] };

/** The library's entries in the alphabetical order of the language in use. */
function entriesInOrder() {
  const { entries } = state.library;
  if (ordered.entries !== entries || ordered.language !== state.language) {
    const collator = new Intl.Collator(state.language, { sensitivity: 'base', numeric: true });
    ordered = {
      entries,
      language: state.language,
      result: [...entries].sort(
        (a, b) => collator.compare(a.title, b.title) || (a.at ?? 0) - (b.at ?? 0)
      ),
    };
  }
  return ordered.result;
}

/* ---------------------------------------------------------------------- */
/* Cards                                                                   */
/* ---------------------------------------------------------------------- */

function initialOf(title) {
  const first = [...title].find((character) => /[\p{L}\p{N}]/u.test(character));
  return first ? first.toLocaleUpperCase(state.language) : '?';
}

function createInitial(title) {
  const initial = document.createElement('span');
  initial.className = 'game__initial';
  initial.setAttribute('aria-hidden', 'true');
  initial.textContent = initialOf(title);
  return initial;
}

function describe(entry) {
  const date = formatDate(entry.at);
  const onDate = date ? TEXT.tooltip.acquired(date) : '';
  if (entry.group !== 'paid' && entry.group !== 'addon') return onDate;

  const money =
    entry.charged > 0
      ? formatMoney(entry.charged, entry.currency, state.library.amountsInMinorUnits !== false)
      : '';
  if (entry.times > 1) return TEXT.tooltip.boughtTimes(entry.times, date, money);

  if (money) {
    return date ? TEXT.tooltip.acquiredPaid(date, money) : TEXT.tooltip.paid(money);
  }
  // Bought, but nothing was charged: a coupon or reward balance covered it.
  if (entry.charged === 0) {
    return date ? TEXT.tooltip.acquiredWithBalance(date) : TEXT.tooltip.withBalance;
  }
  // Part of a larger order: Epic does not say what this one came to.
  return onDate;
}

function createCard(entry) {
  const title = entry.title || TEXT.untitled;
  const address = OPENS_IN_LAUNCHER ? launcherUrl(entry.slug) : storeUrl(entry.slug);

  const body = document.createElement(address ? 'a' : 'div');
  body.className = 'game__body';
  if (address) {
    body.href = address;
    // The launcher's address is handed to the operating system and leaves
    // this page where it is; a web page gets a tab of its own.
    if (!OPENS_IN_LAUNCHER) {
      body.target = '_blank';
      body.rel = 'noopener noreferrer';
    }
  }
  const hint = describe(entry);
  if (hint) body.title = hint;

  const cover = document.createElement('div');
  cover.className = 'game__cover';
  const source = coverUrl(entry.cover);
  if (source) {
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.replaceWith(createInitial(title)), { once: true });
    image.src = source;
    cover.append(image);
  } else {
    cover.append(createInitial(title));
  }

  const label = document.createElement('span');
  label.className = 'game__title';
  label.textContent = title;

  body.append(cover, label);

  const item = document.createElement('li');
  item.className = 'game';
  item.append(body);
  return item;
}

/* ---------------------------------------------------------------------- */
/* Rendering                                                               */
/* ---------------------------------------------------------------------- */

function renderDividers() {
  for (const tab of ui.tabs) {
    const group = tab.dataset.group;
    const selected = group === state.group;
    const count = filterEntries(state.library.entries, group, state.query).length;
    tab.querySelector('.divider__count').textContent = formatCount(count);
    tab.setAttribute('aria-selected', String(selected));
    tab.setAttribute('aria-label', TEXT.tabLabel(group, count));
    tab.tabIndex = selected ? 0 : -1;
  }
}

function renderNotices() {
  const { library } = state;
  const lines = [];
  if (library.catalogIncomplete) lines.push(TEXT.notices.catalogIncomplete);
  else if (library.priceSupported === false) lines.push(TEXT.notices.noPrices);
  if (library.stats?.unknownAmount > 0) {
    lines.push(TEXT.notices.unknownAmount(library.stats.unknownAmount));
  }
  if (state.notSaved) lines.push(TEXT.notices.notSaved);

  ui.notices.replaceChildren(
    ...lines.map((line) => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    })
  );
  ui.notices.hidden = lines.length === 0;
}

function renderShelf() {
  const entries = filterEntries(entriesInOrder(), state.group, state.query);
  const query = state.query.trim();

  ui.panel.setAttribute('aria-labelledby', `tab-${state.group}`);
  ui.note.textContent = TEXT.groups[state.group].note;
  renderNotices();

  ui.shelf.replaceChildren(...entries.map(createCard));
  ui.empty.textContent = query
    ? TEXT.empty.search(state.group, query)
    : TEXT.empty.group(state.group);
  ui.empty.hidden = entries.length > 0;
}

/**
 * One line of the monthly table; `label` is the month, or the word for the
 * total, and `short` what a narrow window shows in its place.
 */
function createSummaryRow(row, label, className, short = label) {
  const line = document.createElement('tr');
  line.className = className;

  const head = document.createElement('th');
  head.scope = 'row';
  head.dataset.short = short;
  const name = document.createElement('span');
  name.className = 'ledger__month';
  name.textContent = label;
  head.append(name);
  line.append(head);

  const minor = state.library.amountsInMinorUnits !== false;
  const sums = Object.entries(row.money).map(([currency, amount]) =>
    formatMoney(amount, currency, minor)
  );
  const { marks } = TEXT.summary;
  const money = [
    row.approximate && sums.length > 0 ? marks.approximate : '',
    sums.join(' + '),
    row.unknown > 0 ? marks.unknown : '',
  ]
    .filter(Boolean)
    .join(' ');

  for (const text of [...['paid', 'gift', 'free'].map((group) => formatCount(row[group])), money]) {
    const cell = document.createElement('td');
    const nothing = text === '' || text === '0';
    cell.className = nothing ? 'ledger__figure ledger__figure--none' : 'ledger__figure';
    cell.textContent = nothing ? TEXT.summary.none : text;
    line.append(cell);
  }
  return line;
}

function renderSummary() {
  const { rows, total } = summarizeByMonth(state.library.entries);

  const yearOf = (row) => row.key.slice(0, 4);
  ui.summaryRows.replaceChildren(
    ...rows.map((row, index) => {
      // A darker rule under the last month of a year, to find one's way in a
      // long table.
      const next = rows[index + 1];
      const closesYear = Boolean(next) && yearOf(next) !== yearOf(row);
      return createSummaryRow(
        row,
        row.key ? formatMonth(row.key) : TEXT.summary.undated,
        closesYear ? 'ledger__row ledger__row--year-end' : 'ledger__row',
        row.key ? formatMonth(row.key, true) : TEXT.summary.undatedShort
      );
    })
  );
  ui.summaryTotal.replaceChildren(createSummaryRow(total, TEXT.summary.total, 'ledger__total'));

  const footnotes = [
    total.approximate ? TEXT.summary.footnotes.approximate : '',
    total.unknown > 0 ? TEXT.summary.footnotes.unknown : '',
  ].filter(Boolean);
  ui.summaryFootnotes.hidden = footnotes.length === 0;
  ui.summaryFootnotes.replaceChildren(
    ...footnotes.map((text) => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    })
  );
}

function renderAlert() {
  const content = state.alert ? TEXT.alerts[state.alert] : null;
  ui.alert.hidden = !content;
  if (content) {
    ui.alertTitle.textContent = content.title;
    ui.alertBody.textContent = content.body;
    ui.alertRetry.disabled = state.busy;
    ui.alertSignIn.hidden = state.alert !== 'signIn';
    ui.alertDiagnostics.hidden = state.alert !== 'failed';
  }
}

function renderFooter() {
  const syncedAt = state.library?.syncedAt;
  ui.synced.hidden = !syncedAt;
  if (syncedAt) ui.synced.textContent = TEXT.footer.synced(formatDateTime(syncedAt));
  ui.diagnostics.hidden = !state.lastRefresh;
}

function render() {
  const hasLibrary = Boolean(state.library);
  const summary = hasLibrary && state.view === 'summary';

  ui.tools.hidden = !hasLibrary;
  ui.library.hidden = !hasLibrary || summary;
  ui.summary.hidden = !summary;
  // The search narrows the shelves; the table always covers everything.
  ui.search.hidden = summary;
  ui.view.textContent = summary ? TEXT.summary.back : TEXT.summary.open;
  ui.welcome.hidden = hasLibrary || state.busy || Boolean(state.alert);

  ui.refresh.disabled = state.busy;
  ui.refresh.textContent = state.busy ? TEXT.refresh.busy : TEXT.refresh.idle;
  ui.start.disabled = state.busy;

  renderAlert();
  if (hasLibrary) {
    renderDividers();
    renderShelf();
    if (summary) renderSummary();
  }
  renderFooter();
}

/* ---------------------------------------------------------------------- */
/* Refreshing                                                              */
/* ---------------------------------------------------------------------- */

function setProgress(message, fraction) {
  ui.progress.hidden = false;
  ui.progressText.textContent = message;
  const open = fraction === null;
  ui.progress.classList.toggle('progress--open', open);
  ui.progressBar.style.width = open
    ? ''
    : `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
}

function showStep(step) {
  state.step = step;
  if (step.step === 'orders') {
    const count = step.orders ?? 0;
    // Epic's "total" is trusted only while it makes sense as a total.
    const total = step.total >= count && step.total > 0 ? step.total : null;
    setProgress(TEXT.progress.orders(count, total), total ? count / total : null);
  } else if (step.step === 'sign-in') {
    setProgress(TEXT.progress.signIn, null);
  } else if (step.step === 'offers') {
    setProgress(
      TEXT.progress.offers(step.done, step.total),
      step.total > 0 ? step.done / step.total : null
    );
  } else if (step.step === 'grouping') {
    setProgress(TEXT.progress.grouping, 1);
  }
}

/**
 * Access to Epic's sites is granted at install, but a user can withhold it
 * afterwards and Firefox may leave it off. Asking again here is silent when
 * access is already there, and must happen straight from the click.
 */
async function hasEpicAccess() {
  try {
    return await api.permissions.request({ origins: EPIC_ORIGINS });
  } catch {
    return true;
  }
}

async function refresh() {
  if (state.busy) return;
  state.busy = true;
  state.alert = null;
  state.notSaved = false;
  render();

  if (!(await hasEpicAccess())) {
    state.busy = false;
    state.alert = 'permission';
    render();
    return;
  }

  showStep({ step: 'orders' });

  try {
    const knownOffers = await loadOffers().catch(() => ({}));
    const { library, offers, trace, shape } = await syncLibrary({ onStep: showStep, knownOffers });
    state.library = library;
    state.lastRefresh = { ok: true, at: library.syncedAt, trace, shape };
    try {
      await saveLibrary(library);
    } catch {
      state.notSaved = true;
    }
    // Losing these only costs a little resilience on a later refresh.
    saveOffers(offers).catch(() => {});
  } catch (error) {
    state.alert = error?.code === 'sign-in' ? 'signIn' : 'failed';
    state.lastRefresh = {
      ok: false,
      at: Date.now(),
      error: {
        code: error?.code || error?.name || 'unknown',
        message: String(error?.message ?? '').slice(0, 300),
      },
      trace: error?.trace ?? null,
      shape: null,
    };
  } finally {
    state.busy = false;
    ui.progress.hidden = true;
    saveDiagnostics(state.lastRefresh).catch(() => {});
    render();
  }
}

/* ---------------------------------------------------------------------- */
/* Events                                                                  */
/* ---------------------------------------------------------------------- */

function selectGroup(group, { focus = false } = {}) {
  if (!GROUPS.includes(group)) return;
  state.group = group;
  renderDividers();
  renderShelf();
  if (focus) ui.tabs.find((tab) => tab.dataset.group === group)?.focus();
}

function onTabKey(event) {
  const index = GROUPS.indexOf(state.group);
  const last = GROUPS.length - 1;
  const target = {
    ArrowRight: index === last ? 0 : index + 1,
    ArrowLeft: index === 0 ? last : index - 1,
    Home: 0,
    End: last,
  }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  selectGroup(GROUPS[target], { focus: true });
}

let searchFrame = 0;
function onSearch() {
  cancelAnimationFrame(searchFrame);
  searchFrame = requestAnimationFrame(() => {
    state.query = ui.search.value;
    renderDividers();
    renderShelf();
  });
}

async function focusOwnTab() {
  try {
    const tab = await api.tabs.getCurrent();
    if (!tab) return;
    await api.tabs.update(tab.id, { active: true });
    if (api.windows?.update) await api.windows.update(tab.windowId, { focused: true });
  } catch {
    // Being brought to the front is a convenience; failing at it is harmless.
  }
}

function bind() {
  ui.alertSignIn.href = ACCOUNT_URL;
  ui.refresh.addEventListener('click', refresh);
  ui.start.addEventListener('click', refresh);
  ui.alertRetry.addEventListener('click', refresh);
  ui.search.addEventListener('input', onSearch);
  ui.view.addEventListener('click', () => {
    state.view = state.view === 'summary' ? 'shelves' : 'summary';
    render();
  });
  ui.language.addEventListener('click', () => {
    setLanguage(otherLanguage());
    // Not being able to keep the choice only means choosing again next time.
    saveLanguage(state.language).catch(() => {});
    if (state.busy && state.step) showStep(state.step);
    render();
  });

  for (const tab of ui.tabs) {
    tab.addEventListener('click', () => selectGroup(tab.dataset.group));
    tab.addEventListener('keydown', onTabKey);
  }

  const download = () => downloadDiagnostics(state.lastRefresh);
  ui.diagnostics.addEventListener('click', download);
  ui.alertDiagnostics.addEventListener('click', download);

  // The toolbar button asks an open library page to come to the front.
  api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'eka:focus-library') return undefined;
    focusOwnTab();
    sendResponse({ ok: true });
    return undefined;
  });

  window.addEventListener('pagehide', closeHelperTab);
}

async function start() {
  bind();
  const [language, library, lastRefresh] = await Promise.all([
    loadLanguage().catch(() => null),
    loadLibrary().catch(() => null),
    loadDiagnostics().catch(() => null),
  ]);
  // A language chosen by hand stays; otherwise the browser's own decides.
  setLanguage(LANGUAGES.includes(language) ? language : browserLanguage());
  state.library = library;
  state.lastRefresh = lastRefresh;
  render();
}

start();
