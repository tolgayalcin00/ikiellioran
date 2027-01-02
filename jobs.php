<?php
/* ikiellioran · güncelleme işleri: fikstür/sonuç (full), iddaa oranları (odds), canlı skor (live) ve gol modeli. Doğrudan açılmaz. */
if (!defined('IKO')) { http_response_code(403); exit; }
require_once __DIR__ . '/lib.php';
require_once __DIR__ . '/kart.php';
require_once __DIR__ . '/veri.php';
require_once __DIR__ . '/golge.php';
require_once __DIR__ . '/kupon.php';
require_once __DIR__ . '/bildirim.php';
require_once __DIR__ . '/filtre.php';

/* ================= Zamanı gelen işler ================= */
/* aynı türden işin yalnızca bir yerde yürümesi: veritabanının adlı kilidi; bağlantı koparsa kendiliğinden açılır */
function is_yeri($ad, $al = true) {
  static $K = [];
  if (!isset($K[$ad])) $K[$ad] = 'iko_' . $ad . '_' . substr(md5(DB_NAME), 0, 12);
  try {
    $s = db()->prepare($al ? 'SELECT GET_LOCK(?,0)' : 'SELECT RELEASE_LOCK(?)'); $s->execute([$K[$ad]]); $r = $s->fetchColumn();
    return !$al || $r === null || (int)$r === 1;
  } catch (Throwable $e) { return true; }
}
function run_due($force = '') {
  $out = [];
  $now = time();
  if ((int)meta('installed') !== 1) return ['kurulum bitmedi'];
  migrate();
  /* 26 Aralık hız: aynı anda yalnızca bir kısa (skor) ve bir uzun (veri) iş yürür. Önceden açık her sekme ve cron ayrı bir işi üstlenip
     sunucunun az sayıdaki işlem hakkını dolduruyordu, o sırada sayfa açmak isteyen bekliyordu. */
  if (is_yeri('skor')) {
    // canlı skor: maç saatlerinde sık
    if ($force === 'live' || ($now - (int)meta('t_live') >= EVERY_LIVE * 60 - 10 && live_window())) {
      if (lock_get('live', 120)) { meta('t_live', $now); $out[] = job_live(); lock_free('live'); }
    }
    /* Mackolik/Sahadan skorları: son 2 gün + bugün, 3 dakikada bir (ESPN'e ulaşılamasa da sonuçlar gelsin) */
    if (($force === 'mack' || $force === 'live' || $now - (int)meta('t_mack') >= 170) && lock_get('mack', 120)) {
      meta('t_mack', $now); $out[] = job_mack(); lock_free('mack');
    }
    if ($out) veri_kur(); /* sayfayı açan yeni skoru hazır bulsun */
    is_yeri('skor', false);
  }
  /* kupon sonucu bildirimi (26 Aralık): yeni skorlardan hemen sonra, uzun işleri beklemeden */
  if (($force === 'bildirim' || $now - (int)meta('t_bil') >= 45) && lock_get('bil', 120)) {
    meta('t_bil', $now); try { $r = job_bildirim(); } catch (Throwable $e) { $r = 'kupon bildirimi: hata ' . $e->getMessage(); logm($r); } lock_free('bil'); if ($r) $out[] = $r;
  }
  /* üyelerin kendi filtrelerine uyan yeni maçlar (27 Aralık): bülten ve oranlar yenilendikçe, 5 dakikada bir bakılır */
  if (($force === 'filtre' || $now - (int)meta('t_flt') >= 300) && lock_get('flt', 120)) {
    meta('t_flt', $now); try { $r = job_filtre(); } catch (Throwable $e) { $r = 'filtre bildirimi: hata ' . $e->getMessage(); logm($r); } lock_free('flt'); if ($r) $out[] = $r;
  }
  if (!is_yeri('veri')) return $out;
  /* sezon indirmesi kaynak kaynak ve süre sınırlı (yeni eklenen ligler de böylece kendiliğinden iner) */
  if (season_todo() && lock_get('full', 300)) { $out[] = job_season(); lock_free('full'); }
  $reb = false; /* bülten, gereken bütün işler bitince bir kez kurulur */
  $full_due = $force === 'full' || $now - (int)meta('t_full') >= EVERY_FULL * 60 || meta('full_day') !== today();
  $odds_due = $force === 'odds' || $now - (int)meta('t_odds') >= EVERY_ODDS * 60;
  if ($full_due) {
    if (lock_get('full', 900)) { meta('t_full', $now); $out[] = job_full(false); lock_free('full'); $odds_due = $reb = true; }
  }
  if ($odds_due) {
    if (lock_get('odds', 300)) { meta('t_odds', $now); $out[] = job_odds(); lock_free('odds'); $reb = true; }
  }
  /* ilk 11'ler: maça 90 dakika kala ve maç sırasında 10 dakikada bir */
  $lu = false;
  if (($force === 'lineups' || $now - (int)meta('t_lu') >= 600) && lock_get('lu', 300)) {
    meta('t_lu', $now); $r = job_lineups(); lock_free('lu'); if ($r) { $out[] = $r; $lu = true; }
  }
  /* eski sezonlar (aralarındaki maçlar): bitene kadar 10 dakikada bir küçük parça */
  if (($force === 'hist' || ((meta('hist_done') !== '1' || meta('hist7_done') !== '1') && $now - (int)meta('t_hist') >= 600)) && lock_get('hist', 300)) {
    meta('t_hist', $now); $out[] = job_hist($force === 'hist' ? 30 : 6); lock_free('hist'); if (meta('hist7_done') === '1') $reb = true;
  }
  /* sakat ve cezalılar (API-Football anahtarı varsa): 6 saatte bir */
  if (defined('APIF_KEY') && APIF_KEY && ($force === 'injuries' || $now - (int)meta('t_inj') >= ((int)meta('t_inj_ok') >= (int)meta('t_inj') ? 6 : 2) * 3600) && lock_get('inj', 600)) { /* yarıda kalan tur 2 saat sonra yeniden denenir */
    meta('t_inj', $now); try { $out[] = job_injuries(); } catch (Throwable $e) { meta('apif_err', 'site hatası: ' . $e->getMessage()); logm('injuries: hata ' . $e->getMessage()); } lock_free('inj'); $reb = true;
  }
  if ($reb) build_base(); elseif ($lu) base_lineups();
  if ($reb || $lu) veri_kur();
  /* biten maçların eksik iddaa oranları (27 Aralık): önce son 60 gün parça parça, sonra her sabah bir önceki gün */
  if (($force === 'eskioran' || $now - (int)meta('t_eo') >= 60) && eski_oran_gun() && lock_get('eo', 300)) {
    meta('t_eo', $now); try { $r = job_eski_oran(); } catch (Throwable $e) { $r = 'eski oran: hata ' . $e->getMessage(); logm($r); } lock_free('eo'); if ($r) $out[] = $r;
  }
  /* Geçmiş sayfası (23 Aralık): son 60 günün biten maçları, günde bir kez kör olarak yeniden hesaplanır */
  if (($force === 'gecmis' || meta('gecmis_day') !== today() || meta('gecmis_n90') !== '1') && lock_get('gecmis', 600)) {
    meta('gecmis_n90', 1); /* 1 Ocak: uzatmalı maçlar için bir kez yeniden */
    $r = build_gecmis(); if ($r >= 0) meta('gecmis_day', today()); $out[] = "geçmiş: $r maç"; lock_free('gecmis');
  }
  /* kart verisi (24 Aralık): 5 dakikada bir küçük parça (en çok 80 maç, 90 saniye) */
  if (($force === 'cards' || $now - (int)meta('t_cards') >= 300) && lock_get('cards', 300)) {
    meta('t_cards', $now); $r = job_cards($force === 'cards' ? 150 : 80); lock_free('cards'); if ($r) $out[] = $r;
  }
  /* hakem istatistikleri (25 Aralık): 10 dakikada bir küçük parça */
  if (($force === 'hakem' || $now - (int)meta('t_hakem') >= 600) && lock_get('hakem', 300)) {
    meta('t_hakem', $now); try { $r = job_hakem(); } catch (Throwable $e) { $r = 'hakem: hata'; logm($r . ' ' . $e->getMessage()); } lock_free('hakem'); if ($r) $out[] = $r;
  }
  /* kart sinyalleri (25 Aralık): tahmin, iddaa kart oranı ve sonuç, 20 dakikada bir */
  if (($force === 'kart' || $now - (int)meta('t_kart') >= 1200) && lock_get('kart', 300)) {
    meta('t_kart', $now); try { $r = job_kart(); } catch (Throwable $e) { $r = 'kart sinyal: hata'; logm($r . ' ' . $e->getMessage()); } lock_free('kart'); if ($r) $out[] = $r;
  }
  is_yeri('veri', false);
  return $out;
}
/* ================= Mackolik (Sahadan ile aynı veri) =================
   vd.mackolik.com/livedata?date=GG/AA/YYYY satırı: [2] ev, [4] deplasman, [5] durum kodu, [6] durum yazısı
   ("MS" bitti, dakika, "IY"), [7] ilk yarı skoru "e-d", [12]/[13] maç skoru, [16] saat, [35] tarih, [36] lig bilgisi,
   [37] spor (1 futbol). Kapsadığımız ülkeler ve Avrupa kupaları süzülür, cache/mack.json'a yazılır. */
const MK_CTRY = ['Türkiye' => 1, 'İngiltere' => 1, 'İspanya' => 1, 'İtalya' => 1, 'Almanya' => 1, 'Fransa' => 1, 'Portekiz' => 1, 'Danimarka' => 1, 'Norveç' => 1, 'ABD' => 1, 'Amerika' => 1, 'Hollanda' => 1, 'Belçika' => 1, 'İskoçya' => 1, 'Avusturya' => 1, 'Yunanistan' => 1, 'Rusya' => 1, 'Suudi Arabistan' => 1, 'Avustralya' => 1, 'Meksika' => 1, 'Arjantin' => 1, 'Brezilya' => 1, 'İsveç' => 1, 'Japonya' => 1, 'Çin' => 1];
function mk_url($d) { return 'https://vd.mackolik.com/livedata?date=' . date('d/m/Y', strtotime($d . ' 12:00')); }
function mk_rows($j, $d) {
  $o = [];
  foreach (($j['m'] ?? []) as $r) {
    if (!is_array($r) || count($r) < 37) continue;
    $g = is_array($r[36]) ? $r[36] : [];
    if ((string)($g[11] ?? '1') !== '1') continue; // 1 futbol, 2 basketbol
    $ct = $g[1] ?? ''; $lgn = $g[3] ?? '';
    if (!isset(MK_CTRY[$ct]) && !preg_match('/Şampiyonlar|Avrupa|Konferans|UEFA/u', $lgn . ' ' . $ct)) continue;
    if (preg_match('/Kadın|U\d\d|Gençler|Rezerv|Amatör|Basketbol/u', $lgn)) continue;
    $code = (int)$r[5]; $tx = trim((string)$r[6]);
    $st = ($tx === 'MS' || $code === 4) ? 'post' : (in_array($code, [1, 3, 5, 20], true) || $tx === 'IY' || $tx === 'UZ' ? 'in' : (in_array($code, [0, 12], true) ? 'pre' : 'x'));
    if ($st === 'x') continue;
    $row = ['d' => $d, 't' => (string)($r[16] ?? ''), 'h' => (string)$r[2], 'a' => (string)$r[4], 'st' => $st, 'l' => $lgn];
    if ($st !== 'pre') {
      $row['s'] = [(int)$r[12], (int)$r[13]];
      if (preg_match('/^(\d+)-(\d+)$/', trim((string)$r[7]), $m) && ($st === 'post' || $code === 3 || $tx === 'IY')) $row['ht'] = [(int)$m[1], (int)$m[2]];
      if ($st === 'in') $row['min'] = $tx === 'IY' ? 'İY' : ($tx !== '' ? $tx . "'" : '');
    }
    $o[] = $row;
  }
  return $o;
}
function job_mack() {
  $all = []; $ok = 0; $bad = [];
  http_prefetch(array_map(function ($n) { return mk_url(addday(today(), $n)); }, [-2, -1, 0, 1]), 30);
  foreach ([addday(today(), -2), addday(today(), -1), today()] as $d) {
    $j = http_json(mk_url($d), 30);
    if (!$j || !isset($j['m'])) { $bad[] = $d; continue; }
    $ok++; $all = array_merge($all, mk_rows($j, $d));
    /* 23 Aralık: Türkiye Kupası maçlarının skor ve durumu da buradan güncellenir */
    foreach (all_sources() as $lg => $src) if (strpos($src, 'mk:') === 0) mk_cup_store($lg, substr($src, 3), $j);
  }
  /* yarının kupa maçları da (fikstür erken görünsün) */
  if ($ok) { $jt = http_json(mk_url(addday(today(), 1)), 30); if ($jt && isset($jt['m'])) foreach (all_sources() as $lg => $src) if (strpos($src, 'mk:') === 0) mk_cup_store($lg, substr($src, 3), $jt); unset($jt); }
  /* yeni kupa maçı geldiyse bülten (tahminler) bir sonraki çalışmada yeniden kurulsun */
  if (!empty($GLOBALS['MK_NEW'])) meta('t_full', 0);
  if ($ok) {
    @file_put_contents(__DIR__ . '/cache/mack.json.tmp', json_encode($all, JSON_UNESCAPED_UNICODE));
    @rename(__DIR__ . '/cache/mack.json.tmp', __DIR__ . '/cache/mack.json');
    meta('t_mack_ok', time());
  }
  $fin = count(array_filter($all, function ($r) { return $r['st'] === 'post'; }));
  return "mackolik: " . count($all) . " maç, $fin biten" . ($bad ? ' · alınamayan gün: ' . implode(',', $bad) . (!empty($GLOBALS['HTTP_ERR']) ? ' · hata: ' . $GLOBALS['HTTP_ERR'] : '') : '');
}
function migrate() {
  $sv = (int)meta('schema');
  if ($sv >= 6) { migrate7(); return; }
  if ($sv >= 5) { migrate6(); return; }
  if ($sv >= 4) { migrate5(); migrate6(); return; }
  foreach (['ALTER TABLE odds ADD COLUMN u25 DECIMAL(5,2) NULL', 'ALTER TABLE odds ADD COLUMN u35 DECIMAL(5,2) NULL',
    'ALTER TABLE odds ADD COLUMN kgv DECIMAL(5,2) NULL', 'ALTER TABLE odds ADD COLUMN kgy DECIMAL(5,2) NULL',
    "CREATE TABLE IF NOT EXISTS lineups (id VARCHAR(24) PRIMARY KEY, j TEXT, upd INT) CHARSET=utf8mb4",
    "CREATE TABLE IF NOT EXISTS absences (id VARCHAR(24) PRIMARY KEY, j TEXT, upd INT) CHARSET=utf8mb4"] as $q) { try { db()->exec($q); } catch (Throwable $e) { } }
  meta('schema', 4);
  migrate5();
  migrate6();
}
/* şema 7 (24 Aralık): kart verisi — ESPN maç detayından sarı/kırmızı kart, faul ve hakem (kart bahsi çalışması için) */
function migrate7() {
  if ((int)meta('schema7') === 1) return;
  try { db()->exec("CREATE TABLE IF NOT EXISTS cards (id VARCHAR(24) PRIMARY KEY, lg VARCHAR(16), ts INT, yh TINYINT NULL, ya TINYINT NULL, rh TINYINT NULL, ra TINYINT NULL, fh TINYINT NULL, fa TINYINT NULL, ref VARCHAR(80) NULL, ok TINYINT DEFAULT 0, tries TINYINT DEFAULT 0, upd INT, KEY ts (ts)) CHARSET=utf8mb4"); meta('schema7', 1); } catch (Throwable $e) { }
}
/* Kart verisi toplama (24 Aralık): biten ESPN maçlarının detayını sırayla okur (en yeniden eskiye, çalışma başına en çok $per maç).
   Kaynak: boxscore istatistikleri (yellowCards, redCards, foulsCommitted); yoksa olay listesinden sayılır. Hakem: gameInfo.officials. */
function cards_leagues($src) {
  $L = []; foreach ($src as $lg => $sv) if ($sv !== '' && !ext_src($sv)) $L[] = $lg;
  return $L;
}
function job_cards($per = 40) {
  migrate7();
  $now = time(); $src = all_sources(); $ss = season_start();
  /* 24 Aralık düzeltmesi: yalnızca ESPN'den beslenen ve hâlâ kapsanan ligler seçilir. Önceden kapsam dışı liglerin maçları
     (ör. çıkarılan U21/yedek ligler) her seferinde atlanıp listenin başında birikiyor, 400'lük pencere dolunca toplama duruyordu. */
  $L = cards_leagues($src);
  if (!$L) return '';
  /* 25 Aralık: hiç okunmamış maçlar önce gelir; kart verisi çıkmayanların yeniden denemesi sona kalır */
  $in = implode(',', array_fill(0, count($L), '?'));
  $s = db()->prepare("SELECT g.id,g.lg,g.ts FROM games g LEFT JOIN cards c ON c.id=g.id WHERE g.id LIKE 'e%' AND g.st='post' AND g.lg IN ($in) AND g.ts>=? AND g.ts<? AND (c.id IS NULL OR (c.ok=0 AND c.tries<3 AND c.upd<?)) ORDER BY (c.id IS NOT NULL), g.ts DESC LIMIT " . (int)($per * 2));
  $s->execute(array_merge($L, [$ss, $now - 3 * 3600, $now - 6 * 3600]));
  $q = db()->prepare('INSERT INTO cards(id,lg,ts,yh,ya,rh,ra,fh,fa,ref,ok,tries,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?) ON DUPLICATE KEY UPDATE yh=VALUES(yh),ya=VALUES(ya),rh=VALUES(rh),ra=VALUES(ra),fh=VALUES(fh),fa=VALUES(fa),ref=VALUES(ref),ok=VALUES(ok),tries=tries+1,upd=VALUES(upd)');
  $n = 0; $ok = 0; $fail = 0; $t0 = microtime(true);
  foreach ($s->fetchAll() as $g) {
    if ($n >= $per || microtime(true) - $t0 > 90) break;
    $j = http_json('https://site.api.espn.com/apis/site/v2/sports/soccer/' . $src[$g['lg']] . '/summary?event=' . substr($g['id'], 1), 20);
    /* ESPN yanıt vermediyse maçı "denendi" sayma; art arda 3 başarısızlıkta bu çalışmayı bırak (yavaşlatma ihtimali) */
    if (!$j || (!isset($j['boxscore']) && !isset($j['header']))) { if (++$fail >= 3) break; continue; }
    $fail = 0; $n++;
    usleep(150000);
    $Y = [null, null]; $R = [null, null]; $F = [null, null]; $ref = null; $side = [];
    if ($j) {
      foreach (($j['boxscore']['teams'] ?? []) as $i => $T) {
        $k = ($T['homeAway'] ?? ($i ? 'away' : 'home')) === 'away' ? 1 : 0;
        if (isset($T['team']['id'])) $side[(string)$T['team']['id']] = $k;
        foreach (($T['statistics'] ?? []) as $z) {
          $v = isset($z['displayValue']) && is_numeric($z['displayValue']) ? (int)$z['displayValue'] : null;
          if (($z['name'] ?? '') === 'yellowCards') $Y[$k] = $v;
          if (($z['name'] ?? '') === 'redCards') $R[$k] = $v;
          if (($z['name'] ?? '') === 'foulsCommitted') $F[$k] = $v;
        }
      }
      /* istatistik yoksa olaylardan say */
      if ($Y[0] === null || $Y[1] === null) {
        $ey = [0, 0]; $er = [0, 0]; $seen = 0;
        foreach (($j['keyEvents'] ?? []) as $e) {
          $tx = strtolower($e['type']['text'] ?? ($e['type']['type'] ?? ''));
          $tid = (string)($e['team']['id'] ?? '');
          if (!isset($side[$tid])) continue;
          if (strpos($tx, 'yellow') !== false && strpos($tx, 'red') === false) { $ey[$side[$tid]]++; $seen++; }
          elseif (strpos($tx, 'red') !== false) { $er[$side[$tid]]++; $seen++; }
        }
        if ($seen) { $Y = $ey; if ($R[0] === null) $R = $er; }
      }
      foreach (($j['gameInfo']['officials'] ?? []) as $o) {
        $pos = strtolower($o['position']['displayName'] ?? ($o['position']['name'] ?? ''));
        if ($pos === '' || strpos($pos, 'referee') !== false && strpos($pos, 'assistant') === false && strpos($pos, 'video') === false && strpos($pos, 'fourth') === false) { $ref = mb_substr(trim($o['displayName'] ?? ($o['fullName'] ?? '')), 0, 80) ?: null; break; }
      }
    }
    $good = $Y[0] !== null && $Y[1] !== null;
    $q->execute([$g['id'], $g['lg'], (int)$g['ts'], $Y[0], $Y[1], $R[0], $R[1], $F[0], $F[1], $ref, $good ? 1 : 0, $now]);
    if ($good) $ok++;
  }
  meta('cards_last', json_encode(['t' => date('Y-m-d H:i', $now), 'okunan' => $n, 'kartli' => $ok, 'espn_hata' => $fail, 'aday' => $s->rowCount()]));
  return $n || $fail ? "kart: $n maç okundu, $ok maçta kart verisi" . ($fail ? ", ESPN $fail kez yanıt vermedi" : '') : '';
}
/* şema 6 (22 Aralık): taraf bahsi oranları — maç sonucu (1, X, 2) ve çifte şans (1X, 12, X2) */
function migrate6() {
  foreach (['ms1', 'msx', 'ms2', 'c1x', 'c12', 'cx2'] as $c) { try { db()->exec("ALTER TABLE odds ADD COLUMN $c DECIMAL(5,2) NULL"); } catch (Throwable $e) { } }
  meta('schema', 6);
}
/* şema 5 (18 Aralık): üye rolü ve ziyaret takibi, admin önerileri */
function migrate5() {
  foreach (['ALTER TABLE users ADD COLUMN role TINYINT NOT NULL DEFAULT 0', 'ALTER TABLE users ADD COLUMN seen INT NULL',
    'ALTER TABLE users ADD COLUMN visits INT NOT NULL DEFAULT 0',
    "CREATE TABLE IF NOT EXISTS tips (id VARCHAR(40) PRIMARY KEY, g DATE, k VARCHAR(30), note VARCHAR(400), h VARCHAR(60), a VARCHAR(60), t VARCHAR(8), c VARCHAR(80), by_ VARCHAR(24), created INT, upd INT, r CHAR(1) NULL, s VARCHAR(9) NULL, KEY(g)) CHARSET=utf8mb4"] as $q) { try { db()->exec($q); } catch (Throwable $e) { } }
  meta('schema', 5);
}
function season_todo() {
  $D = json_decode(meta('season_lgs') ?: '[]', true) ?: [];
  $o = [];
  foreach (all_sources() as $lg => $src) if (!ext_src($src) && !in_array($lg, $D, true)) $o[$lg] = $src;
  return $o;
}
function job_season() {
  @set_time_limit(300);
  /* bu sezon (Temmuz'dan beri) + takvim yılı ligleri için geçen yılın ikinci yarısı da bu aralıkta */
  $ss = season_start(); $end = strtotime(addday(today(), 5)); $n = 0; $bad = []; $t0 = microtime(true);
  $D = json_decode(meta('season_lgs') ?: '[]', true) ?: [];
  foreach (season_todo() as $lg => $src) {
    if (microtime(true) - $t0 > 35) break;
    for ($t = $ss; $t <= $end; $t = strtotime('+1 month', $t)) {
      $r = pull($lg, $src, date('Ymd', $t), date('Ymd', min($end, strtotime('+1 month -1 day', $t))));
      if ($r < 0) $bad[$lg] = 1; else $n += $r;
    }
    $D[] = $lg; meta('season_lgs', json_encode($D));
  }
  $m = "season: $n maç, " . count($D) . '/' . count(all_sources()) . ' kaynak tamam' . ($bad ? ' · alınamayan: ' . implode(',', array_keys($bad)) : '');
  logm($m);
  return $m;
}
function live_window() {
  $now = time();
  $s = db()->prepare("SELECT COUNT(*) FROM games WHERE ts BETWEEN ? AND ? AND st IN ('pre','in')");
  $s->execute([$now - 30 * 3600, $now + 10 * 60]);
  return (int)$s->fetchColumn() > 0;
}

/* ================= Fikstür ve sonuçlar ================= */
function job_full($kur = true) {
  @set_time_limit(600);
  $from = date('Ymd', strtotime(addday(today(), -11))); $to = date('Ymd', strtotime(addday(today(), 5)));
  $bad = []; $n = 0;
  foreach (array_chunk(all_sources(), 6, true) as $S) {
    espn_prefetch($S, $from, $to);
    foreach ($S as $lg => $src) { $r = pull($lg, $src, $from, $to); if ($r < 0) $bad[] = $lg; else $n += $r; }
  }
  if (meta('xg_day') !== today()) job_xg();
  meta('full_day', today());
  /* bir günden eski oturum dosyaları (oturum_hizli) */
  foreach (glob(__DIR__ . '/cache/ot-*.json') ?: [] as $f) if ((int)@filemtime($f) < time() - 86400) @unlink($f);
  if ($kur) build_base();
  $m = "full: $n maç" . ($bad ? ' · alınamayan: ' . implode(',', $bad) . (!empty($GLOBALS['HTTP_ERR']) ? ' · hata: ' . $GLOBALS['HTTP_ERR'] : '') : '');
  logm($m);
  return $m;
}

/* ================= xG (statmuse, günde bir) ================= */
const XG_SRC = ['eng' => 'premier-league', 'esp' => 'la-liga', 'ita' => 'serie-a', 'ger' => 'bundesliga', 'fra' => 'ligue-1'];
function xg_parse($html) {
  if (!$html || stripos($html, '<table') === false) return [];
  $d = new DOMDocument(); libxml_use_internal_errors(true);
  $d->loadHTML('<?xml encoding="utf-8"?>' . $html); libxml_clear_errors();
  $out = [];
  foreach ($d->getElementsByTagName('table') as $tb) {
    $rows = $tb->getElementsByTagName('tr'); if ($rows->length < 5) continue;
    $hd = []; $col = [];
    foreach ($rows->item(0)->childNodes as $c) if ($c->nodeType === 1) $hd[] = strtoupper(trim(preg_replace('/\s+/', ' ', $c->textContent)));
    foreach (['CLUB' => 'n', 'TEAM' => 'n', 'XG' => 'xg', 'M' => 'm', 'GP' => 'm', 'G' => 'g', 'GC' => 'ga', 'GA' => 'ga', 'XGA' => 'xga', 'YC' => 'yc'] as $h => $k) { $i = array_search($h, $hd, true); if ($i !== false && !isset($col[$k])) $col[$k] = $i; }
    if (!isset($col['n'], $col['xg'], $col['m'], $col['xga'])) continue;
    for ($r = 1; $r < $rows->length; $r++) {
      $cells = []; foreach ($rows->item($r)->childNodes as $c) if ($c->nodeType === 1) $cells[] = trim(preg_replace('/\s+/', ' ', $c->textContent));
      if (count($cells) < count($hd)) continue;
      $n = $cells[$col['n']]; $n = preg_replace(['/\s+[A-Z]{2,4}$/', '/^\d+\.?\s+/'], '', $n);
      $m = (int)$cells[$col['m']]; if ($m < 1 || $n === '') continue;
      $out[] = ['raw' => $n, 'm' => $m, 'xg' => (float)$cells[$col['xg']], 'xga' => (float)$cells[$col['xga']], 'g' => isset($col['g']) ? (int)$cells[$col['g']] : null, 'ga' => isset($col['ga']) ? (int)$cells[$col['ga']] : null, 'yc' => isset($col['yc']) ? (int)$cells[$col['yc']] : null];
    }
    if ($out) break;
  }
  return $out;
}
function job_xg() {
  $X = []; $AV = []; $bad = []; $src = 'statmuse, ' . gunay(time());
  foreach (XG_SRC as $k => $slug) {
    $rows = xg_parse(http_get('https://www.statmuse.com/fc/ask/' . $slug . '-team-expected-goals-this-season', 30));
    if (!$rows) { $bad[] = $k; continue; }
    $s = db()->prepare('SELECT DISTINCT name FROM teams WHERE lg=?'); $s->execute([$k]);
    $names = $s->fetchAll(PDO::FETCH_COLUMN);
    $sx = 0; $sm = 0;
    foreach ($rows as $r) {
      $sx += $r['xg']; $sm += $r['m'];
      $nm = NAME_FIX[$r['raw']] ?? null; $tr = toks($r['raw']); $best = null; $bs = 0;
      if (!$nm || !in_array($nm, $names, true)) {
        foreach ($names as $c) {
          if (norm($c) === norm($r['raw'])) { $best = $c; break; }
          $tc = toks($c); $short = count($tc) <= count($tr) ? $tc : $tr; $long = $short === $tc ? $tr : $tc;
          if (cover($short, $long) < 1) continue;
          $sc = cover($tc, $tr) + cover($tr, $tc);
          if ($sc > $bs) { $bs = $sc; $best = $c; } elseif ($sc == $bs) $best = null;
        }
        $nm = $best;
      }
      if (!$nm) continue;
      $X[$nm] = ['lg' => DOM[$k][1], 'k' => $k, 'm' => $r['m'], 'g' => $r['g'], 'ga' => $r['ga'], 'xg' => round($r['xg'], 2), 'xga' => round($r['xga'], 2), 'yc' => $r['yc'], 'src' => $src];
    }
    if ($sm) $AV[$k] = round($sx / $sm, 3);
  }
  if ($X) { meta('xg', json_encode(['x' => $X, 'av' => $AV], JSON_UNESCAPED_UNICODE)); meta('xg_day', today()); }
  $m = 'xg: ' . count($X) . ' takım' . ($bad ? ' · alınamayan: ' . implode(',', $bad) : '');
  logm($m);
  return $m;
}
function xg_data() {
  static $D = null;
  if ($D === null) $D = json_decode(meta('xg') ?: '{}', true) ?: [];
  return $D + ['x' => [], 'av' => []];
}

/* ================= Canlı skorlar ================= */
function job_live() {
  $now = time();
  /* son 30 saatte başlamış ama hâlâ bitmemiş görünen maçlar da (ziyaret ya da cron gecikse bile sonuçlar gelsin) */
  $s = db()->prepare("SELECT DISTINCT lg FROM games WHERE ts BETWEEN ? AND ? AND st IN ('pre','in')");
  $s->execute([$now - 30 * 3600, $now + 10 * 60]);
  $src = all_sources(); $n = 0;
  $d1 = gmdate('Ymd', $now - 32 * 3600); $d2 = gmdate('Ymd', $now + 3600);
  foreach (array_chunk(array_intersect_key($src, array_flip($s->fetchAll(PDO::FETCH_COLUMN))), 6, true) as $S) {
    espn_prefetch($S, $d1, $d2);
    foreach ($S as $lg => $sv) { $r = pull($lg, $sv, $d1, $d2); if ($r > 0) $n += $r; }
  }
  meta('t_live_ok', $now);
  return "live: $n";
}

/* ================= iddaa oranları ================= */
function iddaa_toks($n) {
  $n = str_replace(['.', '-', "'"], ' ', $n);
  return toks($n);
}
function iddaa_side($iddaaName, $siteName) {
  $a = iddaa_toks($iddaaName); $b = toks($siteName);
  if (!$a || !$b) return 0;
  $best = 0;
  static $gen = ['real'=>1,'city'=>1,'united'=>1,'sporting'=>1,'athletic'=>1,'atletico'=>1,'atl'=>1,'inter'=>1,'union'=>1,'olympique'=>1,'dynamo'=>1,'dinamo'=>1,'racing'=>1,'deportivo'=>1,'borussia'=>1,'man'=>1,'manchester'=>1,'red'=>1,'saint'=>1,'san'=>1,'st'=>1,'town'=>1,'rovers'=>1];
  foreach ($a as $x) foreach ($b as $y) {
    $g = isset($gen[$x]) || isset($gen[$y]) ? 0.4 : 1;
    if ($x === $y) $best = max($best, (strlen($x) >= 3 ? 2 : 1) * $g);
    elseif (min(strlen($x), strlen($y)) >= 3 && (strpos($x, $y) === 0 || strpos($y, $x) === 0)) $best = max($best, 1.5 * $g);
  }
  // çok kelimeli adlarda ikinci kelime de tutuyorsa bonus
  return $best ? $best + cover($a, $b, 3) : 0;
}
/* iddaa bülteninin sade kopyası (cache/iddaa.json): oranlar sunucunun maç listesine (ESPN) eşlenemese de
   data.php üzerinden sitedeki maçlara takım adı + gün/saatle eşlenir. Başlayan maç bültenden düşer; son okunan oran saklanır. */
function odds_cache($E, $now) {
  @mkdir(__DIR__ . '/cache', 0755, true);
  $f = __DIR__ . '/cache/iddaa.json';
  $C = json_decode(@file_get_contents($f), true) ?: [];
  /* bilinen takımlar: names.json + teams tablosu; alt liglerin kalabalığı dosyaya girmesin */
  $T = name_lists()['all'] ?? [];
  foreach ((name_lists()['lg'] ?? []) as $L) $T = array_merge($T, $L);
  try { $T = array_merge($T, db()->query('SELECT DISTINCT name FROM teams')->fetchAll(PDO::FETCH_COLUMN)); } catch (Throwable $e) { }
  $T = array_values(array_unique(array_filter($T, 'is_string')));
  $known = function ($n) use ($T) { foreach ($T as $t) if (iddaa_side($n, $t) >= 2) return true; return false; };
  $hi = strtotime(addday(today(), 6) . ' 00:00');
  foreach ($E as $e) {
    if (!$e['o'] || !$e['i'] || $e['d'] < $now - 3 * 3600 || $e['d'] > $hi) continue;
    if ($e['mbc'] > 2 && !$known($e['hn']) && !$known($e['an'])) continue;
    /* 5. değer: ilk okunan oranlar (oran hareketi için, 27 Aralık) */
    $C[(string)$e['i']] = [$e['d'], $e['hn'], $e['an'], $e['o'], ($C[(string)$e['i']][4] ?? []) + $e['o']];
  }
  $C = array_filter($C, function ($r) use ($now) { return $r[0] >= $now - 12 * 86400; });
  @file_put_contents($f, json_encode($C, JSON_UNESCAPED_UNICODE), LOCK_EX);
}
function job_odds() {
  @set_time_limit(300);
  $j = http_json('https://sportsbookv2.iddaa.com/sportsbook/events?st=1&type=0&version=0', 40);
  $ev = $j['data']['events'] ?? null; unset($j);
  if (!is_array($ev)) { logm('odds: oran bülteni okunamadı'); return 'odds: okunamadı'; }
  $now = time();
  $s = db()->prepare("SELECT g.id,g.ts,g.home,g.away,th.raw hr,ta.raw ar FROM games g LEFT JOIN teams th ON th.tid=CONCAT(LEFT(g.hid,1),':',SUBSTRING(g.hid,2)) LEFT JOIN teams ta ON ta.tid=CONCAT(LEFT(g.aid,1),':',SUBSTRING(g.aid,2)) WHERE g.ts BETWEEN ? AND ? AND g.st='pre'");
  $s->execute([$now, strtotime(addday(today(), 5) . ' 23:59')]);
  $G = $s->fetchAll();
  $E = [];
  foreach ($ev as $e) {
    $hn = $e['hn'] ?? ''; $an = $e['an'] ?? '';
    if ($hn === '' || preg_match('/\((K|U\d\d)\)|\bU\d\d\b|Kadın/u', $hn . ' ' . $an) || is_youth($hn) || is_youth($an)) continue;
    $d = (int)($e['d'] ?? 0); if ($d > 2e10) $d = intdiv($d, 1000);
    $o = [];
    foreach (($e['m'] ?? []) as $m) {
      /* Karşılıklı gol: iki sonuçlu "Var" / "Yok" pazarı */
      $oo = $m['o'] ?? [];
      /* yalnızca maç sonu KG pazarı (st 89); diğer Var/Yok pazarları (ör. st 720) karışmasın */
      if (count($oo) === 2 && empty($m['sov']) && (int)($m['st'] ?? 89) === 89) {
        $kv = null; $ky = null;
        foreach ($oo as $oc) { $nm = trim($oc['n'] ?? ''); $od = (float)($oc['odd'] ?? 0); if ($nm === 'Var') $kv = $od; elseif ($nm === 'Yok') $ky = $od; }
        if ($kv > 1.0 && $ky > 1.0 && !isset($o['KG Var'])) { $o['KG Var'] = $kv; $o['KG Yok'] = $ky; continue; }
      }
      /* taraf (22 Aralık): st 1 maç sonucu ("1", "0", "2"); st 92 çifte şans ("1 ve 0", "1 ve 2", "0 ve 2"); st 100 handikaplı, alınmaz */
      $sst = (int)($m['st'] ?? 0);
      if ($sst === 1 && empty($m['sov']) && count($oo) === 3 && !isset($o['1'])) {
        $map = ['1' => '1', '0' => 'X', 'X' => 'X', '2' => '2']; $t = [];
        foreach ($oo as $oc) { $nm = trim($oc['n'] ?? ''); $od = (float)($oc['odd'] ?? 0); if (isset($map[$nm]) && $od > 1.0) $t[$map[$nm]] = $od; }
        if (count($t) === 3) $o += $t;
        continue;
      }
      if ($sst === 92 && count($oo) === 3 && !isset($o['1X'])) {
        $map = ['1 ve 0' => '1X', '1 ve 2' => '12', '0 ve 2' => 'X2', '1-X' => '1X', '1-2' => '12', 'X-2' => 'X2']; $t = [];
        foreach ($oo as $oc) { $nm = trim($oc['n'] ?? ''); $od = (float)($oc['odd'] ?? 0); if (isset($map[$nm]) && $od > 1.0) $t[$map[$nm]] = $od; }
        if (count($t) === 3) $o += $t;
        continue;
      }
      if ((int)($m['t'] ?? 0) !== 2 || (int)($m['st'] ?? 0) !== 101) continue;
      $line = (string)(float)($m['sov'] ?? 0);
      if ($line !== '2.5' && $line !== '3.5') continue;
      foreach (($m['o'] ?? []) as $oc) {
        $nm = $oc['n'] ?? ''; $od = (float)($oc['odd'] ?? 0);
        if ($od <= 1.0) continue;
        if (mb_stripos($nm, 'Üst') !== false) $o['Üst ' . $line] = $od;
        elseif (mb_stripos($nm, 'Alt') !== false) $o['Alt ' . $line] = $od;
      }
    }
    $E[] = ['i' => (int)($e['i'] ?? 0), 'mbc' => (int)($e['mbc'] ?? 3), 'd' => $d, 'hn' => $hn, 'an' => $an, 'o' => $o];
  }
  unset($ev);
  odds_cache($E, $now);
  migrate();
  $q = db()->prepare('INSERT INTO odds(id,o25,o35,u25,u35,kgv,kgy,ms1,msx,ms2,c1x,c12,cx2,rd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE o25=VALUES(o25),o35=VALUES(o35),u25=VALUES(u25),u35=VALUES(u35),kgv=VALUES(kgv),kgy=VALUES(kgy),ms1=VALUES(ms1),msx=VALUES(msx),ms2=VALUES(ms2),c1x=VALUES(c1x),c12=VALUES(c12),cx2=VALUES(cx2),rd=VALUES(rd)');
  $hit = 0; $used = []; $KI = []; $IL = [];
  foreach ($G as $g) {
    $best = null; $bs = 0;
    foreach ($E as $e) {
      if (abs($e['d'] - $g['ts']) > 90 * 60) continue;
      $a = max(iddaa_side($e['hn'], $g['home']), $g['hr'] ? iddaa_side($e['hn'], $g['hr']) : 0); if (!$a) continue;
      $b = max(iddaa_side($e['an'], $g['away']), $g['ar'] ? iddaa_side($e['an'], $g['ar']) : 0); if (!$b) continue;
      if ($a + $b > $bs) { $bs = $a + $b; $best = $e; }
    }
    if ($best) { $used[$best['i']] = 1; $KI[$g['id']] = $best['i']; }
    if ($best && $best['o']) { $q->execute([$g['id'], $best['o']['Üst 2.5'] ?? null, $best['o']['Üst 3.5'] ?? null, $best['o']['Alt 2.5'] ?? null, $best['o']['Alt 3.5'] ?? null, $best['o']['KG Var'] ?? null, $best['o']['KG Yok'] ?? null, $best['o']['1'] ?? null, $best['o']['X'] ?? null, $best['o']['2'] ?? null, $best['o']['1X'] ?? null, $best['o']['12'] ?? null, $best['o']['X2'] ?? null, $now]); $hit++; $IL[$g['id']] = $best['o']; }
  }
  try { oran_ilk_yaz($IL); } catch (Throwable $e) { logm('ilk oran: ' . $e->getMessage()); }
  meta('iddaa_read', $now);
  meta('kart_ids', json_encode((object)$KI)); /* kart oranları için iddaa maç numaraları (kart.php) */
  $nx = idd_rest($E, $used, $now);
  $m = 'odds: ' . count($G) . ' maçın ' . $hit . "'inde oran · bültenin geri kalanı $nx maç";
  logm($m);
  return $m;
}

/* ================= Bültenin geri kalanı (20 Aralık) =================
   Modelimizin kapsamadığı iddaa maçları: lig adı Mackolik'ten (aynı gün, aynı saat, iki takım adı), oranlar iddaa'dan.
   Analiz yok; bültende ayrı bölümde listelenir. */
function idd_rest($E, $used, $now) {
  $hi = strtotime(addday(today(), 5) . ' 23:59');
  $X = array_values(array_filter($E, function ($e) use ($used, $now, $hi) { return !isset($used[$e['i']]) && $e['d'] >= $now - 2 * 3600 && $e['d'] <= $hi; }));
  if (!$X) { @file_put_contents(__DIR__ . '/cache/iddx.json', '[]'); return 0; }
  $MK = [];
  for ($k = 0; $k <= 5; $k++) {
    $d = addday(today(), $k);
    $j = http_json(mk_url($d), 30);
    foreach (($j['m'] ?? []) as $r) {
      if (!is_array($r) || count($r) < 37) continue;
      $g = is_array($r[36]) ? $r[36] : [];
      if ((string)($g[11] ?? '1') !== '1') continue;
      $MK[$d . ' ' . substr((string)($r[16] ?? ''), 0, 5)][] = [(string)$r[2], (string)$r[4], trim(($g[1] ?? '') . ' · ' . ($g[3] ?? ''), ' ·')];
    }
  }
  $o = [];
  foreach ($X as $e) {
    $key = date('Y-m-d H:i', $e['d']); $lg = '';
    foreach ($MK[$key] ?? [] as $r) if (iddaa_side($e['hn'], $r[0]) && iddaa_side($e['an'], $r[1])) { $lg = $r[2]; break; }
    if (is_youth_lg($lg)) continue; // U21, genç ve rezerv ligleri
    $o[] = ['g' => date('Y-m-d', $e['d']), 't' => date('H:i', $e['d']), 'h' => $e['hn'], 'a' => $e['an'], 'l' => $lg ?: 'Diğer', 'o' => $e['o'], 'mbc' => $e['mbc']];
  }
  usort($o, function ($a, $b) { return strcmp($a['g'] . $a['l'] . $a['t'], $b['g'] . $b['l'] . $b['t']); });
  @file_put_contents(__DIR__ . '/cache/iddx.json.tmp', json_encode($o, JSON_UNESCAPED_UNICODE));
  @rename(__DIR__ . '/cache/iddx.json.tmp', __DIR__ . '/cache/iddx.json');
  return count($o);
}

/* ================= Gol modeli ================= */

function sh($x, $n, $K = 3) { return ($n * $x + $K) / ($n + $K); }
function league_table($G, $lg, $before) {
  $T = []; $n = 0; $gh = 0; $ga = 0;
  foreach ($G as $g) {
    if ($g['lg'] !== $lg || $g['st'] !== 'post' || $g['ts'] >= $before || $g['hs'] === null) continue;
    $n++; $gh += $g['hs']; $ga += $g['as_'];
    foreach ([[$g['home'], 'h', $g['hs'], $g['as_']], [$g['away'], 'a', $g['as_'], $g['hs']]] as [$t, $v, $f, $c]) {
      if (!isset($T[$t])) $T[$t] = ['hp' => 0, 'hw' => 0, 'hd' => 0, 'hl' => 0, 'hgf' => 0, 'hga' => 0, 'ap' => 0, 'aw' => 0, 'ad' => 0, 'al' => 0, 'agf' => 0, 'aga' => 0, 'L' => []];
      $T[$t][$v . 'p']++; $T[$t][$v . 'gf'] += $f; $T[$t][$v . 'ga'] += $c;
      $T[$t][$v . ($f > $c ? 'w' : ($f == $c ? 'd' : 'l'))]++;
      $T[$t]['L'][] = [$g['ts'], $f, $c];
    }
  }
  $avgH = $n ? $gh / $n : 1.45; $avgA = $n ? $ga / $n : 1.15;
  if ($n < 10) { $avgH = 1.45; $avgA = 1.15; }
  return ['T' => $T, 'n' => $n, 'avgH' => $avgH, 'avgA' => $avgA, 'avg' => ($avgH + $avgA) / 2];
}
function rows_of($T) {
  $R = [];
  foreach ($T as $t => $x) {
    $w = $x['hw'] + $x['aw']; $d = $x['hd'] + $x['ad']; $l = $x['hl'] + $x['al'];
    $R[] = [$t, $x['hp'] + $x['ap'], $w, $d, $l, $x['hgf'] + $x['agf'], $x['hga'] + $x['aga'], 3 * $w + $d];
  }
  usort($R, function ($a, $b) { return [$b[7], $b[5] - $b[6], $b[5]] <=> [$a[7], $a[5] - $a[6], $a[5]]; });
  return $R;
}
function gstat($L) { // [[toplam gol, iki takım da attı mı], ...] => [maç, ort, 2.5Ü, 1.5Ü, KG]
  $n = count($L); if (!$n) return null;
  $t = 0; $o25 = 0; $o15 = 0; $kg = 0;
  foreach ($L as [$s, $b]) { $t += $s; $o25 += $s >= 3; $o15 += $s >= 2; $kg += $b; }
  return [$n, round($t / $n, 2), round($o25 / $n, 3), round($o15 / $n, 3), round($kg / $n, 3)];
}
/* Gol modeli (17 Aralık): son 10 lig maçı + iç saha/deplasman karnesi + ligde attığı/yediği + xG,
   sonra aralarındaki son 10 maç (son 5 yıl) toplam golüne doğru çekme. Eksik oyuncu etkisi sayfada en son uygulanır. */
const MW = ['l10' => 0.20, 'ha' => 0.20, 'sz' => 0.35, 'xg' => 0.25, 'hh' => 0.20];
function model_dom($G, $GP, $g, $HH = []) {
  $lg = $g['lg']; $L = league_table($G, $lg, $g['ts']);
  $h = $g['home']; $a = $g['away']; $H = $L['T'][$h] ?? null; $A = $L['T'][$a] ?? null;
  if ($L['n'] < 10 || !$H || !$A) return null;
  $avgH = $L['avgH']; $avgA = $L['avgA']; $avg = $L['avg'];
  $K = 3;
  $rt = function ($sum, $n, $base) use ($K) { return sh($n ? ($sum / $n) / $base : 1, $n, $K); };
  /* 1) son 10 lig maçı: attığı ve yediği gol ortalaması */
  $l10 = function ($X) { $z = array_slice($X['L'], -10); $f = 0; $c = 0; foreach ($z as $r) { $f += $r[1]; $c += $r[2]; } return [count($z), $f, $c]; };
  [$n1, $f1, $c1] = $l10($H); [$n2, $f2, $c2] = $l10($A);
  $c_l10 = [$avgH * $rt($f1, $n1, $avg) * $rt($c2, $n2, $avg), $avgA * $rt($f2, $n2, $avg) * $rt($c1, $n1, $avg)];
  /* 2) iç saha / deplasman karnesi: ev sahibinin evindeki, konuğun deplasmandaki gol ortalamaları */
  $c_ha = [$avgH * $rt($H['hgf'], $H['hp'], $avgH) * $rt($A['aga'], $A['ap'], $avgH), $avgA * $rt($A['agf'], $A['ap'], $avgA) * $rt($H['hga'], $H['hp'], $avgA)];
  /* 3) ligde attığı / yediği gol (sezon geneli) */
  $nH = $H['hp'] + $H['ap']; $nA = $A['hp'] + $A['ap'];
  $c_sz = [$avgH * $rt($H['hgf'] + $H['agf'], $nH, $avg) * $rt($A['hga'] + $A['aga'], $nA, $avg), $avgA * $rt($A['hgf'] + $A['agf'], $nA, $avg) * $rt($H['hga'] + $H['aga'], $nH, $avg)];
  /* 4) xG: maç başı ürettiği ve rakibe izin verdiği xG (yalnızca maç öncesi güncel veri varken) */
  $XD = xg_data(); $XH = $XD['x'][$h] ?? null; $XA = $XD['x'][$a] ?? null; $c_xg = null;
  if ($g['ts'] > time() && $XH && $XA && $XH['k'] === $lg && $XA['k'] === $lg && !empty($XD['av'][$lg])) {
    $av = $XD['av'][$lg];
    $c_xg = [($XH['xg'] / $XH['m']) * ($XA['xga'] / $XA['m']) / $av * ($avgH / $avg), ($XA['xg'] / $XA['m']) * ($XH['xga'] / $XH['m']) / $av * ($avgA / $avg)];
  }
  $wt = ['l10' => MW['l10'], 'ha' => MW['ha'], 'sz' => MW['sz'], 'xg' => $c_xg ? MW['xg'] : 0];
  $ws = array_sum($wt); foreach ($wt as $k => $v) $wt[$k] = $v / $ws;
  $C = ['l10' => $c_l10, 'ha' => $c_ha, 'sz' => $c_sz, 'xg' => $c_xg];
  $lam = [0, 0];
  foreach ($wt as $k => $w) if ($w) for ($i = 0; $i < 2; $i++) $lam[$i] += $w * $C[$k][$i];
  /* 5) aralarındaki son 10 maç (son 5 yıl, tüm sezonlar): toplam gole doğru çek */
  $y5 = strtotime('-5 years', $g['ts']); $hh = [];
  foreach (array_reverse($HH) as $x) {
    if ($x[0] >= $g['ts'] || $x[0] < $y5) continue;
    $hh[] = $x; if (count($hh) >= 10) break;
  }
  $w = 0; $tg = null;
  if ($hh) {
    $k = count($hh); $w = MW['hh'] * $k / ($k + 3);
    $tg = array_sum(array_map(function ($x) { return $x[3] + $x[4]; }, $hh)) / $k;
    $tot = $lam[0] + $lam[1]; $nt = (1 - $w) * $tot + $w * $tg;
    $lam = [$lam[0] * $nt / $tot, $lam[1] * $nt / $tot];
  }
  $lh = r05($lam[0]); $la = r05($lam[1]);
  $R = rows_of($L['T']); $rk = function ($t) use ($R) { foreach ($R as $i => $r) if ($r[0] === $t) return [$i + 1, $r[7]]; return [0, 0]; };
  [$rh, $ph] = $rk($h); [$ra, $pa] = $rk($a);
  $pw = function ($x) { return '%' . round($x * 100); };
  $notes = [
    "$h maç öncesi iç sahada {$H['hp']} maçta {$H['hw']}G {$H['hd']}B {$H['hl']}M, gol averajı {$H['hgf']}-{$H['hga']}.",
    "$a maç öncesi deplasmanda {$A['ap']} maçta {$A['aw']}G {$A['ad']}B {$A['al']}M, gol averajı {$A['agf']}-{$A['aga']}.",
    "Sıralama: $h $rh. ($ph puan), $a $ra. ($pa puan).",
    'Gol beklentisi bu maçtan önceki verilerle otomatik hesaplandı: son 10 lig maçı ' . $pw($wt['l10']) . ' (' . f2($c_l10[0]) . '–' . f2($c_l10[1]) . '), iç saha/deplasman ' . $pw($wt['ha']) . ' (' . f2($c_ha[0]) . '–' . f2($c_ha[1]) . '), sezon geneli ' . $pw($wt['sz']) . ' (' . f2($c_sz[0]) . '–' . f2($c_sz[1]) . ')' . ($c_xg ? ', xG ' . $pw($wt['xg']) . ' (' . f2($c_xg[0]) . '–' . f2($c_xg[1]) . ')' : ', xG verisi yok') . ($hh ? '; aralarındaki son ' . count($hh) . ' maçta maç başı ' . f2($tg) . ' gol, ağırlık ' . $pw($w) : '; son 5 yılda aralarında maç yok') . ' → ' . f2($lh) . '–' . f2($la) . '.',
  ];
  $r2 = function ($v) { return $v ? [round($v[0], 2), round($v[1], 2)] : null; };
  $fm = ['v' => 2, 'l10' => $r2($c_l10), 'ha' => $r2($c_ha), 'sz' => $r2($c_sz), 'xg' => $r2($c_xg), 'n10' => [$n1, $n2],
    'hh' => $hh ? [round($tg, 2), count($hh), round($w, 3), array_map(function ($x) { return [date('m/Y', $x[0]), $x[1], $x[3], $x[4], $x[2]]; }, array_slice($hh, 0, 10))] : null,
    'wt' => array_map(function ($x) { return round($x, 3); }, $wt)];
  return ['lh' => $lh, 'la' => $la, 'fm' => $fm, 'notes' => $notes];
}


/* Model 3 (kullanıcının modeli, 17 Aralık): 1) son 10 lig maçında attığı ve yediği gol ortalaması,
   2) aralarındaki maçların gol ortalaması (son 7 yıl), 3) ilk yarı / ikinci yarı gol istatistiğinden ilk yarı gol tahmini.
   18 Aralık eklemeleri: A) ev sahibinin son 6 iç saha, konuğun son 6 deplasman maçı (son 10 maçla yarı yarıya),
   xG (maç başı ürettiği / izin verdiği, %25), yorgunluk (dinlenme farkı 3+ gün ve ≤3 gün dinlenme: %3).
   Ayarlar 1 Kasım–6 Aralık maçlarıyla seçildi; xG ve yorgunluk geçmiş veri olmadığı için test edilemedi. */
const M3P = ['K' => 2, 'g' => 1.05, 'hh' => 0.45, 'hk' => 4, 'iy' => 0.1, 'sk' => 8, 'ven' => 0.5, 'xg' => 0.25, 'rest' => 0.03];
function m3_index($G) {
  static $I = null, $N = -1;
  if ($I !== null && $N === count($G)) return $I;
  $I = []; $N = count($G);
  foreach ($G as $z) {
    if (!is_league($z['lg']) || $z['st'] !== 'post' || $z['hs'] === null) continue;
    $ht = $z['xd']['ht'] ?? null; $lg = $z['lg'];
    $I[$lg]['g'][] = [$z['ts'], $z['hs'] + $z['as_'], $ht ? $ht[0] + $ht[1] : null];
    $I[$lg]['t'][$z['home']][] = [$z['ts'], $z['hs'], $z['as_'], $ht ? $ht[0] : null, $ht ? $ht[1] : null, 1];
    $I[$lg]['t'][$z['away']][] = [$z['ts'], $z['as_'], $z['hs'], $ht ? $ht[1] : null, $ht ? $ht[0] : null, 0];
  }
  return $I;
}
function model_dom3($G, $g, $HH = [], $byT = [], $useXg = true) {
  $lg = $g['lg']; $I = m3_index($G); $ts = $g['ts']; $h = $g['home']; $a = $g['away']; $P = M3P;
  if (empty($I[$lg])) return null;
  $n = 0; $ft = 0; $hn = 0; $htg = 0; $hft = 0;
  foreach ($I[$lg]['g'] as [$t, $s, $hs]) { if ($t >= $ts) continue; $n++; $ft += $s; if ($hs !== null) { $hn++; $htg += $hs; $hft += $s; } }
  if ($n < 10) return null;
  $avg = $ft / $n / 2; $share = $hft > 0 ? $htg / $hft : 0.44;
  $bef = function ($t, $k) use ($I, $lg, $ts) { $L = array_values(array_filter($I[$lg]['t'][$t] ?? [], function ($x) use ($ts) { return $x[0] < $ts; })); return array_slice($L, -$k); };
  $Lh = $bef($h, 10); $La = $bef($a, 10);
  if (count($Lh) < 3 || count($La) < 3) return null;
  $av = function ($L, $i) use ($P, $avg, $share) {
    $v = array_values(array_filter(array_column($L, $i), function ($x) { return $x !== null; }));
    return (array_sum($v) + $P['K'] * $avg * ($i >= 3 ? $share : 1)) / (count($v) + $P['K']);
  };
  /* 1) son 10 maç */
  $s10 = [$av($Lh, 1), $av($Lh, 2), $av($La, 1), $av($La, 2)];
  /* A) iç saha / deplasman: ev sahibinin son 6 iç saha, konuğun son 6 deplasman maçı; son 10 maçla yarı yarıya */
  $Vh = array_slice(array_values(array_filter($bef($h, 60), function ($x) { return $x[5] === 1; })), -6);
  $Va = array_slice(array_values(array_filter($bef($a, 60), function ($x) { return $x[5] === 0; })), -6);
  $sv = [$av($Vh, 1), $av($Vh, 2), $av($Va, 1), $av($Va, 2)];
  $v = $P['ven']; $sx = [];
  for ($i = 0; $i < 4; $i++) $sx[$i] = (1 - $v) * $s10[$i] + $v * $sv[$i];
  $lh = ($sx[0] + $sx[3]) / 2; $la = ($sx[2] + $sx[1]) / 2; $c10 = [$lh, $la];
  /* xG: maç başı ürettiği ve rakibe izin verdiği xG (yalnızca oynanmamış maçta, güncel sezon verisi) */
  $XD = xg_data(); $XH = $XD['x'][$h] ?? null; $XA = $XD['x'][$a] ?? null; $cx = null;
  if ($useXg && $ts > time() && $XH && $XA && $XH['k'] === $lg && $XA['k'] === $lg && $XH['m'] > 0 && $XA['m'] > 0) {
    $cx = [($XH['xg'] / $XH['m'] + $XA['xga'] / $XA['m']) / 2, ($XA['xg'] / $XA['m'] + $XH['xga'] / $XH['m']) / 2];
    $lh = (1 - $P['xg']) * $lh + $P['xg'] * $cx[0]; $la = (1 - $P['xg']) * $la + $P['xg'] * $cx[1];
  }
  /* 2) aralarındaki maçlar, son 7 yıl (tüm karşılaşmalar) */
  $y7 = strtotime('-7 years', $ts); $hh = [];
  foreach ($HH as $x) if ($x[0] < $ts && $x[0] >= $y7) $hh[] = $x;
  $w = 0; $tg = null; $gh = null;
  if ($hh) {
    $k = count($hh); $w = $P['hh'] * $k / ($k + $P['hk']);
    $tg = array_sum(array_map(function ($x) { return $x[3] + $x[4]; }, $hh)) / $k;
    $gh = array_sum(array_map(function ($x) use ($h) { return $x[1] === $h ? $x[3] : $x[4]; }, $hh)) / $k;
    $lh = (1 - $w) * $lh + $w * $gh; $la = (1 - $w) * $la + $w * ($tg - $gh);
  }
  $lh *= $P['g']; $la *= $P['g'];
  /* yorgunluk: son maçından bu yana geçen gün (lig, kupa, Avrupa); ≤3 gün dinlenen ve rakibinden 3+ gün az dinlenen takım: hücum -%3, rakip +%3 */
  $rest = function ($t) use ($byT, $ts) { $p = null; foreach ($byT[$t] ?? [] as $z) if ($z['ts'] < $ts - 3600 && ($p === null || $z['ts'] > $p)) $p = $z['ts']; return $p ? (int)floor(($ts - $p) / 86400) : null; };
  $rH = $rest($h); $rA = $rest($a); $rf = 0;
  if ($rH !== null && $rA !== null) {
    if ($rH <= 3 && $rA - $rH >= 3) { $lh *= 1 - $P['rest']; $la *= 1 + $P['rest']; $rf = -1; }
    elseif ($rA <= 3 && $rH - $rA >= 3) { $la *= 1 - $P['rest']; $lh *= 1 + $P['rest']; $rf = 1; }
  }
  /* 3) ilk yarı: sezondaki ilk yarı attığı/yediği ve ilk yarı gol payı */
  $Sh = $bef($h, 40); $Sa = $bef($a, 40);
  $iyH = [$av($Sh, 3), $av($Sh, 4)]; $iyA = [$av($Sa, 3), $av($Sa, 4)];
  $pay = function ($L) use ($P, $share, $avg) { $p = 0; $q = 0; foreach ($L as $x) if ($x[3] !== null) { $p += $x[3] + $x[4]; $q += $x[1] + $x[2]; } return ($p + $P['sk'] * $share * $avg * 2) / ($q + $P['sk'] * $avg * 2); };
  $rs = ($pay($Sh) + $pay($Sa)) / 2;
  $ih = $P['iy'] * ($iyH[0] + $iyA[1]) / 2 + (1 - $P['iy']) * $lh * $rs;
  $ia = $P['iy'] * ($iyA[0] + $iyH[1]) / 2 + (1 - $P['iy']) * $la * $rs;
  $lh = r05($lh); $la = r05($la);
  $ih = round(max(0.05, $ih), 2); $ia = round(max(0.05, $ia), 2);
  $p2 = function ($x) { return round($x, 2); };
  $notes = [
    "Son 10 lig maçı: $h maç başı " . f2($s10[0]) . ' attı, ' . f2($s10[1]) . " yedi; $a " . f2($s10[2]) . ' attı, ' . f2($s10[3]) . ' yedi.',
    $hh ? 'Son 7 yılda aralarında ' . count($hh) . ' maç, maç başı ' . f2($tg) . ' gol (ağırlık %' . round($w * 100) . ').' : 'Son 7 yılda aralarında maç yok.',
    'İlk yarı: iki takımın maçlarında ilk yarıda atılan gollerin payı %' . round($rs * 100) . ', ilk yarı gol beklentisi ' . f2($ih + $ia) . '.',
  ];
  $fm = ['v' => 3, 's10' => array_map($p2, $s10), 'n10' => [count($Lh), count($La)], 'c10' => array_map($p2, $c10),
    'sv' => array_map($p2, $sv), 'nv' => [count($Vh), count($Va)], 'xg' => $cx ? array_map($p2, $cx) : null, 'rest' => [$rH, $rA, $rf],
    'hh' => $hh ? [$p2($tg), count($hh), round($w, 3), $p2($gh)] : null, 'iy' => [array_map($p2, $iyH), array_map($p2, $iyA), round($rs, 3), round($share, 3)], 'g' => $P['g']];
  return ['lh' => $lh, 'la' => $la, 'ih' => $ih, 'ia' => $ia, 'fm' => $fm, 'notes' => $notes];
}

function team_level($G, $name, $country, $before, &$cache) {
  foreach ([$country => 1, $country . '2' => 2] as $lg => $lev) {
    if (!isset($cache[$lg . $before])) $cache[$lg . $before] = league_table($G, $lg, $before);
    $L = $cache[$lg . $before];
    if ($L['n'] >= 10 && isset($L['T'][$name])) {
      $X = $L['T'][$name]; $n = $X['hp'] + $X['ap'];
      return ['lev' => $lev, 'att' => sh((($X['hgf'] + $X['agf']) / max(1, $n)) / $L['avg'], $n), 'def' => sh((($X['hga'] + $X['aga']) / max(1, $n)) / $L['avg'], $n), 'L' => $L, 'n' => $n, 'w' => $X['hw'] + $X['aw'], 'd' => $X['hd'] + $X['ad'], 'l' => $X['hl'] + $X['al'], 'gf' => $X['hgf'] + $X['agf'], 'ga' => $X['hga'] + $X['aga']];
    }
  }
  return ['lev' => 3, 'att' => 0.55, 'def' => 1.6];
}
function model_cup($G, $g, &$cache) {
  $c = CUP[$g['lg']][2];
  $H = team_level($G, $g['home'], $c, $g['ts'], $cache); $A = team_level($G, $g['away'], $c, $g['ts'], $cache);
  $top = $cache[$c . $g['ts']];
  $aH = $top['n'] >= 10 ? $top['avgH'] : 1.45; $aA = $top['n'] >= 10 ? $top['avgA'] : 1.15;
  if ($H['lev'] == 2 && $A['lev'] == 2) {
    $S = $H['L']; $lh = $S['avgH'] * $H['att'] * $A['def']; $la = $S['avgA'] * $A['att'] * $H['def'];
  } else {
    $sc = function ($X) { if ($X['lev'] == 2) { $X['att'] *= 0.75; $X['def'] *= 1.30; } return $X; };
    $h = $sc($H); $a = $sc($A);
    $lh = $aH * $h['att'] * $a['def']; $la = $aA * $a['att'] * $h['def'];
  }
  if ($H['lev'] < $A['lev']) $lh *= 0.92;
  if ($A['lev'] < $H['lev']) $la *= 0.92;
  $lh = r05(0.75 * $lh + 0.25 * 1.55); $la = r05(0.75 * $la + 0.25 * 1.13);
  $lvl = ['', 'üst lig', '2. lig', 'alt lig (verisi yok)'];
  $d = function ($n, $X) use ($lvl) { return $X['lev'] < 3 ? "$n: {$lvl[$X['lev']]}, bu sezon {$X['n']} lig maçında {$X['w']}G {$X['d']}B {$X['l']}M, {$X['gf']}-{$X['ga']}." : "$n: {$lvl[3]}; seviyesine göre varsayılan güç kullanıldı."; };
  $notes = [$d($g['home'], $H), $d($g['away'], $A), 'Kupa maçı: gol beklentisi takımların lig kayıtlarından ve lig seviyesinden kaba olarak hesaplandı; üst lig takımına rotasyon payı (−%8) verildi ve sonuç kupa ortalamasıyla harmanlandı.'];
  return ['lh' => $lh, 'la' => $la, 'notes' => $notes];
}
function country_of($G, $name) {
  static $C = null;
  if ($C === null) { $C = []; foreach ($G as $g) if (isset(DOM[$g['lg']])) { $C[$g['home']] = $g['lg']; $C[$g['away']] = $g['lg']; } }
  return $C[$name] ?? null;
}
function model_eur($G, $g) {
  $T = []; $n = 0; $gs = 0;
  foreach ($G as $x) {
    if ($x['lg'] !== $g['lg'] || $x['st'] !== 'post' || $x['ts'] >= $g['ts'] || $x['hs'] === null) continue;
    $n++; $gs += $x['hs'] + $x['as_'];
    foreach ([[$x['home'], $x['hs'], $x['as_']], [$x['away'], $x['as_'], $x['hs']]] as [$t, $f, $c]) {
      if (!isset($T[$t])) $T[$t] = [0, 0, 0, 0, 0, 0];
      $T[$t][0]++; $T[$t][1] += $f; $T[$t][2] += $c; $T[$t][$f > $c ? 3 : ($f == $c ? 4 : 5)]++;
    }
  }
  $avg = $n >= 10 ? $gs / (2 * $n) : 1.4;
  $r = function ($t) use ($T, $avg) { $X = $T[$t] ?? [0, 0, 0, 0, 0, 0]; $k = $X[0]; return [$k ? (($k * (($X[1] / $k) / $avg) + 4) / ($k + 4)) : 1, $k ? (($k * (($X[2] / $k) / $avg) + 4) / ($k + 4)) : 1, $X]; };
  [$aH, $dH, $XH] = $r($g['home']); [$aA, $dA, $XA] = $r($g['away']);
  $cH = country_of($G, $g['home']); $cA = country_of($G, $g['away']);
  $SH = SC[$cH] ?? 0.9; $SA = SC[$cA] ?? 0.9; $rr = pow($SH / $SA, 0.8);
  $lh = r05($avg * 1.12 * $aH * $dA * $rr); $la = r05($avg * 0.88 * $aA * $dH / $rr);
  $d = function ($t, $X, $c) { return $X[0] ? "$t: bu sezon bu turnuvada {$X[0]} maçta {$X[3]}G {$X[4]}B {$X[5]}M, {$X[1]}-{$X[2]}" . ($c ? '' : ' (ülke ligi programda yok, ülke katsayısı 0,90 varsayıldı)') . '.' : "$t: bu turnuvada henüz maç verisi yok."; };
  return ['lh' => $lh, 'la' => $la, 'notes' => [$d($g['home'], $XH, $cH), $d($g['away'], $XA, $cA), 'Gol beklentisi turnuvadaki gol kayıtlarından ve takımların ülke ligi seviyesinden (katsayı) hesaplandı; örneklem küçük olduğu için kaba bir tahmindir.']];
}

/* ================= base.json (sitenin otomatik verisi) ================= */
function build_base() {
  @set_time_limit(600);
  $now = time(); $t0 = today();
  $SRC = all_sources();
  $wFrom = strtotime(addday($t0, -11) . ' 00:00'); $wTo = strtotime(addday($t0, 5) . ' 23:59:59');
  $prev = season_start() - 370 * 86400;
  $s = db()->prepare('SELECT id,lg,ts,home,away,hs,as_,st,x FROM games WHERE ts>=? ORDER BY ts'); $s->execute([$prev]);
  $GP = $s->fetchAll();
  foreach ($GP as &$g) { $g['ts'] = (int)$g['ts']; $g['hs'] = $g['hs'] === null ? null : (int)$g['hs']; $g['as_'] = $g['as_'] === null ? null : (int)$g['as_']; $g['xd'] = json_decode($g['x'] ?: '{}', true) ?: []; } unset($g);
  $ss = season_start();
  $G = array_values(array_filter($GP, function ($g) use ($ss) { return $g['ts'] >= $ss; }));
  $P = []; foreach (db()->query('SELECT id,j FROM preds') as $r) $P[$r['id']] = json_decode($r['j'], true);
  /* aralarındaki maçlar: son 7 yılın tüm biten maçları (M2 5 yılını, M3 7 yılını kullanır), takım çiftine göre (eski sezonlar job_hist ile iner) */
  $HHM = []; $pk = function ($x, $y) { return $x < $y ? "$x|$y" : "$y|$x"; };
  $s = db()->prepare("SELECT ts,home,away,hs,as_ FROM games WHERE st='post' AND hs IS NOT NULL AND ts>=? ORDER BY ts"); $s->execute([$now - (7 * 366 + 30) * 86400]);
  foreach ($s as $r) $HHM[$pk($r['home'], $r['away'])][(int)$r['ts'] . $r['home']] = [(int)$r['ts'], $r['home'], $r['away'], (int)$r['hs'], (int)$r['as_']];
  foreach ($HHM as &$v) $v = array_values($v); unset($v);
  $save = db()->prepare('INSERT INTO preds(id,ts,j) VALUES(?,?,?) ON DUPLICATE KEY UPDATE j=VALUES(j)');
  $out = ['m' => [], 'f' => [], 'nm' => [], 'gs' => [], 'ha' => [], 'st' => [], 'stk' => [], 'stsrc' => []];
  $cache = [];
  // takım bazında tüm maçlar (son 10 maç için)
  $byT = [];
  foreach ($GP as $g) if ($g['st'] === 'post' && $g['hs'] !== null) { $byT[$g['home']][] = $g; $byT[$g['away']][] = $g; }
  foreach ($G as $g) {
    if ($g['ts'] < $wFrom || $g['ts'] > $wTo || $g['st'] === 'pp') continue;
    $lg = $g['lg'];
    if (!in_bulletin($lg)) continue; // gösterilmeyen 2. ligler yalnızca model verisi
    if (is_youth($g['home']) || is_youth($g['away'])) continue; // U21 ve yedek takımlar bültene alınmaz
    $id = $g['id']; $x = json_decode($g['x'] ?: '{}', true) ?: [];
    $started = $g['ts'] <= $now;
    if ($started && isset($P[$id])) $p = $P[$id];
    else {
      $p = is_league($lg) ? model_dom($G, $GP, $g, $HHM[$pk($g['home'], $g['away'])] ?? []) : (isset(EUR[$lg]) ? model_eur($G, $g) : model_cup($G, $g, $cache));
      if (!$p) continue;
    }
    /* model seçimi: M1 (eski) ve M3 (kullanıcının modeli) lig maçlarında; başlamış maçta yoksa maç öncesi verilerle bir kez hesaplanır */
    $chg = !$started || !isset($P[$id]);
    if (is_league($lg) && (!array_key_exists('m1', $p) || (!$started && ($p['m3']['fm']['sv'] ?? null) === null))) {
      $p['m1'] = null; /* 20 Aralık: M1 kaldırıldı, yalnızca M3 */
      $p['m3'] = model_dom3($G, $g, $HHM[$pk($g['home'], $g['away'])] ?? [], $byT);
      $chg = true;
    }
    if ($chg) $save->execute([$id, $g['ts'], json_encode($p, JSON_UNESCAPED_UNICODE)]);
    $c = comp_name($lg) . ' · ' . (is_league($lg) ? 'lig maçı' : (($x['note'] ?? '') ?: (isset(EUR[$lg]) ? 'maç' : 'kupa maçı')));
    $m = ['id' => $id, 'g' => date('Y-m-d', $g['ts']), 'h' => $g['home'], 'a' => $g['away'], 't' => date('H:i', $g['ts']), 'c' => $c, 'lh' => $p['lh'], 'la' => $p['la'], 'lite' => 1, 'notes' => $p['notes'], 'auto' => 1];
    /* 21 Aralık: tarayıcının canlı skor için yalnızca bu ligi sorması için ESPN kodu */
    $src = $SRC[$lg] ?? ''; if ($src !== '' && !ext_src($src)) $m['k'] = $src;
    if (!empty($p['fm'])) $m['fm'] = $p['fm'];
    /* 20 Aralık: tek model M3. Lig maçında M3 varsa ana değer odur; kupa/Avrupa maçlarında kendi modeli kalır */
    if (!empty($p['m3']['lh'])) { $m['lh'] = $p['m3']['lh']; $m['la'] = $p['m3']['la']; if (!empty($p['m3']['fm'])) $m['fm'] = $p['m3']['fm']; if (!empty($p['m3']['notes'])) $m['notes'] = $p['m3']['notes']; $m['m3'] = $p['m3']; }
    $out['m'][] = $m;
    // son 10 maç ve aralarındaki maçlar
    $f10 = function ($t) use ($byT, $g) {
      $o = [];
      foreach (array_reverse($byT[$t] ?? []) as $z) {
        if ($z['ts'] >= $g['ts']) continue;
        $home = $z['home'] === $t;
        $o[] = [date('d.m', $z['ts']), $home ? 'E' : 'D', $home ? $z['away'] : $z['home'], $home ? $z['hs'] : $z['as_'], $home ? $z['as_'] : $z['hs'], comp_abbr($z['lg'])];
        if (count($o) >= 10) break;
      }
      return $o;
    };
    $h2 = []; $y5 = strtotime('-5 years', $g['ts']);
    foreach (array_reverse($HHM[$pk($g['home'], $g['away'])] ?? []) as $z) {
      if ($z[0] >= $g['ts'] || $z[0] < $y5) continue;
      $h2[] = [date('m/Y', $z[0]), $z[1], $z[3], $z[4], $z[2]];
      if (count($h2) >= 10) break;
    }
    $hd = meta('hist_done') === '1';
    $out['f'][$id] = ['h' => $f10($g['home']), 'a' => $f10($g['away']), 'h2' => $h2, 'hn' => $h2 ? 'Son 5 yıldaki son ' . count($h2) . ' karşılaşma (ESPN; programın kapsadığı lig, kupa ve Avrupa maçları).' . ($hd ? '' : ' Eski sezonlar henüz iniyor; liste birkaç saat içinde tamamlanır.') : 'Son 5 yılda programın kapsadığı turnuvalarda karşılaşmadılar' . ($hd ? '.' : ' (eski sezonlar henüz iniyor).'), 'src' => 'Son 10 maç (ESPN). Programın kapsadığı lig, kupa ve Avrupa maçları.'];
    $out['nm'][$id] = [$g['home'], $g['away']];
    if (is_league($lg)) {
      $LG = []; $hh = []; $hv = []; $av = []; $h6 = []; $a6 = [];
      foreach ($G as $z) {
        if ($z['lg'] !== $lg || $z['st'] !== 'post' || $z['ts'] >= $g['ts'] || $z['hs'] === null) continue;
        $r = [$z['hs'] + $z['as_'], $z['hs'] > 0 && $z['as_'] > 0 ? 1 : 0];
        $LG[] = $r;
        if ($z['home'] === $g['home']) $hv[] = $r;
        if ($z['away'] === $g['away']) $av[] = $r;
        if ($z['home'] === $g['home'] || $z['away'] === $g['home']) $h6[] = $r;
        if ($z['home'] === $g['away'] || $z['away'] === $g['away']) $a6[] = $r;
      }
      foreach ($HHM[$pk($g['home'], $g['away'])] ?? [] as $z) if ($z[0] < $g['ts'] && $z[0] >= $y5) $hh[] = [$z[3] + $z[4], $z[3] > 0 && $z[4] > 0 ? 1 : 0];
      $out['gs'][$id] = ['h' => gstat($hv), 'a' => gstat($av), 'h6' => gstat(array_slice($h6, -10)), 'a6' => gstat(array_slice($a6, -10)), 'hh' => gstat(array_slice($hh, -10)), 'lg' => gstat($LG)];
    }
  }
  // puan tabloları ve takım iç saha/deplasman kayıtları (güncel)
  foreach (DOM as $k => $d) {
    $L = league_table($G, $k, PHP_INT_MAX);
    if ($L['n'] < 1) continue;
    $R = rows_of($L['T']);
    $out['st'][$k] = ['n' => $d[1], 'rows' => $R]; $out['stk'][$d[1]] = $k; $out['stsrc'][$k] = 'ESPN maç sonuçlarından otomatik hesaplandı';
    foreach ($R as $i => $r) { $X = $L['T'][$r[0]]; $out['ha'][$r[0]] = ['lg' => $d[1], 'h' => [$X['hp'], $X['hw'], $X['hd'], $X['hl'], $X['hgf'], $X['hga']], 'a' => [$X['ap'], $X['aw'], $X['ad'], $X['al'], $X['agf'], $X['aga']], 'r' => $i + 1, 'p' => $r[7], 'n' => count($R)]; }
  }
  foreach (EUR as $k => $d) {
    $from = strtotime(date('Y', $ss) . '-09-01'); $to = strtotime((date('Y', $ss) + 1) . '-02-01');
    $GG = array_filter($G, function ($g) use ($from, $to) { return $g['ts'] >= $from && $g['ts'] < $to; });
    $L = league_table($GG, $k, PHP_INT_MAX);
    if ($L['n'] < 1) continue;
    $out['st'][$k] = ['n' => $d[1] . ' · lig aşaması', 'rows' => rows_of($L['T'])]; $out['stk'][$d[1]] = $k; $out['stsrc'][$k] = 'ESPN lig aşaması sonuçlarından otomatik hesaplandı';
  }
  $XD = xg_data(); $out['xg'] = $XD['x']; $out['xgavg'] = $XD['av'];
  $out['sh'] = shot_stats($G); $out['tr'] = trends($G); $out['cal'] = calibration($GP, $P);
  $out['lu'] = []; $out['ab'] = [];
  try {
    migrate();
    $ids = array_column($out['m'], 'id');
    foreach (db()->query('SELECT id,j FROM lineups') as $r) if (in_array($r['id'], $ids, true)) $out['lu'][$r['id']] = json_decode($r['j'], true);
    foreach (db()->query('SELECT id,j FROM absences') as $r) if (in_array($r['id'], $ids, true)) $out['ab'][$r['id']] = json_decode($r['j'], true);
    db()->prepare('DELETE FROM lineups WHERE upd<?')->execute([$now - 20 * 86400]);
    db()->prepare('DELETE FROM absences WHERE upd<?')->execute([$now - 20 * 86400]);
  } catch (Throwable $e) { }
  $out['built'] = $now; $out['today'] = $t0;
  @mkdir(__DIR__ . '/cache', 0755, true);
  file_put_contents(__DIR__ . '/cache/base.json.tmp', json_encode($out, JSON_UNESCAPED_UNICODE));
  rename(__DIR__ . '/cache/base.json.tmp', __DIR__ . '/cache/base.json');
  // eski kayıtları temizle (40 günden eski tahmin ve oranlar)
  db()->prepare('DELETE FROM preds WHERE ts<?')->execute([$now - 400 * 86400]);
  /* gizli deneme (25 Aralık): yeni modelin tahminleri kaydedilir; hata verirse site etkilenmez */
  try { golge_yaz($G, $GP, $HHM, $byT, $pk); } catch (Throwable $e) { logm('golge: ' . $e->getMessage()); }
  return count($out['m']);
}

/* yeni ilk 11'ler gelince bülten baştan kurulmaz, yalnızca bu bölümü yenilenir (26 Aralık hız) */
function base_lineups() {
  $f = __DIR__ . '/cache/base.json'; $B = json_decode(@file_get_contents($f), true);
  if (empty($B['m'])) { build_base(); return; }
  $ids = array_flip(array_column($B['m'], 'id')); $B['lu'] = [];
  foreach (db()->query('SELECT id,j FROM lineups') as $r) if (isset($ids[$r['id']])) $B['lu'][$r['id']] = json_decode($r['j'], true);
  file_put_contents($f . '.tmp', json_encode($B, JSON_UNESCAPED_UNICODE)); rename($f . '.tmp', $f);
}

/* ================= Geçmiş (23 Aralık) =================
   Son $days günün biten maçları, skor bilinmiyormuş gibi bugünkü algoritmayla yeniden tahmin edilir:
   modeller (M3, kupa, Avrupa) yalnızca maç saatinden ÖNCEKİ maçları kullanır; xG verisi oynanmış maçlarda hiç kullanılmaz.
   Sinyal seçimi tarayıcıda, ana sayfadaki kuralın aynısıyla yapılır. Çıktı: cache/gecmis.json */
function build_gecmis($days = 60) {
  @set_time_limit(600);
  $now = time(); $t0 = today();
  $from = strtotime(addday($t0, -$days) . ' 00:00'); $to = strtotime($t0 . ' 00:00');
  $s = db()->prepare('SELECT id,lg,ts,home,away,hs,as_,st,x FROM games WHERE ts>=? ORDER BY ts'); $s->execute([season_start() - 370 * 86400]);
  $GP = $s->fetchAll();
  foreach ($GP as &$g) { $g['ts'] = (int)$g['ts']; $g['hs'] = $g['hs'] === null ? null : (int)$g['hs']; $g['as_'] = $g['as_'] === null ? null : (int)$g['as_']; $g['xd'] = json_decode($g['x'] ?: '{}', true) ?: []; } unset($g);
  $ss = season_start();
  $G = array_values(array_filter($GP, function ($g) use ($ss) { return $g['ts'] >= $ss; }));
  $pk = function ($x, $y) { return $x < $y ? "$x|$y" : "$y|$x"; };
  $HHM = [];
  $s = db()->prepare("SELECT ts,home,away,hs,as_ FROM games WHERE st='post' AND hs IS NOT NULL AND ts>=? ORDER BY ts"); $s->execute([$now - (7 * 366 + 30) * 86400]);
  foreach ($s as $r) $HHM[$pk($r['home'], $r['away'])][] = [(int)$r['ts'], $r['home'], $r['away'], (int)$r['hs'], (int)$r['as_']];
  $byT = [];
  foreach ($GP as $g) if ($g['st'] === 'post' && $g['hs'] !== null) { $byT[$g['home']][] = $g; $byT[$g['away']][] = $g; }
  $cache = []; $R = []; $ids = [];
  foreach ($G as $g) {
    if ($g['ts'] < $from || $g['ts'] >= $to || $g['st'] !== 'post' || $g['hs'] === null) continue;
    $lg = $g['lg'];
    if (!in_bulletin($lg) || is_youth($g['home']) || is_youth($g['away'])) continue;
    $p = null;
    if (is_league($lg)) {
      $p = model_dom3($G, $g, $HHM[$pk($g['home'], $g['away'])] ?? [], $byT);
      if (!$p || empty($p['lh'])) $p = model_dom($G, $GP, $g, $HHM[$pk($g['home'], $g['away'])] ?? []);
    } elseif (isset(EUR[$lg])) $p = model_eur($G, $g);
    else $p = model_cup($G, $g, $cache);
    if (!$p || !($p['lh'] > 0) || !($p['la'] > 0)) continue;
    $x = $g['xd'];
    $c = comp_name($lg) . ' · ' . (is_league($lg) ? 'lig maçı' : (($x['note'] ?? '') ?: (isset(EUR[$lg]) ? 'maç' : 'kupa maçı')));
    $R[] = ['id' => $g['id'], 'g' => date('Y-m-d', $g['ts']), 't' => date('H:i', $g['ts']), 'c' => $c, 'h' => $g['home'], 'a' => $g['away'],
      'lh' => round($p['lh'], 2), 'la' => round($p['la'], 2), 's' => [$g['hs'], $g['as_']]] + (isset($x['ht']) ? ['ht' => $x['ht']] : []) + (($n9 = n90_of($x, $g['hs'], $g['as_'])) !== null ? ['n9' => $n9] : []);
    $ids[] = $g['id'];
  }
  /* o günlerin iddaa oranları (varsa) */
  $O = [];
  foreach (array_chunk($ids, 400) as $ch) {
    $in = implode(',', array_fill(0, count($ch), '?'));
    try { $q = db()->prepare("SELECT id,o25,o35,u25,u35,kgv,kgy,ms1,msx,ms2,c1x,c12,cx2 FROM odds WHERE id IN ($in)"); $q->execute($ch); } catch (Throwable $e) { continue; }
    foreach ($q as $r) { $o = []; foreach (['o25' => 'Üst 2.5', 'o35' => 'Üst 3.5', 'u25' => 'Alt 2.5', 'u35' => 'Alt 3.5', 'kgv' => 'KG Var', 'kgy' => 'KG Yok', 'ms1' => '1', 'msx' => 'X', 'ms2' => '2', 'c1x' => '1X', 'c12' => '12', 'cx2' => 'X2'] as $cc => $k) if (isset($r[$cc]) && $r[$cc] !== null) $o[$k] = (float)$r[$cc]; if ($o) $O[$r['id']] = $o; }
  }
  foreach ($R as &$m) if (isset($O[$m['id']])) $m['o'] = $O[$m['id']]; unset($m);
  @mkdir(__DIR__ . '/cache', 0755, true);
  file_put_contents(__DIR__ . '/cache/gecmis.json.tmp', json_encode(['built' => $now, 'from' => addday($t0, -$days), 'to' => addday($t0, -1), 'days' => $days, 'm' => $R], JSON_UNESCAPED_UNICODE));
  rename(__DIR__ . '/cache/gecmis.json.tmp', __DIR__ . '/cache/gecmis.json');
  return count($R);
}

/* ================= Biten maçların iddaa oranları (27 Aralık) =================
   Mackolik gün listesi: [18] 1, [19] X, [20] 2, [21] 2,5 alt, [22] 2,5 üst (iddaa'nın maç öncesi son oranı; oran yoksa 0).
   Bültenden okunmuş oran değişmez, yalnızca eksik bahisler yazılır. Listede KG ve çifte şans yok; iddaa'nın çifte şans oranı
   maç sonucu oranlarından çıktığı için (1 / (1/a + 1/b)) burada da öyle hesaplanır, 1,01'in altı bültendeki gibi kapalı sayılır. */
function eski_oran_gun() { /* sıradaki günler (en çok 12) */
  $son = addday(today(), (int)date('G') >= 6 ? -1 : -2);
  $d = max((string)meta('eo_son'), addday(today(), -62)); $L = [];
  while ($d < $son && count($L) < 12) { $d = addday($d, 1); $L[] = $d; }
  return $L;
}
function job_eski_oran() {
  $L = eski_oran_gun(); if (!$L) return '';
  @set_time_limit(300); http_prefetch(array_map('mk_url', $L), 30);
  $n = 0; $tm = 0; $bad = '';
  foreach ($L as $d) {
    $j = http_json(mk_url($d), 30);
    if (!$j || !isset($j['m'])) { $bad = $d; break; } /* sonraki turda aynı günden sürer */
    list($y, $t) = eski_oran_yaz($d, $j['m']); unset($j); $n += $y; $tm += $t;
    meta('eo_son', $d);
  }
  if (!$bad && !eski_oran_gun()) meta('gecmis_day', ''); /* Geçmiş, tamamlanan oranlarla yeniden hesaplansın */
  $r = "eski oran: $tm maçın $n tanesi eşleşti, " . meta('eo_son') . ' gününe kadar' . ($bad ? " · alınamayan gün: $bad" : '');
  logm($r); return $r;
}
/* bir günün biten maçlarını saat, skor ve takım adıyla eşler: [eşleşen, biten maç] */
function eski_oran_yaz($d, $rows) {
  $a = strtotime("$d 00:00");
  $s = db()->prepare("SELECT g.id,g.ts,g.home,g.away,g.hs,g.as_,th.raw hr,ta.raw ar FROM games g LEFT JOIN teams th ON th.tid=CONCAT(LEFT(g.hid,1),':',SUBSTRING(g.hid,2)) LEFT JOIN teams ta ON ta.tid=CONCAT(LEFT(g.aid,1),':',SUBSTRING(g.aid,2)) WHERE g.ts>=? AND g.ts<? AND g.st='post' AND g.hs IS NOT NULL");
  $s->execute([$a, $a + 86400]); $G = $s->fetchAll(); if (!$G) return [0, 0];
  $C = [];
  foreach ($rows as $r) {
    if (!is_array($r) || count($r) < 37 || !is_array($r[36]) || (string)($r[36][11] ?? '1') !== '1') continue;
    if (preg_match('/\((K|U\d\d)\)|\bU\d\d\b|Kadın/u', $r[2] . ' ' . $r[4] . ' ' . ($r[36][3] ?? '')) || !((float)$r[18] > 1 || (float)$r[22] > 1)) continue;
    $t = strtotime($d . ' ' . $r[16]); if ($t) $C[] = [$t, $r];
  }
  $P = [];
  foreach ($G as $i => $g) foreach ($C as $c => list($t, $r)) {
    if (abs($t - (int)$g['ts']) > 1800 || (int)$r[12] !== (int)$g['hs'] || (int)$r[13] !== (int)$g['as_']) continue;
    $h = max(iddaa_side($r[2], $g['home']), $g['hr'] ? iddaa_side($r[2], $g['hr']) : 0); $w = max(iddaa_side($r[4], $g['away']), $g['ar'] ? iddaa_side($r[4], $g['ar']) : 0);
    if ($h + $w >= 2) $P[] = [$h + $w, $i, $c];
  }
  usort($P, function ($x, $y) { return $y[0] <=> $x[0]; });
  $gi = $ci = []; $n = 0;
  foreach ($P as list(, $i, $c)) {
    if (isset($gi[$i]) || isset($ci[$c])) continue;
    $gi[$i] = $ci[$c] = 1; $n++; $r = $C[$c][1]; $id = $G[$i]['id'];
    $q = db()->prepare('SELECT * FROM odds WHERE id=?'); $q->execute([$id]); $e = $q->fetch() ?: []; $V = [];
    $x = [(float)$r[18], (float)$r[19], (float)$r[20]]; $al = (float)$r[21]; $us = (float)$r[22];
    if ($al > 1 && $us > 1 && (empty($e['o25']) || empty($e['u25']))) $V += ['o25' => $us, 'u25' => $al];
    if (min($x) >= 1 && $x[1] > 1 && (empty($e['ms1']) || empty($e['msx']) || empty($e['ms2']))) {
      $V += ['ms1' => $x[0], 'msx' => $x[1], 'ms2' => $x[2]];
      foreach (['c1x' => [0, 1], 'c12' => [0, 2], 'cx2' => [1, 2]] as $k => $z) { $o = round(1 / (1 / $x[$z[0]] + 1 / $x[$z[1]]), 2); $V[$k] = $o >= 1.01 ? $o : null; }
    }
    if (!$V) continue;
    if (!$e) $V['rd'] = time();
    $K = array_keys($V);
    db()->prepare('INSERT INTO odds(id,' . implode(',', $K) . ') VALUES(?' . str_repeat(',?', count($K)) . ') ON DUPLICATE KEY UPDATE ' . implode(',', array_map(function ($k) { return "$k=VALUES($k)"; }, $K)))->execute(array_merge([$id], array_values($V)));
  }
  return [$n, count($G)];
}

/* ================= Eski sezonlar (aralarındaki maçlar için, son 5 yıl) =================
   Bir kerelik ve parça parça: her çalışmada birkaç ay indirilir, bitince hist_done=1. */
function hist_tasks($y7 = false) {
  $T = []; $ss = season_start();
  $from = strtotime(date('Y-m-01', $ss - ($y7 ? 7 : 5) * 366 * 86400)); $to = $y7 ? strtotime(date('Y-m-01', $ss - 5 * 366 * 86400)) : $ss - 366 * 86400;
  foreach (DOM as $lg => $d) if (isset(HIST_LG[$lg])) for ($t = $from; $t < $to; $t = strtotime('+1 month', $t)) {
    $m = (int)date('n', $t); if ($m == 6 || $m == 7) continue; /* yaz arası */
    $T[] = [$lg, $d[0], date('Ymd', $t), date('Ymd', strtotime('+1 month -1 day', $t))];
  }
  return $T;
}
function job_hist($per = 6) {
  @set_time_limit(300);
  $y7 = meta('hist_done') === '1'; $pk = $y7 ? 'hist7' : 'hist';
  $T = hist_tasks($y7); $i = (int)meta($pk . '_pos'); $n = 0; $bad = 0; $t0 = microtime(true);
  for ($k = 0; $k < $per && $i < count($T); $k++, $i++) {
    [$lg, $src, $f, $to] = $T[$i];
    $r = pull($lg, $src, $f, $to); if ($r < 0) $bad++; else $n += $r;
    if (microtime(true) - $t0 > 40) { $i++; break; }
  }
  meta($pk . '_pos', $i);
  if ($i >= count($T)) meta($pk . '_done', '1');
  $m = ($y7 ? 'hist (6-7. yıllar)' : 'hist') . ": $i/" . count($T) . " parça, $n maç" . ($bad ? ", $bad parça alınamadı" : '');
  logm($m);
  return $m;
}

/* ================= Şut istatistikleri (takım, bu sezon lig maçları) ================= */
function shot_stats($G) {
  $T = [];
  foreach ($G as $z) {
    if (!is_league($z['lg']) || $z['st'] !== 'post' || empty($z['xd']['sot']) || empty($z['xd']['sh'])) continue;
    foreach ([[$z['home'], 0, $z['hs'], $z['as_']], [$z['away'], 1, $z['as_'], $z['hs']]] as [$t, $i, $f, $c]) {
      if (!isset($T[$t])) $T[$t] = ['lg' => comp_name($z['lg']), 'k' => $z['lg'], 'm' => 0, 'sh' => 0, 'sot' => 0, 'sha' => 0, 'sota' => 0, 'g' => 0, 'ga' => 0];
      $X = &$T[$t];
      $X['m']++; $X['sh'] += $z['xd']['sh'][$i]; $X['sot'] += $z['xd']['sot'][$i]; $X['sha'] += $z['xd']['sh'][1 - $i]; $X['sota'] += $z['xd']['sot'][1 - $i]; $X['g'] += $f; $X['ga'] += $c;
      unset($X);
    }
  }
  return $T;
}

/* ================= Trendler (takım bazında gol eğilimleri) ================= */
function trends($G) {
  $out = [];
  foreach (DOM as $k => $d) {
    $T = [];
    foreach ($G as $z) {
      if ($z['lg'] !== $k || $z['st'] !== 'post' || $z['hs'] === null) continue;
      $ht = $z['xd']['ht'] ?? null;
      foreach ([[$z['home'], $z['hs'], $z['as_'], 'h'], [$z['away'], $z['as_'], $z['hs'], 'a']] as [$t, $f, $c, $v]) $T[$t][] = [$f, $c, $ht ? $ht[0] + $ht[1] : null, $v];
    }
    if (!$T) continue;
    $row = function ($t, $L) {
      $n = count($L); if (!$n) return null;
      $s = ['g' => 0, 'o15' => 0, 'o25' => 0, 'o35' => 0, 'kg' => 0, 'cs' => 0, 'fts' => 0, 'gf' => 0, 'ga' => 0, 'iy' => 0, 'iyn' => 0];
      foreach ($L as [$f, $c, $h]) {
        $tt = $f + $c; $s['g'] += $tt; $s['o15'] += $tt >= 2; $s['o25'] += $tt >= 3; $s['o35'] += $tt >= 4; $s['kg'] += $f > 0 && $c > 0;
        $s['cs'] += $c == 0; $s['fts'] += $f == 0; $s['gf'] += $f; $s['ga'] += $c;
        if ($h !== null) { $s['iyn']++; $s['iy'] += $h > 0; }
      }
      $p = function ($x) use ($n) { return round($x / $n, 3); };
      return [$t, $n, round($s['g'] / $n, 2), $p($s['o15']), $p($s['o25']), $p($s['o35']), $p($s['kg']), $s['iyn'] ? round($s['iy'] / $s['iyn'], 3) : null, $p($s['cs']), $p($s['fts']), round($s['gf'] / $n, 2), round($s['ga'] / $n, 2)];
    };
    $A = []; $L6 = []; $H = []; $W = [];
    foreach ($T as $t => $L) {
      $A[] = $row($t, $L); $L6[] = $row($t, array_slice($L, -6));
      $H[] = $row($t, array_values(array_filter($L, function ($x) { return $x[3] === 'h'; })));
      $W[] = $row($t, array_values(array_filter($L, function ($x) { return $x[3] === 'a'; })));
    }
    $out[$k] = ['n' => $d[1], 'all' => array_values(array_filter($A)), 'l6' => array_values(array_filter($L6)), 'home' => array_values(array_filter($H)), 'away' => array_values(array_filter($W))];
  }
  return $out;
}

/* ================= Model doğruluğu (kalibrasyon) ================= */
function pois_cdf($l, $k) { $s = 0; $p = exp(-$l); for ($i = 0; $i <= $k; $i++) { if ($i) $p *= $l / $i; $s += $p; } return $s; }
function calibration($GP, $P) {
  $byId = []; foreach ($GP as $g) $byId[$g['id']] = $g;
  $O = []; try { foreach (db()->query('SELECT id,o25,o35,kgv,ms1,msx,ms2,c1x,c12,cx2 FROM odds') as $r) $O[$r['id']] = $r; } catch (Throwable $e) { try { foreach (db()->query('SELECT id,o25,o35,kgv FROM odds') as $r) $O[$r['id']] = $r; } catch (Throwable $e2) { foreach (db()->query('SELECT id,o25,o35 FROM odds') as $r) $O[$r['id']] = $r; } }
  $SD = []; /* taraf testi için: [lh, la, sonuç, lig, oranlar] */
  $mk = ['Üst 1.5' => [], 'Üst 2.5' => [], 'Üst 3.5' => [], 'KG Var' => []];
  $sig = ['Üst 2.5' => ['t' => 0.65, 'n' => 0, 'w' => 0, 'on' => 0, 'pr' => 0.0], 'KG Var' => ['t' => 0.60, 'n' => 0, 'w' => 0, 'on' => 0, 'pr' => 0.0]];
  $lgs = []; $now = time(); $days = []; $HP = [];
  foreach ($P as $id => $p) {
    $g = $byId[$id] ?? null;
    if (!empty($p['m3']['lh'])) { $p['lh'] = $p['m3']['lh']; $p['la'] = $p['m3']['la']; } /* doğruluk ölçümü de M3 ile */
    if (!$g || $g['st'] !== 'post' || $g['hs'] === null || $g['ts'] > $now || !isset($p['lh'], $p['la'])) continue;
    $n9 = n90_of($g['xd'] ?? [], $g['hs'], $g['as_']); if ($n9 === 0) continue;
    if ($n9) { $g['hs'] = $n9[0]; $g['as_'] = $n9[1]; } /* bahis 90 dakikaya göre */
    $lam = $p['lh'] + $p['la']; $tot = $g['hs'] + $g['as_'];
    $pr = ['Üst 1.5' => 1 - pois_cdf($lam, 1), 'Üst 2.5' => 1 - pois_cdf($lam, 2), 'Üst 3.5' => 1 - pois_cdf($lam, 3), 'KG Var' => (1 - exp(-$p['lh'])) * (1 - exp(-$p['la']))];
    $hit = ['Üst 1.5' => $tot >= 2, 'Üst 2.5' => $tot >= 3, 'Üst 3.5' => $tot >= 4, 'KG Var' => $g['hs'] > 0 && $g['as_'] > 0];
    foreach ($mk as $k => $_) $mk[$k][] = [$pr[$k], $hit[$k] ? 1 : 0];
    foreach ($sig as $k => &$S) {
      if ($pr[$k] < $S['t']) continue;
      $S['n']++; $S['w'] += $hit[$k];
      $o = $O[$id][['Üst 2.5' => 'o25', 'Üst 3.5' => 'o35', 'KG Var' => 'kgv'][$k]] ?? null;
      if ($o && $o > 1.001) { $S['on']++; $S['pr'] += $hit[$k] ? $o - 1 : -1; }
    } unset($S);
    $c = comp_name($g['lg']);
    /* ana sayfa listesi (20 Aralık): %65 ve üstü sinyallerden en olası tek seçenek; lig bazında isabet */
    $cand = array_filter(['Üst 2.5' => $pr['Üst 2.5'], 'KG Var' => $pr['KG Var']], function ($v) { return $v >= 0.67; });
    if ($cand) {
      arsort($cand); reset($cand); $k = key($cand);
      if (!isset($HP[$c])) $HP[$c] = [0, 0, 0, 0.0];
      $HP[$c][0]++; $HP[$c][1] += $hit[$k] ? 1 : 0;
      $o = $O[$id][$k === 'KG Var' ? 'kgv' : 'o25'] ?? null;
      if ($o && $o > 1.001) { $HP[$c][2]++; $HP[$c][3] += $hit[$k] ? $o - 1 : -1; }
    }
    if (!isset($lgs[$c])) $lgs[$c] = [0, 0.0, 0];
    $lgs[$c][0]++; $lgs[$c][1] += $pr['Üst 2.5']; $lgs[$c][2] += $hit['Üst 2.5'];
    $SD[] = [(float)$p['lh'], (float)$p['la'], $g['hs'] > $g['as_'] ? '1' : ($g['hs'] == $g['as_'] ? 'X' : '2'), $c, $O[$id] ?? null];
    $days[date('Y-m-d', $g['ts'])] = 1;
  }
  $res = ['n' => count($mk['Üst 2.5']), 'from' => $days ? min(array_keys($days)) : null, 'to' => $days ? max(array_keys($days)) : null, 'mk' => [], 'sig' => [], 'lg' => []];
  foreach ($mk as $k => $L) {
    $n = count($L); if (!$n) continue;
    $base = array_sum(array_column($L, 1)) / $n; $bs = 0; $b0 = 0; $bins = [];
    foreach ($L as [$p, $y]) {
      $bs += ($p - $y) ** 2; $b0 += ($base - $y) ** 2;
      $b = min(9, (int)floor($p * 10));
      if (!isset($bins[$b])) $bins[$b] = [0, 0.0, 0];
      $bins[$b][0]++; $bins[$b][1] += $p; $bins[$b][2] += $y;
    }
    ksort($bins); $bo = [];
    foreach ($bins as $b => [$c, $sp, $sy]) $bo[] = [$b * 10, $c, round($sp / $c, 3), round($sy / $c, 3)];
    $res['mk'][$k] = ['n' => $n, 'base' => round($base, 3), 'brier' => round($bs / $n, 4), 'brier0' => round($b0 / $n, 4), 'bins' => $bo];
  }
  foreach ($sig as $k => $S) $res['sig'][$k] = ['t' => $S['t'], 'n' => $S['n'], 'w' => $S['w'], 'on' => $S['on'], 'pr' => round($S['pr'], 2)];
  foreach ($lgs as $c => [$n, $sp, $sy]) $res['lg'][] = [$c, $n, round($sp / $n, 3), round($sy / $n, 3)];
  usort($res['lg'], function ($a, $b) { return $b[1] <=> $a[1]; });
  $res['hp'] = [];
  foreach ($HP as $c => [$n, $w, $on, $pr]) $res['hp'][$c] = [$n, $w, $on, round($pr, 2)];
  $res['side'] = side_test($SD);
  return $res;
}

/* ================= Taraf bahsi (22 Aralık) =================
   Maç sonucu olasılıkları M3'ün iki beklenen golünden (lh, la) skor matrisiyle; Dixon-Coles düzeltmesi
   (0-0, 1-0, 0-1, 1-1) beraberliği düzeltir. Düzeltmenin toplam etkisi kapalı biçimde:
   X += -2ρ·λμ·e^(-λ-μ), 1 ve 2 += ρ·λμ·e^(-λ-μ). ρ geçmiş maçlardan en çok olabilirlikle seçilir. */
function side_p($lh, $la, $rho = 0.0) {
  $ph = []; $pa = []; $eh = exp(-$lh); $ea = exp(-$la);
  for ($i = 0, $x = $eh, $y = $ea; $i <= 12; $i++) { $ph[$i] = $x; $pa[$i] = $y; $x *= $lh / ($i + 1); $y *= $la / ($i + 1); }
  $p1 = 0; $px = 0; $p2 = 0;
  for ($i = 0; $i <= 12; $i++) for ($j = 0; $j <= 12; $j++) { $v = $ph[$i] * $pa[$j]; if ($i > $j) $p1 += $v; elseif ($i == $j) $px += $v; else $p2 += $v; }
  $d = $rho * $lh * $la * $eh * $ea;
  $p1 += $d; $p2 += $d; $px -= 2 * $d;
  $s = $p1 + $px + $p2;
  return ['1' => $p1 / $s, 'X' => $px / $s, '2' => $p2 / $s, '1X' => ($p1 + $px) / $s, '12' => ($p1 + $p2) / $s, 'X2' => ($px + $p2) / $s];
}
const SIDE_MS = 0.70, SIDE_CS = 0.80; // 24 Aralık: maç sonucu eşiği %60 → %70 (Geçmiş analizinde %60–70 aralığı %53 tuttu)
/* maç başına tek taraf seçimi: maç sonucu ≥ %60 ise o; değilse çifte şans (1X / X2) ≥ %80 ise o */
function side_pick($P) {
  $f = $P['1'] >= $P['2'] ? '1' : '2';
  if ($P[$f] >= SIDE_MS) return $f;
  $c = $P['1X'] >= $P['X2'] ? '1X' : 'X2';
  if ($P[$c] >= SIDE_CS) return $c;
  return null;
}
function side_test($SD) {
  $out = ['n' => count($SD), 'rho' => 0.0, 'ms' => SIDE_MS, 'cs' => SIDE_CS];
  if (!$SD) return $out;
  $win = function ($k, $r) { return $k === $r || ($k === '1X' && $r !== '2') || ($k === 'X2' && $r !== '1') || ($k === '12' && $r !== 'X'); };
  /* ρ: -0,30 … +0,10 aralığında maç sonucu log-olabilirliği en yüksek olan */
  $best = -INF; $rho = 0.0; $base = [];
  foreach ($SD as $i => $d) $base[$i] = side_p($d[0], $d[1], 0.0);
  for ($r = -0.30; $r <= 0.1001; $r += 0.025) {
    $ll = 0;
    foreach ($SD as $i => $d) {
      $q = $d[0] * $d[1] * exp(-$d[0] - $d[1]) * $r; $B = $base[$i];
      $p = $d[2] === 'X' ? $B['X'] - 2 * $q : $B[$d[2]] + $q;
      $ll += log(max(1e-6, $p));
    }
    if ($ll > $best) { $best = $ll; $rho = $r; }
  }
  $out['rho'] = round($rho, 3);
  $odc = ['1' => 'ms1', 'X' => 'msx', '2' => 'ms2', '1X' => 'c1x', '12' => 'c12', 'X2' => 'cx2'];
  $TH = ['ms' => [0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75], 'cs' => [0.7, 0.75, 0.8, 0.85, 0.9]];
  $T = []; foreach ($TH as $g => $L) foreach ($L as $t) $T[$g][(string)$t] = [0, 0, 0, 0.0];
  $LG = []; $all = [0, 0, 0, 0.0]; $res3 = ['1' => 0, 'X' => 0, '2' => 0]; $top = [0, 0]; $bs = 0;
  $odd = function ($O, $k) use ($odc) { $v = $O[$odc[$k]] ?? null; return $v && $v > 1.001 ? (float)$v : null; };
  foreach ($SD as $d) {
    [$lh, $la, $r, $c, $O] = $d;
    $P = side_p($lh, $la, $rho);
    $res3[$r]++;
    $f = $P['1'] >= $P['X'] && $P['1'] >= $P['2'] ? '1' : ($P['2'] >= $P['X'] ? '2' : 'X');
    $top[0]++; if ($f === $r) $top[1]++;
    foreach (['1', 'X', '2'] as $k) $bs += ($P[$k] - ($k === $r ? 1 : 0)) ** 2;
    $fv = $P['1'] >= $P['2'] ? '1' : '2'; $cv = $P['1X'] >= $P['X2'] ? '1X' : 'X2';
    foreach ($TH['ms'] as $t) if ($P[$fv] >= $t) { $x = &$T['ms'][(string)$t]; $x[0]++; $w = $win($fv, $r); $x[1] += $w ? 1 : 0; $o = $O ? $odd($O, $fv) : null; if ($o) { $x[2]++; $x[3] += $w ? $o - 1 : -1; } unset($x); }
    foreach ($TH['cs'] as $t) if ($P[$cv] >= $t) { $x = &$T['cs'][(string)$t]; $x[0]++; $w = $win($cv, $r); $x[1] += $w ? 1 : 0; $o = $O ? $odd($O, $cv) : null; if ($o) { $x[2]++; $x[3] += $w ? $o - 1 : -1; } unset($x); }
    $k = side_pick($P);
    if ($k) {
      $w = $win($k, $r) ? 1 : 0; $o = $O ? $odd($O, $k) : null;
      if (!isset($LG[$c])) $LG[$c] = [0, 0, 0, 0.0];
      foreach ([&$LG[$c], &$all] as &$x) { $x[0]++; $x[1] += $w; if ($o) { $x[2]++; $x[3] += $w ? $o - 1 : -1; } } unset($x);
    }
  }
  $n = count($SD);
  $out['res'] = [round($res3['1'] / $n, 3), round($res3['X'] / $n, 3), round($res3['2'] / $n, 3)];
  $out['top'] = [$top[0], $top[1]];
  $out['brier'] = round($bs / $n, 4);
  foreach ($T as $g => $L) foreach ($L as $t => $x) $out['th'][$g][] = [(float)$t, $x[0], $x[1], $x[2], round($x[3], 2)];
  $out['all'] = [$all[0], $all[1], $all[2], round($all[3], 2)];
  foreach ($LG as $c => $x) $out['lg'][$c] = [$x[0], $x[1], $x[2], round($x[3], 2)];
  return $out;
}

/* ================= İlk 11'ler (ESPN maç detayı) ================= */
function pos_group($p) {
  $n = strtolower(($p['name'] ?? '') . ' ' . ($p['abbreviation'] ?? ''));
  if (preg_match('/goal|\bg\b|\bgk\b/', $n)) return 0;
  if (preg_match('/mid|\bm\b|\bdm|\bam|\bcm|\blm|\brm/', $n)) return 2;
  if (preg_match('/back|defen|\bd\b|\bcd|\blb|\brb|sweeper/', $n)) return 1;
  return 3;
}
function job_lineups() {
  $now = time(); $src = all_sources();
  $s = db()->prepare("SELECT g.id,g.lg FROM games g LEFT JOIN lineups l ON l.id=g.id WHERE g.id LIKE 'e%' AND g.ts BETWEEN ? AND ? AND (l.id IS NULL OR (g.st<>'post' AND l.upd < ?))");
  $s->execute([$now - 3 * 3600, $now + 90 * 60, $now - 1800]);
  $q = db()->prepare('INSERT INTO lineups(id,j,upd) VALUES(?,?,?) ON DUPLICATE KEY UPDATE j=VALUES(j),upd=VALUES(upd)');
  $n = 0;
  $url = function ($g) use ($src) { return 'https://site.api.espn.com/apis/site/v2/sports/soccer/' . $src[$g['lg']] . '/summary?event=' . substr($g['id'], 1); };
  $L25 = array_slice(array_values(array_filter($s->fetchAll(), function ($g) use ($src) { return isset($src[$g['lg']]) && !ext_src($src[$g['lg']]); })), 0, 25);
  foreach ($L25 as $i => $g) {
    if ($i % 6 === 0) http_prefetch(array_map($url, array_slice($L25, $i, 6)));
    $j = http_json($url($g));
    if (!$j || empty($j['rosters'])) continue;
    $L = [];
    foreach ($j['rosters'] as $R) {
      $side = ($R['homeAway'] ?? '') === 'away' ? 'a' : 'h';
      $st = []; $sub = [];
      foreach (($R['roster'] ?? []) as $p) {
        $nm = $p['athlete']['shortName'] ?? ($p['athlete']['displayName'] ?? '');
        if ($nm === '') continue;
        if (!empty($p['starter'])) $st[] = [pos_group($p['position'] ?? []), (int)($p['formationPlace'] ?? 99), $nm];
        else $sub[] = $nm;
      }
      if (count($st) < 11) continue;
      usort($st, function ($x, $y) { return [$x[0], $x[1]] <=> [$y[0], $y[1]]; });
      $cnt = [0, 0, 0, 0]; foreach ($st as $x) $cnt[$x[0]]++;
      $form = ($cnt[0] === 1 && $cnt[1] + $cnt[2] + $cnt[3] === 10 && $cnt[1] && $cnt[3]) ? $cnt[1] . '-' . $cnt[2] . '-' . $cnt[3] : '';
      $L[$side] = [$form, array_column($st, 2), [], 'ESPN · resmî ilk 11', array_slice($sub, 0, 12)];
    }
    if (isset($L['h'], $L['a'])) { $q->execute([$g['id'], json_encode($L, JSON_UNESCAPED_UNICODE), $now]); $n++; }
  }
  return $n ? "lineups: $n maçın ilk 11'i" : '';
}

/* ================= Sakat ve cezalılar (API-Football) ================= */
/* Günlük istek lige göre değil güne göre yapılır: buraya lig eklemek istek sayısını artırmaz (1 Ocak). */
const APIF_LG = ['tur' => 203, 'eng' => 39, 'esp' => 140, 'ita' => 135, 'ger' => 78, 'fra' => 61, 'por' => 94, 'den' => 119, 'usa' => 253, 'nor' => 103,
  'ned' => 88, 'bel' => 144, 'sco' => 179, 'aut' => 218, 'gre' => 197, 'rus' => 235, 'eng3' => 41, 'ksa' => 307, 'aus' => 188, 'mex' => 262, 'arg' => 128, 'bra' => 71, 'swe' => 113, 'jpn' => 98, 'chn' => 169,
  'tur2' => 204, 'eng2' => 40, 'esp2' => 141, 'ita2' => 136, 'ger2' => 79, 'fra2' => 62, 'ned2' => 89, 'sco2' => 180, 'eng32' => 42, 'por2' => 95, 'den2' => 120, 'nor2' => 104,
  'ucl' => 2, 'uel' => 3, 'uecl' => 848, 'fa' => 45, 'efl' => 48, 'cdr' => 143, 'cit' => 137, 'dfb' => 81, 'cdf' => 66, 'tpt' => 96, 'tk' => 206];
/* API-Football'un eksiklik nedeni: [durum, Türkçe neden]. Sakatlık olmayan nedenler "Kadroda yok" yazılır (1 Ocak). */
const APIF_NED = ['knee injury' => 'Diz sakatlığı', 'ankle injury' => 'Ayak bileği sakatlığı', 'hamstring injury' => 'Arka adale sakatlığı', 'muscle injury' => 'Kas sakatlığı', 'thigh injury' => 'Uyluk sakatlığı', 'calf injury' => 'Baldır sakatlığı', 'groin injury' => 'Kasık sakatlığı', 'foot injury' => 'Ayak sakatlığı', 'back injury' => 'Sırt sakatlığı', 'shoulder injury' => 'Omuz sakatlığı', 'head injury' => 'Kafa sakatlığı', 'hip injury' => 'Kalça sakatlığı', 'leg injury' => 'Bacak sakatlığı', 'heel injury' => 'Topuk sakatlığı', 'rib injury' => 'Kaburga sakatlığı', 'toe injury' => 'Ayak parmağı sakatlığı', 'arm injury' => 'Kol sakatlığı', 'hand injury' => 'El sakatlığı', 'wrist injury' => 'El bileği sakatlığı', 'finger injury' => 'Parmak sakatlığı', 'elbow injury' => 'Dirsek sakatlığı', 'neck injury' => 'Boyun sakatlığı', 'eye injury' => 'Göz sakatlığı', 'facial injury' => 'Yüz sakatlığı', 'face injury' => 'Yüz sakatlığı', 'nose injury' => 'Burun sakatlığı', 'jaw injury' => 'Çene sakatlığı', 'chest injury' => 'Göğüs sakatlığı', 'shin injury' => 'Kaval kemiği sakatlığı', 'quad injury' => 'Ön adale sakatlığı', 'quadriceps injury' => 'Ön adale sakatlığı', 'adductor injury' => 'Kasık sakatlığı', 'abdominal injury' => 'Karın sakatlığı', 'pelvis injury' => 'Leğen kemiği sakatlığı', 'pelvic injury' => 'Leğen kemiği sakatlığı', 'ligament injury' => 'Bağ sakatlığı', 'tendon injury' => 'Tendon sakatlığı', 'achilles tendon injury' => 'Aşil tendonu sakatlığı', 'achilles injury' => 'Aşil tendonu sakatlığı', 'meniscus injury' => 'Menisküs sakatlığı', 'knock' => 'Darbe', 'concussion' => 'Beyin sarsıntısı', 'broken leg' => 'Bacak kırığı', 'broken fibula' => 'Kaval kemiği kırığı', 'broken foot' => 'Ayak kırığı', 'broken nose' => 'Burun kırığı', 'broken arm' => 'Kol kırığı', 'broken toe' => 'Ayak parmağı kırığı', 'broken ankle' => 'Ayak bileği kırığı', 'fracture' => 'Kırık', 'surgery' => 'Ameliyat', 'injury' => 'Sakatlık', 'illness' => 'Hastalık', 'health problems' => 'Sağlık sorunu', 'heart problems' => 'Kalp rahatsızlığı', 'virus' => 'Hastalık', 'coronavirus' => 'Hastalık',
  'suspended' => 'Cezalı', 'red card' => 'Kırmızı kart cezası', 'yellow cards' => 'Sarı kart cezası'];
const APIF_YOK = ['personal reasons' => 'Özel nedenler', 'inactive' => 'Kadro dışı', "coach's decision" => 'Teknik karar', 'lacking match fitness' => 'Maç formunda değil', 'rest' => 'Dinlendiriliyor', 'rested' => 'Dinlendiriliyor', 'international duty' => 'Milli takımda', 'national selection' => 'Milli takımda', 'loan agreement' => 'Kiralık sözleşmesi', 'transfer' => 'Transfer', 'transfer negotiations' => 'Transfer görüşmesi', 'not in squad' => 'Kadro dışı', 'unknown' => 'Neden bildirilmedi', '' => 'Neden bildirilmedi'];
function apif_neden($type, $reason) {
  $r = mb_strtolower(trim(str_replace('’', "'", (string)$reason)));
  $b = preg_replace('/ - (acl|mcl|lcl|pcl)$/', '', $r); /* "Knee Injury - ACL" */
  if (isset(APIF_YOK[$b])) { $st = 'Kadroda yok'; $tx = APIF_YOK[$b]; }
  elseif (preg_match('/suspen|\bcards?\b|\bban\b/', $b)) { $st = 'Cezalı'; $tx = APIF_NED[$b] ?? 'Cezalı'; }
  else { $st = 'Sakat'; $tx = APIF_NED[$b] ?? 'Sakatlık'; if ($b !== $r) $tx .= ' (' . (substr($r, -3) === 'acl' ? 'ön çapraz bağ' : (substr($r, -3) === 'pcl' ? 'arka çapraz bağ' : 'yan bağ')) . ')'; }
  return [$type === 'Questionable' ? 'Şüpheli' : $st, $tx];
}
function apif($path) {
  static $last = 0;
  $w = (defined('IKO_MOCK') ? 0 : 7) - (microtime(true) - $last); if ($last && $w > 0) usleep((int)($w * 1e6)); /* dakikada ~8-9 istek: ücretsiz plan sınırının altında */
  $last = microtime(true);
  if (defined('IKO_MOCK')) $b = call_user_func(IKO_MOCK, 'https://v3.football.api-sports.io' . $path); // yalnızca test için
  else {
    $ch = curl_init('https://v3.football.api-sports.io' . $path);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30, CURLOPT_HTTPHEADER => ['x-apisports-key: ' . APIF_KEY]]);
    $b = curl_exec($ch); curl_close($ch);
  }
  $j = $b ? json_decode($b, true) : null;
  if (!is_array($j)) return [null, 'yanıt alınamadı'];
  $e = $j['errors'] ?? [];
  if ($e) return [null, is_array($e) ? implode(' ', array_map('strval', $e)) : (string)$e];
  return [$j['response'] ?? [], null];
}
function job_injuries() {
  @set_time_limit(600);
  $now = time(); $season = (int)date('Y', season_start()); $err = [];
  $top = json_decode(meta('apif_top') ?: '{}', true) ?: [];
  /* eksikler: bugün ve sonraki 4 gün, gün başına tek istek */
  $lgIds = array_flip(APIF_LG);
  $s = db()->prepare("SELECT g.id,g.lg,g.ts,g.home,g.away,th.raw hr,ta.raw ar FROM games g LEFT JOIN teams th ON th.tid=CONCAT(LEFT(g.hid,1),':',SUBSTRING(g.hid,2)) LEFT JOIN teams ta ON ta.tid=CONCAT(LEFT(g.aid,1),':',SUBSTRING(g.aid,2)) WHERE g.ts BETWEEN ? AND ? AND g.st='pre'");
  $s->execute([$now, strtotime(addday(today(), 4) . ' 23:59:59')]);
  $G = $s->fetchAll();
  $q = db()->prepare('INSERT INTO absences(id,j,upd) VALUES(?,?,?) ON DUPLICATE KEY UPDATE j=VALUES(j),upd=VALUES(upd)');
  $hit = 0; $rows = 0; $okd = 0;
  for ($d = 0; $d <= 4; $d++) {
    [$r, $e] = apif('/injuries?date=' . addday(today(), $d));
    if ($e) { $err[$e] = 1; if (stripos($e, 'access to this date') !== false) break; continue; } /* paket bu günü kapatıyorsa sonrakileri sorma */
    $okd++;
    $byFix = [];
    foreach ($r as $it) {
      if (!isset($lgIds[$it['league']['id'] ?? 0])) continue;
      $byFix[$it['fixture']['id']][] = $it; $rows++;
    }
    foreach ($byFix as $items) {
      $ts = (int)($items[0]['fixture']['timestamp'] ?? 0);
      $teams = array_values(array_unique(array_map(function ($x) { return $x['team']['name']; }, $items)));
      $lk = $lgIds[$items[0]['league']['id']]; $best = null; $bs = 0;
      foreach ($G as $g) {
        if ($g['lg'] !== $lk || abs($g['ts'] - $ts) > 3 * 3600) continue; /* aynı lig: alt liglerdeki çok sayıda City/United karışmasın */
        $sc = 0;
        foreach ($teams as $tn) $sc = max($sc, max(iddaa_side($tn, $g['home']), $g['hr'] ? iddaa_side($tn, $g['hr']) : 0) + 0.001, max(iddaa_side($tn, $g['away']), $g['ar'] ? iddaa_side($tn, $g['ar']) : 0));
        if ($sc > $bs) { $bs = $sc; $best = $g; }
      }
      if (!$best || $bs < 1.5) continue; /* yalnızca ortak kelime (City, Town) tutuyorsa yazma */
      $A = ['h' => [], 'a' => []];
      foreach ($items as $it) {
        $tn = $it['team']['name'];
        $sh = max(iddaa_side($tn, $best['home']), $best['hr'] ? iddaa_side($tn, $best['hr']) : 0);
        $sa = max(iddaa_side($tn, $best['away']), $best['ar'] ? iddaa_side($tn, $best['ar']) : 0);
        if (!$sh && !$sa) continue;
        $side = $sh >= $sa ? 'h' : 'a';
        $P = $it['player']; $T = $top[$P['id'] ?? 0] ?? null;
        [$status, $neden] = apif_neden($P['type'] ?? '', $P['reason'] ?? '');
        $A[$side][] = [$P['name'] ?? '?', $T['p'] ?? '', $status, $T['g'] ?? 0, $T['a'] ?? 0, $T ? $T['m'] : '', $neden];
      }
      if ($A['h'] || $A['a']) { $q->execute([$best['id'], json_encode($A, JSON_UNESCAPED_UNICODE), $now]); $hit++; }
    }
  }
  if ($okd) meta('t_inj_ok', time());
  /* golcüler (günde bir): eksik oyuncunun gol/asist/maç bilgisi için. Eksikler yazıldıktan sonra okunur, sonraki turda kullanılır.
     Paket bu sezonu kapatıyorsa ilk yanıtta bırakılır, ertesi gün yeniden denenir (2 Ocak). */
  if (meta('apif_top_day') !== today()) {
    $top = [];
    foreach (['tur', 'eng', 'esp', 'ita', 'ger', 'fra', 'por', 'den'] as $k) {
      foreach (['topscorers', 'topassists'] as $ep) {
        [$r, $e] = apif('/players/' . $ep . '?league=' . APIF_LG[$k] . '&season=' . $season);
        if ($e) { $err[$e] = 1; if (stripos($e, 'access to this season') !== false) { meta('apif_top_day', today()); meta('apif_top_err', $e); break 2; } continue; }
        foreach ($r as $p) {
          $pid = $p['player']['id'] ?? null; $st = $p['statistics'][0] ?? []; if (!$pid) continue;
          $pos = $st['games']['position'] ?? '';
          $top[$pid] = ['g' => (int)($st['goals']['total'] ?? 0), 'a' => (int)($st['goals']['assists'] ?? 0), 'm' => (int)($st['games']['appearences'] ?? 0), 'p' => ['Goalkeeper' => 'G', 'Defender' => 'D', 'Midfielder' => 'M', 'Attacker' => 'F'][$pos] ?? ''];
        }
      }
    }
    if ($top) { meta('apif_top', json_encode($top)); meta('apif_top_day', today()); meta('apif_top_err', ''); }
  } elseif ($e = (string)meta('apif_top_err')) $err[$e] = 1;
  meta('apif_err', $err ? implode(' | ', array_keys($err)) : '');
  $m = "injuries: $hit maça eksik listesi ($rows kayıt)" . ($err ? ' · API-Football hatası: ' . implode(' | ', array_keys($err)) : '');
  logm($m);
  return $m;
}
