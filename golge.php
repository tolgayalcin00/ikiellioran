<?php
/* ikiellioran · gizli deneme (25 Aralık): şut, isabetli şut ve korner verisiyle yeniden ayarlanmış model.
   Sitede hiçbir yerde gösterilmez; yaklaşan lig maçlarının tahminini `golge` tablosuna yazar, maç başlayınca tahmin donar.
   Karşılaştırma: api.php?a=golge (yalnızca toplamlar). Katsayılar 2017/18'den beri 19 ligin maçlarıyla bulundu. */
if (!defined('IKO')) { http_response_code(403); exit; }
const GOLGE_RHO = -0.10;
/* Poisson regresyonu; log(gol) = toplam. Sıra: sabit, ev sahibi, M3 kendi, M3 rakip, lig ort,
   gol [attığı, rakibin yediği, yediği, rakibin attığı], sonra aynı sırayla şut, isabetli şut, korner */
const GOLGE_W = [-0.01127, 0.21065, 0.22767, -0.08734, 0.45456, 0.19595, 0.13135, -0.08862, -0.07116,
  0.2579, 0.31347, -0.14838, -0.17519, 0.16705, 0.05202, 0.01199, 0.0249, 0.22293, 0.1826, -0.06911, -0.02508];

function migrate11() {
  if ((int)meta('schema11') === 1) return;
  db()->exec('CREATE TABLE IF NOT EXISTS golge (id VARCHAR(24) PRIMARY KEY, ts INT, lh DECIMAL(5,3), la DECIMAL(5,3), upd INT, KEY ts (ts)) CHARSET=utf8mb4');
  meta('schema11', 1);
}
/* bir maçın yeni beklentisi [ev, deplasman]; yalnızca maç saatinden önceki maçlar kullanılır. Veri yetmezse null. */
function golge_model($G, $GP, $g, $HH, $byT) {
  $p = model_dom3($G, $g, $HH, $byT, false); if (!$p) return null;
  $lg = $g['lg']; $ts = $g['ts']; $ST = ['sh', 'sot', 'c'];
  static $C = []; $ck = $lg . '|' . $ts;
  if (!isset($C[$ck])) {
    $b = []; $n = 0; $s = 0; $T = [];
    foreach ($ST as $k) $b[$k] = [0, 0];
    foreach ($GP as $z) if ($z['lg'] === $lg && $z['ts'] < $ts && $z['st'] === 'post' && $z['hs'] !== null && golge_ok($z)) foreach ($ST as $k) { $b[$k][0] += 2; $b[$k][1] += $z['xd'][$k][0] + $z['xd'][$k][1]; }
    foreach ($G as $z) {
      if ($z['lg'] !== $lg || $z['ts'] >= $ts || $z['st'] !== 'post' || $z['hs'] === null) continue;
      $n++; $s += $z['hs'] + $z['as_']; $T[$z['home']][] = [$z, 0]; $T[$z['away']][] = [$z, 1];
    }
    if (count($C) > 40) $C = [];
    $C[$ck] = [$b, $n ? $s / $n / 2 : 0, $T];
  }
  [$b, $avg, $T] = $C[$ck];
  if ($b['sh'][0] < 100 || $avg <= 0 || !$b['sot'][1] || !$b['c'][1]) return null;
  /* takım: her istatistikte [ürettiği, izin verdiği], lig ortalamasına oranı (3 maçlık ortalamaya çekme) */
  $F = function ($t) use ($T, $b, $avg, $ST) {
    $L = $T[$t] ?? []; $q = [0, 0]; $n = 0; $x = []; foreach ($ST as $k) $x[$k] = [0, 0];
    foreach ($L as [$z, $i]) {
      $q[0] += $i ? $z['as_'] : $z['hs']; $q[1] += $i ? $z['hs'] : $z['as_'];
      if (golge_ok($z)) { $n++; foreach ($ST as $k) { $x[$k][0] += $z['xd'][$k][$i]; $x[$k][1] += $z['xd'][$k][1 - $i]; } }
    }
    if ($n < 3) return null;
    $o = [[($q[0] + 3 * $avg) / (count($L) + 3) / $avg, ($q[1] + 3 * $avg) / (count($L) + 3) / $avg]];
    foreach ($ST as $k) { $m = $b[$k][1] / $b[$k][0]; $o[] = [max(0.15, ($x[$k][0] + 3 * $m) / ($n + 3) / $m), max(0.15, ($x[$k][1] + 3 * $m) / ($n + 3) / $m)]; }
    return $o;
  };
  $H = $F($g['home']); $A = $F($g['away']); if (!$H || !$A) return null;
  $calc = function ($own, $opp, $me, $he, $home) use ($avg) {
    $v = [1, $home, log($own), log($opp), log($avg)];
    foreach ($me as $i => $z) array_push($v, log($z[0]), log($he[$i][1]), log($z[1]), log($he[$i][0]));
    $s = 0; foreach ($v as $i => $y) $s += $y * GOLGE_W[$i];
    return max(0.1, min(5, exp($s)));
  };
  return [$calc($p['lh'], $p['la'], $H, $A, 1), $calc($p['la'], $p['lh'], $A, $H, 0)];
}
function golge_ok($z) { $x = $z['xd']; return isset($x['sh'], $x['sot'], $x['c']) && $x['sh'][0] + $x['sh'][1] > 0; }
/* build_base sonunda çağrılır: önümüzdeki 2 günün maçları */
function golge_yaz($G, $GP, $HHM, $byT, $pk) {
  migrate11(); $now = time(); $n = 0;
  $q = db()->prepare('INSERT INTO golge(id,ts,lh,la,upd) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE ts=VALUES(ts),lh=VALUES(lh),la=VALUES(la),upd=VALUES(upd)');
  foreach ($G as $g) {
    if ($g['ts'] <= $now || $g['ts'] > $now + 2 * 86400 || $g['st'] !== 'pre' || !is_league($g['lg']) || !in_bulletin($g['lg']) || is_youth($g['home']) || is_youth($g['away'])) continue;
    $r = golge_model($G, $GP, $g, $HHM[$pk($g['home'], $g['away'])] ?? [], $byT);
    if ($r) { $q->execute([$g['id'], $g['ts'], round($r[0], 3), round($r[1], 3), $now]); $n++; }
  }
  meta('golge_last', date('Y-m-d H:i', $now) . ' · ' . $n . ' maç');
}
/* sitedeki sinyal kuralı (app.js sigItems, YORAN ve YMIN ile aynı): oranı 1,28–1,42, olasılığı en az %60 olan 2,5 Üst, KG Var, MS 1, MS 2 içinden modelin en olası bulduğu */
function golge_sinyal($lh, $la, $rho, $I) {
  $P = side_p($lh, $la, $rho); $b = null;
  $p = ['Üst 2.5' => 1 - pois_cdf($lh + $la, 2), 'KG Var' => (1 - exp(-$lh)) * (1 - exp(-$la)), '1' => $P['1'], '2' => $P['2']];
  foreach ($p as $k => $v) { $o = $I[$k] ?? 0; if ($o >= 1.28 - 1e-9 && $o <= 1.42 + 1e-9 && round($v * 100) >= 60 && (!$b || $v > $b[1])) $b = [(string)$k, $v]; }
  return $b;
}
/* 28 Aralık'a kadarki kural (app.js sigEski): 2,5 Üst / KG Var ≥ %70, maç sonucu ≥ %70, yoksa çifte şans ≥ %80; en olası tek seçenek */
function golge_eski($lh, $la, $rho) {
  $t = $lh + $la; $o = ['Üst 2.5' => 1 - pois_cdf($t, 2), 'KG Var' => (1 - exp(-$lh)) * (1 - exp(-$la))];
  arsort($o); $k = key($o); $b = $o[$k] >= 0.7 - 1e-9 ? [$k, $o[$k]] : null;
  $P = side_p($lh, $la, $rho); $s = side_pick($P);
  if ($s && (!$b || $P[$s] > $b[1])) $b = [$s, $P[$s]];
  return $b;
}
function golge_tuttu($k, $h, $a) {
  switch ($k) { case 'Üst 2.5': return $h + $a > 2; case 'KG Var': return $h > 0 && $a > 0; case '1': return $h > $a; case '2': return $a > $h; case '1X': return $h >= $a; default: return $a >= $h; }
}
/* aynı maçlarda iki modelin sinyalleri: n sinyal, w tutan, p beklenen; on/ow/k yalnızca iddaa oranı olanlar (kâr 1 birimle) */
function golge_ozet() {
  migrate11();
  $B = json_decode(@file_get_contents(__DIR__ . '/cache/base.json') ?: '{}', true) ?: []; $rho = $B['cal']['side']['rho'] ?? -0.05; unset($B);
  $col = ['Üst 2.5' => 'o25', 'KG Var' => 'kgv', '1' => 'ms1', '2' => 'ms2', '1X' => 'c1x', 'X2' => 'cx2'];
  $R = ['bugun' => ['mevcut' => [], 'yeni' => []], 'eski' => ['mevcut' => [], 'yeni' => []]]; $ll = ['mevcut' => 0.0, 'yeni' => 0.0]; $n = 0; $from = null;
  $s = db()->prepare("SELECT s.ts,s.lh,s.la,g.hs,g.as_,g.x,p.j,o.o25,o.kgv,o.ms1,o.ms2,o.c1x,o.cx2 FROM golge s JOIN games g ON g.id=s.id JOIN preds p ON p.id=s.id LEFT JOIN odds o ON o.id=s.id WHERE g.st='post' AND g.hs IS NOT NULL AND s.ts<? ORDER BY s.ts");
  $s->execute([time()]);
  foreach ($s as $r) {
    $p = json_decode($r['j'], true); $m = !empty($p['m3']['lh']) ? $p['m3'] : $p; if (empty($m['lh']) || empty($m['la'])) continue;
    $n9 = n90_of(json_decode($r['x'] ?: '{}', true) ?: [], $r['hs'], $r['as_']); if ($n9 === 0) continue;
    if ($n9) { $r['hs'] = $n9[0]; $r['as_'] = $n9[1]; }
    $n++; $from = $from ?: date('Y-m-d', $r['ts']); $h = (int)$r['hs']; $a = (int)$r['as_']; $I = [];
    foreach ($col as $kk => $cc) $I[$kk] = (float)($r[$cc] ?? 0);
    foreach (['mevcut' => [(float)$m['lh'], (float)$m['la'], $rho], 'yeni' => [(float)$r['lh'], (float)$r['la'], GOLGE_RHO]] as $k => $v) {
      $P = side_p($v[0], $v[1], $v[2]); $ll[$k] -= log(max(1e-6, $P[$h > $a ? '1' : ($h == $a ? 'X' : '2')]));
      foreach (['bugun' => golge_sinyal($v[0], $v[1], $v[2], $I), 'eski' => golge_eski($v[0], $v[1], $v[2])] as $kr => $b) { if (!$b) continue;
      $w = golge_tuttu($b[0], $h, $a) ? 1 : 0; $od = (float)($r[$col[$b[0]]] ?? 0);
      foreach (['tüm', $b[0]] as $t) {
        $z = $R[$kr][$k][$t] ?? ['n' => 0, 'w' => 0, 'p' => 0.0, 'on' => 0, 'ow' => 0, 'k' => 0.0];
        $z['n']++; $z['w'] += $w; $z['p'] = round($z['p'] + $b[1], 3);
        if ($od > 1.001) { $z['on']++; $z['ow'] += $w; $z['k'] = round($z['k'] + ($w ? $od - 1 : -1), 2); }
        $R[$kr][$k][$t] = $z;
      }
      }
    }
  }
  $q = db()->prepare('SELECT COUNT(*) FROM golge WHERE ts>=?'); $q->execute([time()]);
  return ['basla' => $from, 'biten' => $n, 'bekleyen' => (int)$q->fetchColumn(), 'son_calisma' => meta('golge_last'), 'ms_kayip' => $n ? ['mevcut' => round($ll['mevcut'] / $n, 4), 'yeni' => round($ll['yeni'] / $n, 4)] : null, 'sinyal' => $R['bugun'], 'sinyal_eski' => $R['eski']];
}
