"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

/* ===== Job tracker charts: plain SVG, no extra packages =====
   Put this file at: app/components/Charts.js  (next to page.js) */

const TZ = "Asia/Kolkata";
const STATUSES = ["Applied", "Interview", "Offer", "Rejected"];
const RANGES = [7, 14, 30, 90];

const SHORT = { day: "numeric", month: "short" };
const LONG = { weekday: "short", day: "numeric", month: "short", year: "numeric" };

// ---------- helpers ----------

// Today's date in IST as YYYY-MM-DD (same timezone the tracker saves dates in)
const todayIST = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ });

const addDays = (key, n) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const fmt = (key, opts) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    ...opts,
  });

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const pct = (v, t) => (t ? Math.round((v / t) * 100) : 0);

// Round the top of an axis up so the gridlines land on whole numbers
function niceScale(max) {
  if (max <= 4) return { top: 4, ticks: [0, 1, 2, 3, 4] };
  const step = Math.ceil(max / 4);
  return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((i) => i * step) };
}

// Measure the width of a container so SVG text stays readable on phones
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.floor(el.clientWidth));
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// Monochrome fills. "Rejected" uses a hatch pattern, matching the cross mark in the list.
const fillFor = (status, patId) =>
  status === "Rejected" ? `url(#${patId})` : `var(--jt-c-${status.toLowerCase()})`;

const useHatchId = () => `hatch${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

function Hatch({ id }) {
  return (
    <defs>
      <pattern
        id={id}
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="6" height="6" style={{ fill: "var(--jt-c-rejected)" }} />
        <rect width="2" height="6" style={{ fill: "var(--jt-muted)" }} />
      </pattern>
    </defs>
  );
}

function ChartCard({ title, readout, wide, children }) {
  return (
    <div className={`jt-chart${wide ? " jt-chart-wide" : ""}`}>
      <div className="jt-chart-head">
        <h3 className="jt-chart-title">{title}</h3>
        <span className="jt-chart-readout" aria-live="polite">
          {readout}
        </span>
      </div>
      {children}
    </div>
  );
}

function Grid({ ticks, y, m, w }) {
  return ticks.map((t) => (
    <g key={t}>
      <line x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} className="jt-grid" />
      <text x={m.l - 6} y={y(t) + 3.5} textAnchor="end" className="jt-axis">
        {t}
      </text>
    </g>
  ));
}

// ---------- 1. Daily applications (bar chart) ----------

function DailyBars({ series, range }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState(null);

  const sum = series.reduce((a, d) => a + d.value, 0);
  const avg = sum / series.length;
  const { top, ticks } = niceScale(Math.max(...series.map((d) => d.value)));

  const H = 250;
  const m = { l: 30, r: 8, t: 14, b: 30 };
  const iw = Math.max(0, w - m.l - m.r);
  const ih = H - m.t - m.b;
  const n = series.length;
  const band = iw / n;
  const bw = Math.max(2, Math.min(band * 0.66, 36));
  const y = (v) => m.t + ih - (v / top) * ih;
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 54))));
  const h = hover != null ? series[hover] : null;

  const readout = h
    ? `${fmt(h.key, LONG)} · ${plural(h.value, "application")}`
    : `${sum} in the last ${range} days · avg ${avg.toFixed(1)} / day`;

  return (
    <ChartCard title="Applications per day" readout={readout} wide>
      <div ref={ref} className="jt-chart-body">
        {w > 0 && (
          <svg
            width={w}
            height={H}
            role="img"
            aria-label={`Bar chart of daily applications over the last ${range} days`}
            onPointerLeave={() => setHover(null)}
          >
            <Grid ticks={ticks} y={y} m={m} w={w} />
            {series.map((d, i) => {
              const x = m.l + i * band + (band - bw) / 2;
              const bh = (d.value / top) * ih;
              return (
                <g key={d.key}>
                  <rect
                    x={x}
                    y={m.t + ih - bh}
                    width={bw}
                    height={bh}
                    rx="2"
                    style={{
                      fill: "var(--jt-fg)",
                      opacity: hover == null || hover === i ? 1 : 0.35,
                    }}
                  />
                  <rect
                    x={m.l + i * band}
                    y={m.t}
                    width={band}
                    height={ih}
                    fill="transparent"
                    onPointerEnter={() => setHover(i)}
                    onPointerDown={() => setHover(i)}
                  />
                  {i % every === 0 && (
                    <text
                      x={m.l + i * band + band / 2}
                      y={H - 10}
                      textAnchor="middle"
                      className="jt-axis"
                    >
                      {fmt(d.key, SHORT)}
                    </text>
                  )}
                </g>
              );
            })}
            {avg > 0 && (
              <g pointerEvents="none">
                <line
                  x1={m.l}
                  x2={w - m.r}
                  y1={y(avg)}
                  y2={y(avg)}
                  className="jt-avg-line"
                />
                <text x={w - m.r} y={y(avg) - 5} textAnchor="end" className="jt-axis">
                  avg {avg.toFixed(1)}
                </text>
              </g>
            )}
          </svg>
        )}
      </div>
    </ChartCard>
  );
}

// ---------- 2. Running total (line / area chart) ----------

function TotalLine({ series, range }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState(null);

  const last = series[series.length - 1].value;
  const first = series[0].value;
  const { top, ticks } = niceScale(Math.max(...series.map((d) => d.value)));

  const H = 230;
  const m = { l: 30, r: 12, t: 14, b: 30 };
  const iw = Math.max(0, w - m.l - m.r);
  const ih = H - m.t - m.b;
  const n = series.length;
  const x = (i) => m.l + (i / (n - 1)) * iw;
  const y = (v) => m.t + ih - (v / top) * ih;
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 70))));

  const line = series.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join(" ");
  const area = `${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const h2 = hover != null ? series[hover] : null;

  const readout = h2
    ? `${fmt(h2.key, LONG)} · ${h2.value} total`
    : `${last} total · +${last - first} in ${range} days`;

  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <ChartCard title="Total applications over time" readout={readout}>
      <div ref={ref} className="jt-chart-body">
        {w > 0 && (
          <svg
            width={w}
            height={H}
            role="img"
            aria-label={`Line chart of total applications over the last ${range} days`}
          >
            <Grid ticks={ticks} y={y} m={m} w={w} />
            <path d={area} style={{ fill: "var(--jt-soft)" }} />
            <path d={line} className="jt-line" />
            {series.map(
              (d, i) =>
                i % every === 0 && (
                  <text key={d.key} x={x(i)} y={H - 10} textAnchor="middle" className="jt-axis">
                    {fmt(d.key, SHORT)}
                  </text>
                )
            )}
            {hover != null && (
              <g pointerEvents="none">
                <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} className="jt-avg-line" />
                <circle cx={x(hover)} cy={y(series[hover].value)} r="4.5" className="jt-dot" />
              </g>
            )}
            <rect
              x={m.l}
              y={m.t}
              width={iw}
              height={ih}
              fill="transparent"
              onPointerMove={move}
              onPointerDown={move}
              onPointerLeave={() => setHover(null)}
            />
          </svg>
        )}
      </div>
    </ChartCard>
  );
}

// ---------- 3. Status split (pie / donut chart) ----------

function Donut({ counts, total }) {
  const patId = useHatchId();
  const [active, setActive] = useState(null);

  const R = 70;
  const C = 2 * Math.PI * R;
  const nonZero = STATUSES.filter((s) => counts[s] > 0).length;
  const multi = nonZero > 1;
  let acc = 0;
  const segs = STATUSES.map((s) => {
    const len = total ? (counts[s] / total) * C : 0;
    const seg = { s, v: counts[s], len, off: acc };
    acc += len;
    return seg;
  });

  const centerNum = active ? counts[active] : total;
  const centerLabel = active ? `${active} · ${pct(counts[active], total)}%` : "Total";

  return (
    <ChartCard title="Status split" readout={`${total} applications`}>
      <div className="jt-donut-wrap">
        <svg
          viewBox="0 0 200 200"
          className="jt-donut"
          role="img"
          aria-label="Pie chart of applications by status"
        >
          <Hatch id={patId} />
          <circle
            cx="100"
            cy="100"
            r={R}
            fill="none"
            strokeWidth="28"
            style={{ stroke: "var(--jt-soft)" }}
          />
          {segs
            .filter((sg) => sg.v > 0)
            .map((sg) => (
              <circle
                key={sg.s}
                cx="100"
                cy="100"
                r={R}
                fill="none"
                strokeWidth="28"
                strokeDasharray={`${multi ? Math.max(sg.len - 2, 0) : sg.len} ${C}`}
                strokeDashoffset={-(sg.off + (multi ? 1 : 0))}
                transform="rotate(-90 100 100)"
                style={{
                  stroke: fillFor(sg.s, patId),
                  opacity: active && active !== sg.s ? 0.3 : 1,
                  transition: "opacity 0.15s",
                }}
                onPointerEnter={() => setActive(sg.s)}
                onPointerLeave={() => setActive(null)}
              />
            ))}
          <text x="100" y="104" textAnchor="middle" className="jt-donut-num">
            {centerNum}
          </text>
          <text x="100" y="124" textAnchor="middle" className="jt-donut-label">
            {centerLabel}
          </text>
        </svg>

        <ul className="jt-legend">
          {STATUSES.map((s) => (
            <li
              key={s}
              onPointerEnter={() => setActive(s)}
              onPointerLeave={() => setActive(null)}
              className={active === s ? "jt-legend-active" : ""}
            >
              <i className={`jt-swatch jt-swatch-${s.toLowerCase()}`} />
              <span className="jt-legend-name">{s}</span>
              <span className="jt-legend-val">
                {counts[s]} <small>{pct(counts[s], total)}%</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}

// ---------- 4. Applications by status (bar chart) ----------

function StatusBars({ counts, total }) {
  const [ref, w] = useWidth();
  const patId = useHatchId();
  const [hover, setHover] = useState(null);

  const { top, ticks } = niceScale(Math.max(...STATUSES.map((s) => counts[s])));
  const H = 230;
  const m = { l: 30, r: 8, t: 24, b: 30 };
  const iw = Math.max(0, w - m.l - m.r);
  const ih = H - m.t - m.b;
  const band = iw / STATUSES.length;
  const bw = Math.min(band * 0.56, 64);
  const y = (v) => m.t + ih - (v / top) * ih;

  const readout = hover
    ? `${hover} · ${counts[hover]} (${pct(counts[hover], total)}%)`
    : `${total} applications by status`;

  return (
    <ChartCard title="Applications by status" readout={readout}>
      <div ref={ref} className="jt-chart-body">
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label="Bar chart of applications by status">
            <Hatch id={patId} />
            <Grid ticks={ticks} y={y} m={m} w={w} />
            {STATUSES.map((s, i) => {
              const cx = m.l + i * band + band / 2;
              const bh = (counts[s] / top) * ih;
              return (
                <g
                  key={s}
                  onPointerEnter={() => setHover(s)}
                  onPointerDown={() => setHover(s)}
                  onPointerLeave={() => setHover(null)}
                >
                  <rect x={m.l + i * band} y={m.t} width={band} height={ih} fill="transparent" />
                  <rect
                    x={cx - bw / 2}
                    y={m.t + ih - bh}
                    width={bw}
                    height={bh}
                    rx="2"
                    style={{
                      fill: fillFor(s, patId),
                      opacity: hover && hover !== s ? 0.35 : 1,
                    }}
                  />
                  <text x={cx} y={y(counts[s]) - 7} textAnchor="middle" className="jt-bar-num">
                    {counts[s]}
                  </text>
                  <text x={cx} y={H - 10} textAnchor="middle" className="jt-axis">
                    {s}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </ChartCard>
  );
}

// ---------- 5. Conversion funnel ----------

function Funnel({ counts, total }) {
  const stages = [
    { label: "Applied", value: total, status: "Applied" },
    {
      label: "Reached interview",
      value: counts.Interview + counts.Offer,
      status: "Interview",
    },
    { label: "Offers", value: counts.Offer, status: "Offer" },
  ];

  return (
    <ChartCard title="Conversion funnel" readout="based on current status">
      <div className="jt-funnel">
        {stages.map((st) => (
          <div className="jt-funnel-row" key={st.label}>
            <span className="jt-funnel-label">{st.label}</span>
            <div className="jt-funnel-track">
              <div
                className="jt-funnel-fill"
                style={{
                  width: `${pct(st.value, total)}%`,
                  minWidth: st.value > 0 ? 3 : 0,
                  background: `var(--jt-c-${st.status.toLowerCase()})`,
                }}
              />
            </div>
            <span className="jt-funnel-val">
              {st.value} <small>{pct(st.value, total)}%</small>
            </span>
          </div>
        ))}
        <p className="jt-funnel-note">
          {counts.Rejected} rejected ({pct(counts.Rejected, total)}%) ·{" "}
          {counts.Applied} still waiting ({pct(counts.Applied, total)}%)
        </p>
      </div>
    </ChartCard>
  );
}

// ---------- main export ----------

export default function Charts({ jobs }) {
  const [range, setRange] = useState(14);
  const [open, setOpen] = useState(true);

  const today = todayIST();

  const perDay = useMemo(() => {
    const m = {};
    jobs.forEach((j) => {
      const d = (j.date || "").slice(0, 10);
      if (d) m[d] = (m[d] || 0) + 1;
    });
    return m;
  }, [jobs]);

  const days = useMemo(
    () => Array.from({ length: range }, (_, i) => addDays(today, i - range + 1)),
    [range, today]
  );

  const series = days.map((k) => ({ key: k, value: perDay[k] || 0 }));

  // Running total, including everything applied before the first day shown
  const before = jobs.filter((j) => {
    const d = (j.date || "").slice(0, 10);
    return d && d < days[0];
  }).length;
  let run = before;
  const cumulative = series.map((d) => {
    run += d.value;
    return { key: d.key, value: run };
  });

  const counts = Object.fromEntries(
    STATUSES.map((s) => [s, jobs.filter((j) => j.status === s).length])
  );
  const total = jobs.length;

  // Quick stats
  const todayCount = perDay[today] || 0;
  const last7 = Array.from({ length: 7 }, (_, i) => perDay[addDays(today, -i)] || 0).reduce(
    (a, b) => a + b,
    0
  );
  const rangeSum = series.reduce((a, d) => a + d.value, 0);
  const [bestKey, bestVal] = Object.entries(perDay).reduce(
    (best, e) => (e[1] > best[1] ? e : best),
    ["", 0]
  );
  let streak = 0;
  let k = perDay[today] ? today : addDays(today, -1);
  while (perDay[k]) {
    streak++;
    k = addDays(k, -1);
  }

  const kpis = [
    { label: "Today", value: todayCount, sub: fmt(today, SHORT) },
    { label: "Last 7 days", value: last7, sub: `${(last7 / 7).toFixed(1)} / day` },
    { label: `Avg / day (${range}d)`, value: (rangeSum / range).toFixed(1), sub: `${rangeSum} total` },
    { label: "Best day", value: bestVal, sub: bestKey ? fmt(bestKey, SHORT) : "-" },
    { label: "Streak", value: streak, sub: streak === 1 ? "day in a row" : "days in a row" },
  ];

  return (
    <section className="jt-insights" aria-label="Application insights">
      <div className="jt-insights-head">
        <h2 className="jt-section-title">Insights</h2>
        <div className="jt-insights-controls">
          {open && total > 0 && (
            <div className="jt-seg" role="group" aria-label="Date range">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={range === r ? "jt-seg-active" : ""}
                  aria-pressed={range === r}
                  onClick={() => setRange(r)}
                >
                  {r}D
                </button>
              ))}
            </div>
          )}
          <button type="button" className="jt-link-btn" onClick={() => setOpen(!open)}>
            {open ? "Hide charts" : "Show charts"}
          </button>
        </div>
      </div>

      {open &&
        (total === 0 ? (
          <div className="jt-empty">Add a few applications to see your charts.</div>
        ) : (
          <>
            <div className="jt-kpis">
              {kpis.map((c) => (
                <div className="jt-kpi" key={c.label}>
                  <span className="jt-kpi-label">{c.label}</span>
                  <span className="jt-kpi-num">{c.value}</span>
                  <span className="jt-kpi-sub">{c.sub}</span>
                </div>
              ))}
            </div>

            <div className="jt-chart-grid">
              <DailyBars series={series} range={range} />
              <TotalLine series={cumulative} range={range} />
              <Donut counts={counts} total={total} />
              <StatusBars counts={counts} total={total} />
              <Funnel counts={counts} total={total} />
            </div>
          </>
        ))}
    </section>
  );
}