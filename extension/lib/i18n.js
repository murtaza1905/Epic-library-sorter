/*
 * Epic Kütüphane Ayırıcı — which language the page speaks.
 *
 * Turkish or English. The page starts in the browser's language, which
 * means English for every browser that is not Turkish, and can be switched
 * by hand.
 */
import { api } from './browser.js';
import { useFormats } from './format.js';
import { useTexts } from './strings.js';

export const LANGUAGES = ['tr', 'en'];

/** What each language calls itself: the label of the button that leads to it. */
export const LANGUAGE_NAMES = { tr: 'Türkçe', en: 'English' };

const FALLBACK_LANGUAGE = 'en';

// English as most of the world writes it, day before month, for readers
// whose browser does not name a kind of English.
const FALLBACK_ENGLISH = 'en-GB';

/** The page's language for a browser that speaks `tag` (`tr-TR`, `en-GB`, `de`…). */
export function languageFor(tag) {
  return /^tr(-|_|$)/i.test(String(tag ?? '')) ? 'tr' : FALLBACK_LANGUAGE;
}

/** The language the browser itself is shown in. */
export function browserLanguage() {
  let tag = '';
  try {
    tag = api?.i18n?.getUILanguage?.() ?? '';
  } catch {
    // Not available here; the language the browser asks pages for will do.
  }
  return languageFor(tag || globalThis.navigator?.language);
}

function isKnownLocale(tag) {
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([tag]).length > 0;
  } catch {
    return false;
  }
}

/**
 * The conventions dates and amounts follow in a language. English follows
 * the reader's own kind of English when the browser names one.
 *
 * @param {string} language  'tr' or 'en'
 * @param {readonly string[]} browserTags  the browser's languages, best first
 */
export function localeFor(language, browserTags = globalThis.navigator?.languages ?? []) {
  if (language === 'tr') return 'tr-TR';
  const english = [...browserTags].find(
    (tag) => /^en(-|$)/i.test(String(tag)) && isKnownLocale(tag)
  );
  return english ?? FALLBACK_ENGLISH;
}

/**
 * Makes `language` the one the page's words, dates and amounts are written
 * in. Returns the language now in use.
 */
export function useLanguage(language) {
  const chosen = LANGUAGES.includes(language) ? language : FALLBACK_LANGUAGE;
  useTexts(chosen);
  useFormats(chosen, localeFor(chosen));
  return chosen;
}
