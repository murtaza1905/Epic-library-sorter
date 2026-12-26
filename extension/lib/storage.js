/*
 * Epic Kütüphane Ayırıcı — what is kept between visits.
 * Everything stays in the browser's own extension storage on this computer.
 */
import { api } from './browser.js';
import { LIBRARY_SCHEMA } from './model.js';

const LIBRARY_KEY = 'library';
const OFFERS_KEY = 'offers';
const DIAGNOSTICS_KEY = 'diagnostics';
const LANGUAGE_KEY = 'language';

export async function loadLibrary() {
  const stored = await api.storage.local.get(LIBRARY_KEY);
  const library = stored?.[LIBRARY_KEY];
  return library?.schema === LIBRARY_SCHEMA && Array.isArray(library.entries) ? library : null;
}

export async function saveLibrary(library) {
  await api.storage.local.set({ [LIBRARY_KEY]: library });
}

/** Catalogue details from earlier refreshes, keyed by offer id. */
export async function loadOffers() {
  const stored = await api.storage.local.get(OFFERS_KEY);
  const offers = stored?.[OFFERS_KEY];
  return offers && typeof offers === 'object' ? offers : {};
}

export async function saveOffers(offers) {
  await api.storage.local.set({ [OFFERS_KEY]: offers });
}

export async function loadDiagnostics() {
  const stored = await api.storage.local.get(DIAGNOSTICS_KEY);
  return stored?.[DIAGNOSTICS_KEY] ?? null;
}

export async function saveDiagnostics(diagnostics) {
  await api.storage.local.set({ [DIAGNOSTICS_KEY]: diagnostics });
}

/** The language chosen by hand on the page, if one was. */
export async function loadLanguage() {
  const stored = await api.storage.local.get(LANGUAGE_KEY);
  return stored?.[LANGUAGE_KEY] ?? null;
}

export async function saveLanguage(language) {
  await api.storage.local.set({ [LANGUAGE_KEY]: language });
}
