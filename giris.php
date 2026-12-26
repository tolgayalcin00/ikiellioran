<?php
/* ikiellioran · tanıtım ve giriş sayfası (26 Aralık). index.php, oturum yokken bunu gösterir; doğrudan açılmaz.
   Güncel tahmin ve oran gösterilmez: ekran görüntüleri (tanitim-*.webp) Aralık 2026'da bitmiş maçlardan.
   Görsellerdeki oranlar kayıtlı gerçek oranlar; kaydı olmayan yerde çizgi var. Uydurma oran koyma. */
if (!defined('IKO')) { http_response_code(403); exit; }
?>
<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ikiellioran</title>
<meta name="description" content="Futbol maçları için geçmiş sonuçlardan hesaplanan gol ve sonuç yüzdeleri, iddaa oranlarıyla yan yana.">
<meta name="theme-color" content="#F4F0E8">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="ikiellioran">
<link rel="icon" href="logo.svg?v=7" type="image/svg+xml">
<link rel="icon" href="icon-192.png?v=7" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png?v=7">
<link rel="manifest" href="manifest.webmanifest?v=2">
<script>
(function(){var d=document.documentElement;
try{if(localStorage.getItem("ma-theme")!=="light")d.classList.add("dark")}catch(e){d.classList.add("dark")}
/* bu tarayıcıda kayıtlı oturum varsa form yanıp sönmesin */
try{if(localStorage.getItem("iko-tok")&&!sessionStorage.getItem("iko-gir"))d.classList.add("bek")}catch(e){}})();
</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Roboto+Condensed:wght@400..800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css?v=130">
<style>
body { color: var(--ink); overflow-x: hidden; }
.bek main { visibility: hidden; }
.w { max-width: 1160px; padding: 0 32px; }
.dg { display: inline-flex; align-items: center; justify-content: center; min-height: 46px; padding: 0 22px; border: 1px solid var(--soft); border-radius: 12px; background: none; color: var(--ink); font-size: 16px; font-weight: 700; white-space: nowrap; }
.dg.k { border-color: var(--ink); background: var(--ink); color: var(--bg); }
.gust { display: grid; grid-template-columns: minmax(0, 1fr) 516px; gap: 40px; height: 660px; overflow: hidden; }
.gust .l { padding-top: 104px; }
.gust h1 { margin: 0; font-size: 66px; line-height: 1.03; font-weight: 800; letter-spacing: -.028em; text-wrap: balance; }
.gust p { margin: 22px 0 30px; max-width: 32ch; font-size: 20px; color: var(--mut); }
.gust small { display: block; margin-top: 18px; font-size: 13.5px; color: var(--soft); }
/* --u: telefon görsellerinin ölçüsü; her ekranda aynı düzen, yalnızca boyu değişir */
.gtel { --u: 1px; position: relative; }
.gtel div { position: absolute; width: calc(290 * var(--u)); padding: calc(9 * var(--u)); border-radius: calc(44 * var(--u)); background: #161412; box-shadow: 0 0 0 1px #4a453d, 0 24px 50px -22px rgba(0, 0, 0, .55); }
.gtel img { display: block; width: 100%; height: auto; border-radius: calc(36 * var(--u)); }
.gtel .a { left: calc(1 * var(--u)); top: calc(104 * var(--u)); }
.gtel .b { left: calc(225 * var(--u)); top: calc(28 * var(--u)); }
.gson { padding: 72px 0; border-block: 1px solid var(--line); background: var(--card); }
.gson .w { display: grid; grid-template-columns: 1fr 1fr; gap: 72px; align-items: center; }
.gson img { display: block; width: 100%; max-width: 480px; height: auto; border-radius: 18px; }
.gson .ko, .dark .gson .ac { display: none; }
.dark .gson .ko { display: block; }
.gson h2 { margin: 0; font-size: 40px; line-height: 1.1; font-weight: 800; letter-spacing: -.02em; }
.gson p { margin: 14px 0 0; max-width: 40ch; font-size: 18px; color: var(--mut); }
#gp { width: min(400px, calc(100vw - 32px)); padding: 22px; border: 1px solid var(--line); border-radius: 20px; background: var(--card); color: var(--ink); }
#gp::backdrop { background: rgba(20, 18, 15, .6); }
#gp .bs { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
#gp h2 { margin: 0; font-size: 22px; font-weight: 800; }
#gp .x { width: 44px; height: 44px; margin: -8px -10px -8px 0; padding: 0; border: 0; background: none; color: var(--soft); font-size: 26px; line-height: 1; }
.sek { display: grid; grid-template-columns: 1fr 1fr; margin-bottom: 16px; border-bottom: 1px solid var(--line); }
.sek button { min-height: 44px; padding: 0; border: 0; background: none; color: var(--soft); font-weight: 700; }
.sek button[aria-pressed="true"] { color: var(--ink); box-shadow: inset 0 -2px 0 var(--ink); }
#gp #pform { max-width: none; }
#gp #pform input { border-color: var(--soft); }
#gp .pgo { min-height: 48px; margin-top: 8px; background: var(--ink); color: var(--bg); }
#gp .pgo:disabled { opacity: .6; }
#gp .pnote { margin: 4px 0 0; font-size: 13.5px; color: var(--mut); text-align: left; }
#gp #perr { color: var(--tr); font-weight: 600; }
.dark #gp #perr { color: #ff9d8f; }
@media (max-width: 1079px) {
  .gust { grid-template-columns: minmax(0, 1fr) 50vw; gap: 28px; height: calc(50vw * 660 / 516); min-height: 480px; }
  .gust .l { padding-top: 56px; }
  .gust h1 { font-size: 46px; }
  .gtel { --u: calc(50vw / 516); }
}
@media (max-width: 719px) {
  .w { padding: 0 20px; }
  .gust { grid-template-columns: minmax(0, 1fr); gap: 28px; height: auto; }
  .gust .l { padding-top: 28px; }
  .gust h1 { font-size: 43px; }
  .gust p { margin: 14px 0 20px; font-size: 18px; }
  .gust { min-height: 0; }
  .gtel { --u: calc(min(516px, 100vw - 40px) / 516); width: calc(516 * var(--u)); height: calc(640 * var(--u)); margin: 0 auto; }
  .gtel .a { top: calc(78 * var(--u)); }
  .gtel .b { top: calc(2 * var(--u)); }
  .gson { padding: 40px 0; }
  .gson .w { grid-template-columns: minmax(0, 1fr); gap: 24px; }
  .gson h2 { font-size: 30px; }
}
</style>
</head>
<body>
<header class="bar"><div class="w"><div class="lft"><button class="bulb" id="bulb" type="button" aria-label="Aydınlık / karanlık mod"><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4l1.6 1.6M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6"/></svg><svg class="moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.2 14.6A8.6 8.6 0 0 1 9.4 3.8a.6.6 0 0 0-.8-.7A9.4 9.4 0 1 0 20.9 15.4a.6.6 0 0 0-.7-.8z"/></svg></button><span class="brand"><svg aria-hidden="true" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#1c1c1e"/><circle cx="32" cy="32" r="22.5" fill="none" stroke="#3a3a3e" stroke-width="4"/><path d="M32 9.5a22.5 22.5 0 1 1 -21.4 29.45" fill="none" stroke="#ff8a3d" stroke-width="4" stroke-linecap="round"/><clipPath id="lgbc"><circle cx="32" cy="32" r="13"/></clipPath><circle cx="32" cy="32" r="13" fill="#f4f1ea"/><g clip-path="url(#lgbc)" fill="#1c1c1e"><polygon points="32.00,27.70 36.09,30.67 34.53,35.48 29.47,35.48 27.91,30.67"/><polygon points="32.00,23.80 27.82,20.76 29.41,15.84 34.59,15.84 36.18,20.76"/><polygon points="39.80,29.47 41.40,24.55 46.57,24.55 48.17,29.47 43.98,32.51"/><polygon points="36.82,38.63 41.99,38.63 43.59,43.55 39.41,46.59 35.22,43.55"/><polygon points="27.18,38.63 28.78,43.55 24.59,46.59 20.41,43.55 22.01,38.63"/><polygon points="24.20,29.47 20.02,32.51 15.83,29.47 17.43,24.55 22.60,24.55"/><path d="M32.00 27.70L32.00 23.80M36.18 20.76L41.40 24.55M36.09 30.67L39.80 29.47M43.98 32.51L41.99 38.63M34.53 35.48L36.82 38.63M35.22 43.55L28.78 43.55M29.47 35.48L27.18 38.63M22.01 38.63L20.02 32.51M27.91 30.67L24.20 29.47M22.60 24.55L27.82 20.76" fill="none" stroke="#1c1c1e" stroke-width="1.3" stroke-linecap="round"/></g><circle cx="32" cy="32" r="12.4" fill="none" stroke="#f4f1ea" stroke-width="1.2"/></svg>
ikiellioran</span></div><div class="rgt"><button type="button" class="dg" data-ac="login">Giriş yap</button></div></div></header>
<main>
<div class="w gust"><div class="l"><h1>Maça bakmadan önce buraya bak.</h1><p>Gol ve taraf tahmini, iddaa oranı, form ve puan durumu tek ekranda.</p><button type="button" class="dg k" data-ac="register">Ücretsiz üye ol</button><small>Örnek ekranlar 17 Aralık 2026 maçlarından.</small></div>
<div class="gtel"><div class="a"><img src="tanitim-liste.webp?v=5" width="640" height="1385" alt="Bitmiş günün maç listesi: tutan tahminler yeşil, tutmayanlar kırmızı"></div><div class="b"><img src="tanitim-mac.webp?v=5" width="640" height="1385" alt="Maç sayfası: Ajax 1, Getafe 2 ve gol tahminleri"></div></div></div>
<section class="gson"><div class="w"><div><img class="ac" src="tanitim-sonuc.webp?v=5" width="708" height="618" loading="lazy" alt="Bitmiş maçın gol tahminleri, yanlarında Kazandı ve Kaybetti"><img class="ko" src="tanitim-sonuc-koyu.webp?v=5" width="708" height="618" loading="lazy" alt=""></div>
<div><h2>Dün ne dedik, ne oldu?</h2><p>Biten maçı aç, tahminle skoru yan yana gör.</p></div></div></section>
<div class="w"><footer class="ft ft3"><p class="ft-small"><b>18+</b> Tahminler garanti değildir; kaybetmeyi göze alamayacağın parayla oynama. Türkiye'de yalnızca lisanslı kanallar yasaldır.</p><p class="ft-small">© <?= date('Y') ?> ikiellioran</p></footer></div>
</main>
<dialog id="gp" aria-labelledby="gpt"><div class="bs"><h2 id="gpt">Giriş yap</h2><button type="button" class="x" id="gpx" aria-label="Kapat">×</button></div>
<div class="sek"><button type="button" data-md="login" aria-pressed="true">Giriş yap</button><button type="button" data-md="register" aria-pressed="false">Üye ol</button></div>
<form id="pform" method="post"><label for="pname">Kullanıcı adı</label><input id="pname" name="username" minlength="2" maxlength="24" autocomplete="username" autocapitalize="none" required><label for="ppass">Şifre</label><input id="ppass" name="password" type="password" minlength="6" maxlength="72" autocomplete="current-password" required><p class="pnote" id="pnot" hidden>Şifre en az 6 karakter. Üyelik ücretsiz, e-posta istenmez.</p><p class="pnote" id="perr" role="alert" hidden></p><button class="pgo" id="pgo" type="submit">Giriş yap</button></form>
</dialog>
<noscript><style>.bek main{visibility:visible}</style><p style="padding:20px">Giriş yapmak için JavaScript'i aç.</p></noscript>
<script>
(function () {
  var $ = function (i) { return document.getElementById(i); }, D = document.documentElement, BUGUN = <?= json_encode(today()) ?>;
  var oku = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var yaz = function (k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  $("bulb").onclick = function () { yaz("ma-theme", D.classList.toggle("dark") ? "dark" : "light"); };

  var md = "login";
  var sec = function (m) {
    md = m;
    document.querySelectorAll("[data-md]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.md == m); });
    $("gpt").textContent = $("pgo").textContent = m == "login" ? "Giriş yap" : "Üye ol";
    $("ppass").autocomplete = m == "login" ? "current-password" : "new-password";
    $("pnot").hidden = m == "login";
  };
  var api = function (a, body, tok) {
    var h = { "Content-Type": "application/json" };
    if (tok) h["X-Token"] = tok;
    return fetch("api.php?a=" + a, { method: body ? "POST" : "GET", headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" }).then(function (r) { return r.json(); });
  };
  /* giriş penceresi; <dialog> bilmeyen eski tarayıcıda sayfanın içinde açılır */
  var gp = $("gp");
  var ac = function (m) { sec(m); if (gp.showModal) { if (!gp.open) gp.showModal(); } else gp.setAttribute("open", ""); $($("pname").value ? "ppass" : "pname").focus(); };
  document.querySelectorAll("[data-ac]").forEach(function (b) { b.onclick = function () { hata(""); ac(b.dataset.ac); }; });
  $("gpx").onclick = function () { gp.close ? gp.close() : gp.removeAttribute("open"); };
  gp.addEventListener("mousedown", function (e) { if (e.target === gp && gp.close) { var k = gp.getBoundingClientRect(); if (e.clientX < k.left || e.clientX > k.right || e.clientY < k.top || e.clientY > k.bottom) gp.close(); } });
  var hata = function (t) { $("perr").textContent = t || ""; $("perr").hidden = !t; };
  /* çerez yazılamıyorsa sayfa sonsuza kadar yenilenmesin: iko-gir işareti siteye girilince silinir */
  var gir = function () { try { sessionStorage.setItem("iko-gir", "1"); } catch (e) {} location.reload(); };
  var isaret = null;
  try { isaret = sessionStorage.getItem("iko-gir"); sessionStorage.removeItem("iko-gir"); } catch (e) {}

  /* eski üyeler: tarayıcıdaki oturum anahtarı çereze çevrilir, yeniden şifre istenmez */
  var tok = oku("iko-tok"), P = {};
  try { P = JSON.parse(oku("iko-profil") || "{}") || {}; } catch (e) {}
  var goster = function () { D.classList.remove("bek"); say(); };
  if (tok && !isaret) {
    api("me", null, tok).then(function (j) {
      if (j && j.ok) return gir();
      if (j && j.err == "oturum") yaz("iko-tok", null);
      goster();
    }).catch(goster);
  } else {
    if (isaret) hata("Giriş tamamlanamadı. Tarayıcında çerezlere izin verip yeniden dene."), ac("login");
    goster();
  }

  document.querySelectorAll("[data-md]").forEach(function (b) { b.onclick = function () { hata(""); sec(b.dataset.md); }; });
  if (typeof P.name == "string") $("pname").value = P.name.slice(0, 24);

  $("pform").onsubmit = function (e) {
    e.preventDefault();
    var n = $("pname").value.trim(), b = { name: n, pass: $("ppass").value };
    if (!n) return;
    /* hesapsız biriktirilmiş favoriler yeni hesaba taşınır */
    if (md == "register") b.data = Object.assign({}, P, { name: n, created: Date.now() });
    hata("");
    $("pgo").disabled = true;
    api(md, b).then(function (j) {
      if (!j || !j.ok) { hata((j && j.msg) || "Olmadı, yeniden dene."); $("pgo").disabled = false; return; }
      yaz("iko-tok", j.token);
      yaz("iko-role", j.role ? "1" : null);
      yaz("iko-profil", JSON.stringify(Object.assign({}, j.data, { name: j.name })));
      gir();
    }).catch(function () { hata("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene."); $("pgo").disabled = false; });
  };

  /* ziyaret sayacı: yalnızca günlük toplam, günde bir kez */
  function say() {
    if (oku("iko-gun") == BUGUN || oku("iko-role")) return;
    yaz("iko-gun", BUGUN);
    var q = { p: ["giris"], u: 1, c: matchMedia("(pointer: coarse) and (max-width: 900px)").matches ? "m" : "d" };
    try { var r = document.referrer && new URL(document.referrer).hostname; if (r && r != location.hostname) q.r = r; } catch (e) {}
    fetch("api.php?a=say", { method: "POST", body: JSON.stringify(q), keepalive: true }).catch(function () {});
  }
  /* veri toplama ziyaretle yürür: giriş sayfası da güncellemeyi tetikler */
  var tick = function () { fetch("api.php?a=tick", { cache: "no-store", keepalive: true }).catch(function () {}); };
  setTimeout(tick, 1500);
  setInterval(tick, 18e4);
})();
</script>
</body>
</html>
