/*
 * Epic Kütüphane Ayırıcı — every word the page shows, in Turkish and in
 * English. Both languages have the same entries; `TEXT` is the set in use.
 */
import { formatCount } from './format.js';

/* Turkish ---------------------------------------------------------------- */

// What one card of a group is called. Turkish nouns stay singular after a
// number.
const UNIT_TR = { paid: 'oyun', gift: 'oyun', free: 'oyun', addon: 'eklenti' };

const TR = {
  untitled: 'Adsız oyun',
  search: 'Oyun ara',
  groupsLabel: 'Gruplar',

  groups: {
    paid: {
      label: 'Satın aldıklarım',
      note: 'Satın aldığın oyunlar: tam fiyata, indirimde, kuponla ya da ödül bakiyesiyle.',
    },
    gift: {
      label: 'Epic’in bedava verdikleri',
      note: 'Epic’in ücretsiz dağıttığı, mağazada ücretli olan oyunlar.',
    },
    free: {
      label: 'Zaten ücretsiz olanlar',
      note: 'Herkese her zaman ücretsiz olan oyunlar.',
    },
    addon: {
      label: 'Satın aldığım eklentiler',
      note: 'Satın aldığın eklentiler: DLC’ler, yükseltmeler, oyun içi para ve paketler. Bedava aldığın eklentiler burada yer almaz.',
    },
  },

  tabLabel: (group, count) => `${TR.groups[group].label}: ${formatCount(count)} ${UNIT_TR[group]}`,

  // The table of games by the month they were acquired in.
  summary: {
    open: 'Aylık özet',
    back: 'Oyunlara dön',
    note: 'Oyunların, alındıkları aya göre dökümü. Ödenen tutar yalnızca satın aldığın oyunları kapsar; eklentiler dahil değildir.',
    month: 'Ay',
    money: 'Ödenen tutar',
    total: 'Toplam',
    undated: 'Tarihi bilinmeyen',
    undatedShort: 'Tarihsiz',
    // Shown in a cell that holds nothing.
    none: '–',
    marks: { approximate: '≈', unknown: '+' },
    footnotes: {
      approximate:
        '≈ Yaklaşık tutar. Bu ayda başka ürünlerle tek siparişte alınmış bir oyun var. Epic böyle siparişlerde yalnızca toplamı kaydeder; oyunun payı liste fiyatına oranlanarak hesaplandı.',
      unknown: '+ Bu ayda tutarı bilinmeyen bir satın alma var; tutara dahil değil.',
    },
  },

  empty: {
    group: (group) => `Bu grupta ${UNIT_TR[group]} yok.`,
    search: (group, query) => `Bu grupta “${query}” ile eşleşen ${UNIT_TR[group]} yok.`,
  },

  refresh: {
    idle: 'Güncelle',
    busy: 'Güncelleniyor…',
  },

  welcome: {
    title: 'Kütüphane henüz okunmadı',
    about:
      'Bu tarayıcıda Epic Games hesabına giriş yaptıysan başlayabilirsin. Satın alma geçmişin okunur ve oyunların üç gruba ayrılır: satın aldıkların, Epic’in bedava verdikleri ve zaten ücretsiz olanlar. Satın aldığın eklentiler ayrı bir sekmede gösterilir.',
    privacy:
      'Giriş yapmadıysan Epic’in kendi giriş sayfası açılır. Şifren bu eklentiye hiçbir zaman ulaşmaz; okunan bilgiler bu bilgisayarda kalır.',
    start: 'Kütüphaneyi oku',
  },

  progress: {
    orders: (count, total) => {
      if (total) {
        return `Satın alma geçmişi okunuyor: ${formatCount(count)} / ${formatCount(total)} sipariş`;
      }
      return count > 0
        ? `Satın alma geçmişi okunuyor: ${formatCount(count)} sipariş`
        : 'Satın alma geçmişi okunuyor';
    },
    signIn:
      'Epic’e giriş bekleniyor. Açılan sekmede giriş yap; giriş tamamlanınca okuma kendiliğinden sürer.',
    offers: (done, total) =>
      `Oyun bilgileri alınıyor: ${formatCount(done)} / ${formatCount(total)}`,
    grouping: 'Oyunlar gruplanıyor',
  },

  alerts: {
    retry: 'Yeniden dene',
    signInLink: 'Epic’e giriş yap',
    signIn: {
      title: 'Epic’e giriş yapılmadı',
      body: 'Satın alma geçmişini okumak için bu tarayıcıda Epic Games hesabına giriş yapmış olman gerekir. Giriş yaptıktan sonra yeniden dene.',
    },
    failed: {
      title: 'Satın alma geçmişi okunamadı',
      body: 'Epic beklenen yanıtı vermedi. Bu tarayıcıda Epic Games hesabına giriş yaptığından ve internet bağlantının çalıştığından emin olup yeniden dene. Sorun sürerse tanılama dosyasını indirip paylaş.',
    },
    permission: {
      title: 'Epic sitelerine erişim izni yok',
      body: 'Eklentinin satın alma geçmişini okuyabilmesi için epicgames.com adreslerine erişim izni gerekir. Yeniden deneyip tarayıcının sorduğu izni onayla.',
    },
  },

  notices: {
    catalogIncomplete:
      'Mağaza bilgilerinin bir kısmı alınamadı. Bazı kapak görselleri eksik; eklentiler (DLC) ve zaten ücretsiz oyunlar tam ayrılamamış olabilir. Daha sonra yeniden güncelle.',
    noPrices:
      'Mağaza fiyat bilgisi alınamadı. Alındığı sırada ücretsiz olup bugün ücretli satılan bazı oyunlar, zaten ücretsiz olanlar arasında görünebilir.',
    unknownAmount: (count) =>
      `${formatCount(count)} kaydın fiyat bilgisi okunamadı; bu kayıtlar hiçbir gruba eklenmedi.`,
    notSaved:
      'Liste bu bilgisayara kaydedilemedi; sayfayı kapattıktan sonra yeniden güncellemen gerekir.',
  },

  diagnostics: {
    download: 'Tanılama dosyası indir',
    // Written into the file itself, and the word in the file's name.
    note: 'Bu dosyada oyun adı, sipariş numarası, tutar ya da hesap bilgisi yoktur.',
    fileName: 'tanilama',
  },

  footer: {
    synced: (dateTime) => `Son güncelleme: ${dateTime}`,
    unaffiliated: 'Epic Games ile bağlantılı değildir.',
  },

  tooltip: {
    acquired: (date) => `${date} tarihinde alındı`,
    acquiredPaid: (date, money) => `${date} tarihinde alındı, ${money} ödendi`,
    paid: (money) => `${money} ödendi`,
    acquiredWithBalance: (date) => `${date} tarihinde kupon ya da ödül bakiyesiyle alındı`,
    withBalance: 'Kupon ya da ödül bakiyesiyle alındı',
    // Something bought more than once, such as in-game currency.
    boughtTimes: (count, date, money) =>
      [
        `${formatCount(count)} kez satın alındı`,
        date ? `; ilk alım ${date}` : '',
        money ? `; toplam ${money} ödendi` : '',
      ].join(''),
  },
};

/* English ---------------------------------------------------------------- */

const one = (count) => count === 1;

// What the cards of a group are called, for a given number of them.
const unitEn = (group, count) => {
  if (group === 'addon') return one(count) ? 'add-on' : 'add-ons';
  return one(count) ? 'game' : 'games';
};

const EN = {
  untitled: 'Untitled game',
  search: 'Search games',
  groupsLabel: 'Groups',

  groups: {
    paid: {
      label: 'Games I bought',
      note: 'Games you bought: at full price, on sale, with a coupon or with your rewards balance.',
    },
    gift: {
      label: 'Given away by Epic',
      note: 'Paid games that Epic gave away for free.',
    },
    free: {
      label: 'Always free',
      note: 'Games that are free for everyone, all the time.',
    },
    addon: {
      label: 'Add-ons I bought',
      note: 'Add-ons you bought: DLC, upgrades, in-game currency and packs. Add-ons you got for free are not listed here.',
    },
  },

  tabLabel: (group, count) =>
    `${EN.groups[group].label}: ${formatCount(count)} ${unitEn(group, count)}`,

  summary: {
    open: 'Monthly summary',
    back: 'Back to games',
    note: 'Your games by the month you got them. The amount paid covers only the games you bought; add-ons are not included.',
    month: 'Month',
    money: 'Amount paid',
    total: 'Total',
    undated: 'Date unknown',
    undatedShort: 'No date',
    none: '–',
    marks: { approximate: '≈', unknown: '+' },
    footnotes: {
      approximate:
        '≈ Approximate amount. This month has a game that was bought in one order together with other items. Epic records only the total of such an order; the game’s share was worked out in proportion to list prices.',
      unknown: '+ This month has a purchase whose amount is not known; it is not included in the amount.',
    },
  },

  empty: {
    group: (group) => `No ${unitEn(group, 0)} in this group.`,
    search: (group, query) => `No ${unitEn(group, 0)} in this group match “${query}”.`,
  },

  refresh: {
    idle: 'Refresh',
    busy: 'Refreshing…',
  },

  welcome: {
    title: 'Your library has not been read yet',
    about:
      'If you are signed in to your Epic Games account in this browser, you can start. Your purchase history is read and your games are sorted into three groups: games you bought, games Epic gave away, and games that are always free. Add-ons you bought are shown on a tab of their own.',
    privacy:
      'If you are not signed in, Epic’s own sign-in page opens. Your password never reaches this extension, and what is read stays on this computer.',
    start: 'Read my library',
  },

  progress: {
    orders: (count, total) => {
      if (total) {
        return `Reading purchase history: ${formatCount(count)} of ${formatCount(total)} orders`;
      }
      return count > 0
        ? `Reading purchase history: ${formatCount(count)} ${one(count) ? 'order' : 'orders'}`
        : 'Reading purchase history';
    },
    signIn:
      'Waiting for you to sign in to Epic. Sign in on the tab that opened; reading continues by itself once you are signed in.',
    offers: (done, total) => `Getting game details: ${formatCount(done)} of ${formatCount(total)}`,
    grouping: 'Sorting games into groups',
  },

  alerts: {
    retry: 'Try again',
    signInLink: 'Sign in to Epic',
    signIn: {
      title: 'Not signed in to Epic',
      body: 'To read your purchase history, you need to be signed in to your Epic Games account in this browser. Sign in, then try again.',
    },
    failed: {
      title: 'The purchase history could not be read',
      body: 'Epic did not answer as expected. Make sure you are signed in to your Epic Games account in this browser and that your internet connection works, then try again. If the problem continues, download the diagnostics file and share it.',
    },
    permission: {
      title: 'No permission to access Epic’s sites',
      body: 'To read your purchase history, the extension needs permission to access epicgames.com addresses. Try again and approve the permission the browser asks for.',
    },
  },

  notices: {
    catalogIncomplete:
      'Some store details could not be loaded. Some covers are missing, and add-ons (DLC) and always-free games may not be fully separated. Refresh again later.',
    noPrices:
      'Store prices could not be loaded. Some games that were free when you got them but are sold at a price today may appear among the always-free ones.',
    unknownAmount: (count) =>
      one(count)
        ? 'The price of 1 record could not be read; it was not added to any group.'
        : `The price of ${formatCount(count)} records could not be read; they were not added to any group.`,
    notSaved:
      'The list could not be saved on this computer; you will need to refresh again after closing this page.',
  },

  diagnostics: {
    download: 'Download diagnostics file',
    note: 'This file holds no game titles, order numbers, amounts or account details.',
    fileName: 'diagnostics',
  },

  footer: {
    synced: (dateTime) => `Last refreshed: ${dateTime}`,
    unaffiliated: 'Not affiliated with Epic Games.',
  },

  tooltip: {
    acquired: (date) => `Acquired on ${date}`,
    acquiredPaid: (date, money) => `Bought on ${date} for ${money}`,
    paid: (money) => `Bought for ${money}`,
    acquiredWithBalance: (date) => `Bought on ${date} with a coupon or rewards balance`,
    withBalance: 'Bought with a coupon or rewards balance',
    boughtTimes: (count, date, money) =>
      [
        `Bought ${formatCount(count)} times`,
        date ? `; first on ${date}` : '',
        money ? `; ${money} paid in total` : '',
      ].join(''),
  },
};

/* The set in use --------------------------------------------------------- */

export const TEXTS = { tr: TR, en: EN };

/**
 * The words of the language the page speaks. Importers always see the
 * current set: `useTexts` replaces it, and an import is a live view.
 */
export let TEXT = TR;

export function useTexts(language) {
  TEXT = TEXTS[language] ?? TR;
}
