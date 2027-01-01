<?php
/* ikiellioran · kart sinyalleri ve canlı kart testi (25 Aralık). Doğrudan açılmaz.
   Model: iki takımın gördüğü ve rakibe gördürdüğü kart (lig ortalamasına göre), güç farkı ve ortak maç sertliği.
   Kart puanı iddaa kuralıyla sayılır: sarı 1, kırmızı 2. Tahmin ve oran maç başlayınca donar; test bu donmuş kayıtlarla yapılır. */
if (!defined('IKO')) { http_response_code(403); exit; }
require_once __DIR__ . '/hakem.php';
const KART_KT = 35, KART_KL = 40, KART_B = 0.3, KART_F = 0.05; /* 25 Aralık kör testinde (son 20 günden önceki maçlarla) seçildi */
const KART_MIN = 0.70;   /* toplam kart sinyali: 3,5 ya da 4,5 çizgisinde en olası seçenek */
const KART_LINES = ['2.5', '3.5', '4.5', '5.5'];

function migrate8() {
  if ((int)meta('schema8') === 1) return;
  db()->exec("CREATE TABLE IF NOT EXISTS kart (id VARCHAR(24) PRIMARY KEY, ts INT NOT NULL, mh DECIMAL(6,3), ma DECIMAL(6,3), p TEXT, o TEXT NULL, sk VARCHAR(16) NULL, sp DECIMAL(5,3) NULL, so DECIMAL(6,2) NULL, iid INT NULL, chk INT NOT NULL DEFAULT 0, rh TINYINT NULL, ra TINYINT NULL, upd INT, KEY(ts)) CHARSET=utf8mb4");
  meta('schema8', 1);
}
/* ortak maç sertliği g ~ Gamma(ortalama 1, varyans KART_F): [g, ağırlık] */
function kart_gam() {
  static $G = null; if ($G) return $G;
  $s = 1 / KART_F; $t = 0; $m = 0; $o = [];
  for ($i = 0; $i < 60; $i++) { $x = ($i + 0.5) * 4 / 60; $w = exp(($s - 1) * log($x) - $s * $x); $o[] = [$x, $w]; $t += $w; }
  foreach ($o as $q) $m += $q[0] * $q[1] / $t;
  $G = []; foreach ($o as $q) if ($q[1] / $t > 1e-6) $G[] = [$q[0] / $m, $q[1] / $t];
  return $G;
}
function kart_dist($mh, $ma) {
  $K = 16; $T = array_fill(0, 2 * $K + 1, 0.0);
  foreach (kart_gam() as $q) {
    $a = [exp(-$mh * $q[0])]; $b = [exp(-$ma * $q[0])];
    for ($i = 1; $i <= $K; $i++) { $a[$i] = $a[$i - 1] * $mh * $q[0] / $i; $b[$i] = $b[$i - 1] * $ma * $q[0] / $i; }
    for ($i = 0; $i <= $K; $i++) for ($j = 0; $j <= $K; $j++) $T[$i + $j] += $q[1] * $a[$i] * $b[$j];
  }
  $o = [];
  foreach (KART_LINES as $l) { $s = 0; foreach ($T as $n => $z) if ($n > (float)$l) $s += $z; $o[$l] = round($s, 4); }
  return ['u' => $o];
}
/* sezonun kartlı maçlarıyla takım, lig ve güç durumu; gün gün işlenir (aynı günün maçları birbirini görmez) */
function kart_state($rows) {
  $T = []; $L = []; $E = []; $G = [0, 0, 0];
  $byD = [];
  foreach ($rows as $r) {
    if ((int)$r['fh'] + (int)$r['fa'] === 0 && (int)$r['yh'] + (int)$r['ya'] === 0) continue; /* istatistiği boş gelen maç */
    $byD[intdiv((int)$r['ts'] + 10800, 86400)][] = $r;
  }
  ksort($byD);
  foreach ($byD as $day) {
    $D = [];
    foreach ($day as $r) $D[] = [$r, kart_lg($L, $G, $r['lg']), (($E[$r['home']] ?? 0) - ($E[$r['away']] ?? 0) + 60) / 400];
    foreach ($D as [$r, $l, $df]) {
      $h = $r['home']; $a = $r['away']; $ph = (int)$r['yh'] + 2 * (int)$r['rh']; $pa = (int)$r['ya'] + 2 * (int)$r['ra'];
      foreach ([[$h, $ph, $l[0], $pa, $l[1]], [$a, $pa, $l[1], $ph, $l[0]]] as [$t, $own, $eo, $opp, $ep]) {
        $x = $T[$t] ?? [0, 0, 0, 0, 0];
        $T[$t] = [$x[0] + 1, $x[1] + $own, $x[2] + $eo, $x[3] + $opp, $x[4] + $ep];
      }
      $x = $L[$r['lg']] ?? [0, 0, 0]; $L[$r['lg']] = [$x[0] + 1, $x[1] + $ph, $x[2] + $pa];
      $G = [$G[0] + 1, $G[1] + $ph, $G[2] + $pa];
      $ex = 1 / (1 + pow(10, -$df)); $gd = (int)$r['hs'] - (int)$r['as_']; $sc = $gd > 0 ? 1 : ($gd < 0 ? 0 : 0.5);
      $c = 24 * (1 + 0.5 * min(3, max(0, abs($gd) - 1))) * ($sc - $ex);
      $E[$h] = ($E[$h] ?? 0) + $c; $E[$a] = ($E[$a] ?? 0) - $c;
    }
  }
  return ['T' => $T, 'L' => $L, 'E' => $E, 'G' => $G];
}
function kart_lg($L, $G, $lg) {
  $l = $L[$lg] ?? [0, 0, 0]; $gh = $G[0] ? $G[1] / $G[0] : 1.9; $ga = $G[0] ? $G[2] / $G[0] : 2.2;
  return [($l[1] + KART_KL * $gh) / ($l[0] + KART_KL), ($l[2] + KART_KL * $ga) / ($l[0] + KART_KL)];
}
/* maçın beklenen kart puanı [ev, dep]; takımlardan birinin 4'ten az maçı varsa null */
function kart_mu($S, $lg, $h, $a) {
  $H = $S['T'][$h] ?? null; $A = $S['T'][$a] ?? null;
  if (!$H || !$A || $H[0] < 4 || $A[0] < 4) return null;
  $l = kart_lg($S['L'], $S['G'], $lg); $k = KART_KT * 2;
  $own = function ($x) use ($k) { return ($x[1] + $k) / ($x[2] + $k); }; $opp = function ($x) use ($k) { return ($x[3] + $k) / ($x[4] + $k); };
  $df = (($S['E'][$h] ?? 0) - ($S['E'][$a] ?? 0) + 60) / 400;
  return [$l[0] * $own($H) * $opp($A) * exp(-KART_B * ($df - 0.15)), $l[1] * $own($A) * $opp($H) * exp(KART_B * ($df - 0.15))];
}
/* iddaa maç ayrıntısındaki toplam kart Alt/Üst pazarı (st 658); taraf kart 25 Aralık'ta kaldırıldı */
function kart_odds_parse($M) {
  $o = [];
  foreach ($M as $m) {
    if ((int)($m['st'] ?? 0) !== 658) continue;
    $l = number_format((float)($m['sov'] ?? 0), 1, '.', '');
    if (!in_array($l, KART_LINES, true)) continue;
    foreach (($m['o'] ?? []) as $c) { $od = (float)($c['odd'] ?? 0); $n = trim($c['n'] ?? ''); if ($od > 1.0 && ($n === 'Alt' || $n === 'Üst')) $o["Kart $n $l"] = $od; }
  }
  return $o;
}
/* sinyal: iddaa'da oranı açık 3,5 / 4,5 seçeneklerinden en olası olan, KART_MIN ve üstü */
function kart_pick($p, $o) {
  $b = null;
  foreach (['3.5', '4.5'] as $l) foreach (['Üst' => $p['u'][$l], 'Alt' => 1 - $p['u'][$l]] as $n => $q)
    if ($q >= KART_MIN - 1e-9 && isset($o["Kart $n $l"]) && (!$b || $q > $b[1])) $b = ["Kart $n $l", round($q, 3), $o["Kart $n $l"]];
  return $b;
}
function job_kart() {
  migrate7(); migrate9(); @set_time_limit(300);
  $now = time();
  /* 1) biten maçların kart sonucu */
  db()->exec("UPDATE kart k JOIN cards c ON c.id=k.id SET k.rh=c.yh+2*COALESCE(c.rh,0), k.ra=c.ya+2*COALESCE(c.ra,0) WHERE k.rh IS NULL AND c.ok=1 AND NOT (c.yh+c.ya=0 AND COALESCE(c.fh,0)+COALESCE(c.fa,0)=0)");
  /* 2) önümüzdeki 3 günün tahminleri */
  $L = cards_leagues(all_sources()); if (!$L) return '';
  $s = db()->prepare("SELECT c.ts,c.lg,g.home,g.away,g.hs,g.as_,c.yh,c.ya,c.rh,c.ra,c.fh,c.fa FROM cards c JOIN games g ON g.id=c.id WHERE c.ok=1 AND g.hs IS NOT NULL AND c.ts>=? ORDER BY c.ts");
  $s->execute([season_start()]); $S = kart_state($s->fetchAll());
  $s = db()->prepare("SELECT g.id,g.lg,g.ts,g.home,g.away,k.rid FROM games g LEFT JOIN kart k ON k.id=g.id WHERE g.id LIKE 'e%' AND g.st='pre' AND g.ts>? AND g.ts<? AND g.lg IN (" . implode(',', array_fill(0, count($L), '?')) . ") ORDER BY g.ts");
  $s->execute(array_merge([$now, $now + 3 * 86400], $L));
  $ids = json_decode(meta('kart_ids') ?: '{}', true) ?: [];
  $up = db()->prepare('INSERT INTO kart(id,ts,mh,ma,p,iid,rf,upd) VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE ts=VALUES(ts),mh=VALUES(mh),ma=VALUES(ma),p=VALUES(p),iid=COALESCE(VALUES(iid),iid),rf=VALUES(rf),upd=VALUES(upd)');
  $n = 0;
  foreach ($s->fetchAll() as $g) {
    if (is_youth($g['home']) || is_youth($g['away'])) continue;
    $mu = kart_mu($S, $g['lg'], $g['home'], $g['away']); if (!$mu) continue;
    /* hakem belliyse beklenti hakemin kart eğilimiyle çarpılır */
    $rf = $g['rid'] ? (hakem_stat((int)$g['rid'])[3] ?? null) : null; if ($rf) { $mu[0] *= $rf; $mu[1] *= $rf; }
    $up->execute([$g['id'], (int)$g['ts'], round($mu[0], 3), round($mu[1], 3), json_encode(kart_dist($mu[0], $mu[1])), $ids[$g['id']] ?? null, $rf, $now]); $n++;
  }
  /* 3) iddaa kart oranları: 36 saat içindeki maçlar; başlamasına 2 saatten az kalanlar her turda, diğerleri 2 saatte bir */
  $s = db()->prepare('SELECT id,iid FROM kart WHERE iid IS NOT NULL AND ts>? AND ts<? AND (chk<? OR (ts<? AND chk<?)) ORDER BY ts LIMIT 60');
  $s->execute([$now, $now + 36 * 3600, $now - 7200, $now + 7200, $now - 1200]);
  $q = db()->prepare('UPDATE kart SET o=COALESCE(?,o), chk=? WHERE id=?'); $r = 0; $ok = 0; $fail = 0; $t0 = microtime(true);
  foreach ($s->fetchAll() as $g) {
    if (microtime(true) - $t0 > 60) break;
    $j = http_json('https://sportsbookv2.iddaa.com/sportsbook/event/' . (int)$g['iid'], 12);
    if (!isset($j['data']['m'])) { if (++$fail >= 3) break; continue; }
    $fail = 0; $o = kart_odds_parse($j['data']['m']); $r++; if ($o) $ok++;
    $q->execute([$o ? json_encode($o, JSON_UNESCAPED_UNICODE) : null, time(), $g['id']]);
    if (!defined('IKO_MOCK')) usleep(150000);
  }
  /* 4) sinyal: yalnızca başlamamış maçlarda güncellenir, başlayınca donar */
  $s = db()->prepare('SELECT id,p,o FROM kart WHERE ts>? AND o IS NOT NULL'); $s->execute([time()]);
  $q = db()->prepare('UPDATE kart SET sk=?,sp=?,so=? WHERE id=?'); $sn = 0;
  foreach ($s->fetchAll() as $g) {
    $p = json_decode($g['p'], true); $o = json_decode($g['o'], true) ?: [];
    $a = kart_pick($p, $o) ?: [null, null, null]; if ($a[0]) $sn++;
    $q->execute([$a[0], $a[1], $a[2], $g['id']]);
  }
  $m = "kart sinyal: $n tahmin, $r maçın oranı okundu ($ok maçta kart bahsi), $sn sinyal" . ($fail ? ", oran bülteni $fail kez yanıt vermedi" : '');
  logm($m);
  return $m;
}
/* data.php için: hakem adı, biten maçın kart puanı ve iddaa'da kart oranı açılmış maçta toplam kart olasılıkları (u: Üst) ile oranları.
   29 Aralık: 1,28–1,42 oranlı (1 Ocak: ve en az %60 olasılıklı) kart Üst bahisleri sinyallerde ve Tüm maçlar'da da gösterilir (app.js kartSig, kartBul). */
function kart_out($ids) {
  migrate9();
  $R = [];
  foreach (array_chunk($ids, 400) as $c) {
    $s = db()->prepare('SELECT k.id,k.rh,k.ra,k.p,k.o,h.n FROM kart k LEFT JOIN hakem h ON h.rid=k.rid WHERE k.id IN (' . implode(',', array_fill(0, count($c), '?')) . ')'); $s->execute($c);
    foreach ($s as $r) {
      $x = [];
      if ($r['rh'] !== null) $x['r'] = [(int)$r['rh'], (int)$r['ra']];
      if ($r['n'] !== null) $x['h'] = $r['n'];
      $o = $r['o'] ? (json_decode($r['o'], true) ?: []) : []; $u = $o ? ((json_decode($r['p'], true) ?: [])['u'] ?? []) : []; $ko = [];
      foreach ($u ? KART_LINES : [] as $l) foreach (['Üst', 'Alt'] as $y) if (($o["Kart $y $l"] ?? 0) > 1.001) $ko["Kart $y $l"] = $o["Kart $y $l"];
      if ($ko) { $x['u'] = $u; $x['o'] = $ko; }
      if ($x) $R[$r['id']] = $x;
    }
  }
  return $R;
}
function kart_won($k, $t) {
  return preg_match('/^Kart (Üst|Alt) (\d\.\d)$/u', $k, $m) && ($m[1] === 'Üst' ? $t > (float)$m[2] : $t < (float)$m[2]);
}
/* Kart sayfası: bugün ve sonraki günlerin tahminleri (bütün maçlar, oranı açılmamış olanlar da) */
function kart_liste() {
  migrate9();
  $s = db()->prepare('SELECT k.id,k.ts,k.mh,k.ma,k.p,k.o,k.rid,k.rh,k.ra,h.n,g.lg,g.home,g.away FROM kart k JOIN games g ON g.id=k.id LEFT JOIN hakem h ON h.rid=k.rid WHERE k.ts>=? ORDER BY k.ts,k.id');
  $s->execute([strtotime(today() . ' 00:00')]); $L = [];
  foreach ($s as $r) {
    $o = json_decode($r['o'] ?: '{}', true) ?: []; $ko = [];
    foreach (KART_LINES as $l) if (isset($o["Kart Üst $l"])) $ko[$l] = $o["Kart Üst $l"];
    $x = ['id' => $r['id'], 'g' => date('Y-m-d', $r['ts']), 't' => date('H:i', $r['ts']), 'c' => comp_name($r['lg']), 'h' => $r['home'], 'a' => $r['away'],
      'm' => round($r['mh'] + $r['ma'], 2), 'u' => (object)((json_decode($r['p'], true) ?: [])['u'] ?? []), 'o' => (object)$ko];
    if ($r['n'] !== null) { $q = hakem_stat((int)$r['rid']); $x['r'] = $q ? [$r['n'], $q[0], $q[1], $q[2]] : [$r['n']]; }
    if ($r['rh'] !== null) $x['s'] = (int)$r['rh'] + (int)$r['ra'];
    $L[] = $x;
  }
  return $L;
}
/* maç sayfasının kart sekmesi (Kart sayfasından ya da kart bahsi satırından girilince istenir): tahmin, iki yönün oranı, hakem ve takım istatistikleri */
function kart_mac($id) {
  migrate9();
  $s = db()->prepare('SELECT k.*,h.n,g.lg,g.home,g.away FROM kart k JOIN games g ON g.id=k.id LEFT JOIN hakem h ON h.rid=k.rid WHERE k.id=?'); $s->execute([$id]);
  $r = $s->fetch(); if (!$r) return null;
  $o = array_intersect_key(json_decode($r['o'] ?: '{}', true) ?: [], array_flip(array_merge(...array_map(function ($l) { return ["Kart Üst $l", "Kart Alt $l"]; }, KART_LINES))));
  $x = ['m' => [(float)$r['mh'], (float)$r['ma']], 'u' => (object)((json_decode($r['p'], true) ?: [])['u'] ?? []), 'o' => (object)$o];
  if ($r['rh'] !== null) $x['s'] = [(int)$r['rh'], (int)$r['ra']];
  if ($r['n'] !== null) {
    $x['r'] = ['n' => $r['n']];
    if ($q = hakem_stat((int)$r['rid'])) {
      $s = db()->prepare('SELECT SUM(kp>3.5) a,SUM(kp>4.5) b FROM hakem_mac WHERE rid=?'); $s->execute([$r['rid']]); $z = $s->fetch();
      $s = db()->prepare('SELECT d,lg,kp FROM hakem_mac WHERE rid=? AND d<? ORDER BY d DESC LIMIT 5'); $s->execute([$r['rid'], date('Y-m-d', $r['ts'])]);
      $x['r'] += ['c' => $q[0], 'o' => $q[1], 'l' => $q[2], 'f' => $q[3], 'u35' => (int)$z['a'], 'u45' => (int)$z['b'], 'son' => $s->fetchAll(PDO::FETCH_NUM)];
    }
  }
  /* istatistiği boş gelen maçlar (faul ve kart sıfır) sayılmaz */
  $ok = 'c.ok=1 AND NOT (c.yh+c.ya=0 AND COALESCE(c.fh,0)+COALESCE(c.fa,0)=0) AND c.ts>=? AND c.ts<?';
  $s = db()->prepare("SELECT COUNT(*) n,AVG(c.yh+c.ya+2*COALESCE(c.rh,0)+2*COALESCE(c.ra,0)) o FROM cards c WHERE $ok AND c.lg=?"); $s->execute([season_start(), $r['ts'], $r['lg']]);
  $z = $s->fetch(); if ((int)$z['n'] >= 10) $x['l'] = [comp_name($r['lg']), round((float)$z['o'], 2)];
  $s = db()->prepare("SELECT c.ts,g.home,g.away,c.yh,c.ya,c.rh,c.ra,c.fh,c.fa FROM cards c JOIN games g ON g.id=c.id WHERE $ok AND (g.home=? OR g.away=?) ORDER BY c.ts DESC");
  foreach (['h' => $r['home'], 'a' => $r['away']] as $k => $t) {
    $s->execute([season_start(), $r['ts'], $t, $t]);
    $T = ['n' => 0, 'k' => 0, 'r' => 0, 'y' => 0, 'kz' => 0, 'f' => 0, 'fn' => 0, 'u35' => 0, 'u45' => 0, 'vn' => 0, 'vt' => 0, 'son' => []];
    foreach ($s->fetchAll() as $g) {
      $e = $g['home'] === $t; $A = $e ? ['yh', 'rh', 'fh', 'ya', 'ra'] : ['ya', 'ra', 'fa', 'yh', 'rh'];
      $own = (int)$g[$A[0]] + 2 * (int)$g[$A[1]]; $opp = (int)$g[$A[3]] + 2 * (int)$g[$A[4]]; $tot = $own + $opp;
      $T['n']++; $T['k'] += $own; $T['r'] += $opp; $T['y'] += (int)$g[$A[0]]; $T['kz'] += (int)$g[$A[1]];
      if ($g[$A[2]] !== null) { $T['f'] += (int)$g[$A[2]]; $T['fn']++; }
      $T['u35'] += $tot > 3.5 ? 1 : 0; $T['u45'] += $tot > 4.5 ? 1 : 0;
      if ($e === ($k === 'h')) { $T['vn']++; $T['vt'] += $tot; }
      if (count($T['son']) < 5) $T['son'][] = [date('Y-m-d', $g['ts']), $e ? 'E' : 'D', $e ? $g['away'] : $g['home'], $own, $opp];
    }
    $x[$k] = $T;
  }
  return $x;
}
/* canlı test özeti: donmuş sinyaller gerçek sonuç ve gerçek iddaa oranıyla; kâr her sinyale 1 birim varsayımıyla */
function kart_ozet() {
  migrate9();
  $Z = function () { return ['n' => 0, 'w' => 0, 'p' => 0.0, 'o' => 0.0, 'k' => 0.0]; };
  $S = ['t' => $Z(), 't75' => $Z(), 'h' => $Z()]; $L = []; $pend = 0; $first = null;
  $s = db()->prepare('SELECT k.*,g.lg,g.home,g.away FROM kart k JOIN games g ON g.id=k.id WHERE k.ts<=? AND k.sk IS NOT NULL ORDER BY k.ts DESC'); $s->execute([time()]);
  foreach ($s as $r) {
    $first = (int)$r['ts'];
    if ($r['rh'] === null) { $pend++; continue; }
    $h = (int)$r['rh']; $a = (int)$r['ra'];
    $w = kart_won($r['sk'], $h + $a); $p = (float)$r['sp']; $o = (float)$r['so'];
    foreach (array_merge(['t'], $p >= 0.75 ? ['t75'] : [], $r['rf'] !== null ? ['h'] : []) as $b) { $S[$b]['n']++; $S[$b]['w'] += $w ? 1 : 0; $S[$b]['p'] += $p; $S[$b]['o'] += $o; $S[$b]['k'] += $w ? $o - 1 : -1; }
    if (count($L) < 40) $L[] = ['g' => date('Y-m-d', $r['ts']), 't' => date('H:i', $r['ts']), 'c' => comp_name($r['lg']), 'h' => $r['home'], 'a' => $r['away'], 'k' => $r['sk'], 'p' => $p, 'o' => $o, 'r' => [$h, $a], 'w' => $w];
  }
  foreach ($S as &$z) { $z['p'] = round($z['p'], 3); $z['o'] = round($z['o'], 2); $z['k'] = round($z['k'], 2); } unset($z);
  return ['from' => $first ? date('Y-m-d', $first) : null, 'bek' => $pend, 'o' => $S, 'l' => $L];
}
