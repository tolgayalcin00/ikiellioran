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
$force = $cli ? ($argv[1] ?? '') : (string)($_GET['force'] ?? '');
foreach (run_due($force) as $l) echo $l, "\n";
echo "tamam\n";
