<?php
/* ikiellioran · giriş kapısı (26 Aralık): oturum varsa site, yoksa tanıtım ve giriş sayfası (giris.php) açılır. */
define('IKO', 1);
require __DIR__ . '/lib.php';
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
try { $tok = oturum_tok(); } catch (Throwable $e) { $tok = null; }
if ($tok === null) { require __DIR__ . '/giris.php'; exit; }
?>
<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ikiellioran</title>
<meta name="description" content="Futbol maçları için istatistiğe dayalı toplam gol tahmini, Üst sinyalleri ve iddaa oranları.">
<meta name="theme-color" content="#F4F0E8">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="ikiellioran">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="icon" href="logo.svg?v=7" type="image/svg+xml">
<link rel="icon" href="icon-192.png?v=7" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png?v=7">
<link rel="manifest" href="manifest.webmanifest?v=2">
<script>try{if(localStorage.getItem("ma-theme")!=="light")document.documentElement.classList.add("dark")}catch(e){document.documentElement.classList.add("dark")}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Roboto+Condensed:wght@400..800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css?v=125">
</head>
<body>
<header class="bar"><div class="w"><div class="lft"><button class="bulb" id="bulb" type="button" aria-label="Aydınlık / karanlık mod"></button><a class="brand" href="#" data-ft="" aria-label="ikiellioran ana sayfa"><svg aria-hidden="true" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#1c1c1e"/><circle cx="32" cy="32" r="22.5" fill="none" stroke="#3a3a3e" stroke-width="4"/><path d="M32 9.5a22.5 22.5 0 1 1 -21.4 29.45" fill="none" stroke="#ff8a3d" stroke-width="4" stroke-linecap="round"/><clipPath id="lgbc"><circle cx="32" cy="32" r="13"/></clipPath><circle cx="32" cy="32" r="13" fill="#f4f1ea"/><g clip-path="url(#lgbc)" fill="#1c1c1e"><polygon points="32.00,27.70 36.09,30.67 34.53,35.48 29.47,35.48 27.91,30.67"/><polygon points="32.00,23.80 27.82,20.76 29.41,15.84 34.59,15.84 36.18,20.76"/><polygon points="39.80,29.47 41.40,24.55 46.57,24.55 48.17,29.47 43.98,32.51"/><polygon points="36.82,38.63 41.99,38.63 43.59,43.55 39.41,46.59 35.22,43.55"/><polygon points="27.18,38.63 28.78,43.55 24.59,46.59 20.41,43.55 22.01,38.63"/><polygon points="24.20,29.47 20.02,32.51 15.83,29.47 17.43,24.55 22.60,24.55"/><path d="M32.00 27.70L32.00 23.80M36.18 20.76L41.40 24.55M36.09 30.67L39.80 29.47M43.98 32.51L41.99 38.63M34.53 35.48L36.82 38.63M35.22 43.55L28.78 43.55M29.47 35.48L27.18 38.63M22.01 38.63L20.02 32.51M27.91 30.67L24.20 29.47M22.60 24.55L27.82 20.76" fill="none" stroke="#1c1c1e" stroke-width="1.3" stroke-linecap="round"/></g><circle cx="32" cy="32" r="12.4" fill="none" stroke="#f4f1ea" stroke-width="1.2"/></svg>
ikiellioran</a></div><nav class="tnav" aria-label="Kısayollar"><button type="button" data-ft="oneriler">Öneriler</button><button type="button" data-ft="kuponlar">Kuponlar</button><button type="button" data-ft="gol" aria-label="Beklenen gol"><span class="tnl">Beklenen gol</span><span class="tns">Gol</span></button><button type="button" data-ft="kart">Kart</button><button type="button" data-ft="seri">Seriler</button><button type="button" data-ft="trend">Trendler</button></nav><div class="rgt"><span class="date" id="dl"></span><button class="pbtn" id="pbtn" type="button" aria-label="Profil"></button></div></div></header>
<main id="app"></main>
<noscript><p style="padding:20px">ikiellioran'ı kullanmak için JavaScript'i aç.</p></noscript>
<script>try{if(!localStorage.getItem("iko-tok"))localStorage.setItem("iko-tok",<?= json_encode($tok) ?>);sessionStorage.removeItem("iko-gir")}catch(e){}</script>
<script src="data.php?s=1&amp;v=7"></script>
<script src="data.php"></script>
<script src="app.js?v=144"></script>
</body>
</html>
