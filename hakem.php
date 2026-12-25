<?php
/* ikiellioran · hakem istatistikleri (25 Aralık). Doğrudan açılmaz.
   Kaynak: Mackolik. Maç sayfasından hakem, hakemin maç listesinden (bu ve geçen sezon) maç maç kartlar okunur.
   Site hızlı istekleri 429 ile keser; bu yüzden her çalışmada az sayıda sayfa aralıklı okunur, 429 gelirse yarım saat beklenir. */
if (!defined('IKO')) { http_response_code(403); exit; }
const HAKEM_KR = 60;     /* hakem etkisi bu kadar maçlık ağırlıkla lig ortalamasına çekilir; 2025/26 maçlarıyla seçildi, 2026/27'de (555 maç) kör denendi */
const HAKEM_PER = 10;    /* çalışma başına en çok sayfa */

function migrate9() {
  if ((int)meta('schema9') === 1) return;
  migrate8();
  db()->exec("CREATE TABLE IF NOT EXISTS hakem (rid INT PRIMARY KEY, n VARCHAR(80) NOT NULL, upd INT NOT NULL DEFAULT 0, old TINYINT NOT NULL DEFAULT 0) CHARSET=utf8mb4");
  db()->exec("CREATE TABLE IF NOT EXISTS hakem_mac (mid INT PRIMARY KEY, rid INT NOT NULL, d DATE NOT NULL, lg VARCHAR(80) NOT NULL, kp TINYINT NOT NULL, KEY rid (rid), KEY lg (lg)) CHARSET=utf8mb4");
  foreach (['mk INT NULL', 'rid INT NULL', 'rchk INT NOT NULL DEFAULT 0', 'rf DECIMAL(5,3) NULL'] as $c) { try { db()->exec("ALTER TABLE kart ADD COLUMN $c"); } catch (Throwable $e) { } }
  meta('schema9', 1);
}
/* Mackolik'ten sayfa; 429 gelirse yarım saat ara verilir. Dönüş: metin, null (hata) ya da false (sınır) */
function hakem_get($url) {
  if (!defined('IKO_MOCK')) sleep(2);
  $GLOBALS['HTTP_ERR'] = '';
  $b = http_get($url, 20);
  if ($b === null && strpos((string)$GLOBALS['HTTP_ERR'], 'HTTP 429') === 0) { meta('hakem_wait', time() + 1800); return false; }
  return $b;
}
/* maç sayfasındaki orta hakem: [no, ad] (yardımcılar kalın yazılmaz) */
function hakem_parse($h) {
  return preg_match('~/Hakem/(\d+)/[^"]*"[^>]*><b>([^<]+)</b>~u', $h, $m) ? [(int)$m[1], trim(html_entity_decode($m[2], ENT_QUOTES, 'UTF-8'))] : null;
}
/* hakemin maç listesi: [maç no, tarih, lig, kart puanı]; lig adı yalnızca grubun ilk satırında yazar */
function hakem_rows($t) {
  $S = "'((?:[^'\\\\]|\\\\.)*)'"; $o = []; $lg = '';
  preg_match_all("~\\[(\\d+),'(\\d+)\\.(\\d+)\\.(\\d+)',\\d+,$S,\\d+,$S,'(\\d+) - (\\d+)[^']*',\\d+,(\\d+),(\\d+),(\\d+),(\\d+),\\{(?:c:$S)?~u", $t, $M, PREG_SET_ORDER);
  foreach ($M as $m) {
    if (isset($m[13]) && $m[13] !== '') $lg = stripslashes($m[13]);
    if ($lg === '') continue;
    $o[] = [(int)$m[1], sprintf('%04d-%02d-%02d', $m[4], $m[3], $m[2]), mb_substr($lg, 0, 80), (int)$m[9] + (int)$m[10] + 2 * ((int)$m[11] + (int)$m[12])];
  }
  return $o;
}
/* Mackolik maç numarası: günün listesinde takım adı ve saatle eşlenir */
function hakem_match($g, $j) {
  $b = null; $bs = 0;
  foreach (($j['m'] ?? []) as $r) {
    if (!is_array($r) || count($r) < 37 || (string)($r[36][11] ?? '1') !== '1') continue;
    $dt = DateTime::createFromFormat('d/m/Y H:i', trim((string)$r[35]) . ' ' . substr(trim((string)$r[16]), 0, 5));
    if (!$dt || abs($dt->getTimestamp() - $g['ts']) > 3600) continue;
    $h = iddaa_side((string)$r[2], $g['home']); $a = $h ? iddaa_side((string)$r[4], $g['away']) : 0;
    if ($h && $a && $h + $a > $bs) { $bs = $h + $a; $b = (int)$r[0]; }
  }
  return $bs >= 2 ? $b : null;
}
/* lig ortalamaları (sezon ayrımı yok): az maçlı lig genel ortalamaya çekilir */
function hakem_lig() {
  static $L = null; if ($L !== null) return $L;
  $t = 0; $n = 0; $R = db()->query('SELECT lg,COUNT(*) n,SUM(kp) s FROM hakem_mac GROUP BY lg')->fetchAll();
  foreach ($R as $r) { $n += $r['n']; $t += $r['s']; }
  $g = $n ? $t / $n : 4.2; $L = ['' => $g];
  foreach ($R as $r) $L[$r['lg']] = ($r['s'] + 20 * $g) / ($r['n'] + 20);
  return $L;
}
/* hakem özeti: [maç, maç başı kart puanı, aynı liglerin ortalaması, çarpan] */
function hakem_stat($rid) {
  static $C = []; if (array_key_exists($rid, $C)) return $C[$rid];
  $L = hakem_lig(); $n = 0; $c = 0; $e = 0;
  $s = db()->prepare('SELECT lg,COUNT(*) n,SUM(kp) s FROM hakem_mac WHERE rid=? GROUP BY lg'); $s->execute([$rid]);
  foreach ($s as $r) { $n += $r['n']; $c += $r['s']; $e += $r['n'] * ($L[$r['lg']] ?? $L['']); }
  return $C[$rid] = $n ? [$n, round($c / $n, 2), round($e / $n, 2), round(($c + 4 * HAKEM_KR) / ($e + 4 * HAKEM_KR), 3)] : null;
}
function job_hakem() {
  migrate9(); $now = time();
  if ((int)meta('hakem_wait') > $now) return '';
  @set_time_limit(180); $pg = 0; $fr = 0; $fs = 0; $D = []; $lim = false;
  /* 1) 48 saat içindeki maçların hakemi: önce kart oranı açık olanlar; maça 6 saatten az kaldıysa yarım saatte bir, değilse 4 saatte bir */
  $s = db()->prepare('SELECT k.id,k.ts,k.mk,g.home,g.away FROM kart k JOIN games g ON g.id=k.id WHERE k.rid IS NULL AND k.ts>? AND k.ts<? AND (k.rchk<? OR (k.ts<? AND k.rchk<?)) ORDER BY (k.o IS NOT NULL) DESC,k.ts LIMIT 30');
  $s->execute([$now, $now + 48 * 3600, $now - 4 * 3600, $now + 6 * 3600, $now - 1800]);
  $um = db()->prepare('UPDATE kart SET mk=? WHERE id=?'); $uc = db()->prepare('UPDATE kart SET rchk=? WHERE id=?'); $ur = db()->prepare('UPDATE kart SET rid=? WHERE id=?');
  $ih = db()->prepare('INSERT INTO hakem(rid,n) VALUES(?,?) ON DUPLICATE KEY UPDATE n=VALUES(n)');
  foreach ($s->fetchAll() as $g) {
    if ($pg >= HAKEM_PER - 4 || $lim) break;
    if (!$g['mk']) {
      $d = date('Y-m-d', $g['ts']); if (!isset($D[$d])) $D[$d] = mk_feed($d) ?: [];
      if (!$D[$d]) continue;
      $g['mk'] = hakem_match($g, $D[$d]);
      if (!$g['mk']) { $uc->execute([$now, $g['id']]); continue; }
      $um->execute([$g['mk'], $g['id']]);
    }
    $h = hakem_get('https://arsiv.mackolik.com/Match/Default.aspx?id=' . (int)$g['mk']); $pg++;
    if ($h === false) { $lim = true; break; }
    if ($h === null) continue;
    $uc->execute([$now, $g['id']]);
    if ($r = hakem_parse($h)) { $ih->execute($r); $ur->execute([$r[0], $g['id']]); $fr++; }
  }
  unset($D);
  /* 2) o hakemlerin maç listesi: geçen sezon bir kez, bu sezon 2 günde bir */
  $s = db()->prepare('SELECT DISTINCT h.rid,h.old,h.upd FROM hakem h JOIN kart k ON k.rid=h.rid WHERE k.ts>? AND (h.old=0 OR h.upd<?) ORDER BY h.upd');
  $s->execute([$now, $now - 2 * 86400]);
  $y = (int)date('Y', season_start()); $im = db()->prepare('INSERT INTO hakem_mac(mid,rid,d,lg,kp) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE rid=VALUES(rid),d=VALUES(d),lg=VALUES(lg),kp=VALUES(kp)');
  foreach ($s->fetchAll() as $r) {
    if ($pg >= HAKEM_PER || $lim) break;
    $ok = 1;
    foreach ($r['old'] ? [$y] : [$y - 1, $y] as $z) {
      $t = hakem_get('https://arsiv.mackolik.com/Referee/MatchStatistics.aspx?id=' . (int)$r['rid'] . '&season=' . $z . '/' . ($z + 1)); $pg++;
      if ($t === false) { $lim = true; $ok = 0; break; }
      if ($t === null) { $ok = 0; continue; }
      foreach (hakem_rows($t) as $m) $im->execute([$m[0], (int)$r['rid'], $m[1], $m[2], $m[3]]);
    }
    if ($ok) { db()->prepare('UPDATE hakem SET old=1,upd=? WHERE rid=?')->execute([$now, $r['rid']]); $fs++; }
  }
  if (!$pg) return '';
  $m = "hakem: $fr maçın hakemi, $fs hakemin istatistiği okundu" . ($lim ? ' · Mackolik istek sınırı, yarım saat ara' : '');
  logm($m); return $m;
}
/* kart_out için: maçların hakem özeti [ad, maç, kart ort., lig ort., çarpan] */
function hakem_out($r) { $x = $r['rid'] ? hakem_stat((int)$r['rid']) : null; return $r['rid'] ? array_merge([$r['n']], $x ?: []) : null; }
