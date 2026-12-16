<?php
/* ikiellioran · kurulum. Tarayıcıda install.php?key=CRON_KEY aç; tabloları kurar ve sezonun maçlarını adım adım indirir. */
define('IKO', 1);
require __DIR__ . '/jobs.php';
header('Content-Type: text/html; charset=utf-8');
$key = (string)($_GET['key'] ?? '');
if (!hash_equals(CRON_KEY, $key) || CRON_KEY === 'buraya-uzun-rastgele-bir-anahtar-yaz') { http_response_code(403); exit('Adresin sonuna ?key= ile config.php\'deki CRON_KEY değerini ekle (ve varsayılan anahtarı değiştir).'); }
@set_time_limit(300);
ignore_user_abort(true);
$k = urlencode($key);
function page($body, $next = null) {
  echo '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>ikiellioran kurulum</title><body style="font:15px/1.5 system-ui;max-width:640px;margin:30px auto;padding:0 16px">';
  if ($next) echo '<meta http-equiv="refresh" content="1;url=' . htmlspecialchars($next) . '">';
  echo '<h2>ikiellioran kurulumu</h2>' . $body . '</body>';
}

/* 1) tablolar */
try { db(); } catch (Throwable $e) { page('<p style="color:#c00">Veritabanına bağlanılamadı. config.php içindeki DB_HOST, DB_NAME, DB_USER ve DB_PASS değerlerini kontrol et.</p><pre>' . htmlspecialchars($e->getMessage()) . '</pre>'); exit; }
$sql = [
  "CREATE TABLE IF NOT EXISTS meta (k VARCHAR(40) PRIMARY KEY, v MEDIUMTEXT) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS teams (tid VARCHAR(40) PRIMARY KEY, name VARCHAR(80) NOT NULL, raw VARCHAR(120), lg VARCHAR(12), KEY(name)) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS games (id VARCHAR(24) PRIMARY KEY, lg VARCHAR(12) NOT NULL, ts INT NOT NULL, home VARCHAR(80), away VARCHAR(80), hid VARCHAR(24), aid VARCHAR(24), hs TINYINT NULL, as_ TINYINT NULL, st VARCHAR(4) NOT NULL DEFAULT 'pre', x TEXT, upd INT, KEY(ts), KEY(lg,ts)) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS preds (id VARCHAR(24) PRIMARY KEY, ts INT NOT NULL, j TEXT, KEY(ts)) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS odds (id VARCHAR(24) PRIMARY KEY, o25 DECIMAL(5,2) NULL, o35 DECIMAL(5,2) NULL, u25 DECIMAL(5,2) NULL, u35 DECIMAL(5,2) NULL, rd INT) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS users (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(24) NOT NULL UNIQUE, pass VARCHAR(255) NOT NULL, data MEDIUMTEXT, created INT) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS lineups (id VARCHAR(24) PRIMARY KEY, j TEXT, upd INT) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS absences (id VARCHAR(24) PRIMARY KEY, j TEXT, upd INT) CHARSET=utf8mb4",
  "CREATE TABLE IF NOT EXISTS sessions (token CHAR(48) PRIMARY KEY, uid INT NOT NULL, created INT, seen INT, KEY(uid)) CHARSET=utf8mb4",
];
foreach ($sql as $q) db()->exec($q);
if (!function_exists('curl_init')) { page('<p style="color:#c00">Sunucunda PHP cURL eklentisi kapalı. Hosting panelinden PHP ayarlarında "curl"u aç.</p>'); exit; }

/* 2) sezon verisini adım adım indir */
$tasks = [];
$ss = season_start(); $end = strtotime(addday(today(), 5));
foreach (all_sources() as $lg => $src) {
  if (strpos($src, 'tsdb:') === 0) { $tasks[] = [$lg, $src, '', '']; continue; }
  for ($t = $ss; $t <= $end; $t = strtotime('+1 month', $t)) $tasks[] = [$lg, $src, date('Ymd', $t), date('Ymd', min($end, strtotime('+1 month -1 day', $t)))];
}
foreach (DOM as $lg => $d) for ($t = $ss - 365 * 86400; $t < $ss; $t = strtotime('+1 month', $t)) $tasks[] = [$lg, $d[0], date('Ymd', $t), date('Ymd', strtotime('+1 month -1 day', $t))];
$step = max(0, (int)($_GET['step'] ?? 0)); $per = 8; $msg = [];
if ($step < count($tasks)) {
  $t0 = microtime(true);
  for ($i = $step; $i < min(count($tasks), $step + $per); $i++) {
    [$lg, $src, $f, $to] = $tasks[$i];
    $r = pull($lg, $src, $f, $to);
    $msg[] = htmlspecialchars("$lg $f–$to: " . ($r < 0 ? 'alınamadı' : "$r maç"));
    if (microtime(true) - $t0 > 20) { $i++; break; }
  }
  $pc = round(100 * $i / count($tasks));
  page("<p>Sezonun maçları indiriliyor: <b>%$pc</b> ($i / " . count($tasks) . ").</p><p>Bu sayfa kendini yeniler, kapatma.</p><pre style='font-size:12px;color:#666'>" . implode("\n", $msg) . '</pre>', "install.php?key=$k&step=$i");
  exit;
}

/* 3) ilk güncelleme */
meta('installed', 1);
$a = job_full(); $b = job_odds(); build_base();
meta('t_full', time()); meta('t_odds', time());
$n = (int)db()->query('SELECT COUNT(*) FROM games')->fetchColumn();
$miss = [];
foreach (all_sources() as $lg => $src) { $s = db()->prepare('SELECT COUNT(*) FROM games WHERE lg=?'); $s->execute([$lg]); if (!(int)$s->fetchColumn()) $miss[] = $lg; }
page('<p style="color:#080"><b>Kurulum tamam.</b> Veritabanında ' . $n . ' maç var.</p><p>' . htmlspecialchars($a) . '<br>' . htmlspecialchars($b) . '</p>' .
  ($miss ? '<p>Hiç maç gelmeyen kaynaklar: ' . htmlspecialchars(implode(', ', $miss)) . ' (kış arası, kaynak kapalı ya da kod değişmiş olabilir).</p>' : '') .
  '<p>Şimdi siteyi aç. Bu dosyayı (install.php) sunucudan silebilirsin; tekrar kurman gerekirse yeniden yüklersin.</p><p>Durum ve kayıtlar: <a href="cron.php?key=' . htmlspecialchars($k) . '&log=1">cron.php?key=…&log=1</a></p>');
