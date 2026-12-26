/*
 * Epic Kütüphane Ayırıcı — the toolbar button.
 *
 * The button has nothing to show of its own: it brings the library page to
 * the front if one is open, opens one otherwise, and closes itself. Doing
 * this from a popup keeps the extension free of a background script, so the
 * same files load in Chrome, Edge and Firefox.
 */
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;

  async function openLibrary() {
    let alreadyOpen = false;
    try {
      const reply = await api.runtime.sendMessage({ type: 'eka:focus-library' });
      alreadyOpen = reply?.ok === true;
    } catch {
      // No library page is open to answer.
    }
    if (!alreadyOpen) {
      await api.tabs.create({ url: api.runtime.getURL('library/library.html') });
    }
    window.close();
  }

  openLibrary();
})();
