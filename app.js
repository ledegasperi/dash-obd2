// Dash OBD2: painel, todos os dados e diagnóstico, via adaptador ELM327 Bluetooth LE.
{
const $ = (i) => document.getElementById(i);
const ACC = "#ff7a1a", RED = "#e0283c";
const REDLINE = 6500;

/* ---------- desenho dos manômetros ---------- */
const P = (r, a) => { const q = a * Math.PI / 180; return [(100 + r * Math.sin(q)).toFixed(2), (100 - r * Math.cos(q)).toFixed(2)]; };
const arc = (r, a0, a1) => { if (a1 - a0 < .6) a1 = a0 + .6; const p = P(r, a0), q = P(r, a1); return `M${p[0]} ${p[1]}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${q[0]} ${q[1]}`; };
const ang = (v, lo, hi) => -135 + 270 * Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
const ticks = (n, r0, r1) => { let d = ""; for (let i = 0; i <= n; i++) { const a = -135 + 270 * i / n, p = P(r0, a), q = P(r1, a); d += `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`; } return d; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function makeBig(el) {
  const labels = [...Array(9)].map((_, n) => { const p = P(60, -135 + 270 * n / 8); return `<span class="lbl" style="left:${p[0] / 2}%;top:${p[1] / 2}%;color:${n * 1000 >= REDLINE ? "#ff5468" : "#dfe5ea"}">${n}</span>`; }).join("");
  el.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="97" fill="#10151b"/>
  <path d="${arc(86, -135, 135)}" fill="none" stroke="#1f2730" stroke-width="9"/>
  <path d="${arc(86, ang(REDLINE, 0, 8000), 135)}" fill="none" stroke="${RED}" stroke-width="9"/>
  <path class="val" fill="none" stroke="${ACC}" stroke-width="9" stroke-linecap="round" opacity=".9"/>
  <path d="${ticks(40, 78, 82)}" stroke="#56606b" stroke-width="1"/><path d="${ticks(8, 74, 82)}" stroke="#dfe5ea" stroke-width="2.2"/>
  <g class="ndl"><path d="M100 28 L102.6 100 L97.4 100 Z" fill="${ACC}"/></g>
  <circle cx="100" cy="100" r="9" fill="#1b2128" stroke="${ACC}" stroke-width="2"/></svg>${labels}
  <div class="read"><b class="num">0</b><span>rpm</span></div><div class="cap">RPM ×1000</div>`;
  return { r: 86, val: el.querySelector(".val"), ndl: el.querySelector(".ndl"), num: el.querySelector(".num") };
}
const SMALL = [
  { k: "ect", n: "Temp. do motor", u: "°C", lo: 40, hi: 130, red: 110, f: (v) => Math.round(v) },
  { k: "adv", n: "Avanço de ignição", u: "°", lo: -10, hi: 50, f: (v) => Math.round(v) },
  { k: "iat", n: "Temp. de admissão", u: "°C", lo: 0, hi: 80, red: 65, f: (v) => Math.round(v) },
  { k: "volt", n: "Bateria", u: "V", lo: 10, hi: 16, red: 15.2, f: (v) => v.toFixed(1) }
];
function makeSmall(c) {
  c.innerHTML = SMALL.map((s) => `<div class="sm" id="g-${s.k}"><div class="g"><svg viewBox="0 0 200 200" aria-hidden="true">
  <path d="${arc(80, -135, 135)}" fill="none" stroke="#1f2730" stroke-width="14"/>
  ${s.red != null ? `<path d="${arc(80, ang(s.red, s.lo, s.hi), 135)}" fill="none" stroke="${RED}" stroke-width="14"/>` : ""}
  <path class="val" fill="none" stroke="${ACC}" stroke-width="14" stroke-linecap="round"/>
  <g class="ndl"><path d="M100 30 L104 100 L96 100 Z" fill="#dfe5ea"/></g><circle cx="100" cy="100" r="10" fill="#1b2128" stroke="#dfe5ea" stroke-width="3"/></svg></div>
  <div class="v"><b class="num">–</b><span> ${s.u}</span></div><div class="n">${s.n}</div></div>`).join("");
  return SMALL.map((s) => { const el = $("g-" + s.k); return { ...s, r: 80, el, val: el.querySelector(".val"), ndl: el.querySelector(".ndl"), num: el.querySelector(".num") }; });
}
const big = makeBig($("rpm")), smalls = makeSmall($("smalls"));

/* ---------- dados OBD2 (modo 01) ---------- */
const pct = (b) => b[0] * 100 / 255, trim = (b) => (b[0] - 128) * 100 / 128, w = (b) => b[0] * 256 + b[1];
const FUEL = { 1: "Malha aberta (motor frio)", 2: "Malha fechada (normal)", 4: "Malha aberta (carga ou desaceleração)", 8: "Malha aberta (falha)", 16: "Malha fechada com falha" };
const STD = { 1: "OBD-II (CARB)", 2: "OBD (EPA)", 3: "OBD e OBD-II", 6: "EOBD (Europa)", 7: "EOBD e OBD-II", 9: "EOBD, OBD e OBD-II", 11: "JOBD", 13: "JOBD, EOBD e OBD-II" };
const PIDS = {
  "01": { n: "Luz de injeção", u: "", f: (b) => (b[0] & 128 ? "Acesa" : "Apagada") + " · " + (b[0] & 127) + " código(s)" },
  "03": { n: "Sistema de combustível", u: "", f: (b) => FUEL[b[0]] || "Código " + b[0] },
  "04": { n: "Carga do motor", u: "%", f: pct, k: "load" },
  "05": { n: "Temperatura do motor", u: "°C", f: (b) => b[0] - 40, k: "ect" },
  "06": { n: "Correção de combustível curta", u: "%", f: trim, d: 1 },
  "07": { n: "Correção de combustível longa", u: "%", f: trim, d: 1 },
  "0B": { n: "Pressão do coletor (MAP)", u: "kPa", f: (b) => b[0], k: "map" },
  "0C": { n: "Rotação", u: "rpm", f: (b) => w(b) / 4, k: "rpm" },
  "0D": { n: "Velocidade", u: "km/h", f: (b) => b[0], k: "spd" },
  "0E": { n: "Avanço de ignição", u: "°", f: (b) => b[0] / 2 - 64, k: "adv", d: 1 },
  "0F": { n: "Temperatura de admissão", u: "°C", f: (b) => b[0] - 40, k: "iat" },
  "11": { n: "Posição do acelerador", u: "%", f: pct, k: "thr" },
  "13": { n: "Sondas lambda presentes", u: "", f: (b) => [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => b[0] & (1 << i)).map((i) => `B${(i >> 2) + 1}S${(i & 3) + 1}`).join(", ") || "nenhuma" },
  "14": { n: "Sonda lambda 1 (antes do catalisador)", u: "V", f: (b) => b[0] / 200, d: 2 },
  "15": { n: "Sonda lambda 2 (depois do catalisador)", u: "V", f: (b) => b[0] / 200, d: 2 },
  "1C": { n: "Padrão OBD do carro", u: "", f: (b) => STD[b[0]] || "Código " + b[0] },
  "1F": { n: "Tempo desde a partida", u: "", f: (b) => { const s = w(b); return Math.floor(s / 60) + " min " + (s % 60) + " s"; } },
  "21": { n: "Distância com luz de injeção acesa", u: "km", f: w },
  "2E": { n: "Purga do cânister", u: "%", f: pct },
  "30": { n: "Partidas desde que limpou os códigos", u: "", f: (b) => b[0] },
  "31": { n: "Distância desde que limpou os códigos", u: "km", f: w },
  "33": { n: "Pressão atmosférica", u: "kPa", f: (b) => b[0] },
  "3C": { n: "Temperatura do catalisador (estimada)", u: "°C", f: (b) => w(b) / 10 - 40 },
  "3E": { n: "Temperatura do catalisador 2 (estimada)", u: "°C", f: (b) => w(b) / 10 - 40 },
  "41": { n: "Testes internos neste ciclo", u: "", f: (b) => { const ok = [b[1] & 1 && !(b[1] & 16), b[1] & 2 && !(b[1] & 32), b[1] & 4 && !(b[1] & 64)].filter(Boolean).length; return ok + " de " + [1, 2, 4].filter((m) => b[1] & m).length + " prontos"; } },
  "42": { n: "Tensão da bateria (no módulo)", u: "V", f: (b) => w(b) / 1000, k: "volt", d: 2 },
  "43": { n: "Carga absoluta", u: "%", f: (b) => w(b) * 100 / 255 },
  "44": { n: "Mistura comandada (lambda)", u: "λ", f: (b) => w(b) * 2 / 65536, d: 3 },
  "45": { n: "Acelerador relativo", u: "%", f: pct },
  "46": { n: "Temperatura ambiente", u: "°C", f: (b) => b[0] - 40 },
  "4D": { n: "Tempo com luz de injeção acesa", u: "min", f: w },
  "4E": { n: "Tempo desde que limpou os códigos", u: "min", f: w }
};
// O que o Sportage 2009 respondeu no teste; trocado pela lista real ao conectar.
const SPORTAGE = "01 03 04 05 06 07 0B 0C 0D 0E 0F 11 13 14 15 1C 1F 21 2E 30 31 33 3C 3E 41 42 43 44 45 46 4D 4E".split(" ");
let supported = SPORTAGE.slice();
const fmt = (pid, v) => typeof v === "number" ? (PIDS[pid].d ? v.toFixed(PIDS[pid].d) : Math.round(v)) : v;

/* ---------- estado, alertas e desenho ---------- */
const data = { rpm: 0, spd: 0, thr: 0, load: 0, ect: null, adv: null, iat: null, volt: null, mil: false, dtcN: 0 };
const values = {};
let shownRpm = 0;
function setGauge(g, v, lo, hi, red) {
  const a = ang(v, lo, hi);
  g.ndl.setAttribute("transform", `rotate(${a.toFixed(2)} 100 100)`);
  g.val.setAttribute("d", arc(g.r, -135, a));
  g.val.setAttribute("stroke", red != null && v >= red ? RED : ACC);
}
function frame() {
  if (view === "painel" && style === "sport") {
    shownRpm += (data.rpm - shownRpm) * 0.35;
    drawSport(tcm.gear != null && performance.now() - tcm.at < 4000 ? GEAR_NAME(tcm.gear) : gearOf(data.rpm, data.spd));
  } else if (view === "painel") {
    shownRpm += (data.rpm - shownRpm) * 0.35;
    setGauge(big, shownRpm, 0, 8000, REDLINE); big.num.textContent = Math.round(data.rpm / 10) * 10;
    $("spd").textContent = Math.round(data.spd);
    $("gear").textContent = tcm.gear != null && performance.now() - tcm.at < 4000 ? GEAR_NAME(tcm.gear) : gearOf(data.rpm, data.spd);
    $("thrT").textContent = Math.round(data.thr) + "%"; $("thrF").style.width = data.thr + "%";
    $("loadT").textContent = Math.round(data.load) + "%"; $("loadF").style.width = data.load + "%";
    for (const s of smalls) { const v = data[s.k]; s.el.classList.toggle("off", v == null); if (v != null) { setGauge(s, v, s.lo, s.hi, s.red); s.num.textContent = s.f(v); } }
    $("l-mil").classList.toggle("on", !!data.mil); $("milN").textContent = data.dtcN ? data.dtcN : "";
    $("l-temp").classList.toggle("hot", data.ect != null && data.ect >= 112);
    $("l-temp").classList.toggle("on", data.ect != null && data.ect >= 105 && data.ect < 112);
    // bateria: com motor girando, abaixo de 12,8 V indica alternador sem carregar; parado, abaixo de 11,8 V
    const bt = TILES.find((t) => t.k === "volt"), bl = data.volt == null ? 0 : bt.lvl(data.volt);
    $("l-bat").classList.toggle("hot", bl === 2); $("l-bat").classList.toggle("on", bl === 1);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------- marcha estimada ---------- */
// Câmbio automático de 4 marchas do Sportage 2.0 (F4A42): relações 2,842 / 1,529 / 1,000 / 0,712,
// diferencial ~4,2 e pneu 235/60 R16 (~2,16 m por volta). Dá rpm por km/h em cada marcha.
// Aproximado: o conversor de torque patina, então em arrancadas a marcha pode aparecer uma acima.
const GEARS = [2.842, 1.529, 1.0, 0.712], FINAL = 4.2, TIRE_M = 2.16;
const RPM_PER_KMH = GEARS.map((g) => g * FINAL * 1000 / 60 / TIRE_M);
let lastGear = "–";
function gearOf(rpm, kmh) {
  if (kmh < 4 || rpm < 500) return (lastGear = kmh < 4 ? "–" : lastGear);
  const r = rpm / kmh;
  let best = 0, err = 1e9;
  RPM_PER_KMH.forEach((x, i) => { const e = Math.abs(Math.log(r / x)); if (e < err) { err = e; best = i; } });
  if (err > 0.35) return lastGear; // trocando de marcha ou conversor patinando muito
  return (lastGear = best + 1 + "ª");
}

/* ---------- telas ---------- */
let view = "painel";
let style = "sport";
try { style = localStorage.getItem("dashobd2.style") || "sport"; } catch (e) {}
function show(v) {
  view = v;
  for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-pressed", b.dataset.v === v);
  for (const id of ["dados", "diag"]) $("v-" + id).hidden = id !== v;
  $("v-painel").hidden = v !== "painel" || style === "sport";
  $("v-sport").hidden = v !== "painel" || style !== "sport";
  document.body.classList.toggle("painel", v === "painel");
  if (v === "dados") drawCards();
}
for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => show(b.dataset.v));
$("style").addEventListener("click", () => { style = style === "sport" ? "classic" : "sport"; try { localStorage.setItem("dashobd2.style", style); } catch (e) {} show("painel"); });

/* ---------- painel esportivo ---------- */
const SEGS = 48, SHIFT = 6000;
$("segs").innerHTML = [...Array(SEGS)].map((_, i) => { const r = (i + 1) / SEGS * 8000; const c = r > REDLINE ? "#ff3b4e" : r > SHIFT - 1000 ? "#ffb000" : r > 3000 ? "#ff7a1a" : "#36c48a"; return `<div class="seg" style="--c:${c}"></div>`; }).join("");
$("rlab").innerHTML = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<span style="${n * 1000 > REDLINE ? "color:#ff5468" : ""}">${n}</span>`).join("");
const segEls = [...$("segs").children];
// lvl: 0 normal, 1 amarelo, 2 vermelho. hold: segundos que o nível precisa durar antes de aparecer.
const running_ = () => data.rpm > 400;
const TILES = [
  { k: "ect", n: "Temp. do motor", u: "°C", lo: 40, hi: 120, lvl: (v) => (v >= 112 ? 2 : v >= 105 ? 1 : 0), f: (v) => Math.round(v) },
  { k: "iat", n: "Temp. de admissão", u: "°C", lo: 0, hi: 80, lvl: (v) => (v >= 65 ? 1 : 0), f: (v) => Math.round(v) },
  { k: "atf", n: "Óleo do câmbio", u: "°C", lo: 20, hi: 130, lvl: (v) => (v >= 120 ? 2 : v >= 105 ? 1 : 0), f: (v) => Math.round(v) },
  // motor ligado: abaixo de 13,2 V o alternador carrega pouco, abaixo de 12,5 V não carrega, acima de 15 V sobrecarga.
  // motor desligado: abaixo de 12,2 V a bateria está fraca.
  { k: "volt", n: "Bateria", u: "V", lo: 11, hi: 15, hold: 5, lvl: (v) => (running_() ? (v < 12.5 || v > 15 ? 2 : v < 13.2 ? 1 : 0) : v < 12.2 ? 1 : 0), f: (v) => v.toFixed(1) },
  { k: "thr", n: "Acelerador", u: "%", lo: 0, hi: 100, lvl: () => 0, f: (v) => Math.round(v) },
  // carga alta é normal ao acelerar; só avisa se durar alguns segundos, e sem piscar.
  { k: "load", n: "Carga do motor", u: "%", lo: 0, hi: 100, hold: 3, steady: true, lvl: (v) => (v > 90 ? 2 : v > 80 ? 1 : 0), f: (v) => Math.round(v) }
];
$("tiles").innerHTML = TILES.map((t) => `<div class="tile" id="t-${t.k}"><div class="tl">${t.n}</div><div class="tv"><b>–</b><span> ${t.u}</span></div><div class="tb"><i></i></div></div>`).join("");
for (const t of TILES) { const el = $("t-" + t.k); t.el = el; t.v = el.querySelector("b"); t.bar = el.querySelector("i"); }
function drawSport(gearTxt) {
  const lit = Math.round(Math.min(1, shownRpm / 8000) * SEGS);
  for (let i = 0; i < SEGS; i++) segEls[i].classList.toggle("on", i < lit);
  const shift = data.rpm >= SHIFT;
  $("segs").classList.toggle("flash", shift);
  $("sGear").parentElement.classList.toggle("shift", shift);
  $("sSpd").textContent = Math.round(data.spd);
  $("sRpm").textContent = Math.round(data.rpm / 10) * 10;
  $("sGear").textContent = gearTxt.replace("ª", "");
  const src = { ...data, atf: tcm.atf != null && performance.now() - tcm.at < 10000 ? tcm.atf : null };
  for (const t of TILES) {
    const v = src[t.k]; t.el.classList.toggle("off", v == null);
    if (v == null) continue;
    t.v.textContent = t.f(v); t.bar.style.width = Math.max(0, Math.min(100, (v - t.lo) / (t.hi - t.lo) * 100)) + "%";
    const want = t.lvl(v), now = performance.now();
    if (want !== t.want) { t.want = want; t.since = now; }
    if (want <= (t.shown || 0) || now - t.since >= (t.hold || 0) * 1000) t.shown = want;
    t.el.classList.toggle("hot", t.shown === 2);
    t.el.classList.toggle("warn", t.shown === 1);
    t.el.classList.toggle("steady", !!t.steady);
  }
  $("s-mil").classList.toggle("on", !!data.mil);
  $("s-temp").classList.toggle("hot", data.ect != null && data.ect >= 112);
  $("s-temp").classList.toggle("on", data.ect != null && data.ect >= 105 && data.ect < 112);
  const bat = TILES.find((t) => t.k === "volt").shown || 0;
  $("s-bat").classList.toggle("hot", bat === 2);
  $("s-bat").classList.toggle("on", bat === 1);
}
show("painel");

/* ---------- câmbio (dados próprios da Kia, módulo 7E1, bloco 21 10) ---------- */
// Achado comparando P, R, N e D no Sportage 2009: byte 6 = marcha atual (0 = P/N, 1 a 4, 7 = ré),
// bytes 4-5 = rotação da turbina ×2, byte 15 = provável temperatura do óleo do câmbio (+40).
const tcm = { gear: null, turb: null, atf: null, at: 0, fails: 0 };
const GEAR_NAME = (g) => (g === 0 ? "P/N" : g === 7 ? "R" : g >= 1 && g <= 4 ? g + "ª" : "–");
const TCM_CARDS = [["TG", "Marcha (do câmbio)", ""], ["TT", "Rotação da turbina", "rpm"], ["TA", "Temp. do óleo do câmbio (provável)", "°C"]];
for (const [k, n, u] of TCM_CARDS) PIDS[k] = { n, u };
async function readTcm() {
  try {
    await cmd("ATSH7E1"); await cmd("ATCRA7E9");
    const h = cleanHex(await cmd("2110", 2000)), i = h.indexOf("6110");
    if (i < 0) throw new Error("sem 6110");
    const a = []; for (let j = i; j + 2 <= h.length; j += 2) a.push(parseInt(h.substr(j, 2), 16));
    Object.assign(tcm, { gear: a[6], turb: (a[4] * 256 + a[5]) / 2, atf: a[15] - 40, at: performance.now(), fails: 0 });
    values.TG = GEAR_NAME(a[6]); values.TT = Math.round(tcm.turb); values.TA = tcm.atf;
    if (view === "dados") for (const [k] of TCM_CARDS) setCard(k);
  } catch (e) { tcm.fails++; }
  try { await cmd("ATCRA"); await cmd("ATSH7DF"); } catch (e) {}
}

function drawCards() {
  $("dadosInfo").textContent = connected ? `${supported.length} dados informados pelo carro, atualizados um após o outro.` : "Valores simulados. Conecte ao carro para ver os dados reais do Sportage.";
  $("cards").innerHTML = supported.filter((p) => PIDS[p]).map((p) => `<div class="card"><div class="k">${esc(PIDS[p].n)}</div><div class="x" id="c-${p}">–</div><small>PID 01 ${p}</small></div>`).join("") +
    supported.filter((p) => !PIDS[p]).map((p) => `<div class="card"><div class="k">Dado sem tradução</div><div class="x" id="c-${p}">–</div><small>PID 01 ${p}</small></div>`).join("") +
    (connected && tcm.fails < 3 ? TCM_CARDS.map(([k, n]) => `<div class="card"><div class="k">${esc(n)}</div><div class="x" id="c-${k}">–</div><small>Câmbio Kia 21 10</small></div>`).join("") : "");
  for (const p in values) setCard(p);
}
function setCard(pid) {
  const el = $("c-" + pid); if (!el) return;
  const v = values[pid], u = PIDS[pid]?.u || "";
  el.innerHTML = esc(v) + (u ? ` <span>${esc(u)}</span>` : "");
  el.classList.toggle("t", isNaN(v));
}
function store(pid, b) {
  const d = PIDS[pid]; if (!d) { values[pid] = b.map((x) => x.toString(16).padStart(2, "0")).join(" ").toUpperCase(); setCard(pid); return; }
  const v = d.f(b);
  if (d.k) data[d.k] = v;
  if (pid === "01") { data.mil = !!(b[0] & 128); data.dtcN = b[0] & 127; }
  values[pid] = fmt(pid, v); if (view === "dados") setCard(pid);
}

/* ---------- simulação ---------- */
let simT = 0, simTimer = null;
function simStep() {
  simT += .08; const thr = Math.max(0, Math.min(100, 50 + 42 * Math.sin(simT * .45) + 12 * Math.sin(simT * 1.7)));
  // simula um passeio: velocidade sobe e desce, marcha pela velocidade, rotação pela relação da marcha
  const spd = Math.max(0, 55 + 55 * Math.sin(simT * .12) + 8 * Math.sin(simT * .5));
  const g = spd < 18 ? 1 : spd < 42 ? 2 : spd < 72 ? 3 : 4;
  const rpm = Math.max(760, spd * RPM_PER_KMH[g - 1] * (1 + thr / 900));
  const demo = location.hash === "#alerta"; // prévia dos alertas: motor 108 °C, câmbio 122 °C, bateria 12,3 V, carga 95%
  Object.assign(tcm, { gear: spd < 1 ? 0 : g, atf: demo ? 122 : 72, at: performance.now() });
  const fake = { "04": [demo ? 242 : thr * 2.04 + 30], "05": [demo ? 148 : 129], "06": [128 + 3 * Math.sin(simT)], "07": [131], "0B": [100 - thr * .6], "0C": [Math.floor(rpm * 4 / 256), Math.floor(rpm * 4) % 256], "0D": [spd],
    "0E": [(32 - thr * .18 + 64) * 2], "0F": [76 + 4 * Math.sin(simT * .1)], "11": [thr * 2.55], "42": demo ? [48, 12] : [55, 30 + 150 * (.5 + .5 * Math.sin(simT * .9)) | 0], "33": [93], "46": [67], "14": [90 + 80 * (Math.sin(simT * 6) > 0)], "15": [140] };
  for (const p in fake) store(p, fake[p].map((x) => Math.max(0, Math.min(255, Math.round(x)))));
}
function simOn(on) {
  clearInterval(simTimer); simTimer = on ? setInterval(simStep, 80) : null;
  $("conn").textContent = on ? "Conectar" : "Desconectar";
  if (on) { status("Simulação", "#f5b400"); store("01", [0]); }
}
simOn(true);

/* ---------- registro ---------- */
const logLines = [];
function log(s) { logLines.push(new Date().toLocaleTimeString() + " " + s); if (logLines.length > 500) logLines.shift(); if ($("logd").open) $("log").textContent = logLines.join("\n"); }
function status(t, c) { $("status").textContent = t; $("dot").style.background = c; }

/* ---------- Bluetooth LE + ELM327 ---------- */
const SERVICES = [0xfff0, 0xffe0, 0xffb0, 0x18f0, 0xae30, "e7810a71-73ae-499d-8c15-faa9aef0c3f2"];
let dev = null, rx = null, tx = null, buf = "", waiter = null, running = false, connected = false;
const enc = new TextEncoder(), dec = new TextDecoder();
let monFn = null, monBuf = "";
function onData(e) {
  const t = dec.decode(e.target.value);
  buf += t;
  if (monFn) { monBuf += t; const parts = monBuf.split(/[\r\n]/); monBuf = parts.pop(); for (const l of parts) if (l.trim()) monFn(l.trim()); }
  const i = buf.indexOf(">");
  if (i >= 0) { const r = buf.slice(0, i); buf = buf.slice(i + 1); if (waiter) { const f = waiter; waiter = null; f(r); } }
}
async function write(text) {
  const b = enc.encode(text);
  for (let o = 0; o < b.length; o += 20) {
    const part = b.slice(o, o + 20);
    if (tx.properties.writeWithoutResponse) await tx.writeValueWithoutResponse(part); else await tx.writeValueWithResponse(part);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Escuta passiva (ATMA): só lê o que já passa na rede, não envia nada ao carro.
// O clone ELM327 enche o buffer rápido ("BUFFER FULL"), então reinicia a escuta até dar o tempo.
async function monitorRaw(ms, onLine) {
  const end = performance.now() + ms;
  monFn = onLine; monBuf = "";
  try {
    while (performance.now() < end) {
      buf = "";
      const done = new Promise((res) => { waiter = res; });
      await write("ATMA\r");
      const r = await Promise.race([done, sleep(end - performance.now()).then(() => null)]);
      if (r === null) { await write("\r"); await Promise.race([done, sleep(1500)]); waiter = null; }
    }
  } finally { monFn = null; waiter = null; }
}
function monitor(ms, onLine) { const p = queue.then(() => monitorRaw(ms, onLine)); queue = p.catch(() => {}); return p; }
async function send(cmd, ms = 2500) {
  buf = "";
  const p = new Promise((res, rej) => { waiter = res; setTimeout(() => { if (waiter === res) { waiter = null; rej(new Error("sem resposta: " + cmd)); } }, ms); });
  await write(cmd + "\r");
  const raw = await p;
  log("> " + cmd + "  ←  " + raw.replace(/\s+/g, " ").trim());
  return raw;
}
// Fila: um comando por vez, mesmo com o painel e o diagnóstico pedindo juntos.
let queue = Promise.resolve();
function cmd(c, ms) { const p = queue.then(() => send(c, ms)); queue = p.catch(() => {}); return p; }

const hexOf = (raw) => raw.toUpperCase().replace(/[^0-9A-F]/g, "");
function bytes(raw, head) {
  const h = hexOf(raw), i = h.indexOf(head);
  if (i < 0) return null;
  const out = []; for (let j = i + head.length; j + 2 <= h.length && out.length < 4; j += 2) out.push(parseInt(h.substr(j, 2), 16));
  return out;
}
function supportedFrom(raw, base) {
  const set = []; const re = new RegExp("41" + base + "([0-9A-F]{8})", "g"); let m;
  const h = hexOf(raw);
  while ((m = re.exec(h))) { const bits = parseInt(m[1], 16); for (let i = 0; i < 32; i++) if (bits & (2 ** (31 - i))) set.push((parseInt(base, 16) + i + 1).toString(16).toUpperCase().padStart(2, "0")); }
  return set;
}

async function connect() {
  if (!navigator.bluetooth) { alertBox("Este navegador não tem Bluetooth web. Abra no Chrome do Android, com o Bluetooth e a localização ligados, e feche outros apps OBD."); return; }
  try {
    status("Procurando adaptador…", "#f5b400");
    dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    log("Dispositivo: " + (dev.name || "sem nome"));
    dev.addEventListener("gattserverdisconnected", () => { if (!connected && !running) return; running = connected = false; log("Desconectado"); simOn(true); status("Desconectado · simulação", RED); });
    status("Conectando a " + (dev.name || "adaptador") + "…", "#f5b400");
    const gatt = await dev.gatt.connect();
    rx = tx = null;
    for (const s of await gatt.getPrimaryServices()) {
      let cs = []; try { cs = await s.getCharacteristics(); } catch (e) { continue; }
      for (const c of cs) {
        const p = c.properties;
        log(`serviço ${s.uuid} característica ${c.uuid} ${p.notify ? "N" : ""}${p.indicate ? "I" : ""}${p.write ? "W" : ""}${p.writeWithoutResponse ? "w" : ""}`);
        if (!rx && (p.notify || p.indicate)) rx = c;
        if (!tx && (p.write || p.writeWithoutResponse)) tx = c;
      }
      if (rx && tx) break;
    }
    if (!rx || !tx) throw new Error("não achei o canal de dados do adaptador");
    await rx.startNotifications(); rx.addEventListener("characteristicvaluechanged", onData);
    simOn(false);
    status("Iniciando o adaptador…", "#f5b400");
    try { await cmd("ATZ", 4000); } catch (e) { log(e.message); }
    for (const c of ["ATE0", "ATL0", "ATS0", "ATH0", "ATAT1", "ATSP6"]) await cmd(c);
    let r = await cmd("0100", 8000);
    if (!bytes(r, "4100")) { await cmd("ATSP0"); r = await cmd("0100", 10000); if (!bytes(r, "4100")) throw new Error("o carro não respondeu (chave em ON?)"); }
    let sup = supportedFrom(r, "00");
    if (sup.includes("20")) sup = sup.concat(supportedFrom(await cmd("0120", 4000), "20"));
    if (sup.includes("40")) sup = sup.concat(supportedFrom(await cmd("0140", 4000), "40"));
    if (sup.includes("60")) sup = sup.concat(supportedFrom(await cmd("0160", 4000), "60"));
    supported = [...new Set(sup)].filter((p) => !["20", "40", "60", "80"].includes(p)).sort();
    log("Dados suportados: " + supported.join(" "));
    for (const k in values) delete values[k];
    Object.assign(tcm, { gear: null, fails: 0 });
    Object.assign(data, { rpm: 0, spd: 0, thr: 0, load: 0, ect: null, adv: null, iat: null, volt: null });
    connected = true; if (view === "dados") drawCards();
    status("Conectado · " + (dev.name || "adaptador"), "#4cc38a");
    keepAwake(); running = true; loop();
  } catch (e) {
    log("Erro: " + e.message);
    if (e.name === "NotFoundError") { status("Nenhum adaptador escolhido", "#f5b400"); return; }
    try { dev?.gatt?.disconnect(); } catch (x) {}
    simOn(true); status("Falhou: " + e.message, RED);
  }
}

const FAST = ["0C", "0D", "11", "0C", "04"], SLOW = ["05", "0E", "0F", "42", "01"];
async function loop() {
  let n = 0, m = 0, errs = 0;
  while (running) {
    if (view === "diag" || kiaBusy) { await new Promise((r) => setTimeout(r, 300)); continue; }
    let pid;
    if (view === "dados") pid = supported[m++ % supported.length];
    else pid = n % 6 === 5 ? SLOW[(n / 6 | 0) % SLOW.length] : FAST[n % FAST.length];
    n++;
    if (n % 10 === 0 && tcm.fails < 3) { await readTcm(); continue; }
    if (!pid) { await new Promise((r) => setTimeout(r, 500)); continue; }
    try {
      const b = bytes(await cmd("01" + pid), "41" + pid);
      if (b) { store(pid, b); errs = 0; }
    } catch (e) {
      if (++errs > 5) { status("Sem resposta do carro", RED); await new Promise((r) => setTimeout(r, 1000)); }
    }
  }
}

/* ---------- diagnóstico ---------- */
const DTC = {
  P0011: "Comando de válvulas (admissão) adiantado demais", P0016: "Posição do virabrequim e do comando não batem", P0030: "Aquecedor da sonda lambda 1: circuito",
  P0036: "Aquecedor da sonda lambda 2: circuito", P0101: "Sensor de fluxo de ar: fora da faixa", P0102: "Sensor de fluxo de ar: sinal baixo", P0103: "Sensor de fluxo de ar: sinal alto",
  P0106: "Sensor MAP: fora da faixa", P0107: "Sensor MAP: sinal baixo", P0108: "Sensor MAP: sinal alto", P0112: "Sensor de temp. de admissão: sinal baixo", P0113: "Sensor de temp. de admissão: sinal alto",
  P0115: "Sensor de temp. do motor: circuito", P0116: "Sensor de temp. do motor: fora da faixa", P0117: "Sensor de temp. do motor: sinal baixo", P0118: "Sensor de temp. do motor: sinal alto",
  P0121: "Sensor do acelerador (TPS): fora da faixa", P0122: "Sensor do acelerador (TPS): sinal baixo", P0123: "Sensor do acelerador (TPS): sinal alto",
  P0125: "Motor demora a chegar na temperatura", P0128: "Termostato: motor abaixo da temperatura", P0130: "Sonda lambda 1: circuito", P0131: "Sonda lambda 1: tensão baixa",
  P0132: "Sonda lambda 1: tensão alta", P0133: "Sonda lambda 1: resposta lenta", P0134: "Sonda lambda 1: sem atividade", P0135: "Aquecedor da sonda lambda 1",
  P0136: "Sonda lambda 2: circuito", P0137: "Sonda lambda 2: tensão baixa", P0138: "Sonda lambda 2: tensão alta", P0141: "Aquecedor da sonda lambda 2",
  P0171: "Mistura pobre (falta combustível ou entrada falsa de ar)", P0172: "Mistura rica (excesso de combustível)", P0300: "Falha de ignição em vários cilindros",
  P0301: "Falha de ignição no cilindro 1", P0302: "Falha de ignição no cilindro 2", P0303: "Falha de ignição no cilindro 3", P0304: "Falha de ignição no cilindro 4",
  P0325: "Sensor de detonação: circuito", P0335: "Sensor de rotação (virabrequim): circuito", P0340: "Sensor de fase (comando): circuito", P0350: "Bobina de ignição: circuito",
  P0400: "Recirculação de gases (EGR): fluxo", P0420: "Catalisador com eficiência baixa", P0440: "Sistema de evaporação (cânister): falha", P0441: "Purga do cânister: fluxo incorreto",
  P0442: "Vazamento pequeno no sistema de evaporação (tampa do tanque?)", P0443: "Válvula de purga do cânister: circuito", P0455: "Vazamento grande no sistema de evaporação",
  P0456: "Vazamento muito pequeno no sistema de evaporação", P0500: "Sensor de velocidade", P0505: "Controle de marcha lenta", P0506: "Marcha lenta abaixo do esperado",
  P0507: "Marcha lenta acima do esperado", P0560: "Tensão do sistema", P0562: "Tensão do sistema baixa", P0563: "Tensão do sistema alta", P0600: "Comunicação interna do módulo",
  P0700: "Câmbio automático com falha (ler o módulo do câmbio)", P0705: "Sensor de posição da alavanca do câmbio", P0715: "Sensor de rotação de entrada do câmbio",
  P0720: "Sensor de rotação de saída do câmbio", P0741: "Embreagem do conversor de torque", U0001: "Rede CAN com falha", U0100: "Sem comunicação com o módulo do motor", U0101: "Sem comunicação com o módulo do câmbio"
};
function decodeDtc(h4) { const a = parseInt(h4.slice(0, 2), 16); return "PCBU"[a >> 6] + ((a >> 4) & 3) + h4.slice(1); }
function parseDtcs(raw, svc) {
  const lines = raw.toUpperCase().split(/[\r\n]+/).map((l) => l.replace(/\s/g, "")).filter(Boolean);
  const msgs = []; let cur = null;
  for (const l of lines) {
    if (/^[0-9A-F]{3}$/.test(l)) { cur = { len: parseInt(l, 16), hex: "" }; msgs.push(cur); continue; }
    const m = l.match(/^[0-9A-F]:([0-9A-F]+)$/); if (m && cur) { cur.hex += m[1]; continue; }
    if (/^[0-9A-F]+$/.test(l)) { cur = null; msgs.push({ hex: l }); }
  }
  const out = [];
  for (const msg of msgs) {
    const h = msg.len ? msg.hex.slice(0, msg.len * 2) : msg.hex;
    if (!h.startsWith(svc)) continue;
    const n = parseInt(h.substr(2, 2), 16), body = h.slice(4);
    for (let i = 0; i < n; i++) { const c = body.substr(i * 4, 4); if (c.length === 4 && c !== "0000") out.push(decodeDtc(c)); }
  }
  return [...new Set(out)];
}
function dtcHtml(codes, title) {
  if (!codes.length) return `<h2>${title}</h2><p class="mute">Nenhum.</p>`;
  return `<h2>${title}</h2>` + codes.map((c) => `<div class="dtc"><b>${esc(c)}</b><div>${esc(DTC[c] || "Código sem descrição aqui.")} <a href="https://www.google.com/search?q=${encodeURIComponent(c + " Kia Sportage")}" target="_blank" rel="noopener">Pesquisar</a></div></div>`).join("");
}
function needConn() { if (connected) return false; $("mil").textContent = "Conecte ao carro primeiro (botão Conectar)."; return true; }
// Para o diagnóstico, pergunta a todos os módulos (motor e câmbio) e volta ao normal no fim.
async function readDtcs() {
  if (needConn()) return;
  $("mil").textContent = "Lendo…"; $("dtcs").innerHTML = "";
  try {
    const b = bytes(await cmd("0101", 4000), "4101");
    if (b) { data.mil = !!(b[0] & 128); data.dtcN = b[0] & 127; $("mil").innerHTML = `Luz de injeção: <b>${data.mil ? "acesa" : "apagada"}</b> · <b>${data.dtcN}</b> código(s) confirmados no motor.`; }
    const stored = parseDtcs(await cmd("03", 6000), "43");
    const pend = parseDtcs(await cmd("07", 6000), "47");
    let perm = []; try { perm = parseDtcs(await cmd("0A", 6000), "4A"); } catch (e) {}
    $("dtcs").innerHTML = dtcHtml(stored, "Códigos confirmados") + dtcHtml(pend, "Códigos pendentes (ainda em observação)") + (perm.length ? dtcHtml(perm, "Códigos permanentes (somem sozinhos quando o carro confirma o reparo)") : "");
  } catch (e) { $("mil").textContent = "Falhou: " + e.message; }
}
async function readFreeze() {
  if (needConn()) return;
  $("ff").innerHTML = "<p class='mute'>Lendo…</p>";
  try {
    const t = bytes(await cmd("020200", 4000), "420200");
    if (!t || (t[0] === 0 && t[1] === 0)) { $("ff").innerHTML = "<h2>Dados do momento da falha</h2><p class='mute'>Não há dados guardados.</p>"; return; }
    const code = decodeDtc(t[0].toString(16).padStart(2, "0").toUpperCase() + t[1].toString(16).padStart(2, "0").toUpperCase());
    const rows = [];
    for (const pid of ["04", "05", "06", "07", "0B", "0C", "0D", "0E", "0F", "11", "03"]) {
      if (!supported.includes(pid)) continue;
      const b = bytes(await cmd("02" + pid + "00", 3000), "42" + pid + "00");
      if (b) rows.push(`<div class="card"><div class="k">${esc(PIDS[pid].n)}</div><div class="x${typeof PIDS[pid].f(b) === "string" ? " t" : ""}">${esc(fmt(pid, PIDS[pid].f(b)))} <span>${esc(PIDS[pid].u)}</span></div></div>`);
    }
    $("ff").innerHTML = `<h2>Dados do momento da falha ${esc(code)}</h2><div class="cards">${rows.join("") || "<p class='mute'>O carro não enviou os valores.</p>"}</div>`;
  } catch (e) { $("ff").innerHTML = "<p class='mute'>Falhou: " + esc(e.message) + "</p>"; }
}
async function clearDtcs() {
  $("conf").close();
  $("mil").textContent = "Apagando…";
  try {
    const r = await cmd("04", 8000);
    $("mil").textContent = hexOf(r).includes("44") ? "Códigos apagados. Ligue o motor e leia de novo para confirmar." : "O carro não confirmou. Desligue o motor, deixe a chave em ON e tente de novo.";
    $("dtcs").innerHTML = ""; $("ff").innerHTML = "";
  } catch (e) { $("mil").textContent = "Falhou: " + e.message; }
}
$("readDtc").addEventListener("click", readDtcs);
$("readFF").addEventListener("click", readFreeze);

/* ---------- teste de dados próprios da Kia (só leitura) ---------- */
// Módulos: [pedido, resposta, nome]. Serviços 21 (KWP, "local ID") e 22 (UDS, "DID") são apenas leitura.
const MODULES = [["7E0", "7E8", "Motor"], ["7E1", "7E9", "Câmbio"], ["7C6", "7CE", "Painel de instrumentos"], ["7A0", "7A8", "Carroceria"], ["7D1", "7D9", "ABS"]];
const KIA_CMDS = ["2101", "2102", "2103", "2104", "2105", "2106", "2107", "2108", "2110", "2111", "2120", "2130",
  "22B001", "22B002", "22B003", "22B004", "22B005", "22B006", "22B007", "22B008", "22B009", "22B00A", "22B00B", "22B00C",
  "220100", "220101", "220102", "220103", "22F190", "22F18C"];
let kiaOut = [], kiaBusy = false;
async function kiaTest() {
  if (needConn()) return;
  const wasView = view; kiaOut = [];
  $("kia").textContent = "Preparando…";
  const btn = $("kiaTest"); btn.disabled = true; kiaBusy = true;
  try {
    for (const [tx, rx, name] of MODULES) {
      await cmd("ATSH" + tx); let filt = true;
      try { const r = await cmd("ATCRA" + rx); filt = !/\?/.test(r); } catch (e) { filt = false; }
      let found = 0;
      for (let i = 0; i < KIA_CMDS.length; i++) {
        const c = KIA_CMDS[i];
        $("kia").textContent = `${name}: ${i + 1} de ${KIA_CMDS.length}…`;
        let r = ""; try { r = await cmd(c, 3000); } catch (e) { continue; }
        const h = hexOf(r), pos = (c.startsWith("21") ? "61" : "62") + c.slice(2);
        if (h.includes(pos)) { found++; kiaOut.push(`${name} ${tx} ${c}: ${r.replace(/\s+/g, " ").trim()}`); }
        else if (/^7F/.test(h) || h.includes("7F" + c.slice(0, 2))) { /* recusado: não existe */ }
      }
      kiaOut.push(`${name} ${tx}: ${found} resposta(s)${filt ? "" : " (filtro não aceito)"}`);
    }
  } catch (e) { kiaOut.push("Erro: " + e.message); }
  try { await cmd("ATCRA"); await cmd("ATSH7DF"); } catch (e) {}
  btn.disabled = false; kiaBusy = false;
  const pre = document.createElement("pre"); pre.textContent = kiaOut.join("\n") || "Nenhum módulo respondeu.";
  $("kia").textContent = "Pronto. Toque em Copiar resultado e me mande na conversa.";
  $("kia").appendChild(pre);
}
$("kiaTest").addEventListener("click", kiaTest);

// Amostras do câmbio e do motor em cada situação, para comparar byte a byte.
const CAP = [["7E1", "7E9", "Câmbio", ["2101", "2110"]], ["7E0", "7E8", "Motor", ["2101", "2102", "2103", "2104", "2105"]]];
let capOut = [];
const cleanHex = (raw) => raw.toUpperCase().split(/[\r\n]+/).map((l) => l.replace(/\s/g, "")).filter((l) => /^[0-9A-F:]+$/.test(l) && !/^[0-9A-F]{3}$/.test(l)).map((l) => l.replace(/^[0-9A-F]:/, "")).join("");
async function capture() {
  if (needConn()) return;
  const label = $("capLabel").value, btn = $("capGo");
  btn.disabled = true; kiaBusy = true; $("cap").textContent = "Capturando " + label + "…";
  const t = new Date().toLocaleTimeString();
  try {
    for (const p of ["0C", "0D"]) { const b = bytes(await cmd("01" + p), "41" + p); if (b) store(p, b); }
    for (const [tx, rx, name, cmds] of CAP) {
      await cmd("ATSH" + tx); try { await cmd("ATCRA" + rx); } catch (e) {}
      for (const c of cmds) { let r = ""; try { r = await cmd(c, 3000); } catch (e) { r = "sem resposta"; } capOut.push(`[${label}] ${t} ${name} ${c}: ${cleanHex(r) || r.trim()}`); }
    }
    capOut.push(`[${label}] rpm ${Math.round(data.rpm)} km/h ${Math.round(data.spd)}`);
  } catch (e) { capOut.push("Erro: " + e.message); }
  try { await cmd("ATCRA"); await cmd("ATSH7DF"); } catch (e) {}
  btn.disabled = false; kiaBusy = false;
  const n = new Set(capOut.map((l) => l.match(/^\[(.*?)\]/)?.[1]).filter(Boolean)).size;
  $("cap").textContent = `${n} situação(ões) capturada(s). Última: ${label}.`;
  const sel = $("capLabel"); if (sel.selectedIndex < sel.options.length - 1) sel.selectedIndex++;
}
$("capGo").addEventListener("click", capture);

/* ---------- escuta da rede CAN (só leitura) ---------- */
const caps = {}; // situação -> { id -> { n, vals: Map(payload -> vezes) } }
const BASE = "Tudo desligado (base)";
async function listen() {
  if (needConn()) return;
  const label = $("canLabel").value, btn = $("canGo");
  btn.disabled = true; kiaBusy = true;
  const ids = {}; let lines = 0, full = 0;
  $("canInfo").textContent = `Escutando “${label}” por 6 segundos…`;
  try {
    for (const c of ["ATCSM1", "ATH1", "ATS0", "ATD0", "ATCAF0", "ATAL"]) { try { await cmd(c); } catch (e) {} }
    await monitor(6000, (l) => {
      const L = l.toUpperCase().replace(/\s/g, "");
      if (/BUFFER|FULL/.test(L)) { full++; return; }
      if (!/^[0-9A-F]{3}([0-9A-F]{2}){1,8}$/.test(L)) return;
      lines++;
      const id = L.slice(0, 3), pay = L.slice(3);
      const o = ids[id] || (ids[id] = { n: 0, vals: new Map() });
      o.n++; o.vals.set(pay, (o.vals.get(pay) || 0) + 1);
    });
  } catch (e) { log("Escuta: " + e.message); }
  for (const c of ["ATCAF1", "ATH0", "ATCSM1"]) { try { await cmd(c); } catch (e) {} }
  btn.disabled = false; kiaBusy = false;
  caps[label] = ids;
  const nIds = Object.keys(ids).length;
  $("canInfo").textContent = nIds ? `“${label}”: ${lines} mensagens de ${nIds} endereços${full ? ` (o adaptador encheu ${full} vez(es), normal)` : ""}.` : `“${label}”: nada chegou. Esta tomada pode não mostrar o tráfego da rede, ou o adaptador não aceita escuta.`;
  const sel = $("canLabel"); if (sel.selectedIndex < sel.options.length - 1) sel.selectedIndex++;
  analyze();
}
// Compara cada situação com a base: aponta bytes que mudaram de valor e endereços novos.
function analyze() {
  const base = caps[BASE], out = [];
  for (const label of Object.keys(caps)) {
    if (label === BASE || !base) continue;
    const s = caps[label], hits = [];
    for (const id of Object.keys(s).sort()) {
      if (!base[id]) { hits.push(`endereço ${id} só aparece aqui`); continue; }
      const bv = [...base[id].vals.keys()], sv = [...s[id].vals.keys()];
      const len = Math.max(...bv.map((p) => p.length), ...sv.map((p) => p.length)) / 2;
      for (let i = 0; i < len; i++) {
        const b = new Set(bv.map((p) => p.substr(i * 2, 2))), v = new Set(sv.map((p) => p.substr(i * 2, 2)));
        if (b.size > 4) continue; // byte que muda sozinho (contador ou sensor)
        const novos = [...v].filter((x) => x && !b.has(x));
        if (novos.length) hits.push(`endereço ${id}, byte ${i}: ${[...b].join("/")} → ${novos.join("/")}`);
      }
    }
    out.push(`<h2>${esc(label)}</h2>` + (hits.length ? `<ul>${hits.slice(0, 12).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : "<p class='mute'>Nada diferente da base.</p>"));
  }
  $("canRes").innerHTML = base ? out.join("") : (Object.keys(caps).length ? "<p class='mute'>Falta escutar a situação base (tudo desligado) para comparar.</p>" : "");
}
function canText() {
  const lines = [];
  for (const [label, ids] of Object.entries(caps)) {
    lines.push(`## ${label}`);
    for (const id of Object.keys(ids).sort()) {
      const vals = [...ids[id].vals.entries()].sort((a, b) => b[1] - a[1]);
      lines.push(`${id} n=${ids[id].n} v=${vals.length}: ` + vals.slice(0, 6).map(([p, n]) => `${p}x${n}`).join(" ") + (vals.length > 6 ? " …" : ""));
    }
  }
  return lines.join("\n");
}
$("canGo").addEventListener("click", listen);
$("canCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(canText()); $("canCopy").textContent = "Copiado"; } catch (e) { $("canCopy").textContent = "Não deu copiar"; } });
$("capCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(capOut.join("\n")); $("capCopy").textContent = "Copiado"; } catch (e) { $("capCopy").textContent = "Não deu copiar"; } });
$("kiaCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(kiaOut.join("\n")); $("kiaCopy").textContent = "Copiado"; } catch (e) { $("kiaCopy").textContent = "Não deu, use o registro"; } });
$("clearDtc").addEventListener("click", () => { if (!needConn()) $("conf").showModal(); });
$("confNo").addEventListener("click", () => $("conf").close());
$("confYes").addEventListener("click", clearDtcs);

/* ---------- tela e botões ---------- */
async function keepAwake() { try { await navigator.wakeLock?.request("screen"); } catch (e) {} }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && running) keepAwake(); });
function alertBox(t) { $("log").textContent = t; $("logd").showModal(); }
function disconnect() { running = connected = false; try { dev?.gatt?.disconnect(); } catch (e) {} simOn(true); if (view === "dados") drawCards(); }
$("conn").addEventListener("click", () => (simTimer ? connect() : disconnect()));
$("full").addEventListener("click", async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); await screen.orientation?.lock?.("landscape"); } } catch (e) {} });
$("logb").addEventListener("click", () => { $("log").textContent = logLines.join("\n") || "Nada ainda."; $("logd").showModal(); });
$("logc").addEventListener("click", () => $("logd").close());
$("logcopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(logLines.join("\n")); } catch (e) {} });

// Para testes: expõe os decodificadores.
window.__obd = { parseDtcs, bytes, supportedFrom, decodeDtc, caps, analyze, canText };
}
