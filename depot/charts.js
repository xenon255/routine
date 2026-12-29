/* SVG-Diagramme ohne Bibliothek. Alle Texte laufen über textContent oder esc(). */
{
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tip = document.getElementById("tip");
const showTip = (x, y, html) => { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 16 + w > innerWidth ? x - w - 16 : x + 16)) + "px"; tip.style.top = Math.max(8, y - h - 12) + "px"; };
const hideTip = () => { tip.hidden = true; };
const ticks = (lo, hi, n = 4) => { const raw = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].find(k => k * p >= raw) * p, r = [];
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) r.push(Math.abs(v) < s * 1e-6 ? 0 : v); return r; };
const drawers = new WeakMap(), ro = new ResizeObserver(es => es.forEach(e => drawers.get(e.target)?.()));
const mount = (svg, draw) => { drawers.set(svg, draw); ro.observe(svg); draw(); };

// lines: [{name, data, color, dash, area}], start: Tag des ersten Punktes oder times: Zeitpunkte in ms, marks: [{i, label, up}]
function lineChart(svg, { lines, start, times, fmt, axis, marks = [], zero, surface = "var(--bg)", grid = "var(--line)" }) {
  let sel = null, geo;
  const n = lines[0].data.length, short = times && times[n - 1] - times[0] < 9 * 864e5, hours = times && times[n - 1] - times[0] < 2 * 864e5;
  const day = i => times ? new Date(times[i]).toLocaleString("de-DE", short ? { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "short", year: "numeric" }) : new Date((start + i) * 864e5).toLocaleDateString("de-DE", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });
  const draw = () => {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
    let lo = Infinity, hi = -Infinity; for (const l of lines) for (const v of l.data) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (hi - lo < 1e-9) { hi += Math.abs(hi) * .05 || .01; lo -= Math.abs(lo) * .05; } else { const m = (hi - lo) * .06; hi += m; if (lo) lo -= m; }
    const T = ticks(lo, hi), L = 12 + Math.max(...T.map(t => axis(t).length)) * 7.4, R = 10, t = 10, B = 28;
    const X = i => L + (n > 1 ? i / (n - 1) : .5) * (W - L - R), Y = v => t + (hi - v) / (hi - lo) * (H - t - B);
    const step = Math.max(1, Math.floor(n / W)), path = d => { let s = ""; for (let i = 0; i < n; i += step) s += (s ? "L" : "M") + X(i).toFixed(1) + " " + Y(d[i]).toFixed(1); return s + "L" + X(n - 1).toFixed(1) + " " + Y(d[n - 1]).toFixed(1); };
    const k = Math.max(2, Math.min(6, Math.floor(W / 130))), xl = Array.from({ length: Math.min(k, n) }, (_, j) => Math.round(j * (n - 1) / Math.max(1, Math.min(k, n) - 1)));
    const span = i => times ? new Date(times[i]).toLocaleString("de-DE", hours ? { hour: "2-digit", minute: "2-digit" } : times[n - 1] - times[0] > 200 * 864e5 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" }) : new Date((start + i) * 864e5).toLocaleDateString("de-DE", n > 200 ? { timeZone: "UTC", month: "short", year: "2-digit" } : { timeZone: "UTC", day: "numeric", month: "short" });
    geo = { X, Y, L, R, W };
    svg.innerHTML = T.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v === 0 && zero ? "currentColor" : grid}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(axis(v))}</text>`).join("")
      + xl.map((i, j) => `<text x="${X(i)}" y="${H - 6}" text-anchor="${j === 0 ? "start" : j === xl.length - 1 ? "end" : "middle"}">${span(i)}</text>`).join("")
      + lines.map(l => (l.area ? `<path d="${path(l.data)}L${X(n - 1)} ${H - B}L${X(0)} ${H - B}Z" fill="${l.color}" opacity=".12"/>` : "") + `<path d="${path(l.data)}" fill="none" stroke="${l.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join("")
      + marks.map(m => `<path d="M${X(m.i)} ${Y(lines[0].data[m.i])}m-6 ${m.up ? 5 : -5}h12l-6 ${m.up ? -10 : 10}z" fill="${m.up ? "var(--up)" : "var(--down)"}" stroke="${surface}" stroke-width="2"/>`).join("")
      + `<g class="x"></g>`;
    if (sel !== null) cross();
  };
  const cross = () => { svg.querySelector(".x").innerHTML = `<line x1="${geo.X(sel)}" x2="${geo.X(sel)}" y1="10" y2="${svg.clientHeight - 28}" stroke="currentColor" opacity=".5"/>` + lines.map(l => `<circle cx="${geo.X(sel)}" cy="${geo.Y(l.data[sel])}" r="5" fill="${l.color}" stroke="${surface}" stroke-width="2"/>`).join(""); };
  const pick = (i, y) => { sel = Math.max(0, Math.min(n - 1, i)); cross(); const b = svg.getBoundingClientRect(), m = marks.filter(m => m.i === sel);
    showTip(b.left + geo.X(sel), y ?? b.top + 60, `<b>${day(sel)}</b>` + lines.map(l => `${esc(l.name)}: ${fmt(l.data[sel])}`).join("<br>") + m.map(x => `<br>${esc(x.label)}`).join("")); };
  const off = () => { sel = null; hideTip(); const g = svg.querySelector(".x"); if (g) g.innerHTML = ""; };
  svg.onpointermove = svg.onpointerdown = e => { const x = e.clientX - svg.getBoundingClientRect().left; pick(Math.round((x - geo.L) / (geo.W - geo.L - geo.R) * (n - 1)), e.clientY); };
  svg.onpointerleave = svg.onblur = off;
  svg.onkeydown = e => { const s = e.shiftKey ? 30 : 1, k = { ArrowLeft: -s, ArrowRight: s }[e.key]; if (k) { e.preventDefault(); pick((sel ?? n - 1) + k); } };
  mount(svg, draw);
}

// Gruppierte Säulen: groups: [Label], sets: [{name, color, data}]
function columnChart(svg, { groups, sets, fmt, axis }) {
  mount(svg, () => {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
    const hi = Math.max(1, ...sets.flatMap(s => s.data)) * 1.06, T = ticks(0, hi, 3), L = 12 + Math.max(...T.map(t => axis(t).length)) * 7.4, B = 26, t = 8;
    const slot = (W - L) / groups.length, bw = Math.min(24, (slot * .72 - 2) / sets.length), Y = v => t + (hi - v) / hi * (H - t - B);
    svg.innerHTML = T.map(v => `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(axis(v))}</text>`).join("")
      + groups.map((g, i) => { const c = L + slot * (i + .5), x0 = c - (sets.length * bw + (sets.length - 1) * 2) / 2;
        return sets.map((s, j) => { const v = s.data[i], x = x0 + j * (bw + 2), y = Y(v), h = H - B - y, r = Math.min(4, h, bw / 2); return v > 0 ? `<path d="M${x} ${H - B}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z" fill="${s.color}"/>` : ""; }).join("")
          + (slot > 34 || i % 2 === 0 ? `<text x="${c}" y="${H - 6}" text-anchor="middle">${esc(g)}</text>` : "") + `<rect data-i="${i}" x="${c - slot / 2}" y="0" width="${slot}" height="${H}" fill="transparent"/>`; }).join("");
  });
  svg.onpointermove = svg.onpointerdown = e => { const i = e.target.dataset?.i; if (i === undefined) return hideTip(); showTip(e.clientX, e.clientY, `<b>${esc(groups[i])}</b>` + sets.map(s => `${esc(s.name)}: ${fmt(s.data[i])}`).join("<br>")); };
  svg.onpointerleave = hideTip;
}
window.Charts = { esc, lineChart, columnChart, hideTip };
}
