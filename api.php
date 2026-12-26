<?php
/* ikiellioran · hesap API'si (profil ve favoriler MySQL'de) ve ziyaretle tetiklenen güncelleme (a=tick). */
define('IKO', 1);
require __DIR__ . '/jobs.php';
require __DIR__ . '/panel.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function out($a, $code = 200) { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_UNICODE); }
$a = $_GET['a'] ?? '';

try {
  if ($a === 'tick') {
    /* Yanıtı hemen gönder, işi arka planda yap (cron kurulmamışsa güncellemeyi ziyaretler yürütür). */
    ignore_user_abort(true);
    $body = json_encode(['ok' => true]);
    header('Content-Length: ' . strlen($body));
    header('Connection: close');
    echo $body;
    if (function_exists('fastcgi_finish_request')) fastcgi_finish_request(); else { @ob_end_flush(); @flush(); }
    /* 26 Aralık hız: son 20 saniyede (cron ya da başka sekme) bakıldıysa veritabanına hiç gidilmez */
    $f = __DIR__ . '/cache/tick.json';
    if ((int)@filemtime($f) > time() - 20) exit;
    @touch($f);
    @set_time_limit(600);
    run_due();
    exit;
  }

  /* ziyaret sayacı (25 Aralık): yalnızca günlük toplamlar */
  if ($a === 'say') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') { out(['ok' => false], 405); exit; }
    $in = json_decode(file_get_contents('php://input', false, null, 0, 4000) ?: '{}', true);
    if (is_array($in)) say_add($in);
    out(['ok' => true]); exit;
  }
  /* içerik yalnızca giriş yapana (26 Aralık) */
  if (in_array($a, ['kuponlar', 'tutan', 'sonuc', 'kart', 'kartmac', 'gecmis'], true) && !oturum_var()) { out(['ok' => false, 'err' => 'oturum'], 401); exit; }
  /* paylaşılan kuponlar (26 Aralık) */
  if ($a === 'kuponlar') { out(['l' => kupon_liste()]); exit; }
  /* üyelerin son 48 saatte tutanları: girişteki alt uyarı (26 Aralık) */
  if ($a === 'tutan') { out(tutanlar()); exit; }
  /* bültenden düşmüş maçların sonucu: profildeki açık kupon ve bahisler için (26 Aralık) */
  if ($a === 'sonuc') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') { out(['ok' => false], 405); exit; }
    $in = json_decode(file_get_contents('php://input', false, null, 0, 20000) ?: '{}', true);
    out(['r' => (object)sonuc_ver($in['l'] ?? null)]); exit;
  }
  /* Kart sayfasının listesi (25 Aralık) */
  if ($a === 'kart') { header('Cache-Control: private, max-age=120'); out(['l' => kart_liste()]); exit; }
  if ($a === 'kartmac') { $x = kart_mac(substr((string)($_GET['id'] ?? ''), 0, 24)); header('Cache-Control: private, max-age=120'); out(['x' => $x]); exit; }
  /* kupon bildirimi: telefon uyanınca gösterilecek yazıyı sorar (26 Aralık); golal: telefonda kalmış eski sw.js */
  if ($a === 'bilal' || $a === 'golal') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') { out(['ok' => false], 405); exit; }
    $in = json_decode(file_get_contents('php://input', false, null, 0, 4000) ?: '{}', true);
    out(bil_al(is_string($in['e'] ?? null) ? $in['e'] : '')); exit;
  }
  /* biten maçların eksik oranlarını tamamlama durumu (27 Aralık; yalnızca gün ve sayılar) */
  if ($a === 'orandurum') {
    $L = array_values(preg_grep('/eski oran/', array_slice(explode("\n", (string)meta('log')), 0, 400)));
    out(['gun' => meta('eo_son'), 'son_deneme' => (int)meta('t_eo') ? date('Y-m-d H:i:s', (int)meta('t_eo')) : null, 'kalan' => count(eski_oran_gun()), 'gecmis' => meta('gecmis_day'), 'kayit' => array_slice($L, 0, 10)]); exit;
  }
  /* gizli model denemesi: iki modelin sinyal toplamları (yalnızca sayılar) */
  if ($a === 'golge') { out(golge_ozet()); exit; }
  /* kart verisi toplama durumu (24 Aralık; yalnızca sayılar) */
  if ($a === 'kartdurum') {
    migrate7();
    $r = db()->query("SELECT COUNT(*) n, SUM(ok) v, SUM(ref IS NOT NULL) h, MIN(CASE WHEN ok=1 THEN ts END) a, MAX(CASE WHEN ok=1 THEN ts END) b, AVG(CASE WHEN ok=1 THEN yh+ya END) y, AVG(CASE WHEN ok=1 THEN rh+ra END) k FROM cards")->fetch();
    $q = db()->prepare("SELECT COUNT(*) FROM games WHERE id LIKE 'e%' AND st='post' AND ts>=?"); $q->execute([season_start()]);
    /* kalan: kapsanan liglerde hiç okunmamış maç sayısı (job_cards ile aynı ölçüt); 0 olunca toplama bitmiştir */
    $L = cards_leagues(all_sources()); $kalan = 0;
    if ($L) {
      $k = db()->prepare("SELECT COUNT(*) FROM games g LEFT JOIN cards c ON c.id=g.id WHERE g.id LIKE 'e%' AND g.st='post' AND g.lg IN (" . implode(',', array_fill(0, count($L), '?')) . ") AND g.ts>=? AND g.ts<? AND c.id IS NULL");
      $k->execute(array_merge($L, [season_start(), time() - 3 * 3600])); $kalan = (int)$k->fetchColumn();
    }
    out(['espn_mac' => (int)$q->fetchColumn(), 'kalan' => $kalan, 'okunan' => (int)$r['n'], 'kartli' => (int)$r['v'], 'hakemli' => (int)$r['h'], 'ilk' => $r['a'] ? date('Y-m-d', $r['a']) : null, 'son' => $r['b'] ? date('Y-m-d', $r['b']) : null, 'ort_sari' => $r['y'] !== null ? round((float)$r['y'], 2) : null, 'ort_kirmizi' => $r['k'] !== null ? round((float)$r['k'], 3) : null, 'son_calisma' => json_decode(meta('cards_last') ?: 'null', true)]);
    exit;
  }
  /* Geçmiş sayfası (23 Aralık): son 60 günün kör yeniden hesaplanmış maçları; dosya yoksa bir kez burada üretilir */
  if ($a === 'gecmis') {
    $f = __DIR__ . '/cache/gecmis.json';
    if (!is_file($f) && lock_get('gecmis', 600)) { @set_time_limit(600); $r = build_gecmis(); if ($r >= 0) meta('gecmis_day', today()); lock_free('gecmis'); }
    if (!is_file($f)) { out(['pending' => 1]); exit; }
    header('Cache-Control: private, max-age=600');
    readfile($f);
    exit;
  }

  $in = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];
  $tok = $_SERVER['HTTP_X_TOKEN'] ?? '';
  $user = function () use ($tok) {
    if (!preg_match('/^[a-f0-9]{48}$/', $tok)) return null;
    $s = db()->prepare('SELECT u.id,u.name,u.data,u.role,u.seen FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=?');
    $s->execute([$tok]); $u = $s->fetch();
    if ($u) {
      db()->prepare('UPDATE sessions SET seen=? WHERE token=?')->execute([time(), $tok]);
      /* ziyaret: gün başına bir kez sayılır */
      $nd = !$u['seen'] || date('Y-m-d', (int)$u['seen']) !== date('Y-m-d');
      db()->prepare('UPDATE users SET seen=?' . ($nd ? ', visits=visits+1' : '') . ' WHERE id=?')->execute([time(), $u['id']]);
    }
    else oturum_unut($tok);
    return $u ?: null;
  };
  migrate();
  $admin = function () use ($user) { $u = $user(); return $u && (int)$u['role'] === 1 ? $u : null; };
  $okName = function ($n) { return is_string($n) && preg_match('/^[\p{L}\p{N} _.\-]{2,24}$/u', $n); };
  $newSession = function ($uid) {
    $t = bin2hex(random_bytes(24));
    db()->prepare('INSERT INTO sessions(token,uid,created,seen) VALUES(?,?,?,?)')->execute([$t, $uid, time(), time()]);
    oturum_cerez($t);
    return $t;
  };
  $clean = function ($d) {
    if (!is_array($d)) return '{}';
    $j = json_encode(['name' => (string)($d['name'] ?? ''), 'created' => (int)($d['created'] ?? 0), 'matches' => (object)($d['matches'] ?? []), 'coupons' => (object)($d['coupons'] ?? []), 'bets' => (object)($d['bets'] ?? []), 'cats' => array_values(array_filter(is_array($d['cats'] ?? null) ? $d['cats'] : [], 'is_array'))], JSON_UNESCAPED_UNICODE);
    return strlen($j) > 400000 ? null : $j;
  };
  if ($_SERVER['REQUEST_METHOD'] !== 'POST' && $a !== 'me') { out(['ok' => false, 'err' => 'POST gerekli'], 405); exit; }

  switch ($a) {
    case 'register': {
      $n = trim((string)($in['name'] ?? '')); $p = (string)($in['pass'] ?? '');
      if (!$okName($n)) { out(['ok' => false, 'msg' => 'Kullanıcı adı 2–24 karakter olmalı; harf, rakam, boşluk, nokta, tire.']); break; }
      if (strlen($p) < 6 || strlen($p) > 72) { out(['ok' => false, 'msg' => 'Şifre en az 6 karakter olmalı.']); break; }
      $s = db()->prepare('SELECT id FROM users WHERE name=?'); $s->execute([$n]);
      if ($s->fetch()) { out(['ok' => false, 'msg' => 'Bu kullanıcı adı alınmış. Senin hesabınsa "Giriş yap"ı kullan.']); break; }
      $d = $clean($in['data'] ?? []) ?? '{}';
      db()->prepare('INSERT INTO users(name,pass,data,created) VALUES(?,?,?,?)')->execute([$n, password_hash($p, PASSWORD_DEFAULT), $d, time()]);
      $uid = (int)db()->lastInsertId();
      out(['ok' => true, 'token' => $newSession($uid), 'name' => $n, 'data' => json_decode($d)]);
      break;
    }
    case 'login': {
      $n = trim((string)($in['name'] ?? '')); $p = (string)($in['pass'] ?? '');
      $s = db()->prepare('SELECT id,name,pass,data,role FROM users WHERE name=?'); $s->execute([$n]); $u = $s->fetch();
      if (!$u || !password_verify($p, $u['pass'])) { sleep(1); out(['ok' => false, 'msg' => 'Kullanıcı adı ya da şifre yanlış.']); break; }
      out(['ok' => true, 'token' => $newSession((int)$u['id']), 'name' => $u['name'], 'role' => (int)($u['role'] ?? 0), 'data' => json_decode($u['data'] ?: '{}')]);
      break;
    }
    case 'me': {
      $u = $user(); if (!$u) { oturum_unut($tok); oturum_unut($_COOKIE[OTURUM_CK] ?? ''); out(['ok' => false, 'err' => 'oturum']); break; }
      oturum_cerez($tok);
      out(['ok' => true, 'name' => $u['name'], 'role' => (int)$u['role'], 'data' => json_decode($u['data'] ?: '{}')]);
      break;
    }
    /* ---- yönetim (yalnızca role=1) ---- */
    case 'tip_set': {
      $u = $admin(); if (!$u) { out(['ok' => false, 'err' => 'yetki'], 403); break; }
      $id = (string)($in['id'] ?? ''); $k = trim((string)($in['k'] ?? '')); $note = trim((string)($in['note'] ?? ''));
      if (!preg_match('/^[a-z0-9\-]{2,40}$/', $id)) { out(['ok' => false, 'msg' => 'Geçersiz maç.']); break; }
      if ($k === '' && $note === '') { out(['ok' => false, 'msg' => 'Bir seçenek ya da not yaz.']); break; }
      $g = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($in['g'] ?? '')) ? $in['g'] : date('Y-m-d');
      $cut = function ($v, $n) { return mb_substr(trim((string)$v), 0, $n); };
      db()->prepare('INSERT INTO tips(id,g,k,note,h,a,t,c,by_,created,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE k=VALUES(k),note=VALUES(note),by_=VALUES(by_),upd=VALUES(upd),r=NULL')
        ->execute([$id, $g, $cut($k, 30), $cut($note, 400), $cut($in['h'] ?? '', 60), $cut($in['a'] ?? '', 60), $cut($in['t'] ?? '', 8), $cut($in['c'] ?? '', 80), $u['name'], time(), time()]);
      @unlink(__DIR__ . '/cache/out.js'); /* öneri hemen görünsün */
      out(['ok' => true]);
      break;
    }
    case 'tip_del': {
      $u = $admin(); if (!$u) { out(['ok' => false, 'err' => 'yetki'], 403); break; }
      db()->prepare('DELETE FROM tips WHERE id=?')->execute([(string)($in['id'] ?? '')]);
      @unlink(__DIR__ . '/cache/out.js');
      out(['ok' => true]);
      break;
    }
    case 'kupon_set': {
      $u = $admin(); if (!$u) { out(['ok' => false, 'err' => 'yetki'], 403); break; }
      out(kupon_paylas((int)$u['id'], (string)($in['cid'] ?? ''), $in['c'] ?? null));
      break;
    }
    case 'kupon_del': {
      $u = $admin(); if (!$u) { out(['ok' => false, 'err' => 'yetki'], 403); break; }
      migrate_kupon();
      db()->prepare('DELETE FROM kuponlar WHERE id=?')->execute([(string)($in['id'] ?? '')]);
      out(['ok' => true]);
      break;
    }
    case 'tip_res': { /* biten önerinin sonucu kalıcı yazılır (bülten günleri geçince de istatistikte kalsın) */
      $u = $admin(); if (!$u) { out(['ok' => false, 'err' => 'yetki'], 403); break; }
      foreach ((array)($in['list'] ?? []) as $x) {
        if (!is_array($x) || !in_array($x['r'] ?? '', ['W', 'L'], true)) continue;
        db()->prepare('UPDATE tips SET r=?, s=? WHERE id=?')->execute([$x['r'], mb_substr((string)($x['s'] ?? ''), 0, 9), (string)($x['id'] ?? '')]);
      }
      out(['ok' => true]);
      break;
    }
    case 'admin': {
      $u = $admin(); if (!$u) { out(['ok' => false, 'err' => 'yetki'], 403); break; }
      $L = []; $SS = [];
      foreach (db()->query('SELECT uid,COUNT(*) n FROM sessions GROUP BY uid') as $r) $SS[(int)$r['uid']] = (int)$r['n'];
      foreach (db()->query('SELECT id,name,role,created,seen,visits,data FROM users ORDER BY id DESC LIMIT 2000') as $r) {
        $d = json_decode($r['data'] ?: '{}', true) ?: [];
        $L[] = ['id' => (int)$r['id'], 'name' => $r['name'], 'role' => (int)$r['role'], 'created' => (int)$r['created'], 'seen' => (int)$r['seen'], 'visits' => (int)$r['visits'],
          'bets' => array_values($d['bets'] ?? []), 'nm' => count($d['matches'] ?? []), 'nk' => count($d['coupons'] ?? []), 'os' => $SS[(int)$r['id']] ?? 0, 'mi' => array_slice(array_map('strval', array_keys($d['matches'] ?? [])), -100)];
      }
      $T = db()->query('SELECT id,g,k,note,h,a,t,c,by_,upd,r,s FROM tips ORDER BY g DESC, t DESC LIMIT 500')->fetchAll();
      /* ayrıntılar okunamazsa üyeler ve öneriler yine açılsın */
      try { $X = panel_info(); } catch (Throwable $e) { $X = null; logm('panel: hata ' . $e->getMessage()); }
      out(['ok' => true, 'users' => $L, 'tips' => $T, 'x' => $X]);
      break;
    }
    case 'save': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      $d = $in['data'] ?? null; if (is_array($d)) $d['name'] = $u['name'];
      $j = $clean($d); if ($j === null) { out(['ok' => false, 'msg' => 'Favori listesi çok büyük.']); break; }
      db()->prepare('UPDATE users SET data=? WHERE id=?')->execute([$j, $u['id']]);
      out(['ok' => true]);
      break;
    }
    /* kupon bildirimi: anahtar, cihaz kaydı, kapatma (26 Aralık) */
    case 'bilkey': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      out(['ok' => true, 'k' => bil_anahtar()[1]]);
      break;
    }
    case 'bilac': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      out(bil_ac((int)$u['id'], $tok, $in['e'] ?? null, !empty($in['yeni'])));
      break;
    }
    case 'bilkapat': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      out(bil_kapat($in['e'] ?? ''));
      break;
    }
    /* üyenin kendi filtreleri (27 Aralık) */
    case 'filtreler': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      out(['ok' => true, 'l' => filtre_liste((int)$u['id'])]);
      break;
    }
    case 'filtre_set': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      out(filtre_kaydet((int)$u['id'], (int)($in['id'] ?? 0), $in['f'] ?? null, empty($in['bil']) ? 0 : 1));
      break;
    }
    case 'filtre_sil': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      out(filtre_sil((int)$u['id'], (int)($in['id'] ?? 0)));
      break;
    }
    case 'rename': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      $n = trim((string)($in['name'] ?? ''));
      if (!$okName($n)) { out(['ok' => false, 'msg' => 'Kullanıcı adı 2–24 karakter olmalı.']); break; }
      $s = db()->prepare('SELECT id FROM users WHERE name=? AND id<>?'); $s->execute([$n, $u['id']]);
      if ($s->fetch()) { out(['ok' => false, 'msg' => 'Bu kullanıcı adı alınmış.']); break; }
      db()->prepare('UPDATE users SET name=? WHERE id=?')->execute([$n, $u['id']]);
      out(['ok' => true]);
      break;
    }
    case 'logout': {
      if ($tok) { db()->prepare('DELETE FROM sessions WHERE token=?')->execute([$tok]); oturum_unut($tok); }
      oturum_cerez('');
      out(['ok' => true]);
      break;
    }
    default: out(['ok' => false, 'err' => 'bilinmeyen işlem'], 400);
  }
} catch (Throwable $e) {
  out(['ok' => false, 'msg' => 'Sunucu hatası. Kurulumu (install.php) kontrol et.'], 500);
}
