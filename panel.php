<?php
/* ikiellioran · yönetim panelinin verisi ve ziyaret sayacı (25 Aralık). Doğrudan açılmaz.
   Sayaç yalnızca günlük toplam tutar: ad, IP ya da tarayıcı kimliği kaydedilmez. */
if (!defined('IKO')) { http_response_code(403); exit; }
const SAY_PG = ['ana', 'oneriler', 'kuponlar', 'gol', 'kart', 'seri', 'trend', 'gecmis', 'dogruluk', 'profil', 'mac', 'giris', 'yap', 'filtre'];

function migrate10() {
  if ((int)meta('schema10') === 1) return;
  db()->exec("CREATE TABLE IF NOT EXISTS say (d DATE NOT NULL, k VARCHAR(70) NOT NULL, n INT NOT NULL DEFAULT 0, PRIMARY KEY(d,k)) CHARSET=utf8mb4");
  meta('schema10', 1);
}
/* tarayıcıdan gelen paket: p açılan sayfalar, m açılan maçlar, u bugün ilk giriş, c cihaz, r yönlendiren site */
function say_add($in) {
  migrate10();
  $K = []; $add = function ($k) use (&$K) { $K[$k] = ($K[$k] ?? 0) + 1; };
  foreach (array_slice(is_array($in['p'] ?? null) ? $in['p'] : [], 0, 20) as $p) if (in_array($p, SAY_PG, true)) { $add('v'); $add('p:' . $p); }
  $ids = array_values(array_unique(array_filter(array_slice(is_array($in['m'] ?? null) ? $in['m'] : [], 0, 10), function ($x) { return is_string($x) && preg_match('/^[a-z0-9]{2,24}$/', $x); })));
  if ($ids) {
    /* yalnızca gerçekten var olan maçlar sayılır */
    $s = db()->prepare('SELECT id FROM games WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')'); $s->execute($ids);
    foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $id) $add('m:' . $id);
  }
  if (!empty($in['u'])) {
    $add('u'); $add(($in['c'] ?? '') === 'm' ? 'c:m' : 'c:d');
    $r = strtolower((string)(is_string($in['r'] ?? null) ? $in['r'] : ''));
    if (preg_match('/^[a-z0-9.\-]{3,60}$/', $r)) {
      $s = db()->prepare("SELECT COUNT(*) FROM say WHERE d=? AND k LIKE 'r:%'"); $s->execute([today()]);
      $add((int)$s->fetchColumn() < 100 ? 'r:' . preg_replace('/^(www|m|l|lm)\./', '', $r) : 'r:diğer');
    }
  }
  $q = db()->prepare('INSERT INTO say(d,k,n) VALUES(?,?,?) ON DUPLICATE KEY UPDATE n=n+VALUES(n)');
  foreach ($K as $k => $n) $q->execute([today(), $k, $n]);
}
function panel_say() {
  migrate10();
  $o = ['g' => [], 'p' => [], 'm' => [], 'c' => [], 'r' => []];
  $s = db()->prepare("SELECT d,k,n FROM say WHERE d>=? AND k IN ('v','u')"); $s->execute([addday(today(), -29)]);
  foreach ($s as $r) $o['g'][$r['d']][$r['k']] = (int)$r['n'];
  $o['g'] = (object)$o['g'];
  $w = addday(today(), -6);
  $s = db()->prepare("SELECT k,SUM(n) n FROM say WHERE d>=? AND (k LIKE 'p:%' OR k LIKE 'c:%' OR k LIKE 'r:%') GROUP BY k ORDER BY n DESC LIMIT 60"); $s->execute([$w]);
  foreach ($s as $r) $o[$r['k'][0]][] = [substr($r['k'], 2), (int)$r['n']];
  $s = db()->prepare("SELECT g.id,g.home,g.away,g.ts,SUM(y.n) n FROM say y JOIN games g ON g.id=SUBSTRING(y.k,3) WHERE y.d>=? AND y.k LIKE 'm:%' GROUP BY g.id,g.home,g.away,g.ts ORDER BY n DESC LIMIT 15"); $s->execute([$w]);
  foreach ($s as $r) $o['m'][] = [$r['id'], $r['home'], $r['away'], (int)$r['ts'], (int)$r['n']];
  return $o;
}
/* işler: [ad, son başarılı çalışma, beklenen aralık (dk; 0 = gecikme aranmaz), not] */
function panel_jobs() {
  $T = function ($k) { return (int)meta($k); };
  $D = function ($k) { $v = (string)meta($k); return $v === '' || $v === '0' ? 0 : (int)strtotime($v . ' 00:00'); };
  $now = time(); $live = live_window(); $hw = $T('hakem_wait');
  $cl = json_decode(meta('cards_last') ?: 'null', true) ?: [];
  $base = @filemtime(__DIR__ . '/cache/base.json') ?: 0;
  $J = [
    ['Fikstür ve sonuçlar', $T('t_full'), EVERY_FULL, ''],
    ['Tahminlerin hesabı', $base, EVERY_ODDS, ''],
    ['Oranlar', $T('iddaa_read'), EVERY_ODDS, ''],
    ['Canlı skor (ESPN)', $T('t_live_ok'), $live ? EVERY_LIVE : 0, $live ? '' : 'şu an maç yok'],
    ['Skorlar (Mackolik)', $T('t_mack_ok'), 3, ''],
    ["İlk 11'ler", $T('t_lu'), 10, ''],
    ['Kart istatistikleri', $T('t_cards'), 5, $cl ? 'son turda ' . (int)($cl['okunan'] ?? 0) . ' maç okundu' . (!empty($cl['espn_hata']) ? ', ESPN ' . (int)$cl['espn_hata'] . ' kez yanıt vermedi' : '') : ''],
    ['Hakem istatistikleri', $T('t_hakem'), 10, $hw > $now ? 'Mackolik sınırı, ' . date('H:i', $hw) . ' sonrasında sürer' : ''],
    ['Kart tahminleri', $T('t_kart'), 20, ''],
    ['Geçmiş raporu', $D('gecmis_day'), 1440, 'günde bir'],
    ['xG verisi', $D('xg_day'), 1440, 'günde bir'],
  ];
  if (defined('APIF_KEY') && APIF_KEY) $J[] = ['Sakat ve cezalılar', $T('t_inj_ok'), 360, (string)meta('apif_err')];
  else $J[] = ['Sakat ve cezalılar', 0, 0, 'API-Football anahtarı girilmemiş'];
  $ab = 0; try { $ab = (int)db()->query('SELECT COUNT(*) FROM abone a JOIN sessions s ON s.token=a.tok')->fetchColumn(); } catch (Throwable $e) { }
  $J[] = ['Kupon sonucu bildirimi', $T('t_bil'), 0, $ab . ' cihazda açık'];
  $fb = 0; try { $fb = (int)db()->query('SELECT COUNT(*) FROM filtre WHERE bil=1')->fetchColumn(); } catch (Throwable $e) { }
  $J[] = ['Filtre bildirimi', $T('t_flt'), 0, $fb . ' filtrede açık'];
  /* komut hosting panelindeki Cron Jobs bölümüne aynen yapıştırılır */
  $cl = $T('cron_last'); $php = @is_executable(PHP_BINDIR . '/php') ? PHP_BINDIR . '/php' : 'php';
  $J[] = ['Zamanlanmış görev (cron)', $cl, $cl ? 5 : 0, ($cl ? '' : 'henüz hiç çalışmadı; işleri ziyaretler başlatıyor. ') . 'Dakikada bir çalışacak komut: ' . $php . ' ' . __DIR__ . '/cron.php'];
  return $J;
}
function panel_info() {
  $ss = season_start(); $now = time(); $L = [];
  $R = []; $s = db()->prepare("SELECT lg,COUNT(*) n,SUM(st='post') b,MAX(CASE WHEN st='post' THEN ts END) son,MIN(CASE WHEN st='pre' AND ts>? THEN ts END) sir FROM games WHERE ts>=? GROUP BY lg"); $s->execute([$now, $ss]);
  foreach ($s as $r) $R[$r['lg']] = $r;
  foreach (all_sources() as $lg => $src) {
    if (!in_bulletin($lg)) continue;
    $r = $R[$lg] ?? null;
    $L[] = [comp_name($lg), (int)($r['n'] ?? 0), (int)($r['b'] ?? 0), (int)($r['son'] ?? 0), (int)($r['sir'] ?? 0)];
  }
  $C = [];
  foreach (['games' => 'Maç', 'preds' => 'Tahmin', 'odds' => 'Oranı okunan maç', 'lineups' => 'İlk 11', 'cards' => 'Kart istatistiği', 'hakem' => 'Hakem', 'teams' => 'Takım', 'sessions' => 'Açık oturum'] as $t => $n) {
    try { $C[] = [$n, (int)db()->query("SELECT COUNT(*) FROM $t")->fetchColumn()]; } catch (Throwable $e) { }
  }
  $mb = null; try { $mb = round((float)db()->query('SELECT SUM(data_length+index_length) FROM information_schema.tables WHERE table_schema=DATABASE()')->fetchColumn() / 1048576, 1); } catch (Throwable $e) { }
  $cb = 0; foreach (glob(__DIR__ . '/cache/*') ?: [] as $f) $cb += (int)@filesize($f);
  return ['now' => $now, 'jobs' => panel_jobs(), 'lig' => $L, 'say' => panel_say(), 'cnt' => $C, 'db' => $mb, 'cache' => round($cb / 1048576, 1), 'php' => PHP_VERSION,
    'hist' => meta('hist7_done') === '1' ? 'tamam (7 yıl)' : 'iniyor', 'log' => array_slice(array_values(array_filter(explode("\n", (string)meta('log')))), 0, 60)];
}
