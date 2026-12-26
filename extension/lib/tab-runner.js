/*
 * Epic Kütüphane Ayırıcı — runs a job inside an Epic tab.
 *
 * Used when Epic refuses requests from the extension's own page, and to let
 * the user sign in: the tab is opened in the background, the collector is
 * injected once the page is ready, and the tab is closed when the job ends.
 * If Epic shows its sign-in page instead, the tab is brought to the front
 * and the job starts by itself as soon as the user has signed in.
 */
import { api } from './browser.js';

const POLL_MS = 400;
const READY_TIMEOUT_MS = 30_000;
const SLOW_PAGE_GRACE_MS = 15_000;
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const SILENCE_TIMEOUT_MS = 90_000;
const MAX_NUDGES = 2;

/**
 * reason is one of:
 *   tab-closed        the helper tab was closed before the job finished
 *   sign-in-timeout   the user did not sign in in time
 *   timeout           the page never became ready
 *   stalled           the job stopped reporting
 */
export class TabError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'TabError';
    this.code = reason;
  }
}

function parse(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** Epic's sign-in flow lives under /id/ on its main site. */
export function isSignInUrl(url) {
  if (!isEpicUrl(url)) return false;
  const { pathname } = parse(url);
  return /^\/id\//i.test(pathname) || /\/(login|signin)(\/|$)/i.test(pathname);
}

function isEpicUrl(url) {
  const hostname = parse(url)?.hostname ?? '';
  return hostname === 'epicgames.com' || hostname.endsWith('.epicgames.com');
}

export function isOnHost(url, hostname) {
  const parsed = parse(url);
  return Boolean(parsed) && parsed.hostname === hostname && !isSignInUrl(url);
}

let activeHelperTabId = null;

/** Closes a helper tab left behind, for example when the page is closed mid-run. */
export function closeHelperTab() {
  if (activeHelperTabId !== null) {
    api.tabs.remove(activeHelperTabId).catch(() => {});
    activeHelperTabId = null;
  }
}

async function focusTab(tabId) {
  try {
    const tab = await api.tabs.update(tabId, { active: true });
    if (tab?.windowId !== undefined && api.windows?.update) {
      await api.windows.update(tab.windowId, { focused: true });
    }
  } catch {
    // The tab is gone; nothing to focus.
  }
}

/**
 * Resolves when the tab changes, or after a short while at the latest.
 * Tab events arrive at once even when this page is in the background, where
 * browsers slow timers down.
 */
function nextChange(tabId) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      api.tabs.onUpdated.removeListener(onUpdated);
      api.tabs.onRemoved.removeListener(onRemoved);
      resolve();
    };
    const onUpdated = (updatedTabId) => {
      if (updatedTabId === tabId) done();
    };
    const onRemoved = (removedTabId) => {
      if (removedTabId === tabId) done();
    };
    const timer = setTimeout(done, POLL_MS);
    api.tabs.onUpdated.addListener(onUpdated);
    api.tabs.onRemoved.addListener(onRemoved);
  });
}

async function waitUntilReady(tabId, { url: target, host, onSignInNeeded, onSignedIn }) {
  const startedAt = Date.now();
  let signInSince = null;
  let onHostSince = null;
  let nudges = 0;

  for (;;) {
    let tab;
    try {
      tab = await api.tabs.get(tabId);
    } catch {
      throw new TabError('tab-closed');
    }

    // The address is only visible on Epic's own hosts. During sign-in with
    // Google, Xbox and the like it is hidden, which is fine: once sign-in
    // has started, the only things waited for are Epic's page or a timeout.
    const url = tab.url || tab.pendingUrl || '';
    const onHost = isOnHost(url, host);
    const loaded = tab.status === 'complete';

    if (signInSince === null && isSignInUrl(url) && loaded) {
      signInSince = Date.now();
      onSignInNeeded?.();
      await focusTab(tabId);
    }

    if (onHost) {
      onHostSince ??= Date.now();
      // A page that keeps loading extras is ready enough after a while.
      if (loaded || Date.now() - onHostSince > SLOW_PAGE_GRACE_MS) {
        if (signInSince !== null) onSignedIn?.();
        return;
      }
    } else {
      onHostSince = null;
      if (signInSince !== null) {
        // After signing in, Epic may land on another of its pages. Send the
        // tab where the job has to run.
        if (loaded && isEpicUrl(url) && !isSignInUrl(url) && nudges < MAX_NUDGES) {
          nudges += 1;
          await api.tabs.update(tabId, { url: target }).catch(() => {});
        } else if (Date.now() - signInSince > SIGN_IN_TIMEOUT_MS) {
          throw new TabError('sign-in-timeout');
        }
      } else if (Date.now() - startedAt > READY_TIMEOUT_MS) {
        throw new TabError('timeout');
      }
    }

    await nextChange(tabId);
  }
}

function runJob(tabId, job, onProgress) {
  return new Promise((resolve, reject) => {
    const jobId = crypto.randomUUID();
    let watchdog = null;

    const finish = (settle, value) => {
      clearTimeout(watchdog);
      api.runtime.onMessage.removeListener(onMessage);
      api.tabs.onRemoved.removeListener(onRemoved);
      settle(value);
    };

    const armWatchdog = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => finish(reject, new TabError('stalled')), SILENCE_TIMEOUT_MS);
    };

    function onMessage(message, sender) {
      if (message?.jobId !== jobId || sender?.tab?.id !== tabId) return;
      if (message.type === 'eka:progress') {
        armWatchdog();
        onProgress?.(message.progress);
      } else if (message.type === 'eka:done') {
        if (message.ok) finish(resolve, message.result);
        else finish(reject, globalThis.EpicClient.fromPlainError(message.error));
      }
    }

    function onRemoved(removedTabId) {
      if (removedTabId === tabId) finish(reject, new TabError('tab-closed'));
    }

    api.runtime.onMessage.addListener(onMessage);
    api.tabs.onRemoved.addListener(onRemoved);
    armWatchdog();

    api.tabs
      .sendMessage(tabId, { type: 'eka:start', jobId, job })
      .catch((error) => finish(reject, error));
  });
}

/**
 * Opens `url` in a background tab, waits for Epic's page on `host` (through
 * sign-in if needed), runs `job` there and closes the tab.
 *
 * @param {object} options
 * @param {string} options.url   page to open
 * @param {string} options.host  hostname the job must run on
 * @param {object} options.job   passed to the collector
 * @param {number} [options.returnToTabId]  tab to bring back after sign-in
 */
export async function runInEpicTab({
  url,
  host,
  job,
  onProgress,
  onSignInNeeded,
  onSignedIn,
  returnToTabId,
}) {
  const tab = await api.tabs.create({ url, active: false });
  const tabId = tab.id;
  activeHelperTabId = tabId;

  try {
    await waitUntilReady(tabId, {
      url,
      host,
      onSignInNeeded,
      onSignedIn: () => {
        onSignedIn?.();
        if (returnToTabId !== undefined) focusTab(returnToTabId);
      },
    });
    await api.scripting.executeScript({
      target: { tabId },
      files: ['lib/epic-client.js', 'lib/collector.js'],
    });
    return await runJob(tabId, job, onProgress);
  } finally {
    api.tabs.remove(tabId).catch(() => {});
    if (activeHelperTabId === tabId) activeHelperTabId = null;
  }
}
