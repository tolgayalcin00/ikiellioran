<?php
/* ikiellioran · otomatik veri: data.js'teki eski elle derlenmiş verinin üstüne bugünün penceresini, otomatik maçları, canlı skorları ve iddaa oranlarını ekler. */
define('IKO', 1);
header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: no-cache, no-store, max-age=0');
try {
  require __DIR__ . '/lib.php';
  $t0 = today(); $now = time();
  $days = []; for ($i = -10; $i <= 4; $i++) $days[] = addday($t0, $i);
  $ts0 = strtotime($t0 . ' 12:00');
  $B = json_decode(@file_get_contents(__DIR__ . '/cache/base.json'), true) ?: ['m' => [], 'f' => [], 'nm' => [], 'gs' => [], 'ha' => [], 'st' => [], 'stk' => [], 'stsrc' => [], 'built' => 0];
  $B['m'] = array_values(array_filter($B['m'], function ($m) use ($days) { return in_array($m['g'], $days, true); }));
  $ids = array_column($B['m'], 'id');
  $live = []; $idd = [];
  if ($ids) {
    $in = implode(',', array_fill(0, count($ids), '?'));
    $s = db()->prepare("SELECT id,hs,as_,st,x FROM games WHERE id IN ($in) AND st IN ('in','post')"); $s->execute($ids);
    foreach ($s as $r) {
      if ($r['hs'] === null) continue;
      $x = json_decode($r['x'] ?: '{}', true) ?: [];
      $o = ['s' => [(int)$r['hs'], (int)$r['as_']], 'st' => $r['st']];
      foreach (['ht', 'c', 'y', 'ev'] as $k) if (isset($x[$k])) $o[$k] = $x[$k];
      if ($r['st'] === 'in') { $o['min'] = $x['min'] ?? ''; $o['per'] = $x['per'] ?? 1; }
      $live[$r['id']] = $o;
    }
    try { $s = db()->prepare("SELECT id,o25,o35,u25,u35,kgv,kgy FROM odds WHERE id IN ($in)"); $s->execute($ids); }
    catch (Throwable $e) { $s = db()->prepare("SELECT id,o25,o35,u25,u35 FROM odds WHERE id IN ($in)"); $s->execute($ids); }
    foreach ($s as $r) { $o = []; foreach (['o25' => 'Üst 2.5', 'o35' => 'Üst 3.5', 'u25' => 'Alt 2.5', 'u35' => 'Alt 3.5', 'kgv' => 'KG Var', 'kgy' => 'KG Yok'] as $c => $k) if (isset($r[$c]) && $r[$c] !== null) $o[$k] = (float)$r[$c]; if ($o) $idd[$r['id']] = $o; }
  }
  $built = (int)($B['built'] ?? 0); $ir = (int)meta('iddaa_read'); $lv = (int)meta('t_live_ok');
  $day = [
    'today' => $t0, 'days' => $days,
    'label' => GUNLER[(int)date('w', $ts0)] . ', ' . gunay($ts0),
    'data' => $built ? gunay($built) . ' ' . date('H:i', $built) : 'henüz güncellenmedi',
    'news' => gunay($ts0),
    'live' => $lv ? 'Skorlar ESPN · ' . gunay($lv) . ' ' . date('H:i', $lv) : '',
  ];
  $MK = json_decode(@file_get_contents(__DIR__ . '/cache/mack.json'), true) ?: [];
  $IX = json_decode(@file_get_contents(__DIR__ . '/cache/iddx.json'), true) ?: [];
  /* iddaa bülteni (sade): sunucunun maç listesine eşlenemeyen maçlara tarayıcıda ad + gün/saatle eşlenir */
  $IE = []; $lo = strtotime($days[0] . ' 00:00');
  foreach ((json_decode(@file_get_contents(__DIR__ . '/cache/iddaa.json'), true) ?: []) as $r)
    if (is_array($r) && $r[0] >= $lo) $IE[] = [date('Y-m-d', $r[0]), date('H:i', $r[0]), $r[1], $r[2], $r[3]];
  $mkt = (int)meta('t_mack_ok');
  if ($mkt) $day['live'] = 'Skorlar Mackolik · ' . gunay($mkt) . ' ' . date('H:i', $mkt);
  $TP = [];
  try { $s = db()->prepare('SELECT id,k,note,by_,upd,r,s FROM tips WHERE g>=?'); $s->execute([date('Y-m-d', time() - 12 * 86400)]);
    foreach ($s as $r) $TP[$r['id']] = ['k' => $r['k'], 'n' => $r['note'], 'by' => $r['by_'], 'at' => (int)$r['upd']]; } catch (Throwable $e) { }
  $BT = json_decode(@file_get_contents(__DIR__ . '/backtest.json'), true);
  $P = ['bt' => $BT, 'day' => $day, 'iddsrc' => $ir ? 'iddaa.com bülteni · ' . gunay($ir) . ' ' . date('H:i', $ir) : '', 'm' => $B['m'], 'f' => (object)$B['f'], 'nm' => (object)$B['nm'], 'gs' => (object)$B['gs'], 'ha' => (object)$B['ha'], 'st' => (object)$B['st'], 'stk' => (object)$B['stk'], 'stsrc' => (object)$B['stsrc'], 'xg' => (object)($B['xg'] ?? []), 'xgavg' => (object)($B['xgavg'] ?? []), 'sh' => (object)($B['sh'] ?? []), 'tr' => (object)($B['tr'] ?? []), 'cal' => $B['cal'] ?? null, 'lu' => (object)($B['lu'] ?? []), 'ab' => (object)($B['ab'] ?? []), 'live' => (object)$live, 'idd' => (object)$idd, 'ie' => $IE, 'mk' => $MK, 'tips' => (object)$TP, 'ix' => $IX];
  $json = json_encode($P, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP);
} catch (Throwable $e) {
  $t = date('Y-m-d'); $days = []; for ($i = -10; $i <= 4; $i++) $days[] = date('Y-m-d', strtotime("$t $i day"));
  $json = json_encode(['day' => ['today' => $t, 'days' => $days], 'iddsrc' => '', 'm' => [], 'f' => new stdClass, 'nm' => new stdClass, 'gs' => new stdClass, 'ha' => new stdClass, 'st' => new stdClass, 'stk' => new stdClass, 'stsrc' => new stdClass, 'live' => new stdClass, 'idd' => new stdClass, 'err' => 'Veritabanına bağlanılamadı']);
}
?>
/* ikiellioran · otomatik veri (data.php) */
(function (B) {
  if (typeof DAY == "undefined") return;
  Object.assign(DAY, B.day);
  DAY.today = B.day.today;
  if (B.iddsrc) IDDSRC = B.iddsrc;
  var nrm = function (s) {
    return (s || "").toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ")
      .filter(function (w) { return w.length > 2 && ["fc", "cf", "afc", "club", "calcio"].indexOf(w) < 0; });
  };
  var tok = function (p, q) { return p == q || (Math.min(p.length, q.length) >= 4 && (p.indexOf(q) == 0 || q.indexOf(p) == 0)); };
  var same = function (x, y) {
    if (x == y) return true;
    var a = nrm(x), b = nrm(y);
    if (!a.length || !b.length) return false;
    return a.some(function (p) { return b.some(function (q) { return tok(p, q); }); });
  };
  B.m.forEach(function (m) {
    var d = M.find(function (s) { return !s.auto && s.g == m.g && same(s.h, m.h) && same(s.a, m.a); }) ||
      /* Türkçe ad farkı (Kızılyıldız / Red Star…): aynı gün ve saatte bir takımı tutan maç */
      M.find(function (s) { return !s.auto && s.g == m.g && s.t == m.t && (same(s.h, m.h) || same(s.a, m.a)); });
    if (d) {
      /* elle hazırlanmış maçta eksik olan bölümleri otomatik veriden doldur (sekmeler tüm maçlarda aynı olsun) */
      if (B.f[m.id] && !F[d.id]) F[d.id] = B.f[m.id];
      if (B.nm[m.id] && !NM[d.id]) NM[d.id] = B.nm[m.id];
      if (B.gs[m.id] && !GS[d.id]) GS[d.id] = B.gs[m.id];
      /* oynanmamış lig maçlarında gol beklentisi otomatik (güncel) modelden gelsin */
      if (m.fm && m.g >= DAY.today && !(LIVE[d.id] && LIVE[d.id].st != "pre")) { d.lh = m.lh; d.la = m.la; d.fm = m.fm; d.notes = m.notes; }
      /* model seçimi: M1 ve M3 tahminleri (maç öncesi verilerle hesaplanmış) */
      if (m.m1) d.m1 = m.m1;
      if (m.m3) d.m3 = m.m3;
      if (B.lu[m.id]) { LU[d.id] = B.lu[m.id]; if (typeof LN != "undefined") delete LN[d.id]; }
      if (B.ab[m.id] && typeof AB != "undefined" && !AB[d.id] && !(typeof X != "undefined" && X[d.id])) AB[d.id] = B.ab[m.id];
      if (B.live[m.id] && (!LIVE[d.id] || LIVE[d.id].st != "post")) LIVE[d.id] = B.live[m.id];
      /* iddaa oranı varsa her zaman onu kullan (geçmiş maçta: maç başlamadan önce okunan son oran) */
      if (B.idd[m.id]) { IDD[d.id] = B.idd[m.id]; IDDS[d.id] = "iddaa"; }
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
    if (B.idd[m.id]) { IDD[m.id] = B.idd[m.id]; IDDS[m.id] = "iddaa"; }
  });
  /* Mackolik skorları: aynı gün, iki takım adı (ya da aynı saat + bir takım) tutan maça yazılır */
  (B.mk || []).forEach(function (r) {
    if (r.st == "pre") return;
    var d = M.find(function (s) { return s.g == r.d && same(s.h, r.h) && same(s.a, r.a); }) ||
      M.find(function (s) { return s.g == r.d && s.t == r.t && (same(s.h, r.h) || same(s.a, r.a)); });
    if (!d) return;
    var cur = LIVE[d.id];
    if (cur && cur.st == "post" && r.st != "post") return;
    var o = { s: r.s, st: r.st, src: "mk" };
    if (r.ht) o.ht = r.ht;
    if (r.min) o.min = r.min;
    if (cur && cur.ev) o.ev = cur.ev;
    if (cur && cur.c) o.c = cur.c;
    if (!cur || cur.st != "post" || cur.src == "mk") LIVE[d.id] = o;
  });
  /* iddaa oranı olmayan maçlar: bültenle aynı gün + iki takım adı (önce aynı saat), yoksa aynı gün ve saat + bir takım */
  if (B.ie && B.ie.length && typeof IDD != "undefined") {
    /* "Real", "City", "United" gibi ortak kelimeler tek başına eşleşme sayılmasın */
    var GEN = ["real", "city", "united", "sporting", "athletic", "atletico", "union", "olympique", "borussia", "manchester", "red", "saint", "san", "town", "rovers", "racing", "deportivo", "dynamo", "dinamo", "stade", "sport", "club", "spor"];
    same = function (x, y) {
      if (x == y) return true;
      var f = function (s) { var t = nrm(s), u = t.filter(function (w) { return GEN.indexOf(w) < 0; }); return u.length ? u : t; };
      var a = f(x), b = f(y);
      if (!a.length || !b.length) return false;
      return a.some(function (p) { return b.some(function (q) { return tok(p, q); }); });
    };
    M.forEach(function (s) {
      if (IDD[s.id] && IDDS[s.id] == "iddaa") return;
      var L = B.ie.filter(function (r) { return r[0] == s.g; });
      var r = L.find(function (r) { return r[1] == s.t && same(s.h, r[2]) && same(s.a, r[3]); }) ||
        L.find(function (r) { return same(s.h, r[2]) && same(s.a, r[3]); }) ||
        L.find(function (r) { return r[1] == s.t && (same(s.h, r[2]) || same(s.a, r[3])); });
      if (r && r[4]) { IDD[s.id] = r[4]; IDDS[s.id] = "iddaa"; }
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
  window.CAL = B.cal || null;
  window.BT10 = B.bt || null;
  window.TIPS = B.tips || {};
  window.IX = B.ix || [];
  if (B.err) console.warn("ikiellioran:", B.err);
})(<?= $json ?>);
