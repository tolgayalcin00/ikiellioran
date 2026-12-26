<?php
/* ikiellioran · oranın verdiği olasılık, oranın ilk hâli ve üyelerin kendi filtreleri (27 Aralık). Doğrudan açılmaz.
   Tablolar: oran_ilk (maçın ilk okunan oranları), filtre (üyenin kuralı), filtrebil (haber verilmiş maçlar). */
if (!defined('IKO')) { http_response_code(403); exit; }

function migrate12() {
  if ((int)meta('schema12') === 1) return;
  db()->exec('CREATE TABLE IF NOT EXISTS oran_ilk (id VARCHAR(24) PRIMARY KEY, j TEXT NOT NULL, ts INT NOT NULL, KEY ts (ts)) CHARSET=utf8mb4');
  db()->exec('CREATE TABLE IF NOT EXISTS filtre (id INT AUTO_INCREMENT PRIMARY KEY, uid INT NOT NULL, j TEXT NOT NULL, bil TINYINT NOT NULL DEFAULT 0, created INT NOT NULL, KEY uid (uid)) CHARSET=utf8mb4');
  db()->exec('CREATE TABLE IF NOT EXISTS filtrebil (fid INT NOT NULL, gid VARCHAR(24) NOT NULL, ts INT NOT NULL, PRIMARY KEY (fid, gid), KEY ts (ts)) CHARSET=utf8mb4');
  meta('schema12', 1);
}
const ORAN_AD = ['o25' => 'Üst 2.5', 'o35' => 'Üst 3.5', 'u25' => 'Alt 2.5', 'u35' => 'Alt 3.5', 'kgv' => 'KG Var', 'kgy' => 'KG Yok', 'ms1' => '1', 'msx' => 'X', 'ms2' => '2', 'c1x' => '1X', 'c12' => '12', 'cx2' => 'X2'];

/* ---------- Oranın ilk hâli ---------- */
/* $L: [maç => [seçenek => oran]]. Seçenek ilk kez görüldüğünde yazılır, sonra değişmez. */
function oran_ilk_yaz($L) {
  if (!$L) return;
  migrate12(); $now = time();
  $q = db()->prepare('INSERT INTO oran_ilk(id,j,ts) VALUES(?,?,?) ON DUPLICATE KEY UPDATE j=VALUES(j)');
  foreach (array_chunk($L, 400, true) as $C) {
    $s = db()->prepare('SELECT id,j FROM oran_ilk WHERE id IN (' . implode(',', array_fill(0, count($C), '?')) . ')'); $s->execute(array_map('strval', array_keys($C)));
    $V = []; foreach ($s as $r) $V[$r['id']] = json_decode($r['j'], true) ?: [];
    foreach ($C as $id => $o) { $e = $V[$id] ?? []; $y = $e + $o; if (count($y) > count($e)) $q->execute([(string)$id, json_encode($y, JSON_UNESCAPED_UNICODE), $now]); }
  }
  db()->prepare('DELETE FROM oran_ilk WHERE ts<?')->execute([$now - 60 * 86400]);
}
/* ilk oranı şimdikinden farklı olan seçenekler: [maç => [seçenek => ilk oran]] */
function oran_ilk_fark($ids, $idd) {
  migrate12(); $R = [];
  foreach (array_chunk($ids, 400) as $C) {
    $s = db()->prepare('SELECT id,j FROM oran_ilk WHERE id IN (' . implode(',', array_fill(0, count($C), '?')) . ')'); $s->execute($C);
    foreach ($s as $r) foreach (json_decode($r['j'], true) ?: [] as $k => $o) if (isset($idd[$r['id']][$k]) && abs($idd[$r['id']][$k] - $o) > 0.005) $R[$r['id']][$k] = $o;
  }
  return $R;
}

/* ---------- Olasılıklar (app.js fairP, legP ve kuralUy ile aynı) ---------- */
/* oranlardan pay çıkarılınca kalan olasılık; karşı seçeneğin oranı yoksa null */
function fair_p($I, $k) {
  $v = function ($x) use ($I) { return isset($I[$x]) && $I[$x] > 1.001 ? 1 / $I[$x] : null; };
  $k = (string)$k;
  if (in_array($k, ['1', 'X', '2', '1X', 'X2', '12'], true)) {
    $a = $v('1'); $x = $v('X'); $b = $v('2'); if (!$a || !$x || !$b) return null;
    $P = ['1' => $a, 'X' => $x, '2' => $b, '1X' => $a + $x, 'X2' => $x + $b, '12' => $a + $b];
    return $P[$k] / ($a + $x + $b);
  }
  $C = ['KG Var' => 'KG Yok', 'KG Yok' => 'KG Var'];
  $t = $C[$k] ?? (strpos($k, 'Üst ') === 0 ? 'Alt ' . substr($k, strlen('Üst ')) : 'Üst ' . substr($k, strlen('Alt ')));
  $a = $v($k); $b = $v($t);
  return $a && $b ? $a / ($a + $b) : null;
}
function model_p($lh, $la, $rho, $k) {
  if (preg_match('/^(Üst|Alt) (\d)\.5$/u', $k, $m)) { $a = pois_cdf($lh + $la, (int)$m[2]); return $m[1] === 'Alt' ? $a : 1 - $a; }
  if ($k === 'KG Var' || $k === 'KG Yok') { $p = (1 - exp(-$lh)) * (1 - exp(-$la)); return $k === 'KG Var' ? $p : 1 - $p; }
  return side_p($lh, $la, $rho)[$k];
}
const FLT_K = ['Üst 2.5', 'Üst 3.5', 'Alt 2.5', 'KG Var', 'MS', 'ÇŞ'];
const FLT_PAY = 0.05; /* oran onayı: oranın olasılığı istenen yüzdenin en çok 5 puan altında olabilir */
/* maç kurala uyuyorsa [seçenek, olasılık, oran], uymuyorsa null */
function kural_uy($f, $lh, $la, $rho, $lig, $I) {
  if (!empty($f['lg']) && $f['lg'] !== $lig) return null;
  $k = $f['k'];
  if ($k === 'MS' || $k === 'ÇŞ') { $P = side_p($lh, $la, $rho); $k = $k === 'MS' ? ($P['1'] >= $P['2'] ? '1' : '2') : ($P['1X'] >= $P['X2'] ? '1X' : 'X2'); $p = $P[$k]; }
  else $p = model_p($lh, $la, $rho, $k);
  $o = $I[$k] ?? null;
  if ($p < $f['p'] - 1e-9 || !$o || $o <= 1.001 || $o < $f['o'] - 1e-9) return null;
  if (!empty($f['on'])) { $q = fair_p($I, $k); if ($q === null || $q < $f['p'] - FLT_PAY - 1e-9) return null; }
  return [(string)$k, $p, $o];
}

/* ---------- Üyenin filtreleri ---------- */
function filtre_temiz($f) {
  if (!is_array($f) || !in_array($f['k'] ?? null, FLT_K, true) || !is_numeric($f['p'] ?? null) || !is_numeric($f['o'] ?? null)) return null;
  return ['k' => $f['k'], 'p' => max(0.4, min(0.95, round((float)$f['p'], 2))), 'o' => max(0.0, min(20.0, round((float)$f['o'], 2))), 'lg' => mb_substr(is_string($f['lg'] ?? null) ? $f['lg'] : '', 0, 60), 'on' => empty($f['on']) ? 0 : 1];
}
function filtre_liste($uid) {
  migrate12(); $L = [];
  $s = db()->prepare('SELECT id,j,bil FROM filtre WHERE uid=? ORDER BY id'); $s->execute([$uid]);
  foreach ($s as $r) if ($f = json_decode($r['j'], true)) $L[] = ['id' => (int)$r['id'], 'f' => $f, 'bil' => (int)$r['bil']];
  return $L;
}
function filtre_kaydet($uid, $id, $f, $bil) {
  migrate12();
  $f = filtre_temiz($f); if (!$f) return ['ok' => false, 'msg' => 'Filtre okunamadı.'];
  $j = json_encode($f, JSON_UNESCAPED_UNICODE); $L = filtre_liste($uid);
  if ($id) {
    if (!in_array($id, array_column($L, 'id'), true)) return ['ok' => false, 'msg' => 'Filtre bulunamadı.'];
    db()->prepare('UPDATE filtre SET j=?, bil=? WHERE id=? AND uid=?')->execute([$j, $bil, $id, $uid]);
  } else {
    foreach ($L as $x) if ($x['f'] == $f) return ['ok' => false, 'msg' => 'Bu filtre zaten kayıtlı.'];
    if (count($L) >= 10) return ['ok' => false, 'msg' => 'En çok 10 filtre kaydedilebilir.'];
    db()->prepare('INSERT INTO filtre(uid,j,bil,created) VALUES(?,?,?,?)')->execute([$uid, $j, $bil, time()]);
    $id = (int)db()->lastInsertId();
  }
  /* üye şu an uyan maçları ekranda görüyor; bildirim yalnızca bundan sonra çıkanlar için gider */
  if ($bil) filtre_yeni([['id' => $id, 'f' => $f]], filtre_maclar());
  return ['ok' => true, 'l' => filtre_liste($uid)];
}
function filtre_sil($uid, $id) {
  migrate12();
  $s = db()->prepare('DELETE FROM filtre WHERE id=? AND uid=?'); $s->execute([$id, $uid]);
  if ($s->rowCount()) db()->prepare('DELETE FROM filtrebil WHERE fid=?')->execute([$id]);
  return ['ok' => true, 'l' => filtre_liste($uid)];
}

/* ---------- Bildirim ---------- */
/* önümüzdeki 36 saatte başlayacak, oranı olan maçlar */
function filtre_maclar() {
  $B = json_decode(@file_get_contents(__DIR__ . '/cache/base.json'), true) ?: [];
  $rho = $B['cal']['side']['rho'] ?? -0.05; $now = time(); $M = [];
  foreach ($B['m'] ?? [] as $m) {
    $ts = strtotime($m['g'] . ' ' . ($m['t'] ?? ''));
    if (!$ts || $ts < $now + 600 || $ts > $now + 36 * 3600) continue;
    $b = !empty($m['m3']['lh']) ? $m['m3'] : $m;
    if (empty($b['lh']) || empty($b['la'])) continue;
    $M[$m['id']] = ['ts' => $ts, 't' => $m['t'], 'g' => $m['g'], 'h' => $m['h'], 'a' => $m['a'], 'lg' => explode(' · ', $m['c'])[0], 'lh' => (float)$b['lh'], 'la' => (float)$b['la'], 'rho' => (float)$rho, 'o' => []];
  }
  if (!$M) return [];
  $s = db()->prepare('SELECT * FROM odds WHERE id IN (' . implode(',', array_fill(0, count($M), '?')) . ')'); $s->execute(array_map('strval', array_keys($M)));
  foreach ($s as $r) foreach (ORAN_AD as $c => $k) if (isset($r[$c])) $M[$r['id']]['o'][$k] = (float)$r[$c];
  return array_filter($M, function ($m) { return (bool)$m['o']; });
}
/* $F filtrelerine ilk kez uyan maçları işaretleyip döner: [filtre => [[maç, seçenek, oran]]] */
function filtre_yeni($F, $M) {
  $R = []; $q = db()->prepare('INSERT IGNORE INTO filtrebil(fid,gid,ts) VALUES(?,?,?)');
  foreach ($F as $f) foreach ($M as $id => $m) {
    $u = kural_uy($f['f'], $m['lh'], $m['la'], $m['rho'], $m['lg'], $m['o']); if (!$u) continue;
    $q->execute([$f['id'], $id, time()]);
    if ($q->rowCount()) $R[$f['id']][] = [$id, $u[0], $u[2]];
  }
  return $R;
}
/* oran ya da bülten yenilendikçe: yeni uyan maçlar üye başına tek bildirimde toplanır. Gece (23.00–09.00) beklenir. */
function job_filtre() {
  $sa = (int)date('G'); if ($sa < 9 || $sa >= 23) return '';
  migrate12(); migrate_bil();
  $A = []; foreach (db()->query('SELECT a.id,a.e,a.uid FROM abone a JOIN sessions s ON s.token=a.tok WHERE a.uid IN (SELECT uid FROM filtre WHERE bil=1)') as $r) $A[(int)$r['uid']][] = $r;
  if (!$A) return '';
  $F = []; foreach (db()->query('SELECT id,uid,j FROM filtre WHERE bil=1 AND uid IN (' . implode(',', array_keys($A)) . ')') as $r) if ($f = json_decode($r['j'], true)) $F[(int)$r['uid']][] = ['id' => (int)$r['id'], 'f' => $f];
  $M = filtre_maclar(); $git = []; $n = 0;
  foreach ($F as $uid => $L) {
    $U = []; foreach (filtre_yeni($L, $M) as $x) foreach ($x as $u) $U[$u[0] . '~' . $u[1]] = $u;
    if (!$U) continue;
    uasort($U, function ($a, $b) use ($M) { return $M[$a[0]]['ts'] - $M[$b[0]]['ts']; });
    $S = []; foreach (array_slice($U, 0, 3) as $u) { $m = $M[$u[0]]; $S[] = ($m['g'] === today() ? '' : 'yarın ') . $m['t'] . ' ' . $m['h'] . ' – ' . $m['a'] . ' (' . bil_secenek($u[1]) . ', ' . f2($u[2]) . ')'; }
    $c = count($U); $n += $c;
    foreach ($A[$uid] as $d) { bil_yaz($d['id'], $c > 1 ? "Filtrene uyan $c maç var" : 'Filtrene uyan maç çıktı', implode(', ', $S) . ($c > 3 ? ' ve ' . ($c - 3) . ' maç daha' : '')); $git[$d['id']] = $d; }
  }
  db()->prepare('DELETE FROM filtrebil WHERE ts<?')->execute([time() - 7 * 86400]);
  if (!$git) return '';
  $r = bil_gonder(array_values($git));
  $m = "filtre bildirimi: $n maç, {$r[0]} cihaza gitti" . ($r[1] ? ", {$r[1]} cihaza gitmedi" : '');
  logm($m);
  return $m;
}
