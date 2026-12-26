<?php
/* ikiellioran · Öneriler'deki maçlarda gol bildirimi (26 Aralık). Doğrudan açılmaz.
   Telefona giden istek içeriksizdir: PHP 7.2'de içeriği şifrelemek için gereken ECDH yok. sw.js uyanınca golü a=golal ile sorar.
   Tablolar: abone (cihazlar), golizle (maçın bildirilen son skoru), gololay (gönderilen bildirimler). */
if (!defined('IKO')) { http_response_code(403); exit; }
const GOL_TTL = 900; /* sn: bundan eski gol artık gönderilmez */

function migrate_gol() {
  if ((int)meta('schema_gol') === 1) return;
  db()->exec("CREATE TABLE IF NOT EXISTS abone (id INT AUTO_INCREMENT PRIMARY KEY, h CHAR(64) NOT NULL UNIQUE, e TEXT NOT NULL, uid INT NOT NULL, tok CHAR(48) NOT NULL, created INT NOT NULL, son INT NOT NULL DEFAULT 0, KEY uid (uid)) CHARSET=utf8mb4");
  db()->exec("CREATE TABLE IF NOT EXISTS golizle (gid VARCHAR(24) PRIMARY KEY, hs TINYINT NOT NULL, as_ TINYINT NOT NULL, st VARCHAR(4) NOT NULL, upd INT NOT NULL) CHARSET=utf8mb4");
  db()->exec("CREATE TABLE IF NOT EXISTS gololay (id INT AUTO_INCREMENT PRIMARY KEY, ts INT NOT NULL, sid INT NOT NULL DEFAULT 0, mac VARCHAR(40) NOT NULL, b VARCHAR(200) NOT NULL, m VARCHAR(300) NOT NULL, KEY ts (ts)) CHARSET=utf8mb4");
  meta('schema_gol', 1);
}

/* ---------- Web Push ---------- */
function b64u($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
/* sitenin bildirim anahtarı: bir kez üretilir, veritabanında saklanır; değişirse bütün abonelikler geçersiz kalır */
function gol_anahtar() {
  $p = meta('vapid');
  if (!$p) {
    $k = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
    if (!$k || !openssl_pkey_export($k, $p) || !$p) throw new Exception('bildirim anahtarı üretilemedi: ' . openssl_error_string());
    /* aynı anda iki istek üretirse ilk yazılan geçerli olur */
    db()->prepare('INSERT IGNORE INTO meta(k,v) VALUES(?,?)')->execute(['vapid', $p]);
    $p = meta('vapid');
  }
  $k = openssl_pkey_get_private($p); $d = $k ? openssl_pkey_get_details($k) : null;
  if (!$d) throw new Exception('bildirim anahtarı okunamadı');
  /* açık anahtar, SPKI kaydının son 65 baytıdır (04 | x | y) */
  return [$k, b64u(substr(base64_decode(preg_replace('/-----[^-]+-----|\s/', '', $d['key'])), -65))];
}
/* openssl'in DER imzasını JWT'nin istediği 64 baytlık r|s biçimine çevirir */
function der_raw($d) {
  $o = ''; $i = 2;
  for ($n = 0; $n < 2; $n++) { $l = ord($d[$i + 1]); $o .= str_pad(ltrim(substr($d, $i + 2, $l), "\0"), 32, "\0", STR_PAD_LEFT); $i += 2 + $l; }
  return $o;
}
function gol_jwt($k, $aud) {
  $t = b64u('{"typ":"JWT","alg":"ES256"}') . '.' . b64u(json_encode(['aud' => $aud, 'exp' => time() + 6 * 3600, 'sub' => 'https://yesilmavisinop.com'], JSON_UNESCAPED_SLASHES));
  if (!openssl_sign($t, $s, $k, OPENSSL_ALGO_SHA256)) throw new Exception('bildirim imzalanamadı');
  return $t . '.' . b64u(der_raw($s));
}
/* sunucu yalnızca bilinen bildirim servislerine istek atar */
function gol_adres_ok($e) {
  if (!is_string($e) || strlen($e) > 1000 || !preg_match('#^https://([a-z0-9.\-]+)/[^\s]+$#', $e, $m)) return false;
  return $m[1] === 'fcm.googleapis.com' || (bool)preg_match('/\.(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/', $m[1]);
}
/* cihazları uyandırır; [giden, hatalı] döner. Silinmiş abonelikler (404/410) temizlenir. */
function gol_gonder($S) {
  if (!$S) return [0, 0];
  list($k, $pub) = gol_anahtar(); $J = []; $ok = 0; $bad = 0; $err = '';
  foreach (array_chunk($S, 50) as $C) {
    $mh = curl_multi_init(); $H = [];
    foreach ($C as $s) {
      $aud = 'https://' . parse_url($s['e'], PHP_URL_HOST);
      if (!isset($J[$aud])) $J[$aud] = gol_jwt($k, $aud);
      $ch = curl_init($s['e']);
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '', CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 15,
        CURLOPT_HTTPHEADER => ['TTL: ' . GOL_TTL, 'Urgency: high', 'Content-Length: 0', 'Content-Type:', 'Authorization: vapid t=' . $J[$aud] . ', k=' . $pub]]);
      curl_multi_add_handle($mh, $ch); $H[] = [$ch, $s];
    }
    do { $r = curl_multi_exec($mh, $run); if ($run) curl_multi_select($mh, 1); } while ($run && $r === CURLM_OK);
    foreach ($H as $x) {
      $c = (int)curl_getinfo($x[0], CURLINFO_HTTP_CODE);
      if ($c >= 200 && $c < 300) $ok++;
      else {
        $bad++;
        if ($c === 404 || $c === 410) db()->prepare('DELETE FROM abone WHERE id=?')->execute([$x[1]['id']]);
        else $err = parse_url($x[1]['e'], PHP_URL_HOST) . ' HTTP ' . $c . ' ' . mb_substr(trim(curl_error($x[0]) ?: strip_tags((string)curl_multi_getcontent($x[0]))), 0, 100);
      }
      curl_multi_remove_handle($mh, $x[0]); curl_close($x[0]);
    }
    curl_multi_close($mh);
  }
  if ($err) logm('gol bildirimi: hata ' . $err);
  return [$ok, $bad];
}

/* ---------- Cihazlar ---------- */
/* $yeni: üye düğmeye bastı (deneme bildirimi gider); değilse sayfa açılışında kayıt tazelenir */
function gol_ac($uid, $tok, $e, $yeni) {
  migrate_gol();
  if (!gol_adres_ok($e)) return ['ok' => false, 'msg' => 'Bu tarayıcının bildirim servisi desteklenmiyor.'];
  $h = hash('sha256', $e); $son = (int)db()->query('SELECT COALESCE(MAX(id),0) FROM gololay')->fetchColumn();
  db()->prepare('INSERT INTO abone(h,e,uid,tok,created,son) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE uid=VALUES(uid),tok=VALUES(tok)')->execute([$h, $e, $uid, $tok, time(), $son]);
  /* üye başına en çok 10 cihaz: en eskiler düşer */
  $s = db()->prepare('SELECT id FROM abone WHERE uid=? ORDER BY id DESC'); $s->execute([$uid]);
  foreach (array_slice($s->fetchAll(PDO::FETCH_COLUMN), 10) as $id) db()->prepare('DELETE FROM abone WHERE id=?')->execute([$id]);
  if (!$yeni) return ['ok' => true];
  $s = db()->prepare('SELECT id,e FROM abone WHERE h=?'); $s->execute([$h]); $a = $s->fetch();
  gol_olay($a['id'], '', 'Gol bildirimleri açık', 'Öneriler\'deki maçlarda gol olunca buradan haber vereceğiz.');
  $r = gol_gonder([$a]);
  return ['ok' => true, 'gitti' => $r[0] > 0];
}
function gol_kapat($e) { migrate_gol(); db()->prepare('DELETE FROM abone WHERE h=?')->execute([hash('sha256', (string)$e)]); return ['ok' => true]; }
function gol_olay($sid, $mac, $b, $m) {
  db()->prepare('INSERT INTO gololay(ts,sid,mac,b,m) VALUES(?,?,?,?,?)')->execute([time(), $sid, $mac, mb_substr($b, 0, 200), mb_substr($m, 0, 300)]);
}
/* sw.js'in sorduğu bildirimler. Oturum aranmaz: cihazın tahmin edilemeyen adresi anahtar yerine geçer, yalnızca gol yazısı döner. */
function gol_al($e) {
  migrate_gol();
  $s = db()->prepare('SELECT id,son FROM abone WHERE h=?'); $s->execute([hash('sha256', (string)$e)]); $a = $s->fetch();
  if (!$a) return ['l' => []];
  $q = db()->prepare('SELECT id,mac,b,m FROM gololay WHERE id>? AND ts>? AND sid IN (0,?) ORDER BY id LIMIT 10'); $q->execute([$a['son'], time() - GOL_TTL, $a['id']]);
  $L = $q->fetchAll();
  if ($L) db()->prepare('UPDATE abone SET son=GREATEST(son,?) WHERE id=?')->execute([end($L)['id'], $a['id']]);
  else { /* önceki istek hepsini almış: aynı bildirim yeniden gösterilir (telefon, boş geçilen bildirimde izni geri alabilir) */
    $q = db()->prepare('SELECT id,mac,b,m FROM gololay WHERE ts>? AND sid IN (0,?) ORDER BY id DESC LIMIT 1'); $q->execute([time() - GOL_TTL, $a['id']]); $L = $q->fetchAll();
  }
  return ['l' => $L];
}

/* ---------- Gol takibi ---------- */
/* app.js mkName ile aynı adlar */
function gol_secenek($k) {
  $iy = strpos($k, 'İY ') === 0; if ($iy) $k = substr($k, strlen('İY '));
  $N = ['1' => 'MS 1', 'X' => 'MS X', '2' => 'MS 2', '1X' => 'Çifte şans 1X', 'X2' => 'Çifte şans X2', '12' => 'Çifte şans 12'];
  $k = $N[$k] ?? preg_replace('/^(Üst|Alt) (\d+)\.(\d)$/u', '$2,$3 $1', $k);
  return ($iy ? 'İY ' : '') . $k;
}
/* yakın önerilerin games kaydı: [games.id => öneri]. Elle hazırlanmış maç (kimliği games'te yok) gün ve takım adıyla bulunur. */
function gol_maclar() {
  $s = db()->prepare("SELECT id,g,k,h,a FROM tips WHERE g BETWEEN ? AND ? AND k<>''"); $s->execute([addday(today(), -1), addday(today(), 1)]);
  $T = $s->fetchAll(); if (!$T) return [];
  $s = db()->prepare('SELECT id,lg,ts,home,away,hs,as_,st,x FROM games WHERE ts BETWEEN ? AND ?'); $s->execute([strtotime(addday(today(), -1) . ' 00:00'), strtotime(addday(today(), 2) . ' 00:00')]);
  $G = []; foreach ($s as $g) $G[$g['id']] = $g;
  $R = [];
  foreach ($T as $t) {
    $g = $G[$t['id']] ?? null;
    if (!$g) {
      $h = toks($t['h']); $a = toks($t['a']); $E = [];
      foreach ($G as $x) if (date('Y-m-d', $x['ts']) === $t['g'] && cover($h, toks($x['home'])) >= 0.5 && cover($a, toks($x['away'])) >= 0.5) $E[] = $x;
      if (count($E) !== 1) continue;
      $g = $E[0];
    }
    $R[$g['id']] = $g + ['tip' => $t];
  }
  return $R;
}
/* skoru kaynaktan tazeler: yalnızca önerilen maçların ligi ve günü okunur */
function gol_oku($A) {
  $src = all_sources(); $Q = []; $MK = [];
  foreach ($A as $id => $g) {
    $s = $src[$g['lg']] ?? ''; if ($s === '') continue;
    if (strpos($s, 'mk:') === 0) { $MK[date('Y-m-d', $g['ts'])][$id] = 1; continue; }
    /* ESPN günü ABD doğu saatine göredir */
    $d = new DateTime('@' . $g['ts']); $d->setTimezone(new DateTimeZone('America/New_York'));
    $Q[$g['lg'] . '|' . $d->format('Ymd')] = [$g['lg'], $s, $d->format('Ymd')];
  }
  foreach ($Q as $q) { $j = http_json(espn_url($q[1], $q[2], $q[2]), 12); if ($j && isset($j['events'])) espn_store($q[0], $j['events']); }
  $o = [];
  $s = db()->prepare('SELECT id,hs,as_,st,x FROM games WHERE id IN (' . implode(',', array_fill(0, count($A), '?')) . ')'); $s->execute(array_map('strval', array_keys($A)));
  foreach ($s as $r) if ($r['hs'] !== null && $r['as_'] !== null) $o[$r['id']] = [(int)$r['hs'], (int)$r['as_'], $r['st'], json_decode($r['x'] ?: '{}', true) ?: []];
  /* Türkiye Kupası: games'e yalnızca biten skor yazılır, canlı skor doğrudan Mackolik'ten okunur */
  foreach ($MK as $d => $ids) {
    $j = mk_feed($d);
    foreach (($j['m'] ?? []) as $r) {
      if (!is_array($r) || count($r) < 37 || !isset($ids['k' . $r[0]])) continue;
      $c = (int)$r[5]; $tx = trim((string)$r[6]);
      $st = $tx === 'MS' || $c === 4 ? 'post' : (in_array($c, [1, 3, 5, 20], true) || $tx === 'IY' || $tx === 'UZ' ? 'in' : 'pre');
      if ($st !== 'pre') $o['k' . $r[0]] = [(int)$r[12], (int)$r[13], $st, []];
    }
  }
  return $o;
}
/* bildirim yazısı; $e bildirilen son skor, $y yeni skor */
function gol_yazi($g, $e, $y) {
  $sk = $g['home'] . ' ' . $y[0] . '-' . $y[1] . ' ' . $g['away']; $on = 'Öneri: ' . gol_secenek($g['tip']['k']);
  $n = $y[0] + $y[1] - $e[0] - $e[1];
  if ($y[0] < $e[0] || $y[1] < $e[1]) return ['Skor düzeltildi: ' . $sk, 'Önceki skor ' . $e[0] . '-' . $e[1] . ' idi. ' . $on];
  $E = array_values(array_filter($y[3]['ev'] ?? [], function ($v) { return in_array($v['k'] ?? '', ['g', 'p', 'o'], true); }));
  $w = [];
  /* golcüler yalnızca gol sayısı skorla tutuyorsa yazılır */
  if (count($E) === $y[0] + $y[1]) foreach (array_slice($E, -$n) as $v)
    $w[] = trim(($v['m'] ?? '') . ' ' . ($v['p'] ?? '')) . ($v['k'] === 'p' ? ' (penaltı)' : ($v['k'] === 'o' ? ' (kendi kalesine)' : ''));
  $w = array_filter($w);
  if (!$w) $w = [implode(' ve ', array_filter([$y[0] > $e[0] ? $g['home'] : '', $y[1] > $e[1] ? $g['away'] : ''])) . ' attı'];
  return ['GOL! ' . $sk, implode(', ', $w) . ' · ' . $on];
}
function job_gol() {
  migrate_gol(); $now = time();
  $M = gol_maclar(); if (!$M) return '';
  $Z = []; $s = db()->prepare('SELECT gid,hs,as_,st,upd FROM golizle WHERE gid IN (' . implode(',', array_fill(0, count($M), '?')) . ')'); $s->execute(array_map('strval', array_keys($M)));
  foreach ($s as $r) $Z[$r['gid']] = $r;
  $put = db()->prepare('INSERT INTO golizle(gid,hs,as_,st,upd) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE hs=VALUES(hs),as_=VALUES(as_),st=VALUES(st),upd=VALUES(upd)');
  $A = [];
  foreach ($M as $id => $g) {
    $z = $Z[$id] ?? null;
    if (!$z && $g['st'] === 'pre' && $g['ts'] > $now) { $put->execute([$id, 0, 0, 'pre', $now]); continue; }
    if ($g['ts'] > $now || $g['ts'] < $now - 4 * 3600 || $g['st'] === 'pp' || ($z && $z['st'] === 'post')) continue;
    $A[$id] = $g;
  }
  if (!$A) return '';
  $n = 0;
  foreach (gol_oku($A) as $id => $y) {
    if ($y[2] !== 'in' && $y[2] !== 'post') continue;
    $z = $Z[$id] ?? null;
    /* takibe maç sırasında başlandıysa (öneri sonradan eklendi) o ana kadarki goller bildirilmez */
    $yeni = $z && ((int)$z['hs'] !== $y[0] || (int)$z['as_'] !== $y[1]);
    /* maç bitmiş ve uzun süredir bakılmamışsa gol eskidir */
    if ($yeni && ($y[2] === 'in' || $now - (int)$z['upd'] <= 600)) {
      list($b, $m) = gol_yazi($A[$id], [(int)$z['hs'], (int)$z['as_']], $y);
      gol_olay(0, $A[$id]['tip']['id'], $b, $m); $n++;
    }
    $put->execute([$id, $y[0], $y[1], $y[2], $now]);
  }
  if (!$n) return '';
  /* çıkış yapılan cihaza gönderilmez (oturum kaydı silinmiştir) */
  $r = gol_gonder(db()->query('SELECT a.id,a.e FROM abone a JOIN sessions s ON s.token=a.tok')->fetchAll());
  db()->prepare('DELETE FROM gololay WHERE ts<?')->execute([$now - 7 * 86400]);
  $m = "gol bildirimi: $n olay, {$r[0]} cihaza gitti" . ($r[1] ? ", {$r[1]} cihaza gitmedi" : '');
  logm($m);
  return $m;
}
