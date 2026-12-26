<?php
/* ikiellioran · otomatik veri: data.js'teki eski elle derlenmiş verinin üstüne bugünün penceresini, otomatik maçları, canlı skorları ve iddaa oranlarını ekler. */
define('IKO', 1);
header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: private, no-cache');
require __DIR__ . '/lib.php';
require __DIR__ . '/veri.php';
/* 21 Aralık hız: hafif istekler ve 60 saniyelik çıktı önbelleği */
$OUT = __DIR__ . '/cache/out.js';
/* 26 Aralık hız: çıktı bir kez sıkıştırılıp saklanır; tarayıcıdaki kopya aynıysa yalnızca "değişmedi" (304) yanıtı gider */
function veri_ver($o, $gz) {
  $et = '"' . md5($gz ?: $o) . '"';
  header('ETag: ' . $et); header('Vary: Accept-Encoding');
  if (strpos((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? ''), trim($et, '"')) !== false) { http_response_code(304); return; }
  if ($gz) { header('Content-Encoding: gzip'); $o = $gz; }
  header('Content-Length: ' . strlen($o));
  echo $o;
}
function veri_gz() { return function_exists('gzencode') && !ini_get('zlib.output_compression') && strpos((string)($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip') !== false; }
if (isset($_GET['today'])) {
  header('Cache-Control: no-store');
  $r = ['today' => today()]; try { $r['in'] = oturum_tok() !== null; } catch (Throwable $e) { }
  echo json_encode($r); exit;
}
/* içerik yalnızca giriş yapana (26 Aralık) */
if (!oturum_var()) { http_response_code(401); echo '/* giriş gerekli */'; exit; }
/* başlangıç verisi: data.js dışarıya kapalı, buradan verilir (adresi sürüm numaralı) */
if (isset($_GET['s'])) { header('Cache-Control: private, max-age=2592000'); readfile(__DIR__ . '/data.js'); exit; }
if (isset($_GET['d']) || isset($_GET['tr'])) {
  header('Cache-Control: no-store');
  header('Content-Type: application/json; charset=utf-8');
  $B = json_decode(@file_get_contents(__DIR__ . '/cache/base.json'), true) ?: [];
  if (isset($_GET['tr'])) { echo json_encode((object)($B['tr'] ?? []), JSON_UNESCAPED_UNICODE); exit; }
  /* eski maçın ayrıntısı (form, aralarındaki maçlar, gol istatistiği, kadro, olaylar): maç sayfası açılınca istenir */
  $id = substr((string)$_GET['d'], 0, 40); $o = [];
  foreach (['f', 'nm', 'gs', 'lu'] as $k) if (isset($B[$k][$id])) $o[$k] = $B[$k][$id];
  foreach ($B['m'] ?? [] as $m) if ($m['id'] === $id) { foreach (['fm', 'notes'] as $k) if (isset($m[$k])) $o[$k] = $m[$k]; break; }
  try { $s = db()->prepare('SELECT x FROM games WHERE id=?'); $s->execute([$id]); $x = json_decode($s->fetchColumn() ?: '{}', true) ?: []; if (isset($x['ev'])) $o['ev'] = $x['ev']; } catch (Throwable $e) { }
  echo json_encode((object)$o, JSON_UNESCAPED_UNICODE); exit;
}
/* 60 saniyeden yeni çıktı olduğu gibi verilir. 5 dakikaya kadar eskiyse yine hemen verilir, yenisi yanıttan sonra hazırlanır
   (yeni skor gelince jobs.php dosyayı zaten yeniler). */
$arka = false; $ft = (int)@filemtime($OUT);
if ($ft > time() - 300 && date('Y-m-d', $ft) === today()) {
  $gz = veri_gz() && (int)@filemtime("$OUT.gz") >= $ft - 5 ? (string)@file_get_contents("$OUT.gz") : '';
  $o = $gz === '' ? (string)@file_get_contents($OUT) : '';
  if ($gz !== '' || $o !== '') {
    ignore_user_abort(true);
    veri_ver($o, $gz);
    $kl = __DIR__ . '/cache/veri-kur.json';
    if ($ft > time() - 60 || (int)@filemtime($kl) > time() - 30) exit;
    @touch($kl); $arka = true;
    if (function_exists('fastcgi_finish_request')) fastcgi_finish_request(); else { while (ob_get_level()) @ob_end_flush(); @flush(); }
  }
}
$v = veri_kur();
if (!$arka) veri_ver($v[0], veri_gz() ? $v[1] : '');
