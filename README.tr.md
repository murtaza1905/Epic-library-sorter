# Epic Kütüphane Ayırıcı

[English](README.md) | **Türkçe**

Epic Games Store kütüphanendeki oyunları üç gruba ayıran tarayıcı eklentisi:

- **Satın aldıklarım**: satın aldığın oyunlar (tam fiyata, indirimde, kuponla ya da ödül bakiyesiyle)
- **Epic'in bedava verdikleri**: mağazada ücretli olduğu hâlde Epic'in ücretsiz dağıttığı oyunlar
- **Zaten ücretsiz olanlar**: herkese her zaman ücretsiz olan oyunlar

Satın aldığın oyun eklentileri (DLC, yükseltme, oyun içi para ve paketler) oyunlara karışmaz; **Satın aldığım eklentiler** adlı ayrı bir sekmede listelenir.

Epic'in kendi kütüphanesinde bu ayrım yok. Eklenti, hesabının satın alma geçmişini okuyup her oyunu sipariş kaydındaki fiyata ve indirime göre yerleştirir; sonucu kapak görselli, aranabilir bir sayfada gösterir.

![Eklentinin sayfası: sekmeler ve kapak görselleri](docs/ekran-goruntusu.png)

*Ekran görüntüsündeki oyunlar örnek veridir.*

Chrome ve Edge'de çalışır, Firefox'a da yüklenebilir. Açık kaynaktır (MIT). Epic Games ile bağlantılı değildir.

**Durum:** 1.5.0. Gruplama kuralları gerçek bir hesabın sipariş kayıtlarıyla doğrulandı; eklentinin kendisi Chrome'da, Epic'i taklit eden bir sunucuya karşı uçtan uca test edildi. Hesabında bir sorun görürsen hata kaydı (issue) aç.

## Kurulum

### Chrome ve Edge

1. Bu depoyu indir (**Code → Download ZIP**) ve zip dosyasını aç. Klasörü kalıcı bir yere koy: eklenti bu klasörden çalışır, klasörü taşır ya da silersen eklenti de gider.
2. Adres çubuğuna `chrome://extensions` yaz (Edge'de `edge://extensions`).
3. **Geliştirici modu**nu (Developer mode) aç.
4. **Paketlenmemiş öğe yükle** (Load unpacked) düğmesine bas ve bu deponun içindeki `extension` klasörünü seç.
5. Araç çubuğundaki yapboz simgesine basıp eklentiyi sabitle.

Chrome, geliştirici modunda yüklenen eklentiler için açılışta bir uyarı gösterebilir; eklenti çalışmaya devam eder.

### Yeni sürüme geçme (Chrome ve Edge)

1. `chrome://extensions` sayfasında eklentinin kartındaki **Kaldır** düğmesine bas.
2. Eski klasörü sil, yeni sürümün zip dosyasını aç.
3. **Paketlenmemiş öğe yükle** düğmesine bas ve yeni klasörün içindeki `extension` klasörünü seç.
4. Eklentinin sayfasını açıp **Kütüphaneyi oku** düğmesine bas.

### Firefox

1. Adres çubuğuna `about:debugging#/runtime/this-firefox` yaz.
2. **Geçici eklenti yükle** (Load Temporary Add-on) düğmesine bas ve `extension/manifest.json` dosyasını seç.

Firefox bu yolla yüklenen eklentiyi kapanırken kaldırır. Kalıcı kurulum için eklentinin Mozilla tarafından imzalanması gerekir; bunun için gereken kimlik `manifest.json` içinde hazırdır.

Eklenti Firefox'ta henüz çalıştırılarak denenmedi; Mozilla'nın denetim aracından (`web-ext lint`) hatasız geçtiği doğrulandı.

## Kullanım

1. Araç çubuğundaki eklenti simgesine bas. Eklentinin sayfası açılır.
2. **Kütüphaneyi oku** düğmesine bas. Epic'e bu tarayıcıda giriş yapmadıysan Epic'in giriş sayfası açılır; giriş yapınca okuma kendiliğinden sürer.
3. Sekmelerle gruplar arasında geç, **Oyun ara** kutusuyla ara.
4. Yeni oyun aldığında **Güncelle** düğmesine bas.

Okuma, sipariş sayısına göre bir dakika kadar sürebilir.

İmleci bir kartın üzerinde tutunca alınma tarihi, satın alınan oyun ve eklentilerde ödenen tutar da görünür (indirim, kupon ve ödül bakiyesi düşülmüş hâliyle).

**Aylık özet** düğmesi, oyunları alındıkları aya göre döken bir tablo açar: her ay kaç oyun satın alındığı, kaçını Epic'in bedava verdiği, kaçının zaten ücretsiz olduğu ve o ay satın alınan oyunlara ödenen tutar. Tablo yalnızca oyunları kapsar, eklentiler dahil değildir; hiç oyun alınmayan aylar tabloda yer almaz. **Oyunlara dön** düğmesi oyun listesine geri götürür.

Karta tıklayınca oyunun sayfası Epic Games Launcher'da açılır (Windows ve macOS). Tarayıcı, uygulamayı açmadan önce onay sorar. Epic'in Launcher yayımlamadığı sistemlerde (Linux gibi) mağazanın web sayfası açılır.

Sayfa tarayıcının diliyle açılır: Türkçe tarayıcıda Türkçe, diğerlerinde İngilizce. Sağ üstteki bağlantı (**English** / **Türkçe**) iki dil arasında geçer; seçim hatırlanır.

## Gruplar nasıl belirlenir

Epic, sipariş kaydında her ürünün ödenen tutarını değil **liste fiyatını** tutar; indirimleri ise siparişin yanına ayrıca yazar. Bedava dağıtılan bir oyunun kaydında fiyat sıfır değildir: fiyatın tamamı kadar bir mağaza indirimi vardır. Eklenti bu yüzden fiyata değil, fiyattan mağaza indirimi düşülünce geriye ödenecek bir şey kalıp kalmadığına bakar.

| Grup | Kural |
| --- | --- |
| Satın aldıklarım | Ürünün fiyatı var ve mağaza indirimi düşülünce siparişte ödenecek bir tutar kalıyor. Bu tutarın kartla, kuponla ya da ödül bakiyesiyle ödenmesi fark etmez. |
| Epic'in bedava verdikleri | Ürünün fiyatı var ve mağaza indirimi siparişin tamamını karşılıyor. Alındığı sırada fiyatı sıfır olup bugün mağazada ücretli satılan oyunlar da buradadır. |
| Zaten ücretsiz olanlar | Alındığı sırada fiyatı sıfır; mağazadaki normal fiyatı da sıfır ya da bilinmiyor. |
| Satın aldığım eklentiler | Oyun değil oyun eklentisi olan (DLC, yükseltme, oyun içi para ve paketler, müzik albümü gibi ekstralar) ve en az bir kez satın alınmış ürünler. Birden çok kez alınan ürün tek kart olarak görünür; kaç kez alındığı ve toplam ödenen tutar kartın üzerine gelince yazar. |

Listeye girmeyenler:

- Para ödemeden alınan oyun eklentileri (bedava dağıtılan ya da zaten ücretsiz olanlar)
- Demolar ve oyun olmayan uygulamalar
- İade edilen alımlar (iadeden sonra yeniden alınan ya da bedava verilen oyun son durumuna göre listelenir)
- Unreal Engine pazaryerinden alınan içerikler
- Başkasına hediye olarak alınan oyunlar

Mağazanın artık listelemediği bir kayıt oyun sayılır ve sipariş kaydına göre yerleştirilir. Üç durumda oyun değil oyun eklentisi sayılır: birden çok kez satın alınmışsa (oyun içi para gibi), mağazanın listelediği başka adlı bir oyunla aynı ad alanındaysa (o oyunun içeriğidir) ya da Fortnite içi alımsa. Unreal Engine içeriği hiçbir gruba girmez.

## Bilinen sınırlar

- Eklenti, Epic'in belgelenmemiş iki adresini kullanır. Epic bunları değiştirirse eklentinin güncellenmesi gerekir.
- Eklenti yalnızca satın alma geçmişini okur. Epic, kodla eklenenleri ("Kod kullanımları") ve hediye gelenleri ("Hediyeler") ayrı listelerde tutar; bunlar görünmez.
- Satın alma kaydı olmadan kütüphaneye giren oyunlar da görünmez. Örnek: bedava bir oyun eklentisi (DLC) alınırken kendiliğinden eklenen ücretsiz bir oyun.
- Bir oyuna "yükseltme" (upgrade) satın alarak sahip olduysan Epic bu alımı oyun eklentisi olarak kaydeder. Oyun "Satın aldıklarım"da değil, yükseltme "Satın aldığım eklentiler"de görünür.
- Epic indirimi ürün başına değil sipariş başına kaydeder. Tek siparişte birden çok ürün alındıysa ve ödenecek bir tutar kaldıysa o siparişteki fiyatlı her oyun satın alınmış sayılır: bedava dağıtılan bir oyunu ücretli ürünlerle aynı sepette aldıysan o da "Satın aldıklarım"da görünür. Böyle siparişlerde, indirim uygulanmışsa oyunun kartında ödenen tutar gösterilmez.
- Alındığı sırada fiyatı sıfır olan bir oyun sonradan mağazadan kaldırıldıysa bugünkü fiyatı öğrenilemez; oyun "Zaten ücretsiz olanlar"da görünür.
- Aylık özetteki tutar, indirimli bir sepette başka ürünlerle birlikte alınan oyunlarda bir hesaptır: Epic böyle siparişlerde yalnızca toplamı kaydeder, eklenti oyunun payını liste fiyatına oranlayarak bulur. Sepetteki ürünlerin hepsi satın alınmış oyunsa ayın toplamı yine kesindir; değilse tutarın başında "≈" işareti görünür.
- Paket (bundle) alımları tek kayıt olarak görünür; paketin içindeki oyunlar ayrı ayrı listelenmez ve aramada çıkmaz.
- Windows ve macOS'ta kartlar Epic Games Launcher'da açılır. Launcher kurulu değilse tıklama bir şey yapmaz.
- Eklenti, Epic'in kendi başlatıcısında (launcher) hiçbir şeyi değiştirmez; ayrım yalnızca eklentinin sayfasında görünür.
- Gruplama kuralları tek bir hesapla doğrulandı; bu hesabın siparişleri Türk lirasıyla. Başka bölgelerde siparişler farklı kaydediliyor olabilir (örneğin verginin yazılışı); bir grup yanlış görünürse hata kaydı aç.

## Gizlilik ve izinler

- Eklenti, tarayıcıda zaten açık olan Epic oturumunu kullanır. Şifreni görmez ve istemez.
- Hesabında hiçbir şeyi değiştirmez; yalnızca okur.
- Okuduklarını tarayıcının eklenti deposunda, bu bilgisayarda saklar; başka bir sunucuya göndermez. İzleme ya da istatistik kodu yoktur.
- Yalnızca şu adreslerle konuşur:
  - `accounts.epicgames.com`: satın alma geçmişi
  - `store.epicgames.com`: oyunların adı, türü, normal fiyatı ve kapak görseli adresi
  - Kapak görselleri, Epic kataloğunun verdiği adreslerden yüklenir.

İstediği izinler:

| İzin | Neden |
| --- | --- |
| `epicgames.com` sitelerine erişim | Satın alma geçmişini ve oyun bilgilerini okumak için. Epic bu adresleri alt alan adları arasında taşıdığı için tek tek değil, hepsi istenir. |
| `storage` | Listeyi bu bilgisayarda saklamak için. |
| `scripting` | Epic doğrudan gelen isteği reddederse aynı isteği açık bir Epic sekmesinden yapmak için. |

## Sorun giderme

**"Epic'e giriş yapılmadı"**: Aynı tarayıcıda Epic Games hesabına giriş yap, sonra **Yeniden dene** düğmesine bas.

**"Epic sitelerine erişim izni yok"**: **Yeniden dene** düğmesine bas ve tarayıcının sorduğu izni onayla.

**"Satın alma geçmişi okunamadı"**: Epic'e giriş yaptığından ve internet bağlantının çalıştığından emin olup yeniden dene. Sorun sürerse **Tanılama dosyası indir** bağlantısıyla dosyayı indir ve bir hata kaydı (issue) açıp ekle.

**Kapak görselleri eksik ya da mağaza bilgisi uyarısı çıkıyor**: `store.epicgames.com` adresini bir kez açıp sayfanın yüklenmesini bekle, sonra **Güncelle** düğmesine bas.

**Bir oyun yanlış grupta**: Oyunun adını ve hangi grupta olması gerektiğini yazarak bir hata kaydı aç; tanılama dosyasını da ekle.

Tanılama dosyası son güncellemenin nasıl geçtiğini anlatır: hangi yolun çalıştığını, kaç kayıt okunduğunu ve Epic'in gönderdiği alan adlarını. İçinde oyun adı, sipariş numarası, tutar ya da hesap bilgisi yoktur.

## Sürüm notları

**1.5.0**

- Eklentinin sayfası artık Türkçenin yanında İngilizce de kullanılabiliyor. Sayfa tarayıcının diliyle açılır; sağ üstteki bağlantıyla dil değiştirilir.
- İngilizce README.

**1.4.0**

- Yeni görünüm: "Aylık özet". Oyunların alındıkları aya göre sayısı ve satın alınanlara ödenen tutar.

**1.3.0**

- Karta tıklayınca oyunun sayfası web sitesinde değil, Epic Games Launcher'da açılır (Windows ve macOS).

**1.2.0**

- Yeni sekme: "Satın aldığım eklentiler". Para ödenerek alınan oyun eklentileri (DLC, yükseltme, oyun içi paketler) burada listelenir.

**1.1.0**

- Gruplama düzeltildi. 1.0.0, sipariş kaydındaki liste fiyatını ödenen tutar sandığı için bedava dağıtılan oyunları "Satın aldıklarım"da gösteriyordu. Ayrım artık fiyat ile mağaza indiriminin farkına göre yapılıyor.
- Ödenen tutar; indirim, kupon ve ödül bakiyesi düşülmüş hâliyle gösteriliyor.
- Unreal Engine pazaryeri siparişleri ve başkasına hediye alınan oyunlar listeye girmiyor.

**1.0.0**

- İlk sürüm.

## Geliştirme

Derleme adımı ve bağımlılık yoktur; `extension` klasörü olduğu gibi yüklenir.

```
extension/
  manifest.json
  _locales/   eklentinin açıklaması, Türkçe ve İngilizce
  popup/      araç çubuğu düğmesi: kütüphane sayfasını açar
  library/    kütüphane sayfası (HTML, CSS, JS)
  lib/
    epic-client.js   Epic'e yapılan istekler (sayfada ve Epic sekmesinde aynı dosya)
    collector.js     Epic sekmesinde çalışan parça
    tab-runner.js    Epic sekmesini açar, giriş akışını bekler, işi çalıştırır
    sync.js          bir güncellemenin tamamı
    model.js         siparişlerden grupları çıkaran saf mantık
    strings.js       sayfadaki bütün metinler, Türkçe ve İngilizce
    i18n.js          sayfanın hangi dilde konuşacağı
    storage.js, format.js, diagnostics.js, browser.js
tests/        birim testleri
```

Testler Node.js 20 ya da üstüyle çalışır:

```
cd epic-kutuphane-ayirici
npm test
```

## Lisans

[MIT](LICENSE)

Bu proje Epic Games tarafından geliştirilmemiş, desteklenmemiş ya da onaylanmamıştır. "Epic Games" ve "Epic Games Store" adları sahiplerine aittir.
