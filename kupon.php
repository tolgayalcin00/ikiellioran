<?php
/* ikiellioran · yöneticinin paylaştığı kuponlar (26 Aralık). Doğrudan açılmaz.
   Sonuçlar sunucuda, games tablosundaki skorla kalıcı yazılır; maç bültenden düşse de kupon sonuçlu kalır. */
if (!defined('IKO')) { http_response_code(403); exit; }

function migrate_kupon() {
  if ((int)meta('schema_kupon') === 1) return;
  db()->exec("CREATE TABLE IF NOT EXISTS kuponlar (id VARCHAR(40) PRIMARY KEY, uid INT NOT NULL, g DATE NOT NULL, created INT NOT NULL, j MEDIUMTEXT NOT NULL, r CHAR(1) NULL, KEY created (created)) CHARSET=utf8mb4");
  meta('schema_kupon', 1);
}
/* biten maçta seçenek tuttu mu: true/false; bilinmiyorsa null (app.js evalBet ile aynı kurallar) */
function kupon_tuttu($k, $h, $a, $ht) {
  if (strpos($k, 'İY ') === 0) { if (!$ht) return null; $k = substr($k, strlen('İY ')); $h = (int)$ht[0]; $a = (int)$ht[1]; }
  if (preg_match('/^(Üst|Alt) (\d+\.5)$/u', $k, $m)) return $m[1] === 'Üst' ? $h + $a > (float)$m[2] : $h + $a < (float)$m[2];
  switch ($k) {
    case 'KG Var': return $h > 0 && $a > 0;
    case 'KG Yok': return !($h > 0 && $a > 0);
    case '1': return $h > $a;
    case 'X': return $h === $a;
    case '2': return $a > $h;
    case '1X': return $h >= $a;
    case 'X2': return $a >= $h;
    case '12': return $h !== $a;
  }
  return null;
}
/* mac_sonuc satırıyla: uzatmaya giden maçta 90 dakikanın skoru geçerli, o bilinmiyorsa sonuç verilmez */
function mac_tuttu($k, $g) {
  $s = $g['n9'] ?? $g['s'];
  if (!$s) return strpos($k, 'İY ') === 0 ? kupon_tuttu($k, 0, 0, $g['ht']) : null;
  return kupon_tuttu($k, $s[0], $s[1], $g['ht']);
}
/* paylaşılacak kuponu denetler; hata metni ya da temiz kayıt döner */
function kupon_temiz($d) {
  if (!is_array($d) || !is_array($d['legs'] ?? null)) return 'Kupon okunamadı.';
  $cut = function ($v, $n) { return mb_substr(trim(is_scalar($v) ? (string)$v : ''), 0, $n); };
  $L = []; $o = 1.0; $ids = [];
  foreach (array_slice($d['legs'], 0, 20) as $x) {
    if (!is_array($x)) return 'Kupon okunamadı.';
    $id = $cut($x['id'] ?? '', 40); $g = $cut($x['g'] ?? '', 10); $t = $cut($x['t'] ?? '', 5); $k = $cut($x['k'] ?? '', 30);
    if (!preg_match('/^[a-z0-9\-]{2,40}$/', $id) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $g) || $k === '' || isset($ids[$id])) return 'Kupondaki bir maç okunamadı.';
    $ids[$id] = 1;
    $or = is_numeric($x['o'] ?? null) && $x['o'] > 1 && $x['o'] < 1000 ? round((float)$x['o'], 2) : null;
    if ($or) $o *= $or;
    $p = is_numeric($x['p'] ?? null) && $x['p'] >= 0 && $x['p'] <= 1 ? round((float)$x['p'], 3) : null;
    $L[] = ['id' => $id, 'g' => $g, 't' => $t, 'h' => $cut($x['h'] ?? '', 60), 'a' => $cut($x['a'] ?? '', 60), 'c' => $cut($x['c'] ?? '', 80), 'k' => $k, 'o' => $or, 'p' => $p];
  }
  if (!$L) return 'Kuponda maç yok.';
  /* paylaşılan kupon sonradan yazılmış görünmesin: başlamış maç kabul edilmez */
  $s = db()->prepare('SELECT id,ts,st FROM games WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')'); $s->execute(array_map('strval', array_keys($ids)));
  $G = []; foreach ($s as $r) $G[$r['id']] = $r;
  foreach ($L as $x) {
    $r = $G[$x['id']] ?? null;
    $ts = $r ? (int)$r['ts'] : strtotime($x['g'] . ' ' . ($x['t'] ?: '00:00'));
    if ($ts <= time() || ($r && $r['st'] !== 'pre')) return 'Başlamış maç olduğu için paylaşılamaz: ' . $x['h'] . ' – ' . $x['a'];
  }
  $pp = array_column($L, 'p');
  return ['n' => $cut($d['n'] ?? '', 40), 'g' => min(array_column($L, 'g')), 'o' => round($o, 2), 'p' => in_array(null, $pp, true) ? null : round(array_product($pp), 4), 'legs' => $L];
}
/* biten maçların sonucu: [id => ['s' => [ev, dep], 'ht' => [..]|null, 'kr' => kart puanı]].
   Kimlik games tablosunda yoksa (elle hazırlanmış maçlar) gün ±4 ve iki takım adıyla aranır; tek eşleşme yoksa sonuç verilmez. */
function mac_sonuc($L) {
  $ids = []; foreach ($L as $l) $ids[(string)$l['id']] = $l;
  $R = []; $var = [];
  $put = function ($id, $g) use (&$R) {
    $x = json_decode($g['x'] ?: '{}', true) ?: [];
    $R[$id] = ['gid' => $g['id'], 'ts' => (int)$g['ts'], 'h' => $g['home'], 'a' => $g['away'], 's' => [(int)$g['hs'], (int)$g['as_']], 'ht' => ht_of($x, $g['hs'], $g['as_'])];
    if (($n9 = n90_of($x, $g['hs'], $g['as_'])) !== null) $R[$id]['n9'] = $n9;
  };
  foreach (array_chunk(array_map('strval', array_keys($ids)), 400) as $C) {
    $s = db()->prepare('SELECT id,ts,home,away,hs,as_,st,x FROM games WHERE id IN (' . implode(',', array_fill(0, count($C), '?')) . ')'); $s->execute($C);
    foreach ($s as $g) { $var[$g['id']] = 1; if ($g['st'] === 'post' && $g['hs'] !== null && $g['as_'] !== null) $put($g['id'], $g); }
  }
  foreach ($ids as $id => $l) {
    $t = strtotime(($l['g'] ?? '') . ' 12:00');
    if (isset($var[$id]) || !$t || $t > time() || empty($l['h']) || empty($l['a'])) continue;
    $s = db()->prepare("SELECT id,ts,home,away,hs,as_,x FROM games WHERE st='post' AND hs IS NOT NULL AND as_ IS NOT NULL AND ts BETWEEN ? AND ?"); $s->execute([$t - 4 * 86400, $t + 4 * 86400]);
    $h = toks($l['h']); $a = toks($l['a']); $E = [];
    foreach ($s as $g) if (cover($h, toks($g['home'])) >= 0.5 && cover($a, toks($g['away'])) >= 0.5) $E[] = $g;
    if (count($E) === 1) $put($id, $E[0]);
  }
  if ($R) { try { $K = kart_out(array_column($R, 'gid')); foreach ($R as $id => $r) if (isset($K[$r['gid']]['r'])) $R[$id]['kr'] = $K[$r['gid']]['r']; } catch (Throwable $e) { } }
  foreach ($R as &$r) unset($r['gid']);
  unset($r);
  return $R;
}
/* tarayıcının sorduğu sonuçlar (bültenden düşmüş maçlar); en çok 60 maç */
function sonuc_ver($in) {
  $L = [];
  foreach (array_slice(is_array($in) ? $in : [], 0, 60) as $x) {
    if (!is_array($x) || !is_string($x['id'] ?? null) || !preg_match('/^[a-z0-9\-]{2,40}$/', $x['id'])) continue;
    $L[] = ['id' => $x['id'], 'g' => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($x['g'] ?? '')) ? $x['g'] : '', 'h' => mb_substr((string)($x['h'] ?? ''), 0, 60), 'a' => mb_substr((string)($x['a'] ?? ''), 0, 60)];
  }
  return $L ? mac_sonuc($L) : [];
}
/* herkese açık liste: son 60 kupon; biten maçların sonucu burada yazılır */
function kupon_liste() {
  migrate_kupon();
  $R = db()->query('SELECT id,created,j,r FROM kuponlar ORDER BY created DESC LIMIT 60')->fetchAll();
  $K = []; $ids = [];
  foreach ($R as $r) {
    $j = json_decode($r['j'], true); if (!$j) continue;
    $K[] = ['id' => $r['id'], 'at' => (int)$r['created'], 'r' => $r['r']] + $j;
    foreach ($j['legs'] as $l) if (empty($l['r'])) $ids[(string)$l['id']] = $l;
  }
  $G = $ids ? mac_sonuc(array_values($ids)) : [];
  foreach ($K as &$c) {
    $new = false;
    foreach ($c['legs'] as &$l) {
      if (!empty($l['r']) || !isset($G[$l['id']])) continue;
      $g = $G[$l['id']];
      $w = mac_tuttu($l['k'], $g);
      if ($w === null) continue;
      $l['r'] = $w ? 'W' : 'L'; $l['s'] = $g['s'][0] . '-' . $g['s'][1]; $new = true;
    }
    unset($l);
    if (!$new) continue;
    $rs = array_map(function ($l) { return $l['r'] ?? null; }, $c['legs']);
    $c['r'] = in_array('L', $rs, true) ? 'L' : (in_array(null, $rs, true) ? null : 'W');
    $j = $c; unset($j['id'], $j['at'], $j['r']);
    db()->prepare('UPDATE kuponlar SET j=?, r=? WHERE id=?')->execute([json_encode($j, JSON_UNESCAPED_UNICODE), $c['r'], $c['id']]);
  }
  unset($c);
  return $K;
}
/* yönetici: paylaş ya da paylaşılmış kuponu güncelle (aynı kupon aynı kayda yazılır) */
function kupon_paylas($uid, $cid, $d) {
  migrate_kupon();
  if (!preg_match('/^[a-z0-9]{3,20}$/', $cid)) return ['ok' => false, 'msg' => 'Kupon okunamadı.'];
  $c = kupon_temiz($d); if (is_string($c)) return ['ok' => false, 'msg' => $c];
  $id = $uid . '-' . $cid;
  /* maçları başlamış bir paylaşım sonradan değiştirilemez */
  $s = db()->prepare('SELECT j FROM kuponlar WHERE id=?'); $s->execute([$id]); $old = $s->fetchColumn();
  if ($old && is_string($e = kupon_temiz(json_decode($old, true)))) return ['ok' => false, 'msg' => 'Paylaşılan kuponda maç başladı, artık değiştirilemez.'];
  db()->prepare('INSERT INTO kuponlar(id,uid,g,created,j) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE g=VALUES(g),created=VALUES(created),j=VALUES(j),r=NULL')
    ->execute([$id, $uid, $c['g'], time(), json_encode($c, JSON_UNESCAPED_UNICODE)]);
  return ['ok' => true, 'id' => $id];
}
/* 26 Aralık: üyelerin son 48 saatte tutan kupon, favori bahis ve favori maç sinyalleri (siteye girişteki alt uyarı).
   Tarayıcının yazdığı sonuca bakılmaz, hepsi games tablosundaki skorla hesaplanır; maç başladıktan sonra eklenen kayıt sayılmaz.
   Takım adları da games tablosundan alınır, kupona yazılan ad ve yatırım tutarı gösterilmez. Kart ve korner seçenekleri kupon_tuttu'da
   sonuçsuz kaldığı için burada hiç çıkmaz. Sonuç 3 dakika saklanır. */
function tutanlar() {
  $f = __DIR__ . '/cache/tutan2.json';
  if (is_file($f) && time() - filemtime($f) < 180 && is_array($c = json_decode((string)@file_get_contents($f), true))) return $c;
  $min = time() - 48 * 3600;
  $days = []; for ($i = 0; $i < 4; $i++) $days[] = date('Y-m-d', time() - $i * 86400);
  $s = db()->prepare('SELECT id,name,data FROM users WHERE ' . implode(' OR ', array_fill(0, count($days), 'data LIKE ?')));
  $s->execute(array_map(function ($d) { return '%"g":"' . $d . '"%'; }, $days));
  /* aday: [üye no, üye adı, tür, eklenme (sn), seçimler, oran] */
  $C = []; $ids = [];
  $leg = function ($id, $x, $k) {
    foreach (['g', 'h', 'a'] as $z) if (!is_string($x[$z] ?? null)) return null;
    if (!is_string($k) || !preg_match('/^[a-z0-9\-]{2,40}$/', (string)$id) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $x['g'])) return null;
    $o = $x['o'] ?? null;
    return ['id' => (string)$id, 'g' => $x['g'], 'h' => $x['h'], 'a' => $x['a'], 'k' => $k, 'o' => is_numeric($o) && $o > 1 && $o < 1000 ? (float)$o : null];
  };
  $add = function ($u, $t, $at, $L) use (&$C, &$ids, $days) {
    if (!$L || in_array(null, $L, true) || !is_numeric($at) || !in_array(max(array_column($L, 'g')), $days, true)) return;
    $C[] = [$u['id'], $u['name'], $t, (int)($at / 1000), $L];
    foreach ($L as $l) $ids[$l['id']] = $l;
  };
  foreach ($s as $u) {
    $d = json_decode($u['data'], true); if (!is_array($d)) continue;
    foreach (['coupons', 'bets', 'matches'] as $z) if (!is_array($d[$z] ?? null)) $d[$z] = [];
    foreach ($d['coupons'] as $c) {
      if (!is_array($c) || !is_array($c['legs'] ?? null)) continue;
      $L = []; foreach ($c['legs'] as $l) $L[] = is_array($l) ? $leg($l['id'] ?? '', $l, $l['k'] ?? null) : null;
      $add($u, 'k', $c['at'] ?? null, $L);
    }
    foreach ($d['bets'] as $b) if (is_array($b)) $add($u, 'm', $b['at'] ?? null, [$leg($b['id'] ?? '', $b, $b['k'] ?? null)]);
    foreach ($d['matches'] as $id => $m) if (is_array($m) && is_array($m['sig'] ?? null)) $add($u, 'm', $m['at'] ?? null, [$leg($id, $m, $m['sig']['k'] ?? null)]);
  }
  $G = $ids ? mac_sonuc(array_values($ids)) : [];
  $R = [];
  foreach ($C as $c) {
    list($uid, $n, $t, $at, $L) = $c; $o = 1.0; $son = 0;
    foreach ($L as $l) {
      $g = $G[$l['id']] ?? null;
      if (!$g || $at >= $g['ts'] || mac_tuttu($l['k'], $g) !== true) continue 2;
      $son = max($son, $g['ts']); $o = $o && $l['o'] ? $o * $l['o'] : null;
    }
    if ($son < $min) continue;
    $r = ['n' => $n, 't' => $t, 'ts' => $son, 'o' => $o ? round($o, 2) : null];
    if ($t === 'k') { $r['nm'] = count($L); $key = $uid . 'k' . implode(',', array_map(function ($l) { return $l['id'] . '~' . $l['k']; }, $L)); }
    else { $g = $G[$L[0]['id']]; $r += ['id' => $L[0]['id'], 'h' => $g['h'], 'a' => $g['a'], 'k' => $L[0]['k'], 's' => $g['s'][0] . '-' . $g['s'][1]]; $key = $uid . 'm' . $L[0]['id'] . '~' . $L[0]['k']; }
    if (!isset($R[$key]) || ($r['o'] && !$R[$key]['o'])) $R[$key] = ['i' => substr(md5($key), 0, 12)] + $r;
  }
  $R = array_values($R);
  /* önce kuponlar, sonra en yeni maçlar */
  usort($R, function ($a, $b) { return $a['t'] !== $b['t'] ? ($a['t'] === 'k' ? -1 : 1) : $b['ts'] - $a['ts']; });
  /* i: kaydın değişmeyen anahtarı; tarayıcı gördüğünü bununla ayırır ve yenilemede tekrar göstermez */
  $R = ['l' => array_slice($R, 0, 200)];
  if (@file_put_contents(__DIR__ . '/cache/tutan.tmp.json', json_encode($R, JSON_UNESCAPED_UNICODE)) !== false) @rename(__DIR__ . '/cache/tutan.tmp.json', $f);
  return $R;
}
