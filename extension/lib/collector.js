/*
 * Epic Kütüphane Ayırıcı — runs inside an Epic tab.
 *
 * Injected (after epic-client.js) only when Epic refuses requests made from
 * the extension's own page. Here the same requests are made from Epic's own
 * origin, exactly as Epic's pages make them. Nothing is read from the page
 * itself and nothing on it is changed.
 */
(() => {
  'use strict';

  if (globalThis.__ekaCollector) return;
  globalThis.__ekaCollector = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const running = new Map();

  function send(message) {
    try {
      const pending = api.runtime.sendMessage(message);
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch {
      // The library page was closed; there is nobody left to tell.
    }
  }

  async function run(jobId, job) {
    const controller = new AbortController();
    running.set(jobId, controller);
    const onProgress = (progress) => send({ type: 'eka:progress', jobId, progress });

    try {
      let result;
      if (job.kind === 'orders') {
        result = await globalThis.EpicClient.fetchAllOrders({
          locale: job.locale,
          preferOrigin: location.origin,
          onProgress,
          signal: controller.signal,
        });
      } else if (job.kind === 'offers') {
        result = await globalThis.EpicClient.fetchOffers(job.refs, {
          country: job.country,
          onProgress,
          signal: controller.signal,
        });
      } else {
        throw new Error(`Unknown job: ${job.kind}`);
      }
      send({ type: 'eka:done', jobId, ok: true, result });
    } catch (error) {
      send({ type: 'eka:done', jobId, ok: false, error: globalThis.EpicClient.toPlainError(error) });
    } finally {
      running.delete(jobId);
    }
  }

  api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'eka:start') {
      run(message.jobId, message.job);
      sendResponse({ ok: true });
    } else if (message?.type === 'eka:cancel') {
      running.get(message.jobId)?.abort();
      sendResponse({ ok: true });
    }
  });
})();
