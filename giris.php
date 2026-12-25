<?php
/* ikiellioran · tanıtım ve giriş sayfası (26 Aralık). index.php, oturum yokken bunu gösterir; doğrudan açılmaz.
   Burada maç, tahmin ya da oran verisi yoktur. */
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
<link rel="stylesheet" href="style.css?v=120">
<style>
body { color: var(--ink); }
.bek main { visibility: hidden; }
.g { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px 64px; align-items: start; padding-top: 52px; }
.g h1 { margin: 0; font-size: 46px; line-height: 1.08; font-weight: 800; letter-spacing: -.025em; text-wrap: balance; }
.g h1 span { white-space: nowrap; font-variant-numeric: tabular-nums; }
.gl { grid-column: 1; }
.gf { grid-column: 2; grid-row: 1 / span 2; }
.or { display: grid; grid-template-columns: 176px minmax(0, 1fr); gap: 28px; align-items: center; margin-top: 30px; }
.or svg { display: block; width: 100%; }
.or .iz { fill: none; stroke: var(--line); stroke-width: 11; }
.or .dl { fill: none; stroke: #ff8a3d; stroke-width: 11; stroke-linecap: round; }
.or text { fill: var(--ink); font-size: 38px; font-weight: 800; letter-spacing: -.02em; text-anchor: middle; }
.or label { display: block; font-size: 15px; font-weight: 700; }
.or input { width: 100%; height: 44px; margin: 0; background: none; -webkit-appearance: none; appearance: none; cursor: pointer; }
.or input::-webkit-slider-runnable-track { height: 6px; border-radius: 6px; background: var(--line); }
.or input::-moz-range-track { height: 6px; border-radius: 6px; background: var(--line); }
.or input::-webkit-slider-thumb { -webkit-appearance: none; width: 26px; height: 26px; margin-top: -10px; border: 0; border-radius: 50%; background: #ff8a3d; }
.or input::-moz-range-thumb { width: 26px; height: 26px; border: 0; border-radius: 50%; background: #ff8a3d; }
.or p { margin: 0; font-size: 15px; color: var(--mut); font-variant-numeric: tabular-nums; }
.ac { margin: 26px 0 0; max-width: 46ch; font-size: 17px; color: var(--mut); }
.gf .pcard { margin: 0; padding: 20px; background: var(--card); }
.gf h2 { display: block; margin: 0 0 14px; font-size: 20px; }
.sek { display: grid; grid-template-columns: 1fr 1fr; margin-bottom: 16px; border-bottom: 1px solid var(--line); }
.sek button { min-height: 44px; padding: 0; border: 0; background: none; color: var(--soft); font-weight: 700; }
.sek button[aria-pressed="true"] { color: var(--ink); box-shadow: inset 0 -2px 0 var(--ink); }
.gf #pform { max-width: none; }
.gf #pform input { border-color: var(--soft); }
.gf .pgo { min-height: 48px; margin-top: 8px; background: var(--ink); color: var(--bg); }
.gf .pgo:disabled { opacity: .6; }
.gf .pnote { margin: 4px 0 0; font-size: 13.5px; color: var(--mut); text-align: left; }
.gf #perr { color: var(--tr); font-weight: 600; }
.dark .gf #perr { color: #ff9d8f; }
.ic { margin: 56px 0 0; padding: 24px 0 0; border-top: 1px solid var(--line); }
.ic h2 { margin: 0 0 6px; font-size: 20px; font-weight: 800; }
.ic dl { display: grid; grid-template-columns: 1fr 1fr; gap: 0 64px; margin: 0; }
.ic div { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.ic dt { font-weight: 700; }
.ic dd { margin: 0; color: var(--mut); }
@media (max-width: 859px) {
  .g { grid-template-columns: minmax(0, 1fr); gap: 26px; padding-top: 24px; }
  .gl, .gf { grid-column: 1; grid-row: auto; }
  .g h1 { font-size: 33px; }
  .or { grid-template-columns: 112px minmax(0, 1fr); gap: 18px; margin-top: 18px; }
  .ac { margin: 0; font-size: 16px; }
  .ic { margin-top: 34px; }
  .ic dl { grid-template-columns: minmax(0, 1fr); }
}
</style>
</head>
<body>
<header class="bar"><div class="w"><div class="lft"><button class="bulb" id="bulb" type="button" aria-label="Aydınlık / karanlık mod"><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4l1.6 1.6M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6"/></svg><svg class="moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.2 14.6A8.6 8.6 0 0 1 9.4 3.8a.6.6 0 0 0-.8-.7A9.4 9.4 0 1 0 20.9 15.4a.6.6 0 0 0-.7-.8z"/></svg></button><span class="brand"><svg aria-hidden="true" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#1c1c1e"/><circle cx="32" cy="32" r="22.5" fill="none" stroke="#3a3a3e" stroke-width="4"/><path d="M32 9.5a22.5 22.5 0 1 1 -21.4 29.45" fill="none" stroke="#ff8a3d" stroke-width="4" stroke-linecap="round"/><clipPath id="lgbc"><circle cx="32" cy="32" r="13"/></clipPath><circle cx="32" cy="32" r="13" fill="#f4f1ea"/><g clip-path="url(#lgbc)" fill="#1c1c1e"><polygon points="32.00,27.70 36.09,30.67 34.53,35.48 29.47,35.48 27.91,30.67"/><polygon points="32.00,23.80 27.82,20.76 29.41,15.84 34.59,15.84 36.18,20.76"/><polygon points="39.80,29.47 41.40,24.55 46.57,24.55 48.17,29.47 43.98,32.51"/><polygon points="36.82,38.63 41.99,38.63 43.59,43.55 39.41,46.59 35.22,43.55"/><polygon points="27.18,38.63 28.78,43.55 24.59,46.59 20.41,43.55 22.01,38.63"/><polygon points="24.20,29.47 20.02,32.51 15.83,29.47 17.43,24.55 22.60,24.55"/><path d="M32.00 27.70L32.00 23.80M36.18 20.76L41.40 24.55M36.09 30.67L39.80 29.47M43.98 32.51L41.99 38.63M34.53 35.48L36.82 38.63M35.22 43.55L28.78 43.55M29.47 35.48L27.18 38.63M22.01 38.63L20.02 32.51M27.91 30.67L24.20 29.47M22.60 24.55L27.82 20.76" fill="none" stroke="#1c1c1e" stroke-width="1.3" stroke-linecap="round"/></g><circle cx="32" cy="32" r="12.4" fill="none" stroke="#f4f1ea" stroke-width="1.2"/></svg>
ikiellioran</span></div></div></header>
<main><div class="w">
<div class="g">
<section class="gl">
<h1>Oran <span id="ho">2,50</span> ise başa&nbsp;baş kalmak için <span id="hy">%40</span> tutması gerekir.</h1>
<div class="or">
<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="iz" cx="60" cy="60" r="50"/><circle class="dl" id="dl" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="40 100" transform="rotate(-90 60 60)"/><text x="60" y="73" id="yz">%40</text></svg>
<div><label for="orn">Oranı değiştir</label><input id="orn" type="range" min="1.2" max="5" step="0.05" value="2.5"><p id="hs">100 ÷ 2,50 = 40</p></div>
</div>
</section>
<section class="gf" aria-label="Giriş"><div class="pcard">
<h2>Maçları görmek için giriş yap</h2>
<div class="sek"><button type="button" data-md="login" aria-pressed="true">Giriş yap</button><button type="button" data-md="register" aria-pressed="false">Üye ol</button></div>
<form id="pform" method="post"><label for="pname">Kullanıcı adı</label><input id="pname" name="username" minlength="2" maxlength="24" autocomplete="username" autocapitalize="none" required><label for="ppass">Şifre</label><input id="ppass" name="password" type="password" minlength="6" maxlength="72" autocomplete="current-password" required><p class="pnote" id="pnot" hidden>Şifre en az 6 karakter. Üyelik ücretsiz, e-posta istenmez.</p><p class="pnote" id="perr" role="alert" hidden></p><button class="pgo" id="pgo" type="submit">Giriş yap</button></form>
</div></section>
<p class="ac gl">ikiellioran her maçta gol ve sonuç ihtimalini geçmiş sonuçlardan hesaplar, iddaa oranıyla yan yana gösterir.</p>
</div>
<section class="ic"><h2>İçeride ne var?</h2><dl>
<div><dt>Öneriler</dt><dd>Editörün seçtiği maçlar ve sonuçları</dd></div>
<div><dt>Kuponlar</dt><dd>Paylaşılan kuponlar, maçlar bitince sonuçları</dd></div>
<div><dt>Beklenen gol</dt><dd>Maçlar, beklenen toplam gole göre sıralı</dd></div>
<div><dt>Kart</dt><dd>Çok kart çıkma ihtimali yüksek maçlar</dd></div>
<div><dt>Seriler</dt><dd>Takımların süren serileri</dd></div>
<div><dt>Trendler</dt><dd>Takımların Üst, KG Var ve ilk yarı golü oranları</dd></div>
</dl></section>
<footer class="ft ft3"><p class="ft-small"><b>18+</b> Tahminler garanti değildir; kaybetmeyi göze alamayacağın parayla oynama. Türkiye'de yalnızca lisanslı kanallar yasaldır.</p><p class="ft-small">© <?= date('Y') ?> ikiellioran</p></footer>
</div></main>
<noscript><style>.bek main{visibility:visible}</style><p style="padding:20px">Giriş yapmak için JavaScript'i aç.</p></noscript>
<script>
(function () {
  var $ = function (i) { return document.getElementById(i); }, D = document.documentElement, BUGUN = <?= json_encode(today()) ?>;
  var oku = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var yaz = function (k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  $("bulb").onclick = function () { yaz("ma-theme", D.classList.toggle("dark") ? "dark" : "light"); };

  /* oran → başa baş yüzdesi */
  $("orn").oninput = function () {
    var o = +this.value, y = 100 / o, t = o.toFixed(2).replace(".", ","), r = Math.round(y);
    $("ho").textContent = t;
    $("hy").textContent = $("yz").textContent = "%" + r;
    $("dl").setAttribute("stroke-dasharray", y.toFixed(1) + " 100");
    $("hs").textContent = "100 ÷ " + t + (Math.abs(y - r) < 1e-9 ? " = " : " ≈ ") + r;
    this.setAttribute("aria-valuetext", "Oran " + t + ", yüzde " + r);
  };

  var api = function (a, body, tok) {
    var h = { "Content-Type": "application/json" };
    if (tok) h["X-Token"] = tok;
    return fetch("api.php?a=" + a, { method: body ? "POST" : "GET", headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" }).then(function (r) { return r.json(); });
  };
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
    if (isaret) hata("Giriş tamamlanamadı. Tarayıcında çerezlere izin verip yeniden dene.");
    goster();
  }

  var md = "login";
  var sec = function (m) {
    md = m;
    document.querySelectorAll("[data-md]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.md == m); });
    $("pgo").textContent = m == "login" ? "Giriş yap" : "Üye ol";
    $("ppass").autocomplete = m == "login" ? "current-password" : "new-password";
    $("pnot").hidden = m == "login";
  };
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
