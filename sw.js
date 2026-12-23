// Drzi stranku v telefone, aby fungovala aj bez signalu.
const CACHE = 'sachove-ulohy-1798037386';
// './index.html' tu od 17.12.2026 NIE JE: Cloudflare Pages ho presmeruje (308) na './'
// a presmerovanu odpoved Chrome pri otvoreni appky odmietne (ERR_FAILED v nainstalovanej
// appke, ktora sa spustala z ./index.html). Stranka je ulozena pod './'.
const SUBORY = ['./', './manifest.webmanifest',
                './ikona-192.png', './ikona-512.png'];
// Motor ma VLASTNU cache pomenovanu podla obsahu svojich suborov (od 8.10.2026, Stockfish 19
// ma 1,8 MB): CACHE sa meni s kazdou generaciou a motor by sa inak stahoval po kazdom
// nasadeni odznova. Novy motor = nove meno, stara cache sa pri aktivacii zmaze.
const CACHE_MOTORA = 'sachove-motor-aeecb1f';
// otvorenia.json (30.11.2026) - vopred vypocitane hodnotenia, patria k motoru; meno cache
// sa pocita aj z neho, takze novy subor otvoreni sa stiahne
const MOTOR = ['./stockfish.js', './stockfish.wasm', './otvorenia.json'];
const jeMotor = (url) => MOTOR.some((m) => url.endsWith(m.slice(1)));
// Koncovky (Trénovať koncovky, 11.12.2026, ~1 MB) - vlastna cache podla obsahu suboru ako
// motor: nestahuju sa po kazdom nasadeni, len ked sa vyber zmeni.
const CACHE_KONCOVIEK = 'sachove-koncovky-c813091';
const KONCOVKY = './koncovky.json';
const jeKoncovky = (url) => url.endsWith(KONCOVKY.slice(1));
// Ulohy po pasmach (ulohy-1400.json, 8.11.2026) si uklada STRANKA do vlastnej pamate
// (viď stahovanie uloh v index.html) - service worker ich necha tak. Keby ich ukladal do
// CACHE, mal by telefon po kazdom nasadeni dalsiu kopiu ~50 MB. Pri aktivacii sa ich pamat
// nemaze.
const CACHE_ULOH = 'sachove-ulohy-pasma';
const jeUloha = (url) => /\/ulohy-\d{4}\.json$/.test(url);

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    caches.open(CACHE).then((c) => c.addAll(SUBORY)),
    caches.open(CACHE_MOTORA).then((c) => Promise.all(MOTOR.map((u) =>
      c.match(u).then((z) => z || c.add(u))))),
    caches.open(CACHE_KONCOVIEK).then((c) => c.match(KONCOVKY).then((z) => z || c.add(KONCOVKY))),
  ]));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((mena) =>
    Promise.all(mena.filter((m) => m !== CACHE && m !== CACHE_MOTORA && m !== CACHE_ULOH
                                   && m !== CACHE_KONCOVIEK)
                    .map((m) => caches.delete(m)))));
  self.clients.claim();
});

// Do pamate ide LEN uspesna odpoved (17.10.2026). Kym sa ukladalo cokolvek, ulozila sa aj
// 404 z GitHubu, ked sa stranka otvorila pred dokoncenim nasadenia - a motor ide "najprv
// z pamate", takze by ju podaval natrvalo (testovaci build v /test/ hlasil "Stockfish
// neodpovedal.", appka fungovala). Pri ostatnych suboroch by 404 prepisala dobru kopiu.
const ulozit = (odpoved) => odpoved.ok && odpoved.status !== 206;
// Presmerovanu odpoved (redirected) Chrome pri navigacii odmietne - "Tento web je
// nedostupny", ERR_FAILED (17.12.2026: appka nainstalovana s start_url ./index.html na
// Cloudflare Pages, ktore /index.html presmeruje na /). Preto sa z nej spravi cista kopia
// s tym istym obsahom.
const cista = (odpoved) => !odpoved.redirected ? odpoved : odpoved.blob().then((telo) =>
  new Response(telo, { status: odpoved.status, statusText: odpoved.statusText, headers: odpoved.headers }));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // poziadavky na ine adresy (krok 11c1, 20.12.2026) - nechat prehliadacu, nase nie su
  if (new URL(e.request.url).origin !== location.origin) return;
  if (jeUloha(new URL(e.request.url).pathname)) return;     // ulohy si uklada stranka
  // motor a koncovky: najprv z pamate - ich cache sa meni len s ich obsahom
  const cesta = new URL(e.request.url).pathname;
  if (jeMotor(cesta) || jeKoncovky(cesta)) {
    e.respondWith(caches.open(jeMotor(cesta) ? CACHE_MOTORA : CACHE_KONCOVIEK).then((c) => c.match(e.request).then((z) =>
      z || fetch(e.request).then((odpoved) => {
        if (ulozit(odpoved)) c.put(e.request, odpoved.clone());
        return odpoved;
      }))));
    return;
  }
  // najprv skusime siet, aby si dostal novsiu verziu; ked nie je, ideme z pamate.
  // Stranku (navigaciu) vzdy overit na serveri (13.12.2026): GitHub Pages posiela
  // max-age=600, takze holy fetch vratil do 10 minut po nasadeni staru kopiu z HTTP pamate
  // prehliadaca a nova verzia sa neukazala ani po obnoveni. 'no-cache' = podmieneny dopyt,
  // pri nezmenenom subore odpoved 304 bez obsahu.
  const nav = e.request.mode === 'navigate';
  e.respondWith(
    (nav ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(e.request))
      .then(cista)
      .then((odpoved) => {
        if (ulozit(odpoved)) {
          const kopia = odpoved.clone();
          caches.open(CACHE).then((c) => c.put(e.request, kopia));
        }
        return odpoved;
      })
      .catch(() => caches.match(e.request).then((z) => z || caches.match('./')).then((z) => z && cista(z)))
  );
});
