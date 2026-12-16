<?php
/* ikiellioran · hesap API'si (profil ve favoriler MySQL'de) ve ziyaretle tetiklenen güncelleme (a=tick). */
define('IKO', 1);
require __DIR__ . '/jobs.php';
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
    @set_time_limit(600);
    run_due();
    exit;
  }

  $in = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];
  $tok = $_SERVER['HTTP_X_TOKEN'] ?? '';
  $user = function () use ($tok) {
    if (!preg_match('/^[a-f0-9]{48}$/', $tok)) return null;
    $s = db()->prepare('SELECT u.id,u.name,u.data FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=?');
    $s->execute([$tok]); $u = $s->fetch();
    if ($u) db()->prepare('UPDATE sessions SET seen=? WHERE token=?')->execute([time(), $tok]);
    return $u ?: null;
  };
  $okName = function ($n) { return is_string($n) && preg_match('/^[\p{L}\p{N} _.\-]{2,24}$/u', $n); };
  $newSession = function ($uid) {
    $t = bin2hex(random_bytes(24));
    db()->prepare('INSERT INTO sessions(token,uid,created,seen) VALUES(?,?,?,?)')->execute([$t, $uid, time(), time()]);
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
      $s = db()->prepare('SELECT id,name,pass,data FROM users WHERE name=?'); $s->execute([$n]); $u = $s->fetch();
      if (!$u || !password_verify($p, $u['pass'])) { sleep(1); out(['ok' => false, 'msg' => 'Kullanıcı adı ya da şifre yanlış.']); break; }
      out(['ok' => true, 'token' => $newSession((int)$u['id']), 'name' => $u['name'], 'data' => json_decode($u['data'] ?: '{}')]);
      break;
    }
    case 'me': {
      $u = $user(); if (!$u) { out(['ok' => false, 'err' => 'oturum']); break; }
      out(['ok' => true, 'name' => $u['name'], 'data' => json_decode($u['data'] ?: '{}')]);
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
      if ($tok) db()->prepare('DELETE FROM sessions WHERE token=?')->execute([$tok]);
      out(['ok' => true]);
      break;
    }
    default: out(['ok' => false, 'err' => 'bilinmeyen işlem'], 400);
  }
} catch (Throwable $e) {
  out(['ok' => false, 'msg' => 'Sunucu hatası. Kurulumu (install.php) kontrol et.'], 500);
}
