<?php
/* ikiellioran · zamanlanmış görev. Sunucunda cron kurabiliyorsan 5 dakikada bir şunlardan birini çalıştır:
     php /tam/yol/cron.php
     wget -q -O /dev/null "https://alanadin.com/cron.php?key=CRON_KEY"
   Cron yoksa da site çalışır: güncellemeyi siteye giren ziyaretçiler tetikler.
   Elle zorlamak için: cron.php?key=CRON_KEY&force=full | odds | live | lineups | injuries | hist   ·   durum: cron.php?key=CRON_KEY&log=1 */
define('IKO', 1);
require __DIR__ . '/jobs.php';
header('Content-Type: text/plain; charset=utf-8');
$cli = PHP_SAPI === 'cli';
if (!$cli && !hash_equals(CRON_KEY, (string)($_GET['key'] ?? ''))) { http_response_code(403); exit('anahtar yanlış'); }
@set_time_limit(900);
ignore_user_abort(true);
if (!empty($_GET['log'])) {
  echo "Son tam güncelleme: " . date('d.m.Y H:i', (int)meta('t_full')) . "\nSon iddaa okuması: " . date('d.m.Y H:i', (int)meta('iddaa_read')) . "\nSon canlı skor: " . date('d.m.Y H:i', (int)meta('t_live_ok')) . "\nAPI-Football: " . (defined('APIF_KEY') && APIF_KEY ? ((meta('apif_err') ?: 'sorun yok') . ' · son: ' . date('d.m.Y H:i', (int)meta('t_inj'))) : 'anahtar girilmedi') . "\nEski sezonlar (aralarındaki maçlar): " . (meta('hist7_done') === '1' ? 'tamam (7 yıl)' : (meta('hist_done') === '1' ? 'son 5 yıl tamam; 6-7. yıllar iniyor, ' . (int)meta('hist7_pos') . '/' . count(hist_tasks(true)) . ' parça' : 'iniyor, ' . (int)meta('hist_pos') . '/' . count(hist_tasks()) . ' parça')) . "\n\n" . (meta('log') ?: '');
  exit;
}
/* admin yetkisi: cron.php?key=…&admin=KULLANICI_ADI (kaldırmak için &unadmin=…) */
if (isset($_GET['admin']) || isset($_GET['unadmin'])) {
  migrate();
  $on = isset($_GET['admin']); $n = trim((string)($on ? $_GET['admin'] : $_GET['unadmin']));
  $s = db()->prepare('UPDATE users SET role=? WHERE name=?'); $s->execute([$on ? 1 : 0, $n]);
  echo $s->rowCount() ? "$n " . ($on ? 'artık yönetici.' : 'yöneticilikten çıkarıldı.') : "$n adında üye bulunamadı (önce sitede hesap oluşturmalı).";
  exit;
}
if (!empty($_GET['diag'])) { // sunucudan dış kaynaklara erişim testi
  echo "PHP " . PHP_VERSION . " · curl " . (curl_version()['version'] ?? '?') . " · " . (curl_version()['ssl_version'] ?? '') . "\n\n";
  $T = ['ESPN' => espn_url('tur.1', date('Ymd'), date('Ymd')), 'ESPN ay' => espn_url('uefa.europa.conf', date('Ym'), date('Ym')), 'Mackolik' => mk_url(date('Y-m-d')), 'iddaa' => 'https://sportsbookv2.iddaa.com/sportsbook/events?st=1&type=0&version=0', 'Flashscore' => 'https://www.flashscore.com.tr/', 'Sofascore' => 'https://api.sofascore.com/api/v1/sport/football/scheduled-events/' . date('Y-m-d', time() - 86400), 'Ofsayt' => 'https://www.ofsayt.com/', 'Understat' => 'https://understat.com/league/EPL', 'FotMob' => 'https://www.fotmob.com/api/data/matches?date=' . date('Ymd'), 'The Analyst' => 'https://theanalyst.com/competition/premier-league/stats', 'Statmuse xG' => 'https://www.statmuse.com/fc/ask/premier-league-team-expected-goals-this-season', 'Google' => 'https://www.google.com/generate_204'];
  foreach ($T as $k => $u) {
    foreach ([true, false] as $f) { $t = microtime(true); $r = http_try($u, 20, $f); echo str_pad($k . ($f ? '' : ' (yalın)'), 18) . ': ' . ($r[0] !== null ? 'OK ' . strlen($r[0]) . ' bayt' : 'HATA ' . $r[1]) . ' · ' . round(microtime(true) - $t, 1) . " sn\n"; }
  }
  exit;
}
$force = $cli ? ($argv[1] ?? '') : (string)($_GET['force'] ?? '');
foreach (run_due($force) as $l) echo $l, "\n";
echo "tamam\n";
