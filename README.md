# QuranTrack

Camide okunan Kur'an'ı dinler, okunan yeri bütün mushaf içinde kendiliğinden bulur ve kelime kelime takip eder. Arapça metni Türkçe mealiyle gösterir. Ses cihazda işlenir, hiçbir yere gönderilmez. İlk açılıştan sonra internet gerekmez.

## Çalıştırma

```sh
node tools/serve.mjs      # http://localhost:8000
```

Kurulum ya da derleme gerekmez; depo olduğu gibi herhangi bir statik sunucuda (ör. GitHub Pages) çalışır. Telefonda mikrofon için adresin `https` olması gerekir. İlk açılışta yaklaşık 45 MB iner.

Ses kaynakları: mikrofon, ses/video dosyası ve (bilgisayarda) başka bir tarayıcı sekmesinin sesi, örneğin YouTube.

## Nasıl çalışıyor

Önceki sürüm sesi önce yazıya çeviriyor, sonra yazıyı Kur'an'da arıyordu. Yankılı ve makamlı okuyuşta yazı bozulunca yer de kayboluyordu. Bu sürümde arada yazı yok:

1. `engine/acoustic.js`: küçük bir akış modeli her 40 ms için hangi sesin (45 ses birimi) duyulduğunun olasılıklarını verir.
2. `engine/graph.js`: bütün Kur'an, vakıf ve ibtida okunuşlarıyla birlikte yaklaşık 519 bin seslik bir zincire çevrilir. Eûzü, besmele, tekbir, sadakallah gibi sözler ayrıca tanınır.
3. `engine/tracker.c` (WebAssembly): her karede bu zincirdeki **bütün** yerlerin olasılığını günceller. Yanlış duyulan bir ses doğru yerin olasılığını biraz düşürür, onu kaybettirmez. Tekrar, geri dönüş, atlama ve başka sureye geçiş aynı hesabın içindedir.
4. `engine/follower.js`: olasılıkları ekranda okunabilecek kadar kararlı bir konuma çevirir.

## Ölçüm

Altı Çamlıca Camii tilaveti (YouTube, toplam 48 dakika). Doğru cevaplar, uygulamanın kullanmadığı daha büyük bir modelin (Tilawa w2v-BERT 2.0) bilinen ayetlere hizalanmasıyla çıkarıldı; elle işaretlenmedi. Tilavet süresince saniyede iki kez ekrandaki yer karşılaştırıldı, 3 saniyeye kadar gecikme hata sayılmadı.

| Tilavet | Ayet doğru: önceki v5.7 | v5.7, elle sıfırlanarak | Bu sürüm | Kelime (±1) doğru: v5.7 sıfırlanarak | Bu sürüm |
| --- | ---: | ---: | ---: | ---: | ---: |
| Âl-i İmrân 190-195 (`AI9oc2SUVUg`) | %75 | %78 | %93 | %60 | %88 |
| Fussilet 30-36 (`11NfXdkkWps`) | %0 | %55 | %88 | %49 | %90 |
| Bakara 285-286, A'lâ (`T_EFRArJ-Y8`) | %57 | %86 | %97 | %45 | %94 |
| Haşr 21-24 (`8BgNyHRfLYg`) | %85 | %85 | %89 | %73 | %86 |
| Furkân 61-71 (`LGr35vjMlog`) | %0 | %95 | %99 | %89 | %99 |
| Hac 34-38 (`Pm7KYHJP8RE`) | %0 | %85 | %93 | %76 | %93 |
| **Toplam** | **%33** | **%82** | **%94** | **%66** | **%92** |

Önceki sürüm üç kayıtta baştaki eûzüyü Nahl 98 sanıp orada kilitleniyordu. "Elle sıfırlanarak" sütunu, 20 saniye eşleşme olmayınca kullanıcının "Başka bir bölüm bul" düğmesine bastığını varsayar.

- Ayarlar ilk üç kayıtta yapıldı. Son üçü ayar için kullanılmadı, yalnızca Hac kaydındaki konuşma bölümü yanlış alarm denetiminde kullanıldı.
- Ortadan dinlemeye başlama: 40 denemenin 39'unda yer bulundu, hiçbirinde yanlış yer gösterilmedi. Süre çoğunlukla 3-20 saniye, ağır okuyuşta 40 saniyeye kadar.
- Yapay yankı ve gürültü eklenince Furkân kaydı %98'de kaldı. Zaten çok yankılı olan Fussilet kaydı ise %14'e düştü: çok ağır yankı hâlâ zayıf nokta.
- Gerçek bir telefonla camide henüz denenmedi.

Aynı sözlerle başlayan ayetlerde (Fussilet 30 ve Ahkâf 13 gibi) yer ancak ayrıldıkları kelimede kesinleşir; o ana kadar iki olasılık birlikte gösterilir.

## Geliştirme

```sh
npm install
npm test
node tools/decode.mjs kayit.m4a kayit.f32   # ses birimi olasılıkları
node tools/follow.mjs kayit.f32 4           # takipçinin 4 saniyede bir gördüğü
sh tools/build-wasm.sh                      # engine/tracker.c değişince
```

Yayımlanan bir değişiklikte `sw.js` içindeki `VERSION` artırılmalıdır.

Takip bir okuma yardımıdır; tilavetin doğruluğunu değerlendirmez. Kaynaklar ve lisanslar: [NOTICE.md](NOTICE.md).
