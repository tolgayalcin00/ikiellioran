/* ikiellioran · uygulama kodu. Veri: data.js (başlangıç verisi) + data.php (sunucunun güncel verisi). */
{
  const pf = (l, k) => {
    let r = Math.exp(-l);
    for (let i = 1; i <= k; i++) r *= l / i;
    return r;
  };

  /* ===== Eksiklere göre gol beklentisi =====
 Hücum: eksik oyuncunun takım golündeki payı = (gol + 0,5·asist) / takım lig golü. Yerine oynayan bunun yaklaşık yarısını telafi eder,
 bu yüzden takımın gol beklentisi payın %50'si kadar düşer (şüpheliler yarım sayılır, toplam düşüş en fazla %30).
 Savunma: düzenli oynayan (maçların ≥%60'ı) eksik defans rakibin gol beklentisini %6, kaleci %8 artırır; yarı düzenli olanlar yarısı kadar; maç sayısı bilinmiyorsa %3. Toplam artış en fazla %20. */
  /* ===== Model: tek model M3 (20 Aralık) =====
 Lig maçlarında sunucunun M3 tahmini ana değerdir; kupa/Avrupa maçlarında kendi tahmini kalır. Eksik etkisi sonra uygulanır. */
  try {
    localStorage.removeItem("model");
  } catch (e) {}
  function setModel() {
    M.forEach((m) => {
      if (!m._b) m._b = { lh: m.lh, la: m.la, fm: m.fm, notes: m.notes };
      const v = m.m3,
        b = v && v.lh ? v : m._b;
      m.lh = b.lh;
      m.la = b.la;
      /* sunucu M3'ün açıklamasını maçın kendisinde gönderir (21 Aralık) */
      m.fm = b.fm || m._b.fm;
      m.notes = b.notes || m._b.notes;
      m.mdl = v && v.lh ? "3" : "2";
      /* ilk yarı gol beklentisi: M3'te modelden, yoksa maç golünün ilk yarı payı (%44) */
      const r = v && v.ih ? [v.ih, v.ia] : [m.lh * 0.44, m.la * 0.44];
      m.ih = r[0];
      m.ia = r[1];
    });
    if (typeof EF != "undefined") for (const k in EF) delete EF[k];
    absAdj();
  }
  function absAdj() {
    if (typeof AB == "undefined") return;
    const ALLST = typeof ST != "undefined" ? Object.values(ST).flatMap((t) => t.rows || []) : [];
    const tinfo = (t) => {
      const H = typeof HA != "undefined" && HA[t];
      if (H) return { g: H.h[4] + H.a[4], n: H.h[0] + H.a[0] };
      const r = ALLST.find((r) => r[0] == t);
      if (r) return { g: r[5], n: r[1] };
      const x = typeof XG != "undefined" && XG[t];
      if (x) return { g: x.g, n: x.m };
      return null;
    };
    const POS = { G: "Kaleci", D: "Defans", M: "Orta saha", W: "Kanat", F: "Forvet" };
    M.forEach((m) => {
      const A = AB[m.id];
      if (!A || (typeof EF != "undefined" && EF[m.id])) return;
      const b = [m.lh, m.la],
        E = [];
      let atk = { h: 1, a: 1 },
        def = { h: 0, a: 0 };
      ["h", "a"].forEach((sd) => {
        const team = sd == "h" ? m.h : m.a,
          ti = tinfo(team),
          L = A[sd] || [];
        let loss = 0,
          dl = 0;
        const at = [],
          dt = [];
        L.forEach((p) => {
          const [nm, pos, st, g, as, ap] = p,
            w = st == "Şüpheli" ? 0.5 : 1;
          if (ti && ti.g > 0 && (g || as)) {
            const sh = Math.min((g + 0.5 * as) / ti.g, 0.6);
            const l = 0.5 * sh * w;
            if (l >= 0.005) {
              loss += l;
              at.push(`${nm} (${g} gol${as ? ", " + as + " asist" : ""}${w < 1 ? ", şüpheli" : ""})`);
            }
          }
          if (pos == "D" || pos == "G") {
            const reg = ap === "" ? 0.5 : ti && ti.n ? ap / ti.n : 0;
            const base = pos == "G" ? 0.08 : 0.06;
            const k = ap === "" ? 0.5 : reg >= 0.6 ? 1 : reg >= 0.3 ? 0.5 : 0;
            if (k) {
              dl += base * k * w;
              dt.push(nm + (w < 1 ? " (şüpheli)" : ""));
            }
          }
        });
        loss = Math.min(loss, 0.3);
        dl = Math.min(dl, 0.2);
        atk[sd] = 1 - loss;
        def[sd] = dl;
        if (at.length)
          E.push([
            sd,
            0,
            `Hücum: ${at.join(", ")} yok. Takımın lig gollerindeki payları (asist yarım sayıldı) %${Math.round((loss / 0.5) * 100)}; yedeklerin yarısını telafi edeceği varsayımıyla gol beklentisi %${Math.round(loss * 100)} düştü.`,
            "atk",
          ]);
        if (dt.length)
          E.push([
            sd == "h" ? "a" : "h",
            0,
            `Savunma: ${team} tarafında ${dt.join(", ")} yok; rakibin gol beklentisi %${Math.round(dl * 100)} arttı.`,
            "def",
          ]);
      });
      const nh = +(m.lh * atk.h * (1 + def.a)).toFixed(2),
        na = +(m.la * atk.a * (1 + def.h)).toFixed(2);
      E.forEach((e) => {
        const s = e[0];
        e[1] =
          e[3] == "atk"
            ? +(-b[s == "h" ? 0 : 1] * (1 - atk[s])).toFixed(2)
            : +((s == "h" ? m.lh * atk.h : m.la * atk.a) * (s == "h" ? def.a : def.h)).toFixed(2);
        e.length = 3;
      });
      if (typeof X != "undefined" && !X[m.id]) {
        const ti = { h: tinfo(m.h), a: tinfo(m.a) };
        X[m.id] = {
          h: (A.h || []).map((p) => [
            p[0],
            POS[p[1]] || p[1],
            p[2],
            [p[3] || p[4] ? `${p[3]} gol${p[4] ? ", " + p[4] + " asist" : ""}` : "", p[6]].filter(Boolean).join(" · "),
            p[5] === "" ? "" : p[5] + " maç",
            (p[3] + 0.5 * p[4]) / ((ti.h && ti.h.g) || 99) >= 0.15 ||
            ((p[1] == "D" || p[1] == "G") && ti.h && p[5] !== "" && p[5] / ti.h.n >= 0.6)
              ? 1
              : 0,
          ]),
          a: (A.a || []).map((p) => [
            p[0],
            POS[p[1]] || p[1],
            p[2],
            [p[3] || p[4] ? `${p[3]} gol${p[4] ? ", " + p[4] + " asist" : ""}` : "", p[6]].filter(Boolean).join(" · "),
            p[5] === "" ? "" : p[5] + " maç",
            (p[3] + 0.5 * p[4]) / ((ti.a && ti.a.g) || 99) >= 0.15 ||
            ((p[1] == "D" || p[1] == "G") && ti.a && p[5] !== "" && p[5] / ti.a.n >= 0.6)
              ? 1
              : 0,
          ]),
        };
      }
      if (nh == b[0] && na == b[1]) return;
      if (typeof EF != "undefined" && E.length) {
        EF[m.id] = { b, e: E };
      }
      m.lh = nh;
      m.la = na;
      m.ih *= atk.h * (1 + def.a);
      m.ia *= atk.a * (1 + def.h);
    });
  }
  setModel();
  function calc(lh, la) {
    let h = 0,
      d = 0,
      a = 0,
      o = { 1.5: 0, 2.5: 0, 3.5: 0 };
    const sc = [];
    for (let i = 0; i < 11; i++)
      for (let j = 0; j < 11; j++) {
        const p = pf(lh, i) * pf(la, j);
        if (i > j) h += p;
        else if (i == j) d += p;
        else a += p;
        for (const t in o) if (i + j > t) o[t] += p;
        if (i < 6 && j < 6) sc.push([p, i + "-" + j]);
      }
    sc.sort((x, y) => y[0] - x[0]);
    return { h, d, a, o, btts: (1 - Math.exp(-lh)) * (1 - Math.exp(-la)), sc: sc.slice(0, 5) };
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pc = (x) => "%" + Math.round(x * 100);
  const fo = (p) => (p > 0.005 ? (1 / p).toFixed(2) : "—");
  const f1 = (x) => x.toFixed(1).replace(".", ",");
  const ini = (n) => {
    const w = n.trim().split(/\s+/);
    return (
      w.length > 1
        ? w
            .slice(0, 2)
            .map((x) => x[0])
            .join("")
        : n.slice(0, 3)
    ).toUpperCase();
  };
  const comp = (m) => m.c.split(" · ")[0];
  const GN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"],
    GK = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"],
    AY = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const dP = (k) => {
    const [y, mo, d] = k.split("-").map(Number);
    const D = new Date(Date.UTC(y, mo - 1, d));
    return { w: D.getUTCDay(), d, mo: mo - 1 };
  };
  const dayLong = (k) => {
      const p = dP(k);
      return `${GN[p.w]}, ${p.d} ${AY[p.mo]}`;
    },
    dayShort = (k) => {
      const p = dP(k);
      return `${GK[p.w]} ${p.d} ${AY[p.mo].slice(0, 3)}`;
    };
  /* Türkiye saatine göre bugün: gece 00:00'da (TSİ) değişir; veri eski olsa bile takvim doğru günü gösterir */
  const trDate = () => {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(
        new Date(),
      );
    } catch (e) {
      const d = new Date(Date.now() + 3 * 36e5);
      return d.toISOString().slice(0, 10);
    }
  };
  const addDay = (k, n) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  };
  (function () {
    const t = trDate();
    DAY.today = t;
    const ds = DAY.days || [];
    if (ds.length && !ds.includes(t) && t > ds[0] && t < ds[ds.length - 1]) (ds.push(t), ds.sort());
  })();
  const yday = () => addDay(DAY.today, -1);
  let day = (DAY.days || [DAY.today]).find((k) => M.some((m) => m.g == k && k >= DAY.today)) || DAY.today;
  const LGO = [
    "Türkiye Süper Lig",
    "UEFA Şampiyonlar Ligi",
    "UEFA Avrupa Ligi",
    "UEFA Konferans Ligi",
    "İspanya Kral Kupası",
    "Türkiye Kupası",
    "İngiltere FA Cup",
    "İngiltere Lig Kupası",
    "İtalya Kupası",
    "Almanya Kupası",
    "Fransa Kupası",
    "Portekiz Kupası",
    "İspanya Süper Kupası",
    "İtalya Süper Kupası",
    "Almanya Süper Kupası",
    "Fransa Süper Kupası",
    "İngiltere Community Shield",
    "Portekiz Lig Kupası",
    "Hollanda Kupası",
    "Belçika Kupası",
    "İskoçya Kupası",
    "İskoçya Lig Kupası",
    "Avusturya Kupası",
    "Yunanistan Kupası",
    "Danimarka Kupası",
    "Norveç Kupası",
    "İsveç Kupası",
    "Rusya Kupası",
    "ABD Açık Kupası",
    "İngiltere Premier Lig",
    "İspanya LaLiga",
    "İtalya Serie A",
    "Almanya Bundesliga",
    "Portekiz Liga",
    "Danimarka Superliga",
    "Fransa Ligue 1",
    "Türkiye 1. Lig",
    "ABD MLS",
    "Danimarka 1. Division",
    "Norveç 1. Divisjon",
    "İngiltere Championship",
    "İspanya LaLiga 2",
    "İtalya Serie B",
    "Almanya 2. Bundesliga",
    "Fransa Ligue 2",
    "Portekiz Liga 2",
    "Hollanda Eredivisie",
    "Belçika Pro Lig",
    "İskoçya Premiership",
    "Avusturya Bundesliga",
    "Yunanistan Süper Lig",
    "Rusya Premier Lig",
    "İngiltere League One",
    "İngiltere League Two",
    "Hollanda Eerste Divisie",
    "İskoçya Championship",
    "Suudi Arabistan Pro Lig",
    "Avustralya A-League",
    "Meksika Liga MX",
    "Arjantin Liga Profesional",
    "Brezilya Serie A",
    "İsveç Allsvenskan",
    "Japonya J.League",
    "Çin Süper Lig",
  ];
  const trk = (m) => (/Trabzonspor|Fenerbahçe|Galatasaray|Beşiktaş|Başakşehir|Samsunspor/.test(m.h + " " + m.a) ? 1 : 0);
  const lgi = (m) => {
    const i = LGO.indexOf(comp(m));
    return i < 0 ? -1 : i;
  };
  const tcol = (n, i) => TC[n] || (i ? ["#e4572e", "#ffffff"] : ["#1240e0", "#ffffff"]);
  /* takım logosu (26 Aralık): ESPN'in görsel adresinden; LOGO ad → ESPN takım numarası (data.php). Logo yoksa ya da açılmazsa takım renginde nokta / baş harfler kalır */
  const lgSrc = (n, px) => {
    const id = (window.LOGO || {})[n];
    return id ? `<img src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/${+id}.png&amp;w=${px}&amp;h=${px}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : "";
  };
  const tlg = (n) => {
    const g = lgSrc(n, 48);
    return `<i class="tlg${g ? " lgo" : ""}" aria-hidden="true"${TC[n] ? ` style="--tk:${TC[n][0]}"` : ""}>${g}</i>`;
  };
  const clg = (n) => {
    const g = lgSrc(n, 128);
    return `<i${g ? ' class="lgo"' : ""}>${g}<span>${esc(ini(n))}</span></i>`;
  };
  document.addEventListener(
    "error",
    (e) => {
      const p = e.target.tagName == "IMG" && e.target.closest(".lgo");
      if (p) p.classList.remove("lgo"), e.target.remove();
    },
    true,
  );
  const txt = (c) => {
    const h = c.replace("#", "");
    const r = parseInt(h.slice(0, 2), 16),
      g = parseInt(h.slice(2, 4), 16),
      b = parseInt(h.slice(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#0c0c0e" : "#ffffff";
  };
  /* Tema düğmesi: karanlık modda güneş (aydınlığa geç), aydınlık modda ay (karanlığa geç); geçiş CSS ile döner */
  const THEME_ICONS =
    '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4l1.6 1.6M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6"/></svg><svg class="moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.2 14.6A8.6 8.6 0 0 1 9.4 3.8a.6.6 0 0 0-.8-.7A9.4 9.4 0 1 0 20.9 15.4a.6.6 0 0 0-.7-.8z"/></svg>';
  function setBulb() {
    const b = document.getElementById("bulb"),
      d = document.documentElement.classList.contains("dark");
    if (!b.querySelector(".sun")) b.innerHTML = THEME_ICONS;
    b.setAttribute("aria-pressed", d ? "false" : "true");
    b.title = d ? "Aydınlık moda geç" : "Karanlık moda geç";
  }
  document.getElementById("bulb").onclick = () => {
    const h = document.documentElement,
      d = !h.classList.contains("dark");
    h.classList.toggle("dark", d);
    try {
      localStorage.setItem("ma-theme", d ? "dark" : "light");
    } catch (e) {}
    setBulb();
  };
  setBulb();
  let SHOWH = false;
  const hintBtn = () => "";
  /* ===== Trendler sayfası ===== */
  let TRL = "",
    TRM = "o25",
    TRV = "all";
  const TRMS = [
    ["o25", "2,5 Üst", 4, 1],
    ["o15", "1,5 Üst", 3, 1],
    ["o35", "3,5 Üst", 5, 1],
    ["kg", "KG Var", 6, 1],
    ["iy", "İY gol", 7, 1],
    ["avg", "Maç başı gol", 2, 0],
    ["cs", "Gol yemedi", 8, 1],
    ["fts", "Gol atamadı", 9, 1],
  ];
  const TRVS = [
    ["all", "Tüm maçlar"],
    ["l6", "Son 6 maç"],
    ["home", "İç saha"],
    ["away", "Deplasman"],
  ];
  const nextOf = (t) =>
    M.filter((m) => (m.g || DAY.today) >= DAY.today && (m.h == t || m.a == t) && !(stOf(m) && stOf(m).st == "post")).sort((a, b) => (a.g + a.t).localeCompare(b.g + b.t))[0];
  /* Günün kuponu: ayrı sayfa (bültende gösterilmez), üst menüdeki "Kupon" düğmesiyle açılır */
  
  /* Beklenen gol listesi (20 Aralık): 5 günün maçları M3'ün beklenen golüne göre */
  function xgPage() {
    const days = (DAY.days || [DAY.today]).filter((d) => d >= DAY.today);
    if (!LB.xg) LB.xg = { f: { d: DAY.today }, s: "gol", d: -1 };
    const bar = lbar(
        "xg",
        [
          { k: "d", l: "Gün", o: [["", "Bugün ve sonrası"], ...days.map((d) => [d, dayShort(d)])] },
          { k: "lg", l: "Lig", o: ligOpts(M, comp) },
          { k: "st", l: "Durum", o: [["", "Tümü"], ["pre", "Başlamadı"], ["in", "Oynanıyor"], ["post", "Bitti"]] },
        ],
        LBS.xg,
      ),
      st = lbs("xg");
    let L = M.filter((m) => m.lh != null && m.la != null && !m.custom && days.includes(m.g || DAY.today));
    if (st.f.d) L = L.filter((m) => (m.g || DAY.today) == st.f.d);
    if (st.f.lg) L = L.filter((m) => comp(m) == st.f.lg);
    if (st.f.st) L = L.filter((m) => stK(m) == st.f.st);
    L = lbSort(L, (m) => (st.s == "t" ? (m.g || "") + (m.t || "") : st.s == "h" ? m.lh : st.s == "a" ? m.la : st.s == "u25" ? u25(m) : m.lh + m.la), st.d);
    const mx = Math.max(4, ...L.map((m) => m.lh + m.la));
    app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Beklenen gol listesi</h1><p class="sint">Önümüzdeki günlerin maçları, modelin beklediği toplam gole göre. Sayılar maçta atılması beklenen ortalama gol sayısıdır; ev sahibi ve deplasmanın payı altında yazar.</p>${lbN(bar, L.length, "maç")}
<ol class="xgl">${L.map((m, i) => {
      const s = stOf(m),
        sc = s && s.s && s.st != "pre" ? `${s.s[0]}-${s.s[1]}` : "",
        tot = m.lh + m.la;
      return `<li><button type="button" class="xgr" data-id="${m.id}" style="--c1:${barCol(m)}"><span class="xgn num">${i + 1}</span><span class="xgm"><small>${esc(dayShort(m.g || DAY.today))} ${esc(m.t || "")} · ${esc(comp(m))}${sc ? ` · <em>${sc}</em>` : ""}</small><b>${tlg(m.h)}${esc(m.h)} – ${tlg(m.a)}${esc(m.a)}</b><i class="xgb"><i style="width:${Math.round((tot / mx) * 100)}%"></i></i></span><span class="xgv"><b class="num">${f1(tot)}</b><small class="num">${f1(m.lh)} – ${f1(m.la)}</small><small class="num">2,5 Üst ${pc(u25(m))}</small></span></button></li>`;
    }).join("")}</ol>${L.length ? "" : '<p class="emptyp">Bu filtreye uyan maç yok.</p>'}${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    app.querySelectorAll(".xgr[data-id]").forEach((b) => (b.onclick = () => go("mac-" + b.dataset.id)));
    lbWire(app, LBS, xgPage);
  }
  /* Kart sayfası (25 Aralık): çok kart çıkma ihtimali en yüksek maçlar üstte. Oranı açılmış kart bahisleri ana sayfada da gösterilir (29 Aralık, kartSig);
     liste sayfa açılınca istenir ve 5 dakikada bir yenilenir. */
  let KRL = null,
    KRLt = 0;
  /* biten maçın kart puanı (sarı 1, kırmızı 2): sunucunun kesin sayısı; o gelene kadar maç olaylarından sayılır, olayda kart yoksa bilinmiyor */
  function kartSay(x, m) {
    if (x.s != null) return x.s;
    const s = m && stOf(m);
    if (!s || s.st != "post") return null;
    return (s.ev || []).reduce((t, e) => t + (e.k == "y" ? 1 : e.k == "r" ? 2 : 0), 0) || null;
  }
  function kartPage() {
    const head = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Kart listesi</h1><p class="sint">Önümüzdeki günlerin maçları, çok kart çıkma ihtimaline göre. Sarı kart 1, kırmızı kart 2 sayılır.</p>`,
      msg = (t) => {
        app.innerHTML = `${head}<p class="emptyp">${t}</p>${footHTML()}</div>`;
        document.getElementById("bk").onclick = () => goBack();
      };
    if (!KRL || Date.now() - KRLt > 3e5) {
      if (!KRL) msg("Maçlar yükleniyor…");
      KRLt = Date.now();
      fetch("api.php?a=kart")
        .then((r) => r.json())
        .then((j) => {
          if (!Array.isArray(j.l)) throw 0;
          KRL = j.l;
          if (view == "kart") kartPage();
        })
        .catch(() => {
          KRLt = 0;
          if (view == "kart" && !KRL) msg("Kart listesi yüklenemedi. Biraz sonra yeniden dene.");
        });
      if (!KRL) return;
    }
    const days = [...new Set(KRL.map((x) => x.g))].sort();
    if (!LB.kart) LB.kart = { f: { d: days[0] || "" }, s: "4.5", d: -1 };
    const bar = lbar(
        "kart",
        [
          { k: "d", l: "Gün", o: [["", "Bugün ve sonrası"], ...days.map((d) => [d, dayShort(d)])] },
          { k: "lg", l: "Lig", o: ligOpts(KRL, (x) => x.c) },
        ],
        LBS.kart,
      ),
      st = lbs("kart"),
      ln = /^\d/.test(st.s) ? st.s : "4.5",
      nl = (l) => l.replace(".", ",");
    let L = KRL.filter((x) => (!st.f.d || x.g == st.f.d) && (!st.f.lg || x.c == st.f.lg));
    L = lbSort(L, (x) => (st.s == "t" ? x.g + x.t : st.s == "m" ? x.m : x.u[st.s] || 0), st.d);
    app.innerHTML = `${head}${lbN(bar, L.length, "maç")}
<ol class="xgl">${L.map((x, i) => {
      const m = M.find((z) => z.id == x.id),
        p = x.u[ln] || 0,
        n = kartSay(x, m),
        /* 26 Aralık: sonuç, satırda yazan kart çizgisine göre; önceden çubuk maçın gol tercihinin sonucunu gösteriyordu */
        r = n == null ? null : n > +ln ? "W" : "L";
      return `<li><button type="button" class="xgr"${m ? ` data-id="${esc(x.id)}"` : ""} style="--c1:${m ? barCol(m, r) : r ? BARC[r] : BARC.pre}"><span class="xgn num">${i + 1}</span><span class="xgm"><small>${esc(dayShort(x.g))} ${esc(x.t)} · ${esc(x.c)}</small><b>${tlg(x.h)}${esc(x.h)} – ${tlg(x.a)}${esc(x.a)}</b><small>${x.r ? `Hakem ${esc(x.r[0])}${x.r[1] ? ` · ort. ${f1(x.r[2])}` : ""}` : "Hakem henüz belli değil"}</small><i class="xgb"><i style="width:${Math.round(p * 100)}%"></i></i></span><span class="xgv"><b class="num">${pc(p)}</b><small class="num">${nl(ln)} Üst${x.o[ln] ? ` · ${oddf(x.o[ln])}` : ""}</small><small class="num">${r ? `<em class="${r == "W" ? "vgood" : "vbad"}">${n} kart, ${r == "W" ? "tuttu" : "tutmadı"}</em>` : `beklenen ${f1(x.m)}`}</small></span></button></li>`;
    }).join("")}</ol>${L.length ? `<p class="hint">Yüzde, maçtaki toplam kart puanının seçilen çizgiyi geçme olasılığıdır; yanında varsa oranı yazar. Tahmin takımların ve belliyse hakemin kart ortalamasından hesaplanır. Hakemin yanındaki sayı, bu ve geçen sezon yönettiği maçların kart puanı ortalamasıdır. Liste en çok 3 gün sonrasını kapsar.</p>` : '<p class="emptyp">Bu filtreye uyan maç yok.</p>'}${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    app.querySelectorAll(".xgr[data-id]").forEach((b) => (b.onclick = () => go("mac-" + b.dataset.id, false, "kart")));
    lbWire(app, LBS, kartPage);
  }
  /* Seriler sayfası (20 Aralık): önümüzdeki maçlardaki takımların süren serileri.
     "Bahse yarayan" bölümünde iki takımın aynı yöndeki serileri (2,5 Üst, KG Var/Yok) toplanır ve modelin olasılığıyla yan yana konur. */
  const SRK = { "2,5 Üst": "Üst 2.5", "KG Var": "KG Var", "KG Yok": "KG Yok" };
  /* Editör tercihleri sayfası (20 Aralık) */
  function tipsPage() {
    const T = typeof TIPS != "undefined" ? TIPS : {};
    const TP = (m, k) => (/^(Üst|Alt) \d/.test(k) ? pOf(goalPred(m), k) : k == "KG Var" ? kgP(m) : k == "KG Yok" ? 1 - kgP(m) : /^(1|X|2|1X|X2|12)$/.test(k) && m.lh > 0 && m.la > 0 ? sideP(m)[k] : null);
    const L = Object.entries(T)
      .map(([id, t]) => {
        const m = M.find((x) => x.id == id);
        if (!m || !t.k) return null;
        const r = evalBet(t.k, stOf(m));
        return { m, t, r, p: TP(m, t.k) ?? null, o: iddO(m, t.k) };
      })
      .filter(Boolean);
    const done = L.filter((x) => x.r == "W" || x.r == "L"),
      won = done.filter((x) => x.r == "W").length;
    /* 24 Aralık: filtre yok; ana sayfadaki gibi tıklanınca sıralayan başlıklar; varsayılan olasılık.
       26 Aralık: liste günlük. Bugünün önerileri maç bitince de yerinde kalır (Kazandı / Kaybetti); gün değişince Sonuçlanan'a geçer */
    const gunOf = (x) => x.m.g || DAY.today,
      son = done.filter((x) => gunOf(x) < DAY.today),
      gunL = L.filter((x) => !son.includes(x)),
      /* bugün, sonra ileri günler, en sonda sonucu gelmemiş eski günler */
      gunler = [...new Set([DAY.today, ...gunL.map(gunOf)])].sort((a, b) => (a < DAY.today) - (b < DAY.today) || (a < b ? -1 : 1));
    const row = ({ m, t, r, p, o }, tar) => {
      const s = stOf(m),
        sc = s && s.s && s.st != "pre" ? s.s : null,
        tm = (n, i) => `<b>${tlg(n)}<span>${esc(n)}</span>${sc ? `<em>${sc[i]}</em>` : ""}</b>`;
      return `<li class="sgr${r ? " b" + r : ""}"><button type="button" class="srw" data-id="${m.id}"${SIDEK.has(t.k) ? ' data-oz="taraf"' : ' data-oz="gol"'} style="--c1:${barCol(m, r == "W" || r == "L" ? r : null)}" aria-label="${esc(tipName(t.k))}, ${esc(m.h)} – ${esc(m.a)}${r ? ", " + BST[r][0] : ""} analizini aç"><span class="stm">${tar ? `<small>${esc(dayShort(m.g || DAY.today).replace(/^\S+ (?=\d)/, ""))}</small>` : ""}${esc(m.t || "")}</span><span class="sk">${esc(tipName(t.k))}</span><span class="sm" title="${esc(comp(m))}">${tm(m.h, 0)}${tm(m.a, 1)}</span><span class="sp num">${p != null ? pc(p) : "—"}${r == "W" || r == "L" ? `<em class="tso">${r == "W" ? "Kazandı" : "Kaybetti"}</em>` : ""}</span><span class="so num">${sgKup(m, t.k, o, hareket(m, t.k))}</span>${t.n ? `<span class="snt">${esc(t.n)}</span>` : ""}</button>${bfavBtn(m.id, t.k)}</li>`;
    };
    const box = (id, h, X, tar) => {
      if (!X.length) return id == "tip" ? `<section class="bnk tipb"><div class="bnh"><h2>${h}</h2></div><p class="hint">Bugün için öneri yok.</p></section>` : "";
      const st = sgState(id),
        O = X.filter((x) => x.o > 1.001); /* oranı olmayan öneri ortalamaya girmez */
      return `<section class="bnk tipb"><div class="bnh"><h2>${h}</h2><span>${X.length} öneri${O.length ? ` · ort. oran <b class="num">${oddf(O.reduce((t, x) => t + x.o, 0) / O.length)}</b>` : ""}</span></div>${sgHead(st, id, tar && "Tarih")}<ol class="sgo2">${sgSort(X, st, (x) => ({ m: x.m, p: x.p, o: x.o, t: (x.m.g || DAY.today) + (x.m.t || "") })).map((x) => row(x, tar)).join("")}</ol></section>`;
    };
    app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Editör tercihleri</h1><p class="sint">Editörün seçtiği maçlar ve tercihleri. Üstte bugünün önerileri, altta önceki günlerin sonuçları.</p>
<div class="agrid">${[[L.length, "öneri"], [done.length ? won + "/" + done.length : "—", "tutan"], [done.length ? "%" + Math.round((won / done.length) * 100) : "—", "isabet"]].map(([v, l]) => `<div class="pt"><b class="num">${v}</b><span>${l}</span></div>`).join("")}</div>
${L.length ? gunler.map((g) => box(g == DAY.today ? "tip" : "tip" + g, esc(dayLong(g).split(", ")[1]), gunL.filter((x) => gunOf(x) == g))).join("") + box("tipf", "Sonuçlanan", son, 1) : '<p class="emptyp">Henüz editör önerisi yok.</p>'}${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    wireRows(app);
    lbWire(app, null, tipsPage);
  }
  /* 27 Aralık: Bugün = bugün başlayacak maçlar, Genel = bugün ve sonraki günlerin hepsi. Seçim yapılmadıysa bugün maç varsa Bugün açılır */
  let SRG = "",
    SRT = {};
  function seriPage() {
    const days = (DAY.days || [DAY.today]).filter((d) => d >= DAY.today);
    const AL = M.filter((m) => !m.custom && F[m.id] && (F[m.id].h || F[m.id].a) && days.includes(m.g || DAY.today) && stK(m) == "pre");
    const BL = AL.filter((m) => (m.g || DAY.today) == DAY.today),
      gun = SRG || (BL.length ? "bugun" : "genel"),
      /* tarih sırası: aynı takımın iki maçı varsa serisi en yakın maçıyla yazılır */
      ML = gun == "bugun" ? BL : lbSort(AL, (m) => (m.g || DAY.today) + (m.t || ""), 1);
    /* 1) bahse yarayan: maç başına seçenek */
    const pm = (m, k) => {
      const G = goalPred(m);
      return k == "Üst 2.5" ? G.o25 : k == "KG Var" ? kgP(m) : 1 - kgP(m);
    };
    let B = [];
    ML.forEach((m) => {
      const H = liveStreaks(F[m.id].h || []),
        A = liveStreaks(F[m.id].a || []);
      Object.keys(SRK).forEach((n) => {
        const h = (H.find((x) => x.n == n) || {}).k || 0,
          a = (A.find((x) => x.n == n) || {}).k || 0;
        if (h >= 2 && a >= 2) B.push({ m, n, h, a, sum: h + a, min: Math.min(h, a), p: pm(m, SRK[n]), o: iddO(m, SRK[n]) });
      });
    });
    B = lbSort(B, (x) => x.sum, -1);
    /* 2) en uzun seriler: takım başına */
    let T = [];
    ML.forEach((m) =>
      [
        [m.h, F[m.id].h, m.a, "iç saha"],
        [m.a, F[m.id].a, m.h, "deplasman"],
      ].forEach(([t, L, op, ven]) => liveStreaks(L || []).forEach((x) => x.k >= 3 && T.push({ m, t, op, ven, n: x.n, k: x.k, c: x.c, all: x.k >= (L || []).length }))),
    );
    const gor = new Set();
    T = T.filter((x) => !gor.has(x.t + "~" + x.n) && gor.add(x.t + "~" + x.n));
    T = lbSort(T, (x) => x.k, -1);
    const bos = (t) => `<p class="emptyp">${gun == "bugun" && !BL.length ? "Bugün başlayacak maç kalmadı." : t}</p>`,
      kes = (L, k, n) => (SRT[k] ? L : L.slice(0, n)),
      dahaB = (L, k, n) => (!SRT[k] && L.length > n ? `<button type="button" class="atgl srda" data-srt="${k}">Tümünü göster (${L.length})</button>` : "");
    const when = (m) => `${esc(dayShort(m.g || DAY.today))} ${esc(m.t || "")} · ${esc(comp(m))}`;
    app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Seriler</h1>
<div class="seg srsg" role="group" aria-label="Hangi maçların serileri">${[["bugun", "Bugün"], ["genel", "Genel"]].map(([k, n]) => `<button type="button" data-srg="${k}" aria-pressed="${gun == k}">${n}</button>`).join("")}</div>
<section class="bnk srbx"><div class="bnh"><h2>Bahse yarayan seriler</h2><span>${B.length ? B.length + " maç · " : ""}iki takım da aynı yönde</span></div>
${B.length ? `<ol class="srl">${kes(B, "b", 60).map((x) => `<li><button type="button" class="srr" data-id="${x.m.id}"><span class="srm"><small>${when(x.m)}</small><b>${tlg(x.m.h)}${esc(x.m.h)} – ${tlg(x.m.a)}${esc(x.m.a)}</b><span class="srk"><em>${esc(x.n)}</em> ${esc(x.m.h)} <b class="num">${x.h}</b> · ${esc(x.m.a)} <b class="num">${x.a}</b> maçtır</span></span><span class="srv"><b class="num">${x.sum}</b><small>toplam</small><small class="num ${x.p >= 0.6 ? "vgood" : x.p < 0.45 ? "vbad" : ""}">model ${pc(x.p)}</small>${x.o ? `<small class="num">oran ${oddf(x.o)}</small>` : ""}</span></button></li>`).join("")}</ol>${dahaB(B, "b", 60)}` : bos("Şu an böyle bir maç yok.")}</section>
<section class="bnk srbx"><div class="bnh"><h2>En uzun seriler</h2><span>${T.length ? T.length + " seri · " : ""}en az 3 maçtır süren</span></div>
${T.length ? `<ol class="srl">${kes(T, "t", 80).map((x) => `<li><button type="button" class="srr sr-${x.c}" data-id="${x.m.id}"><span class="srn num">${x.k}</span><span class="srm"><small>${when(x.m)}</small><b>${tlg(x.t)}${esc(x.t)} <em>${esc(x.n)}</em></b><span class="srk">${x.all ? "son " + x.k + " maçın hepsi" : x.k + " maçtır"} · sıradaki: ${esc(x.op)} (${x.ven})</span></span></button></li>`).join("")}</ol>${dahaB(T, "t", 80)}` : bos("Şu an böyle bir seri yok.")}</section>${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    app.querySelectorAll(".srr[data-id]").forEach((b) => (b.onclick = () => go("mac-" + b.dataset.id)));
    app.querySelectorAll("[data-srg]").forEach(
      (b) =>
        (b.onclick = () => {
          SRG = b.dataset.srg;
          SRT = {};
          seriPage();
          app.querySelector(`[data-srg="${SRG}"]`).focus({ preventScroll: true });
        }),
    );
    app.querySelectorAll("[data-srt]").forEach(
      (b) =>
        (b.onclick = () => {
          SRT[b.dataset.srt] = 1;
          seriPage();
        }),
    );
  }
  function trendPage() {
    /* 21 Aralık: trend verisi yalnızca bu sayfa açılınca yüklenir */
    if (!window.TRD_OK && !(typeof TRD != "undefined" && Object.keys(TRD).length)) {
      app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Trendler</h1><p class="emptyp">Yükleniyor…</p></div>`;
      document.getElementById("bk").onclick = () => goBack();
      fetch("data.php?tr=1")
        .then((r) => r.json())
        .then((j) => (window.TRD = j))
        .catch(() => {})
        .then(() => {
          window.TRD_OK = true;
          if (view == "trend") trendPage();
        });
      return;
    }
    const T = typeof TRD != "undefined" ? TRD : {},
      ks = Object.keys(T).filter((k) => k != "__all");
    const head = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Trendler</h1>`;
    if (!ks.length) {
      app.innerHTML = head + `<p class="emptyp">Trend verisi henüz yok; sunucudaki ilk güncellemeden sonra görünür.</p>${footHTML()}</div>`;
      document.getElementById("bk").onclick = () => goBack();
      return;
    }
    /* 20 Aralık: "Tümü" — bütün liglerin takımları tek listede */
    if (ks.length > 1 && !T.__all) {
      const A = { n: "Tüm ligler" };
      ks.forEach((k) =>
        Object.entries(T[k]).forEach(([v, L]) => {
          if (!Array.isArray(L)) return;
          (A[v] = A[v] || []).push(...L.map((r) => Object.assign(r.slice(), { lg: T[k].n })));
        }),
      );
      T.__all = A;
    }
    /* 21 Aralık: ortak filtre/sırala çubuğu; ölçü = sıralama ölçütü */
    if (!LB.trd) LB.trd = { f: { lg: ks.includes("tur") ? "tur" : "" }, s: "o25", d: -1 };
    /* 26 Aralık: "Gün" seçilince o günün maçları, iki takımın eğilimiyle birlikte listelenir */
    const TA = T.__all || T[ks[0]],
      hasT = new Set((TA.all || []).map((r) => r[0])),
      DML = M.filter((m) => !m.custom && (m.g || DAY.today) >= DAY.today && (hasT.has(m.h) || hasT.has(m.a))),
      days = [...new Set(DML.map((m) => m.g || DAY.today))].sort(),
      tf = LB.trd.f || (LB.trd.f = {});
    if (tf.d && !days.includes(tf.d)) tf.d = "";
    if (LB.trd.pd === undefined) LB.trd.pd = !!tf.d; /* kayıtlı seçimle açılış: sıfırlama yok */
    if (!!tf.d != !!LB.trd.pd) {
      /* güne geçince bütün ligler; saha seçenekleri iki görünümde farklı olduğu için sıfırlanır */
      if (tf.d) tf.lg = "";
      if (tf.v != "l6") tf.v = "";
      LB.trd.pd = !!tf.d;
    }
    const VS = tf.d ? [["all", "Tüm maçlar"], ["l6", "Son 6 maç"], ["own", "Sahasına göre"]] : TRVS;
    let bar = lbar(
        "trd",
        [
          { k: "d", l: "Gün", o: [["", "Tüm takımlar"], ...days.map((d) => [d, d == DAY.today ? "Bugün" : dayShort(d)])] },
          { k: "lg", l: "Lig", o: [["", "Tüm ligler"], ...ks.map((k) => [k, T[k].n])] },
          { k: "v", l: "Maçlar", o: [["", "Tüm maçlar"], ...VS.slice(1)] },
        ],
        TRMS.map((x) => [x[0], x[1], -1]),
      );
    const ts = lbs("trd");
    /* 26 Aralık: kapalıyken tek satır (görünüm düğmeleri + Filtrele); sıralama ve filtreler tıklayınca açılır */
    const d2 = ts.f.d || days[0],
      vw = days.length ? [["", "Takımlar"], [d2, d2 == DAY.today ? "Bugün" : dayShort(d2)]] : [];
    bar = bar
      .replace('class="lbar', 'class="lbar lbk')
      .replace('<div class="lbh">', (x) => `${x}<div class="lbc" role="group" aria-label="Görünüm">${vw.map(([v, l]) => `<button type="button" data-lbc="d" data-v="${v}" aria-pressed="${(ts.f.d || "") == v}">${esc(l)}</button>`).join("")}</div>`);
    TRL = ts.f.lg || (ks.length > 1 ? "__all" : ks[0]);
    TRM = ts.s;
    TRV = ts.f.v || "all";
    window.TRD_ASC = ts.d > 0;
    const Mx = TRMS.find((x) => x[0] == TRM) || TRMS[0],
      L = T[TRL],
      rows = (L[TRV] || []).filter((r) => r[Mx[2]] != null).sort((a, b) => (b[Mx[2]] - a[Mx[2]] || b[1] - a[1]) * (window.TRD_ASC ? -1 : 1));
    const all = L.all || [],
      lgAvg = all.length ? all.reduce((s, r) => s + (r[Mx[2]] || 0) * r[1], 0) / all.reduce((s, r) => s + r[1], 0) : 0;
    const val = (v) => (Mx[3] ? "%" + Math.round(v * 100) : f1(v));
    /* günün maçları: iki takımın ortalamasına göre sıralı; tek takımın verisi varsa en altta */
    const dayRows = () => {
      const V = (n, v) => (TA[v] || []).find((r) => r[0] == n && r[Mx[2]] != null),
        inL = new Set(all.map((r) => r[0]));
      return DML.filter((m) => (m.g || DAY.today) == ts.f.d && (inL.has(m.h) || inL.has(m.a)))
        .map((m) => {
          const h = V(m.h, TRV == "own" ? "home" : TRV),
            a = V(m.a, TRV == "own" ? "away" : TRV),
            X = [h, a].filter(Boolean);
          return { m, h, a, n: X.length, v: X.reduce((t, r) => t + r[Mx[2]], 0) / (X.length || 1) };
        })
        .filter((x) => x.n)
        .sort((x, y) => y.n - x.n || (y.v - x.v) * (ts.d > 0 ? -1 : 1) || (x.m.t || "").localeCompare(y.m.t || ""));
    };
    const dayHTML = () => {
      const R = dayRows(),
        ln = (n, r) => `<span class="trd2"><b>${esc(n)}</b><em class="num">${r ? val(r[Mx[2]]) : "—"}</em><small>${r ? `${r[1]} maç` : "veri yok"}</small></span>`;
      return `<p class="sint">Seçilen günün maçları, iki takımın bu sezonki lig eğilimine göre. Bir maça dokununca maç sayfası açılır.</p>
${lbN(bar, R.length, "maç")}
<section class="pane"><div class="sec"><h3>${esc(dayShort(ts.f.d))} · ${esc(Mx[1])} · ${esc(VS.find((x) => x[0] == TRV)[1])}${ts.f.lg ? " · " + esc(L.n) : ""} <small class="trc">${R.length} maç</small></h3>
${R.length ? `<ol class="trl">${R.map((x, i) => {
        const s = stOf(x.m),
          sc = s && s.s && s.st != "pre" ? ` · ${s.s[0]}-${s.s[1]}` : "";
        return `<li><button type="button" class="tri trm" data-id="${x.m.id}"><span class="trn num">${i + 1}</span><span class="trt"><small>${esc(x.m.t || "")} · ${esc(comp(x.m))}${sc}</small>${ln(x.m.h, x.h)}${ln(x.m.a, x.a)}</span><span class="trv"><b class="num">${val(x.v)}</b><i><u style="width:${(Mx[3] ? x.v * 100 : Math.min(100, (x.v / 4.5) * 100)).toFixed(0)}%"></u></i></span></button></li>`;
      }).join("")}</ol>` : '<p class="emptyp">Bu filtreye uyan maç yok.</p>'}
<p class="hint">Sağdaki sayı iki takımın ortalamasıdır; maçın olasılığı değildir. Tek takımın verisi varsa o takımın değeri yazar ve maç listenin sonunda durur. Sahasına göre: ev sahibinin iç saha, konuğun deplasman maçları. Az maçlı oranlar şansa açıktır. Kaynak: ESPN maç sonuçları.</p></div></section>${footHTML()}</div>`;
    };
    if (ts.f.d) app.innerHTML = head + dayHTML();
    else app.innerHTML =
      head +
      `<p class="sint">Takımların bu sezonki lig maçlarında gol eğilimleri. Bir takıma dokununca sıradaki maçı açılır.</p>
${lbN(bar, rows.length, "takım")}
<section class="pane"><div class="sec"><h3>${esc(L.n)} · ${esc(Mx[1])} · ${esc(TRVS.find((x) => x[0] == TRV)[1])} <small class="trc">${rows.length} takım</small></h3>
<p class="hint" style="margin:0 0 8px">Lig ortalaması: <b class="num">${val(lgAvg)}</b></p>
<ol class="trl">${rows
        .map((r, i) => {
          const nx = nextOf(r[0]),
            v = r[Mx[2]],
            w = Mx[3] ? v * 100 : Math.min(100, (v / 4.5) * 100);
          return `<li><button type="button" class="tri" ${nx ? `data-id="${nx.id}"` : "disabled"}><span class="trn num">${i + 1}</span><span class="trt"><b>${esc(r[0])}</b><small>${r.lg ? esc(r.lg) + " · " : ""}${r[1]} maç · maç başı ${f1(r[2])} gol (${f1(r[10])}–${f1(r[11])})${nx ? ` · sıradaki: ${esc(nx.h == r[0] ? nx.a : nx.h)} (${nx.h == r[0] ? "iç saha" : "deplasman"}, ${esc(dayShort(nx.g))})` : ""}</small></span><span class="trv"><b class="num">${val(v)}</b><i><u style="width:${w.toFixed(0)}%"></u></i></span></button></li>`;
        })
        .join("")}</ol>
<p class="hint">İY gol: ilk yarıda en az bir gol olan maçların oranı. Gol yemedi / atamadı: takımın gol yemediği / atamadığı maçların oranı. Küçük örneklemlerde (özellikle son 6 maç, iç saha, deplasman) oranlar şansa açıktır. Kaynak: ESPN maç sonuçları.</p></div></section>${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    lbWire(app, null, trendPage);
    app.querySelectorAll(".tri[data-id]").forEach((b) => (b.onclick = () => go("mac-" + b.dataset.id)));
    app.querySelectorAll(".trv").forEach((el) => {
      const b = el.querySelector("b"),
        t = b.textContent;
      if (!Mx[3]) return;
      let v = parseInt(t.slice(1), 10) / 100;
      if (TRM == "cs" || TRM == "fts") v = v; /* yüksek = takım için iyi/kötü değil, yalnızca eğilim */
      const h = Math.round(v * 130),
        l = Math.round(48 - v * 18);
      el.style.setProperty("--h", h);
      el.style.setProperty("--l", l + "%");
      el.classList.add("pvc2");
    });
  }

  /* ===== Geçmiş (23 Aralık) =====
     Son 60 günün biten maçları sunucuda skorlar bilinmiyormuş gibi bugünkü algoritmayla yeniden hesaplanır
     (modeller yalnızca maç saatinden önceki maçları kullanır). Sinyal, ana sayfadaki kuralın aynısıyla (sigItems) seçilir,
     sonra gerçek skorla karşılaştırılır. Rapor: özet, tarihe göre ve lige göre. */
  let GEC = null;
  /* 23 Aralık: tablo başlıklarına dokununca sıralama (aynı başlığa tekrar dokununca yön değişir) */
  const GSORT = { d: { k: "g", dir: -1 }, l: { k: "s", dir: -1 } };
  function gecmisPage() {
    const head = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Geçmiş</h1>`;
    const wire = () => {
      const b = document.getElementById("bk");
      if (b) b.onclick = () => goBack();
    };
    if (!GEC) {
      app.innerHTML = head + `<p class="sint">Son 60 günün maçları hesaplanıyor…</p></div>`;
      wire();
      fetch("api.php?a=gecmis")
        .then((r) => r.json())
        .then((j) => {
          GEC = j && j.m ? j : { m: [], pending: 1 };
          if (view == "gecmis") gecmisPage();
        })
        .catch(() => {
          app.innerHTML = head + `<p class="sint">Geçmiş verisi şu an alınamadı. Biraz sonra yeniden dene.</p>${footHTML()}</div>`;
          wire();
        });
      return;
    }
    if (GEC.pending || !GEC.m.length) {
      app.innerHTML = head + `<p class="sint">Geçmiş raporu henüz hazır değil; sunucu birkaç dakika içinde hazırlar.</p>${footHTML()}</div>`;
      GEC = null;
      return wire();
    }
    const nw = () => ({ n: 0, s: 0, w: 0, os: 0, on: 0, wos: 0, won: 0, g: [0, 0], t: [0, 0] });
    const T = nw(), D = {}, L = {}, LIST = {}, ESK = [[YORAN, SIGL, `%${YMIN} sınırı olmadan`, "sınırsız"], [YORAN, null, "lig elemesi ve sınır olmadan", "elemesiz"], [YORAN3, SIGL, "önceki kural, aynı ligler"], [YORAN2, null, "28 Aralık kuralı"], [null, null, "ilk kural"]].map(([B, LG, ad, kis]) => ({ B, LG, ad, kis: kis || (B ? yAd(B) : "yüksek olasılık"), s: 0, w: 0, wos: 0, a: [0, 0], b: [0, 0] })), NEW2 = { a: [0, 0], b: [0, 0] };
    const mid = GEC.m.length ? [...new Set(GEC.m.map((r) => r.g))].sort()[Math.floor(new Set(GEC.m.map((r) => r.g)).size / 2)] : "";
    GEC.m.forEach((r) => {
      const m = { id: r.id, g: r.g, t: r.t, c: r.c, h: r.h, a: r.a, lh: r.lh, la: r.la },
        st = { st: "post", s: r.s, ht: r.ht, n9: r.n9 },
        lg = comp(m),
        d = D[r.g] || (D[r.g] = nw()),
        l = L[lg] || (L[lg] = nw());
      [T, d, l].forEach((x) => x.n++);
      /* önceki kurallarla karşılaştırma */
      ESK.forEach((E) => (E.B ? sigItems(m, r.o || {}, E.B, E.LG, 0) : sigEski(m, r.o || {})).forEach((x) => {
        const res = evalBet(x.k, st);
        if (res != "W" && res != "L") return;
        const h = r.g < mid ? E.a : E.b;
        E.s++, h[0]++;
        if (res == "W") E.w++, h[1]++, (E.wos += r.o[x.k]);
      }));
      sigItems(m, r.o || {}).forEach((x) => {
        const res = evalBet(x.k, st),
          o = (r.o || {})[x.k] || null,
          won = res == "W";
        if (res != "W" && res != "L") return;
        [T, d, l].forEach((z) => {
          z.s++;
          if (won) z.w++;
          if (o) (z.os += o, z.on++);
          if (won && o) (z.wos += o, z.won++);
          const k = x.t == "g" ? "g" : "t";
          z[k][0]++;
          if (won) z[k][1]++;
        });
        (LIST[r.g] || (LIST[r.g] = [])).push({ m, r, x, won, o });
        const h2 = r.g < mid ? NEW2.a : NEW2.b;
        h2[0]++;
        if (won) h2[1]++;
      });
    });
    const rt = (z) => (z.s ? Math.round((z.w / z.s) * 100) : 0),
      pq = (h) => (h[0] ? `${h[1]}/${h[0]} (%${Math.round((h[1] / h[0]) * 100)})` : "—");
    /* her sinyale 100 TL oynansaydı sinyal başına kâr/zarar; renk de buna göre: yeşil kâr, kırmızı zarar */
    const net = (z) => (z.s ? Math.round((z.wos / z.s - 1) * 100) : 0),
      tl = (z) => (z.s ? `${net(z) > 0 ? "+" : net(z) < 0 ? "−" : ""}${Math.abs(net(z))} TL` : "—");
    const cls = (z) => (z.s < 5 || !net(z) ? "" : net(z) > 0 ? " gok" : " gbad");
    const od = (s, n) => (n ? oddf(s / n) : "—");
    const val = (k, key, z) => (k == "g" || k == "c" ? key : k == "r" ? (z.s ? z.w / z.s : null) : k == "o" ? (z.on ? z.os / z.on : null) : z[k]);
    const srt = (E, S) =>
      E.sort((a, b) => {
        const x = val(S.k, a[0], a[1]),
          y = val(S.k, b[0], b[1]);
        /* değeri olmayan (sinyalsiz gün, oranı olmayan lig) her yönde en altta */
        if (x == null || y == null) return x == null && y == null ? b[1].s - a[1].s || a[0].localeCompare(b[0], "tr") : x == null ? 1 : -1;
        const c = typeof x == "string" ? x.localeCompare(y, "tr") : x - y;
        return c * S.dir || b[1].s - a[1].s || a[0].localeCompare(b[0], "tr");
      });
    const sh = (t, k, tb, tag = "span") => {
      const S = GSORT[tb],
        on = S.k == k;
      return `<${tag}${tag == "th" ? ` aria-sort="${on ? (S.dir > 0 ? "ascending" : "descending") : "none"}"` : ""}><button type="button" class="gsb${on ? " on" : ""}" data-gs="${tb}|${k}">${t}${on ? (S.dir > 0 ? " ↑" : " ↓") : ""}</button></${tag}>`;
    };
    const days = srt(Object.entries(D), GSORT.d).map((e) => e[0]);
    const dayRows = days
      .map((g) => {
        const z = D[g],
          it = (LIST[g] || []).sort((a, b) => (a.m.t + a.m.h).localeCompare(b.m.t + b.m.h));
        return `<details class="gday" data-g="${g}"><summary><span class="gd">${esc(dayShort(g))}</span><span class="num">${z.n}</span><span class="num">${z.s}</span><span class="num">${z.w}</span><span class="num gr${cls(z)}">${z.s ? "%" + rt(z) : "—"}</span></summary>${
          it.length
            ? `<ol class="glist">${it
                .map(
                  (e) =>
                    `<li class="${e.won ? "w" : "l"}"><span class="gxt num">${esc(e.m.t)}</span><span class="gxm"><b>${tlg(e.m.h)}${esc(e.m.h)} <em class="num">${e.r.s[0]}–${e.r.s[1]}</em> ${tlg(e.m.a)}${esc(e.m.a)}</b><small>${esc(comp(e.m))} · ${esc(mkName(e.x.k))} · ${pc(e.x.p)}${e.o ? " · oran " + oddf(e.o) : ""}</small></span><span class="gxr">${e.won ? "✓" : "✗"}</span></li>`,
                )
                .join("")}</ol>`
            : `<p class="emptyp">Bu gün sinyal çıkmadı.</p>`
        }</details>`;
      })
      .join("");
    const lgRows = srt(Object.entries(L).filter(([, z]) => z.s), GSORT.l)
      .map(([c, z]) => `<tr><td class="nohi">${esc(c)}</td><td class="num">${z.s}</td><td class="num">${z.w}</td><td class="num gr${cls(z)}">%${rt(z)}</td><td class="num">${od(z.os, z.on)}</td></tr>`)
      .join("");
    const nos = Object.entries(L).filter(([, z]) => !z.s).length;
    const cell = (v, l) => `<div><b class="num">${v}</b><span>${l}</span></div>`;
    app.innerHTML =
      head +
      `<p class="sint">${esc(dayShort(GEC.from))} – ${esc(dayShort(GEC.to))} arasında biten ${T.n} maç, skorlar bilinmiyormuş gibi bugünkü algoritmayla yeniden tahmin edildi. Her maç için yalnızca o maçtan önce oynanmış maçlar kullanıldı; sinyaller ana sayfadaki kuralla seçildi (başarısı yüksek ${Object.keys(SIGL).length} ligde 2,5 Üst, KG Var ve maç sonucundan oranı ${yAd()} arasında, olasılığı en az %${YMIN} olanlar; birden çoksa modelin en olası bulduğu), sonra gerçek skorla karşılaştırıldı. Kart bahislerinin eski oranları bulunmadığı için bu hesapta kart yoktur.</p>
<section class="pane gec">
<div class="karne k3 gsum">${cell(`${T.w}/${T.s}`, "<em>Tutan</em>sinyal")}${cell(T.s ? "%" + rt(T) : "—", "<em>İsabet</em>tüm sinyaller")}${cell(od(T.os, T.on), `<em>Oran</em>ortalama${T.on && T.on < T.s ? ` · ${T.on} sinyalde` : ""}`)}</div>
<div class="karne gsum2">${cell(`${T.g[1]}/${T.g[0]}`, `<em>Gol</em>${T.g[0] ? "%" + Math.round((T.g[1] / T.g[0]) * 100) : "—"}`)}${cell(`${T.t[1]}/${T.t[0]}`, `<em>Taraf</em>${T.t[0] ? "%" + Math.round((T.t[1] / T.t[0]) * 100) : "—"}`)}</div>
<div class="sec gcmp"><h3>Kural karşılaştırması</h3><table class="stt"><thead><tr><th>Kural</th><th>Tutan</th><th>İsabet</th><th>100 TL'de</th></tr></thead><tbody><tr><td class="nohi"><b>Oran ${yAd()}</b><small>bugünkü kural, ${Object.keys(SIGL).length} lig, en az %${YMIN}</small></td><td class="num">${T.w}/${T.s}</td><td class="num"><b>${T.s ? "%" + rt(T) : "—"}</b></td><td class="num">${tl(T)}</td></tr>${ESK.map((E) => `<tr><td class="nohi">${E.B ? "Oran " + yAd(E.B) : "Yüksek olasılık"}<small>${E.ad}</small></td><td class="num">${E.w}/${E.s}</td><td class="num">${E.s ? "%" + rt(E) : "—"}</td><td class="num">${tl(E)}</td></tr>`).join("")}</tbody></table><p class="hint">Son sütun, her sinyale 100 TL oynansaydı sinyal başına kâr ya da zarar. Dönemin iki yarısında isabet · bugünkü: ${pq(NEW2.a)} ve ${pq(NEW2.b)}${ESK.map((E) => ` · ${E.kis}: ${pq(E.a)} ve ${pq(E.b)}`).join("")}. Sinyal listesine girebilen ligler ve 2017'den beri bu oran aralığında tutma yüzdeleri: ${Object.entries(SIGL).map(([l, p]) => `${esc(l)} %${p}`).join(", ")}. Yüzdeler, bahis sitesi oranları yaklaşık hesaplanarak bulundu.</p></div>
<div class="sec"><h3>Tarihe göre</h3><div class="ghd">${sh("Gün", "g", "d")}${sh("Maç", "n", "d")}${sh("Sinyal", "s", "d")}${sh("Tutan", "w", "d")}${sh("İsabet", "r", "d")}</div>${dayRows}<p class="hint">Bir güne dokununca o günün sinyalleri ve skorları açılır.</p></div>
<div class="sec"><h3>Lige göre</h3><table class="stt"><thead><tr>${sh("Turnuva", "c", "l", "th")}${sh("Sinyal", "s", "l", "th")}${sh("Tutan", "w", "l", "th")}${sh("İsabet", "r", "l", "th")}${sh("Ort. oran", "o", "l", "th")}</tr></thead><tbody>${lgRows || `<tr><td colspan="5">Sinyal yok.</td></tr>`}</tbody></table>${nos ? `<p class="hint">${nos} turnuvada bu dönemde sinyal çıkmadı.</p>` : ""}</div>
<p class="hint">Tahminde oran, xG ve sakat/cezalı bilgisi kullanılmadı. Oranlar maç öncesi son oranlardır; KG oranı yalnızca son günlerin maçlarında kayıtlı. Kâr eden satırlar yeşil, zarar edenler kırmızıdır; 5'ten az sinyalli satırlar renklendirilmez. Rapor günde bir kez yenilenir.</p></section>${footHTML()}</div>`;
    wire();
    if (gecmisPage.open) app.querySelectorAll(".gday").forEach((d) => gecmisPage.open.has(d.dataset.g) && (d.open = true));
    app.querySelectorAll("[data-gs]").forEach(
      (b) =>
        (b.onclick = () => {
          const [tb, k] = b.dataset.gs.split("|"),
            S = GSORT[tb];
          /* yeni başlık: metinde A→Z, sayılarda büyükten küçüğe; aynı başlık: yön değişir */
          if (S.k == k) S.dir = -S.dir;
          else (S.k = k), (S.dir = k == "c" ? 1 : -1);
          gecmisPage.open = new Set([...app.querySelectorAll(".gday[open]")].map((d) => d.dataset.g));
          const y = scrollY;
          gecmisPage();
          scrollTo(0, y);
          const f = app.querySelector(`[data-gs="${tb}|${k}"]`);
          if (f) f.focus({ preventScroll: true });
        }),
    );
  }

  /* ===== Model doğruluğu sayfası ===== */
  /* Geriye dönük kör test: eski ve yeni model karşılaştırması (maç sonuçları bilinmeden) */
  /* üç modelin aynı maçlarda karşılaştırması (kör test) */
  
  
  function calPage() {
    const C = typeof CAL != "undefined" ? CAL : null;
    const head = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Model doğruluğu</h1>`;
    const HP = Object.entries(lgRecs()).sort((p, q) => (q[1].n >= LGMIN) - (p[1].n >= LGMIN) || q[1].r - p[1].r || q[1].n - p[1].n);
    const hpSec = HP.length
      ? `<div class="sec"><h3>Liglere göre · gol seçenekleri</h3><p class="hint" style="margin:0 0 8px">Her biten maçta modelin %${Math.round(HOMEMIN * 100)} ve üstü verdiği en olası gol seçeneği; oran aranmaz, bu yüzden ana sayfadaki sinyallerden farklıdır. En az ${LGMIN} maç olan liglerde isabet %${Math.round(LGOK * 100)} ve üstüyse başarılı, %${Math.round(LGBAD * 100)}'in altındaysa başarısız sayılır.</p><table class="stt cal lgt"><thead><tr><th>Lig</th><th>Tutan</th><th>İsabet</th><th>Durum</th></tr></thead><tbody>${HP.map(([c, x]) => `<tr class="${x.n < LGMIN ? "few" : ""}" data-lg="g|${esc(c)}"><td class="nohi">${esc(c)}</td><td class="num">${x.w}/${x.n}</td><td class="num">%${Math.round(x.r * 100)}</td><td><span class="lgq lg-${x.cls}">${LGCN[x.cls]}</span></td></tr>`).join("")}</tbody></table></div>`
      : "";
    /* 26 Aralık: taraf etiketinin (lig %) karşılığı; ana sayfadaki etiketle aynı sayılar */
    const TP = Object.entries(sideC().lg || {}).filter(([, v]) => v[0]).map(([c, v]) => [c, { n: v[0], w: v[1], r: v[1] / v[0] }]).sort((p, q) => (q[1].n >= LGMIN) - (p[1].n >= LGMIN) || q[1].r - p[1].r || q[1].n - p[1].n);
    const lcl = (x) => (x.n < LGMIN ? "few" : x.r >= LGOK ? "ok" : x.r < LGBAD ? "bad" : "mid");
    const tpSec = TP.length
      ? `<div class="sec"><h3>Liglere göre · taraf seçenekleri</h3><p class="hint" style="margin:0 0 8px">Geriye dönük testte modelin güçlü bulduğu taraf seçeneklerinin (maç sonucu %70, çifte şans %80 ve üstü) isabeti.</p><table class="stt cal lgt"><thead><tr><th>Lig</th><th>Tutan</th><th>İsabet</th><th>Durum</th></tr></thead><tbody>${TP.map(([c, x]) => `<tr class="${x.n < LGMIN ? "few" : ""}" data-lg="t|${esc(c)}"><td class="nohi">${esc(c)}</td><td class="num">${x.w}/${x.n}</td><td class="num">%${Math.round(x.r * 100)}</td><td><span class="lgq lg-${lcl(x)}">${LGCN[lcl(x)]}</span></td></tr>`).join("")}</tbody></table></div>`
      : "";
    if (!C || !C.n) {
      app.innerHTML = head + `<section class="pane">${hpSec}${tpSec}</section><p class="emptyp">Sunucunun otomatik tahminleri sonuçlandıkça canlı doğruluk tabloları da burada birikecek.</p>${footHTML()}</div>`;
      document.getElementById("bk").onclick = () => goBack();
      hiNums(app.querySelector(".pane"));
      return;
    }
    const pct = (x) => "%" + Math.round(x * 100);
    const MK = ["Üst 2.5", "Üst 1.5", "Üst 3.5", "KG Var"];
    const sigs = Object.entries(C.sig || {})
      .map(([k, S]) => {
        return `<div class="calsig"><h4>${esc(mkName(k))} <small>model ≥ ${pct(S.t)}</small></h4><p>${S.n ? `<b class="num">${S.n}</b> maçta <b class="num">${S.w}</b> tuttu (<b class="num">${pct(S.w / S.n)}</b>).` : "Henüz maç yok."}</p></div>`;
      })
      .join("");
    const mk = MK.filter((k) => C.mk[k])
      .map((k) => {
        const X = C.mk[k],
          skill = X.brier0 ? (1 - X.brier / X.brier0) * 100 : 0;
        return `<div class="sec"><h3>${esc(mkName(k))} · ${X.n} maç</h3>
<p class="hint" style="margin:0 0 8px">Gerçekleşen genel oran <b class="num">${pct(X.base)}</b>. Model, her maça lig ortalamasını söylemekten <b class="num ${skill >= 0 ? "vgood" : "vbad"}">%${Math.abs(skill).toFixed(1).replace(".", ",")} ${skill >= 0 ? "daha iyi" : "daha kötü"}</b> (Brier skoru ${String(X.brier).replace(".", ",")}).</p>
<table class="stt cal"><thead><tr><th>Model dedi</th><th>Maç</th><th>Ort. tahmin</th><th>Gerçekleşen</th></tr></thead><tbody>${X.bins
          .map((b) => {
            const d = b[3] - b[2],
              few = b[1] < 15;
            return `<tr${few ? ' class="few"' : ""}><td class="nohi">%${b[0]}–${b[0] + 10}</td><td class="num">${b[1]}</td><td class="num">${pct(b[2])}</td><td class="num">${pct(b[3])}<small class="vl ${Math.abs(d) < 0.05 ? "v0" : d > 0 ? "vp" : "vn"}">${d >= 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))} puan${few ? " · az veri" : ""}</small></td></tr>`;
          })
          .join("")}</tbody></table></div>`;
      })
      .join("");
    const lg = (C.lg || []).length
      ? `<div class="sec"><h3>Liglere göre · 2,5 Üst</h3><table class="stt cal"><thead><tr><th>Turnuva</th><th>Maç</th><th>Ort. tahmin</th><th>Gerçekleşen</th></tr></thead><tbody>${C.lg
          .map((r) => `<tr${r[1] < 15 ? ' class="few"' : ""}><td class="nohi">${esc(r[0])}</td><td class="num">${r[1]}</td><td class="num">${pct(r[2])}</td><td class="num">${pct(r[3])}</td></tr>`)
          .join("")}</tbody></table></div>`
      : "";
    app.innerHTML =
      head +
      `<p class="sint">${C.n} maç · ${esc(dayShort(C.from))} – ${esc(dayShort(C.to))}. Tahminler maç başlamadan dondurulur; burada sonuçlarla karşılaştırılır.</p>
<section class="pane"><div class="sec"><h3>Nasıl okunur?</h3><p class="emptyp">İyi bir modelde "Model dedi %60–70" satırındaki maçların yaklaşık %65'i tutmalı. Gerçekleşen tahminden belirgin yüksekse model temkinli, düşükse fazla iyimser demektir. Maç sayısı 15'in altındaki satırlar soluk gösterilir; az veride sapma şanstan olabilir.</p></div>
${hpSec}${tpSec}<div class="sec"><h3>Yüksek olasılıklı seçeneklerin isabeti</h3>${sigs}</div>${mk}${lg}
<p class="hint">Yalnızca sunucunun otomatik hesapladığı maçlar dahildir (elle hazırlanmış eski maçlar hariç). Eksik oyuncu etkisi bu hesapta yoktur. Brier skoru: tahmin olasılığı ile sonuç (1 ya da 0) arasındaki farkın karesinin ortalaması; düşük olan iyidir.</p></section>${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    hiNums(app.querySelector(".pane"));
  }

  /* ===== Ana ekrana ekle (24 Aralık) =====
     Telefondan girenlere, uygulama gibi açılması için. Android/Chrome'da tarayıcının kendi kurma penceresi açılır;
     iPhone'da (Safari bu pencereyi sunmuyor) adımlar gösterilir. Zaten ekrandan açılmışsa ya da kapatıldıysa (14 gün) görünmez. */
  const UA = navigator.userAgent || "",
    IOS = /iPhone|iPad|iPod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1),
    MOB = IOS || /Android|Mobile/i.test(UA),
    INAPP = /FBAN|FBAV|Instagram|Line\/|Twitter|TikTok|Snapchat|; wv\)/i.test(UA),
    STANDALONE = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  let A2P = null;
  const canA2 = () => MOB && !STANDALONE();
  /* 24 Aralık: iPhone için görsel rehber — dokunulacak yeri gösteren ok ve simgeli adımlar.
     Safari 26 (iOS 26) varsayılan düzende Paylaş, adres çubuğunun yanındaki ⋯ menüsünde; eski sürümlerde alttaki araç çubuğunun ortasında.
     iPad Safari ve iPhone Chrome'da paylaş simgesi üstte, sağda. */
  const ICO = {
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>',
    dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>',
    add: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  };
  function a2Guide(why) {
    const sv = +((UA.match(/Version\/(\d+)/) || [])[1] || 0),
      CHR = /CriOS|FxiOS|EdgiOS/.test(UA),
      PAD = /iPad/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1),
      NEW = !CHR && !PAD && sv >= 26;
    const pos = INAPP || CHR || PAD ? "tr" : NEW ? "br" : "bc";
    const st = INAPP
      ? [[ICO.dots, `Sağ üstteki menüden <b>Safari'de aç</b>'ı seç.`], [ICO.share, `Safari'de <b>Paylaş</b>'a dokun.`], [ICO.add, `<b>Ana Ekrana Ekle</b> → <b>Ekle</b>.`]]
      : NEW
        ? [[ICO.dots, `Adres çubuğunun yanındaki <b>⋯</b> simgesine dokun, sonra <b>Paylaş</b>'ı seç.`], [ICO.add, `Listeyi kaydır, <b>Ana Ekrana Ekle</b>'ye dokun.`], [ICO.add, `Sağ üstteki <b>Ekle</b>'ye dokun.`]]
        : [[ICO.share, `${CHR || PAD ? "Üstteki" : "Alttaki"} <b>Paylaş</b> simgesine dokun.`], [ICO.add, `Listeyi kaydır, <b>Ana Ekrana Ekle</b>'ye dokun.`], [ICO.add, `Sağ üstteki <b>Ekle</b>'ye dokun.`]];
    const d = document.createElement("div");
    d.className = "a2g a2g-" + pos;
    d.innerHTML = `<div class="a2gc" role="dialog" aria-modal="true" aria-labelledby="a2gt"><div class="a2h"><img src="icon-192.png?v=7" alt="" width="40" height="40"><h2 id="a2gt">Ana ekrana ekle</h2><button type="button" class="a2c" aria-label="Kapat">×</button></div><p class="a2gs">${why ? why + " " : ""}iPhone'da ekleme ${CHR ? "tarayıcının paylaş menüsünden" : "Safari'nin menüsünden"} yapılıyor; 3 dokunuş:</p><ol>${st
      .map((x, i) => `<li><span class="a2gi">${x[0]}</span><span><small>${i + 1}</small>${x[1]}</span></li>`)
      .join("")}</ol><button type="button" class="a2ok">Anladım</button></div><div class="a2ga" aria-hidden="true"><span class="a2gb">${pos == "br" || INAPP ? ICO.dots : ICO.share}</span><span class="a2gr">${pos == "tr" ? "↑" : "↓"}</span></div>`;
    const close = () => d.remove();
    d.addEventListener("click", (e) => (e.target == d || e.target.closest(".a2c,.a2ok")) && close());
    document.body.appendChild(d);
    d.querySelector(".a2ok").focus();
  }
  function a2Sheet() {
    if (IOS) return a2Guide();
    const st = IOS
      ? INAPP
        ? [`Bu sayfayı <b>Safari</b>'de aç (sağ üstteki menüden "Tarayıcıda aç").`, `Alttaki <b>Paylaş</b> simgesine dokun (kare ve yukarı ok).`, `Listeden <b>Ana Ekrana Ekle</b>'yi seç ve <b>Ekle</b>'ye dokun.`]
        : [`Tarayıcının <b>Paylaş</b> simgesine dokun (kare ve yukarı ok; Safari'de altta, Chrome'da adres çubuğunda).`, `Listeyi biraz kaydır ve <b>Ana Ekrana Ekle</b>'yi seç.`, `Sağ üstteki <b>Ekle</b>'ye dokun. ikiellioran simgesi ana ekranında belirir.`]
      : [`Tarayıcının sağ üstündeki <b>⋮</b> menüsüne dokun.`, `<b>Ana ekrana ekle</b> ya da <b>Uygulamayı yükle</b>'yi seç.`, `Onayla. ikiellioran simgesi ana ekranında belirir.`];
    const d = document.createElement("div");
    d.className = "a2sh";
    d.innerHTML = `<div class="a2p" role="dialog" aria-modal="true" aria-labelledby="a2t"><div class="a2h"><img src="icon-192.png?v=7" alt="" width="40" height="40"><h2 id="a2t">Ana ekrana ekle</h2><button type="button" class="a2c" aria-label="Kapat">×</button></div><ol>${st.map((x) => `<li>${x}</li>`).join("")}</ol><button type="button" class="a2ok">Tamam</button></div>`;
    const close = () => d.remove();
    d.addEventListener("click", (e) => (e.target == d || e.target.closest(".a2c,.a2ok")) && close());
    document.body.appendChild(d);
    d.querySelector(".a2ok").focus();
  }
  const a2Hide = () => document.querySelectorAll(".a2hs,[data-a2f]").forEach((x) => x.remove());
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    A2P = e;
  });
  window.addEventListener("appinstalled", () => {
    try {
      localStorage.setItem("iko-a2hs-ok", "1");
    } catch (e) {}
    a2Hide();
  });
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-a2x]")) {
      try {
        localStorage.setItem("iko-a2hs-x", String(Date.now()));
      } catch (er) {}
      return document.querySelectorAll(".a2hs").forEach((x) => x.remove());
    }
    if (!e.target.closest("[data-a2]")) return;
    if (A2P) {
      const p = A2P;
      A2P = null;
      p.prompt();
      try {
        const r = await p.userChoice;
        if (r && r.outcome == "accepted") {
          localStorage.setItem("iko-a2hs-ok", "1");
          a2Hide();
        }
      } catch (er) {}
    } else a2Sheet();
  });
  if ("serviceWorker" in navigator && location.protocol == "https:") navigator.serviceWorker.register("sw.js?v=3").catch(() => {});
  /* 24 Aralık: siteye girişte 10 saniyelik "Uygulamayı yükle" bildirimi (telefonda, ekrandan açılmadıysa; oturum başına bir kez).
     Android/Chrome'da dokununca tarayıcının yükleme onayı hemen açılır; iPhone'da tarayıcı buna izin vermediği için adımlar gösterilir. */
  function a2Toast() {
    if (!canA2() || document.querySelector(".a2t")) return;
    try {
      if (localStorage.getItem("iko-a2hs-ok") == "1" || sessionStorage.getItem("iko-a2t")) return;
      sessionStorage.setItem("iko-a2t", "1");
    } catch (e) {}
    const d = document.createElement("div");
    d.className = "a2t";
    d.setAttribute("role", "status");
    d.innerHTML = `<button type="button" class="a2tb" data-a2="1"><img src="icon-192.png?v=7" alt="" width="34" height="34"><span><b>Uygulamayı yükle</b><small>ikiellioran ana ekranında, tek dokunuşla</small></span><em>Yükle</em></button><button type="button" class="a2tx" aria-label="Kapat">×</button><i class="a2tp" aria-hidden="true"></i>`;
    const kb = document.getElementById("kbar");
    if (kb && kb.offsetParent && !kb.hidden) d.style.bottom = `calc(${kb.offsetHeight + 20}px + env(safe-area-inset-bottom))`;
    document.body.appendChild(d);
    requestAnimationFrame(() => d.classList.add("on"));
    let tm = setTimeout(close, 10000);
    function close() {
      clearTimeout(tm);
      d.classList.remove("on");
      setTimeout(() => d.remove(), 300);
    }
    d.querySelector(".a2tx").onclick = close;
    d.querySelector(".a2tb").addEventListener("click", () => setTimeout(close, 50));
  }
  /* 26 Aralık: siteye girince üyelerin son 48 saatte tutan kupon ve maçları altta uyarı olarak çıkar; 10 saniye sonra kaybolur, sayaç ya da çubuk yok.
     Her kayıt bu cihazda yalnızca bir kez çıkar (iko-ttn), yenileyince tekrar gelmez; yeni tutan olunca yalnızca o gösterilir.
     "Uygulamayı yükle" bildirimi üst üste binmesin diye bundan sonra gelir. */
  function tutanToast(j) {
    /* arka planda açılan sekmede görülmeden harcanmasın */
    if (document.hidden) return document.addEventListener("visibilitychange", () => tutanToast(j), { once: true });
    let G = [];
    try {
      G = JSON.parse(localStorage.getItem("iko-ttn") || "[]");
    } catch (e) {}
    if (!Array.isArray(G)) G = [];
    const Y = (Array.isArray(j && j.l) ? j.l : []).filter((x) => !G.includes(x.i)),
      L = Y.slice(0, 3);
    if (!L.length) return a2Toast();
    try {
      localStorage.setItem("iko-ttn", JSON.stringify([...G, ...Y.map((x) => x.i)].slice(-600)));
    } catch (e) {}
    const d = document.createElement("div"),
      od = (x) => (x.o ? ` · oran <span class="num">${oddf(+x.o)}</span>` : "");
    d.className = "ttn";
    d.setAttribute("role", "status");
    d.innerHTML = `<ul>${L.map((x) => {
      const t = x.t == "k",
        m = !t && macBul(x.id),
        ic = `<i aria-hidden="true">✓</i><span><b>${esc(x.n)}</b> · ${t ? "kupon" : esc(mkName(x.k))} tuttu<small>${t ? `${+x.nm} maç` : `${esc(x.h)} <span class="num">${esc(x.s)}</span> ${esc(x.a)}`}${od(x)}</small></span>`;
      return `<li>${m ? `<button type="button" data-tm="${esc(m.id)}">${ic}</button>` : `<div>${ic}</div>`}</li>`;
    }).join("")}</ul>${Y.length > L.length ? `<p>ve ${Y.length - L.length} tutan daha</p>` : ""}<button type="button" class="ttx" aria-label="Kapat">×</button>`;
    const kb = document.getElementById("kbar");
    if (kb && !kb.hidden) d.style.bottom = `calc(${kb.offsetHeight + 20}px + env(safe-area-inset-bottom))`;
    document.body.appendChild(d);
    requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add("on")));
    const tm = setTimeout(close, 10000);
    function close() {
      clearTimeout(tm);
      d.classList.remove("on");
      setTimeout(() => (d.remove(), a2Toast()), 300);
    }
    d.querySelector(".ttx").onclick = close;
    d.querySelectorAll("[data-tm]").forEach((b) => (b.onclick = () => (close(), go("mac-" + b.dataset.tm))));
  }
  setTimeout(
    () =>
      fetch("api.php?a=tutan", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null)
        .then(tutanToast),
    1000,
  );

  /* Alt bilgi — 27 Aralık: büyük ad, iki başlık altında bağlantılar, altta ince çizgiyle künye; üst menüde olan bağlantılar tekrar edilmez */
  const footHTML = () => `<footer class="ft ft4"><div class="fti">
<div class="ft-top"><div class="ft-id"><a class="ft-brand" href="#" data-ft=""><img src="logo.svg?v=7" alt="" width="40" height="40">ikiellioran</a><p>İstatistiğe dayalı maç analizi, gol tahminleri ve oranlar.</p></div>
<nav class="ft-nav" aria-label="Alt menü"><div><h2>Araçlar</h2><button type="button" data-ft="yap">Kupon yapıcı</button><button type="button" data-ft="filtre">Kendi filtren</button><button type="button" data-ft="ozel">Kendi maçını analiz et</button>${canA2() ? `<button type="button" data-a2="1" data-a2f="1">Ana ekrana ekle</button>` : ""}</div><div><h2>Sonuçlar</h2><button type="button" data-ft="gecmis">Geçmiş</button><button type="button" data-ft="dogruluk">Model doğruluğu</button></div></nav></div>
<div class="ft-age"><b>18+</b><p>Tahminler garanti değildir; kaybetmeyi göze alamayacağın parayla oynama. Türkiye'de yalnızca lisanslı kanallar yasaldır. Sonuçlar 90 dakikaya göredir, oranlar bilgi içindir.</p></div>
<div class="ft-end"><span>© ${String(DAY.today || "").slice(0, 4) || new Date().getFullYear()} ikiellioran</span><span>Son güncelleme ${esc(DAY.data || "—")} · ESPN, Mackolik ve oran bülteni</span><button type="button" class="ft-up" data-ft="top">Yukarı ↑</button></div></div></footer>`;
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ft]");
    if (!b) return;
    e.preventDefault();
    const v = b.dataset.ft;
    if (v == "top") return scrollTo({ top: 0, behavior: "smooth" });
    if (v == "profil" && view != "profil") PBACK = view;
    /* logo ve "Bülten": bugünün bültenine dön (20 Aralık) */
    if (v == "" && b.classList.contains("brand")) {
      day = DAY.today;
      if (view == "") {
        bulletin();
        return scrollTo({ top: 0, behavior: "smooth" });
      }
    }
    if (v !== view) go(v);
    else scrollTo({ top: 0, behavior: "smooth" });
  });
  function addInfo() {
    document.querySelectorAll("#app .hint,#app .sint").forEach((h) => {
      const p = h.previousElementSibling;
      if (p && p.classList.contains("ibtn")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ibtn";
      b.setAttribute("aria-expanded", "false");
      b.setAttribute("aria-label", "Nasıl hesaplandı?");
      b.innerHTML = "<span>i</span>Nasıl?";
      h.before(b);
    });
  }
  new MutationObserver(addInfo).observe(document.getElementById("app") || document.body, { childList: true, subtree: true });
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".ibtn");
    if (!b) return;
    const h = b.nextElementSibling;
    const o = !h.classList.contains("open");
    h.classList.toggle("open", o);
    b.setAttribute("aria-expanded", o);
    b.classList.toggle("on", o);
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-hint]");
    if (!b) return;
    SHOWH = !SHOWH;
    document.body.classList.toggle("showhint", SHOWH);
    document.querySelectorAll("[data-hint]").forEach((x) => {
      x.setAttribute("aria-pressed", SHOWH);
      x.textContent = SHOWH ? "Açıklamaları gizle" : "ⓘ Nasıl hesaplandı?";
    });
  });
  const app = document.getElementById("app");
  document.getElementById("dl").textContent = dayLong(day);
  M.forEach((m) => (m.l0 = [m.lh, m.la]));
  (function tick() {
    const now = Date.now(),
      t = trDate(),
      nx = Date.parse(addDay(t, 1) + "T00:00:05+03:00");
    setTimeout(
      () => {
        const old = DAY.today;
        DAY.today = trDate();
        if (day == old) day = DAY.today;
        try {
          if (view === "" || view == null) bulletin();
          else if (view == "oneriler") tipsPage();
        } catch (e) {}
        tick();
      },
      Math.max(1000, Math.min(nx - now, 2147e6)),
    );
  })();

  let tab = "ozet",
    seg = "all";
  const C = { h: "Ev sahibi", a: "Deplasman", hS: 1.6, hC: 1.0, aS: 1.2, aC: 1.4 };
  try {
    Object.assign(C, JSON.parse(localStorage.getItem("ozel2") || "{}"));
  } catch (e) {}
  const cm = () => ({
    id: "ozel",
    h: C.h || "Ev sahibi",
    a: C.a || "Deplasman",
    t: "",
    c: "Özel analiz",
    lh: Math.min(4, Math.max(0.2, (+C.hS + +C.aC) / 2 || 1)),
    la: Math.min(4, Math.max(0.2, (+C.aS + +C.hC) / 2 || 1)),
    /* ilk yarı payı: verisi olmayan maçlardaki gibi %44; kaydırıcıyla değişen beklentiyi izler */
    get ih() { return this.lh * 0.44; },
    set ih(v) {},
    get ia() { return this.la * 0.44; },
    set ia(v) {},
  });

  /* ===== Gol çizgileri ve geriye dönük test =====
 BTT: yeni algoritma, 1 Kasım–14 Aralık lig maçları (7 lig), her maç yalnızca kendinden önceki sonuçlarla yeniden tahmin edildi.
 r['Üst 2.5|0.6']=[tüm dönemde maç, tutma oranı, 7–14 Aralık testinde maç, tutma oranı]: model o seçeneğe en az %60 verdiğinde.
 b4/b1: tüm maçlarda Üst oranı (karşılaştırma tabanı). Sinyal: tabanın belirgin üstünde ve en az 30 maçta sınanmış eşikler. */
  const BTT = {
    th: [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9],
    b4: {"1.5": 0.811, "2.5": 0.58, "3.5": 0.363, "4.5": 0.18},
    b1: {"1.5": 0.87, "2.5": 0.638, "3.5": 0.42, "4.5": 0.246},
    kg4: 0.563,
    n4: 350,
    n1: 69,
    r: {
      "KG Var|0.5": [216, 0.602, 43, 0.674],
      "KG Var|0.55": [153, 0.614, 32, 0.656],
      "KG Var|0.6": [97, 0.619, 21, 0.619],
      "KG Var|0.65": [57, 0.649, 11, 0.545],
      "KG Var|0.7": [22, 0.591, 4, 0.5],
      "KG Var|0.75": [5, 0.8, 0, null],
      "Üst 1.5|0.5": [349, 0.811, 69, 0.87],
      "Üst 1.5|0.55": [345, 0.812, 69, 0.87],
      "Üst 1.5|0.6": [334, 0.814, 64, 0.875],
      "Üst 1.5|0.65": [314, 0.818, 62, 0.871],
      "Üst 1.5|0.7": [270, 0.815, 52, 0.885],
      "Üst 1.5|0.75": [222, 0.838, 45, 0.911],
      "Üst 1.5|0.8": [157, 0.815, 29, 0.931],
      "Üst 1.5|0.85": [90, 0.833, 16, 0.938],
      "Üst 1.5|0.9": [28, 0.929, 3, 1.0],
      "Üst 2.5|0.5": [228, 0.64, 45, 0.756],
      "Üst 2.5|0.55": [176, 0.642, 36, 0.778],
      "Üst 2.5|0.6": [138, 0.688, 27, 0.815],
      "Üst 2.5|0.65": [94, 0.702, 17, 0.824],
      "Üst 2.5|0.7": [46, 0.783, 6, 0.833],
      "Üst 2.5|0.75": [27, 0.889, 3, 0.667],
      "Üst 2.5|0.8": [9, 1.0, 1, 1.0],
      "Üst 2.5|0.85": [2, 1.0, 1, 1.0],
      "Üst 2.5|0.9": [1, 1.0, 1, 1.0],
      "Üst 3.5|0.5": [42, 0.571, 5, 0.6],
      "Üst 3.5|0.55": [27, 0.63, 3, 0.333],
      "Üst 3.5|0.6": [13, 0.692, 2, 0.5],
      "Üst 3.5|0.65": [5, 0.8, 1, 1.0],
      "Üst 3.5|0.7": [2, 1.0, 1, 1.0],
      "Üst 3.5|0.75": [1, 1.0, 1, 1.0],
      "Üst 3.5|0.8": [1, 1.0, 1, 1.0],
      "Üst 3.5|0.85": [0, null, 0, null],
      "Üst 3.5|0.9": [0, null, 0, null],
      "Üst 4.5|0.5": [2, 0.5, 1, 1.0],
      "Üst 4.5|0.55": [1, 1.0, 1, 1.0],
      "Üst 4.5|0.6": [1, 1.0, 1, 1.0],
      "Üst 4.5|0.65": [0, null, 0, null],
      "Üst 4.5|0.7": [0, null, 0, null],
      "Üst 4.5|0.75": [0, null, 0, null],
      "Üst 4.5|0.8": [0, null, 0, null],
      "Üst 4.5|0.85": [0, null, 0, null],
      "Üst 4.5|0.9": [0, null, 0, null],
    },
  };
  /* 17 Aralık: yeni algoritma (son 10 maç, iç saha/deplasman, sezon, xG, aralarındaki maçlar); 2,5 Üst sinyal eşiği %65 */
  const SIGS = [
    ["Üst 2.5", 0.65],
    ["KG Var", 0.6],
  ];
  const LINES = ["1.5", "2.5", "3.5", "4.5"];
  function goalPred(m) {
    const lam = m.lh + m.la,
      d = [];
    let c = 0;
    for (let k = 0; k < 5; k++) {
      const p = pf(lam, k);
      d.push(p);
      c += p;
    }
    d.push(Math.max(0, 1 - c));
    const o = (t) => {
      let s = 0;
      for (let k = 0; k <= t; k++) s += pf(lam, k);
      return 1 - s;
    };
    const ov = {};
    LINES.forEach((l) => (ov[l] = o(+l - 0.5)));
    return { lam, d, ov, o15: ov["1.5"], o25: ov["2.5"], o35: ov["3.5"] };
  }
  /* Skor tahmini: iki takımın gol beklentisinden bağımsız Poisson ile en olası skorlar */
  /* maç satırında seçili kutu: 2,5 Üst, 3,5 Üst, KG Var içinden en yüksek yüzde */
  function rowPick(m) {
    const G = goalPred(m);
    return [{ k: "Üst 2.5", p: G.o25 }, { k: "Üst 3.5", p: G.o35 }, { k: "KG Var", p: kgP(m) }].sort((a, b) => b.p - a.p)[0];
  }
  function scorePred(m) {
    const L = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) L.push([pf(m.lh, i) * pf(m.la, j), i, j]);
    L.sort((a, b) => b[0] - a[0]);
    return L.slice(0, 3);
  }
  const kgP = (m) => (1 - Math.exp(-m.lh)) * (1 - Math.exp(-m.la));
  const pOf = (G, k) => {
    const [s, l] = k.split(" ");
    return s == "Üst" ? G.ov[l] : 1 - G.ov[l];
  };
  function btFor(k, p) {
    let r = null;
    BTT.th.forEach((t) => {
      if (p >= t) {
        const x = BTT.r[k + "|" + t];
        if (x && x[0] >= 10) r = [t, ...x];
      }
    });
    return r;
  }
  /* geçmiş testte sık tutan eşikleri geçen gol seçenekleri (28 Aralık'a kadarki sinyal kuralı; artık yalnızca karşılaştırma ve lig tablosunda) */
  function goalEski(m) {
    const G = goalPred(m),
      P = (k) => (k == "KG Var" ? kgP(m) : pOf(G, k));
    return SIGS.filter(([k, t]) => P(k) >= t).map(([k, t]) => {
      const p = P(k);
      return { k, p, t: BTT.r[k + "|" + t], th: t };
    });
  }

  const iddO = (m, k) => {
    const o = (/^Kart /.test(k) ? (krt(m) || {}).o || {} : (typeof IDD != "undefined" && IDD[m.id]) || {})[k];
    return o && o > 1.001 ? o : null;
  };
  const osrc = (m) => (typeof IDDS != "undefined" && IDDS[m.id] != "iddaa" && IDDS[m.id]) || "Oran",
    /* eski kayıtlarda kaynak adı "iddaa" yazıyor; ekranda "oran" görünür (26 Aralık) */
    osAd = (s) => (!s || s == "iddaa" || s == "Oran" ? "oran" : s);
  /* iddaa'nın Üst ve Alt oranlarından payı çıkarılmış adil olasılık */
  const fairOf = (m, l) => {
    const I = (typeof IDD != "undefined" && IDD[m.id]) || {},
      o = I["Üst " + l],
      u = I["Alt " + l];
    if (!(o > 1.001 && u > 1.001)) return null;
    const a = 1 / o,
      b = 1 / u;
    return { p: a / (a + b), mg: a + b - 1 };
  };
  

  /* ===== Oran onayı, oran hareketi, benzer oranlı eski maçlar (27 Aralık) ===== */
  const iddI = (m) => (typeof IDD != "undefined" && IDD[m.id]) || {};
  /* oranlardan pay çıkarılınca kalan olasılık (filtre.php fair_p ile aynı); karşı seçeneğin oranı yoksa null */
  function fairP(I, k) {
    const v = (x) => (I[x] > 1.001 ? 1 / I[x] : 0);
    if (SIDEK.has(k)) {
      const a = v("1"), x = v("X"), b = v("2");
      return a && x && b ? { 1: a, X: x, 2: b, "1X": a + x, X2: x + b, 12: a + b }[k] / (a + x + b) : null;
    }
    const a = v(k),
      b = v(k == "KG Var" ? "KG Yok" : k == "KG Yok" ? "KG Var" : /^Üst/.test(k) ? k.replace("Üst", "Alt") : k.replace("Alt", "Üst"));
    return a && b ? a / (a + b) : null;
  }
  /* ilk okunan orandan bu yana olasılığı en az 3 puan değişen seçenek: aşağı ok oran düştü, yukarı ok yükseldi */
  function hareket(m, k) {
    const E = (window.IDI || {})[m.id],
      I = iddI(m);
    if (!E || !E[k] || !I[k]) return "";
    const p = fairP(I, k),
      q = fairP({ ...I, ...E }, k),
      dn = I[k] < E[k];
    if (p == null || q == null || Math.abs(p - q) < 0.03 || dn != p > q) return "";
    const t = `Oran ${dn ? "düştü" : "yükseldi"}: ${oddf(E[k])} → ${oddf(I[k])}`;
    return `<em class="ohr ${dn ? "ohd" : "ohy"}" role="img" title="${t}" aria-label="${t}">${dn ? "▼" : "▲"}</em>`;
  }
  /* football-data.co.uk, 19 Avrupa ligi, 2017/18'den 26 Aralık 2026'ya 64 bin maç; paysız olasılığa göre sayılar.
     o: [ilk %, maç, 2,5 üst biten, …] %1'lik kutular · s: ev sahibi kutusu → [ilk konuk kutusu, maç, 1, X, …] %2'lik kutular */
  const BNZ = {
    o: [24,1,0,0,0,0,0,2,0,13,4,21,5,33,8,71,26,114,35,209,57,310,77,537,189,664,225,876,329,1153,438,1372,527,1655,655,2159,850,2311,930,2605,1107,2909,1283,3057,1334,3470,1632,3324,1573,3020,1450,3235,1606,2747,1357,2897,1470,2522,1304,2587,1397,2362,1285,2260,1288,1978,1119,1783,1033,1672,981,1535,940,1313,807,1201,737,971,626,905,577,687,437,566,397,523,360,445,315,349,232,297,208,269,186,203,146,201,150,129,91,86,69,114,87,70,56,68,58,47,39,40,30,26,20,18,15,6,6,13,12,5,5,1,1,2,2,1,1],
    s: {"1":[44,1,0,0],"2":[41,1,0,0,10,0,1,4,0,0,6,0,1,1,0,0],"3":[38,4,0,0,19,0,2,46,4,8,50,5,5,13,1,2,2,0,0],"4":[35,1,0,0,10,1,3,50,4,5,102,7,10,87,7,7,30,1,6,3,0,0],"5":[23,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,5,0,2,21,1,4,72,8,10,151,19,24,136,6,19,36,1,5,5,2,0],"6":[31,1,0,1,23,1,5,94,7,20,196,21,41,165,17,26,50,3,4,6,2,1],"7":[29,1,1,0,19,3,6,73,12,10,179,24,38,211,26,39,96,11,22,12,2,1,2,0,0],"8":[27,2,0,1,12,0,5,56,4,11,186,24,47,244,29,35,141,22,21,25,3,2,2,0,0],"9":[26,10,1,1,56,10,18,170,34,45,284,41,65,258,36,69,57,19,9,7,0,3],"10":[23,1,0,0,6,1,2,22,3,11,90,23,19,306,57,88,343,54,77,152,27,34,32,8,5,1,0,1],"11":[9,1,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2,0,1,8,2,3,65,17,24,216,50,50,415,99,100,328,63,79,96,21,17,8,2,2],"12":[21,1,0,1,32,7,7,156,35,42,381,85,106,485,104,110,247,66,58,46,14,12,1,0,1],"13":[20,9,2,2,67,16,20,284,73,87,593,146,175,485,113,139,161,42,44,22,0,6],"14":[17,1,0,0,2,0,1,30,5,8,140,37,42,468,127,144,789,198,221,513,145,129,113,26,28,8,0,5,2,1,0],"15":[11,1,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6,3,1,47,15,15,254,70,73,669,195,183,850,287,214,408,117,104,96,29,26,5,2,1,1,0,0],"16":[7,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,1,0,1,6,3,1,80,19,33,393,128,137,879,304,252,973,292,262,425,125,108,67,15,25,4,2,1],"17":[10,1,0,1,1,0,0,0,0,0,1,1,0,0,0,0,7,1,2,99,31,39,474,149,179,1031,335,327,1111,373,296,381,121,118,52,20,14,6,3,0],"18":[8,1,0,1,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,10,6,2,99,43,33,523,183,177,1195,390,402,1144,389,332,380,125,108,42,16,14,1,1,0],"19":[10,1,0,1,1,0,1,0,0,0,3,1,2,87,38,27,590,214,203,1373,531,445,1336,495,380,341,124,87,35,15,10],"20":[12,3,3,0,50,23,18,511,233,155,1342,523,418,1478,611,407,502,185,140,35,15,8,1,0,0],"21":[6,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,23,5,12,359,150,124,1274,537,383,1617,704,468,542,230,141,48,22,14,1,0,1],"22":[7,1,0,1,0,0,0,0,0,0,0,0,0,7,4,2,218,106,59,1033,440,356,1608,707,484,612,249,176,92,46,28,4,2,0],"23":[10,8,5,3,119,54,39,778,369,229,1626,736,459,809,361,219,96,42,25,4,4,0],"24":[10,27,13,10,456,226,140,1429,692,400,1002,475,292,150,73,31,8,5,0,1,1,0],"25":[9,9,2,4,203,97,74,1017,525,310,1111,524,291,210,134,45,12,5,2],"26":[8,3,3,0,83,43,29,701,393,172,1257,676,342,360,198,92,27,11,8],"27":[8,13,6,4,364,195,105,1132,615,308,631,356,163,72,43,15],"28":[7,3,3,0,106,69,19,728,421,183,929,543,235,152,78,41,2,0,0],"29":[7,16,9,5,392,223,95,943,580,216,302,186,70,8,5,1,1,0,0],"30":[6,3,3,0,120,74,30,693,417,171,543,338,106,37,23,8],"31":[6,10,5,3,313,217,64,725,474,139,98,57,17],"32":[6,90,60,21,550,363,122,336,197,75,8,5,0],"33":[5,17,14,1,267,194,42,568,402,109,44,31,8],"34":[5,69,53,12,494,351,103,185,140,28,1,0,1],"35":[4,4,4,0,235,181,39,477,347,80,15,12,1],"36":[4,18,13,3,457,338,76,114,82,21],"37":[3,1,1,0,133,105,22,337,257,48,11,8,2],"38":[3,4,3,1,352,285,49,109,85,19],"39":[2,1,0,0,98,85,7,350,279,48,10,9,1],"40":[2,1,1,0,294,250,31,112,88,15],"41":[2,23,21,1,300,262,26,7,5,2],"42":[2,130,122,7,140,123,12],"43":[2,148,133,9,13,11,1],"44":[1,3,3,0,113,102,8],"45":[1,19,16,3,21,20,1],"46":[1,10,10,0]},
  };
  const bnzN = (n) => n.toLocaleString("tr-TR");
  function benzerGol(m) {
    const p = fairP(iddI(m), "Üst 2.5");
    if (p == null) return "";
    let n = 0, w = 0;
    for (let b = Math.round(p * 100) - 1, e = b + 2; b <= e; b++) {
      const i = 1 + (b - BNZ.o[0]) * 2;
      if (i > 0 && i < BNZ.o.length) (n += BNZ.o[i], w += BNZ.o[i + 1]);
    }
    return n < 100 ? "" : `<p class="bnz">Benzer oranlı <b>${bnzN(n)}</b> eski maçta 2,5 üst <b>${pc(w / n)}</b> tuttu.</p>`;
  }
  function benzerTaraf(m) {
    const I = iddI(m),
      p = fairP(I, "1"),
      q = fairP(I, "2");
    if (p == null || q == null) return "";
    const S = [0, 0, 0], x = Math.round(p * 50), y = Math.round(q * 50);
    for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) {
      const R = BNZ.s[a], i = R ? 1 + (b - R[0]) * 3 : 0;
      if (i > 0 && i < R.length) [0, 1, 2].forEach((z) => (S[z] += R[i + z]));
    }
    const n = S[0];
    return n < 100 ? "" : `<p class="bnz">Benzer oranlı <b>${bnzN(n)}</b> eski maç: ev sahibi <b>${pc(S[1] / n)}</b>, beraberlik <b>${pc(S[2] / n)}</b>, konuk <b>${pc((n - S[1] - S[2]) / n)}</b>.</p>`;
  }

  /* lig tablosundaki seçenek: modelin %70 ve üstü verdiği gol seçeneklerinden olasılığı en yüksek olan, maç başına bir tane */
  function homePick(m) {
    const S = goalEski(m).filter((s) => s.p >= HOMEMIN - 1e-9).sort((a, b) => b.p - a.p);
    return S[0] || null;
  }
  /* Lig bazında başarı (20 Aralık): ana sayfa listesindeki seçeneklerin o ligdeki geçmiş isabeti.
     Sunucunun dondurulmuş tahminlerinden (CAL.hp); sunucuda yoksa sitede yüklü biten maçlardan hesaplanır. */
  const LGMIN = 6, LGOK = 0.65, LGBAD = 0.55;
  let LGR = null;
  function lgRecs() {
    if (LGR) return LGR;
    const C = typeof CAL != "undefined" && CAL && CAL.hp ? CAL.hp : null;
    const R = {};
    if (C && Object.keys(C).length) Object.entries(C).forEach(([c, v]) => (R[c] = { n: v[0], w: v[1], on: v[2], pr: v[3] }));
    else
      M.forEach((m) => {
        const st = stOf(m);
        if (!st || st.st != "post" || !st.s) return;
        const s = homePick(m);
        if (!s) return;
        const r = evalBet(s.k, st),
          c = comp(m),
          o = iddO(m, s.k);
        const x = R[c] || (R[c] = { n: 0, w: 0, on: 0, pr: 0 });
        x.n++;
        if (r == "W") x.w++;
        if (o && o > 1.001) (x.on++, (x.pr += r == "W" ? o - 1 : -1));
      });
    Object.values(R).forEach((x) => {
      x.r = x.n ? x.w / x.n : 0;
      x.cls = x.n < LGMIN ? "few" : x.r >= LGOK ? "ok" : x.r < LGBAD ? "bad" : "mid";
    });
    return (LGR = R);
  }
  const LGCN = { ok: "Başarılı", mid: "Orta", bad: "Başarısız", few: "Veri az" };
  /* ===== Taraf bahsi (22 Aralık) =====
     Maç sonucu ve çifte şans olasılıkları M3'ün beklenen gollerinden (lh, la) skor matrisiyle.
     Dixon-Coles düzeltmesi (ρ sunucuda geçmiş maçlardan seçilir) beraberliği düzeltir. */
  const SIDEK = new Set(["1", "X", "2", "1X", "12", "X2"]);
  const sideC = () => (typeof CAL != "undefined" && CAL && CAL.side) || {};
  const SIDEC = new Map();
  function sideP(m) {
    const ck = m.id + "|" + m.lh + "|" + m.la;
    if (SIDEC.has(ck)) return SIDEC.get(ck);
    const rho = typeof sideC().rho == "number" ? sideC().rho : -0.05,
      lh = m.lh,
      la = m.la,
      ph = [],
      pa = [];
    let x = Math.exp(-lh),
      y = Math.exp(-la);
    for (let i = 0; i <= 12; i++) (ph.push(x), pa.push(y), (x *= lh / (i + 1)), (y *= la / (i + 1)));
    let p1 = 0,
      px = 0,
      p2 = 0;
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) (i > j ? (p1 += ph[i] * pa[j]) : i == j ? (px += ph[i] * pa[j]) : (p2 += ph[i] * pa[j]));
    const d = rho * lh * la * Math.exp(-lh - la);
    (p1 += d), (p2 += d), (px -= 2 * d);
    const s = p1 + px + p2,
      R = { 1: p1 / s, X: px / s, 2: p2 / s, "1X": (p1 + px) / s, 12: (p1 + p2) / s, X2: (px + p2) / s };
    SIDEC.set(ck, R);
    return R;
  }
  /* 24 Aralık: maç sonucu sinyali %70 ve üstü (önce %60; %60–70 aralığı %53 tuttu); altında çifte şansa bakılır */
  const SIDEMS = () => Math.max(0.7, sideC().ms || 0),
    SIDECS = () => sideC().cs || 0.8;
  /* 28 Aralık'a kadarki taraf sinyali (karşılaştırma için): maç sonucu ≥ %70, değilse çifte şans (1-X / X-2) ≥ %80 */
  function sideEski(m, ms) {
    if (!(m.lh > 0 && m.la > 0)) return null;
    ms = ms || SIDEMS();
    const P = sideP(m),
      f = P[1] >= P[2] ? "1" : "2",
      c = P["1X"] >= P.X2 ? "1X" : "X2";
    if (P[f] >= ms - 1e-9) return { k: f, p: P[f] };
    if (P[c] >= SIDECS() - 1e-9) return { k: c, p: P[c] };
    return null;
  }
  const lgRec = (m) => lgRecs()[comp(m)] || { n: 0, w: 0, r: 0, cls: "few" };
  const lgBadge = (m) => {
    const x = lgRec(m);
    return x.n ? `<i class="lgq lgo lg-${x.cls}" role="button" data-lgo="g|${esc(comp(m))}" aria-label="${esc(comp(m))} doğruluğunu aç" title="Bu ligde modelin %70 ve üstü verdiği gol seçenekleri: ${x.w}/${x.n} tuttu (${LGCN[x.cls]})">lig %${Math.round(x.r * 100)}</i>` : "";
  };
  /* 21 Aralık (Skorbord): kısayolların altındaki kısa bilgi ve sinyal karnesi */
  /* sinyal karnesi (23 Aralık): geçmiş bir günde o günün, bugün ve ileri günlerde dünün sinyal listesi.
     Listede gösterilen tüm sinyaller (gol, taraf, kart) sayılır: tutan / sonuçlanan ve sinyallerin ortalama iddaa oranı. */
  function karne(d) {
    const ref = d && d < DAY.today ? d : yday();
    let n = 0, w = 0, os = 0, on = 0, wp = 1, wn = 0;
    M.forEach((m) => {
      if ((m.g || DAY.today) != ref) return;
      tumSigs(m).forEach((x) => {
        const r = evalBet(x.k, stOf(m)),
          o = iddO(m, x.k);
        if (r == "W" || r == "L") (n++, r == "W" && w++);
        (os += o, on++);
        /* 23 Aralık: tutan sinyallerin oranları çarpılır */
        if (r == "W") (wp *= o, wn++);
      });
    });
    if (!n && !on) return "";
    const it = (v, l) => `<div><b class="num">${v}</b><span>${l}</span></div>`,
      big = (x) => (x >= 1000 ? Math.round(x).toLocaleString("tr-TR") : oddf(x));
    /* 24 Aralık: tek satırlık ince şerit; geçmiş günde gün adı zaten başlıkta yazdığından yalnızca bugün/ileri günlerde "dün" yazılır */
    const L1 = ref == d ? "" : "dün ";
    return `<div class="karne k3 kln">${it(n ? `${w}/${n}` : "—", `${L1}tutan`)}${it(on ? oddf(os / on) : "—", "ort. oran")}${it(wn ? big(wp) : "—", "çarpım")}</div>`;
  }


  /* ===== Günün kuponu =====
 O günün iddaa oranı 1,20 ve üstü olan gol sinyallerinden (maç başına olasılığı en yüksek seçenek), toplam oranı 2,30–2,75 arasında kalan
 2–5 maçlık kombinasyonlar arasından modele göre tutma olasılığı en yüksek olan seçilir (eşitlikte 2,50'ye yakın olan). Maçlar bağımsız varsayılır. */
  const KMIN = 1.2,
    KLO = 2.3,
    KHI = 2.75;
  function coupon(DM) {
    const C = [];
    DM.forEach((m) => {
      const S = goalEski(m)
        .map((s) => ({ k: s.k, p: s.p, o: iddO(m, s.k) }))
        .filter((s) => s.o && s.o >= KMIN)
        .sort((a, b) => b.p - a.p);
      if (S.length) C.push({ m, ...S[0] });
    });
    if (C.length < 2) return null;
    const L = C.sort((a, b) => b.p - a.p).slice(0, 12);
    let best = null;
    const rec = (i, ch, o, p) => {
      if (ch.length >= 2 && o >= KLO && o <= KHI) {
        const sc = p - Math.abs(o - 2.5) * 0.02;
        if (!best || sc > best.sc) best = { legs: ch.slice(), o, p, sc };
      }
      if (ch.length >= 5 || o > KHI) return;
      for (let j = i; j < L.length; j++) {
        ch.push(L[j]);
        rec(j + 1, ch, o * L[j].o, p * L[j].p);
        ch.pop();
      }
    };
    rec(0, [], 1, 1);
    return best;
  }
  
  
  

  /* 24 Aralık: günün sinyalleri ve tüm maçlar listelerinin sütun başlıkları; dokununca o sütuna göre sıralar, yeniden dokununca yön değişir */
  const SGC = [["t", "Saat", 1, "saate"], ["m", "Maç", 1, "maça"], ["p", "Olasılık", -1, "olasılığa"], ["o", "Oran", -1, "orana"]];
  const sgHead = (st, id, tl) => `<div class="sgs" role="group" aria-label="Listeyi sırala">${SGC.map(([k, l0, , g0]) => {
    const on = st.s == k,
      l = k == "t" && tl ? tl : l0,
      g = k == "t" && tl ? "tarihe" : g0;
    return `<button type="button" class="sg-${k}${on ? " on" : ""}" data-ss="${id}|${k}" aria-pressed="${on}" aria-label="${l}: ${g} göre sırala${on ? (st.d > 0 ? ", şu an artan" : ", şu an azalan") : ""}">${l}<i aria-hidden="true">${on ? (st.d > 0 ? "↑" : "↓") : ""}</i></button>`;
  }).join("")}</div>`;
  /* 22 Aralık: sinyal listesinden kupona ekleme; oran hücresi dokunulabilir */
  const sgKup = (m, k, o, ok = "") => {
    const t = (o && o > 1.001 ? oddf(o) : "—") + ok;
    if (stK(m) != "pre" || (o != null && o <= 1.001)) return t;
    const on = kupHas(m.id, k);
    return `<span class="ska${on ? " kin" : ""}" data-kup="${esc(m.id + "~" + k)}" role="button" aria-label="${esc(mkName(k))} kupona ekle">${t}<i aria-hidden="true">${on ? "✓" : "+"}</i></span>`;
  };
  function sigRow(m, k, p, o, r, H, BD) {
    const st = stOf(m),
      sc = st && st.s && st.st != "pre" ? `${st.s[0]}-${st.s[1]}` : "";
    return `<li class="sgr${r ? " b" + r : ""}${SIDEK.has(k) ? " tf" : /^Kart /.test(k) ? " kt" : ""}" style="--p:${Math.round(Math.min(1, Math.max(0, p)) * 100)}%"><button class="srw" data-id="${m.id}" style="--c1:${barCol(m, r == "W" || r == "L" ? r : null)}" aria-label="${esc(mkName(k))}, ${esc(m.h)} – ${esc(m.a)}${r ? ", " + BST[r][0] : ""} analizini aç"><span class="stm">${m.t ? esc(m.t) : ""}</span><span class="sk">${esc(mkName(k))}<small><span class="skt">${m.t ? esc(m.t) : ""}</span>${BD != null ? BD : lgBadge(m)}</small></span><span class="sm" title="${esc(comp(m))}"><b>${tlg(m.h)}<span>${esc(m.h)}</span>${sc ? `<em>${st.s[0]}</em>` : ""}</b><b>${tlg(m.a)}<span>${esc(m.a)}</span>${sc ? `<em>${st.s[1]}</em>` : ""}</b></span><span class="sp num">${pc(p)}</span><span class="so num">${sgKup(m, k, o)}</span><span class="sr${r ? " r" + r : ""}">${r ? BST[r][1] : ""}</span></button>${bfavBtn(m.id, k)}<span class="pbar" aria-hidden="true"><i style="width:${Math.round(Math.min(1, Math.max(0, p)) * 100)}%"></i></span></li>`;
  }
  /* aynı maçın birden çok sinyali tek satırda (20 Aralık) */
  function sigRowG(m, IT) {
    if (IT.length == 1) return sigRow(m, IT[0].k, IT[0].p, IT[0].o, IT[0].r);
    const st = stOf(m),
      sc = st && st.s && st.st != "pre",
      R = IT.map((x) => x.r),
      r = R.some((x) => x == "L") ? "L" : R.every((x) => x == "W") ? "W" : R.some((x) => x == "l") ? "l" : R.some((x) => x == "w") ? "w" : null,
      ln = (f) => IT.map((x) => `<span>${f(x)}</span>`).join("");
    return `<li class="sgr sgm${r ? " b" + r : ""}${SIDEK.has(IT[0].k) ? " tf" : ""}" style="--p:${Math.round(Math.min(1, Math.max(...IT.map((x) => x.p))) * 100)}%"><button class="srw" data-id="${m.id}" style="--c1:${barCol(m, r == "W" || r == "L" ? r : null)}" aria-label="${IT.map((x) => esc(mkName(x.k))).join(" ve ")}, ${esc(m.h)} – ${esc(m.a)}${r ? ", " + BST[r][0] : ""} analizini aç"><span class="stm">${m.t ? esc(m.t) : ""}</span><span class="sk">${ln((x) => esc(mkName(x.k)) + (x.r == "W" ? " ✓" : x.r == "L" ? " ✗" : ""))}<small><span class="skt">${m.t ? esc(m.t) : ""}</span></small></span><span class="sm" title="${esc(comp(m))}"><b>${tlg(m.h)}<span>${esc(m.h)}</span>${sc ? `<em>${st.s[0]}</em>` : ""}</b><b>${tlg(m.a)}<span>${esc(m.a)}</span>${sc ? `<em>${st.s[1]}</em>` : ""}</b></span><span class="sp num">${ln((x) => pc(x.p))}</span><span class="so num">${ln((x) => sgKup(m, x.k, x.o))}</span><span class="sr${r ? " r" + r : ""}">${r ? BST[r][1] : ""}</span></button>${bfavBtn(m.id, IT[0].k)}<span class="pbar" aria-hidden="true"><i style="width:${Math.round(Math.min(1, Math.max(...IT.map((x) => x.p))) * 100)}%"></i></span></li>`;
  }
  const HOMEMIN = 0.7; /* 24 Aralık: gol sinyalleri %70 ve üstü (önce %67; Geçmiş analizinde %67–70 aralığı %64 tuttu) */
  /* ===== Filtrele ve sırala (20 Aralık): her listenin üstünde ortak araç çubuğu ===== */
  /* Filtre/sırala çubuğu (21 Aralık): kısa seçenekler tek dokunuşla düğme, uzun listeler açılır menü;
     sonuç sayısı, Sıfırla, yön düğmesinde yazı; seçimler tarayıcıda hatırlanır */
  const LBK = "ma-lb";
  const LB = (() => {
    try {
      const o = JSON.parse(localStorage.getItem(LBK) || "{}") || {};
      /* 24 Aralık: ana sayfa ve Öneriler listeleri her açılışta olasılığa göre sıralı başlar (son seçim hatırlanmaz) */
      ["sig", "bul", "tip", "tipf", "srm", "srt"].forEach((k) => delete o[k]);
      return o;
    } catch (e) {
      return {};
    }
  })();
  const LBX = {};
  const lbSave = () => {
    try {
      const o = {};
      Object.keys(LB).forEach((k) => LB[k] && LB[k].f && (o[k] = { f: LB[k].f, s: LB[k].s, d: LB[k].d, o: !!LB[k].o }));
      localStorage.setItem(LBK, JSON.stringify(o));
    } catch (e) {}
  };
  const lbDir = (s, d) => (s == "t" ? (d < 0 ? "Geç önce" : "Erken önce") : s == "l" || s == "lig" ? (d < 0 ? "Z → A" : "A → Z") : d < 0 ? "Yüksek önce" : "Düşük önce");
  /* F: [{k, l, o:[[değer, ad]]}]  S: [[anahtar, ad, varsayılan yön (1 artan, -1 azalan)]] */
  function lbar(id, F, S) {
    const st = LB[id] || (LB[id] = { f: {}, s: S[0][0], d: S[0][2] || -1 });
    if (!st.f) st.f = {};
    LBX[id] = { S, F };
    if (!S.some((x) => x[0] == st.s)) (st.s = S[0][0]), (st.d = S[0][2] || -1);
    F.forEach((f) => st.f[f.k] && !f.o.some(([v]) => v == st.f[f.k]) && (st.f[f.k] = ""));
    const opt = (v, l, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(l)}</option>`;
    const FF = F.filter((f) => f.o.length > 2);
    const act = FF.filter((f) => st.f[f.k]).length;
    const short = (f) => f.k != "lg" && f.k != "d" && f.o.length <= 6 && f.o.reduce((n, [, l]) => n + l.length, 0) <= 48;
    const sel = FF.filter((f) => !short(f)),
      chp = FF.filter(short);
    const lab = (f) => (f.o.find(([v]) => v == st.f[f.k]) || [, ""])[1];
    const pills = FF.filter((f) => st.f[f.k])
      .map((f) => `<button type="button" class="lbp" data-lbr="${f.k}" aria-label="${esc(f.l)} filtresini kaldır">${esc(f.l)}: <b>${esc(lab(f))}</b> <i aria-hidden="true">✕</i></button>`)
      .join("");
    const filt = `${sel.length ? `<div class="lbg">${sel.map((f) => `<label class="lbf lbsel${st.f[f.k] ? " on" : ""}"><span>${esc(f.l)}</span><select data-lbf="${f.k}">${f.o.map(([v, l]) => opt(v, l, (st.f[f.k] || "") == v)).join("")}</select></label>`).join("")}</div>` : ""}${chp
      .map((f) => `<div class="lbf"><span>${esc(f.l)}</span><div class="lbc" role="group" aria-label="${esc(f.l)}">${f.o.map(([v, l]) => `<button type="button" data-lbc="${f.k}" data-v="${esc(v)}" aria-pressed="${(st.f[f.k] || "") == v}">${esc(l)}</button>`).join("")}</div></div>`)
      .join("")}`;
    return `<div class="lbar${act ? " lbon" : ""}${st.o ? " lbopen" : ""}" data-lb="${id}"><div class="lbt"><label class="lbsel lbso"><span>Sırala</span><select data-lbs aria-label="Sıralama">${S.map(([v, l]) => opt(v, l, st.s == v)).join("")}</select></label>${st.s == "lig" ? "" : `<button type="button" class="lbd" data-lbd aria-label="Sıralama yönünü çevir">${st.d < 0 ? "↓" : "↑"} ${lbDir(st.s, st.d)}</button>`}</div><div class="lbh"><span class="lbn">\u0001</span>${FF.length ? `<button type="button" class="lbtg" data-lbo aria-expanded="${!!st.o}">Filtrele${act ? ` <em>${act}</em>` : ""}<i aria-hidden="true"></i></button>` : ""}</div>${pills ? `<div class="lbps">${pills}${act > 1 ? `<button type="button" class="lbx" data-lbx>Tümünü sıfırla</button>` : ""}</div>` : ""}${FF.length ? `<div class="lbpan">${filt}</div>` : ""}</div>`;
  }
  /* sonuç sayısını çubuğa yazar */
  /* 22 Aralık: bülten çubuğunda biten maçlardan kaçının seçili kutusu tuttu */
  const bulRes = (L, KB) => {
    let w = 0, f = 0, os = 0, on = 0;
    L.forEach((m) => {
      const r = rowRes(m);
      if (!r) return;
      f++;
      if (r != "W") return;
      w++;
      const o = iddO(m, rowPick(m).k);
      if (o && o > 1.001) (os += o, on++);
    });
    KB.forEach(({ m, x }) => {
      const r = evalBet(x.k, stOf(m));
      if (r != "W" && r != "L") return;
      f++;
      if (r == "W") (w++, (os += iddO(m, x.k)), on++);
    });
    return f ? ` · <b class="num ${w * 100 >= f * 65 ? "vgood" : w * 100 < f * 55 ? "vbad" : ""}">${w}</b>/${f} tuttu${on ? ` · ort. oran <b class="num">${oddf(os / on)}</b>` : ""}` : "";
  };
  const lbN = (bar, n, u) => bar.replace("\u0001", `<b class="num">${n}</b> ${u}`);
  const lbs = (id) => LB[id] || { f: {}, s: "", d: -1 };
  function lbWire(root, S, redraw) {
    root.querySelectorAll("[data-ss]").forEach((b) => (b.onclick = () => {
      const [id, k] = b.dataset.ss.split("|"),
        st = LB[id];
      if (st.s == k) st.d *= -1;
      else (st.s = k), (st.d = SGC.find((c) => c[0] == k)[2]);
      lbSave();
      const y = scrollY;
      redraw();
      scrollTo(0, y);
      const n = document.querySelector(`[data-ss="${id}|${k}"]`);
      if (n) n.focus({ preventScroll: true });
    }));
    root.querySelectorAll("[data-lb]").forEach((bar) => {
      const id = bar.dataset.lb,
        st = LB[id];
      if (!st) return;
      const SS = (LBX[id] && LBX[id].S) || (S && S[id]) || [];
      const again = () => {
        lbSave();
        const y = scrollY;
        redraw();
        scrollTo(0, y);
      };
      bar.querySelectorAll("[data-lbf]").forEach((s) => (s.onchange = () => ((st.f[s.dataset.lbf] = s.value), again())));
      bar.querySelectorAll("[data-lbc]").forEach((b) => (b.onclick = () => ((st.f[b.dataset.lbc] = b.dataset.v), again())));
      const so = bar.querySelector("[data-lbs]");
      so.onchange = () => {
        st.s = so.value;
        st.d = (SS.find((x) => x[0] == st.s) || [])[2] || -1;
        again();
      };
      const dd = bar.querySelector("[data-lbd]");
      if (dd) dd.onclick = () => ((st.d *= -1), again());
      bar.querySelectorAll("[data-lbr]").forEach((b) => (b.onclick = () => ((st.f[b.dataset.lbr] = ""), again())));
      const tg = bar.querySelector("[data-lbo]");
      if (tg)
        tg.onclick = () => {
          st.o = !st.o;
          bar.classList.toggle("lbopen", st.o);
          tg.setAttribute("aria-expanded", st.o);
          lbSave();
        };
      const x = bar.querySelector("[data-lbx]");
      if (x)
        x.onclick = () => {
          Object.keys(st.f).forEach((k) => (st.f[k] = ""));
          again();
        };
    });
  }
  /* sıralama yardımcısı: f(x) sayı ya da metin döndürür */
  const lbSort = (L, f, d) => L.slice().sort((p, q) => {
    const a = f(p), b = f(q);
    return (typeof a == "string" ? a.localeCompare(b, "tr") : (a ?? -1e9) - (b ?? -1e9)) * d;
  });
  /* sütun başlıklı listelerin sıralama durumu (varsayılan: olasılık, yüksekten düşüğe) */
  const sgState = (id) => {
    const st = LB[id] || (LB[id] = { f: {}, s: "p", d: -1 });
    st.f = {};
    if (!SGC.some((c) => c[0] == st.s)) (st.s = "p"), (st.d = -1);
    return st;
  };
  /* f(x) → {m, p, o}; eşitlikte olasılığı yüksek olan önce, oranı olmayanlar her iki yönde de sonda */
  const sgSort = (L, st, f) => {
    const K = L.map((x) => ({ x, ...f(x) }));
    return lbSort(lbSort(K, (z) => z.p, -1), (z) => (st.s == "t" ? z.t || z.m.t || "" : st.s == "m" ? z.m.h : st.s == "o" ? (z.o > 1.001 ? z.o : 1e9 * st.d) : z.p ?? 1e9 * st.d), st.d).map((z) => z.x);
  };
  const u25 = (m) => goalPred(m).ov["2.5"];
  const stK = (m) => {
    const s = stOf(m);
    return s && s.st == "in" ? "in" : s && s.st == "post" ? "post" : "pre";
  };
  const LBS = {
    rest: [["t", "Saat", 1], ["l", "Lig", 1], ["u25", "2,5 Üst oranı", 1], ["kg", "KG Var oranı", 1]],
    xg: [["gol", "Beklenen gol", -1], ["h", "Ev sahibi golü", -1], ["a", "Deplasman golü", -1], ["u25", "2,5 Üst %", -1], ["t", "Saat", 1]],
    kart: [["4.5", "4,5 Üst %", -1], ["3.5", "3,5 Üst %", -1], ["5.5", "5,5 Üst %", -1], ["m", "Beklenen kart", -1], ["t", "Saat", 1]],
  };
  const ligOpts = (L, f) => [["", "Tüm ligler"], ...[...new Set(L.map(f))].sort((a, b) => a.localeCompare(b, "tr")).map((x) => [x, x])];
  /* Sinyal kuralı (29 Aralık): oranı YORAN aralığında olan seçeneklerden modelin en olası bulduğu, maç başına bir tane (28 Aralık'ta aralık 1,90–2,10, 29 Aralık'ta 1,45–1,55'ti).
     1 Ocak: Tolga'nın isteğiyle ekranda %60'ın altı yazacak seçenekler sinyal olmaz (YMIN); gol, taraf ve kart için aynı. */
  const YORAN = [1.28, 1.42],
    YORAN2 = [1.9, 2.1],
    YORAN3 = [1.45, 1.55],
    YMIN = 60,
    yOk = (p, min = YMIN) => Math.round(p * 100) >= min,
    YSEC = ["Üst 2.5", "KG Var", "1", "2"],
    yAd = (B = YORAN) => `${oddf(B[0])}–${oddf(B[1])}`;
  /* 29 Aralık: Tolga lig başarısına göre eleme istedi. 19 Avrupa liginde 2017'den beri bu kurala uyan bahislerin tutma yüzdesi (az maçı olan lig ortalamaya çekilir);
     sayılar 1,28–1,42 oran içindir. Ligler 1,45–1,55'te seçildi; bu aralıkta yeniden seçmek kör testte daha iyi sonuç vermedi. Ölçülmemiş ligler ve kupalar sinyal vermez. Kart sinyali bu elemeye girmez. Hesap: isabet-testi/lig.py */
  const SIGL = {
    "İtalya Serie B": 70, "Yunanistan Süper Lig": 68, "İspanya LaLiga": 67, "Türkiye Süper Lig": 67, "İspanya LaLiga 2": 67, "Fransa Ligue 2": 66,
    "İtalya Serie A": 65, "İngiltere League One": 64, "Portekiz Liga": 64, "Fransa Ligue 1": 64, "İskoçya Premiership": 63,
  };
  /* LG: lig listesi (Geçmiş'teki karşılaştırma null verir, eleme yapılmaz) · I: maçın oranları (verilmezse yüklü oranlar) · B: oran aralığı (Geçmiş'teki karşılaştırma başka aralık verir) · MIN: en düşük model yüzdesi (Geçmiş'teki eski kurallarda 0) */
  function sigItems(m, I = iddI(m), B = YORAN, LG = SIGL, MIN = YMIN) {
    if (!(m.lh > 0 && m.la > 0) || (LG && !LG[comp(m)])) return [];
    const L = YSEC.filter((k) => I[k] >= B[0] - 1e-9 && I[k] <= B[1] + 1e-9).map((k) => ({ t: SIDEK.has(k) ? "s" : "g", k, p: legP(m, k) })).filter((x) => yOk(x.p, MIN));
    return L.length ? [L.reduce((a, b) => (b.p > a.p ? b : a))] : [];
  }
  const goalSigs = (m) => sigItems(m).filter((x) => x.t == "g"),
    sidePick = (m) => sigItems(m).find((x) => x.t == "s") || null;
  /* 28 Aralık'a kadarki kural (gol ≥ %70; maç sonucu ≥ %70, değilse çifte şans ≥ %80; olasılığı yüksek olan): Geçmiş'teki karşılaştırma için */
  function sigEski(m, I) {
    const g = homePick(m),
      s = sideEski(m),
      x = g && s ? (s.p > g.p ? s : g) : g || s;
    return x && I[x.k] > 1.001 ? [{ k: x.k, p: x.p }] : [];
  }
  const listSigs = (m) => sigItems(m);
  /* kart bahisleri (29 Aralık): oranı açılmış toplam kart Üst seçenekleri; Alt hiçbir yerde önerilmez (Tolga istemiyor). Sinyal: aynı oran aralığında modelin en olası bulduğu; golden ve taraftan ayrı satır */
  const kartP = (m, k) => {
    const u = (krt(m) || {}).u,
      c = k.split(" ");
    return !u || u[c[2]] == null ? null : c[1] == "Üst" ? u[c[2]] : 1 - u[c[2]];
  };
  const kartEn = (m, f) =>
    Object.keys((krt(m) || {}).o || {})
      .map((k) => ({ t: "k", k, p: kartP(m, k) }))
      .filter((x) => x.k.startsWith("Kart Üst") && x.p != null && f(x.k, iddO(m, x.k) || 0))
      .sort((a, b) => b.p - a.p)[0] || null;
  const kartSig = (m) => kartEn(m, (k, o) => o >= YORAN[0] - 1e-9 && o <= YORAN[1] + 1e-9 && yOk(kartP(m, k)));
  /* Tüm maçlar'daki kart satırı: 3,5 ve 4,5 çizgisinde en olası seçenek, listenin %60 sınırıyla */
  const kartBul = (m) => {
    const x = kartEn(m, (k, o) => o > 1.001 && /[34]\.5$/.test(k));
    return x && Math.round(x.p * 100) > 60 ? x : null;
  };
  const tumSigs = (m) => [...listSigs(m), kartSig(m)].filter(Boolean);
  /* maç başlığında hakem adı (belliyse) */
  const refLine = (m) => {
    const x = krt(m);
    return x && x.h ? `<div class="mhr">Hakem <b>${esc(x.h)}</b></div>` : "";
  };
  /* Ana sayfa: günün sinyalleri — gol, taraf ve kart sinyalleri tek listede */
  function banko(DM) {
    if (!DM.length) return "";
    const BM = new Map(),
      add = (m, it) => (BM.has(m.id) ? BM.get(m.id) : BM.set(m.id, { m, it: [] }).get(m.id)).it.push(it);
    DM.forEach((m) => listSigs(m).forEach((x) => add(m, { ...x, o: iddO(m, x.k), r: evalBet(x.k, stOf(m)) })));
    /* kart sinyali aynı maçta gol ya da taraf sinyali olsa da kendi satırında durur */
    const KS = DM.map((m) => ({ m, x: kartSig(m) })).filter((z) => z.x).map(({ m, x }) => ({ m, it: [{ ...x, o: iddO(m, x.k), r: evalBet(x.k, stOf(m)) }] })),
      nM = new Set([...BM.keys(), ...KS.map((z) => z.m.id)]).size,
      all = [...BM.values(), ...KS],
      nG = all.filter((x) => x.it.some((i) => i.t == "g")).length,
      nS = all.filter((x) => x.it.some((i) => i.t == "s")).length;
    const head = `<div class="bnh"><h2>${day == DAY.today ? "Günün sinyalleri" : esc(dayShort(day)) + " · sinyaller"}</h2><span>${all.length ? `${nM}/${DM.length} maçta sinyal · ${nG} gol, ${nS} taraf${KS.length ? `, <em class="ktx">${KS.length} kart</em>` : ""}` : "Bu gün sinyal yok."}</span></div>`;
    const kar = karne(day);
    if (!all.length) return `<section class="bnk">${head}${kar}</section>`;
    /* 24 Aralık: filtre çubuğu yok; sıralama sütun başlıklarından */
    const st = sgState("sig");
    all.forEach((x) => (x.p = Math.max(...x.it.map((i) => i.p))));
    const R = sgSort(all, st, (x) => ({ m: x.m, p: x.p, o: Math.max(0, ...x.it.map((i) => i.o || 0)) }));
    const row = (x) => (x.it.length == 1 ? sigRow(x.m, x.it[0].k, x.it[0].p, x.it[0].o, x.it[0].r, null, "") : sigRowG(x.m, x.it));
    const grp = `${sgHead(st, "sig")}<ol class="sgo2">${R.map(row).join("")}</ol>`;
    return `<section class="bnk">${head}${kar}${grp}</section>`;
  }
  function histSec(m) {
    const S = (typeof GS != "undefined" && GS[m.id]) || null;
    let rows = [];
    const R = (n, x) =>
      x
        ? `<tr><td>${n} <small>${x[0]} maç</small></td><td class="num">${f1(x[1])}</td><td class="num">${pc(x[2])}</td><td class="num">${pc(x[4])}</td></tr>`
        : "";
    if (S)
      rows = [
        R(esc(m.h) + " iç sahada", S.h),
        R(esc(m.a) + " deplasmanda", S.a),
        R(esc(m.h) + " son lig maçları", S.h6),
        R(esc(m.a) + " son lig maçları", S.a6),
        R("Aralarındaki maçlar (son 5 yıl)", S.hh),
        R("Lig ortalaması", S.lg),
      ];
    else {
      const k = STK[comp(m)],
        T = k && ST[k] ? ST[k].rows : null,
        f = (n) => T && T.find((r) => r[0] == n);
      const a = f(m.h),
        b = f(m.a);
      if (!a || !b) return "";
      const r = (n, x) =>
        `<tr><td>${n} <small>${x[1]} maç</small></td><td class="num">${f1((x[5] + x[6]) / x[1])}</td><td class="num">—</td><td class="num">—</td></tr>`;
      rows = [r(esc(m.h) + " (" + esc(comp(m)) + ")", a), r(esc(m.a) + " (" + esc(comp(m)) + ")", b)];
    }
    return `<section class="sec"><h3>Takımların maçlarında gol</h3><table class="stt"><thead><tr><th>Maçlar</th><th>Maç başı gol</th><th>2,5 Üst</th><th>KG Var</th></tr></thead><tbody>${rows.join("")}</tbody></table>
<p class="hint">Bu sezonun lig maçları (football-data.co.uk). Maç başı gol iki takımın toplam golüdür. ${S ? "" : "Avrupa kupası maçında yalnızca lig aşaması maçları var."}</p></section>`;
  }
  /* Karşılıklı gol (KG Var) satırı: olasılık, iddaa oranı, sonuç (kullanıcı isteği, 17 Aralık) */
  /* İlk yarı gol tahmini: M3'te takımların ilk yarı/ikinci yarı istatistiğinden, diğer modellerde maç golünün %44'ü */
  function iyBlock(m) {
    const it = m.ih + m.ia,
      p05 = 1 - Math.exp(-it);
    return `<li><span>İlk yarı</span><span><b class="nohi">${f1(it)}</b> gol, 0,5 Üst <b class="nohi">${pc(p05)}</b></span></li>`;
  }
  /* Durum sütunu (26 Aralık): yalnızca maç başlayınca görünür, her satırda aynı boyda tek rozet */
  const durTh = (st) => (st && st.s && st.st != "pre" ? "<th>Durum</th>" : "");
  const durTd = (st, rs) => (durTh(st) ? `<td>${rs ? `<span class="rs r${rs}">${BST[rs][0]}</span>` : "—"}</td>` : "");
  /* İlk yarı 1,5 Üst satırı (kullanıcı isteği, 18 Aralık): olasılık ilk yarı gol beklentisinden; iddaa oranı okunmuyor */
  function iyRow(m, st) {
    const it = m.ih + m.ia,
      pu = 1 - Math.exp(-it) * (1 + it),
      ht = st && st.ht,
      rs = ht ? (ht[0] + ht[1] >= 2 ? "W" : "L") : "";
    return `<tr class="${rs ? "b" + rs : ""}"><td><span class="opt"><span class="fav bfav" aria-hidden="true" style="visibility:hidden">${STAR}</span>İY 1,5 Üst${admStar(m, "İY Üst 1.5")}</span></td><td class="num">${pc(pu)}</td><td class="num">${stK(m) == "pre" ? '<span class="kyok">—</span>' : "—"}</td>${durTd(st, rs)}</tr>`;
  }
  /* geçmiş testteki isabet: tabloda değil, "Nasıl?" açıklamasında */
  const tstL = (L) => (L.length ? ` Testte tutma oranı: ${L.map((b) => `${esc(mkName(b[0]))} %${Math.round(b[1] * 100)} (${b[2]} maç)`).join(", ")}.` : "");
  function kgRow(m, st) {
    const k = "KG Var",
      sg = goalSigs(m).some((x) => x.k == k),
      pu = kgP(m),
      rs = evalBet(k, st),
      o = iddO(m, k);
    return `<tr class="${rs ? "b" + rs : ""}${sg ? " sgrow" : ""}"><td><span class="opt">${bfavBtn(m.id, k)}${sg ? "<b>KG Var</b>" + SGT : "KG Var"}${admStar(m, k)}</span></td><td class="num">${pc(pu)}</td><td class="num">${kupBtn(m, k, o)}</td>${durTd(st, rs)}</tr>`;
  }
  /* admin önerisi: seçilen seçeneğin yanında sarı yıldız (18 Aralık) */
  const admStar = (m, k) => {
    const T = typeof TIPS != "undefined" && TIPS[m.id];
    return T && T.k == k ? `<span class="ast" title="Editör önerisi${T.n ? ": " + esc(T.n) : ""}" aria-label="Editör önerisi"></span>` : "";
  };
  /* Gol, Taraf ve Kart sekmelerinde sinyal yazısı üstte değil, seçeneğin yanında (29 Aralık) */
  const SGT = '<em class="sgt">Sinyal</em>';
  /* Maç sayfası: taraf tahmini (22 Aralık) */
  function sideCard(m) {
    if (!(m.lh > 0 && m.la > 0)) return "";
    const P = sideP(m),
      st = stOf(m),
      S = sidePick(m),
      T = sideC().th || {};
    const tst = (k, p) => {
      const L = T[k.length == 2 ? "cs" : "ms"] || [];
      let x = null;
      L.forEach((r) => p >= r[0] - 1e-9 && r[1] >= 10 && (x = r));
      return x && [k, x[1], x[2] / x[1]];
    };
    const lab = { 1: esc(m.h) + " kazanır", X: "Beraberlik", 2: esc(m.a) + " kazanır", "1X": esc(m.h) + " kaybetmez", 12: "Beraberlik olmaz", X2: esc(m.a) + " kaybetmez" };
    const row = (k) => {
      const p = P[k],
        sg = S && S.k == k,
        rs = evalBet(k, st),
        o = iddO(m, k) || ((typeof IDD != "undefined" && IDD[m.id]) || {})[k];
      return `<tr class="${rs ? "b" + rs : ""}${sg ? " sgrow" : ""}"><td><span class="opt" title="${lab[k]}">${bfavBtn(m.id, k)}<span class="ol">${sg ? `<b>${esc(mkName(k))}</b>` : esc(mkName(k))}</span>${sg ? SGT : ""}${admStar(m, k)}</span></td><td class="num">${sg ? "<b>" + pc(p) + "</b>" : pc(p)}</td><td class="num">${kupBtn(m, k, o)}</td>${durTd(st, rs)}</tr>`;
    };
    const w = (x) => (x * 100).toFixed(1);
    return `<section class="pick sdc">
<div class="sdbar" role="img" aria-label="${esc(m.h)} %${Math.round(P[1] * 100)}, beraberlik %${Math.round(P.X * 100)}, ${esc(m.a)} %${Math.round(P[2] * 100)}"><i class="sd1" style="flex-grow:${w(P[1])}"></i><i class="sdx" style="flex-grow:${w(P.X)}"></i><i class="sd2" style="flex-grow:${w(P[2])}"></i></div>
<div class="sdlg"><span><b class="num nohi">${pc(P[1])}</b>${esc(m.h)}</span><span><b class="num nohi">${pc(P.X)}</b>Beraberlik</span><span><b class="num nohi">${pc(P[2])}</b>${esc(m.a)}</span></div>
<table class="stt" style="margin-top:10px"><thead><tr><th>Seçenek</th><th>Olasılık</th><th>${esc(osrc(m))}</th>${durTh(st)}</tr></thead><tbody>${["1", "X", "2", "1X", "12", "X2"].map(row).join("")}</tbody></table>${benzerTaraf(m)}
<p class="hint">Olasılıklar iki takımın beklenen golünden (${esc(m.h)} ${f1(m.lh)}, ${esc(m.a)} ${f1(m.la)}) hesaplanır; oran kullanılmaz. Sinyal, geçmiş başarısı yüksek liglerde oranı ${yAd()} arasında, olasılığı en az %${YMIN} olan seçenektir.${tstL(["1", "2", "1X", "X2"].map((k) => tst(k, P[k])).filter(Boolean).map((x) => [x[0], x[2], x[1]]))}</p></section>`;
  }
  function pickCard(m) {
    const G = goalPred(m),
      st = stOf(m),
      mx = Math.max(...G.d),
      lab = ["0", "1", "2", "3", "4", "5+"],
      S = goalSigs(m),
      fin = st && st.s && st.st != "pre" ? st.s[0] + st.s[1] : null;
    const row = (l) => {
      const pu = G.ov[l],
        k = "Üst " + l,
        sg = S.find((s) => s.k == k),
        rs = evalBet(k, st);
      return `<tr class="${rs ? "b" + rs : ""}${sg ? " sgrow" : ""}"><td><span class="opt">${bfavBtn(m.id, k)}${sg ? `<b>${esc(mkName(k))}</b>${SGT}` : esc(mkName(k))}${admStar(m, k)}</span></td><td class="num">${sg ? "<b>" + pc(pu) + "</b>" : pc(pu)}</td><td class="num">${kupBtn(m, k, ((typeof IDD != "undefined" && IDD[m.id]) || {})[k])}</td>${durTd(st, rs)}</tr>`;
    };
    return `<section class="pick">
<div class="sdbar" role="img" aria-label="Beklenen gol: ${esc(m.h)} ${f1(m.lh)}, ${esc(m.a)} ${f1(m.la)}"><i class="sd1" style="flex-grow:${(m.lh * 10).toFixed(1)}"></i><i class="sd2" style="flex-grow:${(m.la * 10).toFixed(1)}"></i></div>
<div class="sdlg"><span><b class="num nohi">${f1(m.lh)}</b>${esc(m.h)}</span><span><b class="num nohi">${f1(G.lam)}</b>${fin != null ? `<i class="nohi" style="font-style:normal">Beklenen · maçta ${fin}</i>` : "Beklenen gol"}</span><span><b class="num nohi">${f1(m.la)}</b>${esc(m.a)}</span></div>
<table class="stt" style="margin-top:10px"><thead><tr><th>Seçenek</th><th>Olasılık</th><th>${esc(osrc(m))}</th>${durTh(st)}</tr></thead><tbody>${LINES.map(row).join("")}${iyRow(m, st)}${kgRow(m, st)}${(() => {
      const T = typeof TIPS != "undefined" && TIPS[m.id];
      if (!T || !T.k || LINES.some((l) => "Üst " + l == T.k) || T.k == "KG Var" || T.k == "İY Üst 1.5") return "";
      const rs = evalBet(T.k, st);
      return `<tr class="${rs ? "b" + rs : ""}"><td><span class="opt"><span class="fav bfav" aria-hidden="true" style="visibility:hidden">${STAR}</span>${esc(tipName(T.k))}${admStar(m, T.k)}</span></td><td class="num">—</td><td class="num">—</td>${durTd(st, rs)}</tr>`;
    })()}</tbody></table>${benzerGol(m)}<p class="hint">Sinyal, geçmiş başarısı yüksek liglerde oranı ${yAd()} arasında, olasılığı en az %${YMIN} olan seçenektir. Benzer oranlı eski maçlar 2017'den beri 19 Avrupa liginden, bahis sitelerinin payı çıkarılmış oranlarına göre sayılır.${tstL([...LINES.map((l) => ["Üst " + l, btFor("Üst " + l, G.ov[l])]), ["KG Var", btFor("KG Var", kgP(m))]].filter((x) => x[1]).map(([k, b]) => [k, b[2], b[1]]))}${(() => {
      const L = typeof IDD != "undefined" && IDD[m.id] ? LINES.map((l) => [l, (IDD[m.id]["Üst " + l] || 0) > 1.001 && fairOf(m, l)]).filter((x) => x[1]) : [];
      return L.length ? ` Oranlardan pay çıkarılınca kalan olasılık: ${L.map(([l, f]) => `${esc(mkName("Üst " + l))} %${Math.round(f.p * 100)}`).join(", ")}.` : "";
    })()} <button class="sgo" data-ft="dogruluk">Model doğruluğu →</button></p></section>
<section class="pick gdc"><p class="gdh">Maçta kaç gol olur?</p>
<div class="gdb">${G.d.map((p, i) => `<div${p == mx ? ' class="on"' : ""}><b class="nohi">%${Math.round(p * 100)}</b><div class="gdc1"><i style="height:${((p / mx) * 100).toFixed(0)}%"></i></div><small class="nohi">${lab[i]}</small></div>`).join("")}</div>
${(() => {
      const SP = scorePred(m);
      return `<ul class="gsl"><li><span>En olası skor</span><span>${SP.slice(0, 3).map((x) => `<b class="nohi">${x[1]}-${x[2]}</b> ${pc(x[0])}`).join(" · ")}</span></li>${iyBlock(m)}</ul>`;
    })()}</section>`;
  }

  const oddf = (x) => x.toFixed(2).replace(".", ",");

  function modelSec(m) {
    const F_ = m.fm;
    if (!F_ && m.auto && m.notes && m.notes.length)
      return `<section class="sec"><h3>Gol beklentisi nasıl hesaplandı?</h3>${m.notes.map((n) => `<p class="emptyp">${esc(n)}</p>`).join("")}</section>`;
    if (!F_)
      return `<section class="sec"><h3>Gol beklentisi nasıl hesaplandı?</h3><p class="emptyp">${/UEFA/.test(comp(m)) ? "Avrupa kupası maçı: iki takımın bu sezonki lig aşaması maçlarından (son 5 Avrupa maçı) ve ülke ligi seviyesinden hesaplandı. Ülke liglerindeki son maçlar ve aralarındaki maçlar bu hesaba dahil değil." : "Bu maç eski yöntemle (sezon tablosu) hesaplandı."}</p></section>`;
    const r = (n, v, x) => `<span>${n}${x ? ` <small>${x}</small>` : ""}</span><b class="num">${v ? f1(v[0]) + " – " + f1(v[1]) : "—"}</b>`;
    if (F_.v == 3) {
      const hh = F_.hh,
        iy = F_.iy;
      return `<section class="sec"><h3>Gol beklentisi nasıl hesaplandı? · M3</h3><div class="xm"><span>${esc(m.h)} son ${F_.n10[0]} maç <small>attığı – yediği</small></span><b class="num">${f1(F_.s10[0])} – ${f1(F_.s10[1])}</b><span>${esc(m.a)} son ${F_.n10[1]} maç <small>attığı – yediği</small></span><b class="num">${f1(F_.s10[2])} – ${f1(F_.s10[3])}</b>${F_.sv ? `<span>${esc(m.h)} son ${F_.nv[0]} iç saha maçı <small>attığı – yediği</small></span><b class="num">${f1(F_.sv[0])} – ${f1(F_.sv[1])}</b><span>${esc(m.a)} son ${F_.nv[1]} deplasman maçı <small>attığı – yediği</small></span><b class="num">${f1(F_.sv[2])} – ${f1(F_.sv[3])}</b>` : ""}<span>Son maçlara göre <small>${F_.sv ? "son 10 maç ve iç saha/deplasman yarı yarıya; " : ""}(ev sahibinin attığı + konuğun yediği) / 2</small></span><b class="num">${f1(F_.c10[0])} – ${f1(F_.c10[1])}</b>${F_.sv ? `<span>xG <small>${F_.xg ? "maç başı ürettiği + rakibin izin verdiği / 2 · ağırlık %25" : "veri yok"}</small></span><b class="num">${F_.xg ? f1(F_.xg[0]) + " – " + f1(F_.xg[1]) : "—"}</b><span>Yorgunluk <small>son maçtan bu yana gün${F_.rest[2] ? ` · ${esc(F_.rest[2] < 0 ? m.h : m.a)} az dinlendi: hücum -%3, rakip +%3` : " · etkisi yok"}</small></span><b class="num">${F_.rest[0] == null ? "—" : F_.rest[0]} – ${F_.rest[1] == null ? "—" : F_.rest[1]}</b>` : ""}<span>Aralarındaki maçlar <small>${hh ? `son 7 yılda ${hh[1]} maç · ağırlık %${Math.round(hh[2] * 100)}` : "son 7 yılda maç yok"}</small></span><b class="num">${hh ? f1(hh[0]) + " gol" : "—"}</b><span>İlk yarı attığı – yediği <small>${esc(m.h)} · ${esc(m.a)}</small></span><b class="num">${f1(iy[0][0])}–${f1(iy[0][1])} · ${f1(iy[1][0])}–${f1(iy[1][1])}</b><span>Gollerin ilk yarı payı <small>iki takımın maçları · lig %${Math.round(iy[3] * 100)}</small></span><b class="num">%${Math.round(iy[2] * 100)}</b><span><b>Sonuç: ${esc(m.h)} – ${esc(m.a)}</b></span><b class="num">${f1(m.lh)} – ${f1(m.la)}</b><span><b>İlk yarı gol beklentisi</b></span><b class="num">${f1(m.ih + m.ia)}</b></div>
<p class="hint">M3 senin tarif ettiğin model: her takımın son 10 lig maçında attığı ve yediği gol ortalaması, ev sahibinin son 6 iç saha ve konuğun son 6 deplasman maçıyla yarı yarıya birleştirilir (az maçı olan takım lig ortalamasına çekilir). Ardından xG (%25), son 7 yıldaki tüm karşılaşmalarının gol ortalaması (maç sayısı arttıkça ağırlığı artar, en fazla %45) ve yorgunluk (3 gün ya da daha az dinlenip rakibinden 3+ gün az dinlenen takımın hücumu %3 düşer) eklenir; ilk yarı tahmini takımların ilk yarı / ikinci yarı gol dağılımından çıkar. xG ve yorgunluğun geçmiş verisi olmadığı için bu ikisi teste girmedi. Sonuç ×${String(F_.g).replace(".", ",")} ile ölçeklenir. Ayarlar 1 Kasım–6 Aralık maçlarıyla seçildi; bahis oranları kullanılmaz.</p></section>`;
    }
    if (F_.v == 2) {
      const W2 = F_.wt,
        pw = (x) => "%" + Math.round(x * 100),
        E = EF[m.id],
        hh = F_.hh;
      return `<section class="sec"><h3>Gol beklentisi nasıl hesaplandı?</h3><div class="xm">${r("Son 10 lig maçı: attığı ve yediği", F_.l10, `${pw(W2.l10)} · ${F_.n10[0]} ve ${F_.n10[1]} maç`)}${r("İç saha / deplasman gol karnesi", F_.ha, pw(W2.ha))}${r("Ligde attığı ve yediği (sezon)", F_.sz, pw(W2.sz))}${r("xG: maç başı ürettiği ve izin verdiği", F_.xg, F_.xg ? pw(W2.xg) : "veri yok")}<span>Aralarındaki maçlar <small>${hh ? `son 5 yılda ${hh[1]} maç, maç başı ${f1(hh[0])} gol · ağırlık ${pw(hh[2])}` : "son 5 yılda maç yok"}</small></span><b class="num">${hh ? f1(hh[0]) + " gol" : "—"}</b>${E ? r("Eksikler hesaba katılmadan", E.b, "") : ""}<span><b>Sonuç: ${esc(m.h)} – ${esc(m.a)}</b></span><b class="num">${f1(m.lh)} – ${f1(m.la)}</b><span><b>Toplam gol beklentisi</b></span><b class="num">${f1(m.lh + m.la)}</b></div>
<p class="hint">Her satır iki takımın o veriye göre atacağı gol sayısıdır (ev sahibi – konuk); lig ortalamasına göre hücum ve savunma gücü çarpılarak bulunur, az maçlı takımlar lig ortalamasına çekilir. Dört bileşen yüzdeleriyle birleştirilir; sonra toplam gol, aralarındaki son 10 maçın (yalnızca son 5 yıl) maç başı golüne doğru en fazla %20 çekilir. Önemli sakat ve cezalılar varsa etkileri en son uygulanır. Ağırlıklar 1 Kasım–6 Aralık maçlarıyla seçildi; bahis oranları kullanılmaz.</p></section>`;
    }
    const W = F_.wt || { tb: F_.xg ? 0.3 : 0.45, fo: F_.xg ? 0.35 : 0.55, xg: F_.xg ? 0.35 : 0, sh: 0 },
      pw = (x) => "%" + Math.round(x * 100);
    return `<section class="sec"><h3>Gol beklentisi nasıl hesaplandı?</h3><div class="xm">${r("Sezon tablosu (iç saha / deplasman)", F_.tb, pw(W.tb))}${r("Son 6 lig maçı formu", F_.fo, pw(W.fo))}${r("xG (gol beklentisi verisi)", F_.xg, F_.xg ? pw(W.xg) : "veri yok")}${F_.wt ? r("İsabetli şut modeli", F_.sh, F_.sh ? pw(W.sh) : "veri yok") : ""}${r("Aralarındaki son maçlar", F_.hh ? [F_.hh[0], F_.hh[1]] : null, F_.hh ? `${F_.hh[2]} maç · %${Math.round(F_.w * 100)}` : "maç yok")}${(() => {
      const E = EF[m.id];
      return E ? r("Eksikler hesaba katılmadan", E.b, "") : "";
    })()}<span><b>Sonuç: takım gol beklentileri</b></span><b class="num">${f1(m.lh)} – ${f1(m.la)}</b><span><b>Toplam gol beklentisi</b></span><b class="num">${f1(m.lh + m.la)}</b></div>
<p class="hint">Önce sezon tablosu, son 6 lig maçı${F_.wt ? ", isabetli şut" : ""} ve xG modelleri ağırlıklarıyla birleştirilir, sonra aralarındaki son maçların ortalaması (maç sayısına göre en fazla %25) eklenir. Varsa eksik oyuncu etkisi en son uygulanır. Bahis oranları ve Sportradar olasılıkları kullanılmaz.</p></section>`;
  }

  function dayStrip() {
    const ds = DAY.days || [DAY.today];
    return `<div class="dsr"><div class="dsw"><button type="button" class="dok" data-dk="-1" aria-label="Önceki günler">‹</button><nav class="days${ds.length > 5 ? " d7" : ""}" aria-label="Gün seç">${ds
      .map((k) => {
        const n = M.filter((m) => (m.g || DAY.today) == k).length,
          p = dP(k);
        return `<button data-day="${k}" class="${k < DAY.today ? "past" : ""}" aria-pressed="${k == day}" aria-label="${esc(dayLong(k))}, ${n} maç"><small>${k == DAY.today ? "Bugün" : k == yday() ? "Dün" : GK[p.w]}</small><b class="num">${p.d}</b><em class="num ${n ? "" : "z"}">${n}</em></button>`;
      })
      .join("")}</nav><button type="button" class="dok" data-dk="1" aria-label="Sonraki günler">›</button></div>${editorBant()}</div>`;
  }
  /* editörün seçtiği, henüz başlamamış maçlar kayan yazıda; öneri yoksa alan boş kalır */
  /* saati gelen maç, canlı skor henüz gelmemiş olsa da başlamış sayılır (saatler Türkiye saati) */
  const basladi = (m) => stK(m) != "pre" || (/^\d\d:\d\d$/.test(m.t || "") && Date.now() >= Date.parse(`${m.g || DAY.today}T${m.t}:00+03:00`));
  const bantL = () =>
    Object.entries(typeof TIPS != "undefined" ? TIPS : {})
      .map(([id, t]) => ({ m: M.find((x) => x.id == id), t }))
      .filter(({ m, t }) => m && t && t.k && (m.g || DAY.today) >= DAY.today && !basladi(m))
      .sort((a, b) => ((a.m.g || DAY.today) + (a.m.t || "")).localeCompare((b.m.g || DAY.today) + (b.m.t || "")));
  /* sayfa açık dururken başlayan maç da çıkar */
  setInterval(() => {
    const e = app.querySelector(".ebt");
    if (!e || e.dataset.l == bantL().map((x) => x.m.id).join()) return;
    e.outerHTML = editorBant();
    wireRows(app);
  }, 15e3);
  function editorBant() {
    const L = bantL();
    if (!L.length) return "";
    const it = ({ m, t }, x) => {
      const g = m.g || DAY.today,
        o = iddO(m, t.k);
      return `<button type="button" data-id="${esc(m.id)}"${SIDEK.has(t.k) ? ' data-oz="taraf"' : ' data-oz="gol"'}${x ? ' tabindex="-1"' : ""}><small>${g == DAY.today ? "" : esc(dayShort(g)) + " "}${esc(m.t || "")}</small> <b>${esc(m.h)} – ${esc(m.a)}</b> <span>${esc(tipName(t.k))}${o && o > 1.001 ? " · " + oddf(o) : ""}</span></button>`;
    };
    /* süre yazının uzunluğuna göre; sayfa yenilenince kaldığı yerden sürer */
    const sn = Math.max(14, Math.round(L.reduce((n, { m }) => n + m.h.length + m.a.length + 24, 0) / 5));
    return `<section class="ebt" data-l="${esc(L.map((x) => x.m.id).join())}" aria-label="Editörün seçtiği maçlar"><h2>Editörün seçtikleri</h2><div class="ebw"><div class="ebk" style="animation-duration:${sn}s;animation-delay:-${((Date.now() / 1000) % sn).toFixed(1)}s"><div>${L.map((x) => it(x)).join("")}</div><div aria-hidden="true">${L.map((x) => it(x, 1)).join("")}</div></div></div></section>`;
  }

  let FAV = []; /* profil yüklenince doldurulur (bkz. Profil bölümü) */
  const isFav = (id) => FAV.includes(id);

  const STAR =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.7l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>';
  const bfavBtn = (id, k) => {
    const key = id + "~" + k,
      on = typeof PS != "undefined" && PS.bets && !!PS.bets[key];
    return `<button class="fav bfav${on ? " on" : ""}" type="button" data-bfav="${esc(key)}" aria-pressed="${on}" aria-label="${on ? "Bahsi favorilerden çıkar" : "Bahsi favorilere ekle"}">${STAR}</button>`;
  };
  /* ===== Kupon (22 Aralık): kullanıcı seçeneklere dokunarak kendi kuponunu kurar ===== */
  const KPK = "iko-kupon";
  let KUP = (() => {
    try {
      const j = JSON.parse(localStorage.getItem(KPK) || "{}");
      return { legs: Array.isArray(j.legs) ? j.legs.filter((x) => x && x.id && x.k) : [], st: +j.st > 0 ? +j.st : 100, n: typeof j.n == "string" ? j.n.slice(0, 40) : "", eid: j.eid || "" };
    } catch (e) {
      return { legs: [], st: 100, n: "", eid: "" };
    }
  })();
  const kupHas = (id, k) => KUP.legs.some((x) => x.id == id && x.k == k);
  /* gol tahmini tablosundaki oran hücresi: dokununca kupona ekler (maç başlamadıysa) */
  const kupBtn = (m, k, o, extra) => {
    const h = hareket(m, k),
      txt = o == null ? "—" : o <= 1.001 ? "kapalı" : oddf(o) + h;
    if (stK(m) != "pre" || (o != null && o <= 1.001)) return txt + (extra || "");
    const on = kupHas(m.id, k);
    return `<button type="button" class="kadd${on ? " on" : ""}" data-kup="${esc(m.id + "~" + k)}" aria-pressed="${on}" aria-label="${esc(mkName(k))} kupona ${on ? "eklendi, çıkarmak için dokun" : "ekle"}">${txt}<i aria-hidden="true">${on ? "✓" : "+"}</i></button>${extra || ""}`;
  };
  const favBtn = (id) =>
    `<button class="fav${isFav(id) ? " on" : ""}" type="button" data-fav="${id}" aria-pressed="${isFav(id)}" aria-label="${isFav(id) ? "Favorilerden çıkar" : "Favorilere ekle"}">${STAR}</button>`;
  /* 2 Ocak: maç sayfasında paylaş düğmesi (yıldızın solunda) */
  const shrBtn = (id) =>
    `<button class="fav shr" type="button" data-shr="${esc(id)}" aria-label="Maçı paylaş"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14.5V3.5M8 7.2l4-3.9 4 3.9M7.5 10.5H5.5v9.5h13v-9.5h-2"/></svg></button>`;
  const trn = (t) =>
    (t || "")
      .toLocaleLowerCase("tr")
      .replace(/ç/g, "c")
      .replace(/ğ/g, "g")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ş/g, "s")
      .replace(/ü/g, "u")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
  let Q = "",
    DISI = false; /* seçili günün listelerde çıkmayan maçları açık mı */
  /* 29 Aralık: arama listelere girmeyen maçları da bulur. Kelimeler sırasız aranır, önce kelime başı, sonuç yoksa kelime içi denenir.
     Yaklaşan maçlar en yakından, bitenler en yeniden; analizi olmayan iddaa maçları oranlarıyla en altta */
  const ARK = { gs: "galatasaray", fb: "fenerbahce", bjk: "besiktas", ts: "trabzonspor", psg: "paris saint germain" };
  const arn = (t) =>
    trn(t)
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  function araBul(q, L, ad) {
    const W = arn(q)
      .split(" ")
      .flatMap((w) => (ARK[w] || w).split(" "))
      .filter((w) => w && w != "vs");
    if (!W.length) return [];
    const H = L.map((x) => [x, " " + arn(ad(x))]),
      bas = H.filter(([, h]) => W.every((w) => h.includes(" " + w)));
    return (bas.length ? bas : H.filter(([, h]) => W.every((w) => h.includes(w)))).map(([x]) => x);
  }
  const zam = (m) => (m.g || DAY.today) + (m.t || "");
  function restTbl(L) {
    const od = (o, k) => (o && o[k] > 1.001 ? oddf(o[k]) : "—");
    return `<table class="rst ark"><thead><tr><th>Maç</th><th class="num">1</th><th class="num">X</th><th class="num">2</th><th class="num">2,5 Üst</th><th class="num">KG Var</th></tr></thead><tbody>${L.map((x) => `<tr><td><b>${esc(x.h)} – ${esc(x.a)}</b><small>${esc(dayShort(x.g))} · ${esc(x.t)} · ${esc(x.l)}</small></td>${["1", "X", "2", "Üst 2.5", "KG Var"].map((k) => `<td class="num">${od(x.o, k)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  function searchHTML(q) {
    if (!q.trim()) return "";
    const R = araBul(q, M, (m) => `${m.h} ${m.a} ${kisaAd(m.h)} ${kisaAd(m.a)} ${comp(m)}`),
      bitti = (m) => stK(m) == "post" || (m.g || DAY.today) < DAY.today,
      Y = R.filter((m) => !bitti(m)).sort((a, b) => zam(a).localeCompare(zam(b))),
      B = R.filter(bitti).sort((a, b) => zam(b).localeCompare(zam(a))),
      X = araBul(q, (typeof IX != "undefined" ? IX : []).filter((x) => x.g >= DAY.today), (x) => `${x.h} ${x.a} ${x.l}`).sort((a, b) => zam(a).localeCompare(zam(b))),
      sec = (ad, n, h) => (n ? `<section class="grp srch"><div class="gh" style="--gc:#888"><h2>${ad}</h2><span>${n} maç</span></div>${h}</section>` : ""),
      sat = (L) => {
        const f = FLAT;
        FLAT = true;
        const h = L.map((m) => rowHTML(m, 1)).join("");
        FLAT = f;
        return h;
      };
    if (!R.length && !X.length) return `<section class="grp srch"><p class="emptyp" style="padding:14px 4px">“${esc(q.trim())}” için maç bulunamadı. Aramada son 10 günün ve önümüzdeki 4 günün maçları var.</p></section>`;
    return (
      sec("Yaklaşan maçlar", Y.length, sat(Y)) +
      sec("Biten maçlar", B.length, sat(B)) +
      sec("Analizi olmayan maçlar", X.length, `<p class="arn">Bu maçlar için takım verimiz yok; yalnızca iddaa oranları gösterilir.</p>${restTbl(X.slice(0, 60))}`)
    );
  }
  function favHTML() {
    const L = M.filter((m) => isFav(m.id)).sort((a, b) => (a.g || "").localeCompare(b.g || "") || a.t.localeCompare(b.t));
    if (!L.length) return "";
    return `<section class="grp favs"><div class="gh" style="--gc:var(--ac)"><h2>★ Favorilerim</h2><span>${L.length} maç</span></div>${L.map((m) => rowHTML(m, 1)).join("")}</section>`;
  }
  function wireRows(root) {
    root.querySelectorAll("[data-id]").forEach((b) => {
      if (b.dataset.w) return;
      b.dataset.w = 1;
      b.addEventListener("click", () => go(b.dataset.id == "ozel" ? "ozel" : "mac-" + b.dataset.id, false, b.dataset.oz || (b.closest("li.tf") ? "taraf" : b.closest("li.kt") ? "kart" : "")));
    });
  }
  /* ===== Tek kelimelik takım adı (26 Aralık): listede tek satıra sığmayan ad kısalır.
     Aynı kelimeye düşen takımlar baş harfle ayrılır (M.City, M.United); tam ad title'da kalır. ===== */
  const KISA = {
    "Manchester City": "Man.City", "Manchester United": "Man.United", "Melbourne City FC": "Mel.City", "Newcastle United": "Newcastle", "Newcastle Jets": "Jets", "Lincoln City": "Lincoln",
    "FC Den Bosch": "Bosch", "JEF United Ichihara-Chiba": "JEF", "Red Star FC 93": "R.Star", "Racing Club de France": "Racing",
    "Real Madrid": "R.Madrid", "Deportivo La Coruña": "Deportivo", "Atlético Madrid": "Atlético", "Aston Villa": "Villa", "Crystal Palace": "Palace", "Nottingham Forest": "Forest", "West Ham United": "W.Ham", "West Ham": "W.Ham",
    "West Bromwich Albion": "W.Bromwich", "Queens Park Rangers": "QPR", "Queen's Park": "Q.Park", "ADO Den Haag": "Haag", "Go Ahead Eagles": "Eagles", "Club Brugge": "Brugge", "Cercle Brugge KSV": "Cercle",
    "Union Berlin": "U.Berlin", "Milton Keynes Dons": "MK.Dons", "Adana Demirspor": "Demirspor", "Fatih Karagümrük": "Karagümrük", "Borussia Dortmund": "Dortmund", "Borussia Mönchengladbach": "Gladbach",
  };
  const KEK = new Set("fc sc afc cf ac as rc cd cp fk sk sv us kv kvc ksv mvv vfl vfb tsv tsg spvgg jk if bk ff raal kulübü futbol spor belediyespor 1".split(" "));
  const KGEN = new Set("real racing sporting stade union royal club new west de la le go saint st st. rayo standard inter eintracht hellas athletic atletico red gil greuther deportivo universitatea estrela santa sant juve pays al central western olympique".split(" "));
  let KAD = null, KADn = 0;
  function kisaAd(n) {
    if (!KAD || KADn != M.length) {
      KADn = M.length;
      KAD = {};
      const all = [...new Set(M.flatMap((m) => [m.h, m.a]))],
        lo = (x) => x.toLocaleLowerCase("tr"),
        parts = (x) => {
          const w = x.split(/\s+/),
            y = w.filter((z) => !KEK.has(lo(z).replace(/\.$/, "")) && !/^['’]?\d+$/.test(z));
          return y.length ? y : w;
        },
        first = (x) => {
          const w = parts(x);
          return KISA[x] || (w.length > 1 && KGEN.has(lo(w[0])) ? w[w.length - 1] : w[0]);
        },
        cnt = {};
      /* tek kelimelik tam adlar (Inter, Dundee) sahibinindir */
      const own = new Set(all.filter((x) => !/\s/.test(x)).map(lo));
      all.forEach((x) => (cnt[lo(first(x))] = (cnt[lo(first(x))] || 0) + 1));
      all.forEach((x) => {
        const f = first(x),
          w = parts(x);
        KAD[x] = !/\s/.test(x) || KISA[x] || (cnt[lo(f)] == 1 && !own.has(lo(f))) ? (/\s/.test(x) ? f : x) : w.length > 1 ? w[0][0] + "." + w[w.length - 1] : x;
      });
      /* kısaltma da çakışırsa tam ad kalır */
      const c2 = {};
      all.forEach((x) => (c2[lo(KAD[x])] = (c2[lo(KAD[x])] || 0) + 1));
      all.forEach((x) => c2[lo(KAD[x])] > 1 && (KAD[x] = x));
    }
    return KAD[n] || n;
  }
  /* önce hepsi tam adla ölçülür, sonra yalnızca taşanlar kısalır */
  function adSigdir() {
    const L = [...app.querySelectorAll(".srw .sm > b > span, .rw .tm .n > .nm")];
    if (!L.length) return;
    L.forEach((e) => {
      e.classList.remove("dar");
      if (e.dataset.ad == null) e.dataset.ad = e.textContent;
      else if (e.textContent != e.dataset.ad) e.textContent = e.dataset.ad;
    });
    /* scrollWidth yuvarlanır, yarım piksellik taşmayı kaçırır; yazının kendisi ölçülür */
    const R = document.createRange(),
      tasar = (e) => {
        const b = e.classList.contains("nm") ? e : e.parentElement;
        R.selectNodeContents(b);
        return b.clientWidth && R.getBoundingClientRect().right > b.getBoundingClientRect().right + 0.1;
      };
    const T = L.filter(tasar);
    T.forEach((e) => {
      const k = kisaAd(e.dataset.ad);
      if (k != e.dataset.ad) (e.textContent = k), (e.title = e.dataset.ad);
    });
    /* tek kelimeyken de sığmayan ad (dar telefonda Gençlerbirliği) küçük harfle yazılır */
    const D = T.filter(tasar);
    D.forEach((e) => e.classList.add("dar"));
  }
  {
    let w = 0,
      f = 0;
    const plan = () => f || (f = requestAnimationFrame(() => ((f = 0), adSigdir(), (w = innerWidth), mo.takeRecords())));
    const mo = new MutationObserver(plan);
    mo.observe(app, { childList: true, subtree: true });
    addEventListener("resize", () => innerWidth != w && plan());
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(plan);
  }
  /* biten maçın bahis sonucu: sinyal varsa sinyaller (hepsi kazandıysa W, biri kaybettiyse L), yoksa 2,5 Üst */
  /* bültende KG Var: başlamış maçta sonuç ve oran (olasılık zaten sağdaki kutuda) */
  
  function rowRes(m) {
    const st = stOf(m);
    if (!st || st.st != "post" || !st.s) return null;
    /* 20 Aralık: çubuk rengi satırdaki seçili kutuya (en yüksek yüzde) göre */
    const r = evalBet(rowPick(m).k, st);
    return r == "W" || r == "L" ? r : null;
  }
  /* Satır çubuğu rengi (18 Aralık): başlamamış gri, oynanıyor sarı, kazandı yeşil, kaybetti kırmızı */
  const BARC = { pre: "#8e8e93", in: "#f5c518", W: "#1f9d55", L: "#d93a3a" };
  function barCol(m, r) {
    const st = stOf(m);
    if (st && st.st == "in") return BARC.in;
    if (st && st.st == "post" && st.s) {
      const x = r === undefined ? rowRes(m) : r;
      return x == "W" ? BARC.W : x == "L" ? BARC.L : BARC.pre;
    }
    return BARC.pre;
  }
  let FLAT = false; /* düz (lige göre gruplanmamış) listede satırda lig adı yazılır */
  /* 22 Aralık: bülten satırı sinyal satırıyla aynı görünümde — maçın en olası gol seçeneği */
  /* 26 Aralık: Günün sinyalleri'nde duran maçlar ve en yüksek tercihi ekranda %60 ve altı yazacak maçlar Tüm maçlar listesine girmez (aramada bulunur) */
  const bulVar = (m) => Math.round(rowPick(m).p * 100) > 60 && !tumSigs(m).length;
  function bulRow({ m, x }) {
    return sigRow(m, x.k, x.p, iddO(m, x.k), evalBet(x.k, stOf(m)), null, x.t == "k" ? "" : null);
  }
  function rowHTML(m, sd) {
    const H = tcol(m.h, 0),
      A = tcol(m.a, 1),
      rc = barCol(m);

    return `<div class="rw"><button class="row" style="--c1:${rc || H[0]};--c2:${rc || A[0]}" data-id="${m.id}" aria-label="${esc(m.h)} – ${esc(m.a)} analizini aç"><div class="tm">${scoreTag(m)}<span class="t">${sd ? esc(dayShort(m.g || DAY.today)) + " · " : ""}${esc(m.t)} · ${esc(FLAT ? comp(m) : m.c.split(" · ")[1] || "")}${tipChip(m)}</span>${(() => {
      /* 22 Aralık: beklenen skor takım adlarının yanında */
      const sp = scorePred(m)[0];
      return `<span class="n">${tlg(m.h)}<span class="nm">${esc(m.h)}</span><em class="xg num" title="Beklenen skor ${sp[1]}-${sp[2]}" aria-label="beklenen gol ${sp[1]}">${sp[1]}</em></span><span class="n">${tlg(m.a)}<span class="nm">${esc(m.a)}</span><em class="xg num" title="Beklenen skor ${sp[1]}-${sp[2]}" aria-label="beklenen gol ${sp[2]}">${sp[2]}</em></span>`;
    })()}${typeof OZ != "undefined" && OZ[m.id] && (OZ[m.id].tag || OZ[m.id].d) ? `<span class="ozc${OZ[m.id].d ? " d" : ""}">${OZ[m.id].d ? "Derbi" : ""}${OZ[m.id].d && OZ[m.id].tag ? " · " : ""}${esc(OZ[m.id].tag || "")}</span>` : ""}</div><div class="od">${(() => {
      /* 20 Aralık: en yüksek yüzdeli kutu seçili; maç bitince tuttuysa yeşil, tutmadıysa kırmızı */
      const G = goalPred(m),
        pk = rowPick(m),
        r = evalBet(pk.k, stOf(m)),
        pre = stK(m) == "pre",
        bx = (k, lbl, p) => `<div class="${k == pk.k ? "top" + (r ? " r" + r : "") : ""}${pre && kupHas(m.id, k) ? " kin" : ""}"${pre ? ` data-kup="${esc(m.id + "~" + k)}"` : ""}><small>${lbl}</small><b class="num">${pc(p)}</b></div>`;
      return `<div><small>Gol</small><b class="num">${f1(G.lam)}</b></div>${bx("Üst 2.5", "2,5 Üst", G.o25)}${bx("Üst 3.5", "3,5 Üst", G.o35)}${bx("KG Var", "KG Var", kgP(m))}`;
    })()}</div></button>${favBtn(m.id)}</div>`;
  }

  /* ===== canlı skor ve tahmin kontrolü ===== */
  const LV2 = {};
  /* biten maçta kart puanı (sarı 1, kırmızı 2) varsa duruma eklenir */
  const krt = (m) => (typeof KRT != "undefined" && KRT[m.id]) || null;
  const stOf = (m) => {
    const s = LV2[m.id] || (typeof LIVE != "undefined" && LIVE[m.id]) || null,
      k = s && s.st == "post" ? krt(m) : null;
    return k && k.r ? { ...s, kr: k.r } : s;
  };

  const EVI = { g: "⚽", o: "⚽", p: "⚽", y: '<span class="cd y"></span>', r: '<span class="cd r"></span>' };
  function evList(m) {
    const st = stOf(m);
    if (!st || !st.s || st.st == "pre") return "";
    const ev = st.ev || [];
    const mn = (e) => parseInt(e.m) || 999;
    const col = (t) =>
      ev
        .filter((e) => e.t == t)
        .sort((a, b) => mn(a) - mn(b))
        .map(
          (e) =>
            `<li class="e${e.k}">${t == "a" ? `<span>${esc(e.p || "")}${e.k == "o" ? " (k.k.)" : e.k == "p" ? " (pen.)" : ""}</span><em class="num">${esc(e.m || "")}</em>${EVI[e.k]}` : `${EVI[e.k]}<em class="num">${esc(e.m || "")}</em><span>${esc(e.p || "")}${e.k == "o" ? " (k.k.)" : e.k == "p" ? " (pen.)" : ""}</span>`}</li>`,
        )
        .join("");
    const cc =
      st.y || st.r
        ? `<div class="cdsum"><span>${EVI.y}${st.y ? st.y[0] : "–"}${st.r && st.r[0] ? " " + EVI.r + st.r[0] : ""}</span><small>Kartlar</small><span>${st.r && st.r[1] ? EVI.r + st.r[1] + " " : ""}${EVI.y}${st.y ? st.y[1] : "–"}</span></div>`
        : "";
    return ev.length || cc ? `<div class="evs"><ul>${col("h")}</ul><ul class="ra">${col("a")}</ul></div>${cc}` : "";
  }
  function evalBet(k, st) {
    if (!st || st.st == "pre" || !st.s) return null;
    /* 1 Ocak: uzatmaya giden maçta bahis 90 dakikanın skoruyla sonuçlanır (n9); 0 ise o skor bilinmiyor */
    const uz = st.n9 !== undefined && st.n9 !== null,
      fin = st.st == "post" || uz;
    let h,
      a,
      dec = fin,
      key = k;
    /* 25 Aralık: kart bahsi yalnızca maç bitip kart puanı gelince sonuçlanır */
    let mm = k.match(/^(Korner|Kart) (Üst|Alt) (\d+\.\d)$/);
    if (mm) {
      const v = mm[1] == "Korner" ? st.c : st.st == "post" ? st.kr : null;
      if (!v) return null;
      const t = v[0] + v[1],
        n = +mm[3];
      /* sayılar uzatmayı da kapsar: çizgi aşılmadıysa kesin, aşıldıysa ne zaman aşıldığı bilinmez */
      if (uz && (t > n || st.st != "post")) return null;
      return mm[2] == "Üst" ? (t > n ? "W" : fin ? "L" : "l") : t > n ? "L" : fin ? "W" : "w";
    }
    if (/^İY /.test(k)) {
      key = k.slice(3);
      if (st.ht && (fin || (st.per || 1) >= 2)) {
        [h, a] = st.ht;
        dec = true;
      } else {
        /* maç bitti ama ilk yarı skoru yok: sonuç bilinmiyor */
        if (fin) return null;
        [h, a] = st.s;
        dec = false;
      }
    } else if (uz) {
      if (!st.n9) return null;
      [h, a] = st.n9;
    } else [h, a] = st.s;
    const t = h + a,
      res = (c) => (dec ? (c ? "W" : "L") : c ? "w" : "l");
    switch (key) {
      case "1":
        return res(h > a);
      case "X":
        return res(h == a);
      case "2":
        return res(a > h);
      case "1X":
        return res(h >= a);
      case "X2":
        return res(a >= h);
      case "12":
        return res(h != a);
      case "KG Var":
        return h > 0 && a > 0 ? "W" : dec ? "L" : "l";
      case "KG Yok":
        return h > 0 && a > 0 ? "L" : dec ? "W" : "w";
    }
    mm = key.match(/^(Üst|Alt) (\d\.\d)$/);
    if (mm) {
      const n = +mm[2];
      return mm[1] == "Üst" ? (t > n ? "W" : dec ? "L" : "l") : t > n ? "L" : dec ? "W" : "w";
    }
    return null;
  }
  const BST = { W: ["Kazandı", "✓"], w: ["Kazanıyor", "●"], l: ["Kaybediyor", "●"], L: ["Kaybetti", "✗"] };
  
  const scoreTag = (m) => {
    const st = stOf(m);
    if (!st || st.st == "pre" || !st.s) return "";
    return `<span class="lsc${st.st == "in" ? " on" : ""}">${st.st == "in" ? `<i></i>${esc(st.min || "canlı")}` : "MS"} <b class="num">${st.s[0]}-${st.s[1]}</b></span>`;
  };
  /* 21 Aralık: tarayıcıdan ESPN'e sorulmuyor (ESPN tarayıcı isteklerini CORS ile engelliyor); canlı skorları sunucu getiriyor */
  /* biten maçların skorları tarayıcıda 3 gün saklanır (sunucu gecikse bile sayfa yenilenince kaybolmasın) */
  const LVK = "lv2fin";
  try {
    const sv = JSON.parse(localStorage.getItem(LVK) || "{}"),
      lim = Date.now() - 3 * 864e5;
    for (const k in sv) if (sv[k].at > lim && !(typeof LIVE != "undefined" && LIVE[k] && LIVE[k].st == "post")) LV2[k] = sv[k].o;
  } catch (e) {}
  
  
  
  

  /* Kalabalık günlerde bülteni kısalt: sinyallerde ilk 5, tüm maçlarda ilk 20 maç */
  const OPEN = new Set();
  function shorten(DM) {
    const more = (box, items, key, n, label) => {
      if (items.length <= n) return;
      const open = OPEN.has(key);
      items.forEach((el, i) => i >= n && el.classList.toggle("xr", !open));
      const b = document.createElement("button");
      b.type = "button";
      b.className = "more";
      b.textContent = open ? "Daha az göster" : `${label} (${items.length - n} daha)`;
      b.onclick = () => {
        OPEN.has(key) ? OPEN.delete(key) : OPEN.add(key);
        const op = OPEN.has(key);
        items.forEach((el, i) => i >= n && el.classList.toggle("xr", !op));
        b.textContent = op ? "Daha az göster" : `${label} (${items.length - n} daha)`;
        if (!op) box.scrollIntoView({ block: "start" });
      };
      box.appendChild(b);
    };
    app.querySelectorAll(".bnk:not(.kpn):not(.bul)").forEach((sec) => {
      const ol = sec.querySelector("ol");
      if (!ol) return;
      const key = day + (sec.classList.contains("vbk") ? ":val" : ":sig");
      const wrap = document.createElement("div");
      ol.after(wrap);
      more(wrap, [...ol.children], key, 5, "Tümünü göster");
    });
    app.querySelectorAll(".grp").forEach((g) => more(g, [...g.querySelectorAll(":scope > .rw, :scope > ol > li.sgr")], day + ":flat", 20, "Tüm maçlar"));
  }
  /* Bültenin geri kalanı (20 Aralık): modelin kapsamadığı iddaa maçları; yalnızca oranlar, analiz yok */
  function restSec(d) {
    const L0 = (typeof IX != "undefined" ? IX : []).filter((x) => x.g == d);
    if (!L0.length) return "";
    const rbar = lbar("rest", [{ k: "lg", l: "Lig", o: ligOpts(L0, (x) => x.l) }], LBS.rest),
      rs = lbs("rest");
    const ov = (x, k) => (x.o && x.o[k] > 1.001 ? x.o[k] : null);
    const L = lbSort(rs.f.lg ? L0.filter((x) => x.l == rs.f.lg) : L0, (x) => (rs.s == "u25" ? ov(x, "Üst 2.5") : rs.s == "kg" ? ov(x, "KG Var") : rs.s == "l" ? x.l + x.t : x.t), rs.d);
    const G = new Map();
    if (rs.s == "u25" || rs.s == "kg") G.set(LBS.rest.find((x) => x[0] == rs.s)[1] + " sırasıyla", L);
    else L.forEach((x) => (G.get(x.l) || G.set(x.l, []).get(x.l)).push(x));
    const od = (o, k) => (o && o[k] > 1.001 ? oddf(o[k]) : "—");
    return `<details class="rest"${LB.restOpen ? " open" : ""}><summary><b>Bültenin geri kalanı</b><span>${L0.length} maç · ${new Set(L0.map((x) => x.l)).size} lig · yalnızca oranlar</span></summary><p class="hint">Bu maçlar için takım verimiz olmadığından analiz ve sinyal yok; yalnızca saat ve oranlar gösterilir. Lig adları Mackolik'ten eşlenir.</p>${lbN(rbar, L.length, "maç")}${[...G.entries()]
      .sort((p, q) => (rs.s == "u25" || rs.s == "kg" ? 0 : ((p[0] == "Diğer") - (q[0] == "Diğer") || p[0].localeCompare(q[0], "tr") * (rs.s == "l" ? rs.d : 1))))
      .map(
        ([l, X]) =>
          `<div class="rsg"><h4>${esc(l)}<small>${X.length}</small></h4><table class="rst"><thead><tr><th></th><th>Maç</th><th class="num">2,5 Üst</th><th class="num">3,5 Üst</th><th class="num">KG Var</th></tr></thead><tbody>${X.map((x) => `<tr><td class="num">${esc(x.t)}</td><td>${esc(x.h)} – ${esc(x.a)}${x.mbc == 1 ? ' <small class="mbc">MBS 1</small>' : ""}</td><td class="num">${od(x.o, "Üst 2.5")}</td><td class="num">${od(x.o, "Üst 3.5")}</td><td class="num">${od(x.o, "KG Var")}</td></tr>`).join("")}</tbody></table></div>`,
      )
      .join("")}</details>`;
  }
  function bulletin() {
    document.getElementById("dl").textContent = dayLong(day);
    const DM = M.filter((m) => (m.g || DAY.today) == day).sort(
      (a, b) => lgi(a) - lgi(b) || (lgi(a) > 0 ? trk(b) - trk(a) : 0) || a.t.localeCompare(b.t),
    );
    /* 24 Aralık: filtre çubuğu yok; sıralama sütun başlıklarından */
    const bs = sgState("bul");
    FLAT = true;
    const BM = DM.filter(bulVar);
    const KB = DM.filter((m) => !tumSigs(m).length).map((m) => ({ m, x: kartBul(m) })).filter((z) => z.x),
      nB = new Set([...BM, ...KB.map((z) => z.m)]).size;
    const BL = sgSort([...BM.map((m) => ({ m, x: rowPick(m) })), ...KB], bs, ({ m, x }) => ({ m, p: x.p, o: iddO(m, x.k) }));
    /* 29 Aralık: sinyal kuralına uymadığı için hiçbir listede çıkmayan maçlar, istenince açılır */
    const LS = new Set(BL.map((z) => z.m)),
      DD = DM.filter((m) => !LS.has(m) && !tumSigs(m).length).sort((a, b) => zam(a).localeCompare(zam(b)));
    app.innerHTML = `<div class="w">${dayStrip()}<div class="sbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input id="q" type="search" placeholder="Takım ya da lig ara" autocomplete="off" aria-label="Maç ara" value="${esc(Q)}"><button type="button" id="qx" aria-label="Aramayı temizle" ${Q ? "" : "hidden"}>×</button></div><div id="sr">${searchHTML(Q)}</div><div id="bl" ${Q.trim() ? "hidden" : ""}>${DD.length ? `<button type="button" class="dsb" id="dsb" aria-expanded="${DISI}" aria-controls="dsl">Listede olmayan ${DD.length} maç</button><section class="grp srch" id="dsl" ${DISI ? "" : "hidden"}>${DD.map((m) => rowHTML(m)).join("")}</section>` : ""}<div id="favw">${favHTML()}</div>
${banko(DM)}

${DM.length ? "" : `<section class="empty"><b>${esc(dayLong(day))}</b><p>Kapsadığımız liglerde bu tarihte maç yok. Bazı ligler kış arasında; bültenin geri kalanı aşağıda.</p><button class="btn" id="nxd">Maç olan ilk güne git →</button></section>`}
<section class="bnk bul">${DM.length ? `<div class="bnh"><h2>Tüm maçlar</h2><span>${nB} maç${KB.length ? ` · <em class="ktx">${KB.length} kart</em>` : ""}${bulRes(BM, KB)}</span></div>${nB ? `<section class="grp">${sgHead(bs, "bul")}<ol class="sgo2">${BL.map(bulRow).join("")}</ol></section>` : '<p class="emptyp">Bu gün %60 üzerinde başka maç yok.</p>'}` : ""}${restSec(day)}</section>
</div>${hintBtn()}${footHTML()}</div>`;
    wireRows(app);
    lbWire(app, LBS, bulletin);
    {
      const rd = app.querySelector("details.rest");
      if (rd) rd.ontoggle = () => (LB.restOpen = rd.open);
    }
    if (DM.length > 12) shorten(DM);
    {
      const db = document.getElementById("dsb");
      if (db)
        db.onclick = () => {
          DISI = !DISI;
          db.setAttribute("aria-expanded", DISI);
          document.getElementById("dsl").hidden = !DISI;
          adSigdir();
        };
    }
    {
      const qi = document.getElementById("q"),
        sr = document.getElementById("sr"),
        bl = document.getElementById("bl"),
        qx = document.getElementById("qx");
      const upd = () => {
        Q = qi.value;
        sr.innerHTML = searchHTML(Q);
        wireRows(sr);
        bl.hidden = !!Q.trim();
        qx.hidden = !Q;
      };
      qi.addEventListener("input", upd);
      qx.onclick = () => {
        qi.value = "";
        upd();
        qi.focus();
      };
    }
    app.querySelectorAll("[data-day]").forEach(
      (b) =>
        (b.onclick = () => {
          day = b.dataset.day;
          bulletin();
          scrollTo(0, 0);
        }),
    );
    {
      const sel = document.querySelector(".days [aria-pressed=true]");
      if (sel && sel.scrollIntoView)
        try {
          sel.scrollIntoView({ inline: "center", block: "nearest" });
        } catch (e) {}
    }
    {
      const nx = document.getElementById("nxd");
      if (nx)
        nx.onclick = () => {
          const k = DAY.days.find((k) => k > day && M.some((m) => m.g == k)) || DAY.days.find((k) => M.some((m) => m.g == k));
          if (k) {
            day = k;
            bulletin();
            scrollTo(0, 0);
          }
        };
    }
    {
      const ds = app.querySelector(".days"),
        on = ds && ds.querySelector("[aria-pressed=true]");
      if (on) ds.scrollLeft = Math.max(0, on.offsetLeft - (ds.clientWidth - on.offsetWidth) / 2);
      app.querySelectorAll("[data-dk]").forEach((b) => (b.onclick = () => ds.scrollBy({ left: b.dataset.dk * ds.clientWidth, behavior: "smooth" })));
    }
  }

  const sfx = (n) => {
    if (n % 10 == 0) return { 10: "unda", 20: "sinde", 30: "unda" }[n] || "inde";
    return ["", "inde", "sinde", "ünde", "ünde", "inde", "sında", "sinde", "inde", "unda"][n % 10];
  };
  const ofN = (k, N) => (k == N ? "hepsinde" : k + "'" + sfx(k));
  const lc = (t) => (t.charAt(0) == "İ" ? "i" + t.slice(1) : t.charAt(0).toLowerCase() + t.slice(1));
  function run(L, f) {
    let n = 0;
    for (const x of L) {
      if (f(x)) n++;
      else break;
    }
    return n;
  }
  function streaks(L, venue) {
    if (!L || !L.length) return [];
    const o = [],
      N = L.length,
      W = (x) => x[3] > x[4],
      Lo = (x) => x[3] < x[4];
    const w = run(L, W),
      u = run(L, (x) => !Lo(x)),
      nw = run(L, (x) => !W(x)),
      l = run(L, Lo);
    if (w >= 2) o.push(["+", w == N ? `Son ${N} maçının hepsini kazandı` : `${w} maçlık galibiyet serisi`]);
    if ((w < 2 && u >= 3) || (w >= 2 && u >= w + 3)) o.push(["+", u == N ? `Son ${N} maçta hiç yenilmedi` : `${u} maçtır yenilmiyor`]);
    if (l >= 2) o.push(["-", `${l} maçlık mağlubiyet serisi`]);
    else if (nw >= 3) o.push(["-", `${nw} maçtır kazanamıyor`]);
    const L8 = L.slice(0, 8),
      w8 = L8.filter(W).length;
    if (nw < 3 && L8.length == 8 && w8 <= 2) o.push(["-", `Son 8 maçta yalnızca ${w8} galibiyet`]);
    const sc = run(L, (x) => x[3] > 0),
      ns = run(L, (x) => x[3] == 0);
    if (sc == N) o.push(["+", `Son ${N} maçın hepsinde gol attı`]);
    else if (sc >= 5) o.push(["+", `${sc} maçtır gol atıyor`]);
    if (ns >= 2) o.push(["-", `${ns} maçtır gol atamıyor`]);
    const cs = L.filter((x) => x[4] == 0).length,
      cr = run(L, (x) => x[4] > 0);
    if (cs >= 5) o.push(["+", `Son ${N} maçın ${ofN(cs, N)} gol yemedi`]);
    if (cr >= 6) o.push(["-", `${cr} maçtır gol yiyor`]);
    const ov = L.filter((x) => x[3] + x[4] > 2).length;
    if (ov >= 7) o.push(["i", `Son ${N} maçın ${ofN(ov, N)} 3+ gol çıktı`]);
    else if (ov <= 3) o.push(["i", `Son ${N} maçın yalnızca ${ofN(ov, N)} 3+ gol çıktı`]);
    const V = L.filter((x) => x[1] == venue),
      vn = venue == "E" ? "İç sahada" : "Deplasmanda";
    if (V.length >= 3) {
      const vu = run(V, (x) => !Lo(x)),
        vw = run(V, W),
        vl = run(V, (x) => !W(x));
      if (vw >= 3)
        o.push([
          "+",
          vw == V.length
            ? `Son ${V.length} ${venue == "E" ? "iç saha" : "deplasman"} maçının hepsini kazandı`
            : `${vn} ${vw} maçtır kazanıyor`,
        ]);
      else if (vu >= 3) o.push(["+", `${vn} ${vu} maçtır yenilmiyor`]);
      else if (vl >= 3) o.push(["-", `${vn} ${vl} maçtır kazanamıyor`]);
    }
    return o;
  }
  const ozDot = { "+": "oz-g", "-": "oz-r", i: "oz-n" };
  function haNotes(m) {
    const H = HA[m.h],
      A = HA[m.a],
      o = [];
    if (!H || !A) return o;
    const hv = H.h,
      av = A.a,
      [hg, hw, hd, hl, hf, hc] = hv,
      [ag, aw, ad, al, af, ac] = av;
    if (hg >= 4) {
      if (hw == hg) o.push(["+", `${m.h} iç sahada bu sezon oynadığı ${hg} maçın hepsini kazandı.`]);
      else if (hl == 0) o.push(["+", `${m.h} iç sahada bu sezon yenilmedi (${hg} maç, ${hw}G ${hd}B).`]);
      else if (hw == 0) o.push(["-", `${m.h} iç sahada bu sezon kazanamadı (${hg} maç).`]);
      else if (hl >= Math.ceil(hg * 0.6)) o.push(["-", `${m.h} iç sahada ${hg} maçın ${ofN(hl, hg)} kaybetti.`]);
    }
    if (ag >= 4) {
      if (aw == ag) o.push(["+", `${m.a} deplasmanda bu sezon oynadığı ${ag} maçın hepsini kazandı.`]);
      else if (al == 0) o.push(["+", `${m.a} deplasmanda bu sezon yenilmedi (${ag} maç, ${aw}G ${ad}B).`]);
      else if (aw == 0) o.push(["-", `${m.a} deplasmanda bu sezon kazanamadı (${ag} maç, ${ad}B ${al}M).`]);
      else if (al >= Math.ceil(ag * 0.6)) o.push(["-", `${m.a} deplasmanda ${ag} maçın ${ofN(al, ag)} kaybetti.`]);
    }
    if (hf / hg >= 2.5) o.push(["+", `${m.h} evinde maç başı ${f1(hf / hg)} gol atıyor.`]);
    if (af / ag <= 0.6) o.push(["-", `${m.a} deplasmanda ${ag} maçta yalnızca ${af} gol attı.`]);
    if (af / ag >= 2.2) o.push(["+", `${m.a} deplasmanda maç başı ${f1(af / ag)} gol atıyor.`]);
    if (hc / hg >= 2) o.push(["-", `${m.h} evinde maç başı ${f1(hc / hg)} gol yiyor.`]);
    if (ac / ag >= 2.2) o.push(["-", `${m.a} deplasmanda maç başı ${f1(ac / ag)} gol yiyor.`]);
    const tp = (T, n) => (T.r <= 3 ? `${n} ligde ilk 3'te (${T.r}.)` : T.r > T.n - 3 ? `${n} son 3 sırada (${T.r}.)` : "");
    const a1 = tp(H, m.h),
      a2 = tp(A, m.a);
    if (a1 || a2) o.push(["i", [a1, a2].filter(Boolean).join("; ") + "."]);
    const gp = Math.abs(H.p - A.p);
    if (gp >= 12) o.push(["i", `İki takım arasında ${gp} puan fark var (${m.h} ${H.p}, ${m.a} ${A.p}).`]);
    else if (gp <= 2 && H.r <= 8 && A.r <= 8)
      o.push(["i", `Üst sıralarda iki rakip: puanlar ${H.p} ve ${A.p}, maç sıralamayı doğrudan etkiler.`]);
    const tg = (hf + hc) / hg + (af + ac) / ag;
    if (tg >= 7)
      o.push([
        "i",
        `İki takımın maçlarında bol gol var: ev sahibinin iç saha ve konuğun deplasman maçlarında maç başı ortalama ${f1(tg / 2)} gol.`,
      ]);
    else if (tg <= 4.2)
      o.push([
        "i",
        `İki takımın maçları az gollü geçiyor: ev sahibinin iç saha ve konuğun deplasman maçlarında maç başı ortalama ${f1(tg / 2)} gol.`,
      ]);
    return o;
  }
  function special(m) {
    const Z =
        (typeof OZ != "undefined" && OZ[m.id]) || (m.lite && HA[m.h] ? { d: 0, r: "Derbi veya köklü bir rekabet değil.", k: [] } : null),
      HN = haNotes(m),
      f = F[m.id] || {},
      sh = streaks(f.h, "E"),
      sa = streaks(f.a, "D");
    if (!Z && !sh.length && !sa.length && !HN.length) return "";
    const li = (a) => a.map((x) => `<li class="${ozDot[x[0]] || "oz-n"}">${esc(x[1])}</li>`).join("");
    const col = (name, a, i) =>
      a.length ? `<div class="ozt" style="--tc:${tcol(name, i)[0]}"><h4>${esc(name)}</h4><ul class="oz">${li(a)}</ul></div>` : "";
    return `<div class="sec"><h3>Özel durumlar</h3>
${Z ? `<div class="dby ${Z.d ? "on" : ""}"><span>${Z.d ? "DERBİ" : "Rekabet"}</span><p>${esc(Z.r)}</p></div>` : ""}
${Z && Z.k && Z.k.length ? `<ul class="oz big">${li(Z.k)}</ul>` : ""}
${HN.length ? `<h4 class="ozh">Sezondan öne çıkanlar · ${esc(HA[m.h].lg)}</h4><ul class="oz">${li(HN)}</ul>` : ""}
${sh.length || sa.length ? `<h4 class="ozh">Güncel seriler · son 10 maç, tüm kulvarlar</h4><div class="ozg">${col(m.h, sh, 0)}${col(m.a, sa, 1)}</div>` : ""}
${m.lite ? `<p class="hint">${HN.length ? "Sezon notları iç saha/deplasman tablolarından otomatik çıkarıldı. " : ""}Son 10 maç serileri, eksikler ve maç önü haberleri maç günü güncellemesiyle eklenir.</p>` : ""}<p class="hint" ${m.lite ? "hidden" : ""}>Seriler Form sekmesindeki son 10 maçtan otomatik hesaplanır; iç saha/deplasman serisi yalnızca bu 10 maç içindeki maçlara dayanır. Diğer notlar ${esc(DAY.news)} maç önü haberlerinden derlendi.</p></div>`;
  }
  function analysis(m) {
    const r = calc(m.lh, m.la),
      mx = Math.max(r.h, r.d, r.a),
      H = tcol(m.h, 0)[0],
      A = tcol(m.a, 1)[0];
    const P = (k, p, c) =>
      `<div class="${p == mx ? "top" : ""}" style="--bc:${c};--bt:${txt(c)}"><small>${esc(k)}</small><b class="num">${pc(p)}</b></div>`;
    const mr = (n, p) =>
      `<div class="mr"><span>${n}</span><div class="tr"><i style="width:${(p * 100).toFixed(1)}%"></i></div><b class="num">${pc(p)}</b><em></em></div>`;
    return `<div class="sec"><h3>Maç sonucu · 90 dakika</h3><div class="prob">${P(m.h, r.h, H)}${P("Beraberlik", r.d, "#0c0c0e")}${P(m.a, r.a, A)}</div>
<div class="stack"><span style="width:${r.h * 100}%;background:${H}"></span><span style="width:${r.d * 100}%;background:#c9c9cf"></span><span style="width:${r.a * 100}%;background:${A}"></span></div></div>
${goals(m)}
${xgSec(m)}
${shotSec(m)}
${homeAway(m)}${haSec(m)}
${fhSec(m)}
${corners(m)}
${impact(m)}
${lineups(m)}
<div class="sec"><h3>Gol olasılıkları</h3><div class="mk">${mr("Üst 1.5", r.o[1.5])}${mr("Üst 2.5", r.o[2.5])}${mr("Üst 3.5", r.o[3.5])}${mr("KG Var", r.btts)}</div></div>
`;
  }

  const STC = { Sakat: "s1", Cezalı: "s1", "Kadroda yok": "s1", Şüpheli: "s2", Dinlendiriliyor: "s3", "Yedek bekleniyor": "s3" };
  function goals(m) {
    const ab = X[m.id] || {};
    const T = (name, l, list) => {
      const tc = tcol(name, name == m.a ? 1 : 0)[0];
      const d = [0, 1, 2, 3].map((k) => pf(l, k));
      d.push(Math.max(0, 1 - d.reduce((a, b) => a + b, 0)));
      const top = Math.max(...d),
        mx = d.slice(0, 4).indexOf(Math.max(...d.slice(0, 4))),
        lb = ["0", "1", "2", "3", "4+"];
      return `<div class="gt" style="--tc:${tc}"><div class="gth"><b>${esc(name)}</b><span>beklenen gol <b class="num">${f1(l)}</b></span></div>
<div class="gbig"><b class="num">${lb[mx]}</b><span>gol en olası sonuç</span></div>
<div class="dist">${d.map((p, i) => `<div class="${i == mx ? "on" : ""}"><div class="bx"><i style="height:${Math.max(4, (p / top) * 100).toFixed(0)}%"></i></div><b class="num">${pc(p)}</b><span>${lb[i]} gol</span></div>`).join("")}</div>
<p class="gs">Gol atma ihtimali <b class="num">${pc(1 - d[0])}</b> · 2 ve üzeri <b class="num">${pc(1 - d[0] - d[1])}</b> · 3 ve üzeri <b class="num">${pc(d[3] + d[4])}</b></p>
${list ? `<div class="ab"><h4>Önemli eksikler</h4><ul>${list.length ? list.map((x) => `<li><div><b>${esc(x[0])}${x[5] ? '<span class="key">KİLİT</span>' : ""}</b><span class="apps num">Bu sezon: ${x[4] ? esc(x[4]) : "veri bulunamadı"}</span><small>${esc(x[1])}${x[3] ? " · " + esc(x[3]) : ""}</small></div><span class="st ${STC[x[2]] || ""}">${esc(x[2])}</span></li>`).join("") : "<li><small>Bildirilen eksik yok</small></li>"}</ul></div>` : ""}</div>`;
    };
    return `<div class="sec"><h3>Gol tahmini · takım bazında</h3><div class="gg">${T(m.h, m.lh, ab.h)}${T(m.a, m.la, ab.a)}</div>${ab.h ? `<p class="hint">Eksikler ${esc(DAY.news)} maç önü haberlerine göre. Maç sayıları bu sezon, tüm kulvarlar (starting11, statz, VAVEL; 22 Kasım–12 Aralık arası güncellenmiş). KİLİT: takımın düzenli ilk 11 oyuncusu veya kaptanı. İlk 11\'ler maçtan yaklaşık bir saat önce açıklanır.</p>` : ""}</div>`;
  }

  const MKN = { 1: "MS 1", X: "MS X", 2: "MS 2", "1X": "ÇŞ 1-X", X2: "ÇŞ X-2", 12: "ÇŞ 1-2", "KG Var": "KG Var", "KG Yok": "KG Yok" };
  const mkName = (k) => {
    const ck = k.match(/^(Korner|Kart) (Üst|Alt) (\d+)\.(\d)$/);
    if (ck) return `${ck[1]} ${ck[3]},${ck[4]} ${ck[2]}`;
    if (/^İY /.test(k)) {
      const r = k.slice(3);
      return "İY " + (MKN[r] || (/^(Üst|Alt) /.test(r) ? r.replace(/^(Üst|Alt) (\d)\.(\d)/, "$2,$3 $1") : r));
    }
    return MKN[k] || (/^(Üst|Alt) /.test(k) ? k.replace(/^(Üst|Alt) (\d)\.(\d)/, "$2,$3 $1") : k);
  };

  /* Analiz özeti (25 Aralık): kısa yorum, iki takımın yan yana karşılaştırması ve yalnızca bilgisi olan notlar */
  function ozetSum(m) {
    const P = sideP(m),
      mx = Math.max(P[1], P.X, P[2]),
      fav = mx == P[1] ? m.h : mx == P[2] ? m.a : "Beraberlik",
      lam = goalPred(m).lam,
      SG = sigItems(m),
      yor = m.v
        ? esc(m.v)
        : `${mx < 0.45 ? "Dengeli bir maç" : `<b>${esc(fav)}</b> önde (${pc(mx)})`}. ${f1(lam)} golle ${lam >= 3 ? "gollü" : lam <= 2.3 ? "az gollü" : "orta tempoda"} bir maç bekleniyor. ${SG.length ? `Sinyal: ${SG.map((x) => `${esc(mkName(x.k))} (${pc(x.p)}, oran ${oddf(iddO(m, x.k))})`).join(", ")}.` : "Sinyal yok."}`;
    const C = [],
      row = (n, t, a, b) => C.push(`<tr><td class="num">${a}</td><th scope="row"><button class="smb" data-tab="${t}">${n}</button></th><td class="num">${b}</td></tr>`),
      gbm = (x) => `${x.w}G ${x.d}B ${x.l}M`,
      ha = (x) => `${x[1]}G ${x[2]}B ${x[3]}M`;
    const H = HA[m.h],
      A = HA[m.a],
      d = F[m.id];
    if (H && A) row("Lig sırası", "puan", `${H.r}. <small>${H.p} puan</small>`, `${A.r}. <small>${A.p} puan</small>`);
    if (d && d.h.length && d.a.length) row(d.h.length == d.a.length ? `Son ${d.h.length} maç` : "Son maçlar", "form", gbm(sum(d.h)), gbm(sum(d.a)));
    if (H && A && H.h[0] && A.a[0]) row("İç / dış saha", "analiz", ha(H.h), ha(A.a));
    const X1 = XG[m.h],
      X2 = XG[m.a],
      S = typeof SHT != "undefined" ? SHT : {},
      s1 = S[m.h],
      s2 = S[m.a];
    if (X1 && X2 && X1.k == X2.k) row("Maç başı xG", "analiz", f1(X1.xg / X1.m), f1(X2.xg / X2.m));
    else if (s1 && s2 && s1.m && s2.m) row("İsabetli şut", "analiz", f1(s1.sot / s1.m), f1(s2.sot / s2.m));
    if (d && d.h2 && d.h2.length && NM[m.id] && h2hOK(m)) {
      const hn = NM[m.id][0];
      let hw = 0,
        aw = 0;
      d.h2.forEach((x) => x[2] != x[3] && ((x[2] > x[3] ? x[1] : x[4]) == hn ? hw++ : aw++));
      row(`Aralarında ${d.h2.length} maç`, "h2h", `${hw} galibiyet`, `${aw} galibiyet`);
    }
    const ab = X[m.id],
      ab2 = typeof AB != "undefined" && AB[m.id],
      cnt = (L) => (L || []).filter((x) => !ab || !/Dinlen|Yedek|Bilgi/.test(x[2])).length;
    if (ab || ab2) row("Eksik oyuncu", "analiz", cnt((ab || ab2).h), cnt((ab || ab2).a));
    const N = [],
      not = (n, t, x) => N.push(`<li><button class="smb" data-tab="${t}">${n}</button><span>${x}</span></li>`);
    {
      const Z = typeof OZ != "undefined" && OZ[m.id],
        sh = streaks((d || {}).h, "E")[0],
        sa = streaks((d || {}).a, "D")[0],
        t = [Z && Z.d ? `<b>Derbi.</b> ${esc(String(Z.tag || Z.r).replace(/\.+$/, ""))}.` : "", sh ? `${esc(m.h)}: ${esc(lc(sh[1]))}.` : "", sa ? `${esc(m.a)}: ${esc(lc(sa[1]))}.` : ""].filter(Boolean);
      if (t.length) not("Özel durum", "ozel", t.join(" "));
    }
    const I = stInfo(m);
    if (I) {
      const sc = scen(I, m),
        o = (n, x) => `${esc(n)} için ${LVN[x.lv].toLowerCase()}${x.note ? `: ${esc(lc(x.note))}` : "."}`;
      not("Maçın önemi", "puan", `${o(m.h, sc.ih)} ${o(m.a, sc.ia)}`);
    } else if (/Kupa/.test(comp(m))) not("Maçın önemi", "puan", "Eleme maçı, kaybeden elenir.");
    const dot = (n, i) => `<i style="background:${tcol(n, i)[0]}"></i>${esc(n)}`;
    return `<section class="pick ozk" id="sumx"><p class="smy">${yor}</p>
${C.length ? `<table class="smk"><thead><tr><th scope="col">${dot(m.h, 0)}</th><td></td><th scope="col">${dot(m.a, 1)}</th></tr></thead><tbody>${C.join("")}</tbody></table>` : ""}
${N.length ? `<ul class="smn">${N.join("")}</ul>` : ""}</section>`;
  }
  function summary(m) {
    const r = calc(m.lh, m.la),
      mx = Math.max(r.h, r.d, r.a),
      fav = mx == r.h ? m.h : mx == r.a ? m.a : "Beraberlik",
      rows = [];
    rows.push([
      "Sonuç",
      mx < 0.45
        ? `Dengeli maç: ${esc(m.h)} ${pc(r.h)}, beraberlik ${pc(r.d)}, ${esc(m.a)} ${pc(r.a)}.`
        : `Modelin favorisi <b>${esc(fav)}</b> (${pc(mx)}); beraberlik ${pc(r.d)}.`,
    ]);
    {
      const G = goalPred(m),
        SG = sigItems(m);
      rows.push([
        "Gol tahmini",
        `Beklenen toplam gol <b class="num">${f1(G.lam)}</b> (${esc(m.h)} ${f1(m.lh)}, ${esc(m.a)} ${f1(m.la)}). 1,5 Üst ${pc(G.o15)}, 2,5 Üst ${pc(G.o25)}, 3,5 Üst ${pc(G.o35)}, 4,5 Üst ${pc(G.ov["4.5"])}.`,
      ]);
      {
        const SP = scorePred(m);
        rows.push([
          "Skor tahmini",
          `En olası skor <b class="num">${SP[0][1]}-${SP[0][2]}</b> (${pc(SP[0][0])}), sonra ${SP[1][1]}-${SP[1][2]} (${pc(SP[1][0])}). ${esc(m.h)} atacağı ${f1(m.lh)}, yiyeceği ${f1(m.la)} gol; ${esc(m.a)} atacağı ${f1(m.la)}, yiyeceği ${f1(m.lh)} gol.`,
        ]);
      }
      rows.push([
        "Sinyal",
        SG.length
          ? SG.map(
              (s) => `<b>${esc(mkName(s.k))}</b> (${pc(s.p)}, oran ${oddf(iddO(m, s.k))})`,
            ).join(", ") + "."
          : !SIGL[comp(m)]
            ? "Sinyal yok: gol ve taraf sinyali yalnızca geçmiş başarısı yüksek liglerde verilir."
            : `Sinyal yok: 2,5 Üst, KG Var ve maç sonucundan oranı ${yAd()} arasında ve olasılığı en az %${YMIN} olan yok.`,
      ]);
      const S = GS[m.id];
      if (S && S.h && S.a)
        rows.push([
          "Geçmiş gol",
          `${esc(m.h)} iç saha maçlarında maç başı ${f1(S.h[1])} gol (2,5 Üst ${pc(S.h[2])}); ${esc(m.a)} deplasman maçlarında ${f1(S.a[1])} gol (2,5 Üst ${pc(S.a[2])}); lig ortalaması ${f1(S.lg[1])}.`,
        ]);
      else rows.push(["Geçmiş gol", "Bu maç için iç saha ve deplasman gol istatistiği yok (kupa ya da Avrupa maçı)."]);
    }
    if (!(typeof OZ != "undefined" && OZ[m.id])) {
      const sh = streaks((F[m.id] || {}).h, "E")[0],
        sa = streaks((F[m.id] || {}).a, "D")[0],
        hn = haNotes(m)[0];
      rows.push([
        "Özel durum",
        sh || sa || hn
          ? `${sh ? esc(m.h) + ": " + esc(lc(sh[1])) + ". " : ""}${sa ? esc(m.a) + ": " + esc(lc(sa[1])) + ". " : ""}${!sh && !sa && hn ? esc(hn[1]) : ""}`
          : "Derbi ya da köklü bir rekabet değil; öne çıkan bir seri yok.",
      ]);
    }
    if (typeof OZ != "undefined" && OZ[m.id]) {
      const Z = OZ[m.id],
        sh = streaks((F[m.id] || {}).h, "E")[0],
        sa = streaks((F[m.id] || {}).a, "D")[0];
      rows.push([
        "Özel durum",
        `${Z.d ? "<b>Derbi.</b> " : ""}${esc(Z.tag || Z.r)}.${sh ? " " + esc(m.h) + ": " + esc(lc(sh[1])) + "." : ""}${sa ? " " + esc(m.a) + ": " + esc(lc(sa[1])) + "." : ""}`,
      ]);
    }
    {
      const I = stInfo(m);
      if (I) {
        const sc = scen(I, m);
        rows.push([
          "Önem",
          `${esc(m.h)}: ${LVN[sc.ih.lv].toLowerCase()} (şu an ${sc.H.i + 1}.)${sc.ih.note ? " – " + esc(sc.ih.note) : ""} ${esc(m.a)}: ${LVN[sc.ia.lv].toLowerCase()} (şu an ${sc.A.i + 1}.)${sc.ia.note ? " – " + esc(sc.ia.note) : ""}`,
        ]);
      } else if (/Kupa/.test(comp(m))) rows.push(["Önem", "Eleme maçı: kaybeden elenir, iki takım için de önemi yüksek."]);
      else rows.push(["Önem", /UEFA/.test(comp(m)) ? "Avrupa kupası maçı: puan durumu Puan durumu sekmesinde (varsa)." : "Bu maç için puan durumu bilgisi yok."]);
    }
    {
      const H = XG[m.h],
        A = XG[m.a];
      if (H && A && H.k == A.k)
        rows.push([
          "xG",
          `${esc(m.h)} maç başı xG ${f1(H.xg / H.m)}, xGA ${f1(H.xga / H.m)}; ${esc(m.a)} xG ${f1(A.xg / A.m)}, xGA ${f1(A.xga / A.m)}.`,
        ]);
      else {
        const S = typeof SHT != "undefined" ? SHT : {},
          a = S[m.h],
          b = S[m.a];
        rows.push([
          "xG",
          a && b && a.m && b.m
            ? `Bu lig için xG verisi yok; isabetli şut: ${esc(m.h)} maç başı ${f1(a.sot / a.m)} (rakibe ${f1(a.sota / a.m)}), ${esc(m.a)} ${f1(b.sot / b.m)} (rakibe ${f1(b.sota / b.m)}).`
            : "Bu maç için xG ya da şut verisi yok.",
        ]);
      }
    }
    rows.push([
      "Gol",
      `Takım gol beklentileri <b class="num">${f1(m.lh)} – ${f1(m.la)}</b>. Üst 2.5 ${pc(r.o[2.5])}, KG Var ${pc(r.btts)}. ${esc(m.h)} gol atar ${pc(1 - Math.exp(-m.lh))}, ${esc(m.a)} gol atar ${pc(1 - Math.exp(-m.la))}.`,
    ]);
    const d = F[m.id];
    if (d) {
      const a = sum(d.h),
        b = sum(d.a),
        ah = sum(d.h.filter((x) => x[1] == "E")),
        ba = sum(d.a.filter((x) => x[1] == "D"));
      rows.push([
        "Form",
        `${esc(m.h)} son ${d.src ? "10 lig maçında" : "10 maçta"} ${a.w}G ${a.d}B ${a.l}M (iç sahada ${ah.w}G ${ah.d}B ${ah.l}M). ${esc(m.a)} ${b.w}G ${b.d}B ${b.l}M (deplasmanda ${ba.w}G ${ba.d}B ${ba.l}M).`,
      ]);
      const [hn, an] = NM[m.id];
      let hw = 0,
        aw = 0,
        dr = 0;
      d.h2.forEach((x) => {
        if (x[2] == x[3]) dr++;
        else (x[2] > x[3] ? x[1] : x[4]) == hn ? hw++ : aw++;
      });
      rows.push([
        "Aralarında",
        !d.h2.length
          ? "Bu sezon ve geçen sezon ligde karşılaşmadılar."
          : h2hOK(m)
            ? `Son ${d.h2.length} maç: ${esc(hn)} ${hw}, beraberlik ${dr}, ${esc(an)} ${aw}.`
            : `Son 5 yılda karşılaşma yok (son maç ${esc(d.h2[0][0])}); analize dahil edilmedi.`,
      ]);
    } else {
      rows.push(["Form", "Bu maç için takımların son maç listesi yok."]);
      rows.push(["Aralarında", "Bu maç için aralarındaki maç verisi yok."]);
    }
    if (TM[m.h] && TM[m.a]) {
      const H = segs(TM[m.h].h),
        A = segs(TM[m.a].a),
        g1 = TM[m.h].h[0],
        g2 = TM[m.a].a[0],
        s = (S, i) => S.reduce((a, b) => a + b[i], 0);
      rows.push([
        "Ev / deplasman",
        `${esc(m.h)} evinde maç başı ${f1(s(H, 0) / g1)} atıp ${f1(s(H, 1) / g1)} yiyor; ${esc(m.a)} deplasmanda ${f1(s(A, 0) / g2)} atıp ${f1(s(A, 1) / g2)} yiyor (lig maçları).`,
      ]);
    } else if (HA[m.h] && HA[m.a] && HA[m.h].h[0] && HA[m.a].a[0]) {
      const H = HA[m.h].h,
        A = HA[m.a].a;
      rows.push([
        "Ev / deplasman",
        `${esc(m.h)} evinde ${H[0]} maçta ${H[1]}G ${H[2]}B ${H[3]}M, maç başı ${f1(H[4] / H[0])} atıp ${f1(H[5] / H[0])} yiyor; ${esc(m.a)} deplasmanda ${A[0]} maçta ${A[1]}G ${A[2]}B ${A[3]}M, ${f1(A[4] / A[0])} atıp ${f1(A[5] / A[0])} yiyor.`,
      ]);
    } else rows.push(["Ev / deplasman", "Bu maç için iç saha ve deplasman tablosu yok (kupa ya da Avrupa maçı)."]);
    {
      const f = firstHalf(m),
        w = W(m),
        ex = w.wh.map((v, i) => m.lh * v + m.la * w.wa[i]),
        hot = ex.indexOf(Math.max(...ex));
      rows.push([
        "İlk yarı",
        `İY gol olasılığı ${pc(f.o05)}, İY Üst 1.5 ${pc(f.o15)}. İY sonucu: ${esc(m.h)} ${pc(f.r.h)}, beraberlik ${pc(f.r.d)}, ${esc(m.a)} ${pc(f.r.a)}.`,
      ]);
      rows.push([
        "Gol dakikası",
        `Golün en olası dilimi <b>${SL[hot]}</b>. dakikalar (bu dilimde gol olasılığı ${pc(1 - Math.exp(-ex[hot]))}). Canlı tahmin için “Dakika · Canlı” sekmesi.`,
      ]);
    }
    if (!(HA[m.h] && HA[m.a])) rows.push(["Sezon", "Bu turnuvada sezon tablosu yok (kupa ya da Avrupa maçı); takımların ligdeki durumu Analiz sekmesinde (varsa)."]);
    if (HA[m.h] && HA[m.a]) {
      const H = HA[m.h],
        A = HA[m.a];
      rows.push([
        "Sezon",
        `${esc(m.h)} ${H.r}. (${H.p} puan), iç sahada ${H.h[1]}G ${H.h[2]}B ${H.h[3]}M, maç başı ${f1(H.h[4] / H.h[0])} atıp ${f1(H.h[5] / H.h[0])} yiyor. ${esc(m.a)} ${A.r}. (${A.p} puan), deplasmanda ${A.a[1]}G ${A.a[2]}B ${A.a[3]}M, ${f1(A.a[4] / A.a[0])} atıp ${f1(A.a[5] / A.a[0])} yiyor.`,
      ]);
    }
    const ab = X[m.id],
      ab2 = typeof AB != "undefined" && AB[m.id];
    if (!ab) {
      if (ab2) {
        const t = (n, L) => {
          L = L || [];
          const k = L.filter((x) => x[3] >= 3 || /G|D/.test(x[1]) && x[5] >= 8).map((x) => esc(x[0]));
          return `${esc(n)}: ${L.length} eksik${k.length ? " (" + k.slice(0, 3).join(", ") + ")" : ""}`;
        };
        rows.push(["Eksikler", `${t(m.h, ab2.h)}. ${t(m.a, ab2.a)}.`]);
      } else rows.push(["Eksikler", "Bu maç için açıklanmış sakat ya da cezalı oyuncu bilgisi yok."]);
    }
    if (ab) {
      const k = (L) => L.filter((x) => x[5]).map((x) => esc(x[0])),
        cnt = (L) => L.filter((x) => !/Dinlen|Yedek|Bilgi/.test(x[2])).length;
      const t = (n, L) => `${esc(n)}: ${cnt(L)} eksik${k(L).length ? " (kilit: " + k(L).join(", ") + ")" : ""}`;
      rows.push(["Eksikler", `${t(m.h, ab.h)}. ${t(m.a, ab.a)}.`]);
    }
    const E = EF[m.id];
    if (E) {
      const R0 = calc(E.b[0], E.b[1]),
        R1 = calc(m.l0[0], m.l0[1]);
      rows.push([
        "Eksik etkisi",
        `${esc(m.h)} gol beklentisi ${f1(E.b[0])} → ${f1(m.l0[0])}, ${esc(m.a)} ${f1(E.b[1])} → ${f1(m.l0[1])}. Sonuç olasılıkları ${esc(m.h)} ${pc(R0.h)} → ${pc(R1.h)}, ${esc(m.a)} ${pc(R0.a)} → ${pc(R1.a)}.`,
      ]);
    }
    if (!E) rows.push(["Eksik etkisi", ab2 ? "Eksiklerin gol beklentisine etkisi Analiz sekmesinde, takım bazında gösterilir." : "Eksik bilgisi olmadığı için gol beklentisine eksik etkisi uygulanmadı."]);
    if (LU[m.id] && /resmî/.test(LU[m.id].h[3] || ""))
      rows.push(["Olası 11", `<b>İlk 11'ler açıklandı.</b> ${esc(m.h)} ${esc(LU[m.id].h[0] || "")}, ${esc(m.a)} ${esc(LU[m.id].a[0] || "")}. Kadrolar Analiz sekmesinde.`]);
    else if (LU[m.id])
      rows.push(["Olası 11", `${esc(m.h)} ${esc(LU[m.id].h[0])}, ${esc(m.a)} ${esc(LU[m.id].a[0])}. ${esc((LN[m.id] || {}).a || "")}`]);
    else rows.push(["Olası 11", "İlk 11'ler maçtan yaklaşık bir saat önce açıklanır; bu maç için tahmini kadro yok."]);
    {
      const c = cornerCalc(m);
      rows.push(["Korner", c ? `Beklenen korner ${f1(c.t)} (${esc(m.h)} ${f1(c.ch)}, ${esc(m.a)} ${f1(c.ca)}); Üst 9.5 ${pc(c.o95)}.` : "Bu maç için korner verisi yok."]);
    }
    if (m.v) rows.push(["Yorum", esc(m.v)]);
    else {
      /* otomatik yorum: model olasılıkları ve sinyallerden */
      const G = goalPred(m),
        SG = sigItems(m),
        lam = G.lam;
      rows.push([
        "Yorum",
        `${mx < 0.45 ? "Dengeli bir maç" : `${esc(fav)} önde (${pc(mx)})`}; beklenen toplam gol ${f1(lam)}, yani ${lam >= 3 ? "gollü" : lam <= 2.3 ? "az gollü" : "orta tempoda"} bir maç bekleniyor. ${SG.length ? `Öne çıkan: ${SG.map((x) => esc(mkName(x.k)) + " " + pc(x.p)).join(", ")}.` : "Sinyal yok."}`,
      ]);
    }
    { const yi = rows.findIndex((x) => x[0] == "Yorum"); if (yi > 0) rows.unshift(rows.splice(yi, 1)[0]); }
    return `<section class="sum" id="sumx"><h3>Analiz özeti</h3><div class="sbx">${rows.map((x) => `<div class="sb"><h4>${x[0]}</h4><p>${x[1]}</p></div>`).join("")}</div></section>`;
  }
  function lineups(m) {
    const L = LU[m.id];
    if (!L) return "";
    const N = LN[m.id] || {},
      ab = X[m.id] || {};
    const pitch = (f, names, dq, tc) => {
      const rows = [[names[0]]];
      let i = 1;
      f.split("-").forEach((n) => {
        rows.push(names.slice(i, i + +n));
        i += +n;
      });
      return `<div class="pitch">${rows
        .slice()
        .reverse()
        .map(
          (r, ri) =>
            `<div class="ln">${r
              .map((n) => {
                const gk = ri == rows.length - 1,
                  q = dq.includes(n);
                const ini2 = n
                  .replace(/^[A-ZÁÉÍÓÚ]\.\s*/, "")
                  .split(/[\s'’-]+/)
                  .filter(Boolean)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                return `<div class="pl${gk ? " gk" : ""}${q ? " dq" : ""}" style="--p1:${tc[0]};--p2:${tc[1] == "#ffffff" ? tc[0] : tc[1]};--pt:${txt(tc[0])}"><i>${esc(ini2)}</i><span>${esc(n)}${q ? "?" : ""}</span></div>`;
              })
              .join("")}</div>`,
        )
        .join("")}</div>`;
    };
    const card = (name, x, note, list) => {
      const out = (list || []).filter((y) => !/Bilgi/.test(y[2])).map((y) => esc(y[0]) + (y[5] ? " <b>(kilit)</b>" : ""));
      return `<div class="lc"><div class="th"><b>${esc(name)}</b><span>${esc(x[0] || "ilk 11")}</span></div>${x[0] ? pitch(x[0], x[1], x[2], tcol(name, name == m.a ? 1 : 0)) : `<p class="lnote">${x[1].map(esc).join(", ")}</p>`}${x[4] && x[4].length ? `<p class="lnote"><b>Yedekler:</b> ${x[4].map(esc).join(", ")}</p>` : ""}
<p class="lnote">${esc(note || "")}</p>${out.length ? `<p class="lnote"><b>Dışarıda:</b> ${out.join(", ")}</p>` : ""}</div>`;
    };
    const off = /resmî/.test(L.h[3] || "");
    return `<div class="sec"><h3>${off ? "İlk 11'ler · resmî" : "Olası 11'ler"}</h3><div class="lw">${card(m.h, L.h, N.h, ab.h)}${card(m.a, L.a, N.a, ab.a)}</div>
<p class="hint">${off ? "Kulüplerin açıkladığı ilk 11'ler (ESPN). Diziliş, oyuncuların mevkilerinden çıkarıldı; sahadaki yerleşim yaklaşıktır." : `Maç önü basın tahminleri (${esc(L.h[3])}; ${esc(L.a[3])}). Kesikli çerçeve ve "?": oynaması şüpheli. Resmi 11'ler maçtan yaklaşık bir saat önce açıklanır.`}</p></div>`;
  }
  function impact(m) {
    const E = EF[m.id];
    if (!E) return "";
    const [bh, ba] = E.b,
      [dh, da] = m.l0,
      R0 = calc(bh, ba),
      R1 = calc(dh, da);
    const dl = (v) =>
      `<span class="dl ${v < 0 ? "dn" : v > 0 ? "up" : "zr"} num">${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} gol</span>`;
    const c = (k, a, b) => `<div><small>${esc(k)}</small><b class="num">${pc(b)}</b><em class="num">önce ${pc(a)}</em></div>`;
    return `<div class="sec"><h3>Eksik ve rotasyonların maça etkisi</h3><ul class="ef">${E.e.map((x) => `<li><div><small>${esc(x[0] == "h" ? m.h : m.a)} gol beklentisi</small>${esc(x[2])}</div>${dl(x[1])}</li>`).join("")}</ul>
<div class="cmp">${c(m.h, R0.h, R1.h)}${c("Beraberlik", R0.d, R1.d)}${c(m.a, R0.a, R1.a)}${c("Üst 2.5", R0.o[2.5], R1.o[2.5])}${c("KG Var", R0.btts, R1.btts)}</div>
<p class="hint">"Önce": eksikler ve rotasyon hesaba katılmadan (beklenen skor ${f1(bh)} – ${f1(ba)}). Büyük rakam: tüm eksikler dahil şimdiki tahmin (${f1(dh)} – ${f1(da)}). Etki büyüklükleri, oyuncuların bu sezonki maç sayısı ve rolüne göre verilmiş tahminlerdir.</p></div>`;
  }
  const segs = (x) => x.slice(1).map((v) => v.split("-").map(Number));
  const SL = ["0-15", "16-30", "31-45", "46-60", "61-75", "76-90"];
  function h2hOK(m) {
    const d = F[m.id];
    if (!d || !d.h2.length) return false;
    const t = d.h2[0][0];
    let y = +t.slice(-4);
    if (/^\d{4}\//.test(t)) y = +t.slice(0, 4) + 1;
    return y > 2021;
  }
  const GPF = [0.149, 0.157, 0.156, 0.157, 0.156, 0.225];
  function W(m) {
    const H = TM[m.h],
      A = TM[m.a],
      pr = 1.5;
    let wh = GPF.slice(),
      wa = GPF.slice();
    if (H && A) {
      const hh = segs(H.h),
        aa = segs(A.a);
      wh = hh.map((x, i) => x[0] + aa[i][1] + pr);
      wa = aa.map((x, i) => x[0] + hh[i][1] + pr);
    }
    const n = (v) => {
      const t = v.reduce((a, b) => a + b, 0);
      return v.map((x) => x / t);
    };
    return { wh: n(wh), wa: n(wa) };
  }
  function firstHalf(m) {
    const w = W(m),
      h1 = m.lh * (w.wh[0] + w.wh[1] + w.wh[2]),
      a1 = m.la * (w.wa[0] + w.wa[1] + w.wa[2]),
      r = calc(h1, a1),
      t = h1 + a1;
    return { h1, a1, r, o05: 1 - Math.exp(-t), o15: 1 - Math.exp(-t) * (1 + t) };
  }
  function haSec(m) {
    const H = HA[m.h],
      A = HA[m.a];
    if (!H || !A || (TM[m.h] && TM[m.a])) return "";
    const row = (T, k) => {
      const x = T[k];
      return { g: x[0], w: x[1], d: x[2], l: x[3], f: x[4] / x[0], c: x[5] / x[0] };
    };
    const hs = row(H, "h"),
      as = row(A, "a"),
      mx = Math.max(hs.f, hs.c, as.f, as.c, 2);
    const bar = (n, v, c) =>
      `<div class="hr"><span>${n}</span><div class="tr"><i style="width:${((v / mx) * 100).toFixed(0)}%;background:${c}"></i></div><b class="num">${f1(v)}</b></div>`;
    const card = (name, T, x, lbl, i) => {
      const c = tcol(name, i)[0];
      return `<div class="hc" style="--tc:${c}"><h4>${esc(name)}</h4><p>${T.r}. sırada, ${T.p} puan · ${lbl} ${x.g} maç: ${x.w}G ${x.d}B ${x.l}M</p>${bar("Attığı / maç", x.f, c)}${bar("Yediği / maç", x.c, "#9a9aa0")}</div>`;
    };
    return `<div class="sec"><h3>Sezon · iç saha ve deplasman</h3><div class="ha">${card(m.h, H, hs, "İç saha", 0)}${card(m.a, A, as, "Deplasman", 1)}</div>
<p class="hint">Bu sezon ${esc(H.lg)} maçları (soccerstats iç saha ve deplasman tabloları). Sıra ve puan bu iki tablodan hesaplandı; ligin resmî tablosundan bir iki maç geride olabilir.</p></div>`;
  }
  function shotSec(m) {
    const S = typeof SHT != "undefined" ? SHT : {},
      H = S[m.h],
      A = S[m.a];
    if (!H || !A || H.k != A.k || H.m < 3 || A.m < 3) return "";
    const card = (nm, T, i) => {
      const c = tcol(nm, i)[0],
        cv = T.sot ? T.g / T.sot : 0;
      return `<div class="xgc" style="--tc:${c}"><h4>${esc(nm)}</h4>
<div class="xr"><div><small>Şut / maç</small><b class="num">${f1(T.sh / T.m)}</b></div><div><small>İsabetli / maç</small><b class="num">${f1(T.sot / T.m)}</b></div><div><small>Rakibin isabetlisi</small><b class="num">${f1(T.sota / T.m)}</b></div></div>
<p class="xn">${T.m} lig maçında ${T.sot} isabetli şuttan ${T.g} gol: isabetli şutların %${Math.round(cv * 100)}'i gol oldu. Rakiplerine maç başı ${f1(T.sha / T.m)} şut izin verdi.</p></div>`;
    };
    const F_ = m.fm;
    return `<div class="sec"><h3>Şutlar · bu sezon lig maçları</h3><div class="xgg">${card(m.h, H, 0)}${card(m.a, A, 1)}</div>
${F_ && F_.sh ? `<div class="xm"><span>İsabetli şutlara göre bu maç</span><b class="num">${f1(F_.sh[0])} – ${f1(F_.sh[1])}</b><span>Model (son hâli)</span><b class="num">${f1(m.lh)} – ${f1(m.la)}</b></div>` : ""}
<p class="hint">Araştırmalar şut ve isabetli şut sayısının gelecekteki golleri gerçek gol sayısından daha iyi gösterdiğini buluyor; gol az olduğu için şansa daha açık. Bu yüzden isabetli şut modeli gol tahminine ayrı bir bileşen olarak katılır. Kaynak: ESPN maç istatistikleri.</p></div>`;
  }
  function xgSec(m) {
    const H = XG[m.h],
      A = XG[m.a];
    if (!H || !A || H.k != A.k) return "";
    const av = XGAVG[H.k];
    const xh = (((H.xg / H.m) * (A.xga / A.m)) / av) * 1.08,
      xa = (((A.xg / A.m) * (H.xga / H.m)) / av) * 0.92;
    const card = (nm, T, i) => {
      const c = tcol(nm, i)[0],
        d = T.g - T.xg,
        dd = T.ga - T.xga;
      return `<div class="xgc" style="--tc:${c}"><h4>${esc(nm)}</h4>
<div class="xr"><div><small>xG / maç</small><b class="num">${f1(T.xg / T.m)}</b></div><div><small>xGA / maç</small><b class="num">${f1(T.xga / T.m)}</b></div><div><small>xG farkı</small><b class="num">${T.xg - T.xga > 0 ? "+" : ""}${f1((T.xg - T.xga) / T.m)}</b></div></div>
<p class="xn">${T.m} maçta ${T.g} gol attı (xG ${f1(T.xg)}): ${Math.abs(d) < 1.5 ? "beklentiye yakın" : d > 0 ? `beklenenden <b>${f1(d)}</b> fazla, bitiricilik yüksek` : `beklenenden <b>${f1(-d)}</b> az, şanssız ya da bitiricilik zayıf`}. ${T.ga} gol yedi (xGA ${f1(T.xga)}): ${Math.abs(dd) < 1.5 ? "beklentiye yakın" : dd < 0 ? `beklenenden <b>${f1(-dd)}</b> az, kaleci/savunma iyi` : `beklenenden <b>${f1(dd)}</b> fazla`}.</p></div>`;
    };
    return `<div class="sec"><h3>xG · beklenen gol (sezon)</h3><div class="xgg">${card(m.h, H, 0)}${card(m.a, A, 1)}</div>
<div class="xm"><span>xG'ye göre bu maç</span><b class="num">${f1(xh)} – ${f1(xa)}</b><span>Model (son hâli)</span><b class="num">${f1(m.lh)} – ${f1(m.la)}</b></div>
<p class="hint">xG (gol beklentisi), şutların pozisyonuna göre kaç gol olması gerektiğini gösterir; şansı ayıkladığı için gerçek gollerden daha istikrarlı bir göstergedir. Kaynak: ${esc(H.src)} (${H.m} maç). xG modeli: ev sahibinin xG'si ile konuğun xGA'sı (ve tersi) lig ortalamasına bölünüp iç saha avantajı eklendi. Maçın son gol beklentisi, tablo modelinin %70'i ile bu xG modelinin %30'u harmanlanarak bulundu.</p></div>`;
  }
  function homeAway(m) {
    const H = TM[m.h],
      A = TM[m.a];
    if (!H || !A) return "";
    const st = (T, k) => {
      const S = segs(T[k]),
        g = T[k][0],
        f = S.reduce((a, b) => a + b[0], 0),
        c = S.reduce((a, b) => a + b[1], 0),
        f1h = S.slice(0, 3).reduce((a, b) => a + b[0], 0),
        c1h = S.slice(0, 3).reduce((a, b) => a + b[1], 0);
      return { g, f: f / g, c: c / g, f1: f ? f1h / f : 0, c1: c ? c1h / c : 0 };
    };
    const hs = st(H, "h"),
      as = st(A, "a"),
      ht = st(H, "t"),
      at = st(A, "t"),
      mx = Math.max(hs.f, hs.c, as.f, as.c, ht.f, at.f, 2);
    const bar = (n, v, c) =>
      `<div class="hr"><span>${n}</span><div class="tr"><i style="width:${((v / mx) * 100).toFixed(0)}%;background:${c}"></i></div><b class="num">${f1(v)}</b></div>`;
    const card = (name, x, t, lbl, lg, i) => {
      const c = tcol(name, i)[0];
      return `<div class="hc" style="--tc:${c}"><h4>${esc(name)}</h4><p>${lbl} · ${x.g} lig maçı (${esc(lg)})</p>${bar("Attığı / maç", x.f, c)}${bar("Yediği / maç", x.c, "#9a9aa0")}${bar("Genel attığı", t.f, c + "88")}<p style="margin:8px 0 0">İlk yarıda atılan gol payı <b>${pc(x.f1)}</b> · yenilen gol payı <b>${pc(x.c1)}</b></p></div>`;
    };
    return `<div class="sec"><h3>Evde ve deplasmanda goller</h3><div class="ha">${card(m.h, hs, ht, "İç saha", H.lg, 0)}${card(m.a, as, at, "Deplasman", A.lg, 1)}</div>
<p class="hint">Bu sezon lig maçları (soccerstats). Ev sahibinin iç saha, konuk takımın deplasman rakamları kullanıldı. Farklı liglerdeki takımların ortalamaları doğrudan karşılaştırılamaz.</p></div>`;
  }
  function fhSec(m) {
    const f = firstHalf(m);
    return `<div class="sec"><h3>İlk yarı</h3><div class="iy">
<div><small>İY Üst 0.5</small><b class="num">${pc(f.o05)}</b><em class="num">oran ${fo(f.o05)}</em></div>
<div><small>İY Üst 1.5</small><b class="num">${pc(f.o15)}</b><em class="num">oran ${fo(f.o15)}</em></div>
<div><small>İY ${esc(m.h)}</small><b class="num">${pc(f.r.h)}</b><em class="num">beraberlik ${pc(f.r.d)}</em></div>
<div><small>İY ${esc(m.a)}</small><b class="num">${pc(f.r.a)}</b><em class="num">beklenen ${f1(f.h1)} – ${f1(f.a1)}</em></div></div>
<p class="hint">İlk yarı gol beklentisi, maç beklentisinin takımların gerçek ilk yarı gol paylarına göre bölünmesiyle bulundu.</p></div>`;
  }

  function stInfo(m) {
    const k = STK[comp(m)];
    if (!k || !ST[k]) return null;
    const S = ST[k],
      rows = S.rows.map((r, i) => ({ t: r[0], o: r[1], w: r[2], d: r[3], l: r[4], gf: r[5], ga: r[6], p: r[7], i }));
    if (!rows.some((r) => r.t == m.h) || !rows.some((r) => r.t == m.a)) return null;
    return { k, S, rows };
  }
  function zones(k, n) {
    if (k == "uecl" || k == "ucl" || k == "uel")
      return [
        [1, 8, "Doğrudan son 16", "z1"],
        [9, 24, "Play-off", "z2"],
        [25, n, "Elenir", "z3"],
      ];
    const bot = k == "ger" || k == "por" ? 2 : 3,
      top = 4;
    const Z = [
      [1, top, "İlk 4", "z1"],
      [top + 1, n - bot, "Orta sıralar", "z0"],
    ];
    if (k == "ger" || k == "por") ((Z[1][1] = n - bot - 1), Z.push([n - bot, n - bot, "Düşme play-off'u", "z2"]));
    Z.push([n - bot + 1, n, "Düşme hattı", "z3"]);
    return Z;
  }
  const zoneOf = (Z, r) => Z.find((z) => r >= z[0] && r <= z[1]) || Z[Z.length - 1];
  function scen(I, m) {
    const H = I.rows.find((r) => r.t == m.h),
      A = I.rows.find((r) => r.t == m.a),
      others = I.rows.filter((r) => r !== H && r !== A),
      n = I.rows.length,
      res = {};
    const rng = (me, myP, op, opP) => {
      let best = 1,
        worst = 1;
      if (opP > myP) (best++, worst++);
      else if (opP == myP) worst++;
      others.forEach((o) => {
        if (o.p > myP) best++;
        if (o.p + 3 >= myP) worst++;
      });
      return [best, Math.min(worst, n)];
    };
    [
      ["G", 3, 0],
      ["B", 1, 1],
      ["M", 0, 3],
    ].forEach(([k, a, b]) => {
      res[k] = { h: rng(H, H.p + a, A, A.p + b), a: rng(A, A.p + b, H, H.p + a) };
    });
    const RR = (x) => (x[0] == x[1] ? `${x[0]}.` : `${x[0]}–${x[1]}.`);
    const imp = (side) => {
      const Z = zones(I.k, n),
        w = side == "h" ? res.G.h : res.M.a,
        l = side == "h" ? res.M.h : res.G.a,
        T = side == "h" ? H : A,
        cur = zoneOf(Z, T.i + 1),
        zb = (x) => zoneOf(Z, x),
        N = [];
      if (I.k == "uecl") {
        if (w[1] <= 8) N.push("Kazanırsa ilk 8'i garantiler.");
        else if (w[0] <= 8) N.push("Kazanırsa ilk 8'e girebilir.");
        if (l[1] > 8 && cur[3] == "z1" && w[1] > 8) N.push("Kaybederse ilk 8'in dışına düşebilir.");
        else if (l[1] > 8 && cur[3] == "z1") N.push("Kaybederse ilk 8'in dışına düşebilir.");
        if (w[1] <= 24 && l[1] > 24) N.push("Kazanırsa play-off'u garantiler, kaybederse elenebilir.");
        else if (w[0] <= 24 && w[1] > 24 && cur[3] == "z3") N.push("Kazanırsa play-off'a girebilir; kazanamazsa elenir.");
        else if (w[0] > 24) N.push("Kazansa da ilk 24'e giremez; elendi.");
        if (l[1] <= 8) N.push("Kaybetse de ilk 8'de kalır.");
      } else {
        if (cur[3] != "z1" && zb(w[0])[3] == "z1") N.push("Kazanırsa ilk 4'e yükselebilir.");
        if (cur[3] == "z1" && zb(l[1])[3] != "z1") N.push("Kaybederse ilk 4'ün dışına düşebilir.");
        if (cur[3] != "z3" && cur[3] != "z2" && (zb(l[1])[3] == "z3" || zb(l[1])[3] == "z2")) N.push("Kaybederse düşme hattına girebilir.");
        if ((cur[3] == "z3" || cur[3] == "z2") && zb(w[0])[3] != "z3" && zb(w[0])[3] != "z2")
          N.push("Kazanırsa düşme hattından çıkabilir.");
      }
      if (!N.length && T.i == 0 && l[1] == 1) N.push("Kaybetse de lider kalır.");
      if (!N.length && w[0] == w[1] && l[0] == l[1] && w[0] == l[0]) N.push("Bu hafta sıralaması değişmez.");
      const sw = l[1] - w[0],
        lv = N.some((x) => /elendi|lider kalır|değişmez|Kaybetse de/.test(x)) ? 1 : N.length ? 3 : sw >= 5 ? 2 : 1;
      const note = N.length ? N.join(" ") : `Kazanırsa ${RR(w)}, kaybederse ${RR(l)} sıra.`;
      return { lv, note };
    };
    return { H, A, res, ih: imp("h"), ia: imp("a"), n };
  }
  const LVN = ["", "Düşük", "Orta", "Yüksek"];
  function standPane(m) {
    const I = stInfo(m);
    if (!I) {
      return `<div class="sec"><h3>Puan durumu</h3><p class="emptyp">${/Kupa|Kupası/.test(comp(m)) ? "Bu bir eleme kupası maçı: puan tablosu yok. Kazanan tur atlar, kaybeden elenir; iki takım için de önemi yüksek." : "Bu turnuva için puan tablosu bulunamadı."}</p></div>`;
    }
    const sc = scen(I, m),
      Z = zones(I.k, I.rows.length),
      R = (x) => (x[0] == x[1] ? `${x[0]}.` : `${x[0]}–${x[1]}.`);
    /* 26 Aralık: iki takım tek küçük tabloda; not yalnızca tablodan okunmayan bir şey söylüyorsa yazılır */
    const line = (T, side, imp) => {
      const nm = side == "h" ? m.h : m.a,
        r = sc.res,
        nt = imp.note && !/^Kazanırsa \d.* sıra\.$/.test(imp.note) ? imp.note : "";
      return `<tr${nt ? ' class="nn"' : ""}><th scope="row">${esc(nm)}<small>${T.i + 1}. sıra · <span class="lv l${imp.lv}">önemi ${LVN[imp.lv].toLowerCase()}</span></small></th><td class="num">${R(side == "h" ? r.G.h : r.M.a)}</td><td class="num">${R(r.B[side])}</td><td class="num">${R(side == "h" ? r.M.h : r.G.a)}</td></tr>${nt ? `<tr class="nt"><td colspan="4">${esc(nt)}</td></tr>` : ""}`;
    };
    const rows = I.rows
      .map((r, i) => {
        const z = zoneOf(Z, i + 1),
          me = r.t == m.h || r.t == m.a;
        return `<tr class="${z[3]}${me ? " me" : ""}"><td class="num">${i + 1}</td><td>${esc(r.t)}</td><td class="num">${r.o}</td><td class="num">${r.gf - r.ga > 0 ? "+" : ""}${r.gf - r.ga}</td><td class="num"><b>${r.p}</b></td></tr>`;
      })
      .join("");
    return `<div class="sec impx"><h3>Maçın önemi · olası sıralama</h3><table class="impt"><thead><tr><th></th><th>Galip</th><th>Berabere</th><th>Mağlup</th></tr></thead><tbody>${line(sc.H, "h", sc.ih)}${line(sc.A, "a", sc.ia)}</tbody></table>
<p class="hint">Aralıklar, bu turda diğer takımların her sonucu alabileceği varsayılarak hesaplandı (en iyi ve en kötü durum). Eşit puanda averaj bilinmediği için iki ihtimal de aralığa dahil. ${I.k == "uecl" ? "Konferans Ligi'nde son hafta: tüm maçlar aynı saatte oynanıyor, bu yüzden aralık sezonu nerede bitireceklerini gösterir." : "Ligde sezon sürdüğü için bu yalnızca bu haftanın sonundaki tablo içindir."}</p></div>
<div class="sec"><h3>${esc(I.S.n)} · puan durumu</h3><div class="zl">${Z.filter((z) => z[3] != "z0")
      .map((z) => `<span class="${z[3]}"><i></i>${esc(z[2])}</span>`)
      .join("")}</div>
<table class="stt"><thead><tr><th>#</th><th>Takım</th><th>O</th><th>Av</th><th>P</th></tr></thead><tbody>${rows}</tbody></table>
<p class="hint">Kaynak: ${(typeof STSRC != "undefined" && STSRC[I.k]) || (I.k == "uecl" ? "sportsmole Konferans Ligi tablosu" : "soccerstats iç saha ve deplasman tabloları (toplanarak)")}, ${esc(DAY.data)}. Resmî tablodan bir maç geride olabilir.</p></div>`;
  }
  const LV = {};
  function timePane(m) {
    const w = W(m),
      H = TM[m.h],
      A = TM[m.a],
      hc = tcol(m.h, 0)[0],
      ac = tcol(m.a, 1)[0];
    const team = (name, T, k, c) => {
      if (!T) return "";
      const S = segs(T[k]),
        mx = Math.max(...S.flat(), 1);
      return `<div class="hc" style="--tc:${c}"><h4>${esc(name)}</h4><p>${k == "h" ? "İç saha" : "Deplasman"} · ${T[k][0]} maç · attığı / yediği gol</p>
<div class="sg">${S.map((x, i) => `<div><div class="bb"><i style="height:${(x[0] / mx) * 100}%;background:${c}"></i><i style="height:${(x[1] / mx) * 100}%;background:#b9b9bf"></i></div><b class="num">${x[0]}-${x[1]}</b><span>${SL[i]}</span></div>`).join("")}</div></div>`;
    };
    const ex = w.wh.map((v, i) => m.lh * v + m.la * w.wa[i]),
      mx = Math.max(...ex),
      hot = ex.indexOf(mx);
    const prof = `<div class="sg">${ex.map((v, i) => `<div class="${i == hot ? "hot" : ""}"><div class="bb"><i style="height:${((m.lh * w.wh[i]) / mx) * 100}%;background:${hc}"></i><i style="height:${((m.la * w.wa[i]) / mx) * 100}%;background:${ac}"></i></div><b class="num">${pc(1 - Math.exp(-v))}</b><span>${SL[i]}</span></div>`).join("")}</div>
<div class="lg2"><span><i style="background:${hc}"></i>${esc(m.h)}</span><span><i style="background:${ac}"></i>${esc(m.a)}</span></div>`;
    return `${H && A ? `<div class="sec"><h3>Dakika bazlı gol performansı</h3><div class="ha">${team(m.h, H, "h", hc)}${team(m.a, A, "a", ac)}</div><p class="hint">Bu sezon lig maçları, 15 dakikalık dilimler (76-90 uzatma dakikalarını içerir). Renkli: attığı, gri: yediği.</p></div>` : ""}
<div class="sec"><h3>Bu maçta dilim dilim gol olasılığı</h3>${prof}<p class="hint">Her dilimde en az bir gol olasılığı. En yüksek dilim: <b>${SL[hot]}</b>.${H && A ? "" : " Bu maç için takım bazlı dakika verisi yok; tipik bir lig dağılımı kullanıldı (ilk 15 dakika yaklaşık %15, son 15 dakika yaklaşık %22, Premier Lig bu sezon). Bu yüzden dilimler iki takıma özel değildir."} Ev sahibinin iç saha attığı ile konuğun deplasmanda yediği (ve tersi) birleştirildi; küçük örneklem için her dilime eşit bir taban eklendi.</p></div>
<section class="live" id="live">${liveBody(m)}</section>`;
  }
  function liveBody(m) {
    const s = LV[m.id] || (LV[m.id] = { t: 0, h: 0, a: 0 }),
      w = W(m);
    let mh = 1,
      ma = 1;
    if (s.h < s.a) {
      mh = 1.15;
      ma = 0.9;
    } else if (s.h > s.a) {
      mh = 0.9;
      ma = 1.15;
    }
    const rate = (x) => {
      const k = Math.min(5, Math.floor(x / 15));
      return [(m.lh * mh * w.wh[k]) / 15, (m.la * ma * w.wa[k]) / 15];
    };
    const L = (a, b) => {
      let h = 0,
        g = 0;
      for (let x = a; x < b; x += 0.5) {
        const r = rate(x);
        h += r[0] * 0.5;
        g += r[1] * 0.5;
      }
      return [h, g];
    };
    const [rh, ra] = L(s.t, 90),
      R = rh + ra,
      pg = 1 - Math.exp(-R),
      p2 = 1 - Math.exp(-R) * (1 + R);
    let med = null,
      acc = 0;
    for (let x = s.t; x < 90; x += 0.5) {
      const r = rate(x);
      acc += (r[0] + r[1]) * 0.5;
      if (acc >= Math.LN2) {
        med = Math.ceil(x + 0.5);
        break;
      }
    }
    const wins = [];
    for (let k = Math.floor(s.t / 15); k < 6; k++) {
      const a = Math.max(s.t, k * 15),
        b = (k + 1) * 15;
      if (b <= s.t) continue;
      const S0 = Math.exp(
          -(() => {
            const l = L(s.t, a);
            return l[0] + l[1];
          })(),
        ),
        S1 = Math.exp(
          -(() => {
            const l = L(s.t, b);
            return l[0] + l[1];
          })(),
        );
      wins.push([`${a}-${b}`, S0 - S1]);
    }
    const top = wins.reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0]),
      wmx = Math.max(...wins.map((x) => x[1]), 0.01);
    const ph = R ? (rh / R) * pg : 0,
      pa = R ? (ra / R) * pg : 0;
    return `<h3>Canlı gol dakikası tahmini</h3><p class="sub">Maç başladıktan sonra dakikayı ve skoru girin; kalan sürede golün ne zaman gelebileceğini hesaplar.</p>
<div class="lctl"><input type="range" min="0" max="89" step="1" value="${s.t}" id="lvt" aria-label="Maç dakikası"><div class="lmin num">${s.t}'</div></div>
<div class="lsc"><div class="st2"><span>${esc(m.h)}</span><div><button data-lv="h-" aria-label="${esc(m.h)} gol azalt">−</button><b class="num">${s.h}</b><button data-lv="h+" aria-label="${esc(m.h)} gol ekle">+</button></div></div><span style="color:#6e6e74;font-size:22px">–</span><div class="st2"><span>${esc(m.a)}</span><div><button data-lv="a-" aria-label="${esc(m.a)} gol azalt">−</button><b class="num">${s.a}</b><button data-lv="a+" aria-label="${esc(m.a)} gol ekle">+</button></div></div></div>
<div class="lres"><div><small>Kalan sürede gol</small><b class="num">${pc(pg)}</b><em class="num">2+ gol ${pc(p2)}</em></div><div><small>Sonraki gol (medyan)</small><b class="num">${med ? med + "'" : "—"}</b><em>${med ? "yarı yarıya bu dakikaya kadar" : "90'a kadar gelmeyebilir"}</em></div><div><small>Sonraki golün en olası dilimi</small><b class="num">${top[0] || "—"}</b><em class="num">${pc(top[1])}</em></div></div>
<div class="lwin">${wins.map((x) => `<div class="lw2${x == top ? " top" : ""}"><span class="num">${x[0]}'</span><div class="tr"><i style="width:${((x[1] / wmx) * 100).toFixed(0)}%"></i></div><b class="num">${pc(x[1])}</b></div>`).join("")}</div>
<p class="sub" style="margin:14px 0 4px">Sonraki golü kim atar?</p><div class="lnx"><span style="width:${ph * 100}%;background:${tcol(m.h, 0)[0]}"></span><span style="width:${(1 - pg) * 100}%;background:#3a3a42"></span><span style="width:${pa * 100}%;background:${tcol(m.a, 1)[0]}"></span></div>
<div class="lg2" style="color:#c9c9cf"><span>${esc(m.h)} ${pc(ph)}</span><span>Gol yok ${pc(1 - pg)}</span><span>${esc(m.a)} ${pc(pa)}</span></div>
<p class="hint">Model maç öncesi gol beklentisini ve takımların dakika dağılımını kullanır. Geride olan takımın gol hızı %15 artırılır, öndekinin %10 azaltılır. Kırmızı kart, oyuncu değişikliği ve oyunun akışını bilmez; canlı oranlarla birlikte değerlendirin.</p>`;
  }
  const poisCDF = (l, k) => {
    let p = Math.exp(-l),
      s = p;
    for (let i = 1; i <= k; i++) {
      p *= l / i;
      s += p;
    }
    return s;
  };
  function cornerCalc(m) {
    const H = CK[m.h],
      A = CK[m.a];
    if (!H || !A) return null;
    const r = (TIER[m.h] || 1) / (TIER[m.a] || 1),
      ch = ((H.cf + A.ca) / 2) * r,
      ca = (A.cf + H.ca) / 2 / r,
      t = ch + ca;
    let ph = 0,
      pa = 0;
    for (let i = 0; i < 25; i++)
      for (let j = 0; j < 25; j++) {
        const p = pf(ch, i) * pf(ca, j);
        if (i > j) ph += p;
        else if (j > i) pa += p;
      }
    return { ch, ca, t, o85: 1 - poisCDF(t, 8), o95: 1 - poisCDF(t, 9), o105: 1 - poisCDF(t, 10), ph, pa, pd: 1 - ph - pa };
  }
  function corners(m) {
    const c = cornerCalc(m);
    if (!c) return "";
    const hc = tcol(m.h, 0)[0],
      ac = tcol(m.a, 1)[0];
    const cc = c
      ? `<div class="kc"><h4>Korner<span>beklenen</span></h4><div class="kbig num">${f1(c.t)}<small>toplam</small></div>
<div class="ksp"><span style="width:${(c.ch / c.t) * 100}%;background:${hc}"></span><span style="width:${(c.ca / c.t) * 100}%;background:${ac}"></span></div>
<div class="kl"><span>${esc(m.h)} ${f1(c.ch)}</span><span>${esc(m.a)} ${f1(c.ca)}</span></div>
<div class="kr"><div><small>Üst 8.5</small><b class="num">${pc(c.o85)}</b></div><div><small>Üst 9.5</small><b class="num">${pc(c.o95)}</b></div><div><small>Üst 10.5</small><b class="num">${pc(c.o105)}</b></div></div>
<div class="kr"><div><small>Daha çok korner: ${esc(m.h)}</small><b class="num">${pc(c.ph)}</b></div><div><small>Eşit</small><b class="num">${pc(c.pd)}</b></div><div><small>${esc(m.a)}</small><b class="num">${pc(c.pa)}</b></div></div></div>`
      : "";
    return `<div class="sec"><h3>Korner</h3><div class="kk">${cc}</div>
<p class="hint">Ev sahibinin kazandığı ile konuğun verdiği korner ortalaması birleştirildi (ve tersi). Veriler: ${esc(m.h)} – ${esc(CK[m.h] ? CK[m.h].s : "yok")}; ${esc(m.a)} – ${esc(CK[m.a] ? CK[m.a].s : "yok")}. Farklı liglerdeki takımlarda lig seviyesi farkı için düzeltme yapıldı (alt lig takımının korner beklentisi düşürüldü).</p></div>`;
  }
  /* Aktif seriler (20 Aralık): son maçtan geriye kesintisiz süren seriler, en az 2 maç */
  function liveStreaks(L) {
    if (!L || !L.length) return [];
    const T = [
      ["Galibiyet", (x) => x[3] > x[4], "g"],
      ["Yenilmezlik", (x) => x[3] >= x[4], "g"],
      ["Mağlubiyet", (x) => x[3] < x[4], "b"],
      ["Galibiyetsiz", (x) => x[3] <= x[4], "b"],
      ["Beraberlik", (x) => x[3] == x[4], "n"],
      ["Gol atıyor", (x) => x[3] > 0, "g"],
      ["Gol atamıyor", (x) => x[3] == 0, "b"],
      ["Gol yemiyor", (x) => x[4] == 0, "g"],
      ["Gol yiyor", (x) => x[4] > 0, "b"],
      ["2,5 Üst", (x) => x[3] + x[4] > 2, "n"],
      ["2,5 Alt", (x) => x[3] + x[4] < 3, "n"],
      ["KG Var", (x) => x[3] > 0 && x[4] > 0, "n"],
      ["KG Yok", (x) => !(x[3] > 0 && x[4] > 0), "n"],
    ];
    const o = [];
    T.forEach(([n, f, c]) => {
      const k = run(L, f);
      if (k >= 2) o.push({ n, k, c });
    });
    /* aynı bilgiyi tekrar eden geniş seriyi at: galibiyet serisi yenilmezliğe eşitse yenilmezliği gösterme vb. */
    const g = (n) => (o.find((x) => x.n == n) || {}).k || 0;
    return o.filter((x) => !((x.n == "Yenilmezlik" && g("Galibiyet") == x.k) || (x.n == "Galibiyetsiz" && (g("Mağlubiyet") == x.k || g("Beraberlik") == x.k)) || (x.n == "Yenilmezlik" && g("Beraberlik") == x.k))).sort((a, b) => b.k - a.k);
  }
  function seriesSec(m) {
    const f = F[m.id];
    if (!f || (!f.h && !f.a)) return "";
    const col = (name, L) => {
      const S = liveStreaks(L);
      return `<div class="srs"><b>${esc(name)}</b>${S.length ? `<ul>${S.map((x) => `<li class="sr-${x.c}"><span class="num">${x.k}</span>${esc(x.n)}<small>${x.k >= (L || []).length ? "son " + x.k + " maçın hepsi" : "maçtır"}</small></li>`).join("")}</ul>` : '<p class="emptyp">Süren seri yok.</p>'}</div>`;
    };
    return `<div class="sec"><h3>Aktif seriler</h3><div class="srsw">${col(m.h, f.h)}${col(m.a, f.a)}</div><p class="hint">Son maçtan geriye kesintisiz süren seriler (en az 2 maç). Tüm turnuvalardaki son 10 maç üzerinden; yeşil olumlu, kırmızı olumsuz, gri gol eğilimi.</p></div>`;
  }
  function analysisPane(m, custom) {
    return `<div id="calc">${analysis(m)}</div>
${custom ? "" : histSec(m) + modelSec(m)}
${m.notes ? `<div class="sec"><h3>İstatistik notları</h3><ul class="notes">${m.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>` : ""}
${
  custom
    ? `<div class="sec"><h3>Gol beklentisi (λ) · senaryoyu değiştir</h3>
<div class="sl"><span>${esc(m.h)}</span><input type="range" min="0.2" max="4" step="0.05" value="${m.lh}" data-s="lh" aria-label="${esc(m.h)} gol beklentisi"><b class="num">${f1(m.lh)}</b></div>
<div class="sl"><span>${esc(m.a)}</span><input type="range" min="0.2" max="4" step="0.05" value="${m.la}" data-s="la" aria-label="${esc(m.a)} gol beklentisi"><b class="num">${f1(m.la)}</b></div>
</div>`
    : ""
}`;
  }

  function sum(L) {
    let w = 0,
      d = 0,
      l = 0,
      gf = 0,
      ga = 0,
      o = 0,
      b = 0;
    L.forEach((x) => {
      gf += x[3];
      ga += x[4];
      if (x[3] > x[4]) w++;
      else if (x[3] < x[4]) l++;
      else d++;
      if (x[3] + x[4] > 2) o++;
      if (x[3] && x[4]) b++;
    });
    const n = L.length || 1;
    return { n: L.length, w, d, l, gf: gf / n, ga: ga / n, o: o / n, b: b / n };
  }
  const res = (x) => (x[3] > x[4] ? "W" : x[3] < x[4] ? "L" : "D"),
    RL = { W: "G", D: "B", L: "M" };
  function team(name, L0) {
    const L = seg == "all" ? L0 : L0.filter((x) => x[1] == (seg == "h" ? "E" : "D")),
      s = sum(L);
    return `<div><div class="th"><b>${esc(name)}</b><span class="dots">${L0.slice(0, 5)
      .map((x) => `<i class="r${res(x)}" title="${RL[res(x)]}"></i>`)
      .join("")}</span></div>
${
  L.length
    ? `<div class="kp"><div><b class="num">${s.w}-${s.d}-${s.l}</b><span>G-B-M</span></div><div><b class="num">${f1(s.gf)}–${f1(s.ga)}</b><span>gol ort.</span></div><div><b class="num">${pc(s.o)}</b><span>Üst 2.5</span></div><div><b class="num">${pc(s.b)}</b><span>KG Var</span></div></div>
<ul class="ml mf">${L.map((x) => {
        const r = res(x),
          u = x[3] + x[4] > 2; /* 26 Aralık: maç 2,5 Üst bitti mi */
        return `<li><span class="d num">${x[0]}</span><span class="v">${x[1] == "E" ? "İÇ" : "DŞ"}</span><span class="o">${esc(x[2])}<small>${esc(x[5])}</small></span><span class="s num">${x[3]}-${x[4]}</span><span class="r r${r}">${RL[r]}</span><span class="ou ${u ? "ouy" : "oua"}" role="img" aria-label="${u ? "2,5 Üst oldu" : "2,5 Üst olmadı"}" title="${u ? "2,5 Üst oldu" : "2,5 Üst olmadı"}">${u ? "↑" : "↓"}</span></li>`;
      }).join("")}</ul>`
    : '<p class="empty">Bu filtrede maç yok.</p>'
}</div>`;
  }
  function formPane(m) {
    const d = F[m.id];
    return `<div class="seg" role="group" aria-label="Maç filtresi">${[
      ["all", "Tümü"],
      ["h", "İç saha"],
      ["a", "Deplasman"],
    ]
      .map(([k, n]) => `<button data-seg="${k}" aria-pressed="${seg == k}">${n}</button>`)
      .join("")}</div>
<div class="tw">${team(m.h, d.h)}${team(m.a, d.a)}</div><p class="hint" style="margin-top:16px">${esc(d.src || "Son 10 maç, tüm kulvarlar.")} İÇ: iç saha, DŞ: deplasman. Skorlar takımın kendi golü önce. Ok: maç 2,5 Üst bittiyse yeşil yukarı, bitmediyse kırmızı aşağı.</p>`;
  }
  function h2hPane(m) {
    const d = F[m.id],
      [hn, an] = NM[m.id],
      L = d.h2,
      ok = h2hOK(m);
    let hw = 0,
      aw = 0,
      dr = 0,
      g = 0,
      o = 0,
      b = 0;
    L.forEach((x) => {
      const t = x[2] + x[3];
      g += t;
      if (t > 2) o++;
      if (x[2] && x[3]) b++;
      if (x[2] == x[3]) dr++;
      else {
        (x[2] > x[3] ? x[1] : x[4]) == hn ? hw++ : aw++;
      }
    });
    const n = L.length;
    return `${ok ? "" : `<div class="ex"><b>Analize dahil değil.</b> Takımlar son 5 yılda karşılaşmadı (son maç ${esc(L[0][0])}). Bu eski sonuçlar bugünkü kadroları yansıtmadığı için tahminlerde ve özette kullanılmıyor; yalnızca bilgi için gösteriliyor.</div>`}<div class="sec${ok ? "" : " hl dim"}"><h3>Aralarındaki son ${n} maç</h3><div class="kp"><div><b class="num">${hw}</b><span>${esc(hn)}</span></div><div><b class="num">${dr}</b><span>beraberlik</span></div><div><b class="num">${aw}</b><span>${esc(an)}</span></div><div><b class="num">${f1(g / n)}</b><span>maç başı gol</span></div></div>
<p class="hint" style="margin:0 0 14px">Üst 2.5 ${pc(o / n)} · KG Var ${pc(b / n)}. ${esc(d.hn)}</p>
<ul class="ml hl">${L.map((x) => `<li><span class="d num">${x[0]}</span><span class="o ${x[2] > x[3] ? "wn" : ""}">${esc(x[1])}</span><span class="s num">${x[2]}-${x[3]}</span><span class="o a ${x[3] > x[2] ? "wn" : ""}">${esc(x[4])}</span></li>`).join("")}</ul></div>`;
  }
  function formLam(m) {
    const d = F[m.id],
      H = sum(d.h.filter((x) => x[1] == "E")),
      A = sum(d.a.filter((x) => x[1] == "D")),
      c = (x) => Math.min(4, Math.max(0.2, Math.round(x * 20) / 20));
    return [c((H.gf + A.ga) / 2), c((A.gf + H.ga) / 2), H.n, A.n];
  }

  /* Analiz sayfalarında metin içindeki sayı, oran ve yüzdeleri vurgula (okunurluk için) */
  const NUMRE = /(%\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?%|\d+(?:[.,]\d+)?\s?[-–]\s?\d+(?:[.,]\d+)?|\d+[.,]\d+|\d+)/g;
  /* Yüzde + renk barı: %0 kırmızı → %50 sarı → %100 koyu yeşil */
  function pctEl(txt, v) {
    const p = Math.max(0, Math.min(100, v)),
      sp = document.createElement("span");
    sp.className = "pv";
    sp.style.setProperty("--h", String(Math.round((p / 100) * 130)));
    sp.style.setProperty("--p", p + "%");
    sp.style.setProperty("--l", String(Math.round(48 - (p / 100) * 18)) + "%");
    sp.textContent = txt;
    const i = document.createElement("i");
    i.appendChild(document.createElement("u"));
    sp.appendChild(i);
    return sp;
  }
  function pctNums(root) {
    const col = (p) => [Math.round((p / 100) * 130), Math.round(48 - (p / 100) * 18)];
    root.querySelectorAll(".num").forEach((el) => {
      if (el.closest(".pv, .kscore, .club, .bn, .prob .top") || el.children.length) return;
      const m = el.textContent.trim().match(/^%\s?(\d+(?:[.,]\d+)?)$/);
      if (!m) return;
      const v = Math.max(0, Math.min(100, parseFloat(m[1].replace(",", ".")))),
        [h, l] = col(v),
        par = el.parentElement,
        tr = par && par.querySelector(":scope > .tr i, :scope > .bar i");
      if (tr || el.closest(".prob")) {
        /* zaten barı olan satırlar ve olasılık kartları: yalnızca renk (bar varsa o da) */
        el.classList.add("pvc");
        el.style.setProperty("--h", h);
        el.style.setProperty("--l", l + "%");
        if (tr) tr.style.background = `hsl(${h} 72% ${l}%)`;
        return;
      }
      el.replaceChildren(pctEl(el.textContent.trim(), v));
    });
  }
  function hiNums(root) {
    if (!root) return;
    pctNums(root);
    const skip = "script,style,svg,.nohi,.num,.nv,.pv,button[data-tab],input,select,textarea,.rs,.conf,.bn,.club,.kscore,.fav,code";
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (/\d/.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest(skip)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    const L = [];
    while (w.nextNode()) L.push(w.currentNode);
    L.forEach((n) => {
      const t = n.nodeValue;
      NUMRE.lastIndex = 0;
      if (!NUMRE.test(t)) return;
      NUMRE.lastIndex = 0;
      const f = document.createDocumentFragment();
      let p = 0,
        mm;
      while ((mm = NUMRE.exec(t))) {
        const a = mm.index,
          prevCh = t[a - 1] || "",
          nextCh = t[a + mm[0].length] || "";
        const LT = /[A-Za-zÇĞİÖŞÜçğıöşü]/;
        let tok = mm[0];
        /* 5G 2B 1M gibi galibiyet/beraberlik/mağlubiyet sayıları harfiyle birlikte */
        if (/^\d+$/.test(tok) && /[GBM]/.test(nextCh) && !LT.test(t[a + tok.length + 1] || "")) tok += nextCh;
        else if (LT.test(nextCh)) continue;
        if (LT.test(prevCh) || /^0\d$/.test(tok)) continue;
        if (a > p) f.appendChild(document.createTextNode(t.slice(p, a)));
        /* metin içindeki sayı ve yüzdeler: yalnızca kalın, renksiz ve çubuksuz (okunabilirlik); renkli çubuk yalnızca tablo hücrelerinde */
        f.appendChild(Object.assign(document.createElement("span"), { className: "nv", textContent: tok }));
        p = a + tok.length;
        NUMRE.lastIndex = p;
      }
      if (!p) return;
      if (p < t.length) f.appendChild(document.createTextNode(t.slice(p)));
      const wrap = document.createElement("span"); /* tek kapsayıcı: flex/grid satırlarda düzen bozulmasın */
      wrap.appendChild(f);
      n.parentNode.replaceChild(wrap, n);
    });
  }
  const emptyPane = (h, t) => `<div class="sec"><h3>${esc(h)}</h3><p class="emptyp">${esc(t)}</p></div>`;
  /* Özet alt sekmeleri (25 Aralık): gol, taraf ve analiz özeti ayrı ayrı görünür; 29 Aralık'tan beri kart sekmesi her maçta vardır; sinyali olan sekmede nokta var */
  let ozt = "gol",
    oztM = null;
  /* maç sinyal olan sekmede açılır; hem gol/taraf hem kart sinyali varsa gol/taraf önce gelir */
  const ozAc = (m) => (goalSigs(m).length ? "gol" : sidePick(m) ? "taraf" : kartSig(m) ? "kart" : "gol");
  /* Kart sekmesi: istatistikler maç başına bir kez istenir */
  const KRM = {};
  function kartPane(m) {
    const x = KRM[m.id];
    if (x === undefined) {
      fetch("api.php?a=kartmac&id=" + encodeURIComponent(m.id))
        .then((r) => r.json())
        .then((j) => (KRM[m.id] = j.x || null))
        .catch(() => 0)
        .then((ok) => {
          const el = document.getElementById("krp");
          if (!el || el.dataset.m != m.id) return;
          el.innerHTML = ok === 0 ? emptyPane("Kart", "Kart bilgisi yüklenemedi. Biraz sonra yeniden dene.") : kartPane(m);
          hiNums(el);
        });
      return `<p class="emptyp">Kart istatistikleri yükleniyor…</p>`;
    }
    if (!x) return emptyPane("Kart", "Bu maç için kart istatistiği yok.");
    const H = x.h,
      A = x.a,
      st = stOf(m),
      S = kartSig(m),
      top = x.m[0] + x.m[1],
      av = (T, k, n = T.n) => (n ? f1(T[k] / n) : "—"),
      rt = (T, k) => (T.n ? `${T[k]}/${T.n}` : "—"),
      row = (l, f) => `<tr><td class="nohi">${l}</td><td class="num">${f(H)}</td><td class="num">${f(A)}</td></tr>`,
      tek = (l, v) => `<tr><td class="nohi">${l}</td><td class="num">${v}</td></tr>`,
      R = x.r,
      /* taraf tablosuyla aynı satır; yalnızca Üst (Tolga Alt istemiyor) */
      opt = (l) => {
        const k = "Kart Üst " + l,
          p = x.u[l],
          sg = S && S.k == k,
          rs = evalBet(k, st);
        return `<tr class="${rs ? "b" + rs : ""}${sg ? " sgrow" : ""}"><td><span class="opt">${bfavBtn(m.id, k)}<span class="ol">${sg ? `<b>${esc(mkName(k))}</b>` : esc(mkName(k))}</span>${sg ? SGT : ""}${admStar(m, k)}</span></td><td class="num">${sg ? "<b>" + pc(p) + "</b>" : pc(p)}</td><td class="num">${kupBtn(m, k, iddO(m, k) || x.o[k])}</td>${durTd(st, rs)}</tr>`;
      },
      son = (n, T) => `<div><h4>${esc(n)}</h4>${T.son.length ? `<ol>${T.son.map(([d, v, o, a, b]) => `<li><span><small>${esc(dayShort(d))} · ${v == "E" ? "ev" : "dep."}</small>${esc(o)}</span><b class="num" title="kendi kartı ${a}, rakibin kartı ${b}">${a + b}</b></li>`).join("")}</ol>` : `<p class="emptyp">Kayıtlı maç yok.</p>`}</div>`;
    return `<section class="pick sdc">
<div class="sdbar" role="img" aria-label="Beklenen kart: ${esc(m.h)} ${f1(x.m[0])}, ${esc(m.a)} ${f1(x.m[1])}"><i class="sd1" style="flex-grow:${(x.m[0] * 10).toFixed(1)}"></i><i class="sd2" style="flex-grow:${(x.m[1] * 10).toFixed(1)}"></i></div>
<div class="sdlg"><span><b class="num nohi">${f1(x.m[0])}</b>${esc(m.h)}</span><span><b class="num nohi">${f1(top)}</b>${x.s ? `<i class="nohi" style="font-style:normal">Beklenen · maçta ${x.s[0] + x.s[1]}</i>` : "Beklenen kart"}</span><span><b class="num nohi">${f1(x.m[1])}</b>${esc(m.a)}</span></div>
<table class="stt" style="margin-top:10px"><thead><tr><th>Seçenek</th><th>Olasılık</th><th>Oran</th>${durTh(st)}</tr></thead><tbody>${["2.5", "3.5", "4.5", "5.5"].filter((l) => x.u[l] != null).map(opt).join("")}</tbody></table>
<p class="hint">Sarı kart 1, kırmızı kart 2 sayılır. Tahmin iki takımın gördüğü ve rakibine gördürdüğü karttan, lig ortalamasından, güç farkından ve belliyse hakemden hesaplanır; oran kullanılmaz. Sinyal, oranı ${yAd()} arasında, olasılığı en az %${YMIN} olan seçenektir.</p></section>
<section class="pick krs"><p class="gdh">Hakem${R ? ": " + esc(R.n) : ""}</p>${!R ? `<p class="emptyp">Hakem henüz belli değil.</p>` : R.c ? `<table class="stt"><tbody>${tek("Maç başı kart", `${f1(R.o)} <small class="nohi">· ligde ${f1(R.l)}</small>`)}${tek("4,5 Üst biten maç", `${R.u45}/${R.c}`)}</tbody></table>` : `<p class="emptyp">Hakemin istatistiği henüz okunmadı.</p>`}</section>
<section class="pick krs"><p class="gdh">Takımların kart istatistiği</p><table class="stt"><thead><tr><th>Bu sezon</th><th>${esc(m.h)}</th><th>${esc(m.a)}</th></tr></thead><tbody>${row("Maç", (T) => T.n)}${row("Gördüğü kart / maç", (T) => av(T, "k"))}${row("Rakibinin gördüğü / maç", (T) => av(T, "r"))}${row("Maçlarında toplam kart", (T) => (T.n ? f1((T.k + T.r) / T.n) : "—"))}${row("Evinde / deplasmanda", (T) => av(T, "vt", T.vn))}${row("Kırmızı kart", (T) => T.kz)}${row("Faul / maç", (T) => av(T, "f", T.fn))}${row("3,5 Üst biten", (T) => rt(T, "u35"))}${row("4,5 Üst biten", (T) => rt(T, "u45"))}</tbody></table>
<p class="hint">${x.l ? `${esc(x.l[0])} ortalaması maç başı ${f1(x.l[1])}. ` : ""}"Evinde / deplasmanda" satırı maç başı toplam karttır; ${esc(m.h)} için iç saha, ${esc(m.a)} için deplasman maçları sayılır. Kupa maçları dahildir.</p></section>
<section class="pick krs"><p class="gdh">Son maçlarda toplam kart</p><div class="kson">${son(m.h, H)}${son(m.a, A)}</div></section>`;
  }
  function ozetPane(m, custom) {
    if (oztM !== m.id) {
      oztM = m.id;
      ozt = custom ? "gol" : ozAc(m);
    }
    const L = [
      ["gol", "Gol tahmini", `<div id="pkx">${pickCard(m)}</div>${custom ? "" : '<button class="sgo ozl" data-tab="analiz">Gol istatistikleri ve hesap: Analiz →</button>'}`, !custom && goalSigs(m).length],
      ["taraf", "Taraf tahmini", `<div id="sdx">${sideCard(m) || emptyPane("Taraf tahmini", "Bu maç için taraf tahmini yok.")}</div>`, !custom && sidePick(m)],
      ...(!custom ? [["kart", "Kart tahmini", `<div id="krp" data-m="${esc(m.id)}">${ozt == "kart" || KRM[m.id] !== undefined ? kartPane(m) : ""}</div>`, kartSig(m)]] : []),
      ["ozet", "Analiz özeti", `<div id="smx">${custom ? summary(m) : ozetSum(m)}</div>`, 0],
    ];
    if (!L.some((x) => x[0] == ozt)) ozt = "gol";
    return `<div class="seg ozs" role="group" aria-label="Özet bölümleri">${L.map(([k, n, , s]) => `<button type="button" data-ozt="${k}" aria-pressed="${k == ozt}">${n}${s ? `<i title="Sinyal var" aria-label="sinyal var"></i>` : ""}</button>`).join("")}</div>${L.map(([k, , h]) => `<div data-ozp="${k}"${k == ozt ? "" : " hidden"}>${h}</div>`).join("")}`;
  }
  function detail(m, custom) {
    const tabs = custom
      ? [
          ["ozet", "Özet"],
          ["analiz", "Analiz"],
          ["dakika", "Dakika · Canlı"],
        ]
      : [
          ["ozet", "Özet"],
          ["analiz", "Analiz"],
          ["puan", "Puan durumu"],
          ["ozel", "Özel durumlar"],
          ["dakika", "Dakika · Canlı"],
          ["form", "Form"],
          ["h2h", "Aralarında"],
          ["seri", "Seriler"],
        ]; /* tüm maçlarda aynı sekmeler; verisi olmayan bölüm boş durum mesajı gösterir */
    if (!tabs.some((t) => t[0] == tab)) tab = "ozet";
    const pane =
      tab == "ozet"
        ? ozetPane(m, custom)
        : tab == "ozel"
          ? special(m)
          : tab == "puan"
            ? standPane(m)
            : tab == "analiz"
              ? analysisPane(m, custom)
              : tab == "dakika"
                ? timePane(m)
                : tab == "form"
                  ? F[m.id]
                    ? formPane(m)
                    : emptyPane("Form", "Bu maç için takımların son maç listesi yok. Otomatik güncellemedeki maçlarda son 10 maç ESPN sonuçlarından gelir.")
                  : tab == "seri"
                    ? seriesSec(m) ? `<section class="pane">${seriesSec(m)}</section>` : emptyPane("Seriler", "Bu maç için takımların son maç listesi yok.")
                  : tab == "h2h"
                    ? F[m.id] && F[m.id].h2 && F[m.id].h2.length && NM[m.id]
                      ? h2hPane(m)
                      : emptyPane("Aralarındaki maçlar", F[m.id] ? "Bu iki takım bu sezon ve geçen sezon programın kapsadığı turnuvalarda karşılaşmadı." : "Bu maç için aralarındaki maç verisi yok.")
                    : "";
    const paneX = pane && pane.replace(/<[^>]+>/g, "").trim() ? pane : emptyPane({ ozel: "Özel durumlar", dakika: "Dakika · Canlı", puan: "Puan durumu", analiz: "Analiz" }[tab] || "Bilgi", tab == "ozel" ? "Bu maç için öne çıkan bir seri, rekor ya da özel durum yok." : tab == "dakika" ? "Bu maç için gol dakikası dağılımı verisi yok; maç başlayınca canlı olaylar burada görünür." : "Bu bölüm için veri yok.");
    app.innerHTML = `<div class="w"><section class="mh" style="--t1:${tcol(m.h, 0)[0]}22;--t2:${tcol(m.a, 1)[0]}22"><button class="back" id="bk">← Geri</button>${custom ? "" : shrBtn(m.id) + favBtn(m.id)}<div class="c">${esc(m.c)}</div><div class="vs"><div class="club" style="--k1:${tcol(m.h, 0)[0]};--k2:${tcol(m.h, 0)[1]};--kt:${txt(tcol(m.h, 0)[0])}">${clg(m.h)}<b>${esc(m.h)}</b></div>${(() => {
      const st = stOf(m);
      return st && st.s && st.st != "pre"
        ? `<div class="kscore"><b class="num">${st.s[0]} - ${st.s[1]}</b><span class="lsc${st.st == "in" ? " on" : ""}">${st.st == "in" ? "<i></i>" + esc(st.min || "canlı") : "MS"}${st.ht ? ` · İY ${st.ht[0]}-${st.ht[1]}` : ""}</span>${st.n9 ? `<small class="k90">Uzatma · 90 dk ${st.n9[0]}-${st.n9[1]}</small>` : ""}</div>`
        : "";
    })()}${stOf(m) && stOf(m).s && stOf(m).st != "pre" ? "" : `<div class="kick num">${m.t ? esc(m.t) : "vs"}<small>${m.t ? ((m.g || DAY.today) == DAY.today ? "bugün" : esc(dayShort(m.g))) : ""}</small></div>`}<div class="club" style="--k1:${tcol(m.a, 1)[0]};--k2:${tcol(m.a, 1)[1]};--kt:${txt(tcol(m.a, 1)[0])}">${clg(m.a)}<b>${esc(m.a)}</b></div></div>${evList(m)}${custom ? "" : refLine(m)}${!custom && acikMac(m) && yapMacK(m) ? `<button type="button" class="ykm" id="ykm">Bu maçla kupon yap</button>` : ""}</section>${custom ? "" : tipBox(m)}
${custom ? `<form class="fm" id="cf"><label>Ev sahibi<input id="c_h" value="${esc(C.h)}"></label><label>Deplasman<input id="c_a" value="${esc(C.a)}"></label><label>Ev sahibi attığı / maç<input id="c_hS" class="num" type="number" step="0.05" min="0" inputmode="decimal" value="${C.hS}"></label><label>Deplasman attığı / maç<input id="c_aS" class="num" type="number" step="0.05" min="0" inputmode="decimal" value="${C.aS}"></label><label>Ev sahibi yediği / maç<input id="c_hC" class="num" type="number" step="0.05" min="0" inputmode="decimal" value="${C.hC}"></label><label>Deplasman yediği / maç<input id="c_aC" class="num" type="number" step="0.05" min="0" inputmode="decimal" value="${C.aC}"></label></form>` : ""}
<nav class="tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${tab == k}">${n}</button>`).join("")}</nav>
<section class="pane">${paneX}</section>${hintBtn()}${footHTML()}</div>`;
    hiNums(app.querySelector(".pane"));
    document.getElementById("bk").onclick = () => goBack();
    const ykm = document.getElementById("ykm");
    if (ykm) ykm.onclick = () => yapBasla([{ id: m.id, k: yapMacK(m) }]);
    app.querySelectorAll("[data-tab]").forEach(
      (b) =>
        (b.onclick = () => {
          tab = b.dataset.tab;
          detail(custom ? cm() : m, custom);
          const pn = app.querySelector(".pane");
          if (pn) {
            const y = pn.getBoundingClientRect().top + scrollY - 112;
            if (scrollY > y) scrollTo(0, y);
          }
        }),
    );
    {
      const nv = app.querySelector(".tabs"),
        on = nv && nv.querySelector("[aria-selected=true]");
      if (on) nv.scrollLeft = Math.max(0, on.offsetLeft - (nv.clientWidth - on.offsetWidth) / 2);
    }
    app.querySelectorAll("[data-ozt]").forEach(
      (b) =>
        (b.onclick = () => {
          ozt = b.dataset.ozt;
          app.querySelectorAll("[data-ozt]").forEach((x) => x.setAttribute("aria-pressed", x === b));
          app.querySelectorAll("[data-ozp]").forEach((x) => (x.hidden = x.dataset.ozp != ozt));
          /* kart istatistiği yalnızca sekme açılınca istenir */
          const kr = document.getElementById("krp");
          if (ozt == "kart" && kr && !kr.innerHTML) {
            kr.innerHTML = kartPane(m);
            hiNums(kr);
          }
        }),
    );
    app.querySelectorAll("[data-seg]").forEach(
      (b) =>
        (b.onclick = () => {
          seg = b.dataset.seg;
          detail(m, custom);
        }),
    );
    const refresh = (x) => {
      const a = document.getElementById("pkx"),
        b = document.getElementById("smx");
      if (a) a.innerHTML = pickCard(x);
      const sx = document.getElementById("sdx");
      if (sx) sx.innerHTML = sideCard(x);
      if (b) b.innerHTML = custom ? summary(x) : ozetSum(x);
    };
    app.querySelectorAll("input[type=range]").forEach(
      (s) =>
        (s.oninput = () => {
          m[s.dataset.s] = +s.value;
          s.nextElementSibling.textContent = f1(+s.value);
          document.getElementById("calc").innerHTML = analysis(m);
          refresh(m);
        }),
    );
    const fl = document.getElementById("fl");
    if (fl)
      fl.onclick = () => {
        const [a, b, hn, an] = formLam(m);
        const rs = app.querySelectorAll("input[type=range]");
        rs[0].value = a;
        rs[1].value = b;
        rs.forEach((s) => s.oninput());
        document.getElementById("flh").textContent =
          `${m.h} iç saha (${hn} maç) ve ${m.a} deplasman (${an} maç) ortalamalarından hesaplandı. Lig farkını hesaba katmaz; alt lig takımı içeren maçlarda yanıltıcı olabilir.`;
      };
    const rsb = document.getElementById("rs");
    if (rsb)
      rsb.onclick = () => {
        const rs = app.querySelectorAll("input[type=range]");
        rs[0].value = m.l0[0];
        rs[1].value = m.l0[1];
        rs.forEach((s) => s.oninput());
        document.getElementById("flh").textContent = "";
      };
    const bindLive = () => {
      const lv = document.getElementById("live");
      if (!lv) return;
      const s = LV[m.id];
      const t = document.getElementById("lvt");
      t.oninput = () => {
        s.t = +t.value;
        lv.innerHTML = liveBody(m);
        bindLive();
        const t2 = document.getElementById("lvt");
        t2.focus();
      };
      lv.querySelectorAll("[data-lv]").forEach(
        (b) =>
          (b.onclick = () => {
            const [k, op] = [b.dataset.lv[0], b.dataset.lv[1]];
            s[k] = Math.max(0, Math.min(9, s[k] + (op == "+" ? 1 : -1)));
            lv.innerHTML = liveBody(m);
            bindLive();
          }),
      );
    };
    bindLive();
    const cf = document.getElementById("cf");
    if (cf) {
      cf.onsubmit = (e) => e.preventDefault();
      cf.oninput = () => {
        ["h", "a", "hS", "aS", "hC", "aC"].forEach((k) => (C[k] = document.getElementById("c_" + k).value));
        try {
          localStorage.setItem("ozel2", JSON.stringify(C));
        } catch (e) {}
        const n = cm();
        Object.assign(m, n);
        app.querySelector(".mh .vs").querySelectorAll(".club b")[0].textContent = n.h;
        app.querySelector(".mh .vs").querySelectorAll(".club b")[1].textContent = n.a;
        const rs = app.querySelectorAll("input[type=range]");
        if (rs.length) {
          rs[0].value = n.lh;
          rs[1].value = n.la;
          rs[0].nextElementSibling.textContent = f1(n.lh);
          rs[1].nextElementSibling.textContent = f1(n.la);
          document.getElementById("calc").innerHTML = analysis(n);
        }
        refresh(n);
      };
    }
  }

  let custom = null,
    view = "";
  /* Gezinme geçmişi: ileri gidişler tarayıcı geçmişine eklenir (telefonun geri tuşu ve sağa kaydırma bir önceki sayfaya döner). */
  const NAVS = [];
  /* oz: maç özetinde açılacak alt sekme (gol, taraf, kart); verilmezse sinyal olan sekme açılır */
  function go(v, back, oz) {
    if (String(v).startsWith("mac-")) {
      const m = oz && macBul(v.slice(4));
      oztM = m ? m.id : null; /* boşsa ozetPane sinyale göre seçer */
      if (m) ozt = oz;
    }
    if (v === view) back = true;
    else if (!back && NAVS.length && NAVS[NAVS.length - 1] === v) {
      try {
        history.back();
        return;
      } catch (e) {}
    }
    SCR[view] = scrollY;
    if (!back) {
      NAVS.push(view);
      if (NAVS.length > 40) NAVS.shift();
    }
    view = v;
    tab = "ozet";
    seg = "all";
    route();
    try {
      const u = location.pathname + location.search + (v ? "#" + v : "");
      if (back) history.replaceState(null, "", u);
      else history.pushState(null, "", u);
    } catch (e) {}
  }
  const SCR = {}; /* sayfaların kaydırma konumu: geri dönünce kaldığın yere gelir */
  try {
    history.scrollRestoration = "manual";
  } catch (e) {}
  let skipPop = false;
  function goBack(sync) {
    if (!view && !NAVS.length) return;
    if (!NAVS.length) return go("", true);
    if (!sync) return history.back();
    /* kaydırma hareketinde sayfa hemen çizilsin (animasyon için), tarayıcı geçmişi arkadan geri alınır */
    const prev = NAVS.pop();
    view = prev;
    tab = "ozet";
    seg = "all";
    route();
    if (SCR[prev] != null) scrollTo(0, SCR[prev]);
    skipPop = true;
    try {
      history.back();
    } catch (e) {
      skipPop = false;
    }
  }
  addEventListener("popstate", () => {
    if (skipPop) return (skipPop = false);
    let h = "";
    try {
      h = decodeURIComponent(location.hash.slice(1));
    } catch (e) {}
    if (NAVS.length && NAVS[NAVS.length - 1] === h) NAVS.pop();
    if (h !== view) {
      view = h;
      tab = "ozet";
      seg = "all";
      route();
      if (SCR[h] != null) scrollTo(0, SCR[h]);
    }
  });
  /* Mobilde sağa kaydırınca geri git: sayfa parmağı izler, bırakınca ya sağa kayıp çıkar ve önceki sayfa soldan gelir, ya da yerine döner.
     Yatay kayan şeritlerde, form alanlarında ve iOS'un kendi kenar hareketinde (sol 20 px) devre dışı. */
  (function () {
    const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform == "MacIntel" && navigator.maxTouchPoints > 1);
    let sx = 0,
      sy = 0,
      st = 0 /* 0 kapalı, 1 karar bekleniyor, 2 yatay, 3 dikey */,
      lx = 0,
      lt = 0,
      vx = 0,
      busy = false;
    const xs = (n) => {
      for (; n && n !== document.body && n.nodeType == 1; n = n.parentElement) {
        if (n.matches("input,select,textarea,[data-noswipe]")) return true;
        const o = getComputedStyle(n).overflowX;
        if ((o == "auto" || o == "scroll") && n.scrollWidth > n.clientWidth + 2) return true;
      }
      return false;
    };
    const W = () => Math.max(320, innerWidth);
    const put = (x, ms) => {
      app.style.transition = ms ? `transform ${ms}ms cubic-bezier(.22,.8,.3,1), opacity ${ms}ms ease` : "none";
      app.style.transform = x ? `translate3d(${x}px,0,0)` : "translate3d(0,0,0)";
      app.style.opacity = String(Math.max(0.35, 1 - (Math.abs(x) / W()) * 0.7));
    };
    const clean = () => {
      app.style.transition = app.style.transform = app.style.opacity = app.style.willChange = "";
      busy = false;
    };
    addEventListener(
      "touchstart",
      (e) => {
        st = 0;
        if (busy || !view || e.touches.length != 1) return;
        const t = e.touches[0];
        if (IOS && t.clientX < 20) return;
        if (xs(e.target)) return;
        sx = lx = t.clientX;
        sy = t.clientY;
        lt = e.timeStamp;
        vx = 0;
        st = 1;
      },
      { passive: true },
    );
    addEventListener(
      "touchmove",
      (e) => {
        if (st != 1 && st != 2) return;
        const t = e.touches[0],
          dx = t.clientX - sx,
          dy = t.clientY - sy;
        if (st == 1) {
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
          st = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.3 ? 2 : 3;
          if (st != 2) return;
          app.style.willChange = "transform, opacity";
          sx = t.clientX; /* kilitlendiği yerden itibaren izle, sıçrama olmasın */
        }
        if (e.cancelable) e.preventDefault(); /* yatay kaydırırken sayfa dikey kaymasın */
        const dt = e.timeStamp - lt;
        if (dt > 0) vx = 0.7 * vx + 0.3 * ((t.clientX - lx) / dt);
        lx = t.clientX;
        lt = e.timeStamp;
        put(Math.max(0, t.clientX - sx), 0);
      },
      { passive: false },
    );
    const end = (e, cancel) => {
      if (st != 2) return (st = 0);
      st = 0;
      const x = Math.max(0, ((e.changedTouches && e.changedTouches[0]) || { clientX: sx }).clientX - sx);
      const fire = !cancel && (x > W() * 0.33 || (vx > 0.45 && x > 40));
      busy = true;
      if (!fire) {
        put(0, 200);
        setTimeout(clean, 210);
        return;
      }
      put(W(), 170);
      setTimeout(() => {
        app.style.transition = "none";
        app.style.transform = "translate3d(-48px,0,0)";
        app.style.opacity = "0";
        goBack(true);
        void app.offsetWidth;
        put(0, 220);
        app.style.opacity = "1";
        setTimeout(clean, 230);
      }, 170);
    };
    addEventListener("touchend", (e) => end(e, false), { passive: true });
    addEventListener("touchcancel", (e) => end(e, true), { passive: true });
  })();
  /* ziyaret sayacı (25 Aralık): açılan sayfalar birkaç saniyede bir topluca gönderilir. Kimlik gönderilmez; yönetici sayılmaz */
  let SAYQ = null,
    SAYL = null;
  function sayGo() {
    const q = SAYQ;
    SAYQ = null;
    if (!q || ROLE) return;
    const d = DAY.today;
    if (lsG("iko-gun") != d) {
      lsS("iko-gun", d);
      q.u = 1;
      q.c = matchMedia("(pointer: coarse) and (max-width: 900px)").matches ? "m" : "d";
      try {
        const r = document.referrer && new URL(document.referrer).hostname;
        if (r && r != location.hostname) q.r = r;
      } catch (e) {}
    }
    fetch("api.php?a=say", { method: "POST", body: JSON.stringify(q), keepalive: true, cache: "no-store" }).catch(() => {});
  }
  function say(h) {
    if (h == SAYL) return; /* aynı sayfanın yeniden çizilmesi sayılmaz */
    SAYL = h;
    if (h == "admin" || h == "ozel") return;
    if (!SAYQ) (SAYQ = { p: [], m: [] }), setTimeout(sayGo, 4000);
    const mc = h.startsWith("mac-");
    SAYQ.p.push(mc ? "mac" : h || "ana");
    if (mc) SAYQ.m.push(h.slice(4));
  }
  addEventListener("pagehide", sayGo);
  function route() {
    const h = view;
    say(h);
    /* 23 Aralık: üst çubuktaki kısayollarda açık sayfa işaretlenir */
    document.querySelectorAll(".tnav [data-ft]").forEach((b) => (b.dataset.ft == h ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
    if (h == "profil") {
      profilePage();
    } else if (h == "admin") {
      adminPage();
    } else if (h == "oneriler") {
      tipsPage();
    } else if (h == "kuponlar") {
      kuponPage();
    } else if (h == "yap") {
      yapPage();
    } else if (h == "filtre") {
      filtrePage();
    } else if (h == "seri") {
      seriPage();
    } else if (h == "gol") {
      xgPage();
    } else if (h == "kart") {
      kartPage();
    } else if (h == "trend") {
      trendPage();
    } else if (h == "dogruluk") {
      calPage();
    } else if (h == "gecmis") {
      gecmisPage();
    } else if (h == "ozel") {
      custom = custom || cm();
      detail(custom, true);
    } else if (h.startsWith("mac-")) {
      const m = macBul(h.slice(4));
      /* 21 Aralık: dünden eski maçların ayrıntısı ayrıca yüklenir */
      if (m && typeof LZ != "undefined" && LZ.has(m.id) && !F[m.id]) {
        app.innerHTML = `<div class="w"><p class="emptyp">Maç yükleniyor…</p></div>`;
        fetch("data.php?d=" + encodeURIComponent(m.id))
          .then((r) => r.json())
          .then((o) => {
            F[m.id] = o.f || {};
            if (o.nm) NM[m.id] = o.nm;
            if (o.gs) GS[m.id] = o.gs;
            if (o.lu) LU[m.id] = o.lu;
            if (o.fm && !m.fm) m.fm = o.fm;
            if (o.notes && !m.notes) m.notes = o.notes;
            const s = stOf(m);
            if (o.ev && s) s.ev = o.ev;
          })
          .catch(() => (F[m.id] = {}))
          .then(() => view == h && route());
        return;
      }
      if (m) {
        detail(m, false);
      } else bulletin();
    } else {
      view = "";
      bulletin();
    }
    window.scrollTo(0, 0);
  }
  try {
    view = decodeURIComponent(location.hash.slice(1));
  } catch (e) {
    view = "";
  }
  addEventListener("hashchange", () => {
    let h = location.hash.slice(1);
    try {
      h = decodeURIComponent(h);
    } catch (e) {}
    if (h !== view && !skipPop) {
      view = h;
      tab = "ozet";
      route();
    }
  });
  /* ===== Profil: favori kuponlar ve favori maçlar =====
 Profil ve favoriler yalnızca bu tarayıcıda saklanır (localStorage 'iko-profil'); sunucu ya da hesap gerekmez.
 Favori maçta, favorilendiği andaki sinyal (varsa) saklanır ve maç bitince tuttu/tutmadı olarak sayılır.
 Favori kuponda maçlar, seçenekler ve oranlar saklanır; kupon tüm maçları tutarsa "tuttu", biri tutmazsa "yattı" olur. */
  const PK = "iko-profil";
  const lsG = (k) => {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    lsS = (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    },
    lsD = (k) => {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    };
  const isObj = (x) => x && typeof x == "object" && !Array.isArray(x);
  const favSig = (m) => sigItems(m)[0] || null;
  const snapM = (m) => {
    const s = m ? favSig(m) : null;
    return m
      ? { h: m.h, a: m.a, g: m.g || DAY.today, t: m.t || "", c: comp(m), sig: s ? { k: s.k, p: +s.p.toFixed(3) } : null, at: Date.now() }
      : { at: Date.now() };
  };
  const kid = (g, K) => g + ":" + K.legs.map((x) => x.m.id + "~" + x.k).join(",");
  const snapK = (g, K) => ({
    g,
    o: +K.o.toFixed(2),
    p: +K.p.toFixed(3),
    at: Date.now(),
    legs: K.legs.map((x) => ({
      id: x.m.id,
      h: x.m.h,
      a: x.m.a,
      t: x.m.t || "",
      c: comp(x.m),
      k: x.k,
      p: +x.p.toFixed(3),
      o: x.o,
      src: osrc(x.m),
    })),
  });
  let PS = { name: "", created: 0, matches: {}, coupons: {}, bets: {}, cats: [] };
  (function () {
    let j = null;
    try {
      j = JSON.parse(lsG(PK) || "null");
    } catch (e) {}
    if (!isObj(j)) {
      let o = null;
      try {
        o = JSON.parse(lsG("ma-prof") || "null");
      } catch (e) {}
      if (isObj(o)) j = { name: o.name, created: o.created, matches: o.matches };
    } /* önceki sürümden taşı */
    if (isObj(j)) {
      PS.name = typeof j.name == "string" ? j.name.slice(0, 24) : "";
      PS.created = +j.created || 0;
      PS.matches = isObj(j.matches) ? j.matches : {};
      PS.coupons = isObj(j.coupons) ? j.coupons : {};
      PS.bets = isObj(j.bets) ? j.bets : {};
      PS.cats = Array.isArray(j.cats) ? j.cats : [];
    }
    let old = [];
    try {
      old = JSON.parse(lsG("ma-fav") || "[]");
    } catch (e) {}
    if (Array.isArray(old))
      old.forEach((id) => {
        if (typeof id == "string" && !PS.matches[id]) PS.matches[id] = snapM(M.find((x) => x.id == id));
      });
    FAV = Object.keys(PS.matches);
  })();
  /* Sunucu hesabı (api.php, MySQL): giriş yapılmışsa profil her değişiklikte sunucuya da yazılır; başka cihazdan aynı ad ve şifreyle girilince geri gelir. */
  const TK = "iko-tok";
  let TOK = lsG(TK) || "";
  const api = (a, body) =>
    fetch("api.php?a=" + a, {
      method: body ? "POST" : "GET",
      headers: Object.assign({ "Content-Type": "application/json" }, TOK ? { "X-Token": TOK } : {}),
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    }).then((r) => r.json().catch(() => ({ ok: false, err: "Sunucu yanıtı okunamadı." })));
  /* yönetici rolü (api.php me/login): yönetim paneli ve öneri düzenleme yalnızca role=1 iken görünür; asıl yetki sunucuda denetlenir */
  var ROLE = +(lsG("iko-role") || 0);
  function setRole(r) {
    const n = +r || 0;
    if (n == ROLE) return;
    ROLE = n;
    n ? lsS("iko-role", "1") : lsD("iko-role");
    if (view == "" || view.startsWith("mac-") || view == "profil" || view == "kuponlar") route();
    kupPaint();
  }
  /* oturum kapandıysa giriş sayfasına dönülür (içerik yalnızca giriş yapana açık) */
  function oturumBitti() {
    TOK = "";
    lsD(TK);
    location.reload();
  }
  let svT = null;
  const saveLocal = () => {
    lsS(PK, JSON.stringify(PS));
    if (!TOK) return;
    clearTimeout(svT);
    svT = setTimeout(() => api("save", { data: PS }).then((j) => { if (j && j.err == "oturum") oturumBitti(); }).catch(() => {}), 600);
  };
  const usePS = (d, name) => {
    const j = isObj(d) ? d : {};
    PS = { name: name || j.name || "", created: +j.created || Date.now(), matches: isObj(j.matches) ? j.matches : {}, coupons: isObj(j.coupons) ? j.coupons : {}, bets: isObj(j.bets) ? j.bets : {}, cats: Array.isArray(j.cats) ? j.cats : [] };
    FAV = Object.keys(PS.matches);
    lsS(PK, JSON.stringify(PS));
  };
  if (TOK)
    api("me")
      .then((j) => {
        if (j && j.ok) {
          usePS(j.data, j.name);
          setRole(j.role);
          pbtnPaint();
          if (view == "profil") profilePage();
          else if (view == "yap") yerinde(yapPage);
          else document.querySelectorAll("[data-fav]").forEach((x) => paintFav(x.dataset.fav));
        } else if (j && j.err == "oturum") oturumBitti();
      })
      .catch(() => {});
  lsS(PK, JSON.stringify(PS));
  lsD("ma-prof");
  lsD("ma-fav");
  /* sonuçlandırma: maç bitince sonuç ve skor favoriye yazılır (maç takvimden çıksa da kalır) */
  /* maç kimliği: elle hazırlanmış maçla birleşen otomatik kimlik de bulunur */
  const macBul = (id) => M.find((x) => x.id == id) || (window.ALI && ALI[id] ? M.find((x) => x.id == ALI[id]) : undefined);
  /* 26 Aralık: bültenden düşmüş (10 günden eski) ya da sonucu gelmemiş maçların skoru sunucudan sorulur; sonuç kupona kalıcı yazılır */
  const SNS = new Set();
  async function eskiSonuc() {
    const L = [],
      lim = Date.now() - 2.5 * 36e5,
      add = (id, o, k) => {
        if (!k || o.r || SNS.has(id + "~" + k) || !o.g || Date.parse(`${o.g}T${o.t || "00:00"}:00+03:00`) > lim) return;
        L.push({ id, o, k });
      };
    Object.values(PS.coupons).forEach((c) => (c.legs || []).forEach((l) => add(l.id, l, l.k)));
    Object.values(PS.bets || {}).forEach((b) => add(b.id, b, b.k));
    Object.entries(PS.matches).forEach(([id, o]) => o.sig && add(id, o, o.sig.k));
    if (!L.length) return;
    const ids = [...new Map(L.map((x) => [x.id, { id: x.id, g: x.o.g, h: x.o.h, a: x.o.a }])).values()];
    let n = 0;
    for (let i = 0; i < ids.length; i += 60) {
      const part = ids.slice(i, i + 60),
        j = await api("sonuc", { l: part }).catch(() => null);
      if (!j || !j.r) return;
      L.filter((x) => part.some((p) => p.id == x.id)).forEach((x) => {
        SNS.add(x.id + "~" + x.k); /* aynı oturumda yeniden sorulmaz */
        const z = j.r[x.id];
        if (!z) return;
        const r = evalBet(x.k, { st: "post", s: z.s, ht: z.ht || undefined, n9: z.n9, kr: z.kr });
        x.o.s = z.s.join("-");
        if (r == "W" || r == "L") (x.o.r = r), n++;
      });
    }
    if (!n) return;
    saveLocal();
    if (view == "profil") profilePage();
  }
  const kesin = (st) => !!st && st.st == "post" && !!st.s && st.src != "mk";
  function matchState(id, o) {
    const m = macBul(id),
      st = m ? stOf(m) : null;
    if (st && st.st == "post" && st.s) o.s = st.s.join("-");
    if (!o.sig) return null;
    /* kayıtlı sonuç, maçın kesin skoru gelince yeniden hesaplanır (önceden yanlış skorla yazılmış olabilir) */
    if (!m) return o.r || null;
    if (o.r && !kesin(st)) return o.r;
    const r = evalBet(o.sig.k, st);
    if (r == "W" || r == "L") o.r = r;
    return o.r || r;
  }
  function legState(x) {
    const m = macBul(x.id),
      st = m ? stOf(m) : null;
    if (st && st.st == "post" && st.s) x.s = st.s.join("-");
    if (!m) return x.r || null;
    if (x.r && !kesin(st)) return x.r;
    const r = evalBet(x.k, st);
    if (r == "W" || r == "L") x.r = r;
    return x.r || r;
  }
  function couponState(c) {
    if (c.r) return c.r;
    const R = c.legs.map(legState);
    let r = null;
    if (R.includes("L")) r = "L";
    else if (R.every((x) => x == "W")) r = "W";
    else if (R.some((x) => x == "l")) r = "l";
    else if (R.some((x) => x)) r = "w";
    if (r == "W" || r == "L") c.r = r;
    return r;
  }
  /* favori ekleme/çıkarma */
  let PEND = null,
    PBACK = "",
    PCF = "all",
    PED = false;
  function needProfile(act) {
    if (PS.name) return false;
    PEND = act;
    PBACK = view;
    go("profil");
    return true;
  }
  function paintFav(id) {
    const on = isFav(id);
    document.querySelectorAll("[data-fav]").forEach((x) => {
      if (x.dataset.fav != id) return;
      x.classList.toggle("on", on);
      x.setAttribute("aria-pressed", on);
      x.setAttribute("aria-label", on ? "Favorilerden çıkar" : "Favorilere ekle");
    });
  }
  function toggleMatch(id) {
    if (PS.matches[id]) delete PS.matches[id];
    else PS.matches[id] = snapM(M.find((x) => x.id == id));
    FAV = Object.keys(PS.matches);
    saveLocal();
    pbtnPaint();
    paintFav(id);
    const fw = document.getElementById("favw");
    if (fw) {
      fw.innerHTML = favHTML();
      wireRows(fw);
    }
  }
  const dayCoupon = (g) => coupon(M.filter((m) => m.g == g));
  const isKFav = (g) => {
    const K = dayCoupon(g);
    return !!(K && PS.coupons[kid(g, K)]);
  };
  const kfavBtn = (g) => {
    const on = isKFav(g);
    return `<button class="kfav${on ? " on" : ""}" type="button" data-kfav="${g}" aria-pressed="${on}">${STAR}<span>${on ? "Kupon favorilerde" : "Kuponu favorile"}</span></button>`;
  };
  function toggleCoupon(g) {
    const K = dayCoupon(g);
    if (!K) return;
    const id = kid(g, K);
    if (PS.coupons[id]) delete PS.coupons[id];
    else PS.coupons[id] = snapK(g, K);
    saveLocal();
    pbtnPaint();
    document.querySelectorAll(`[data-kfav="${g}"]`).forEach((b) => {
      b.outerHTML = kfavBtn(g);
    });
  }
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-fav]");
      if (!b) return;
      e.stopPropagation();
      e.preventDefault();
      const id = b.dataset.fav;
      if (!isFav(id) && needProfile({ t: "m", id })) return;
      toggleMatch(id);
    },
    true,
  );
  /* favori bahis (seçenek): maç + seçenek + o anki olasılık ve oran saklanır, maç bitince tuttu/tutmadı olur */
  function toggleBet(key) {
    if (PS.bets[key]) delete PS.bets[key];
    else {
      const [id, k] = key.split("~"),
        m = M.find((x) => x.id == id);
      if (!m) return;
      const G = goalPred(m),
        l = k.split(" ")[1],
        o = ((typeof IDD != "undefined" && IDD[m.id]) || {})[k];
      PS.bets[key] = { id, k, h: m.h, a: m.a, g: m.g || DAY.today, t: m.t || "", c: comp(m), p: G && G.ov && G.ov[l] != null ? +G.ov[l].toFixed(3) : null, o: o && o > 1.001 ? o : null, src: osrc(m), at: Date.now() };
    }
    saveLocal();
    pbtnPaint();
    document.querySelectorAll("[data-bfav]").forEach((b) => {
      if (b.dataset.bfav != key) return;
      const on = !!PS.bets[key];
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
      b.setAttribute("aria-label", on ? "Bahsi favorilerden çıkar" : "Bahsi favorilere ekle");
    });
  }
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-bfav]");
      if (!b) return;
      e.stopPropagation();
      e.preventDefault();
      const key = b.dataset.bfav;
      if (ROLE && TOK) return admMenu(b, key);
      if (!PS.bets[key] && needProfile({ t: "b", key })) return;
      toggleBet(key);
    },
    true,
  );
  /* 26 Aralık: yönetici yıldıza dokununca sorulur — kendi favorisi mi, üyelerin gördüğü Öneriler sayfası mı */
  let amBtn = null,
    amY = 0;
  function admMenuClose(focus) {
    const d = document.getElementById("amenu");
    if (d) d.remove();
    if (focus && amBtn && amBtn.isConnected) amBtn.focus({ preventScroll: true });
    amBtn = null;
  }
  function admMenu(b, key) {
    const same = amBtn == b;
    admMenuClose();
    if (same) return;
    const i0 = key.indexOf("~"),
      id = key.slice(0, i0),
      k = key.slice(i0 + 1),
      m = M.find((x) => x.id == id),
      T = tipOf(m),
      on = !!PS.bets[key];
    /* Öneriler listesinde karşılığı olmayan seçenek yalnızca kişisel favoriye eklenir */
    if (!m || !TIPK.some((x) => x[0] == k)) return toggleBet(key);
    amBtn = b;
    amY = scrollY;
    const d = document.createElement("div");
    d.id = "amenu";
    d.setAttribute("role", "menu");
    d.innerHTML = `<small>${esc(m.h)} – ${esc(m.a)} · <b>${esc(mkName(k))}</b></small><button type="button" role="menuitem" data-am="f">${on ? "Favorilerimden çıkar" : "Favorilerime ekle"}</button><button type="button" role="menuitem" data-am="t">${T && T.k == k ? "Önerilerden kaldır" : T && T.k ? "Öneriyi bununla değiştir" : "Önerilere ekle"}<em>${T && T.k && T.k != k ? `şu an: ${esc(tipName(T.k))} · ` : ""}üyeler görür</em></button>`;
    document.body.appendChild(d);
    const R = b.getBoundingClientRect();
    d.style.left = Math.max(10, Math.min(document.documentElement.clientWidth - d.offsetWidth - 10, R.right - d.offsetWidth)) + "px";
    d.style.top = (R.bottom + d.offsetHeight + 10 > innerHeight ? Math.max(10, R.top - d.offsetHeight - 4) : R.bottom + 4) + "px";
    d.querySelector('[data-am="f"]').onclick = () => {
      admMenuClose(1);
      toggleBet(key);
      kupToast(PS.bets[key] ? "Favorilerine eklendi" : "Favorilerinden çıkarıldı");
    };
    d.querySelector('[data-am="t"]').onclick = () => {
      admMenuClose(1);
      tipQuick(m, k);
    };
    d.querySelector("button").focus({ preventScroll: true });
  }
  async function tipQuick(m, k) {
    const T = tipOf(m),
      del = T && T.k == k;
    /* yazılmış not kaybolacaksa önce sorulur */
    if (T && T.n && !confirm(del ? "Öneri ve notu silinsin mi?" : "Bu maçın öneri notu silinecek. Seçenek değiştirilsin mi?")) return;
    const j = await api(del ? "tip_del" : "tip_set", del ? { id: m.id } : { id: m.id, k, note: "", g: m.g || DAY.today, h: m.h, a: m.a, t: m.t || "", c: comp(m) }).catch(() => null);
    if (!j || !j.ok) return kupToast((j && (j.msg || (j.err == "yetki" ? "Yönetici yetkisi yok, yeniden giriş yap" : ""))) || "Kaydedilemedi, yeniden dene");
    if (!window.TIPS) window.TIPS = {};
    if (del) delete TIPS[m.id];
    else TIPS[m.id] = { k, n: "", by: PS.name, at: Math.round(Date.now() / 1000) };
    ADM = null; /* panel açılınca güncel liste yeniden alınır */
    kupToast(del ? "Önerilerden kaldırıldı" : "Önerilere eklendi");
    const y = scrollY;
    route();
    scrollTo(0, y);
  }
  document.addEventListener("click", (e) => amBtn && !e.target.closest("#amenu, [data-bfav]") && admMenuClose(), true);
  document.addEventListener("keydown", (e) => e.key == "Escape" && amBtn && admMenuClose(1));
  addEventListener("scroll", () => amBtn && Math.abs(scrollY - amY) > 60 && admMenuClose(), { passive: true });
  addEventListener("popstate", () => admMenuClose());
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-kfav]");
      if (!b) return;
      e.stopPropagation();
      e.preventDefault();
      const g = b.dataset.kfav;
      if (!isKFav(g) && needProfile({ t: "k", g })) return;
      toggleCoupon(g);
    },
    true,
  );
  /* ===== Kupon kurma (22 Aralık) ===== */
  const legP = (m, k) => (SIDEK.has(k) ? sideP(m)[k] : /^(Üst|Alt) \d/.test(k) ? pOf(goalPred(m), k) : k == "KG Var" ? kgP(m) : k == "KG Yok" ? 1 - kgP(m) : /^Kart /.test(k) ? kartP(m, k) : null);
  const kupSave = () => lsS(KPK, JSON.stringify(KUP));
  let kupOpen = false;
  /* ===== Kupon sonucu bildirimi (26 Aralık) =====
     Profildeki Kuponlarım düğmesi bu cihaz için açar, kapatır; kupon başına tek bildirim gider. iPhone yalnızca ana ekrana eklenmiş uygulamada izin verir. */
  let BILS = null; /* bu cihazın aboneliği */
  const BILV = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const bilBtn = () => {
    if (!TOK || (!BILV && !IOS)) return "";
    const on = !!BILS;
    return `<button class="kfav bilb${on ? " on" : ""}" type="button" data-bil aria-pressed="${on}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg><span>${on ? "Sonuç bildirimi açık" : "Sonuç bildirimini aç"}</span></button>`;
  };
  const bilPaint = () => document.querySelectorAll("[data-bil]").forEach((b) => (b.outerHTML = bilBtn()));
  async function bilToggle(b) {
    if (!BILV) {
      if (STANDALONE()) kupToast("Bildirim için iOS 16.4 ve üstü gerekir", 5000);
      else a2Guide("Bildirim yalnızca ana ekrana eklenen uygulamada çalışır. Ekledikten sonra oradan aç ve bu düğmeye yeniden dokun.");
      return;
    }
    b.disabled = true;
    try {
      if (BILS) {
        const j = await api("bilkapat", { e: BILS.endpoint });
        if (!j.ok) return j.err == "oturum" ? oturumBitti() : kupToast("Bildirim kapatılamadı, yeniden dene", 4000);
        await BILS.unsubscribe();
        BILS = null;
        kupToast("Bildirimler kapandı", 3000);
      } else {
        if ((await Notification.requestPermission()) != "granted") return kupToast("Bildirim izni kapalı. Telefonun ayarlarından ikiellioran için aç.", 5000);
        const k = await api("bilkey", {});
        if (!k.ok) return k.err == "oturum" ? oturumBitti() : kupToast(k.msg || "Bildirim açılamadı", 4000);
        const reg = await navigator.serviceWorker.ready,
          s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(k.k.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)) }),
          j = await api("bilac", { e: s.endpoint, yeni: 1 });
        if (!j.ok) {
          await s.unsubscribe();
          return kupToast(j.msg || "Bildirim açılamadı", 4000);
        }
        BILS = s;
        kupToast(j.gitti == null ? "Bildirimler açık" : j.gitti ? "Açıldı, deneme bildirimi yolda" : "Açıldı, ama deneme bildirimi gönderilemedi", 4000);
      }
    } catch (er) {
      kupToast("Bildirim ayarı değiştirilemedi, yeniden dene", 4000);
    } finally {
      b.disabled = false;
      bilPaint();
    }
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-bil]");
    if (b) bilToggle(b);
  });
  if (BILV) {
    navigator.serviceWorker.addEventListener("message", (e) => e.data && e.data.git && go(e.data.git));
    /* yeniden giriş yapıldıysa cihaz yeni oturuma bağlanır */
    navigator.serviceWorker.ready
      .then((r) => r.pushManager.getSubscription())
      .then((s) => {
        if (!s || !TOK || Notification.permission != "granted") return;
        return api("bilac", { e: s.endpoint }).then((j) => {
          if (!j.ok) return;
          /* kaldırılan gol bildiriminden kalmış abonelik */
          if (!j.on) return s.unsubscribe();
          BILS = s;
          bilPaint();
        });
      })
      .catch(() => {});
  }
  function kupToast(t, ms) {
    let e = document.getElementById("ktoast");
    if (!e) {
      e = document.createElement("div");
      e.id = "ktoast";
      e.setAttribute("role", "status");
      document.body.appendChild(e);
    }
    e.textContent = t;
    e.classList.add("on");
    clearTimeout(e._t);
    e._t = setTimeout(() => e.classList.remove("on"), ms || 1800);
  }
  /* maçı paylaş: telefonda paylaşım menüsü açılır, yoksa bağlantı kopyalanır */
  async function macPaylas(id) {
    const m = macBul(id);
    if (!m) return;
    const st = stOf(m),
      son = st && st.s && st.st == "post",
      ad = son ? `${m.h} ${st.s[0]}-${st.s[1]} ${m.a}` : `${m.h} – ${m.a}`,
      text = `${ad}\n${comp(m)} · ${dayShort(m.g || DAY.today)}${m.t && !son ? " " + m.t : ""}`,
      url = location.origin + location.pathname + "#mac-" + encodeURIComponent(m.id);
    if (navigator.share) {
      try {
        return await navigator.share({ title: ad, text, url });
      } catch (e) {
        if (e && e.name == "AbortError") return; /* kullanıcı vazgeçti */
      }
    }
    try {
      await navigator.clipboard.writeText(text + "\n" + url);
      kupToast("Maç bağlantısı kopyalandı.");
    } catch (e) {
      prompt("Maçın bağlantısı:", url);
    }
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-shr]");
    if (b) macPaylas(b.dataset.shr);
  });
  function kupToggle(key) {
    const i0 = key.indexOf("~"),
      id = key.slice(0, i0),
      k = key.slice(i0 + 1),
      m = M.find((x) => x.id == id);
    if (!m) return;
    if (stK(m) != "pre") return kupToast("Başlamış maç kupona eklenemez.");
    const i = KUP.legs.findIndex((x) => x.id == id);
    if (i >= 0 && KUP.legs[i].k == k) {
      KUP.legs.splice(i, 1);
      if (!KUP.legs.length) (KUP.n = ""), (KUP.eid = "");
      kupToast("Kupondan çıkarıldı");
    } else {
      const o = iddO(m, k),
        leg = { id, k, o: o && o > 1.001 ? +o.toFixed(2) : null };
      if (i >= 0) {
        KUP.legs[i] = leg;
        kupToast("Bu maçın seçimi değişti");
      } else {
        if (KUP.legs.length >= 20) return kupToast("Kupona en çok 20 maç eklenebilir.");
        KUP.legs.push(leg);
        kupToast("Kupona eklendi");
      }
    }
    kupSave();
    kupPaint();
  }
  function kupCalc() {
    /* düzenlenen kuponda listeden düşmüş maçlar kayıtlı bilgisiyle (sn) gösterilir */
    const L = KUP.legs
        .map((x) => {
          const m = M.find((z) => z.id == x.id) || (x.sn ? { id: x.id, h: x.sn.h, a: x.sn.a, g: x.sn.g, t: x.sn.t, c: x.sn.c || "", snap: 1 } : null);
          return { ...x, m, pp: m ? (m.snap ? (x.sn.p != null ? x.sn.p : null) : legP(m, x.k)) : null };
        })
        .filter((x) => x.m),
      miss = L.filter((x) => !(x.o > 1)).length,
      o = L.reduce((s, x) => s * (x.o > 1 ? x.o : 1), 1),
      ps = L.map((x) => x.pp),
      p = ps.every((x) => x != null) ? ps.reduce((s, x) => s * x, 1) : null;
    return { L, miss, o, p, win: KUP.st * o };
  }
  const tl = (x) => x.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " TL";
  function kupPaint() {
    document.querySelectorAll("[data-kup]").forEach((b) => {
      const key = b.dataset.kup,
        i = key.indexOf("~"),
        on = kupHas(key.slice(0, i), key.slice(i + 1));
      if (b.tagName == "BUTTON") {
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on);
        const ic = b.querySelector("i");
        if (ic) ic.textContent = on ? "✓" : "+";
      } else {
        b.classList.toggle("kin", on);
        const ic = b.querySelector("i");
        if (ic) ic.textContent = on ? "✓" : "+";
      }
    });
    let bar = document.getElementById("kbar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "kbar";
      document.body.appendChild(bar);
    }
    const C = kupCalc();
    if (!C.L.length) {
      bar.hidden = true;
      kupOpen = false;
      document.body.classList.remove("kupon");
      return;
    }
    bar.hidden = false;
    document.body.classList.add("kupon");
    const rows = C.L.map(
      (x) => `<li><div class="kl"><small>${esc(dayShort(x.m.g || DAY.today))} · ${esc(x.m.t || "")} · ${esc(comp(x.m))}</small><b>${tlg(x.m.h)}${esc(x.m.h)} – ${tlg(x.m.a)}${esc(x.m.a)}</b><span>${esc(mkName(x.k))}${x.pp != null ? ` · model %${Math.round(x.pp * 100)}` : ""}</span></div>
<label class="ko"><span>Oran</span><input type="text" inputmode="decimal" value="${x.o > 1 ? oddf(x.o) : ""}" placeholder="—" data-ko="${esc(x.id)}" aria-label="${esc(x.m.h)} – ${esc(x.m.a)} oranı"></label><button type="button" class="kx" data-kx="${esc(x.id)}" aria-label="${esc(x.m.h)} – ${esc(x.m.a)} kupondan çıkar">×</button></li>`,
    ).join("");
    bar.innerHTML = `<button type="button" class="kbtn" aria-expanded="${kupOpen}" aria-controls="ksheet"><span class="kn num">${C.L.length}</span><span><b class="kt">${esc(KUP.n || "Kuponum")}</b><small>${KUP.eid ? "düzenleniyor · " : ""}${C.L.length} maç · oran ${oddf(C.o)}</small></span><span class="kw num">${tl(C.win)}</span><i aria-hidden="true"></i></button>
<div id="ksheet" class="ksheet" ${kupOpen ? "" : "hidden"} role="region" aria-label="Kupon">
<label class="knm"><span>Kupon adı</span><input type="text" id="knm" maxlength="40" autocomplete="off" value="${esc(KUP.n || "")}" placeholder="Örn. Hafta sonu üstleri"></label>
<ol class="klist">${rows}</ol>
${C.miss ? `<p class="kmiss">${C.miss} maçın oranı yok; oranı kendin yazabilirsin, yazmazsan hesaba 1,00 olarak girer.</p>` : ""}
<div class="kcalc"><label><span>Yatırım</span><span class="kin2"><input type="text" inputmode="decimal" id="kst" value="${String(KUP.st).replace(".", ",")}" aria-label="Yatırım tutarı (TL)"><em>TL</em></span></label>
<div><span>Toplam oran</span><b class="num">${oddf(C.o)}</b></div><div><span>Olası kazanç</span><b class="num kwin">${tl(C.win)}</b></div>${C.p != null ? `<div><span>Modelin olasılığı</span><b class="num">%${(C.p * 100).toFixed(C.p < 0.1 ? 1 : 0).replace(".", ",")}</b></div>` : ""}</div>
${C.L.length < YAPN ? `<button type="button" class="ktm" id="ktm">Kalanını Kupon yapıcı tamamlasın</button>` : ""}<div class="kact"><button type="button" class="pgo" id="ksave">${ROLE && TOK ? "Kaydet" : KUP.eid ? "Değişiklikleri kaydet" : "Kuponu kaydet"}</button>${ROLE && TOK ? `<button type="button" class="kshr" id="kshr" title="Kaydeder ve Kuponlar sayfasında herkese gösterir">Paylaş</button>` : ""}<button type="button" class="lbd" id="kclr">${KUP.eid ? "Vazgeç" : "Temizle"}</button></div></div>`;
    const nm = bar.querySelector("#knm");
    nm.oninput = () => {
      KUP.n = nm.value.replace(/\s+/g, " ").slice(0, 40);
      kupSave();
      bar.querySelector(".kt").textContent = KUP.n.trim() || "Kuponum";
    };
    bar.querySelector(".kbtn").onclick = () => {
      kupOpen = !kupOpen;
      kupPaint();
    };
    bar.querySelectorAll("[data-kx]").forEach(
      (b) =>
        (b.onclick = () => {
          KUP.legs = KUP.legs.filter((x) => x.id != b.dataset.kx);
          if (!KUP.legs.length && !KUP.eid) KUP.n = "";
          kupSave();
          kupPaint();
        }),
    );
    const num = (v) => parseFloat(String(v).replace(/\s/g, "").replace(",", "."));
    bar.querySelectorAll("[data-ko]").forEach(
      (inp) =>
        (inp.onchange = () => {
          const v = num(inp.value),
            L = KUP.legs.find((x) => x.id == inp.dataset.ko);
          if (L) L.o = v > 1 && v < 1000 ? +v.toFixed(2) : null;
          kupSave();
          kupPaint();
        }),
    );
    const st = bar.querySelector("#kst");
    st.oninput = () => {
      const v = num(st.value);
      if (v > 0 && v < 1e7) {
        KUP.st = v;
        kupSave();
        bar.querySelectorAll(".kwin, .kw").forEach((e) => (e.textContent = tl(v * kupCalc().o)));
      }
    };
    bar.querySelector("#kclr").onclick = () => {
      const ed = !!KUP.eid;
      KUP = { legs: [], st: KUP.st, n: "", eid: "" };
      kupSave();
      kupPaint();
      if (ed) kupToast("Düzenleme iptal edildi");
    };
    bar.querySelector("#ksave").onclick = () => {
      if (needProfile({ t: "ku" })) return;
      kupStore();
    };
    const ktm = bar.querySelector("#ktm");
    if (ktm) ktm.onclick = () => yapBasla(KUP.legs);
    const sh = bar.querySelector("#kshr");
    if (sh)
      sh.onclick = () => {
        sh.disabled = true;
        const id = kupStore();
        if (id) kupShare(id);
      };
  }
  /* ===== Paylaşılan kuponlar (26 Aralık): yönetici paylaşır, Kuponlar sayfasında herkes görür ===== */
  let KPL = null;
  async function kupShare(id) {
    const c = PS.coupons[id];
    if (!c) return;
    /* yatırım tutarı paylaşılmaz */
    const j = await api("kupon_set", { cid: id, c: { n: c.n || "", legs: c.legs.map((l) => ({ id: l.id, g: l.g, t: l.t, h: l.h, a: l.a, c: l.c, k: l.k, o: l.o, p: l.p })) } }).catch(() => null);
    if (!j || !j.ok) return kupToast("Paylaşılamadı. " + ((j && (j.msg || (j.err == "yetki" ? "Yeniden giriş yap." : ""))) || "Bağlantıyı kontrol et."));
    c.sh = j.id;
    KPL = null;
    saveLocal();
    kupToast("Kupon paylaşıldı");
    if (view == "profil" || view == "kuponlar") route();
  }
  async function kupUnshare(sid) {
    const j = await api("kupon_del", { id: sid }).catch(() => null);
    if (!j || !j.ok) return kupToast("Paylaşım kaldırılamadı, yeniden dene");
    Object.values(PS.coupons).forEach((c) => c.sh == sid && delete c.sh);
    KPL = null;
    saveLocal();
    kupToast("Paylaşım kaldırıldı");
    if (view == "profil" || view == "kuponlar") route();
  }
  function kuponPage() {
    const head = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Kuponlar</h1><div class="kgit"><button type="button" class="sgo" data-ft="yap">Kupon yapıcı →</button><button type="button" class="sgo" data-ft="filtre">Kendi filtren →</button></div>`,
      msg = (t) => {
        app.innerHTML = `${head}<p class="emptyp">${t}</p>${footHTML()}</div>`;
        document.getElementById("bk").onclick = () => goBack();
      };
    /* her açılışta yenilenir; eldeki liste varsa beklerken o gösterilir */
    const get = () =>
      fetch("api.php?a=kuponlar", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => {
          if (!Array.isArray(j.l)) throw 0;
          KPL = j.l;
          if (view == "kuponlar") draw();
        })
        .catch(() => view == "kuponlar" && !KPL && msg("Kuponlar yüklenemedi. Biraz sonra yeniden dene."));
    const draw = () => {
      if (!KPL.length) return msg(ROLE ? "Henüz paylaşılan kupon yok. Kuponunu hazırlayıp kupon kutusundaki “Paylaş” düğmesine bas." : "Henüz paylaşılan kupon yok.");
      const L = KPL.map((c) => ({ c, r: couponState(c) })),
        done = L.filter((x) => x.r == "W" || x.r == "L"),
        won = done.filter((x) => x.r == "W").length;
      const card = ({ c, r }) => {
        const R = KLBL[r];
        return `<li class="pkc ${R ? "b" + R[1] : ""}"><div class="pkh"><div><b>${esc(c.n || fdate(c.g) + " kuponu")}</b><small>${esc(fdate(c.g))} · ${c.legs.length} maç · toplam oran <b class="num">${oddf(c.o)}</b>${c.p != null ? ` · model ${pc(c.p)}` : ""}</small></div><span class="pr">${R ? R[0] : "bekliyor"}</span></div>
<ul class="plst">${c.legs
          .map((l) => {
            const m = M.find((z) => z.id == l.id),
              LR = RLBL[l.r || (m ? legState(l) : null)],
              s = m && stOf(m),
              sc = l.s || (s && s.st == "in" && s.s ? s.s.join("-") : "");
            return `<li class="${LR ? "b" + LR[1] : ""}"><button class="pli" type="button" ${m ? `data-open="${esc(l.id)}"` : "disabled"}><small>${esc(dayShort(l.g))}${l.t ? " " + esc(l.t) : ""} · ${esc(l.c || "")}${sc ? " · " + esc(sc) : ""}</small><b>${tlg(l.h)}${esc(l.h)} – ${tlg(l.a)}${esc(l.a)}</b></button><span class="po">${esc(mkName(l.k))}<small>${l.o ? "oran " + oddf(l.o) : "oran yok"}</small></span><span class="pr">${LR ? LR[0] : "bekliyor"}</span></li>`;
          })
          .join("")}</ul>${ROLE && TOK ? `<div class="pka"><button type="button" class="pka-del" data-ush="${esc(c.id)}">Paylaşımı kaldır</button></div>` : ""}</li>`;
      };
      app.innerHTML = `${head}<p class="sint">Editörün paylaştığı kuponlar. Kuponlar maçlar başlamadan paylaşılır, sonuçlar maç bitince yazılır. Toplam oran, paylaşıldığı andaki oranlarla hesaplanır.</p>
<div class="agrid">${[[L.length, "kupon"], [done.length ? won + "/" + done.length : "—", "tutan"], [L.length - done.length, "bekleyen"]].map(([v, l]) => `<div class="pt"><b class="num">${v}</b><span>${l}</span></div>`).join("")}</div>
<ul class="pkl kpl">${L.map(card).join("")}</ul>${footHTML()}</div>`;
      document.getElementById("bk").onclick = () => goBack();
      app.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => go("mac-" + b.dataset.open)));
      app.querySelectorAll("[data-ush]").forEach((b) => (b.onclick = () => confirm("Kupon paylaşımdan kaldırılsın mı? Profilindeki kupon silinmez.") && kupUnshare(b.dataset.ush)));
    };
    KPL ? draw() : msg("Kuponlar yükleniyor…");
    get();
  }
  /* ===== Kupon yapıcı ve kendi filtren (27 Aralık) ===== */
  const FLTK = ["Üst 2.5", "Üst 3.5", "Alt 2.5", "KG Var", "MS", "ÇŞ"],
    fltAd = (k) => (k == "MS" ? "Maç sonucu" : k == "ÇŞ" ? "Çifte şans" : mkName(k)),
    macTs = (m) => Date.parse(`${m.g || DAY.today}T${m.t || "00:00"}:00+03:00`),
    acikMac = (m) => stK(m) == "pre" && m.lh > 0 && m.la > 0 && macTs(m) > Date.now();
  /* seçenek düğmeleri ve açılır liste: ikisi de listelerdeki filtre çubuğunun görünümünü kullanır */
  const fcip = (k, l, O, v) => `<div class="lbf"><span>${l}</span><div class="lbc" role="group" aria-label="${l}">${O.map(([x, t]) => `<button type="button" data-fc="${k}" data-v="${esc(x)}" aria-pressed="${String(x) == String(v)}">${esc(t)}</button>`).join("")}</div></div>`,
    fsec = (k, l, O, v) => `<label class="lbf lbsel"><span>${l}</span><select data-fs="${k}">${O.map(([x, t]) => `<option value="${esc(x)}"${String(x) == String(v) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
  function fwire(set) {
    app.querySelectorAll("[data-fc]").forEach((b) => (b.onclick = () => set(b.dataset.fc, b.dataset.v, `[data-fc="${b.dataset.fc}"][data-v="${b.dataset.v}"]`)));
    app.querySelectorAll("[data-fs]").forEach((s) => (s.onchange = () => set(s.dataset.fs, s.value, `[data-fs="${s.dataset.fs}"]`)));
  }
  const gunAd = (g) => (g == DAY.today ? "Bugün" : g == addDay(DAY.today, 1) ? "Yarın" : dayShort(g));
  const yerinde = (ciz, odak) => {
    const y = scrollY;
    ciz();
    scrollTo(0, y);
    const f = odak && app.querySelector(odak);
    if (f) f.focus({ preventScroll: true });
  };

  /* 1 Ocak 2027 (Tolga istedi): toplam oran çubukla seçilir; maç sabitleme ve değiştirme, bahis türü, saat, üç kupon, kendi maçından başlama ve geçmiş karnesi */
  const YAPO = [[1.3, 3, 0.1], [3.25, 5, 0.25], [5.5, 10, 0.5], [11, 25, 1]].flatMap(([a, b, s]) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => +(a + i * s).toFixed(2))),
    YAPK = ["Üst 2.5", "Üst 3.5", "KG Var", "KG Yok", "1", "2", "1X", "X2"],
    YAPN = 6;

  /* tek maçın oranı 1,10 ile 2,85 arasında kalır (olasılık en az %30, iddaa payı düşülünce); o maç sayısıyla ulaşılamayan toplam oran çubukta olmaz */
  const yapO = (n) => YAPO.filter((v) => v <= 2.85 ** n && v >= 1.1 ** n);
  const yapYakin = (v, n) => yapO(n).reduce((a, b) => (Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a));
  /* sb: sabit maçlar [{id, k}] · x: üyenin çıkardığı maçlar · d: elle değişen kupon {sec, L: [[maç, seçenek], …]} */
  let YAP = { n: 3, o: 2.5, g: "", kt: [], s0: 0, s1: 24, sb: [], x: [], d: null, lb: 0 };
  /* Her maçtan en çok bir seçenek. Olasılık, oranın verdiği (paysız) olasılıktır: testte bizim modelden daha isabetliydi.
     Modelin oranın 10 puandan fazla altında kaldığı seçenek alınmaz. Kupondaki oranlar birbirine yakındır (30 Aralık, Tolga: 1,10 ile 1,91 yan yana gelmesin):
     en yüksek oran en düşüğün önce en çok 1,15 katı; öyle kupon çıkmazsa en çok 1,25 katı. O da yoksa kupon kurulmaz.
     Dönen kupon, bu kurala uyan ve toplam oranı aralıkta kalanların en olası olanı. */
  const YAPF = [1.15, 1.25],
    /* toplam oranın istenen orana göre aralığı: önce en yakını denenir */
    YAPT = [[0.99, 1.03], [0.98, 1.06], [0.93, 1.12], [0.88, 1.2]];
  const yapAday = (m, hi, I = iddI(m)) =>
    (YAP.kt.length ? YAP.kt : YAPK).map((k) => ({ m, k, o: I[k], p: I[k] >= 1.1 && I[k] <= hi ? fairP(I, k) : null })).filter((x) => x.p != null && x.p >= 0.3 && legP(m, x.k) >= x.p - 0.1);
  const yapTop = (L) => ({ L: [...L].sort((a, b) => macTs(a.m) - macTs(b.m)), o: L.reduce((s, x) => s * x.o, 1), p: L.reduce((s, x) => s * x.p, 1) });
  const yapYak = (L) => Math.max(...L.map((x) => x.o)) <= Math.min(...L.map((x) => x.o)) * YAPF[1] + 1e-9;
  /* üyenin sabitlediği seçenek; yapıcının listesinde olmayan bahis de olabilir (oranı açıksa) */
  const yapLeg = (m, k) => {
    const o = m && acikMac(m) ? iddO(m, k) : null,
      f = o ? fairP(iddI(m), k) : null,
      p = o ? (f != null ? f : legP(m, k)) : null;
    return p != null ? { m, k, o, p } : null;
  };
  /* C: maç maç seçenekler · n: kupondaki maç sayısı · S: her kuponda bulunacak sabit maçlar */
  function yapKur(C, n, lo, hi, S = []) {
    const r = n - S.length,
      so = S.reduce((s, x) => s * x.o, 1),
      sp = S.reduce((s, x) => s * x.p, 1),
      mn = Math.min(...S.map((x) => x.o)),
      mx = Math.max(...S.map((x) => x.o));
    if (r < 0 || C.length < r || (S.length && !yapYak(S))) return null;
    if (!r) return so >= lo && so <= hi ? yapTop(S) : null;
    const O = [...new Set([...C.flatMap((X) => X.map((x) => x.o)), ...S.map((x) => x.o)])].sort((a, b) => a - b);
    for (const f of YAPF) {
      let best = null;
      /* a: kupondaki en düşük oran; toplamı aralığa düşüremeyecek ya da sabit maçlara uymayan a'lar denenmez */
      O.forEach((a) => {
        if (S.length && (a > mn || mx > a * f + 1e-9)) return;
        if (so * a ** r > hi + 1e-9 || so * (a * f) ** r < lo - 1e-9) return;
        const K = yapSec(C.map((X) => X.filter((x) => x.o >= a && x.o <= a * f + 1e-9)).filter((X) => X.length), r, lo / so, hi / so, a, a * f);
        if (K && (!best || K.p > best.p)) best = K;
      });
      if (best) return yapTop([...S, ...best.L]);
    }
    return null;
  }
  const yapAra = (C, n, T, S) => {
    for (const [a, b] of YAPT) {
      const K = yapKur(C, n, T * a, T * b, S);
      if (K) return K;
    }
    return null;
  };
  function yapSec(C, n, lo, hi, a, b) {
    /* a, b: tek maçın oran aralığı; kalan maçlarla istenen toplama ulaşamayacak yarım kuponlar bırakılır */
    if (C.length < n) return null;
    /* T[j]: j seçimlik kuponlar; toplam oranı yakın olanlardan yalnızca en olası olanı tutulur */
    const T = Array.from({ length: n + 1 }, () => new Map());
    T[0].set(0, { p: 1, o: 1 });
    C.forEach((X) => {
      for (let j = n - 1; j >= 0; j--)
        T[j].forEach((s) =>
          X.forEach((x) => {
            const o = s.o * x.o;
            if (o * a ** (n - 1 - j) > hi || o * b ** (n - 1 - j) < lo - 1e-9) return;
            const z = Math.round(Math.log(o) * 400),
              e = T[j + 1].get(z);
            if (!e || s.p * x.p > e.p) T[j + 1].set(z, { p: s.p * x.p, o, x, s });
          }),
        );
    });
    let best = null;
    T[n].forEach((s) => (!best || s.p > best.p) && (best = s));
    if (!best) return null;
    const L = [];
    for (let s = best; s.x; s = s.s) L.push(s.x);
    return { L: L.sort((a, b) => macTs(a.m) - macTs(b.m)), o: best.o, p: best.p };
  }
  /* 31 Aralık (Tolga istedi): üyenin kayıtlı kuponlarında da olan maç uyarı alır. {maç: [{n: kupon adı, k: seçenek}]} */
  function yapVar() {
    const R = {};
    Object.values(PS.coupons).forEach((c) => (c.legs || []).forEach((l) => {
      const m = macBul(l.id),
        id = m ? m.id : l.id;
      (R[id] = R[id] || []).push({ n: c.n || "", k: l.k });
    }));
    return R;
  }
  /* "Değiştir": yalnızca o maçın yerine, oran kuralına ve istenen toplama uyan en olası maç konur; olmazsa kupon o maç olmadan yeniden kurulur.
     C: konabilecek maçların seçenekleri (çıkarılanlar ve başka kuponlardakiler ayıklanmış) */
  function yapDegis(K, id, C, n, T, S) {
    const L = K.L.filter((x) => x.m.id != id),
      var_ = new Set([id, ...L.map((x) => x.m.id)]),
      A = C.filter((X) => !var_.has(X[0].m.id)).flat();
    for (const [a, b] of YAPT)
      for (const f of YAPF) {
        let best = null;
        A.forEach((x) => {
          const O = [...L.map((y) => y.o), x.o],
            t = O.reduce((s, o) => s * o, 1);
          if (t >= T * a && t <= T * b && Math.max(...O) <= Math.min(...O) * f + 1e-9 && (!best || x.p > best.p)) best = x;
        });
        if (best) return { K: yapTop([...L, best]), tek: true };
      }
    const Y = yapAra(C.filter((X) => X[0].m.id != id), n, T, S);
    return Y && { K: Y, tek: false };
  }
  const yapSaat = (m) => {
    const s = parseInt(m.t || "0", 10);
    return s >= YAP.s0 && s < YAP.s1;
  };
  const yapSec2 = () => [YAP.n, YAP.o, YAP.g, YAP.s0, YAP.s1, YAP.lb, ...YAP.kt].join("|");
  /* Lig başarısı (2 Ocak 2027, Tolga istedi; lig adı seçilmez): son 60 günün biten maçlarında oranların en olası gördüğü bahis (oranı 1,10+) ligde yüzde kaç tutmuş.
     En az YLMIN maçı olmayan lig ölçülmemiş sayılır. L: {lig: [maç, tutan]} */
  const YLMIN = 15,
    YLS = [60, 65, 70, 75];
  const ylTut = (r) => {
    const A = YAPK.map((k) => ({ k, p: r.o && r.o[k] >= 1.1 ? fairP(r.o, k) : null })).filter((x) => x.p != null);
    if (!A.length) return null;
    const e = evalBet(A.reduce((a, b) => (b.p > a.p ? b : a)).k, { st: "post", s: r.s, ht: r.ht, n9: r.n9 });
    return e == "W" ? 1 : e == "L" ? 0 : null;
  };
  const ylUyar = (L, c, lb) => !lb || (L && L[c] && L[c][0] >= YLMIN && Math.round((L[c][1] / L[c][0]) * 100) >= lb);
  /* tum: bugüne kadarki sayılar · gun[g]: g gününden önceki sayılar (karne geleceği görmesin) */
  let YLG = null;
  function ylVeri() {
    if (YLG || !GEC || !GEC.m) return YLG;
    const L = {}, gun = {};
    [...GEC.m].sort((a, b) => (a.g < b.g ? -1 : a.g > b.g ? 1 : 0)).forEach((r) => {
      if (!gun[r.g]) gun[r.g] = Object.fromEntries(Object.entries(L).map(([c, x]) => [c, [...x]]));
      const t = ylTut(r);
      if (t != null) ((L[comp(r)] = L[comp(r)] || [0, 0])[0]++, (L[comp(r)][1] += t));
    });
    return (YLG = { tum: L, gun });
  }
  const ylTum = () => (ylVeri() || {}).tum;
  /* son 60 günün maçları; gelince lig başarısı ve karne yeniden çizilir */
  function yapGec() {
    if ((GEC && GEC.m) || GECB) return;
    GECB = 1;
    fetch("api.php?a=gecmis")
      .then((r) => r.json())
      .then((j) => j && j.m && j.m.length && (GEC = j))
      .catch(() => {})
      .then(() => {
        GECB = GEC ? 0 : 2;
        if (view == "yap") YAP.lb || YAP.ac == "lb" ? yerinde(yapPage) : yapKarne();
      });
  }
  /* seçimlerle kurulan kupon (2 Ocak: Tolga 2. ve 3. kupon seçeneğini kaldırttı) */
  function yapHesap() {
    const S = YAP.sb.map((x) => yapLeg(macBul(x.id), x.k)).filter(Boolean);
    YAP.sb = S.map((x) => ({ id: x.m.id, k: x.k }));
    const sec = yapSec2(),
      T = YAP.o,
      sid = new Set(S.map((x) => x.m.id)),
      GM = M.filter((m) => acikMac(m) && fairP(iddI(m), "1") != null && (YAP.g == "hep" || (m.g || DAY.today) == YAP.g) && ylUyar(ylTum(), comp(m), YAP.lb) && yapSaat(m)),
      C = GM.filter((m) => !sid.has(m.id) && !YAP.x.includes(m.id)).map((m) => yapAday(m, T * 1.2)).filter((X) => X.length);
    let K = null;
    if (YAP.d) {
      const L = YAP.d.sec == sec ? YAP.d.L.map(([id, k]) => yapLeg(macBul(id), k)) : [null];
      /* seçim değişince, maçı başlayınca ya da yeni sabitlenen maçı içermeyince bırakılır */
      if (L.every(Boolean) && S.every((s) => L.some((y) => y.m.id == s.m.id && y.k == s.k))) K = yapTop(L);
      else YAP.d = null;
    }
    return { S, C, K: K || yapAra(C, YAP.n, T, S), sec, T };
  }
  /* istenen toplam oranla kupon çıkmıyorsa çıkan en yakın oran */
  function yapOner(H) {
    return yapO(YAP.n).filter((v) => v != H.T).sort((a, b) => Math.abs(Math.log(a / H.T)) - Math.abs(Math.log(b / H.T))).find((v) => yapAra(H.C, YAP.n, v, H.S));
  }
  /* maçı sabitleyip yapıcıyı açar (maç sayfası ve açık kupon); L: [{id, k}] */
  function yapBasla(L) {
    const S = L.map((x) => yapLeg(macBul(x.id), x.k)).filter(Boolean);
    if (!S.length) return kupToast("Bu maçların açık oranı yok, kupon yapıcıya alınamıyor", 3500);
    if (S.length >= YAPN) return kupToast(`Kupon yapıcı en çok ${YAPN} maçlık kupon kurar`, 3500);
    const n = Math.max(YAP.n, S.length + 1),
      o = S.reduce((s, x) => s * x.o, 1);
    YAP = { ...YAP, n, o: yapYakin(o ** (n / S.length), n), g: S.every((x) => x.m.g == S[0].m.g) ? S[0].m.g || DAY.today : "hep", s0: 0, s1: 24, sb: S.map((x) => ({ id: x.m.id, k: x.k })), x: YAP.x.filter((id) => !S.some((s) => s.m.id == id)), d: null };
    kupOpen = false;
    kupPaint();
    if (S.length < L.length) kupToast(`${L.length - S.length} maçın açık oranı yok, yapıcıya alınmadı`, 3500);
    view == "yap" ? yapPage() : go("yap");
  }
  /* maç sayfasından: yapıcının o maçta seçeceği en olası bahis, yoksa oranı olan ilk bahis */
  function yapMacK(m) {
    const A = yapAday(m, 2.85).sort((a, b) => b.p - a.p)[0];
    return A ? A.k : YAPK.find((k) => yapLeg(m, k));
  }

  /* Geçmiş karnesi: aynı seçimlerle geçmişte her gün bir kupon kurulsaydı kaçı tutardı (Geçmiş sayfasının maçları ve maç öncesi son oranları) */
  let YKR = null;
  const ykrSec = () => [YAP.n, YAP.o, YAP.s0, YAP.s1, YAP.lb, ...YAP.kt].join("|");
  function yapKarne() {
    const sec = ykrSec();
    if (YKR && YKR.sec == sec) return ykrPaint();
    if (!GEC || !GEC.m) {
      yapGec();
      return ykrPaint();
    }
    const Z = (YKR = { sec, son: 0, n: 0, w: 0, p: 0, g: 0, bos: 0, L: [] }),
      D = {};
    GEC.m.forEach((r) => r.o && yapSaat(r) && ylUyar(ylVeri().gun[r.g], comp(r), YAP.lb) && (D[r.g] = D[r.g] || []).push(r));
    const G = Object.keys(D).sort().reverse();
    ykrPaint();
    const adim = () => {
      /* seçim değiştiyse ya da sayfadan çıkıldıysa bırakılır */
      if (YKR !== Z || view != "yap" || ykrSec() != sec) return YKR === Z && (YKR = null);
      const t = performance.now();
      while (G.length && performance.now() - t < 12) {
        const g = G.shift(),
          K = yapAra(D[g].map((r) => yapAday(r, YAP.o * 1.2, r.o)).filter((X) => X.length), YAP.n, YAP.o, []),
          E = K && K.L.map((x) => evalBet(x.k, { st: "post", s: x.m.s, ht: x.m.ht, n9: x.m.n9 }));
        if (!K || !E.every((e) => e == "W" || e == "L")) {
          Z.bos++;
          continue;
        }
        const w = E.every((e) => e == "W");
        Z.n++, (Z.p += K.p);
        if (w) Z.w++, (Z.g += K.o);
        Z.L.push({ g, K, E, w });
      }
      if (G.length) return setTimeout(adim, 0);
      Z.son = 1;
      ykrPaint();
    };
    setTimeout(adim, 0);
  }
  function ykrPaint() {
    const el = document.getElementById("ykr");
    if (!el) return;
    const Z = YKR,
      ac = el.querySelector("details[open]");
    const kz = Z && Math.round((Z.g - Z.n) * 100);
    const bas = (t) => `<p class="ykb"><span>Geçmiş karnesi</span><b>${t}</b></p>`;
    el.innerHTML =
      GECB == 2 ? bas("şu an alınamadı")
      : !Z || !Z.son ? bas("hesaplanıyor…")
      : !Z.n ? bas("bu seçimle kupon çıkmıyor")
      : `<details${ac ? " open" : ""}><summary class="ykb"><span>Son ${GEC.days} günde bu seçimle</span><b class="num">${Z.w}/${Z.n} kupon tuttu</b></summary><p class="ykn">Her gün bir kupon kurulsaydı %${Math.round((Z.w / Z.n) * 100)} tutardı, oranlara göre beklenen ${pc(Z.p / Z.n)}. Her kupona 100 TL yatırılsa ${kz >= 0 ? "kâr" : "zarar"} <b>${bnzN(Math.abs(kz))} TL</b>.${Z.bos ? ` ${Z.bos} gün uygun kupon çıkmadı.` : ""}${Z.n < 30 ? " 30 kupondan az, şans payı büyük." : ""}${YAP.lb ? " Lig başarısı, her gün için o günden önceki maçlardan sayıldı." : ""} KG oranı yalnızca son günlerde kayıtlı.</p><ol class="ykl">${Z.L.map((x) => `<li class="${x.w ? "w" : "l"}"><b>${esc(dayShort(x.g))} · oran ${oddf(x.K.o)}<em>${x.w ? "Kazandı" : "Kaybetti"}</em></b>${x.K.L.map((y, i) => `<small><span>${esc(y.m.h)} <span class="num">${y.m.s[0]}-${y.m.s[1]}</span> ${esc(y.m.a)}</span><span>${esc(mkName(y.k))} ${x.E[i] == "W" ? "✓" : "✗"}</span></small>`).join("")}</li>`).join("")}</ol></details>`;
  }

  function yapPage() {
    const A = M.filter((m) => acikMac(m) && fairP(iddI(m), "1") != null),
      G = [...new Set(A.map((m) => m.g || DAY.today))].sort();
    if (YAP.g == "hep" ? G.length < 2 : !G.includes(YAP.g)) YAP.g = G[0] || "";
    YAP.o = yapYakin(YAP.o, YAP.n);
    const YO = yapO(YAP.n),
      sa = (h) => String(h).padStart(2, "0") + ".00",
      cip = (k, l, L, ad) => `<div class="lbc" role="group" aria-label="${l}">${L.map((x) => `<button type="button" data-yk="${k}" data-v="${esc(x)}" aria-pressed="${YAP[k].includes(x)}">${esc(ad(x))}</button>`).join("")}</div>`,
      kac = (k, ad) => (!YAP[k].length ? "Hepsi" : YAP[k].length == 1 ? ad(YAP[k][0]) : YAP[k].length + " seçili"),
      dk = (h) => String(h).padStart(2, "0"),
      ligSec = () => {
        const L = ylTum(),
          GA = A.filter((m) => YAP.g == "hep" || (m.g || DAY.today) == YAP.g),
          say = (v) => GA.filter((m) => ylUyar(L, comp(m), v)),
          X = say(YAP.lb);
        return `${fcip("lb", "Lig başarısı", [[0, "Hepsi"], ...YLS.map((v) => [v, `%${v} ve üzeri`])], YAP.lb)}<p class="ylb">${GECB == 2 ? "Lig başarısı şu an alınamadı, biraz sonra yeniden dene." : !L ? "Lig başarısı hesaplanıyor…" : `${YAP.lb ? `Seçtiğin günde bu sınıra uyan ${new Set(X.map(comp)).size} lig, ${X.length} maç var. ` : ""}Son 60 günde her maçın en olası bahsi ligde yüzde kaç tutmuş, ona bakılır. ${YLMIN} maçtan az oynanan lig sınırı geçemez.`}</p>`;
      },
      /* 2 Ocak 2027 (Tolga, Örnek 2): seçimler tek satırda durur; dokunulanın seçenekleri altında açılır */
      SC = [
        ["g", "Gün", YAP.g == "hep" ? "Hepsi" : gunAd(YAP.g), () => fcip("g", "Gün", [...G.map((g) => [g, gunAd(g)]), ...(G.length > 1 ? [["hep", "Hepsi"]] : [])], YAP.g)],
        ["n", "Maç", YAP.n + " maç", () => fcip("n", "Maç sayısı", [1, 2, 3, 4, 5, 6].map((x) => [x, String(x)]), YAP.n)],
        ["kt", "Bahis", kac("kt", mkName), () => cip("kt", "Bahis türü", YAPK, mkName)],
        ["lb", "Lig başarısı", YAP.lb ? `%${YAP.lb}+` : "Hepsi", ligSec],
        ["s", "Saat", YAP.s0 && YAP.s1 < 24 ? `${dk(YAP.s0)}–${dk(YAP.s1)}` : YAP.s0 ? sa(YAP.s0) + "+" : YAP.s1 < 24 ? "–" + sa(YAP.s1) : "Hepsi", () => `<div class="lbg ysa">${fsec("s0", "En erken saat", [[0, "Fark etmez"], ...Array.from({ length: 13 }, (_, i) => i + 11).filter((h) => h < YAP.s1).map((h) => [h, sa(h)])], YAP.s0)}${fsec("s1", "En geç saat", [...Array.from({ length: 12 }, (_, i) => i + 12).filter((h) => h > YAP.s0).map((h) => [h, sa(h)]), [24, "Fark etmez"]], YAP.s1)}</div>`],
      ],
      acik = SC.find((x) => x[0] == YAP.ac);
    app.innerHTML = `<div class="w yk2"><button class="back" id="bk">← Geri</button><h1 class="pgt">Kupon yapıcı</h1>
${A.length ? `<div class="ysc" role="group" aria-label="Seçimler">${SC.map(([k, l, v]) => `<button type="button" data-yac="${k}" aria-expanded="${YAP.ac == k}"><small>${l}</small><span>${esc(v)}</span></button>`).join("")}</div>${acik ? `<div class="ysp fkg">${acik[3]()}</div>` : ""}
<div class="yus"><span>Toplam oran <output id="yoo" class="num" for="yor"></output></span><span id="yob" class="num"></span></div>
<div class="yor" id="yoc"><input type="range" id="yor" min="0" max="${YO.length - 1}" step="1" value="${YO.indexOf(YAP.o)}" aria-label="Toplam oran"></div>
<div class="yol num"><span>${oddf(YO[0])}</span><span>${oddf(YO[YO.length - 1])}</span></div>
<section id="yks"></section><section id="ykr"></section>
<p class="sint">Maç sayısını seç, toplam oranı kaydırarak belirle; oranları birbirine yakın maçlardan tutma ihtimali en yüksek kupon kurulur. Beğendiğin maçı sabitle, beğenmediğini değiştir. Kendi maçından başlamak için maç sayfasındaki ya da açık kuponundaki düğmeyi kullan. İhtimal, oranlardan sitenin payı çıkarılarak hesaplanır; modelimizin katılmadığı seçenekler alınmaz.</p>`
      : `<p class="emptyp">Şu an oranı açık maç yok. Oranlar gelince kupon buradan kurulur.</p>`}${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    if (!A.length) return;
    fwire((k, v, od) => ((YAP[k] = k == "g" ? v : +v), yerinde(yapPage, od)));
    app.querySelectorAll("[data-yac]").forEach((b) => (b.onclick = () => ((YAP.ac = YAP.ac == b.dataset.yac ? "" : b.dataset.yac), yerinde(yapPage, `[data-yac="${b.dataset.yac}"]`))));
    app.querySelectorAll("[data-yk]").forEach((b) => (b.onclick = () => {
      const k = b.dataset.yk,
        v = b.dataset.v;
      YAP[k] = YAP[k].includes(v) ? YAP[k].filter((x) => x != v) : [...YAP[k], v];
      yerinde(yapPage, `[data-yk="${k}"][data-v="${CSS.escape(v)}"]`);
    }));
    /* çubuk: fare ya da parmak çubuğun neresine değerse oraya gider; kayarken yalnızca yazı değişir, kupon bırakınca kurulur (klavyede kısa beklemeyle) */
    const r = document.getElementById("yor"),
      cb = document.getElementById("yoc"),
      yaz = () => {
        document.getElementById("yoo").textContent = oddf(YAP.o);
        document.getElementById("yob").textContent = `${bnzN(KUP.st)} TL yatırırsan ~${bnzN(Math.round(KUP.st * YAP.o))} TL`;
        r.setAttribute("aria-valuetext", oddf(YAP.o));
        cb.style.setProperty("--d", YO.length > 1 ? r.value / (YO.length - 1) : 0);
      };
    let bek = 0,
      tut = 0,
      bas = 0;
    const git = (e) => {
      const q = cb.getBoundingClientRect(),
        v = Math.round(Math.min(1, Math.max(0, (e.clientX - q.left - 12) / (q.width - 24))) * (YO.length - 1));
      if (v == +r.value) return;
      r.value = v;
      YAP.o = YO[v];
      yaz();
    };
    cb.onpointerdown = (e) => {
      if (e.button) return;
      e.preventDefault();
      clearTimeout(bek);
      tut = 1;
      bas = YAP.o;
      try { cb.setPointerCapture(e.pointerId); } catch (x) {}
      r.focus({ preventScroll: true });
      git(e);
    };
    cb.onpointermove = (e) => tut && git(e);
    cb.onpointerup = () => {
      if (!tut) return;
      tut = 0;
      if (YAP.o != bas) setTimeout(() => view == "yap" && r.isConnected && yapCiz(), 0);
    };
    /* parmak aşağı yukarı kayarsa sayfa kayar, oran eski yerine döner */
    cb.onpointercancel = () => {
      if (!tut) return;
      tut = 0;
      YAP.o = bas;
      r.value = YO.indexOf(bas);
      yaz();
    };
    r.oninput = () => {
      YAP.o = YO[+r.value];
      yaz();
      clearTimeout(bek);
      bek = setTimeout(() => view == "yap" && r.isConnected && yapCiz(), 250);
    };
    yaz();
    yapCiz();
  }
  /* kuponların ve karnenin bölümü; seçim düğmelerine dokunmaz */
  function yapCiz(odak) {
    const H = yapHesap(),
      { S, K, sec, T } = H,
      VAR = yapVar(),
      el = document.getElementById("yks"),
      sabit = (x) => S.some((s) => s.m.id == x.m.id),
      AYNI = K ? K.L.filter((x) => VAR[x.m.id] && !sabit(x)) : [],
      uyari = (x) => {
        const V = VAR[x.m.id];
        if (!V) return "";
        const ad = V.length > 1 ? `${V.length} kuponunda` : V[0].n ? `“${esc(V[0].n)}” kuponunda` : "başka bir kuponunda";
        return `<span class="yuy">Bu maç ${ad} da var (${[...new Set(V.map((v) => esc(mkName(v.k))))].join(", ")})</span>`;
      },
      bahis = (x) => `<select data-ybs="${esc(x.m.id)}" aria-label="${esc(x.m.h)} – ${esc(x.m.a)} bahsi">${[...new Set([x.k, ...YAPK.filter((k) => iddI(x.m)[k] >= 1.1 && iddI(x.m)[k] <= 2.85)])].map((k) => `<option value="${esc(k)}"${k == x.k ? " selected" : ""}>${esc(mkName(k))} · ${oddf(yapLeg(x.m, k).o)}</option>`).join("")}</select>`,
      mac = (x, son) => `<li><button class="pli" type="button" data-open="${esc(x.m.id)}"><small>${esc(dayShort(x.m.g || DAY.today))} ${esc(x.m.t || "")} · ${esc(comp(x.m))}</small><b>${tlg(x.m.h)}${esc(x.m.h)} – ${tlg(x.m.a)}${esc(x.m.a)}</b></button><span class="po">${esc(mkName(x.k))}<small class="num">${oddf(x.o)} · ${pc(x.p)}</small></span>${uyari(x)}<div class="ysr">${son}</div></li>`,
      adi = (x) => `${esc(x.m.h)} – ${esc(x.m.a)}`,
      sbt = (x) => `${sabit(x) ? bahis(x) : `<button type="button" data-ydg="${esc(x.m.id)}" aria-label="${adi(x)} maçını değiştir">Değiştir</button>`}<button type="button" data-ysb="${esc(x.m.id)}" data-k="${esc(x.k)}" aria-pressed="${sabit(x)}" aria-label="${adi(x)} maçını sabitle">${sabit(x) ? "Sabit ✓" : "Sabitle"}</button>`,
      geri = YAP.x.length ? `<button type="button" id="ygr">Çıkarılan ${YAP.x.length} maçı geri al</button>` : "";
    if (K) {
      const ac = KUP.legs.length,
        ust = KUP.legs.every((l) => K.L.some((x) => x.m.id == l.id && x.k == l.k));
      el.innerHTML = `<p class="yko">Kuponun oranı <b class="num">${oddf(K.o)}</b><span>${pc(K.p)} tutma ihtimali</span></p>
<ul class="ykm2">${K.L.map((x) => mac(x, sbt(x))).join("")}</ul>
${geri || AYNI.length > 1 ? `<div class="yek">${geri}${AYNI.length > 1 ? `<button type="button" id="yhep">Aynı maçların hepsini değiştir</button>` : ""}</div>` : ""}<div class="yak">${
        YAP.sor && ac && !ust ? `<p>Açık kuponunda ${ac} maç var</p><button type="button" class="iki" data-yak="ekle">Üstüne ekle</button><button type="button" data-yak="yeni">Yerine koy</button>` : `<button type="button" data-yak="${ac && !ust ? "sor" : "yeni"}">Kuponuma aktar</button>`
      }</div>`;
    } else {
      const uz = S.length > 1 && !yapYak(S),
        cok = S.length > YAP.n,
        on = uz || cok || H.C.length < YAP.n - S.length ? null : yapOner(H);
      el.innerHTML = `<p class="emptyp">${
        cok ? `${S.length} maç sabitledin, maç sayısı ${YAP.n}. Maç sayısını artır ya da bir maçı bırak.`
        : uz ? "Sabitlediğin maçların oranları birbirinden uzak. Birini bırak ya da bahsini değiştir."
        : on ? `Bu seçimle toplam oranı ${oddf(T)} olan kupon çıkmıyor. En yakını ${oddf(on)}.`
        : YAP.lb && !ylTum() ? (GECB == 2 ? "Lig başarısı şu an alınamadı. Hepsi'ni seç ya da biraz sonra yeniden dene." : "Lig başarısı hesaplanıyor…")
        : H.C.length < YAP.n - S.length ? `Bu seçime uyan ${H.C.length} maç var, kupona yetmiyor. Günü, saati, bahis türünü ya da lig başarısını genişlet.`
        : S.length ? "Sabitlediğin maçın oranına yakın yeterli maç çıkmadı. Bahsini değiştir ya da maçı bırak."
        : "Oranları birbirine yakın yeterli maç çıkmadı. Maç sayısını ya da seçimleri değiştir."
      }</p>${S.length ? `<ul class="ykm2">${S.map((x) => mac(x, sbt(x))).join("")}</ul>` : ""}${geri ? `<div class="yek">${geri}</div>` : ""}${on ? `<div class="yak"><button type="button" id="yon">Toplam oranı ${oddf(on)} yap</button></div>` : ""}`;
      const yn = document.getElementById("yon");
      if (yn) yn.onclick = () => ((YAP.o = on), yerinde(yapPage, "#yor"));
    }
    YAP.sor = 0;
    const ciz = (od) => {
        const y = scrollY;
        yapCiz(od);
        scrollTo(0, y);
      },
      /* kuponu olduğu gibi tutar */
      tut = (Y) => (YAP.d = { sec, L: Y.L.map((x) => [x.m.id, x.k]) }),
      kalan = (X) => H.C.filter((Z) => !VAR[Z[0].m.id] && !X.includes(Z[0].m.id)),
      degis = (Y, X, t) => {
        if (!Y) return kupToast("Yerine konacak uygun maç yok. Toplam oranı, günü ya da seçimleri değiştir.", 3500);
        YAP.x = [...new Set([...YAP.x, ...X])];
        tut(Y);
        ciz("[data-yak]");
        kupToast(t);
      },
      her = (s, f) => el.querySelectorAll(s).forEach((b) => (b.onclick = () => f(b)));
    her("[data-open]", (b) => go("mac-" + b.dataset.open));
    her("[data-ysb]", (b) => {
      const id = b.dataset.ysb,
        var_ = S.some((s) => s.m.id == id);
      YAP.sb = var_ ? YAP.sb.filter((s) => s.id != id) : [...YAP.sb, { id, k: b.dataset.k }];
      if (K) tut(K);
      ciz(`[data-ysb="${CSS.escape(id)}"]`);
      kupToast(var_ ? "Maç artık sabit değil" : "Maç sabitlendi, kuponda kalır");
    });
    el.querySelectorAll("[data-ybs]").forEach((s) => (s.onchange = () => {
      YAP.sb = YAP.sb.map((x) => (x.id == s.dataset.ybs ? { id: x.id, k: s.value } : x));
      ciz(`[data-ybs="${CSS.escape(s.dataset.ybs)}"]`);
    }));
    her("[data-ydg]", (b) => {
      const id = b.dataset.ydg,
        Y = K ? yapDegis(K, id, kalan([id]), YAP.n, T, S) : null;
      degis(Y && Y.K, [id], Y && Y.tek ? "Maç değiştirildi" : "Tek maç değişince oran tutmadı, kupon yeniden kuruldu");
    });
    her("#yhep", () => {
      const X = AYNI.map((x) => x.m.id);
      degis(yapAra(kalan(X), YAP.n, T, S), X, "Kupon başka maçlarla yeniden kuruldu");
    });
    her("#ygr", () => ((YAP.x = []), (YAP.d = null), ciz("[data-yak]")));
    her("[data-yak]", (b) => {
      const t = b.dataset.yak;
      if (t == "sor") return (YAP.sor = 1), ciz('[data-yak="ekle"]');
      const eski = (id, k) => KUP.legs.find((l) => l.id == id && (!k || l.k == k)),
        L = K.L.map((x) => eski(x.m.id, x.k) || { id: x.m.id, k: x.k, o: +x.o.toFixed(2) });
      if (t == "ekle") {
        const Y = L.filter((l) => !eski(l.id));
        if (KUP.legs.length + Y.length > 20) return kupToast("Kupona en çok 20 maç eklenebilir.", 3000);
        KUP.legs = [...KUP.legs, ...Y];
      } else {
        /* açık kupon yeninin içindeyse adı ve düzenleme durumu korunur */
        const ayni = KUP.legs.length && KUP.legs.every((l) => L.includes(l));
        KUP = { legs: L, st: KUP.st, n: ayni ? KUP.n : "", eid: ayni ? KUP.eid : "" };
      }
      kupOpen = true;
      kupSave();
      kupPaint();
      ciz();
    });
    const f = odak && el.querySelector(odak);
    if (f) f.focus({ preventScroll: true });
    yapKarne();
  }

  /* maç kurala uyuyorsa {k, p, o}; filtre.php kural_uy ile aynı */
  function kuralUy(m, f, I) {
    if (!(m.lh > 0 && m.la > 0) || (f.lg && f.lg != comp(m))) return null;
    let k = f.k;
    if (k == "MS" || k == "ÇŞ") {
      const P = sideP(m);
      k = k == "MS" ? (P[1] >= P[2] ? "1" : "2") : P["1X"] >= P.X2 ? "1X" : "X2";
    }
    const p = legP(m, k),
      o = I[k];
    if (p < f.p - 1e-9 || !(o > 1.001) || o < f.o - 1e-9) return null;
    if (f.on) {
      const q = fairP(I, k);
      if (q == null || q < f.p - 0.05 - 1e-9) return null;
    }
    return { k, p, o };
  }
  /* kuralın son 60 günde kaç kez tuttuğu (Geçmiş sayfasının verisi) */
  function kuralGec(f) {
    const z = { n: 0, w: 0, os: 0, g: 0 };
    GEC.m.forEach((r) => {
      const x = kuralUy(r, f, r.o || {});
      if (!x) return;
      const s = evalBet(x.k, { st: "post", s: r.s, ht: r.ht, n9: r.n9 });
      if (s != "W" && s != "L") return;
      z.n++;
      z.os += x.o;
      if (s == "W") (z.w++, (z.g += x.o));
    });
    return z;
  }
  const kuralYaz = (f) => [fltAd(f.k), `model %${Math.round(f.p * 100)}+`, f.o > 1 ? `oran ${oddf(f.o)}+` : "", f.lg, f.on ? "oran onaylı" : ""].filter(Boolean).join(" · ");
  let FLT = { k: "Üst 2.5", p: 0.7, o: 1.4, lg: "", on: 1 },
    FLTL = null, /* kayıtlı filtreler */
    GECB = 0;
  function filtrePage() {
    if (!GEC && !GECB) {
      GECB = 1;
      fetch("api.php?a=gecmis")
        .then((r) => r.json())
        .then((j) => j && j.m && j.m.length && (GEC = j))
        .catch(() => {})
        .then(() => {
          GECB = GEC ? 0 : 2;
          if (view == "filtre") yerinde(filtrePage);
        });
    }
    if (!FLTL && TOK) {
      FLTL = [];
      api("filtreler", {})
        .then((j) => {
          if (j && j.err == "oturum") return oturumBitti();
          if (!j || !j.ok) throw 0;
          FLTL = j.l;
          if (view == "filtre") yerinde(filtrePage);
        })
        .catch(() => {
          FLTL = null;
          if (view == "filtre") kupToast("Kayıtlı filtreler yüklenemedi", 3000);
        });
    }
    const L = [];
    M.forEach((m) => {
      const x = acikMac(m) && kuralUy(m, FLT, iddI(m));
      if (x) L.push({ m, ...x });
    });
    const st = sgState("flt"),
      lig = [...new Set([...M.map(comp), ...(GEC && GEC.m ? GEC.m.map(comp) : [])])].sort((a, b) => a.localeCompare(b, "tr")),
      z = GEC && GEC.m ? kuralGec(FLT) : null,
      esit = (a) => ["k", "p", "o", "lg", "on"].every((k) => a[k] == FLT[k]),
      kay = (FLTL || []).find((x) => esit(x.f)),
      gz = (f) => {
        if (!GEC || !GEC.m) return "";
        const y = kuralGec(f);
        return y.n ? `son ${GEC.days} günde ${y.w}/${y.n} tuttu` : `son ${GEC.days} günde uyan maç yok`;
      };
    const R = sgSort(L, st, (x) => ({ m: x.m, p: x.p, o: x.o, t: (x.m.g || DAY.today) + x.m.t }));
    app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Kendi filtren</h1><p class="sint">Kuralını seç: geçmişte kaç kez tuttuğunu ve şu an uyan maçları gör. Kaydedersen yeni uyan maç çıkınca bildirim gelebilir. "Oran da desteklesin" açıksa oranın verdiği ihtimal, seçtiğin yüzdenin en çok 5 puan altında olabilir.</p>
<section class="bnk fkr"><div class="fkg">${fcip("k", "Bahis", FLTK.map((k) => [k, fltAd(k)]), FLT.k)}<div class="lbg">${fsec("p", "Model en az", [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9].map((x) => [x, pc(x)]), FLT.p)}${fsec("o", "Oran en az", [[0, "Fark etmez"], ...[1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2, 2.5].map((x) => [x, oddf(x)])], FLT.o)}${fsec("lg", "Lig", [["", "Bütün ligler"], ...lig.map((l) => [l, l])], FLT.lg)}</div>${fcip("on", "Oran da desteklesin", [[1, "Evet"], [0, "Hayır"]], FLT.on)}</div>
<div class="fkp">${
      z
        ? z.n
          ? `<b class="num">${z.w}/${z.n}</b> tuttu · %${Math.round((z.w / z.n) * 100)}<small>Son ${GEC.days} gün · ortalama oran ${oddf(z.os / z.n)} · her maça 100 TL yatırılsa ${z.g >= z.n ? "kâr" : "zarar"} ${Math.abs(Math.round((z.g - z.n) * 100)).toLocaleString("tr-TR")} TL${z.n < 30 ? " · 30 maçtan az, şans payı büyük" : ""}</small>`
          : `Son ${GEC.days} günde bu kurala uyan maç yok<small>Kuralı biraz gevşet.</small>`
        : GECB == 2 ? `Geçmiş sonuçlar şu an alınamadı<small>Biraz sonra yeniden dene.</small>` : `Geçmiş sonuçlar hesaplanıyor…`
    }</div>
<div class="pka">${kay ? `<span class="fkk">Bu filtre kayıtlı</span>` : `<button type="button" class="fkb" id="fkay">Filtreyi kaydet</button>`}</div></section>
${FLTL && FLTL.length ? `<section class="bnk fkl2"><div class="bnh"><h2>Kayıtlı filtrelerin</h2><span>${FLTL.length}/10</span></div><ul>${FLTL.map((x) => `<li${esit(x.f) ? ' class="on"' : ""}><button type="button" class="fka" data-fac="${x.id}"><b>${esc(kuralYaz(x.f))}</b><small>${gz(x.f)}</small></button><button type="button" class="fkz" data-fbil="${x.id}" aria-pressed="${!!x.bil}">Bildirim ${x.bil ? "açık" : "kapalı"}</button><button type="button" class="pdel" data-fsil="${x.id}" aria-label="Filtreyi sil: ${esc(kuralYaz(x.f))}">×</button></li>`).join("")}</ul>${FLTL.some((x) => x.bil) && !BILS && (BILV || IOS) ? `<p class="pnote">Bildirimler bu cihazda kapalı. ${bilBtn()}</p>` : ""}</section>` : ""}
<section class="bnk"><div class="bnh"><h2>Şu an uyan maçlar</h2><span>${R.length} maç</span></div>${R.length ? `${sgHead(st, "flt", "Tarih")}<ol class="sgo2">${R.map((x) => sigRow(x.m, x.k, x.p, x.o, null, null, "").replace(/<span class="stm">/, `$&<small>${(x.m.g || DAY.today) == DAY.today ? "bugün" : esc(dayShort(x.m.g).replace(/^\S+ /, ""))}</small>`)).join("")}</ol>` : `<p class="emptyp">Şu an bu kurala uyan maç yok.</p>`}</section>${footHTML()}</div>`;
    document.getElementById("bk").onclick = () => goBack();
    wireRows(app);
    lbWire(app, LBS, filtrePage);
    fwire((k, v, od) => ((FLT[k] = k == "k" || k == "lg" ? v : +v), yerinde(filtrePage, od)));
    const kaydet = async (id, f, bil) => {
      const j = await api("filtre_set", { id, f, bil }).catch(() => null);
      if (j && j.err == "oturum") return oturumBitti();
      if (!j || !j.ok) return kupToast((j && j.msg) || "Kaydedilemedi, yeniden dene", 3500);
      FLTL = j.l;
      if (view == "filtre") yerinde(filtrePage);
      return true;
    };
    const ky = document.getElementById("fkay");
    if (ky) ky.onclick = async () => {
      if (!TOK) return needProfile({ t: "f" });
      ky.disabled = true;
      if (await kaydet(0, FLT, 0)) kupToast("Filtre kaydedildi");
      else ky.disabled = false;
    };
    const bul = (id) => FLTL.find((x) => x.id == id);
    app.querySelectorAll("[data-fac]").forEach((b) => (b.onclick = () => ((FLT = { ...bul(b.dataset.fac).f }), yerinde(filtrePage, `[data-fac="${b.dataset.fac}"]`))));
    app.querySelectorAll("[data-fbil]").forEach((b) => (b.onclick = async () => {
      const x = bul(b.dataset.fbil);
      b.disabled = true;
      /* bu cihazda bildirim hiç açılmamışsa önce izin istenir */
      if (!x.bil && !BILS) await bilToggle(b);
      if (!x.bil && !BILS) return void (b.disabled = false);
      if (await kaydet(x.id, x.f, x.bil ? 0 : 1)) kupToast(x.bil ? "Bu filtrenin bildirimi kapandı" : "Yeni uyan maç çıkınca haber vereceğiz", 3000);
      else b.disabled = false;
    }));
    app.querySelectorAll("[data-fsil]").forEach((b) => (b.onclick = async () => {
      if (!confirm("Filtre silinsin mi?")) return;
      const j = await api("filtre_sil", { id: +b.dataset.fsil }).catch(() => null);
      if (!j || !j.ok) return kupToast("Silinemedi, yeniden dene");
      FLTL = j.l;
      if (view == "filtre") yerinde(filtrePage);
    }));
  }
  /* profildeki kuponu düzenlemek için kupon çubuğuna yükle */
  function kupEdit(id) {
    const c = PS.coupons[id];
    if (!c) return;
    if (KUP.legs.length && KUP.eid != id) {
      kupOpen = true;
      kupPaint();
      return kupToast("Önce açık kuponu kaydet ya da temizle");
    }
    KUP = {
      legs: (c.legs || []).map((l) => ({ id: l.id, k: l.k, o: l.o || null, sn: { h: l.h, a: l.a, g: l.g, t: l.t, c: l.c, p: l.p, src: l.src } })),
      st: c.st > 0 ? c.st : 100,
      n: c.n || "",
      eid: id,
    };
    kupOpen = true;
    kupSave();
    kupPaint();
    kupToast("Kupon düzenleniyor");
  }
  /* kaydet: profildeki kuponlara eklenir, taslak temizlenir */
  function kupStore() {
    const C = kupCalc();
    if (!C.L.length) return null;
    const old = KUP.eid && PS.coupons[KUP.eid],
      id = old ? KUP.eid : "u" + Date.now().toString(36),
      prev = (l) => (old ? (old.legs || []).find((z) => z.id == l.id && z.k == l.k) : null);
    PS.coupons[id] = {
      u: 1,
      n: (KUP.n || "").trim(),
      cat: old ? old.cat : undefined,
      g: C.L.map((x) => x.m.g || DAY.today).sort()[0],
      o: +C.o.toFixed(2),
      p: C.p != null ? +C.p.toFixed(4) : null,
      st: +KUP.st.toFixed(2),
      at: old ? old.at || Date.now() : Date.now(),
      legs: C.L.map((x) => {
        const P = prev(x),
          l = { id: x.id, h: x.m.h, a: x.m.a, g: x.m.g || DAY.today, t: x.m.t || "", c: comp(x.m), k: x.k, p: x.pp != null ? +x.pp.toFixed(3) : null, o: x.o > 1 ? x.o : null, src: x.o > 1 ? (x.m.snap ? (x.sn && x.sn.src) || "" : osrc(x.m)) : "" };
        if (P && P.r) (l.r = P.r), (l.s = P.s);
        return l;
      }),
    };
    if (!PS.coupons[id].n) delete PS.coupons[id].n;
    if (PS.coupons[id].cat === undefined) delete PS.coupons[id].cat;
    if (old && old.sh) PS.coupons[id].sh = old.sh;
    saveLocal();
    pbtnPaint();
    KUP = { legs: [], st: KUP.st, n: "", eid: "" };
    kupSave();
    kupPaint();
    kupToast(old ? "Kupon güncellendi" : "Kupon profiline kaydedildi");
    if (location.hash == "#profil") profilePage();
    if (location.hash == "#yap") yerinde(yapPage);
    return id;
  }
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-kup]");
      if (!b) return;
      e.stopPropagation();
      e.preventDefault();
      kupToggle(b.dataset.kup);
    },
    true,
  );
  /* 26 Aralık: maçın altındaki lig yüzdesine dokununca Model doğruluğu sayfasında o ligin satırı açılır */
  function lgShow(k) {
    const t = [...app.querySelectorAll("tr[data-lg]")].find((x) => x.dataset.lg == k);
    if (!t) return;
    app.querySelectorAll("tr.lgon").forEach((x) => x.classList.remove("lgon"));
    t.classList.add("lgon");
    t.scrollIntoView({ block: "center" });
  }
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-lgo]");
      if (!b) return;
      e.stopPropagation();
      e.preventDefault();
      go("dogruluk");
      setTimeout(() => view == "dogruluk" && lgShow(b.dataset.lgo), 80);
    },
    true,
  );
  /* profil düğmesi */
  const PICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 19.5c1.3-3.4 4-5 7.2-5s5.9 1.6 7.2 5"/></svg>';
  function pbtnPaint() {
    const b = document.getElementById("pbtn");
    if (!b) return;
    const nk = Object.keys(PS.coupons).length,
      nm = Object.keys(PS.matches).length;
    b.innerHTML = PS.name ? `<i>${esc(PS.name.trim().charAt(0).toLocaleUpperCase("tr"))}</i>` : PICON;
    b.setAttribute("aria-label", PS.name ? `Profil: ${PS.name}, ${nk} favori kupon, ${nm} favori maç` : "Profil oluştur");
  }
  /* profil sayfası */
  const fdate = (g) => {
    try {
      return g ? dayShort(g) : "";
    } catch (e) {
      return g || "";
    }
  };
  const RLBL = { W: ["kazandı", "W"], L: ["kaybetti", "L"], w: ["kazanıyor", "w"], l: ["kaybediyor", "l"] },
    KLBL = { W: ["kazandı", "W"], L: ["kaybetti", "L"], w: ["kazanıyor", "w"], l: ["kaybediyor", "l"] };
  /* ================= Admin önerileri ve yönetim paneli (18 Aralık) ================= */
  const TIPK = [
    ["Üst 1.5", "1,5 Üst"], ["Üst 2.5", "2,5 Üst"], ["Üst 3.5", "3,5 Üst"], ["Alt 2.5", "2,5 Alt"], ["Alt 3.5", "3,5 Alt"],
    ["KG Var", "KG Var"], ["KG Yok", "KG Yok"], ["İY Üst 0.5", "İY 0,5 Üst"], ["İY Üst 1.5", "İY 1,5 Üst"],
    ["1", "MS 1"], ["X", "MS X"], ["2", "MS 2"], ["1X", "Çifte şans 1X"], ["X2", "Çifte şans X2"], ["12", "Çifte şans 12"],
  ];
  const tipName = (k) => (TIPK.find((x) => x[0] == k) || [k, k ? mkName(k) : ""])[1];
  const tipOf = (m) => (typeof TIPS != "undefined" && m && TIPS[m.id]) || null;
  const tipRes = (m, T) => (T && T.k ? evalBet(T.k, stOf(m)) : null);
  function tipChip(m) {
    const T = tipOf(m);
    if (!T) return "";
    const r = tipRes(m, T);
    return T.k ? `<span class="atip${r ? " b" + r : ""}" title="Editör önerisi"><i>EDİTÖR</i>${esc(tipName(T.k))}${r ? " · " + BST[r][0] : ""}</span>` : "";
  }
  function tipBox(m) {
    if (!ROLE) return "";
    const T = tipOf(m);
    return `<div class="atb0"><button class="atbe" type="button" data-ft="admin" onclick="window.__tipFocus='${esc(m.id)}'">${T ? "Editör önerisini düzenle" : "+ Editör önerisi ekle"}</button></div>`;
  }
  let ADM = null,
    ADT = "genel",
    ADD = null,
    ADU = { q: "", k: "seen" },
    ADO = new Set(),
    ADG = null;
  /* 25 Aralık: ayrıntılı panel — genel bakış, ziyaret, üyeler, maç verisi, sistem */
  const aNow = () => Date.now() / 1000;
  const aAgo = (t) => {
    if (!t) return "—";
    const d = Math.max(0, aNow() - t);
    return d < 3600 ? Math.max(1, Math.round(d / 60)) + " dk önce" : d < 86400 ? Math.round(d / 3600) + " sa önce" : Math.round(d / 86400) + " gün önce";
  };
  const aDt = (t) => (t ? new Date(t * 1000).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" }) : "—");
  const aN = (n) => (+n || 0).toLocaleString("tr-TR");
  const aGrid = (L) => `<div class="agrid agx">${L.map(([v, l]) => `<div class="pt"><b class="num">${v}</b><span>${l}</span></div>`).join("")}</div>`;
  const aTab = (H, R, cls = "") => `<div class="atw"><table class="aus ${cls}"><thead><tr>${H.map((h, i) => `<th${i ? ' class="num"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${R.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ""}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const aMac = (id, h, a) => (M.some((m) => m.id == id) ? `<a href="#mac-${esc(id)}">${esc(h)} – ${esc(a)}</a>` : `${esc(h)} – ${esc(a)}`);
  const aStart = (m) => Date.parse(`${m.g || DAY.today}T${m.t || "00:00"}:00+03:00`) / 1000;
  const aPost = (m) => (stOf(m) || {}).st == "post";
  /* sonucu gecikmiş maç: başlayalı 3 saati geçmiş ama hâlâ bitmemiş görünüyor */
  const aLate = () => M.filter((m) => m.t && (m.g || DAY.today) >= D3[2] && aNow() - aStart(m) > 3 * 3600 && !aPost(m));
  const aJobLate = (j) => j[2] > 0 && (!j[1] || aNow() - j[1] > Math.max(j[2] * 60 * 2, 1800));
  function aSig(L) {
    const o = { n: 0, w: 0, l: 0 };
    L.forEach((m) =>
      tumSigs(m).forEach((x) => {
        const r = evalBet(x.k, stOf(m));
        o.n++;
        if (r == "W") o.w++;
        if (r == "L") o.l++;
      }),
    );
    return o;
  }
  /* üyelerin en çok favorilediği maçlar (bültendeki günler) */
  function aFav(U) {
    const C = {};
    U.forEach((u) => new Set([...(u.mi || []), ...(u.bets || []).map((b) => b.id)]).forEach((id) => (C[id] = (C[id] || 0) + 1)));
    return Object.entries(C)
      .map(([id, n]) => [M.find((m) => m.id == id), n])
      .filter((x) => x[0])
      .sort((a, b) => b[1] - a[1] || aStart(b[0]) - aStart(a[0]))
      .slice(0, 8);
  }
  const PGN = { ana: "Ana sayfa", oneriler: "Öneriler", kuponlar: "Kuponlar", gol: "Beklenen gol", kart: "Kart", seri: "Seriler", trend: "Trendler", gecmis: "Geçmiş", dogruluk: "Doğruluk", profil: "Profil", mac: "Maç sayfası", giris: "Giriş sayfası", yap: "Kupon yapıcı", filtre: "Kendi filtren" };
  function admGenel(U, X) {
    const DM = M.filter((m) => (m.g || DAY.today) == DAY.today),
      sg = aSig(DM),
      late = aLate(),
      jl = X.jobs.filter(aJobLate),
      t = X.say.g[DAY.today] || {},
      up = M.filter((m) => m.t && aStart(m) > aNow() && aStart(m) - aNow() < 86400),
      no = up.filter((m) => !IDD[m.id]);
    const W = [];
    if (jl.length) W.push(`<b>Geciken iş:</b> ${jl.map((j) => `${esc(j[0])} (${j[1] ? aAgo(j[1]) : "hiç çalışmadı"})`).join(", ")}`);
    if (late.length) W.push(`<b>Sonucu gelmeyen ${late.length} maç:</b> ${late.slice(0, 5).map((m) => aMac(m.id, m.h, m.a)).join(", ")}${late.length > 5 ? " ve diğerleri" : ""}`);
    if (no.length) W.push(`<b>24 saat içinde başlayacak ${up.length} maçın ${no.length} tanesinde oran yok.</b> ${no.slice(0, 5).map((m) => aMac(m.id, m.h, m.a)).join(", ")}${no.length > 5 ? " ve diğerleri" : ""}`);
    const fv = aFav(U);
    return `<h2>Bugün</h2>${aGrid([[aN(t.u), "ziyaretçi"], [aN(t.v), "sayfa açılışı"], [U.filter((u) => u.seen && aNow() - u.seen < 86400).length, "aktif üye (24 sa)"], [DM.length, "maç"], [DM.filter((m) => IDD[m.id]).length, "oranı olan maç"], [sg.n, "sinyal"], [sg.w + sg.l ? `${sg.w}/${sg.w + sg.l}` : "—", "tutan sinyal"]])}
<h2>Dikkat isteyenler</h2>${W.length ? `<ul class="awr">${W.map((w) => `<li>${w}</li>`).join("")}</ul>` : '<p class="pnote">Şu an sorun görünmüyor.</p>'}
<h2>Son 7 günde en çok açılan maçlar</h2>${X.say.m.length ? aTab(["Maç", "Açılış"], X.say.m.slice(0, 8).map((m) => [`${aMac(m[0], m[1], m[2])}<small>${aDt(m[3])}</small>`, aN(m[4])])) : '<p class="pnote">Henüz sayım yok. Sayaç 25 Aralık 2026\'da başladı.</p>'}
<h2>Üyelerin en çok favorilediği maçlar</h2>${fv.length ? aTab(["Maç", "Üye"], fv.map(([m, n]) => [`${aMac(m.id, m.h, m.a)}<small>${esc(dayShort(m.g || DAY.today))}</small>`, n])) : '<p class="pnote">Bültendeki günlerde favorilenen maç yok.</p>'}`;
  }
  function admZiyaret(X) {
    const S = X.say,
      D = [...Array(30)].map((_, i) => new Date(Date.parse(DAY.today + "T12:00:00Z") - (29 - i) * 86400000).toISOString().slice(0, 10)),
      u = (d) => (S.g[d] || {}).u || 0,
      v = (d) => (S.g[d] || {}).v || 0,
      sum = (L, f) => L.reduce((a, d) => a + f(d), 0),
      mx = Math.max(1, ...D.map(u)),
      sel = D.includes(ADG) ? ADG : DAY.today,
      w = D.slice(-7),
      cm = (S.c.find((x) => x[0] == "m") || [0, 0])[1],
      ct = S.c.reduce((a, x) => a + x[1], 0),
      pt = S.p.reduce((a, x) => a + x[1], 0),
      nr = sum(w, u) - S.r.reduce((a, x) => a + x[1], 0);
    return `${aGrid([[aN(u(DAY.today)), "bugün ziyaretçi"], [aN(u(D[28])), "dün ziyaretçi"], [aN(Math.round(sum(w, u) / Math.max(1, w.filter((d) => d >= "2026-12-25").length))), "günlük ortalama (7 gün)"], [sum(w, u) ? oddf(sum(w, v) / sum(w, u)) : "—", "kişi başı sayfa (7 gün)"], [ct ? "%" + Math.round((cm / ct) * 100) : "—", "telefondan (7 gün)"]])}
<h2>Günlük ziyaretçi, son 30 gün</h2>
<p class="agr" aria-live="polite"><b>${esc(fdate(sel))}</b> ${aN(u(sel))} ziyaretçi, ${aN(v(sel))} sayfa açılışı</p>
<div class="agc"><span class="agm num">${aN(mx)}</span>${D.map((d) => `<button type="button" data-adg="${d}" aria-pressed="${d == sel}" aria-label="${esc(fdate(d))}: ${u(d)} ziyaretçi"><i style="height:${u(d) ? Math.max(3, (u(d) / mx) * 100) : 0}%"></i></button>`).join("")}</div>
<div class="aga"><span>${esc(fdate(D[0]))}</span><span>Bugün</span></div>
<details class="aold"><summary>Gün gün tablo</summary>${aTab(["Gün", "Ziyaretçi", "Sayfa"], D.slice().reverse().map((d) => [esc(fdate(d)), aN(u(d)), aN(v(d))]))}</details>
<h2>En çok açılan sayfalar (7 gün)</h2>${S.p.length ? aTab(["Sayfa", "Açılış", "Pay"], S.p.map((x) => [esc(PGN[x[0]] || x[0]), aN(x[1]), "%" + Math.round((x[1] / pt) * 100)])) : '<p class="pnote">Henüz sayım yok.</p>'}
<h2>Nereden geliyorlar (7 gün)</h2>${sum(w, u) ? aTab(["Kaynak", "Ziyaretçi"], [...S.r.map((x) => [esc(x[0]), aN(x[1])]), ...(nr > 0 ? [["Doğrudan ya da bilinmiyor", aN(nr)]] : [])]) : '<p class="pnote">Henüz sayım yok.</p>'}
<p class="pnote">Sayım 25 Aralık 2026'da başladı, önceki günler boştur. Ziyaretçi, siteyi o gün açan tarayıcı sayısıdır: aynı kişi telefon ve bilgisayardan girerse iki sayılır. Yönetici hesabının girişleri sayılmaz. Kişisel bilgi kaydedilmez.</p>`;
  }
  function admMac(X) {
    const D = (DAY.days || [DAY.today]).filter((d) => d >= DAY.today || D3.includes(d)),
      rows = D.map((d) => {
        const L = M.filter((m) => (m.g || DAY.today) == d),
          s = aSig(L);
        return [`${esc(dayShort(d))}${d == DAY.today ? "<small>bugün</small>" : ""}`, L.length, L.filter((m) => IDD[m.id]).length, L.filter(aPost).length, s.n, s.w + s.l ? `${s.w}/${s.w + s.l}` : "—"];
      });
    const lg = X.lig.filter((l) => l[1]),
      bos = X.lig.filter((l) => !l[1]);
    return `<h2>Günlere göre</h2>${aTab(["Gün", "Maç", "Oranlı", "Biten", "Sinyal", "Tutan"], rows, "adn")}
<p class="pnote">Sinyal: geçmiş başarısı yüksek liglerde oranı ${yAd()} arasında, olasılığı en az %${YMIN} olan seçenekler. Daha eski günler <a href="#gecmis">Geçmiş</a> sayfasında.</p>
<h2>Liglere göre (bu sezon)</h2>${aTab(["Lig", "Maç", "Biten", "Son sonuç", "Sıradaki"], lg.map((l) => [esc(l[0]), aN(l[1]), aN(l[2]), aDt(l[3]), aDt(l[4])]))}
${bos.length ? `<p class="pnote"><b>Bu sezon hiç maç gelmeyen turnuvalar:</b> ${bos.map((l) => esc(l[0])).join(", ")}. Turnuva başlamamış ya da kaynakta bulunmuyor olabilir.</p>` : ""}`;
  }
  const D3 = [1, 2, 3].map((i) => new Date(Date.parse(DAY.today + "T12:00:00Z") - i * 86400000).toISOString().slice(0, 10));
  function admSistem(X) {
    return `<h2>Güncelleme işleri</h2>${aTab(["İş", "Son", "Durum"], X.jobs.map((j) => {
      const l = aJobLate(j); /* günlük işlerin yalnızca günü bilinir */
      return [`${esc(j[0])}${j[3] ? `<small>${esc(j[3])}</small>` : ""}`, j[2] == 1440 && j[1] ? (new Date(j[1] * 1000).toLocaleDateString("sv", { timeZone: "Europe/Istanbul" }) == DAY.today ? "bugün" : aDt(j[1])) : aAgo(j[1]), l ? '<span class="abad">gecikti</span>' : j[2] && j[1] ? '<span class="aok">çalışıyor</span>' : "—"];
    }))}
<p class="pnote">İşler site ziyaret aldıkça çalışır. Uzun süre kimse girmezse hepsi birden gecikmiş görünür, ilk ziyarette yeniden başlar.</p>
<h2>Veritabanı</h2>${aGrid(X.cnt.map((c) => [aN(c[1]), esc(c[0].toLocaleLowerCase("tr"))]))}
<p class="pnote">Veritabanı ${X.db == null ? "—" : String(X.db).replace(".", ",") + " MB"}, önbellek ${String(X.cache).replace(".", ",")} MB, PHP ${esc(X.php)}. Eski sezonlar: ${esc(X.hist)}.</p>
<h2>Son kayıtlar</h2>${X.log.length ? `<ul class="alg">${X.log.map((l) => `<li${/hata|yanıt vermedi|sınırı/i.test(l) ? ' class="e"' : ""}><small class="num">${esc(l.slice(0, 11))}</small>${esc(l.slice(12))}</li>`).join("")}</ul>` : '<p class="pnote">Kayıt yok.</p>'}`;
  }
  function adminPage() {
    if (!window.TIPS) window.TIPS = {};
    if (!ROLE || !TOK) {
      app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Yönetim paneli</h1><section class="pcard"><p class="pnote">Bu sayfa yalnızca yönetici hesabıyla açılır. Profil sayfasından yönetici hesabınla giriş yap.</p></section>${footHTML()}</div>`;
      document.getElementById("bk").onclick = () => goBack();
      return;
    }
    if (!ADD) ADD = DAY.today;
    const foc = window.__tipFocus;
    if (foc) {
      const fm = M.find((x) => x.id == foc);
      if (fm) ADD = fm.g || DAY.today;
      ADT = "tips";
    }
    const draw = () => {
      const U = (ADM && ADM.users) || [],
        TP = (ADM && ADM.tips) || [];
      const now = Date.now() / 1000;
      const XI = ADM && ADM.x;
      const tabs = [["genel", "Genel"], ["ziyaret", "Ziyaret"], ["users", "Üyeler"], ["mac", "Maçlar"], ["sistem", "Sistem"], ["tips", "Öneriler"]]
        .map(([k, l]) => `<button type="button" data-adt="${k}" aria-pressed="${ADT == k}">${l}</button>`)
        .join("");
      let body = "";
      if (ADT == "tips") {
        /* sonuçlanan öneriler: istatistik + sunucuya kalıcı yazma */
        const fin = [];
        TP.forEach((t) => {
          if (t.r) return;
          const m = M.find((x) => x.id == t.id),
            r = m && t.k ? evalBet(t.k, stOf(m)) : null;
          if (r == "W" || r == "L") {
            t.r = r;
            t.s = stOf(m).s.join("-");
            fin.push({ id: t.id, r, s: t.s });
          }
        });
        if (fin.length) api("tip_res", { list: fin }).catch(() => {});
        const done = TP.filter((t) => t.r == "W" || t.r == "L"),
          won = done.filter((t) => t.r == "W").length;
        const days = DAY.days || [DAY.today];
        const dsel = `<div class="adays">${days
          .map((d) => `<button type="button" data-add="${d}" aria-pressed="${d == ADD}">${esc(dayShort(d))}<small>${(M.filter((m) => (m.g || DAY.today) == d).length)}</small></button>`)
          .join("")}</div>`;
        const ML = M.filter((m) => (m.g || DAY.today) == ADD).sort((a, b) => (a.t || "").localeCompare(b.t || ""));
        const opts = (k) => `<option value="">— yalnızca not —</option>${TIPK.map(([v, l]) => `<option value="${esc(v)}"${v == k ? " selected" : ""}>${esc(l)}</option>`).join("")}`;
        const rows = ML.map((m) => {
          const T = TIPS[m.id],
            open = foc == m.id,
            st = stOf(m),
            sc = st && st.s && st.st != "pre" ? ` · ${st.s[0]}-${st.s[1]}` : "",
            r = T ? tipRes(m, T) : null;
          return `<li class="ati${T ? " on" : ""}${r ? " b" + r : ""}" id="ati-${esc(m.id)}"><div class="atih"><div><small>${esc(m.t || "")} · ${esc(comp(m))}${sc}</small><b>${esc(m.h)} – ${esc(m.a)}</b>${T ? `<span class="atip${r ? " b" + r : ""}"><i>EDİTÖR</i>${T.k ? esc(tipName(T.k)) : "not"}${r ? " · " + BST[r][0] : ""}</span>` : ""}</div><button type="button" class="atgl" data-tgl="${esc(m.id)}">${T ? "Düzenle" : "+ Öneri"}</button></div>
<form class="atf" data-tf="${esc(m.id)}"${open ? "" : " hidden"}><label>Seçenek<select name="k">${opts(T ? T.k : "")}</select></label><label>Not (üyeler görür)<textarea name="note" maxlength="400" rows="2" placeholder="Örn. İki takım da son 5 maçta gol yemiş">${T ? esc(T.n || "") : ""}</textarea></label><div class="atfb"><button type="submit" class="pgo">Kaydet</button>${T ? `<button type="button" class="pedit" data-tdel="${esc(m.id)}">Öneriyi sil</button>` : ""}<span class="atmsg"></span></div></form></li>`;
        }).join("");
        body = `<div class="agrid">${[[TP.length, "toplam öneri"], [done.length ? won + "/" + done.length : "—", "tutan"], [done.length ? "%" + Math.round((won / done.length) * 100) : "—", "isabet"]]
          .map(([v, l]) => `<div class="pt"><b class="num">${v}</b><span>${l}</span></div>`)
          .join("")}</div>${dsel}${ML.length ? `<ul class="atl">${rows}</ul>` : '<p class="pnote">Bu günde bültende maç yok.</p>'}
${TP.length ? `<details class="aold"><summary>Tüm öneriler (${TP.length})</summary><table class="atb2"><thead><tr><th>Tarih</th><th>Maç</th><th>Seçenek</th><th>Sonuç</th></tr></thead><tbody>${TP.map((t) => `<tr class="${t.r ? "b" + t.r : ""}"><td>${esc(fdate(t.g))}</td><td>${esc(t.h)} – ${esc(t.a)}${t.s ? ` <small>${esc(t.s)}</small>` : ""}</td><td>${t.k ? esc(tipName(t.k)) : "not"}</td><td>${t.r ? BST[t.r][0] : "bekliyor"}</td></tr>`).join("")}</tbody></table></details>` : ""}`;
      } else if (ADT != "users") {
        body = !XI ? '<p class="pnote">Panel verisi alınamadı.</p>' : ADT == "genel" ? admGenel(U, XI) : ADT == "ziyaret" ? admZiyaret(XI) : ADT == "mac" ? admMac(XI) : admSistem(XI);
      } else {
        const st = (b) => {
          const x = Object.assign({}, b),
            r = legState(x);
          return r == "W" || r == "L" ? r : null;
        };
        const UL = U.map((u) => {
          const R = (u.bets || []).map(st),
            w = R.filter((r) => r == "W").length,
            l = R.filter((r) => r == "L").length;
          /* kâr: oranı bilinen her sonuçlanmış bahse 1 birim */
          let kz = 0,
            kn = 0;
          (u.bets || []).forEach((b, i) => R[i] && +b.o > 1 && (kn++, (kz += R[i] == "W" ? b.o - 1 : -1)));
          return Object.assign({}, u, { w, l, kz, kn, nb: (u.bets || []).length });
        });
        const act = (d) => UL.filter((u) => u.seen && now - u.seen < d * 86400).length;
        const newW = UL.filter((u) => u.created && now - u.created < 7 * 86400).length;
        const fd = (t) => (t ? new Date(t * 1000).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "2-digit" }) : "—");
        const SK = { seen: (u) => u.seen || 0, created: (u) => u.created || 0, visits: (u) => u.visits || 0, nb: (u) => u.nb, rt: (u) => (u.w + u.l ? u.w / (u.w + u.l) : -1) };
        const sorted = UL.slice().sort((a, b) => SK[ADU.k](b) - SK[ADU.k](a));
        const nW = UL.reduce((x, u) => x + u.w, 0),
          nL = UL.reduce((x, u) => x + u.l, 0);
        body = `${aGrid([[UL.length, "üye"], [act(1), "aktif (24 sa)"], [act(7), "aktif (7 gün)"], [act(30), "aktif (30 gün)"], [newW, "yeni (7 gün)"], [UL.reduce((x, u) => x + u.nb, 0), "favori bahis"], [nW + nL ? "%" + Math.round((nW / (nW + nL)) * 100) : "—", "tutan bahis"]])}
<div class="auf"><input type="search" id="auq" placeholder="Üye ara" aria-label="Üye ara" value="${esc(ADU.q)}"><select id="auk" aria-label="Sıralama">${[["seen", "Son giriş"], ["created", "Kayıt tarihi"], ["visits", "Giriş günü"], ["nb", "Bahis sayısı"], ["rt", "Tutma oranı"]].map(([k, l]) => `<option value="${k}"${k == ADU.k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
<div class="atw"><table class="aus"><thead><tr><th>Üye</th><th>Son giriş</th><th class="num">Gün</th><th class="num">Bahis</th><th class="num">Tutan</th></tr></thead><tbody>${sorted
          .map(
            (u) => `<tr data-uid="${u.id}" data-un="${esc(u.name.toLocaleLowerCase("tr"))}"><td><b>${esc(u.name)}</b>${u.role ? ' <span class="arole">admin</span>' : ""}<small>kayıt ${fd(u.created)}</small></td><td>${aAgo(u.seen)}</td><td class="num">${u.visits || 0}</td><td class="num">${u.nb}<small>${u.nm} maç · ${u.nk} kupon</small></td><td class="num">${u.w + u.l ? `${u.w}/${u.w + u.l}<small>%${Math.round((u.w / (u.w + u.l)) * 100)}</small>` : "—"}</td></tr>
<tr class="aud" data-ud="${u.id}"${ADO.has(String(u.id)) ? "" : " hidden"}><td colspan="5"><p class="aui">${u.os} cihazda oturumu açık${u.kn ? ` · oranı bilinen ${u.kn} bahiste ${u.kz >= 0 ? "+" : "−"}${oddf(Math.abs(u.kz))} birim` : ""}</p>${u.nb ? `<ul>${(u.bets || [])
              .slice()
              .sort((a, b) => (b.g || "").localeCompare(a.g || ""))
              .map((b) => {
                const r = st(b);
                return `<li class="${r ? "b" + r : ""}"><small>${esc(fdate(b.g))}</small> ${esc(b.h)} – ${esc(b.a)} · <b>${esc(mkName(b.k))}</b>${b.o ? " · " + oddf(b.o) : ""} · ${r ? BST[r][0] : "bekliyor"}</li>`;
              })
              .join("")}</ul>` : '<p class="pnote">Favori bahsi yok.</p>'}</td></tr>`,
          )
          .join("")}</tbody></table></div><p class="pnote">Gün: siteye giriş yaptığı farklı gün sayısı (bu özellik eklendikten sonra sayılır). Bahis: profiline eklediği favori bahisler; satıra dokununca bahisleri açılır. Birim, her bahse 1 birim yatırılmış gibi hesaplanan kâr ya da zarardır.</p>`;
      }
      app.innerHTML = `<div class="w"><section class="pcard adm"><div class="ahd"><button class="back" id="bk">← Geri</button><h1>Yönetim paneli</h1><button type="button" class="atgl" id="adr">Yenile</button></div><div class="seg atabs">${tabs}</div>${ADM ? body : '<p class="pnote">Yükleniyor…</p>'}</section>${footHTML()}</div>`;
      document.getElementById("bk").onclick = () => goBack();
      app.querySelectorAll("[data-adt]").forEach((b) => (b.onclick = () => ((ADT = b.dataset.adt), draw())));
      app.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => ((ADD = b.dataset.add), (window.__tipFocus = null), draw())));
      app.querySelectorAll("[data-tgl]").forEach(
        (b) =>
          (b.onclick = () => {
            const f = app.querySelector(`[data-tf="${b.dataset.tgl}"]`);
            if (f) f.hidden = !f.hidden;
          }),
      );
      app.querySelectorAll("[data-uid]").forEach(
        (tr) =>
          (tr.onclick = () => {
            const d = app.querySelector(`[data-ud="${tr.dataset.uid}"]`);
            if (d) d.hidden = !d.hidden;
            if (d) ADO[d.hidden ? "delete" : "add"](tr.dataset.uid);
          }),
      );
      const auq = document.getElementById("auq"),
        auk = document.getElementById("auk"),
        adr = document.getElementById("adr"),
        flt = () => {
          const q = ADU.q.trim().toLocaleLowerCase("tr");
          app.querySelectorAll("[data-uid]").forEach((tr) => {
            tr.hidden = !!q && !tr.dataset.un.includes(q);
            const d = app.querySelector(`[data-ud="${tr.dataset.uid}"]`);
            if (d) d.hidden = tr.hidden || !ADO.has(tr.dataset.uid);
          });
        };
      if (auq) (auq.oninput = () => ((ADU.q = auq.value), flt())), flt();
      if (auk) auk.onchange = () => ((ADU.k = auk.value), draw());
      if (adr) adr.onclick = () => ((adr.disabled = true), (adr.textContent = "Yenileniyor…"), load());
      app.querySelectorAll("[data-adg]").forEach((b) => (b.onclick = () => ((ADG = b.dataset.adg), draw(), app.querySelector(`[data-adg="${ADG}"]`).focus({ preventScroll: true }))));
      const on = app.querySelector('.atabs [aria-pressed="true"]');
      if (on) on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.offsetLeft - 60;
      app.querySelectorAll("[data-tf]").forEach(
        (f) =>
          (f.onsubmit = async (e) => {
            e.preventDefault();
            const id = f.dataset.tf,
              m = M.find((x) => x.id == id),
              k = f.k.value,
              note = f.note.value.trim(),
              msg = f.querySelector(".atmsg");
            if (!k && !note) return (msg.textContent = "Bir seçenek ya da not yaz.");
            msg.textContent = "Kaydediliyor…";
            const j = await api("tip_set", { id, k, note, g: m.g || DAY.today, h: m.h, a: m.a, t: m.t || "", c: comp(m) }).catch(() => null);
            if (!j || !j.ok) return (msg.textContent = (j && (j.msg || (j.err == "yetki" ? "Yönetici yetkisi yok." : j.err))) || "Kaydedilemedi.");
            TIPS[id] = { k, n: note, by: PS.name, at: Math.round(Date.now() / 1000) };
            const ex = ADM.tips.find((t) => t.id == id),
              row = { id, g: m.g || DAY.today, k, note, h: m.h, a: m.a, t: m.t || "", c: comp(m), by_: PS.name, upd: TIPS[id].at, r: null, s: null };
            ex ? Object.assign(ex, row) : ADM.tips.unshift(row);
            window.__tipFocus = null;
            draw();
          }),
      );
      app.querySelectorAll("[data-tdel]").forEach(
        (b) =>
          (b.onclick = async () => {
            const id = b.dataset.tdel;
            if (!confirm("Bu maçın admin önerisi silinsin mi?")) return;
            const j = await api("tip_del", { id }).catch(() => null);
            if (!j || !j.ok) return alert("Silinemedi.");
            delete TIPS[id];
            ADM.tips = ADM.tips.filter((t) => t.id != id);
            draw();
          }),
      );
      if (foc) {
        const el = document.getElementById("ati-" + foc);
        if (el) setTimeout(() => el.scrollIntoView({ block: "center" }), 30);
      }
    };
    draw();
    const load = () => api("admin", {})
      .then((j) => {
        if (!j || !j.ok) {
          const b = document.getElementById("adr");
          if (b) (b.disabled = false), (b.textContent = "Yeniden dene");
          if (j && j.err == "yetki") setRole(0);
          app.querySelector(".adm .pnote") && (app.querySelector(".adm .pnote").textContent = "Panel verisi alınamadı.");
          return;
        }
        ADM = j;
        j.tips.forEach((t) => (t.note = t.note || ""));
        if (view == "admin") draw();
      })
      .catch(() => {
        const b = document.getElementById("adr");
        if (b) (b.disabled = false), (b.textContent = "Yeniden dene");
      });
    load();
  }
  function profilePage() {
    const H = PBACK && PBACK != "profil" ? PBACK : "";
    if (!PS.name) {
      app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Profil</h1>
<section class="pcard pnew"><div class="pav">${PICON}</div>
<h1>Profil</h1><p>Favori kuponların ve favori maçların profilinde toplanır; hangilerinin tuttuğunu burada izlersin. Hesabın sunucuda saklanır; aynı ad ve şifreyle her cihazdan girebilirsin.</p>
<form id="pform" autocomplete="on"><label for="pname">Kullanıcı adı</label><input id="pname" maxlength="24" placeholder="Örn. Kartal" autocomplete="username" required><label for="ppass" style="margin-top:10px">Şifre</label><input id="ppass" type="password" minlength="6" maxlength="72" placeholder="En az 6 karakter" autocomplete="current-password" required><p class="pnote" id="perr" hidden></p><button class="pgo" type="submit" data-mode="login">Giriş yap</button><button class="pgo pgo2" type="submit" data-mode="register" style="margin-top:8px;background:transparent;border:1px solid currentColor;color:inherit">Yeni hesap oluştur</button></form>
${PEND ? '<p class="pnote">Profil oluşunca seçtiğin favori hemen eklenecek.</p>' : ""}</section>${footHTML()}</div>`;
      document.getElementById("bk").onclick = () => {
        PEND = null;
        go(H || "");
      };
      document.getElementById("pform").onsubmit = async (e) => {
        e.preventDefault();
        const v = document.getElementById("pname").value.trim().slice(0, 24),
          pw = document.getElementById("ppass").value,
          mode = (e.submitter && e.submitter.dataset.mode) || "login",
          er = document.getElementById("perr");
        if (!v || !pw) return;
        er.hidden = true;
        let j;
        try {
          j = await api(mode, { name: v, pass: pw, data: mode == "register" ? Object.assign({}, PS, { name: v, created: Date.now() }) : undefined });
        } catch (x) {
          j = { ok: false, err: "Sunucuya ulaşılamadı." };
        }
        if (!j || !j.ok) {
          er.textContent = (j && j.msg) || (j && j.err) || "Olmadı, tekrar dene.";
          er.hidden = false;
          return;
        }
        TOK = j.token;
        lsS(TK, TOK);
        usePS(j.data, j.name);
        setRole(j.role);
        if (mode == "register") saveLocal();
        const a = PEND;
        PEND = null;
        if (a) {
          if (a.t == "ku") kupStore();
          else if (a.t == "k") toggleCoupon(a.g);
          else if (a.t == "b") toggleBet(a.key);
          else toggleMatch(a.id);
        }
        pbtnPaint();
        if (a) go(H);
        else profilePage();
      };
      setTimeout(() => {
        const i = document.getElementById("pname");
        if (i) i.focus();
      }, 50);
      return;
    }
    /* kategoriler: her favori (kupon, bahis, maç) bir kategoriye konabilir; filtre ve istatistik seçili kategoriye göre */
    const catOk = (o) => (PCF == "all" ? true : PCF == "none" ? !o.cat || !PS.cats.some((c) => c.id == o.cat) : o.cat == PCF);
    const KL = Object.entries(PS.coupons)
      .map(([id, c]) => ({ id, c, r: couponState(c) }))
      .filter((x) => catOk(x.c))
      .sort((a, b) => (b.c.g || "").localeCompare(a.c.g || "") || (b.c.at || 0) - (a.c.at || 0));
    const ML = Object.entries(PS.matches)
      .map(([id, o]) => ({ id, o, r: matchState(id, o) }))
      .filter((x) => catOk(x.o))
      .sort((a, b) => (b.o.g || "").localeCompare(a.o.g || "") || (b.o.at || 0) - (a.o.at || 0));
    const BL = Object.entries(PS.bets || {})
      .map(([id, o]) => ({ id, o, r: legState(o) }))
      .filter((x) => catOk(x.o))
      .sort((a, b) => (b.o.g || "").localeCompare(a.o.g || "") || (b.o.at || 0) - (a.o.at || 0));
    saveLocal();
    eskiSonuc();
    const kd = KL.filter((x) => x.r == "W" || x.r == "L"),
      kw = kd.filter((x) => x.r == "W");
    const md = ML.filter((x) => x.r == "W" || x.r == "L"),
      mw = md.filter((x) => x.r == "W").length;
    const bd = BL.filter((x) => x.r == "W" || x.r == "L"),
      bw = bd.filter((x) => x.r == "W");
    const since = PS.created ? new Date(PS.created).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "";
    const tile = (v, l, c) => `<div class="pt${c ? " pt-" + c : ""}"><b class="num">${v}</b><span>${l}</span></div>`;
    const catEdit = (t, id, o) =>
      PED ? `<label class="pcat"><span>Kategori</span><select data-cat="${t}|${esc(id)}"><option value="">Kategorisiz</option>${PS.cats.map((c) => `<option value="${esc(c.id)}"${o.cat == c.id ? " selected" : ""}>${esc(c.n)}</option>`).join("")}</select></label>` : "";
    const catSel = (t, id, o) => (!PED && o.cat && PS.cats.some((c) => c.id == o.cat) ? `<span class="ptag">${esc(PS.cats.find((c) => c.id == o.cat).n)}</span>` : "");
    const cards = KL.map((x) => {
      const c = x.c,
        R = KLBL[x.r];
      return `<li class="pkc ${R ? "b" + R[1] : ""}"><div class="pkh"><div><b>${c.n ? esc(c.n) : c.u ? "Kuponum" : esc(fdate(c.g)) + " kuponu"}</b><small>${c.u ? esc(fdate(c.g)) + " · " : ""}${c.legs.length} maç · toplam oran <b class="num">${oddf(c.o)}</b>${c.p != null ? ` · model ${pc(c.p)}` : ""}${c.st ? ` · ${tl(c.st)} → <b class="num">${tl(c.st * c.o)}</b>` : ""}</small>${catSel("k", x.id, c)}${catEdit("k", x.id, c)}</div><span class="pr">${R ? R[0] : "bekliyor"}</span></div>
<ul class="plst">${c.legs
        .map((l) => {
          const r = l.r || (M.some((m) => m.id == l.id) ? legState(l) : null),
            LR = RLBL[r],
            ex = M.some((m) => m.id == l.id);
          return `<li class="${LR ? "b" + LR[1] : ""}"><button class="pli" type="button" ${ex ? `data-open="${esc(l.id)}"` : "disabled"}><small>${l.t ? esc(l.t) + " · " : ""}${esc(l.c || "")}${l.s ? " · " + esc(l.s) : ""}</small><b>${tlg(l.h)}${esc(l.h)} – ${tlg(l.a)}${esc(l.a)}</b></button><span class="po">${esc(mkName(l.k))}<small>${l.o ? `${esc(osAd(l.src))} ${oddf(l.o)}` : "oran yok"}</small></span><span class="pr">${LR ? LR[0] : ex ? "bekliyor" : "—"}</span><span></span></li>`;
        })
        .join("")}</ul><div class="pka">${ROLE && TOK && c.u ? (c.sh ? `<button type="button" data-ush="${esc(c.sh)}">Paylaşımı kaldır</button>` : !x.r ? `<button type="button" data-shk="${esc(x.id)}">Paylaş</button>` : "") : ""}${c.u ? `<button type="button" data-edk="${esc(x.id)}">Düzenle</button>` : ""}<button type="button" class="pka-del" data-delk="${esc(x.id)}">Sil</button></div></li>`;
    }).join("");
    const bts = BL.map((x) => {
      const o = x.o,
        R = RLBL[x.r],
        ex = M.some((m) => m.id == o.id);
      return `<li class="${R ? "b" + R[1] : ""}"><button class="pli" type="button" ${ex ? `data-open="${esc(o.id)}"` : "disabled"}><small>${esc(fdate(o.g))}${o.t ? " · " + esc(o.t) : ""}${o.s ? " · " + esc(o.s) : ""}</small><b>${tlg(o.h)}${esc(o.h)} – ${tlg(o.a)}${esc(o.a)}</b>${catSel("b", x.id, o)}</button><span class="po">${esc(mkName(o.k))}<small>${o.p != null ? "model " + pc(o.p) : ""}${o.o ? " · " + esc(osAd(o.src)) + " " + oddf(o.o) : ""}</small></span><span class="pr">${R ? R[0] : ex ? "bekliyor" : "—"}</span><button class="pdel" type="button" data-delb="${esc(x.id)}" aria-label="Bahsi favorilerden çıkar">×</button>${catEdit("b", x.id, o)}</li>`;
    }).join("");
    const mts = ML.map((x) => {
      const o = x.o,
        R = RLBL[x.r],
        ex = M.some((m) => m.id == x.id);
      return `<li class="${R ? "b" + R[1] : ""}"><button class="pli" type="button" ${ex ? `data-open="${esc(x.id)}"` : "disabled"}><small>${esc(fdate(o.g))}${o.t ? " · " + esc(o.t) : ""}${o.s ? " · " + esc(o.s) : ""}</small><b>${esc(o.h || x.id)} – ${esc(o.a || "")}</b>${catSel("m", x.id, o)}</button><span class="po">${o.sig ? esc(mkName(o.sig.k)) : "—"}<small>${o.sig ? "sinyal " + pc(o.sig.p) : "sinyal yok"}</small></span><span class="pr">${R ? R[0] : ex ? (o.sig ? "bekliyor" : "—") : "—"}</span><button class="pdel" type="button" data-delm="${esc(x.id)}" aria-label="Maçı favorilerden çıkar">×</button>${catEdit("m", x.id, o)}</li>`;
    }).join("");
    const cnt = (f) => Object.values(PS.coupons).filter(f).length + Object.values(PS.matches).filter(f).length + Object.values(PS.bets || {}).filter(f).length;
    const chips = `<div class="pcfw"><div class="pcf" aria-label="Kategori">${[["all", "Tümü", cnt(() => 1)], ["none", "Kategorisiz", cnt((o) => !o.cat || !PS.cats.some((c) => c.id == o.cat))], ...PS.cats.map((c) => [c.id, c.n, cnt((o) => o.cat == c.id)])]
      .map(([v, n, k]) => `<button type="button" data-pcf="${esc(v)}" aria-pressed="${PCF == v}">${esc(n)} <small>${k}</small></button>`)
      .join("")}</div><button type="button" class="pcfe${PED ? " on" : ""}" id="ped">${PED ? "Bitti" : "✎ Düzenle"}</button></div>`;
    const catEd = PED
      ? `<section class="pcard pced"><h2>Kategoriler</h2><p class="pnote">Favorilerini kendi kategorilerine ayır (ör. "Hafta sonu", "Kesin gibi", "Süper Lig"). Aşağıdaki listelerde her favorinin altından kategorisini seç.</p>
<ul class="pcl">${PS.cats.map((c) => `<li><input value="${esc(c.n)}" maxlength="20" data-cren="${esc(c.id)}" aria-label="Kategori adı"><button type="button" class="pdel" data-cdel="${esc(c.id)}" aria-label="Kategoriyi sil">×</button></li>`).join("")}</ul>
<form id="cnew" class="pcn"><input id="cnm" maxlength="20" placeholder="Yeni kategori adı"><button class="pgo" type="submit">Ekle</button></form>
<div class="pbulk"><button type="button" class="pedit" data-clr="done">Sonuçlanmış favorileri sil</button><button type="button" class="pedit" data-clr="all">${PCF == "all" ? "Tüm favorileri sil" : "Bu kategorideki favorileri sil"}</button></div></section>`
      : "";
    app.innerHTML = `<div class="w"><button class="back" id="bk">← Geri</button><h1 class="pgt">Profil</h1>
<section class="pcard"><div class="phd"><div class="pav"><i>${esc(PS.name.charAt(0).toLocaleUpperCase("tr"))}</i></div><div><h2 id="pnm">${esc(PS.name)}</h2><small>${since ? "Üye: " + esc(since) + " · " : ""}${TOK ? "hesabında saklanıyor" : "bu tarayıcıda saklanıyor"}</small></div><button class="pedit" id="pedit" type="button">Adı değiştir</button></div>
${chips}
<div class="ptiles">${tile(KL.length, "kupon")}${tile(kd.length ? `${kw.length}/${kd.length}` : "–", "kupon tuttu", kd.length ? (kw.length * 2 >= kd.length ? "g" : "r") : "")}${tile(BL.length, "favori bahis")}${tile(bd.length ? `${bw.length}/${bd.length}` : "–", "bahis tuttu", bd.length ? (bw.length * 2 >= bd.length ? "g" : "r") : "")}${tile(ML.length, "favori maç")}${tile(md.length ? `${mw}/${md.length}` : "–", "maç sinyali tuttu", md.length ? (mw * 2 >= md.length ? "g" : "r") : "")}${tile(KL.filter((x) => !x.r || x.r == "w" || x.r == "l").length + BL.filter((x) => !x.r || x.r == "w" || x.r == "l").length, "bekleyen")}</div>
${PCF != "all" ? `<p class="pnote">İstatistikler seçili kategoriye göre.</p>` : ""}</section>
${catEd}
${KL.length ? `<section class="pcard"><h2>Kuponlarım <span>${KL.length}</span></h2>${bilBtn()}${cards ? `<ul class="pkl">${cards}</ul>` : `<p class="pnote">Bu kategoride kupon yok.</p>`}</section>` : ""}
<section class="pcard"><h2>Favori bahislerim <span>${BL.length}</span></h2>${bd.length ? `<p class="pnote">Sonuçlanan ${bd.length} bahsin ${bw.length}'i tuttu.</p>` : ""}${bts ? `<ul class="plst">${bts}</ul>` : `<p class="pnote">${PCF == "all" ? "Maç sayfasındaki seçenek tablosunda ya da bültendeki gol sinyallerinde seçeneğin yanındaki ☆ ile bahis favorile." : "Bu kategoride bahis yok."}</p>`}</section>
<section class="pcard"><h2>Favori maçlarım <span>${ML.length}</span></h2>${md.length ? `<p class="pnote">Favori maçlarında sinyal ${md.length} maçın ${mw}'inde tuttu.</p>` : ""}${mts ? `<ul class="plst">${mts}</ul>` : `<p class="pnote">${PCF == "all" ? "Bültende ya da maç sayfasında maçların yanındaki ☆ ile maç favorile." : "Bu kategoride maç yok."}</p>`}</section>
<p class="pnote pfoot">${TOK ? "Profil ve favoriler hesabında saklanır; aynı ad ve şifreyle başka cihazdan da girebilirsin." : "Profil ve favoriler yalnızca bu tarayıcıda saklanır; tarayıcı verilerini silersen kaybolur."}<br>${ROLE ? '<button class="pedit padm" type="button" data-ft="admin">Yönetim paneli</button> ' : ""}<button class="pedit" id="preset" type="button">${TOK ? "Çıkış yap" : "Profili sil"}</button></p>${footHTML()}</div>`;
    /* kategori ve düzenleme olayları */
    app.querySelectorAll("[data-pcf]").forEach((b) => (b.onclick = () => ((PCF = b.dataset.pcf), profilePage())));
    document.getElementById("ped").onclick = () => ((PED = !PED), profilePage());
    app.querySelectorAll("select[data-cat]").forEach(
      (sel) =>
        (sel.onchange = () => {
          const [t, id] = sel.dataset.cat.split(/\|(.*)/s),
            o = t == "k" ? PS.coupons[id] : t == "b" ? PS.bets[id] : PS.matches[id];
          if (!o) return;
          if (sel.value) o.cat = sel.value;
          else delete o.cat;
          saveLocal();
        }),
    );
    app.querySelectorAll("select[data-cat], .pcat").forEach((x) => x.addEventListener("click", (e) => e.stopPropagation()));
    app.querySelectorAll("[data-cren]").forEach(
      (inp) =>
        (inp.onchange = () => {
          const c = PS.cats.find((c) => c.id == inp.dataset.cren),
            v = inp.value.trim().slice(0, 20);
          if (c && v) {
            c.n = v;
            saveLocal();
          }
          profilePage();
        }),
    );
    app.querySelectorAll("[data-cdel]").forEach(
      (b) =>
        (b.onclick = () => {
          const id = b.dataset.cdel,
            c = PS.cats.find((c) => c.id == id);
          if (!c || !confirm(`"${c.n}" kategorisi silinsin mi? İçindeki favoriler silinmez, kategorisiz olur.`)) return;
          PS.cats = PS.cats.filter((c) => c.id != id);
          [PS.coupons, PS.matches, PS.bets].forEach((O) => Object.values(O).forEach((o) => o.cat == id && delete o.cat));
          if (PCF == id) PCF = "all";
          saveLocal();
          profilePage();
        }),
    );
    const cn = document.getElementById("cnew");
    if (cn)
      cn.onsubmit = (e) => {
        e.preventDefault();
        const v = document.getElementById("cnm").value.trim().slice(0, 20);
        if (!v) return;
        if (PS.cats.some((c) => c.n.toLocaleLowerCase("tr") == v.toLocaleLowerCase("tr"))) return alert("Bu adla bir kategori zaten var.");
        if (PS.cats.length >= 20) return alert("En fazla 20 kategori.");
        PS.cats.push({ id: "c" + Date.now().toString(36), n: v });
        saveLocal();
        profilePage();
      };
    app.querySelectorAll("[data-clr]").forEach(
      (b) =>
        (b.onclick = () => {
          const done = b.dataset.clr == "done";
          if (!confirm(done ? "Sonuçlanmış (kazandı / kaybetti) favoriler silinsin mi?" : PCF == "all" ? "Tüm favoriler silinsin mi?" : "Bu kategorideki favoriler silinsin mi?")) return;
          const kill = (x) => (done ? x.r == "W" || x.r == "L" : true);
          KL.filter(kill).forEach((x) => delete PS.coupons[x.id]);
          BL.filter(kill).forEach((x) => delete PS.bets[x.id]);
          ML.filter(kill).forEach((x) => delete PS.matches[x.id]);
          FAV = Object.keys(PS.matches);
          saveLocal();
          pbtnPaint();
          profilePage();
        }),
    );
    app.querySelectorAll("[data-delb]").forEach(
      (b) =>
        (b.onclick = () => {
          delete PS.bets[b.dataset.delb];
          saveLocal();
          pbtnPaint();
          profilePage();
        }),
    );
    document.getElementById("bk").onclick = () => go(H || "");
    document.getElementById("pedit").onclick = () => {
      const h = document.getElementById("pnm");
      const inp = document.createElement("input");
      inp.value = PS.name;
      inp.maxLength = 24;
      inp.className = "pin";
      inp.setAttribute("aria-label", "Takma ad");
      h.replaceWith(inp);
      inp.focus();
      let fin = false;
      const done = () => {
        if (fin) return;
        fin = true;
        const v = inp.value.trim().slice(0, 24);
        if (v && v != PS.name) {
          if (TOK)
            api("rename", { name: v }).then((j) => {
              if (j && j.ok) {
                PS.name = v;
                saveLocal();
              } else alert((j && j.msg) || "Ad değiştirilemedi.");
              pbtnPaint();
              profilePage();
            });
          else {
            PS.name = v;
            saveLocal();
          }
        }
        pbtnPaint();
        profilePage();
      };
      inp.onblur = done;
      inp.onkeydown = (e) => {
        if (e.key == "Enter") done();
        if (e.key == "Escape") {
          inp.value = PS.name;
          done();
        }
      };
    };
    document.getElementById("preset").onclick = () => {
      const cik = !!TOK;
      if (cik) {
        clearTimeout(svT);
        api("logout", {})
          .catch(() => {})
          .finally(() => location.replace(location.pathname));
        TOK = "";
        lsD(TK);
        ROLE = 0;
        lsD("iko-role");
      } else if (!confirm("Profil ve tüm favoriler bu tarayıcıdan silinsin mi?")) return;
      PS = { name: "", created: 0, matches: {}, coupons: {}, bets: {}, cats: [] };
      FAV = [];
      saveLocal();
      if (cik) return; /* çıkışta giriş sayfası açılır */
      pbtnPaint();
      profilePage();
    };
    app.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => go("mac-" + b.dataset.open)));
    app.querySelectorAll("[data-edk]").forEach((b) => (b.onclick = () => kupEdit(b.dataset.edk)));
    app.querySelectorAll("[data-shk]").forEach((b) => (b.onclick = () => ((b.disabled = true), kupShare(b.dataset.shk).finally(() => (b.disabled = false)))));
    app.querySelectorAll("[data-ush]").forEach((b) => (b.onclick = () => confirm("Kupon paylaşımdan kaldırılsın mı? Profilindeki kupon silinmez.") && kupUnshare(b.dataset.ush)));
    app.querySelectorAll("[data-delk]").forEach(
      (b) =>
        (b.onclick = () => {
          /* iki adımlı silme: ilk dokunuş onay ister */
          if (!b.dataset.sure) {
            b.dataset.sure = "1";
            b.textContent = "Silmeyi onayla";
            b.classList.add("on");
            clearTimeout(b._t);
            b._t = setTimeout(() => {
              delete b.dataset.sure;
              b.textContent = "Sil";
              b.classList.remove("on");
            }, 3500);
            return;
          }
          if (KUP.eid == b.dataset.delk) {
            KUP = { legs: [], st: KUP.st, n: "", eid: "" };
            kupSave();
            kupPaint();
          }
          delete PS.coupons[b.dataset.delk];
          saveLocal();
          pbtnPaint();
          profilePage();
        }),
    );
    app.querySelectorAll("[data-delm]").forEach(
      (b) =>
        (b.onclick = () => {
          toggleMatch(b.dataset.delm);
          profilePage();
        }),
    );
  }
  document.getElementById("pbtn").addEventListener("click", () => {
    if (view != "profil") {
      PBACK = view;
      go("profil");
    }
  });
  pbtnPaint();
  route();
  kupPaint();
  /* Sunucu tarafı güncelleme: cron kurulmamışsa ziyaretler güncellemeyi tetikler (api.php?a=tick yalnızca zamanı gelen işi çalıştırır). */
  const tick = () => fetch("api.php?a=tick", { cache: "no-store", keepalive: true }).catch(() => {});
  setTimeout(tick, 1500);
  setInterval(tick, 3 * 6e4);
  /* Sayfa uzun süre açık kalırsa (ya da gece yarısı geçerse) yeni bülten için sessizce yenile. */
  const loadedDay = DAY.today;
  setInterval(() => {
    fetch("data.php?today=1&v=" + Date.now(), { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j && j.in === false) return location.reload();
        if (j && j.today && j.today != loadedDay && (view === "" || view == null)) location.reload();
      })
      .catch(() => {});
  }, 10 * 6e4);
}
