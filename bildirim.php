<?php
/* ikiellioran · üyenin kendi kuponu sonuçlanınca telefonuna tek bildirim: kazandı ya da kaybetti (26 Aralık). Doğrudan açılmaz.
   Telefona giden istek içeriksizdir: PHP 7.2'de içeriği şifrelemek için gereken ECDH yok. sw.js uyanınca yazıyı a=bilal ile sorar.
   Tablolar: abone (cihazlar), kuponbil (sonucu işlenmiş kuponlar), bildirim (gönderilen yazılar). */
if (!defined('IKO')) { http_response_code(403); exit; }
const BIL_TTL = 43200; /* sn: telefon kapalıysa sonuç 12 saat bekler */

function migrate_bil() {
  if ((int)meta('schema_bil') === 1) return;
  db()->exec("CREATE TABLE IF NOT EXISTS abone (id INT AUTO_INCREMENT PRIMARY KEY, h CHAR(64) NOT NULL UNIQUE, e TEXT NOT NULL, uid INT NOT NULL, tok CHAR(48) NOT NULL, created INT NOT NULL, son INT NOT NULL DEFAULT 0, KEY uid (uid)) CHARSET=utf8mb4");
  db()->exec("CREATE TABLE IF NOT EXISTS kuponbil (uid INT NOT NULL, cid VARCHAR(80) NOT NULL, r CHAR(1) NOT NULL, ts INT NOT NULL, PRIMARY KEY (uid, cid)) CHARSET=utf8mb4");
  db()->exec("CREATE TABLE IF NOT EXISTS bildirim (id INT AUTO_INCREMENT PRIMARY KEY, ts INT NOT NULL, sid INT NOT NULL, b VARCHAR(200) NOT NULL, m VARCHAR(300) NOT NULL, KEY sid (sid)) CHARSET=utf8mb4");
  /* gol bildiriminden geçiş: yalnızca Kuponlarım'ı (t: 4) açmış cihazlar kalır */
  try {
    db()->exec('DELETE FROM abone WHERE t&4=0'); db()->exec('UPDATE abone SET son=0'); db()->exec('ALTER TABLE abone DROP COLUMN t');
    foreach (db()->query('SELECT DISTINCT uid FROM abone')->fetchAll(PDO::FETCH_COLUMN) as $u) bil_kuponlar([(int)$u]);
  } catch (Throwable $e) { }
  db()->exec('DROP TABLE IF EXISTS golizle, gololay');
  meta('schema_bil', 1);
}

/* ---------- Web Push ---------- */
function b64u($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
/* sitenin bildirim anahtarı: bir kez üretilir, veritabanında saklanır; değişirse bütün abonelikler geçersiz kalır */
function bil_anahtar() {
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
function bil_jwt($k, $aud) {
  $t = b64u('{"typ":"JWT","alg":"ES256"}') . '.' . b64u(json_encode(['aud' => $aud, 'exp' => time() + 6 * 3600, 'sub' => 'https://yesilmavisinop.com'], JSON_UNESCAPED_SLASHES));
  if (!openssl_sign($t, $s, $k, OPENSSL_ALGO_SHA256)) throw new Exception('bildirim imzalanamadı');
  return $t . '.' . b64u(der_raw($s));
}
/* sunucu yalnızca bilinen bildirim servislerine istek atar */
function bil_adres_ok($e) {
  if (!is_string($e) || strlen($e) > 1000 || !preg_match('#^https://([a-z0-9.\-]+)/[^\s]+$#', $e, $m)) return false;
  return $m[1] === 'fcm.googleapis.com' || (bool)preg_match('/\.(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/', $m[1]);
}
/* cihazları uyandırır; [giden, hatalı] döner. Silinmiş abonelikler (404/410) temizlenir. */
function bil_gonder($S) {
  if (!$S) return [0, 0];
  list($k, $pub) = bil_anahtar(); $J = []; $ok = 0; $bad = 0; $err = '';
  foreach (array_chunk($S, 50) as $C) {
    $mh = curl_multi_init(); $H = [];
    foreach ($C as $s) {
      $aud = 'https://' . parse_url($s['e'], PHP_URL_HOST);
      if (!isset($J[$aud])) $J[$aud] = bil_jwt($k, $aud);
      $ch = curl_init($s['e']);
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '', CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 15,
        CURLOPT_HTTPHEADER => ['TTL: ' . BIL_TTL, 'Urgency: high', 'Content-Length: 0', 'Content-Type:', 'Authorization: vapid t=' . $J[$aud] . ', k=' . $pub]]);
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
  if ($err) logm('kupon bildirimi: hata ' . $err);
  return [$ok, $bad];
}

/* ---------- Cihazlar ---------- */
/* $yeni: üye düğmeye bastı; değilse sayfa açılışında kayıt yeni oturuma bağlanır. on: bu cihazda açık mı */
function bil_ac($uid, $tok, $e, $yeni) {
  migrate_bil();
  if (!bil_adres_ok($e)) return ['ok' => false, 'msg' => 'Bu tarayıcının bildirim servisi desteklenmiyor.'];
  $h = hash('sha256', $e);
  $s = db()->prepare('SELECT id,e FROM abone WHERE h=?'); $s->execute([$h]); $a = $s->fetch();
  if (!$a && !$yeni) return ['ok' => true, 'on' => false];
  /* üyenin ilk cihazıysa eskiden sonuçlanmış kuponlar sessizce işlenir, onlar için bildirim gitmez */
  $q = db()->prepare('SELECT COUNT(*) FROM abone WHERE uid=?'); $q->execute([$uid]);
  if (!(int)$q->fetchColumn()) bil_kuponlar([$uid]);
  if ($a) {
    db()->prepare('UPDATE abone SET uid=?, tok=? WHERE id=?')->execute([$uid, $tok, $a['id']]);
    return ['ok' => true, 'on' => true];
  }
  $son = (int)db()->query('SELECT COALESCE(MAX(id),0) FROM bildirim')->fetchColumn();
  db()->prepare('INSERT IGNORE INTO abone(h,e,uid,tok,created,son) VALUES(?,?,?,?,?,?)')->execute([$h, $e, $uid, $tok, time(), $son]);
  /* üye başına en çok 10 cihaz: en eskiler düşer */
  $q = db()->prepare('SELECT id FROM abone WHERE uid=? ORDER BY id DESC'); $q->execute([$uid]);
  foreach (array_slice($q->fetchAll(PDO::FETCH_COLUMN), 10) as $id) db()->prepare('DELETE FROM abone WHERE id=?')->execute([$id]);
  $s->execute([$h]); $a = $s->fetch();
  bil_yaz($a['id'], 'Bildirimler açık', 'Kuponun sonuçlanınca ve bildirimini açtığın filtreye maç uyunca buradan haber vereceğiz.');
  $r = bil_gonder([$a]);
  return ['ok' => true, 'on' => true, 'gitti' => $r[0] > 0];
}
function bil_kapat($e) { migrate_bil(); db()->prepare('DELETE FROM abone WHERE h=?')->execute([hash('sha256', (string)$e)]); return ['ok' => true]; }
function bil_yaz($sid, $b, $m) {
  db()->prepare('INSERT INTO bildirim(ts,sid,b,m) VALUES(?,?,?,?)')->execute([time(), $sid, mb_substr($b, 0, 200), mb_substr($m, 0, 300)]);
}
/* sw.js'in sorduğu yazılar. Oturum aranmaz: cihazın tahmin edilemeyen adresi anahtar yerine geçer, yalnızca o cihazın yazıları döner. */
function bil_al($e) {
  migrate_bil();
  $s = db()->prepare('SELECT id,son FROM abone WHERE h=?'); $s->execute([hash('sha256', (string)$e)]); $a = $s->fetch();
  if (!$a) return ['l' => []];
  $q = db()->prepare('SELECT id,b,m FROM bildirim WHERE sid=? AND id>? AND ts>? ORDER BY id LIMIT 10'); $q->execute([$a['id'], $a['son'], time() - BIL_TTL]);
  $L = $q->fetchAll();
  if ($L) db()->prepare('UPDATE abone SET son=GREATEST(son,?) WHERE id=?')->execute([end($L)['id'], $a['id']]);
  else { /* önceki istek hepsini almış: son yazı yeniden gösterilir (telefon, boş geçilen bildirimde izni geri alabilir) */
    $q = db()->prepare('SELECT id,b,m FROM bildirim WHERE sid=? AND ts>? ORDER BY id DESC LIMIT 1'); $q->execute([$a['id'], time() - BIL_TTL]); $L = $q->fetchAll();
  }
  /* dokununca açılacak sayfa (sw.js) */
  foreach ($L as &$x) $x['u'] = strpos($x['b'], 'Filtrene') === 0 ? 'filtre' : 'profil';
  unset($x);
  return ['l' => $L];
}

/* ---------- Kupon sonuçları ---------- */
/* app.js mkName ile aynı adlar */
function bil_secenek($k) {
  $iy = strpos($k, 'İY ') === 0; if ($iy) $k = substr($k, strlen('İY '));
  $N = ['1' => 'MS 1', 'X' => 'MS X', '2' => 'MS 2', '1X' => 'ÇŞ 1-X', 'X2' => 'ÇŞ X-2', '12' => 'ÇŞ 1-2'];
  $k = $N[$k] ?? preg_replace('/^(Üst|Alt) (\d+)\.(\d)$/u', '$2,$3 $1', $k);
  return ($iy ? 'İY ' : '') . $k;
}
/* üyelerin yeni sonuçlanan kuponlarını işler, bildirim yazılarını döner: [[üye, başlık, yazı]].
   Bir maç kaybedince kupon kaybetmiştir (kalanlar beklenmez); kazanması için bütün maçların bitmesi gerekir. Her kupon bir kez işlenir. */
function bil_kuponlar($uids) {
  $in = implode(',', array_map('intval', $uids)); $C = []; $ids = [];
  /* son 4 günde maçı olan üyeler */
  $D = []; for ($i = 0; $i < 4; $i++) $D[] = '%"g":"' . addday(today(), -$i) . '"%';
  $s = db()->prepare("SELECT id,data FROM users WHERE id IN ($in) AND (" . implode(' OR ', array_fill(0, count($D), 'data LIKE ?')) . ')'); $s->execute($D);
  $U = $s->fetchAll(); if (!$U) return [];
  $var = []; foreach (db()->query("SELECT uid,cid FROM kuponbil WHERE uid IN ($in)") as $r) $var[$r['uid'] . '|' . $r['cid']] = 1;
  foreach ($U as $u) {
    $d = json_decode($u['data'], true);
    foreach (is_array($d['coupons'] ?? null) ? $d['coupons'] : [] as $cid => $c) {
      $cid = (string)$cid;
      if (strlen($cid) > 80 || isset($var[$u['id'] . '|' . $cid]) || !is_array($c['legs'] ?? null) || !$c['legs']) continue;
      foreach ($c['legs'] as $l) foreach (['id', 'g', 'h', 'a', 'k'] as $z) if (!is_array($l) || !isset($l[$z]) || !is_scalar($l[$z])) continue 3;
      if (max(array_column($c['legs'], 'g')) < addday(today(), -3)) continue;
      $C[] = [(int)$u['id'], $cid, $c];
      foreach ($c['legs'] as $l) $ids[(string)$l['id']] = $l;
    }
  }
  $G = $ids ? mac_sonuc(array_values($ids)) : []; $O = [];
  $put = db()->prepare('INSERT IGNORE INTO kuponbil(uid,cid,r,ts) VALUES(?,?,?,?)');
  foreach ($C as $x) {
    list($uid, $cid, $c) = $x; $bek = 0; $kay = []; $son = 0;
    foreach ($c['legs'] as $l) {
      $g = $G[(string)$l['id']] ?? null; $w = null;
      if ($g) { $w = kupon_tuttu((string)$l['k'], $g['s'][0], $g['s'][1], $g['ht']); $son = max($son, $g['ts']); }
      /* sunucunun hesaplayamadığı seçenekte (kart, korner) tarayıcının yazdığı sonuç geçerlidir */
      if ($w === null && in_array($l['r'] ?? '', ['W', 'L'], true)) $w = $l['r'] === 'W';
      if ($w === null) $bek++;
      elseif (!$w) $kay[] = ($g ? $g['h'] . ' ' . implode('-', $g['s']) . ' ' . $g['a'] : $l['h'] . ' – ' . $l['a']) . ' (' . bil_secenek((string)$l['k']) . ')';
    }
    if (!$kay && $bek) continue;
    $put->execute([$uid, $cid, $kay ? 'L' : 'W', time()]);
    /* maçlar bittikten sonra kaydedilmiş kuponun haberi olmaz */
    if (!$put->rowCount() || (is_numeric($c['at'] ?? null) && $son && $c['at'] / 1000 > $son + 7200)) continue;
    $ad = trim(is_scalar($c['n'] ?? null) ? (string)$c['n'] : ''); $n = count($c['legs']);
    $m = ($ad !== '' ? $ad . ' · ' : '') . $n . ' maç' . (is_numeric($c['o'] ?? null) && $c['o'] > 1 ? ' · toplam oran ' . f2((float)$c['o']) : '');
    $O[] = $kay ? [$uid, 'Kuponun kaybetti', $m . ' · Tutmayan: ' . implode(', ', array_slice($kay, 0, 2)) . (count($kay) > 2 ? ' ve ' . (count($kay) - 2) . ' maç daha' : '')]
      : [$uid, 'Kuponun kazandı', $m . ' · ' . ($n > 1 ? 'Bütün maçlar tuttu' : 'Maç tuttu')];
  }
  return $O;
}
/* skorlar tazelendikten sonra çalışır; kaynağa ayrıca istek atmaz */
function job_bildirim() {
  migrate_bil();
  /* çıkış yapılan cihaza gönderilmez (oturum kaydı silinmiştir) */
  $A = []; foreach (db()->query('SELECT a.id,a.e,a.uid FROM abone a JOIN sessions s ON s.token=a.tok') as $r) $A[(int)$r['uid']][] = $r;
  if (!$A) return '';
  $O = bil_kuponlar(array_keys($A)); if (!$O) return '';
  $git = [];
  foreach ($O as $o) foreach ($A[$o[0]] as $c) { bil_yaz($c['id'], $o[1], $o[2]); $git[$c['id']] = $c; }
  $r = bil_gonder(array_values($git));
  db()->prepare('DELETE FROM bildirim WHERE ts<?')->execute([time() - 7 * 86400]);
  $m = 'kupon bildirimi: ' . count($O) . " kupon, {$r[0]} cihaza gitti" . ($r[1] ? ", {$r[1]} cihaza gitmedi" : '');
  logm($m);
  return $m;
}
