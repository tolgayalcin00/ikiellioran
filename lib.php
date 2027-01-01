<?php
/* ikiellioran · sunucu kütüphanesi (veritabanı, veri çekme, takım adı eşleme, gol modeli). Doğrudan açılmaz. */
if (!defined('IKO')) { http_response_code(403); exit; }
if (!is_file(__DIR__ . '/config.php')) { http_response_code(500); exit('config.php yok: config.sample.php dosyasının adını config.php yapıp doldur.'); }
require __DIR__ . '/config.php';
date_default_timezone_set('Europe/Istanbul');
mb_internal_encoding('UTF-8');

/* ---------- Kapsam ---------- */
// Ülke ligleri: anahtar => [ESPN kodu, Türkçe ad, 2. lig ESPN kodu, kısaltma]
const DOM = [
  'tur' => ['tur.1', 'Türkiye Süper Lig', 'tur.2', 'SL'],
  'eng' => ['eng.1', 'İngiltere Premier Lig', 'eng.2', 'PL'],
  'esp' => ['esp.1', 'İspanya LaLiga', 'esp.2', 'LaLiga'],
  'ita' => ['ita.1', 'İtalya Serie A', 'ita.2', 'Serie A'],
  'ger' => ['ger.1', 'Almanya Bundesliga', 'ger.2', 'BL'],
  'fra' => ['fra.1', 'Fransa Ligue 1', 'fra.2', 'L1'],
  'por' => ['por.1', 'Portekiz Liga', 'por.2', 'Liga'],
  'den' => ['den.1', 'Danimarka Superliga', 'den.2', 'DSL'],
  'usa' => ['usa.1', 'ABD MLS', 'usa.usl.1', 'MLS'], // 18 Aralık: kullanıcı isteği
  'nor' => ['nor.1', 'Norveç Eliteserien', 'nor.2', 'ELI'], // yalnızca model verisi (bültende 2. lig gösterilir)
  /* 20 Aralık: lig sayısı artırıldı (ESPN'de sonuçları olan ligler; 2. lig kodu boşsa yok) */
  'ned' => ['ned.1', 'Hollanda Eredivisie', 'ned.2', 'ERE'],
  'bel' => ['bel.1', 'Belçika Pro Lig', '', 'BEL'],
  'sco' => ['sco.1', 'İskoçya Premiership', 'sco.2', 'SPL'],
  'aut' => ['aut.1', 'Avusturya Bundesliga', '', 'AUT'],
  'gre' => ['gre.1', 'Yunanistan Süper Lig', '', 'GRE'],
  'rus' => ['rus.1', 'Rusya Premier Lig', '', 'RUS'],
  'eng3' => ['eng.3', 'İngiltere League One', 'eng.4', 'L1'],
  'ksa' => ['ksa.1', 'Suudi Arabistan Pro Lig', '', 'SPL'],
  'aus' => ['aus.1', 'Avustralya A-League', '', 'ALM'],
  'mex' => ['mex.1', 'Meksika Liga MX', 'mex.2', 'LMX'],
  'arg' => ['arg.1', 'Arjantin Liga Profesional', 'arg.2', 'ARG'],
  'bra' => ['bra.1', 'Brezilya Serie A', 'bra.2', 'BRA'],
  'swe' => ['swe.1', 'İsveç Allsvenskan', '', 'SWE'],
  'jpn' => ['jpn.1', 'Japonya J.League', '', 'JPN'],
  'chn' => ['chn.1', 'Çin Süper Lig', '', 'CSL'],
];
/* geçmiş sezon (7 yıl) indirmesi yalnızca bu liglerde; yenilerde bu sezon + geçen sezon yeterli */
const HIST_LG = ['tur' => 1, 'eng' => 1, 'esp' => 1, 'ita' => 1, 'ger' => 1, 'fra' => 1, 'por' => 1, 'den' => 1];
// Bültende gösterilen 2. ligler (18 Aralık): anahtar => [Türkçe ad, kısaltma]
const SHOW2 = [
  'tur2' => ['Türkiye 1. Lig', '1. Lig'],
  'eng2' => ['İngiltere Championship', 'CH'],
  'esp2' => ['İspanya LaLiga 2', 'LL2'],
  'ita2' => ['İtalya Serie B', 'SB'],
  'ger2' => ['Almanya 2. Bundesliga', 'BL2'],
  'fra2' => ['Fransa Ligue 2', 'L2'],
  'ned2' => ['Hollanda Eerste Divisie', 'ED'],
  'sco2' => ['İskoçya Championship', 'SCH'],
  'eng32' => ['İngiltere League Two', 'L2'],
  'por2' => ['Portekiz Liga 2', 'LP2'],
  'den2' => ['Danimarka 1. Division', 'DK 1'],
  'nor2' => ['Norveç 1. Divisjon', 'NO 1'],
];
// 1. ligi bültende gösterilmeyen ülkeler (2. ligin model verisi için çekilir)
const HIDE1 = ['nor' => 1];
/* 22 Aralık: U21/genç ve yedek (B, II, Jong…) takımlar ile bu takımların liglerinin maçları bültene alınmaz */
function is_youth($n) {
  return (bool)preg_match('/\bU-?(1[5-9]|2[0-3])\b|\((K|U\d\d)\)|Kadın|\bWomen\b|\bII\b|\bReserves?\b|\bRes\.?$|^Jong\s|\sB$|Castilla\b|Atl[eè]tic$|Akademi|Primavera|Juvenil|\bSub-?(1\d|2[0-3])\b/iu', trim((string)$n));
}
function is_youth_lg($l) {
  return (bool)preg_match('/\bU-?(1[5-9]|2[0-3])\b|Rezerv|Yedek|Gençler|Genç Takım|Akademi|Primavera|Premier Lig 2|Premier League 2|\bYouth\b|\bReserve|Juvenil|Jugend|\bSub-?\d\d|Kadın|Women|EFL Trophy/iu', (string)$l);
}
function in_bulletin($lg) { return (isset(DOM[$lg]) && !isset(HIDE1[$lg])) || isset(SHOW2[$lg]) || isset(EUR[$lg]) || isset(CUP[$lg]); }
function is_league($lg) { return isset(DOM[$lg]) || isset(SHOW2[$lg]); }
// Avrupa kupaları
const EUR = [
  'ucl'  => ['uefa.champions', 'UEFA Şampiyonlar Ligi', 'ŞL'],
  'uel'  => ['uefa.europa', 'UEFA Avrupa Ligi', 'AL'],
  'uecl' => ['uefa.europa.conf', 'UEFA Konferans Ligi', 'KL'],
];
// Büyük ulusal kupalar: anahtar => [ESPN kodu (Türkiye Kupası için Mackolik: mk:<lig kodu>), Türkçe ad, ülke]
const CUP = [
  'tk'  => ['mk:TÜK', 'Türkiye Kupası', 'tur'], // 23 Aralık: TheSportsDB boş dönüyordu; fikstür ve skorlar Mackolik'ten
  'fa'  => ['eng.fa', 'İngiltere FA Cup', 'eng'],
  'efl' => ['eng.league_cup', 'İngiltere Lig Kupası', 'eng'],
  'cdr' => ['esp.copa_del_rey', 'İspanya Kral Kupası', 'esp'],
  'cit' => ['ita.coppa_italia', 'İtalya Kupası', 'ita'],
  'dfb' => ['ger.dfb_pokal', 'Almanya Kupası', 'ger'],
  'cdf' => ['fra.coupe_de_france', 'Fransa Kupası', 'fra'],
  'tpt' => ['por.taca.portugal', 'Portekiz Kupası', 'por'],
  /* 22 Aralık: diğer ülkelerin kupaları (ESPN kodu sonuç vermezse cron günlüğünde "alınamayan" olarak görünür) */
  'tdl' => ['por.league_cup', 'Portekiz Lig Kupası', 'por'],
  'knv' => ['ned.cup', 'Hollanda Kupası', 'ned'],
  'bek' => ['bel.cup', 'Belçika Kupası', 'bel'],
  'scc' => ['sco.tennents', 'İskoçya Kupası', 'sco'],
  'slc' => ['sco.cis', 'İskoçya Lig Kupası', 'sco'],
  'oek' => ['aut.cup', 'Avusturya Kupası', 'aut'],
  'grk' => ['gre.cup', 'Yunanistan Kupası', 'gre'],
  'dbu' => ['den.cup', 'Danimarka Kupası', 'den'],
  'nmc' => ['nor.cup', 'Norveç Kupası', 'nor'],
  'svc' => ['swe.cup', 'İsveç Kupası', 'swe'],
  'rsk' => ['rus.cup', 'Rusya Kupası', 'rus'],
  'uoc' => ['usa.open', 'ABD Açık Kupası', 'usa'],
  'cdb' => ['bra.copa_do_brazil', 'Brezilya Kupası', 'bra'],
  'car' => ['arg.copa', 'Arjantin Kupası', 'arg'],
  'kkc' => ['ksa.kings_cup', 'Suudi Arabistan Kral Kupası', 'ksa'],
  'emp' => ['jpn.emperors_cup', 'Japonya İmparator Kupası', 'jpn'],
  'cfa' => ['chn.fa_cup', 'Çin FA Kupası', 'chn'],
  'auc' => ['aus.cup', 'Avustralya Kupası', 'aus'],
  /* süper kupalar (tek maç) */
  'csh' => ['eng.charity', 'İngiltere Community Shield', 'eng'],
  'esc' => ['esp.super_cup', 'İspanya Süper Kupası', 'esp'],
  'isc' => ['ita.super_cup', 'İtalya Süper Kupası', 'ita'],
  'gsc' => ['ger.super_cup', 'Almanya Süper Kupası', 'ger'],
  'fsc' => ['fra.super_cup', 'Fransa Süper Kupası', 'fra'],
];
// Avrupa kupası modeli için ülke katsayısı (bilinmeyen ülke 0,90)
const SC = ['eng' => 1.25, 'ita' => 1.2, 'esp' => 1.2, 'ger' => 1.2, 'fra' => 1.15, 'por' => 1.05, 'tur' => 1.0, 'den' => 0.95, 'nor' => 0.92, 'usa' => 0.9, 'ned' => 1.05, 'bel' => 1.0, 'sco' => 0.95, 'aut' => 0.95, 'gre' => 0.95, 'rus' => 0.95, 'eng3' => 0.95, 'ksa' => 0.9, 'aus' => 0.85, 'mex' => 0.95, 'arg' => 0.95, 'bra' => 1.0, 'swe' => 0.9, 'jpn' => 0.9, 'chn' => 0.85];

function all_sources() {
  $o = [];
  foreach (DOM as $k => $d) { $o[$k] = $d[0]; if ($d[2] !== '') $o[$k . '2'] = $d[2]; }
  foreach (EUR as $k => $d) $o[$k] = $d[0];
  foreach (CUP as $k => $d) $o[$k] = $d[0];
  return $o; // sıra önemli: önce ülke ligleri (takım adları bunlardan eşlenir)
}
function comp_name($lg) {
  if (isset(SHOW2[$lg])) return SHOW2[$lg][0];
  if (isset(DOM[$lg])) return DOM[$lg][1];
  if (isset(EUR[$lg])) return EUR[$lg][1];
  if (isset(CUP[$lg])) return CUP[$lg][1];
  return '';
}
function comp_abbr($lg) {
  if (isset(SHOW2[$lg])) return SHOW2[$lg][1];
  if (isset(DOM[$lg])) return DOM[$lg][3];
  if (substr($lg, -1) === '2' && isset(DOM[substr($lg, 0, -1)])) return '2. lig';
  if (isset(EUR[$lg])) return EUR[$lg][2];
  return 'Kupa';
}

/* ---------- Veritabanı ---------- */
function db() {
  static $p = null;
  if (!$p) {
    $p = new PDO('mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4', DB_USER, DB_PASS, [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $p->exec("SET time_zone='+00:00'");
  }
  return $p;
}
function meta($k, $v = null) {
  if ($v === null) {
    $s = db()->prepare('SELECT v FROM meta WHERE k=?'); $s->execute([$k]);
    $r = $s->fetchColumn(); return $r === false ? null : $r;
  }
  db()->prepare('INSERT INTO meta(k,v) VALUES(?,?) ON DUPLICATE KEY UPDATE v=VALUES(v)')->execute([$k, (string)$v]);
  return $v;
}
function lock_get($name, $sec = 600) {
  $now = time(); $until = (int)meta('lock_' . $name);
  if ($until > $now) return false;
  meta('lock_' . $name, $now + $sec);
  return true;
}
function lock_free($name) { meta('lock_' . $name, 0); }
function logm($msg) {
  $l = meta('log') ?: '';
  $l = date('d.m H:i') . ' ' . $msg . "\n" . $l;
  meta('log', mb_substr($l, 0, 6000));
}

/* ---------- Oturum (26 Aralık: içerik yalnızca giriş yapana açık) ----------
   Anahtar iki yoldan gelir: sayfa ve veri istekleri için çerez (iko_s), hesap işlemleri için X-Token başlığı.
   Çerez yalnızca okuma yetkisi verir; değişiklik yapan işlemler api.php'de X-Token ister. */
const OTURUM_CK = 'iko_s';
function oturum_tok() {
  foreach ([$_COOKIE[OTURUM_CK] ?? '', $_SERVER['HTTP_X_TOKEN'] ?? ''] as $t) {
    if (!is_string($t) || !preg_match('/^[a-f0-9]{48}$/', $t)) continue;
    $s = db()->prepare('SELECT 1 FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=?'); $s->execute([$t]);
    if ($s->fetchColumn()) return $t;
  }
  return null;
}
/* veritabanına ulaşılamazsa içerik kapalı kalır */
function oturum_var() { try { return oturum_hizli() !== null; } catch (Throwable $e) { return false; } }
/* 26 Aralık hız: sayfa ve veri açılışında doğrulanan çerez 10 dakika dosyadan tanınır, veritabanı o an yavaşsa sayfa beklemez.
   Çıkış yapınca dosya silinir (oturum_unut). Değişiklik yapan işlemler bunu kullanmaz, her seferinde veritabanına bakar. */
function oturum_dosya($t) { return __DIR__ . '/cache/ot-' . hash('sha256', $t) . '.json'; }
function oturum_hizli() {
  $t = $_COOKIE[OTURUM_CK] ?? '';
  if (is_string($t) && preg_match('/^[a-f0-9]{48}$/', $t) && (int)@filemtime(oturum_dosya($t)) > time() - 600) return $t;
  $t = oturum_tok();
  if ($t !== null) @file_put_contents(oturum_dosya($t), '1');
  return $t;
}
function oturum_unut($t) { if (is_string($t) && preg_match('/^[a-f0-9]{48}$/', $t)) @unlink(oturum_dosya($t)); }
function oturum_cerez($t) {
  $yol = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';
  $ssl = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
  /* başlık elle yazılır: sunucudaki PHP 7.2, setcookie'nin seçenek dizisini (SameSite) tanımaz ve çerezi hiç göndermez */
  $sn = $t ? 365 * 86400 : 0;
  header('Set-Cookie: ' . OTURUM_CK . '=' . ($t ?: 'x') . '; Expires=' . gmdate('D, d M Y H:i:s', $t ? time() + $sn : 1) . ' GMT; Max-Age=' . $sn . '; Path=' . $yol . ($ssl ? '; Secure' : '') . '; HttpOnly; SameSite=Lax', false);
}

/* ---------- HTTP ---------- */
function http_get($url, $timeout = 25) {
  if (defined('IKO_MOCK')) return call_user_func(IKO_MOCK, $url); // yalnızca test için
  if (isset($GLOBALS['HTTP_PRE'][$url])) {
    $b = $GLOBALS['HTTP_PRE'][$url]; unset($GLOBALS['HTTP_PRE'][$url]);
    if (is_string($b)) return $b;
    $GLOBALS['HTTP_ERR'] = 'HTTP ' . $b; return null; /* kaynak "böyle bir sayfa yok" dedi: yeniden denenmez */
  }
  $r = http_try($url, $timeout, true);
  if ($r[0] === null) { $r2 = http_try($url, $timeout, false); if ($r2[0] !== null) return $r2[0]; }
  if ($r[0] === null) $GLOBALS['HTTP_ERR'] = $r[1];
  return $r[0];
}
/* 26 Aralık hız: adresleri aynı anda (en çok 6) indirir; http_get sonucu buradan alır. İnemeyen adres http_get'te tek tek yeniden denenir. */
function http_prefetch($urls, $timeout = 25) {
  $GLOBALS['HTTP_PRE'] = []; /* önceki turdan kalan kullanılmamış yanıtlar bellekte durmasın */
  if (defined('IKO_MOCK')) return;
  foreach (array_chunk(array_values(array_unique($urls)), 6) as $C) {
    $mh = curl_multi_init(); $H = [];
    foreach ($C as $u) { $ch = curl_init($u); curl_setopt_array($ch, http_opts($u, $timeout, true)); curl_multi_add_handle($mh, $ch); $H[$u] = $ch; }
    do { $r = curl_multi_exec($mh, $run); if ($run) curl_multi_select($mh, 1); } while ($run && $r === CURLM_OK);
    foreach ($H as $u => $ch) {
      $c = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $b = curl_multi_getcontent($ch);
      if ($c >= 200 && $c < 300 && !curl_errno($ch) && is_string($b) && $b !== '') $GLOBALS['HTTP_PRE'][$u] = $b;
      elseif ($c === 400 || $c === 404) $GLOBALS['HTTP_PRE'][$u] = $c;
      curl_multi_remove_handle($mh, $ch); curl_close($ch);
    }
    curl_multi_close($mh);
  }
}
/* $full=false: tarayıcı başlıkları ve sıkıştırma olmadan yalın istek (bazı sunucularda ilki engellenirse) */
function http_opts($url, $timeout, $full) {
  $o = [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 10];
  if ($full) $o += [CURLOPT_ENCODING => '',
    CURLOPT_USERAGENT => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
    CURLOPT_HTTPHEADER => ['Accept: application/json, text/plain, */*', 'Accept-Language: tr-TR,tr;q=0.9,en;q=0.8']];
  if (strpos($url, 'mackolik.com') !== false) $o[CURLOPT_REFERER] = 'https://arsiv.mackolik.com/Canli-Sonuclar';
  return $o;
}
function http_try($url, $timeout, $full) {
  $ch = curl_init($url);
  curl_setopt_array($ch, http_opts($url, $timeout, $full));
  $b = curl_exec($ch); $c = curl_getinfo($ch, CURLINFO_HTTP_CODE); $e = curl_errno($ch) ? curl_errno($ch) . ' ' . curl_error($ch) : ''; curl_close($ch);
  $ok = $b !== false && $c >= 200 && $c < 300;
  return [$ok ? $b : null, $ok ? '' : ('HTTP ' . $c . ($e ? ' · ' . $e : '') . ($b && !$ok ? ' · ' . mb_substr(trim(strip_tags($b)), 0, 120) : ''))];
}
function http_json($url, $timeout = 25) {
  $b = http_get($url, $timeout);
  if ($b === null) return null;
  $j = json_decode($b, true);
  return is_array($j) ? $j : null;
}

/* ---------- Takım adları ---------- */
function norm($s) {
  $s = mb_strtolower($s);
  $s = strtr($s, ['ı'=>'i','i̇'=>'i','ş'=>'s','ğ'=>'g','ü'=>'u','ö'=>'o','ç'=>'c','á'=>'a','à'=>'a','â'=>'a','ä'=>'a','ã'=>'a','å'=>'a','é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','í'=>'i','ì'=>'i','î'=>'i','ï'=>'i','ó'=>'o','ò'=>'o','ô'=>'o','õ'=>'o','ø'=>'o','ú'=>'u','ù'=>'u','û'=>'u','ñ'=>'n','ß'=>'ss','æ'=>'ae','ć'=>'c','č'=>'c','š'=>'s','ž'=>'z','đ'=>'d','ł'=>'l','ń'=>'n','ś'=>'s','ź'=>'z','ż'=>'z','ř'=>'r','ý'=>'y','ě'=>'e','ů'=>'u','ő'=>'o','ű'=>'u','ț'=>'t','ș'=>'s','ă'=>'a','ţ'=>'t','ş'=>'s']);
  $s = preg_replace('/[^a-z0-9]+/', ' ', $s);
  return trim(preg_replace('/\s+/', ' ', $s));
}
function toks($s) {
  static $stop = ['fc'=>1,'cf'=>1,'ac'=>1,'as'=>1,'sc'=>1,'afc'=>1,'ss'=>1,'us'=>1,'club'=>1,'calcio'=>1,'sk'=>1,'fk'=>1,'cd'=>1,'ud'=>1,'rc'=>1,'sv'=>1,'vfb'=>1,'vfl'=>1,'tsg'=>1,'bv'=>1,'fsv'=>1,'de'=>1,'sd'=>1,'ca'=>1,'sad'=>1,'jk'=>1,'kulubu'=>1,'a'=>1,'s'=>1,'k'=>1,'1'=>1,'1907'=>1,'1903'=>1,'1904'=>1,'1905'=>1,'1909'=>1,'1910'=>1,'1899'=>1,'1898'=>1,'04'=>1,'05'=>1,'09'=>1,'cp'=>1,'ogc'=>1,'rcd'=>1,'hsc'=>1,'osc'=>1,'aj'=>1,'and'=>1,'the'=>1];
  $t = [];
  foreach (explode(' ', norm($s)) as $w) if ($w !== '' && !isset($stop[$w])) $t[] = $w;
  return $t ?: explode(' ', norm($s));
}
function tokeq($a, $b, $min = 4) {
  if ($a === $b) return true;
  $l = min(strlen($a), strlen($b));
  return $l >= $min && (strpos($a, $b) === 0 || strpos($b, $a) === 0);
}
// a'nın kaç tokeni b'de karşılık buluyor (0..1)
function cover($a, $b, $min = 4) {
  if (!$a) return 0;
  $n = 0;
  foreach ($a as $x) foreach ($b as $y) if (tokeq($x, $y, $min)) { $n++; break; }
  return $n / count($a);
}
const NAME_FIX = [
  'Bayern Munich' => 'Bayern Münih', 'Paris Saint-Germain' => 'PSG', 'Paris Saint Germain' => 'PSG', 'Internazionale' => 'Inter',
  'AC Milan' => 'Milan', 'Sporting CP' => 'Sporting', 'Sporting Lisbon' => 'Sporting', 'Red Star Belgrade' => 'Kızılyıldız',
  'Crvena Zvezda' => 'Kızılyıldız', 'FK Crvena Zvezda' => 'Kızılyıldız', 'Borussia Monchengladbach' => 'Mönchengladbach',
  "Borussia M'gladbach" => 'Mönchengladbach', 'FC Cologne' => 'Köln', '1. FC Cologne' => 'Köln', '1. FC Köln' => 'Köln',
  'Istanbul Basaksehir' => 'Başakşehir', 'İstanbul Başakşehir' => 'Başakşehir', 'Atletico Madrid' => 'Atlético Madrid',
  'Athletic Club' => 'Athletic Bilbao', 'Celta Vigo' => 'Celta Vigo', 'Nottingham Forest' => 'Nottingham Forest',
  'Wolverhampton Wanderers' => 'Wolverhampton', 'Brighton & Hove Albion' => 'Brighton', 'West Ham United' => 'West Ham',
  'Tottenham Hotspur' => 'Tottenham', 'AFC Bournemouth' => 'Bournemouth', 'Ipswich Town' => 'Ipswich',
  'Bayer Leverkusen' => 'Leverkusen', 'Bayer 04 Leverkusen' => 'Leverkusen', 'Eintracht Frankfurt' => 'Eintracht Frankfurt',
  'FC Porto' => 'Porto', 'SL Benfica' => 'Benfica', 'Benfica' => 'Benfica', 'Sporting Braga' => 'Braga', 'SC Braga' => 'Braga',
  'Vitoria Guimaraes' => 'Vitória Guimarães', 'Dinamo Zagreb' => 'Dinamo Zagreb', 'Olympique Lyonnais' => 'Lyon',
  'Olympique Marseille' => 'Marsilya', 'Marseille' => 'Marsilya', 'AS Monaco' => 'Monaco', 'Lille OSC' => 'Lille',
  'FC Copenhagen' => 'Kopenhag', 'F.C. Copenhagen' => 'Kopenhag', 'FC Midtjylland' => 'Midtjylland', 'Brøndby IF' => 'Brøndby',
];
function name_lists() {
  static $L = null;
  if ($L === null) { $L = json_decode(@file_get_contents(__DIR__ . '/names.json'), true) ?: ['lg' => [], 'all' => []]; }
  return $L;
}
// ESPN/TheSportsDB takımını sitedeki ada eşler; eşleme teams tablosunda saklanır.
function team_name($src, $id, $raw, $lg) {
  static $cache = null;
  if ($cache === null) $cache = db()->query('SELECT tid,name FROM teams')->fetchAll(PDO::FETCH_KEY_PAIR);
  $key = $src . ':' . $id;
  if (isset($cache[$key])) return $cache[$key];
  $used = array_flip(db()->query('SELECT name FROM teams')->fetchAll(PDO::FETCH_COLUMN));
  $pick = null;
  if ($src === 't' || $src === 'k') {
    /* TheSportsDB takımları: ESPN'den gelen Türk takımlarının adlarıyla eşle (aynı takım, aynı ad) */
    $c = db()->query("SELECT DISTINCT name FROM teams WHERE lg IN ('tur','tur2')")->fetchAll(PDO::FETCH_COLUMN);
    $c = array_values(array_unique(array_merge($c, name_lists()['lg']['tur'] ?? [])));
    $tr = toks($raw); $best = null; $bs = 0;
    foreach ($c as $n) {
      $tc = toks($n);
      if (norm($n) === norm($raw)) { $best = $n; break; }
      $short = count($tc) <= count($tr) ? $tc : $tr; $long = $short === $tc ? $tr : $tc;
      if (cover($short, $long) < 1) continue;
      $sc = cover($tc, $tr) + cover($tr, $tc);
      if ($sc > $bs) { $bs = $sc; $best = $n; } elseif ($sc == $bs) $best = null;
    }
    $pick = $best ?: $raw;
    db()->prepare('INSERT IGNORE INTO teams(tid,name,raw,lg) VALUES(?,?,?,?)')->execute([$key, $pick, $raw, 'tk']);
    return $cache[$key] = $pick;
  }
  if (isset(NAME_FIX[$raw]) && !isset($used[NAME_FIX[$raw]])) $pick = NAME_FIX[$raw];
  if (!$pick) {
    $L = name_lists(); $tr = toks($raw); $nr = norm($raw);
    $base = substr($lg, 0, 3);
    $hint = $L['lg'][$base] ?? [];
    $best = null; $bs = 0;
    foreach ($L['all'] as $c) if (norm($c) === $nr && !isset($used[$c])) { $best = $c; $bs = 9; break; }
    if (!$best && isset(DOM[$lg])) {
      foreach ($hint as $c) {
        if (isset($used[$c])) continue;
        $tc = toks($c);
        $sc = min(cover($tc, $tr), 1) + min(cover($tr, $tc), 1) * 0.5;
        $short = count($tc) <= count($tr) ? $tc : $tr; $long = $short === $tc ? $tr : $tc;
        if (cover($short, $long) < 1) continue;
        if ($sc > $bs) { $bs = $sc; $best = $c; } elseif ($sc == $bs) { $best = null; }
      }
    }
    if (!$best) {
      foreach ($L['all'] as $c) {
        if (isset($used[$c])) continue;
        $tc = toks($c);
        if (cover($tc, $tr) == 1 && cover($tr, $tc) == 1) { $best = $c; break; }
      }
    }
    $pick = $best ?: $raw;
    if (isset($used[$pick])) $pick = $raw . (isset($used[$raw]) ? ' (' . $id . ')' : '');
  }
  db()->prepare('INSERT IGNORE INTO teams(tid,name,raw,lg) VALUES(?,?,?,?)')->execute([$key, $pick, $raw, $lg]);
  return $cache[$key] = $pick;
}

/* ---------- ESPN ---------- */
function espn_url($slug, $from, $to) {
  return 'https://site.api.espn.com/apis/site/v2/sports/soccer/' . $slug . '/scoreboard?dates=' . $from . ($to && $to !== $from ? '-' . $to : '') . '&limit=1000';
}
const ROUND_TR = ['Round of 64' => 'son 64 turu', 'Round of 32' => 'son 32 turu', 'Round of 16' => 'son 16 turu', 'Quarterfinals' => 'çeyrek final', 'Quarterfinal' => 'çeyrek final', 'Semifinals' => 'yarı final', 'Semifinal' => 'yarı final', 'Final' => 'final', '1st Leg' => '1. maç', '2nd Leg' => '2. maç', 'Leg 1' => '1. maç', 'Leg 2' => '2. maç', 'League Phase' => 'lig aşaması', 'Knockout Round Playoffs' => 'play-off', 'Playoff' => 'play-off', 'Round' => 'tur'];
/* ilk yarı skoru: kaynak vermediyse (ESPN Aralık 2026'da yarı skorlarını kaldırdı) gol dakikalarından.
   Goller maç skoruyla birebir tutmuyorsa null. */
function ht_of($x, $hs, $as) {
  if (isset($x['ht'])) return $x['ht'];
  if ($hs === null || $as === null) return null;
  if ((int)$hs + (int)$as === 0) return [0, 0];
  $all = ['h' => 0, 'a' => 0]; $f = $all;
  foreach (($x['ev'] ?? []) as $e) {
    if (!in_array($e['k'] ?? '', ['g', 'p', 'o'], true) || !isset($all[$e['t'] ?? ''])) continue;
    if (!preg_match('/^(\d+)/', (string)($e['m'] ?? ''), $m)) return null;
    $all[$e['t']]++; if ((int)$m[1] <= 45) $f[$e['t']]++;
  }
  return $all['h'] === (int)$hs && $all['a'] === (int)$as ? [$f['h'], $f['a']] : null;
}
/* uzatmaya giden maçta 90 dakika sonundaki skor (1 Ocak): iddaa bahisleri 90 dakikaya göre sonuçlandırır.
   null = uzatma yok, [ev, dep] = 90 dakika skoru, 0 = uzatma var ama goller skorla tutmuyor (bahis sonuçlandırılmaz).
   Eski kayıtlarda penaltı atışları da gol gibi durduğu için penaltılı maçta gol sayısının fazla olması kabul edilir. */
function n90_of($x, $hs, $as) {
  $per = (int)($x['per'] ?? 0);
  if ($per < 3 || $hs === null || $as === null) return null;
  if ((int)$hs + (int)$as === 0) return [0, 0];
  $all = ['h' => 0, 'a' => 0]; $n = $all;
  foreach (($x['ev'] ?? []) as $e) {
    if (!in_array($e['k'] ?? '', ['g', 'p', 'o'], true) || !isset($all[$e['t'] ?? ''])) continue;
    if (!preg_match('/^(\d+)/', (string)($e['m'] ?? ''), $m)) return 0;
    $all[$e['t']]++; if ((int)$m[1] <= 90) $n[$e['t']]++;
  }
  $tam = $all['h'] === (int)$hs && $all['a'] === (int)$as;
  $pen = $per >= 5 && $all['h'] >= (int)$hs && $all['a'] >= (int)$as && $n['h'] <= (int)$hs && $n['a'] <= (int)$as;
  return $tam || $pen ? [$n['h'], $n['a']] : 0;
}
function espn_store($lg, $events) {
  $n = 0; $R = [];
  $q = db()->prepare('INSERT INTO games(id,lg,ts,home,away,hid,aid,hs,as_,st,x,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE lg=VALUES(lg),ts=VALUES(ts),home=VALUES(home),away=VALUES(away),hs=VALUES(hs),as_=VALUES(as_),st=VALUES(st),x=VALUES(x),upd=VALUES(upd)');
  foreach ($events as $ev) {
    $c = $ev['competitions'][0] ?? null; if (!$c || empty($c['competitors'])) continue;
    $H = $A = null;
    foreach ($c['competitors'] as $t) { if (($t['homeAway'] ?? '') === 'home') $H = $t; else $A = $t; }
    if (!$H || !$A) continue;
    $S = $ev['status'] ?? ($c['status'] ?? []); $ty = $S['type'] ?? [];
    $st = $ty['state'] ?? 'pre'; $nm = $ty['name'] ?? '';
    if (preg_match('/POSTPONED|CANCEL|SUSPENDED|ABANDON|DELAYED/', $nm)) $st = 'pp';
    $hn = team_name('e', $H['team']['id'], $H['team']['displayName'] ?? ($H['team']['name'] ?? '?'), $lg);
    $an = team_name('e', $A['team']['id'], $A['team']['displayName'] ?? ($A['team']['name'] ?? '?'), $lg);
    $x = ['min' => $S['displayClock'] ?? '', 'per' => $S['period'] ?? 0, 'det' => $ty['shortDetail'] ?? ''];
    $note = '';
    foreach (($c['notes'] ?? []) as $nn) if (!empty($nn['headline'])) { $note = $nn['headline']; break; }
    if ($note) $x['note'] = strtr($note, ROUND_TR);
    if ($st === 'in' || $st === 'post') {
      $lh = $H['linescores'][0]['value'] ?? null; $la = $A['linescores'][0]['value'] ?? null;
      if ($lh !== null && $la !== null && ($st === 'post' || ($S['period'] ?? 1) >= 2)) $x['ht'] = [(int)$lh, (int)$la];
      $stat = function ($T, $n) { foreach (($T['statistics'] ?? []) as $z) if (($z['name'] ?? '') === $n) return (int)$z['displayValue']; return null; };
      $ch = $stat($H, 'wonCorners'); $ca = $stat($A, 'wonCorners'); if ($ch !== null && $ca !== null) $x['c'] = [$ch, $ca];
      $yh = $stat($H, 'yellowCards'); $ya = $stat($A, 'yellowCards'); if ($yh !== null && $ya !== null) $x['y'] = [$yh, $ya];
      $th = $stat($H, 'totalShots'); $ta = $stat($A, 'totalShots'); if ($th !== null && $ta !== null) $x['sh'] = [$th, $ta];
      $oh = $stat($H, 'shotsOnTarget'); $oa = $stat($A, 'shotsOnTarget'); if ($oh !== null && $oa !== null) $x['sot'] = [$oh, $oa];
      $side = [$H['team']['id'] => 'h', $A['team']['id'] => 'a']; $evs = [];
      foreach (($c['details'] ?? []) as $d) {
        if (!empty($d['shootout'])) continue; /* seri penaltı atışı gol değil */
        $k = !empty($d['redCard']) ? 'r' : (!empty($d['yellowCard']) ? 'y' : (!empty($d['ownGoal']) ? 'o' : ((!empty($d['penaltyKick']) && !empty($d['scoringPlay'])) ? 'p' : (!empty($d['scoringPlay']) ? 'g' : null))));
        if (!$k) continue;
        $p = $d['athletesInvolved'][0]['displayName'] ?? '';
        $pp = explode(' ', $p);
        $evs[] = ['k' => $k, 't' => $side[$d['team']['id'] ?? ''] ?? 'h', 'm' => $d['clock']['displayValue'] ?? '', 'p' => end($pp) ?: ''];
      }
      if ($evs) $x['ev'] = $evs;
    }
    $hs = ($st === 'in' || $st === 'post') ? (int)($H['score'] ?? 0) : null;
    $as = ($st === 'in' || $st === 'post') ? (int)($A['score'] ?? 0) : null;
    $R['e' . $ev['id']] = ['e' . $ev['id'], $lg, strtotime($ev['date']), $hn, $an, 'e' . $H['team']['id'], 'e' . $A['team']['id'], $hs, $as, $st, json_encode($x, JSON_UNESCAPED_UNICODE), time()];
    $n++;
  }
  /* 26 Aralık hız: yalnızca değişen maç yazılır, yazılanlar tek seferde kaydedilir (önceden saatte ~1.000 değişmemiş maç tek tek yazılıyordu) */
  foreach (array_chunk($R, 300) as $C) {
    $s = db()->prepare('SELECT id,lg,ts,home,away,hs,as_,st,x FROM games WHERE id IN (' . implode(',', array_fill(0, count($C), '?')) . ')'); $s->execute(array_column($C, 0));
    $V = []; foreach ($s as $r) $V[$r['id']] = $r;
    $W = array_filter($C, function ($r) use ($V) {
      $v = $V[$r[0]] ?? null; if (!$v) return true;
      foreach (['lg' => 1, 'ts' => 2, 'home' => 3, 'away' => 4, 'hs' => 7, 'as_' => 8, 'st' => 9, 'x' => 10] as $k => $i) if (($v[$k] === null) !== ($r[$i] === null) || (string)$v[$k] !== (string)$r[$i]) return true;
      return false;
    });
    if (!$W) continue;
    db()->beginTransaction();
    try { foreach ($W as $r) $q->execute($r); db()->commit(); } catch (Throwable $e) { if (db()->inTransaction()) db()->rollBack(); throw $e; }
  }
  return $n;
}
/* ESPN Aralık 2026'dan beri tarih aralığını (dates=A-B) 400 ile reddediyor; tek gün (YYYYMMDD) ve ay (YYYYMM) çalışıyor.
   Kısa aralık (≤4 gün) gün gün, uzun aralık ay ay çekilir. */
function espn_days($from, $to) {
  $a = strtotime($from . ' 12:00'); $b = strtotime(($to ?: $from) . ' 12:00');
  $Q = [];
  if ($b - $a <= 4 * 86400) for ($t = $a; $t <= $b; $t += 86400) $Q[] = date('Ymd', $t);
  else for ($t = strtotime(date('Y-m-01 12:00', $a)); $t <= $b; $t = strtotime('+1 month', $t)) $Q[] = date('Ym', $t);
  return $Q;
}
/* bir grup ESPN kaynağının yanıtlarını birlikte indirir; ardından gelen pull() bunları kullanır */
function espn_prefetch($S, $from, $to) {
  $U = []; foreach ($S as $src) if (!ext_src($src)) foreach (espn_days($from, $to) as $d) $U[] = espn_url($src, $d, $d);
  http_prefetch($U);
}
function espn_pull($lg, $slug, $from, $to) {
  $n = 0; $ok = 0;
  foreach (espn_days($from, $to) as $d) {
    $j = http_json(espn_url($slug, $d, $d));
    if (!$j || !isset($j['events'])) continue;
    $ok++; $n += espn_store($lg, $j['events']);
  }
  return $ok ? $n : -1;
}

function ext_src($src) { return strpos((string)$src, 'mk:') === 0; }
function mk_feed($d) { return http_json('https://vd.mackolik.com/livedata?date=' . date('d/m/Y', strtotime($d . ' 12:00')), 30); }
function mk_cup_store($lg, $code, $j) {
  static $q = null;
  if (!$q) $q = db()->prepare('INSERT INTO games(id,lg,ts,home,away,hid,aid,hs,as_,st,x,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE lg=VALUES(lg),ts=VALUES(ts),home=VALUES(home),away=VALUES(away),hs=IF(VALUES(hs) IS NULL,hs,VALUES(hs)),as_=IF(VALUES(as_) IS NULL,as_,VALUES(as_)),st=IF(st=\'post\' AND VALUES(st)<>\'post\',st,VALUES(st)),x=VALUES(x),upd=VALUES(upd)');
  $n = 0;
  foreach (($j['m'] ?? []) as $r) {
    if (!is_array($r) || count($r) < 37 || !is_array($r[36])) continue;
    $g = $r[36];
    if ((string)($g[11] ?? '1') !== '1' || ($g[1] ?? '') !== 'Türkiye') continue;
    $lgn = trim((string)($g[3] ?? ''));
    if ((string)($g[9] ?? '') !== $code && !preg_match('/^(Ziraat\s+)?(Türkiye\s+)?Kupa(sı)?\b/u', $lgn)) continue;
    if (preg_match('/Süper Kupa|Kadın|U\d\d|Gençler|Amatör/u', $lgn)) continue;
    $dt = DateTime::createFromFormat('d/m/Y H:i', trim((string)($r[35] ?? '')) . ' ' . substr(trim((string)($r[16] ?? '')), 0, 5));
    if (!$dt) continue;
    $code5 = (int)$r[5]; $tx = trim((string)$r[6]);
    $st = ($tx === 'MS' || $code5 === 4) ? 'post' : (in_array($code5, [1, 3, 5, 20], true) || $tx === 'IY' || $tx === 'UZ' ? 'in' : (in_array($code5, [0, 12], true) ? 'pre' : 'pp'));
    $hn = team_name('k', (string)$r[1], (string)$r[2], 'tur');
    $an = team_name('k', (string)$r[3], (string)$r[4], 'tur');
    $note = preg_match('/(\d+)\.\s*Tur/u', $lgn, $mm) ? $mm[1] . '. tur' : trim(preg_replace('/^(Ziraat\s+)?(Türkiye\s+)?Kupa(sı)?\s*/u', '', $lgn));
    $fin = $st === 'post';
    $q->execute(['k' . $r[0], $lg, $dt->getTimestamp(), $hn, $an, 'k' . $r[1], 'k' . $r[3], $fin ? (int)$r[12] : null, $fin ? (int)$r[13] : null, $st, json_encode(['note' => $note], JSON_UNESCAPED_UNICODE), time()]);
    if ($q->rowCount() === 1) $GLOBALS['MK_NEW'] = ($GLOBALS['MK_NEW'] ?? 0) + 1; // yeni eklenen maç
    $n++;
  }
  return $n;
}
function mk_pull($lg, $code) {
  /* eski kaynaktan (TheSportsDB) kalmış, oynanmamış kayıtlar çift görünmesin */
  try { db()->prepare("DELETE FROM games WHERE lg=? AND id LIKE 't%' AND st<>'post'")->execute([$lg]); } catch (Throwable $e) { }
  $n = 0; $ok = 0;
  for ($k = -3; $k <= 5; $k++) {
    $j = mk_feed(addday(today(), $k));
    if (!$j || !isset($j['m'])) continue;
    $ok++; $n += mk_cup_store($lg, $code, $j);
  }
  return $ok ? $n : -1;
}
function pull($lg, $src, $from, $to) {
  if (strpos($src, 'mk:') === 0) return mk_pull($lg, substr($src, 3));
  return espn_pull($lg, $src, $from, $to);
}

/* ---------- Tarih yardımcıları ---------- */
function today() { return date('Y-m-d'); }
function addday($d, $n) { return date('Y-m-d', strtotime($d . ' 12:00 ' . ($n >= 0 ? '+' : '') . $n . ' day')); }
function season_start($ts = null) {
  $ts = $ts ?: time(); $y = (int)date('Y', $ts); if ((int)date('n', $ts) < 7) $y--;
  return strtotime($y . '-07-01 00:00:00');
}
const AYLAR = ['', 'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
function gunay($ts) { return (int)date('j', $ts) . ' ' . AYLAR[(int)date('n', $ts)]; }
function r05($x) { return round(max(0.25, min(3.8, $x)) * 20) / 20; }
function f2($x) { return number_format($x, 2, ',', ''); }
