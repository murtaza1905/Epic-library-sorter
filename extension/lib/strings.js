/*
 * Epic Kütüphane Ayırıcı — every sentence the page builds at run time.
 * Fixed labels live in library.html.
 */
import { formatCount } from './format.js';

export const TEXT = {
  untitled: 'Adsız oyun',

  // `unit` is what one card of the group is called.
  groups: {
    paid: {
      label: 'Satın aldıklarım',
      note: 'Satın aldığın oyunlar: tam fiyata, indirimde, kuponla ya da ödül bakiyesiyle.',
      unit: 'oyun',
    },
    gift: {
      label: 'Epic’in bedava verdikleri',
      note: 'Epic’in ücretsiz dağıttığı, mağazada ücretli olan oyunlar.',
      unit: 'oyun',
    },
    free: {
      label: 'Zaten ücretsiz olanlar',
      note: 'Herkese her zaman ücretsiz olan oyunlar.',
      unit: 'oyun',
    },
    addon: {
      label: 'Satın aldığım eklentiler',
      note: 'Satın aldığın eklentiler: DLC’ler, yükseltmeler, oyun içi para ve paketler. Bedava aldığın eklentiler burada yer almaz.',
      unit: 'eklenti',
    },
  },

  tabLabel: (label, count, unit) => `${label}: ${formatCount(count)} ${unit}`,

  // The table of games by the month they were acquired in.
  summary: {
    open: 'Aylık özet',
    back: 'Oyunlara dön',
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
    group: (unit) => `Bu grupta ${unit} yok.`,
    search: (query, unit) => `Bu grupta “${query}” ile eşleşen ${unit} yok.`,
  },

  refresh: {
    idle: 'Güncelle',
    busy: 'Güncelleniyor…',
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

  footer: {
    synced: (dateTime) => `Son güncelleme: ${dateTime}`,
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
