<?php
/* ikiellioran · sayfanın güncel verisini (cache/out.js) hazırlar: bugünün penceresi, otomatik maçlar, skorlar ve oranlar. Doğrudan açılmaz.
   Skor ya da bülten yenilenince jobs.php, dosya eskiyse data.php çağırır (26 Aralık'ta data.php'den ayrıldı). */
if (!defined('IKO')) { http_response_code(403); exit; }
require_once __DIR__ . '/kart.php';
require_once __DIR__ . '/filtre.php';

/* hazır çıktıyı döner: [metin, sıkıştırılmışı]; veritabanı okunabildiyse dosyaya da yazar */
function veri_kur() {
  $OUT = __DIR__ . '/cache/out.js';
  ob_start();
  $cacheOk = true;
  try {
    $t0 = today(); $now = time();
    $days = []; for ($i = -10; $i <= 4; $i++) $days[] = addday($t0, $i);
    $ts0 = strtotime($t0 . ' 12:00');
    $B = json_decode(@file_get_contents(__DIR__ . '/cache/base.json'), true) ?: ['m' => [], 'f' => [], 'nm' => [], 'gs' => [], 'ha' => [], 'st' => [], 'stk' => [], 'stsrc' => [], 'built' => 0];
    $B['m'] = array_values(array_filter($B['m'], function ($m) use ($days) { return in_array($m['g'], $days, true); }));
    $ids = array_column($B['m'], 'id');
    /* 21 Aralık: dünden eski maçların ayrıntısı sayfa açılınca ayrıca istenir (?d=ID); M3'ün tekrar eden alanları gönderilmez */
    $cut = addday($t0, -1); $LZ = []; $keep = [];
    foreach ($B['m'] as &$m) {
      if (isset($m['m3']) && is_array($m['m3'])) $m['m3'] = array_intersect_key($m['m3'], ['lh' => 1, 'la' => 1, 'ih' => 1, 'ia' => 1]);
      if ($m['g'] < $cut) { $LZ[] = $m['id']; unset($m['fm'], $m['notes']); } else $keep[$m['id']] = 1;
    }
    unset($m);
    foreach (['f', 'nm', 'gs', 'lu', 'ab'] as $k) $B[$k] = array_intersect_key($B[$k] ?? [], $k == 'ab' ? array_flip($ids) : $keep);
    $lzf = array_flip($LZ);
    $live = []; $idd = [];
    if ($ids) {
      $in = implode(',', array_fill(0, count($ids), '?'));
      $s = db()->prepare("SELECT id,hs,as_,st,x FROM games WHERE id IN ($in) AND st IN ('in','post')"); $s->execute($ids);
      foreach ($s as $r) {
        if ($r['hs'] === null) continue;
        $x = json_decode($r['x'] ?: '{}', true) ?: [];
        $o = ['s' => [(int)$r['hs'], (int)$r['as_']], 'st' => $r['st']];
        foreach (['ht', 'c', 'y', 'ev'] as $k) if (isset($x[$k])) $o[$k] = $x[$k];
        if (!isset($o['ht']) && ($r['st'] === 'post' || ($x['per'] ?? 1) >= 2) && ($hy = ht_of($x, $r['hs'], $r['as_']))) $o['ht'] = $hy;
        if (($n9 = n90_of($x, $r['hs'], $r['as_'])) !== null) $o['n9'] = $n9;
        if ($r['st'] === 'in') { $o['min'] = $x['min'] ?? ''; $o['per'] = $x['per'] ?? 1; }
        if (isset($lzf[$r['id']])) unset($o['ev']);
        $live[$r['id']] = $o;
      }
      try { $s = db()->prepare("SELECT id,o25,o35,u25,u35,kgv,kgy,ms1,msx,ms2,c1x,c12,cx2 FROM odds WHERE id IN ($in)"); $s->execute($ids); }
      catch (Throwable $e) { try { $s = db()->prepare("SELECT id,o25,o35,u25,u35,kgv,kgy FROM odds WHERE id IN ($in)"); $s->execute($ids); } catch (Throwable $e2) { $s = db()->prepare("SELECT id,o25,o35,u25,u35 FROM odds WHERE id IN ($in)"); $s->execute($ids); } }
      foreach ($s as $r) { $o = []; foreach (['o25' => 'Üst 2.5', 'o35' => 'Üst 3.5', 'u25' => 'Alt 2.5', 'u35' => 'Alt 3.5', 'kgv' => 'KG Var', 'kgy' => 'KG Yok', 'ms1' => '1', 'msx' => 'X', 'ms2' => '2', 'c1x' => '1X', 'c12' => '12', 'cx2' => 'X2'] as $c => $k) if (isset($r[$c]) && $r[$c] !== null) $o[$k] = (float)$r[$c]; if ($o) $idd[$r['id']] = $o; }
    }
    /* oran hareketi (27 Aralık): ilk okunan oranı değişmiş seçenekler */
    $IDI = []; try { if ($idd) $IDI = oran_ilk_fark(array_map('strval', array_keys($idd)), $idd); } catch (Throwable $e) { }
    $KR = []; try { if ($ids) $KR = kart_out($ids); } catch (Throwable $e) { }
    $built = (int)($B['built'] ?? 0); $ir = (int)meta('iddaa_read'); $lv = (int)meta('t_live_ok');
    $day = [
      'today' => $t0, 'days' => $days,
      'label' => GUNLER[(int)date('w', $ts0)] . ', ' . gunay($ts0),
      'data' => $built ? gunay($built) . ' ' . date('H:i', $built) : 'henüz güncellenmedi',
      'news' => gunay($ts0),
      'live' => $lv ? 'Skorlar ESPN · ' . gunay($lv) . ' ' . date('H:i', $lv) : '',
    ];
    $MK = array_values(array_filter(json_decode(@file_get_contents(__DIR__ . '/cache/mack.json'), true) ?: [], function ($r) { return is_array($r) && ($r['st'] ?? 'pre') !== 'pre'; }));
    $IX = json_decode(@file_get_contents(__DIR__ . '/cache/iddx.json'), true) ?: [];
    /* iddaa bülteni (sade): sunucunun maç listesine eşlenemeyen maçlara tarayıcıda ad + gün/saatle eşlenir */
    $IE = []; $lo = strtotime($days[0] . ' 00:00');
    /* 26 Aralık hız: yalnızca oranı bulunamamış bir maçla ad ya da saat yönünden eşleşebilecek satırlar gönderilir (tarayıcıdaki kuralın geniş hâli).
       22 Aralık ve öncesi, data.js'teki elle hazırlanmış maçlar için olduğu gibi kalır. */
    $on3 = function ($s) { $o = []; foreach (explode(' ', norm($s)) as $w) if (strlen($w) > 2) $o[substr($w, 0, 3)] = 1; return $o; };
    $EK = []; foreach ($B['m'] as $m) if (!isset($idd[$m['id']])) $EK[$m['g']][] = [$m['t'], $on3($m['h']), $on3($m['a'])];
    $uyar = function ($r) use ($EK, $on3) {
      $d = date('Y-m-d', $r[0]); if ($d <= '2026-12-22') return true;
      if (!isset($EK[$d])) return false;
      $t = date('H:i', $r[0]); $h = $on3($r[1]); $a = $on3($r[2]);
      foreach ($EK[$d] as $m) { $x = (bool)array_intersect_key($m[1], $h); $y = (bool)array_intersect_key($m[2], $a); if (($x && $y) || ($m[0] === $t && ($x || $y))) return true; }
      return false;
    };
    foreach ((json_decode(@file_get_contents(__DIR__ . '/cache/iddaa.json'), true) ?: []) as $r)
      if (is_array($r) && $r[0] >= $lo && $uyar($r)) $IE[] = [date('Y-m-d', $r[0]), date('H:i', $r[0]), $r[1], $r[2], $r[3], (object)array_diff_assoc(array_intersect_key($r[4] ?? [], $r[3]), $r[3])];
    $mkt = (int)meta('t_mack_ok');
    if ($mkt) $day['live'] = 'Skorlar Mackolik · ' . gunay($mkt) . ' ' . date('H:i', $mkt);
    $TP = [];
    try { $s = db()->prepare('SELECT id,k,note,by_,upd,r,s FROM tips WHERE g>=?'); $s->execute([date('Y-m-d', time() - 12 * 86400)]);
      foreach ($s as $r) $TP[$r['id']] = ['k' => $r['k'], 'n' => $r['note'], 'by' => $r['by_'], 'at' => (int)$r['upd']]; } catch (Throwable $e) { }
    /* takım logoları: ad → ESPN takım numarası (listelerde görünebilecek yakın günlerin maçları) */
    $LO = [];
    try { $s = db()->prepare("SELECT hid,home,aid,away FROM games WHERE ts BETWEEN ? AND ? AND id LIKE 'e%'"); $s->execute([time() - 25 * 86400, time() + 7 * 86400]);
      foreach ($s as $r) foreach ([['home', 'hid'], ['away', 'aid']] as $c) if (preg_match('/^e(\d+)$/', (string)$r[$c[1]], $mm)) $LO[$r[$c[0]]] = (int)$mm[1]; } catch (Throwable $e) { }
    $P = ['lo' => (object)$LO, 'day' => $day, 'iddsrc' => $ir ? 'iddaa.com bülteni · ' . gunay($ir) . ' ' . date('H:i', $ir) : '', 'm' => $B['m'], 'f' => (object)$B['f'], 'nm' => (object)$B['nm'], 'gs' => (object)$B['gs'], 'ha' => (object)$B['ha'], 'st' => (object)$B['st'], 'stk' => (object)$B['stk'], 'stsrc' => (object)$B['stsrc'], 'xg' => (object)($B['xg'] ?? []), 'xgavg' => (object)($B['xgavg'] ?? []), 'sh' => (object)($B['sh'] ?? []), 'cal' => $B['cal'] ?? null, 'lu' => (object)($B['lu'] ?? []), 'ab' => (object)($B['ab'] ?? []), 'live' => (object)$live, 'idd' => (object)$idd, 'idi' => (object)$IDI, 'ie' => $IE, 'mk' => $MK, 'tips' => (object)$TP, 'ix' => $IX, 'lz' => $LZ, 'kr' => (object)$KR];
    $json = json_encode($P, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP);
  } catch (Throwable $e) {
    $cacheOk = false;
    $t = date('Y-m-d'); $days = []; for ($i = -10; $i <= 4; $i++) $days[] = date('Y-m-d', strtotime("$t $i day"));
    $json = json_encode(['day' => ['today' => $t, 'days' => $days], 'iddsrc' => '', 'm' => [], 'f' => new stdClass, 'nm' => new stdClass, 'gs' => new stdClass, 'ha' => new stdClass, 'st' => new stdClass, 'stk' => new stdClass, 'stsrc' => new stdClass, 'live' => new stdClass, 'idd' => new stdClass, 'err' => 'Veritabanına bağlanılamadı']);
  }
?>
/* ikiellioran · otomatik veri (data.php) */
(function (B) {
  window.KRT = {};
  window.IDI = {}; /* ilk okunan oranlar (yalnızca değişenler) */
  window.LOGO = B.lo || {};
  if (typeof DAY == "undefined") return;
  Object.assign(DAY, B.day);
  DAY.today = B.day.today;
  if (B.iddsrc) IDDSRC = B.iddsrc;
  var NC = {}; /* aynı ad bir kez sadeleştirilir */
  var nrm = function (s) {
    s = s || "";
    return Object.prototype.hasOwnProperty.call(NC, s) ? NC[s] : (NC[s] = nrm1(s));
  };
  var nrm1 = function (s) {
    return s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ")
      .filter(function (w) { return w.length > 2 && ["fc", "cf", "afc", "club", "calcio"].indexOf(w) < 0; });
  };
  var tok = function (p, q) { return p == q || (Math.min(p.length, q.length) >= 4 && (p.indexOf(q) == 0 || q.indexOf(p) == 0)); };
  var same = function (x, y) {
    if (x == y) return true;
    var a = nrm(x), b = nrm(y);
    if (!a.length || !b.length) return false;
    return a.some(function (p) { return b.some(function (q) { return tok(p, q); }); });
  };
  /* 26 Aralık: elle hazırlanmış maçın günü sonradan değiştiyse (ör. 20 → 21 Aralık) gün ve saat otomatik listeden düzeltilir;
     yoksa maç hem sonuçsuz kalır hem iki kez görünür. ALI: birleşen maçların otomatik kimliği → listedeki kimlik */
  window.ALI = {};
  M.forEach(function (s) {
    if (s.auto || (LIVE[s.id] && LIVE[s.id].st == "post")) return;
    var eq = B.m.filter(function (m) { return Math.abs(Date.parse(m.g) - Date.parse(s.g)) <= 4 * 864e5 && same(s.h, m.h) && same(s.a, m.a); });
    if (eq.length == 1 && eq[0].g != s.g) { s.g = eq[0].g; s.t = eq[0].t; }
  });
  B.m.forEach(function (m) {
    var d = M.find(function (s) { return !s.auto && s.g == m.g && same(s.h, m.h) && same(s.a, m.a); }) ||
      /* Türkçe ad farkı (Kızılyıldız / Red Star…): aynı gün ve saatte bir takımı tutan maç */
      M.find(function (s) { return !s.auto && s.g == m.g && s.t == m.t && (same(s.h, m.h) || same(s.a, m.a)); });
    if (d) {
      ALI[m.id] = d.id;
      /* elle yazılmış ad farklıysa (Ajax / AFC Ajax) logo o adla da bulunsun */
      if (!LOGO[d.h] && LOGO[m.h]) LOGO[d.h] = LOGO[m.h];
      if (!LOGO[d.a] && LOGO[m.a]) LOGO[d.a] = LOGO[m.a];
      /* elle hazırlanmış maçta eksik olan bölümleri otomatik veriden doldur (sekmeler tüm maçlarda aynı olsun) */
      if (B.f[m.id] && !F[d.id]) F[d.id] = B.f[m.id];
      if (B.nm[m.id] && !NM[d.id]) NM[d.id] = B.nm[m.id];
      if (B.gs[m.id] && !GS[d.id]) GS[d.id] = B.gs[m.id];
      /* oynanmamış lig maçlarında gol beklentisi otomatik (güncel) modelden gelsin */
      if (m.fm && m.g >= DAY.today && !(LIVE[d.id] && LIVE[d.id].st != "pre")) { d.lh = m.lh; d.la = m.la; d.fm = m.fm; d.notes = m.notes; }
      /* M3 tahmini (maç öncesi verilerle hesaplanmış) ve ESPN lig kodu */
      if (m.m3) d.m3 = m.m3;
      if (m.k) d.k = m.k;
      if (B.lu[m.id]) { LU[d.id] = B.lu[m.id]; if (typeof LN != "undefined") delete LN[d.id]; }
      if (B.ab[m.id] && typeof AB != "undefined" && !AB[d.id] && !(typeof X != "undefined" && X[d.id])) AB[d.id] = B.ab[m.id];
      if (B.live[m.id] && (!LIVE[d.id] || LIVE[d.id].st != "post")) LIVE[d.id] = B.live[m.id];
      /* iddaa oranı varsa her zaman onu kullan (geçmiş maçta: maç başlamadan önce okunan son oran) */
      if (B.idd[m.id]) { IDD[d.id] = B.idd[m.id]; IDDS[d.id] = "iddaa"; if (B.idi && B.idi[m.id]) IDI[d.id] = B.idi[m.id]; }
      if (B.kr && B.kr[m.id]) KRT[d.id] = B.kr[m.id];
      return;
    }
    if (M.some(function (s) { return s.id == m.id; })) return;
    M.push(m);
    if (B.f[m.id]) F[m.id] = B.f[m.id];
    if (B.nm[m.id]) NM[m.id] = B.nm[m.id];
    if (B.gs[m.id]) GS[m.id] = B.gs[m.id];
    if (B.lu[m.id]) LU[m.id] = B.lu[m.id];
    if (B.ab[m.id] && typeof AB != "undefined") AB[m.id] = B.ab[m.id];
    if (B.live[m.id]) LIVE[m.id] = B.live[m.id];
    if (B.idd[m.id]) { IDD[m.id] = B.idd[m.id]; IDDS[m.id] = "iddaa"; if (B.idi && B.idi[m.id]) IDI[m.id] = B.idi[m.id]; }
    if (B.kr && B.kr[m.id]) KRT[m.id] = B.kr[m.id];
  });
  /* Mackolik skorları (1 Ocak'ta sıkılaştırıldı): eskiden "City", "United" gibi ortak bir kelime ya da aynı saat yetiyordu,
     Norwich City - Lincoln City maçına York City - Salford City skoru yazılabiliyordu. Artık her satır tek maça, her maç tek satıra
     en iyi puanla eşlenir; emin olunamazsa skor yazılmaz, ESPN'den gelen kalır. */
  var ORT = ["real", "city", "united", "sporting", "athletic", "atletico", "union", "olympique", "manchester", "red", "saint", "san", "town", "rovers", "racing", "deportivo", "dynamo", "dinamo", "stade", "sport", "spor", "county", "wanderers", "albion", "wednesday", "athletico", "rangers"];
  var KIS = { man: "manchester", utd: "united", wed: "wednesday", atl: "atletico", ath: "athletic" };
  var TC = {};
  var tks = function (s) { return Object.prototype.hasOwnProperty.call(TC, s) ? TC[s] : (TC[s] = nrm(s).map(function (w) { return KIS[w] || w; })); };
  /* 3 aynı ad, 2+ ayırt edici kelime tutuyor, 0,5 yalnızca ortak kelime, 0 hiç; iki adda da artan kelime varsa puan düşer */
  var yan = function (x, y) {
    var p = tks(x), q = tks(y), oz = 0, ort = 0, kul = [];
    if (x == y || (p.length && p.slice().sort().join(" ") == q.slice().sort().join(" "))) return 3;
    p.forEach(function (w) {
      var i = q.findIndex(function (v, j) { return !kul[j] && tok(w, v); });
      if (i < 0) return;
      kul[i] = 1;
      if (ORT.indexOf(w) < 0 && ORT.indexOf(q[i]) < 0) oz++; else ort++;
    });
    var n = oz + ort, ek = p.length > n && q.length > n;
    return oz ? 2 + Math.min(0.6, 0.3 * (n - 1)) - (ek ? 0.6 : 0) : ort ? (ek ? 0.2 : 0.5) : 0;
  };
  var GM = {}, AD = [];
  M.forEach(function (s) { (GM[s.g] = GM[s.g] || []).push(s); });
  (B.mk || []).forEach(function (r) {
    if (r.st == "pre") return;
    (GM[r.d] || []).forEach(function (s) {
      var h = yan(s.h, r.h), a = yan(s.a, r.a), t = s.t == r.t;
      /* iki takım da tutuyor; ya da saat aynı ve bir takımın adı aynı (öbürünün Türkçe adı farklı olabilir: Kızılyıldız / Red Star) */
      if ((h >= 1.4 && a >= 1.4 && h + a >= 3.4) || (t && Math.max(h, a) >= 3)) AD.push([h + a + (t ? 0.5 : 0), s, r]);
    });
  });
  AD.sort(function (x, y) { return y[0] - x[0]; });
  var KM = new Set(), KR = new Set();
  AD.forEach(function (e) {
    var d = e[1], r = e[2];
    if (KM.has(d) || KR.has(r)) return;
    KM.add(d); KR.add(r);
    var cur = LIVE[d.id];
    if (cur && cur.st == "post") return;
    var o = { s: r.s, st: r.st, src: "mk" };
    if (r.ht) o.ht = r.ht;
    if (r.min) o.min = r.min;
    if (cur && cur.ev) o.ev = cur.ev;
    if (cur && cur.c) o.c = cur.c;
    if (cur && cur.n9 !== undefined) o.n9 = cur.n9;
    LIVE[d.id] = o;
  });
  /* iddaa oranı olmayan maçlar: bültenle aynı gün + iki takım adı (önce aynı saat), yoksa aynı gün ve saat + bir takım */
  if (B.ie && B.ie.length && typeof IDD != "undefined") {
    /* "Real", "City", "United" gibi ortak kelimeler tek başına eşleşme sayılmasın */
    var GEN = ["real", "city", "united", "sporting", "athletic", "atletico", "union", "olympique", "borussia", "manchester", "red", "saint", "san", "town", "rovers", "racing", "deportivo", "dynamo", "dinamo", "stade", "sport", "club", "spor"];
    var FC = {};
    var f = function (s) { if (Object.prototype.hasOwnProperty.call(FC, s)) return FC[s]; var t = nrm(s), u = t.filter(function (w) { return GEN.indexOf(w) < 0; }); return (FC[s] = u.length ? u : t); };
    var BD = {};
    B.ie.forEach(function (r) { (BD[r[0]] = BD[r[0]] || []).push(r); });
    same = function (x, y) {
      if (x == y) return true;
      var a = f(x), b = f(y);
      if (!a.length || !b.length) return false;
      return a.some(function (p) { return b.some(function (q) { return tok(p, q); }); });
    };
    M.forEach(function (s) {
      if (IDD[s.id] && IDDS[s.id] == "iddaa") return;
      var L = BD[s.g] || [];
      var r = L.find(function (r) { return r[1] == s.t && same(s.h, r[2]) && same(s.a, r[3]); }) ||
        L.find(function (r) { return same(s.h, r[2]) && same(s.a, r[3]); }) ||
        L.find(function (r) { return r[1] == s.t && (same(s.h, r[2]) || same(s.a, r[3])); });
      if (r && r[4]) { IDD[s.id] = r[4]; IDDS[s.id] = "iddaa"; if (r[5]) IDI[s.id] = r[5]; }
    });
  }
  Object.assign(HA, B.ha);
  Object.assign(ST, B.st);
  Object.assign(STK, B.stk);
  window.STSRC = B.stsrc;
  if (typeof XG != "undefined" && B.xg) Object.assign(XG, B.xg);
  if (typeof XGAVG != "undefined" && B.xgavg) Object.assign(XGAVG, B.xgavg);
  window.SHT = B.sh || {};
  window.TRD = B.tr || {};
  window.LZ = new Set(B.lz || []);
  window.CAL = B.cal || null;
  window.TIPS = B.tips || {};
  window.IX = B.ix || [];
  if (B.err) console.warn("ikiellioran:", B.err);
})(<?= $json ?>);
<?php
  $o = ob_get_clean();
  $gz = function_exists('gzencode') ? (string)gzencode($o, 6) : '';
  if ($cacheOk) foreach ([["$OUT.gz", $gz], [$OUT, $o]] as $f) { $tmp = $f[0] . '.' . getmypid() . '.tmp'; if ($f[1] !== '' && @file_put_contents($tmp, $f[1]) !== false) @rename($tmp, $f[0]); }
  return [$o, $gz];
}
