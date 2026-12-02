"use client";

import { useRef } from "react";

import { TOOLS } from "./content";
import { Tracer } from "./frame";
import { gsap, TRACK, useGSAP } from "./lib/gsap";
import { DESKTOP_QUERY, PHONE_QUERY, seeded } from "./lib/math";

/* Mini charts read their reveal amount from --r (0..1) on the column. */
const grow = (origin: string): React.CSSProperties => ({ transformOrigin: origin, transform: "scaleX(var(--r,0))" });

function ArchitectureMini() {
  return (
    <svg viewBox="0 0 160 120">
      <g stroke="#9DA2B3" strokeWidth=".8" fill="none">
        <path className="draw" style={{ "--len": 60 } as React.CSSProperties} d="M40 30 V58 H80 V86" />
        <path className="draw" style={{ "--len": 60 } as React.CSSProperties} d="M120 30 V58 H80" />
        <path className="draw" style={{ "--len": 40 } as React.CSSProperties} d="M80 86 H120 V100" />
      </g>
      <g fill="#0B1014">
        <rect x="28" y="20" width="24" height="12" />
        <rect x="108" y="20" width="24" height="12" />
        <rect x="68" y="80" width="24" height="12" />
        <rect x="108" y="96" width="24" height="10" />
      </g>
      <rect x="68" y="52" width="24" height="12" fill="#2C63FF" />
      <text x="28" y="15">Page</text>
      <text x="108" y="15">Page</text>
      <text x="96" y="62">API</text>
      <text x="40" y="90">Service</text>
      <text x="108" y="116">DB</text>
    </svg>
  );
}

function ExplainMini() {
  return (
    <svg viewBox="0 0 160 120">
      <rect x="10" y="12" width="110" height="18" fill="#fff" stroke="#E3E5EC" />
      <text x="16" y="24">Why does auth.ts exist?</text>
      <g fill="#0B1014">
        {[110, 96, 104, 60].map((w, i) => (
          <rect key={i} x="40" y={40 + i * 10} width={w} height="4" style={grow("40px 0")} />
        ))}
      </g>
      <rect x="40" y="84" width="74" height="16" fill="#2C63FF" />
      <text x="45" y="94" style={{ fill: "#fff" }}>
        Cites 3 files
      </text>
    </svg>
  );
}

function ChangesMini() {
  const bars = [
    [16, 70, 30],
    [34, 62, 38],
    [52, 74, 26],
    [88, 66, 34],
    [106, 80, 20],
    [124, 72, 28],
  ];
  return (
    <svg viewBox="0 0 160 120">
      <line x1="12" y1="78" x2="150" y2="78" stroke="#9DA2B3" strokeDasharray="2 2" strokeWidth=".7" />
      <text x="12" y="112">Lines changed per file</text>
      <defs>
        <pattern id="vl-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1.4" height="3" fill="#2C63FF" />
        </pattern>
      </defs>
      <g style={{ transformOrigin: "0 100px", transform: "scaleY(var(--r,0))" }}>
        {bars.map(([x, y, h]) => (
          <rect key={x} x={x} y={y} width="12" height={h} fill="#0B1014" />
        ))}
        <rect x="70" y="26" width="12" height="74" fill="url(#vl-hatch)" stroke="#2C63FF" strokeWidth=".8" />
      </g>
      <text x="62" y="20" style={{ fill: "#2C63FF" }}>
        auth.ts · +74
      </text>
    </svg>
  );
}

const HEAT_ROWS = ["HTML", "CSS", "JS", "API", "SQL", "Auth"];
const HEAT = (() => {
  const rand = seeded(3);
  return HEAT_ROWS.map((_, y) =>
    Array.from({ length: 9 }, (_, x) => {
      const v = rand();
      if (y >= 3 && x >= 6 && v > 0.35) return "#2C63FF";
      return v > 0.66 ? "#40424D" : v > 0.33 ? "#BCBFCC" : "#E3E5EC";
    }),
  );
})();

/** Weeks fill in left to right as the column reveals (opacity steps on --r). */
function LearningMini() {
  return (
    <svg viewBox="0 0 160 120">
      {HEAT_ROWS.map((name, y) => (
        <g key={name}>
          <text x="6" y={22 + y * 15}>
            {name}
          </text>
          {HEAT[y].map((fill, x) => (
            <rect
              key={x}
              x={40 + x * 12}
              y={14 + y * 15}
              width="10"
              height="10"
              fill={fill}
              style={{ opacity: `clamp(.15, (var(--r,0) - ${(x / 9).toFixed(3)}) * 1000, 1)` }}
            />
          ))}
        </g>
      ))}
      <text x="40" y="112">
        Weeks 1–9
      </text>
      <text x="118" y="112" style={{ fill: "#2C63FF" }}>
        Live
      </text>
    </svg>
  );
}

const COLUMNS = [
  { title: "Architecture", body: "Pages, routes, services and tables as one clickable map.", Mini: ArchitectureMini },
  { title: "Explanations", body: "Answers grounded in your files, not a generic tutorial.", Mini: ExplainMini },
  { title: "Changes", body: "Each AI edit as a diff with its reason attached.", Mini: ChangesMini },
  { title: "Learning", body: "Concepts you touched, by week, so progress is visible.", Mini: LearningMini },
];

/** Pinned chapter whose four columns reveal one after another (opacity .18 → 1, charts draw in). */
export function Features() {
  const trackRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const cols = gsap.utils.toArray<HTMLElement>(".col");
      const mm = gsap.matchMedia();
      mm.add(DESKTOP_QUERY, () => {
        const tl = gsap.timeline({ defaults: { ease: "sine.inOut", duration: 0.2 }, scrollTrigger: { trigger: trackRef.current, ...TRACK, scrub: true } });
        cols.forEach((c, i) => tl.fromTo(c, { "--r": 0 }, { "--r": 1 }, 0.08 + i * 0.17));
        tl.to({}, { duration: 0.01 }, 1); // pad the timeline to the full track
      });
      mm.add(PHONE_QUERY, () => gsap.set(cols, { "--r": 1 }));
      return () => mm.revert();
    },
    { scope: trackRef },
  );

  return (
    <section className="chapter" id="features" data-nav-theme="light" data-rail>
      <div ref={trackRef} className="track" data-track="features">
        <div className="pin wrap">
          <div className="head">
            <div className="left">
              <p className="eyebrow">The map</p>
              <h2 className="claim">Architecture, answers, changes and skills, tied to your code.</h2>
            </div>
            <p className="deck">Vilopran reads the stack you already use. It changes none of it.</p>
          </div>
          <div className="tools">
            {TOOLS.map((t) => (
              <span key={t}>{t}</span>
            ))}
            <p className="eyebrow">Plus most JS and TS projects</p>
          </div>
          <div className="cols">
            {COLUMNS.map(({ title, body, Mini }) => (
              <article key={title} className="col">
                <h3>{title}</h3>
                <p>{body}</p>
                <div className="mini">
                  <Mini />
                </div>
              </article>
            ))}
          </div>
          <Tracer side="right" />
        </div>
      </div>
    </section>
  );
}
