import React, { useEffect, useRef } from 'react';

/* ============================================================================
   MEGA — Robô assistente em SVG animado
   - Olhos e cabeça seguem o ponteiro (mouse/toque) continuamente.
   - Expressões baseadas na folha de stickers aprovada.
   ============================================================================ */

const OUT = '#2b4a8f'; // contorno
const LED = '#4cc9ff'; // cor dos olhos (LED)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const EL = 88; // centro olho esquerdo (x)
const ER = 132; // centro olho direito (x)
const EY = 96; // centro dos olhos (y)

/* ---------------------------- OLHOS ---------------------------- */
const Highlight = ({ x, y, r = 3 }) => <circle cx={x} cy={y} r={r} fill="#e0f7ff" opacity="0.9" />;

const EYES = {
  open: (
    <>
      <ellipse cx={EL} cy={EY} rx="10" ry="12" fill={LED} />
      <ellipse cx={ER} cy={EY} rx="10" ry="12" fill={LED} />
      <Highlight x={EL - 3} y={EY - 4} />
      <Highlight x={ER - 3} y={EY - 4} />
    </>
  ),
  happy: (
    <>
      <path d={`M${EL - 10} ${EY + 4} Q${EL} ${EY - 12} ${EL + 10} ${EY + 4}`} className="mega-stroke-led" />
      <path d={`M${ER - 10} ${EY + 4} Q${ER} ${EY - 12} ${ER + 10} ${EY + 4}`} className="mega-stroke-led" />
    </>
  ),
  joy: (
    <>
      <path d={`M${EL - 8} ${EY - 10} L${EL + 8} ${EY} L${EL - 8} ${EY + 10}`} className="mega-stroke-led" />
      <path d={`M${ER + 8} ${EY - 10} L${ER - 8} ${EY} L${ER + 8} ${EY + 10}`} className="mega-stroke-led" />
    </>
  ),
  closed: (
    <>
      <path d={`M${EL - 10} ${EY - 2} Q${EL} ${EY + 9} ${EL + 10} ${EY - 2}`} className="mega-stroke-led" />
      <path d={`M${ER - 10} ${EY - 2} Q${ER} ${EY + 9} ${ER + 10} ${EY - 2}`} className="mega-stroke-led" />
    </>
  ),
  sad: (
    <>
      <path d={`M${EL - 10} ${EY + 4} Q${EL} ${EY - 8} ${EL + 10} ${EY + 4} Z`} fill={LED} opacity="0.85" />
      <path d={`M${ER - 10} ${EY + 4} Q${ER} ${EY - 8} ${ER + 10} ${EY + 4} Z`} fill={LED} opacity="0.85" />
      <path d={`M${EL - 11} ${EY - 12} L${EL + 9} ${EY - 18}`} className="mega-stroke-led thin" />
      <path d={`M${ER - 9} ${EY - 18} L${ER + 11} ${EY - 12}`} className="mega-stroke-led thin" />
    </>
  ),
  angry: (
    <>
      <path d={`M${EL - 11} ${EY - 4} L${EL + 10} ${EY + 2} L${EL + 8} ${EY + 10} L${EL - 10} ${EY + 8} Z`} fill={LED} />
      <path d={`M${ER + 11} ${EY - 4} L${ER - 10} ${EY + 2} L${ER - 8} ${EY + 10} L${ER + 10} ${EY + 8} Z`} fill={LED} />
      <path d={`M${EL - 13} ${EY - 14} L${EL + 11} ${EY - 6}`} className="mega-stroke-led thin" />
      <path d={`M${ER + 13} ${EY - 14} L${ER - 11} ${EY - 6}`} className="mega-stroke-led thin" />
    </>
  ),
  wow: (
    <>
      <circle cx={EL} cy={EY} r="10" fill="none" stroke={LED} strokeWidth="4" />
      <circle cx={ER} cy={EY} r="10" fill="none" stroke={LED} strokeWidth="4" />
    </>
  ),
  wink: (
    <>
      <ellipse cx={EL} cy={EY} rx="10" ry="12" fill={LED} />
      <Highlight x={EL - 3} y={EY - 4} />
      <path d={`M${ER - 10} ${EY + 4} Q${ER} ${EY - 12} ${ER + 10} ${EY + 4}`} className="mega-stroke-led" />
    </>
  ),
  cool: (
    <>
      <rect x="66" y="82" width="42" height="26" rx="9" fill="#05070d" stroke="#94a3b8" strokeWidth="2" />
      <rect x="112" y="82" width="42" height="26" rx="9" fill="#05070d" stroke="#94a3b8" strokeWidth="2" />
      <path d="M108 90 L112 90" stroke="#94a3b8" strokeWidth="3" />
      <path d="M72 88 L84 88" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
      <path d="M118 88 L130 88" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  glasses: (
    <>
      <ellipse cx={EL} cy={EY} rx="8" ry="10" fill={LED} />
      <ellipse cx={ER} cy={EY} rx="8" ry="10" fill={LED} />
      <circle cx={EL} cy={EY} r="17" fill="none" stroke="#60a5fa" strokeWidth="3.5" />
      <circle cx={ER} cy={EY} r="17" fill="none" stroke="#60a5fa" strokeWidth="3.5" />
      <path d={`M${EL + 17} ${EY} L${ER - 17} ${EY}`} stroke="#60a5fa" strokeWidth="3" />
    </>
  ),
};

/* ---------------------------- BOCAS ---------------------------- */
const MOUTH = {
  smile: <path d="M100 119 Q110 128 120 119" className="mega-stroke-led thin" />,
  bigsmile: <path d="M94 114 Q110 140 126 114 Z" fill={LED} />,
  open: <ellipse cx="110" cy="124" rx="5" ry="6" fill="none" stroke={LED} strokeWidth="3" />,
  flat: <path d="M102 122 L118 122" className="mega-stroke-led thin" />,
  frown: <path d="M101 126 Q110 117 119 126" className="mega-stroke-led thin" />,
  none: null,
};

/* ---------------------------- BRAÇOS ---------------------------- */
const ARMS = {
  down: [
    { d: 'M72 188 Q56 204 60 224', hand: [60, 226] },
    { d: 'M148 188 Q164 204 160 224', hand: [160, 226] },
  ],
  wave: [
    { d: 'M72 188 Q56 204 60 224', hand: [60, 226] },
    { d: 'M148 188 Q182 176 176 134', hand: [176, 128], cls: 'mega-wave' },
  ],
  up: [
    { d: 'M72 186 Q36 170 38 124', hand: [38, 118] },
    { d: 'M148 186 Q184 170 182 124', hand: [182, 118] },
  ],
  thumb: [
    { d: 'M72 188 Q56 204 60 224', hand: [60, 226] },
    { d: 'M148 190 Q176 192 170 160', hand: [170, 154], thumb: true },
  ],
  chin: [
    { d: 'M72 188 Q56 204 60 224', hand: [60, 226] },
    { d: 'M148 190 Q170 188 138 154', hand: [134, 150] },
  ],
  cross: [
    { d: 'M72 190 Q110 212 148 196', hand: [150, 196] },
    { d: 'M148 190 Q110 218 72 200', hand: [70, 200] },
  ],
  cheeks: [
    { d: 'M72 186 Q40 176 56 140', hand: [58, 134] },
    { d: 'M148 186 Q180 176 164 140', hand: [162, 134] },
  ],
  typing: [
    { d: 'M72 190 Q66 212 92 214', hand: [94, 214] },
    { d: 'M148 190 Q154 212 128 214', hand: [126, 214] },
  ],
  reading: [
    { d: 'M72 190 Q64 214 84 222', hand: [84, 224] },
    { d: 'M148 190 Q156 214 136 222', hand: [136, 224] },
  ],
  hug: [
    { d: 'M72 188 Q62 214 96 222', hand: [98, 222] },
    { d: 'M148 188 Q158 214 124 222', hand: [122, 222] },
  ],
};

/* ---------------------------- PROPS ---------------------------- */
const heart = (x, y, s = 1, key) => (
  <path
    key={key}
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M0 6 C-14 -6 -8 -20 0 -10 C8 -20 14 -6 0 6 Z"
    fill="#ef4444"
    stroke="#b91c1c"
    strokeWidth="1.5"
    className="mega-float"
  />
);

const Bubble = ({ x, y, w, h, lines, size = 15 }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={Math.min(18, h / 2)} fill="#2563eb" stroke="#1d4ed8" strokeWidth="2" />
    <path d={`M${x + 14} ${y + h - 2} l-6 12 l16 -10 Z`} fill="#2563eb" />
    {lines.map((t, i) => (
      <text
        key={t}
        x={x + w / 2}
        y={y + h / 2 + size * 0.35 + (i - (lines.length - 1) / 2) * (size + 2)}
        textAnchor="middle"
        fontSize={size}
        fontWeight="800"
        fill="#fff"
        fontFamily="inherit"
      >
        {t}
      </text>
    ))}
  </g>
);

const PROPS = {
  hello: <Bubble x={-28} y={-2} w={66} h={34} lines={['Olá!']} size={18} />,
  bye: <Bubble x={176} y={-2} w={84} h={34} lines={['Até logo!']} size={15} />,
  learn: <Bubble x={178} y={-6} w={80} h={46} lines={['Vamos', 'aprender?']} size={14} />,
  thinking: (
    <text x="-12" y="62" fontSize="60" fontWeight="900" fill="#2563eb" className="mega-float" fontFamily="inherit">
      ?
    </text>
  ),
  idea: (
    <g className="mega-float" transform="translate(14 20)">
      <circle cx="18" cy="18" r="15" fill="#fde047" stroke="#ca8a04" strokeWidth="2" />
      <rect x="12" y="33" width="12" height="8" rx="2" fill="#94a3b8" stroke="#475569" strokeWidth="1.5" />
      <path d="M18 -6 V-14 M2 0 L-6 -6 M34 0 L42 -6 M-4 18 H-12 M40 18 H48" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  love: (
    <g>
      {heart(8, 28, 1.5, 'h1')}
      {heart(214, 24, 1.1, 'h2')}
      {heart(236, 56, 0.8, 'h3')}
      {heart(-6, 66, 0.8, 'h4')}
    </g>
  ),
  alert: (
    <text x="184" y="58" fontSize="52" fontWeight="900" fill="#facc15" stroke="#ca8a04" strokeWidth="2" className="mega-shake" fontFamily="inherit">
      !!
    </text>
  ),
  sleep: (
    <g fontWeight="900" fill="#2563eb" fontFamily="inherit">
      <text x="176" y="62" fontSize="30" className="mega-z z1">Z</text>
      <text x="198" y="40" fontSize="24" className="mega-z z2">Z</text>
      <text x="216" y="20" fontSize="18" className="mega-z z3">Z</text>
    </g>
  ),
  confused: (
    <path
      d="M-4 46 q14 -26 30 -8 t-26 10 t30 -4"
      fill="none"
      stroke="#374151"
      strokeWidth="4"
      strokeLinecap="round"
      className="mega-shake"
    />
  ),
  ok: (
    <g transform="translate(-4 8)">
      <circle cx="26" cy="26" r="22" fill="#22c55e" stroke="#15803d" strokeWidth="2" />
      <path d="M15 27 L23 35 L38 18" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  processing: (
    <g transform="translate(202 36)">
      <g className="mega-spin">
        <circle r="13" fill="none" stroke="#2563eb" strokeWidth="9" strokeDasharray="5 5.2" />
        <circle r="10" fill="#2563eb" />
        <circle r="4" fill="#0b1020" />
      </g>
    </g>
  ),
  party: (
    <g>
      {[
        [-6, 20, '#facc15', 20],
        [12, 6, '#22c55e', -30],
        [214, 12, '#3b82f6', 35],
        [236, 40, '#ef4444', -20],
        [-10, 62, '#a855f7', 50],
        [226, 78, '#f59e0b', 10],
      ].map(([x, y, c, r]) => (
        <rect key={`${x}${y}`} x={x} y={y} width="8" height="14" rx="2" fill={c} transform={`rotate(${r} ${x} ${y})`} className="mega-float" />
      ))}
    </g>
  ),
  cool: (
    <g fill="#facc15">
      <path d="M212 26 l4 12 l12 4 l-12 4 l-4 12 l-4 -12 l-12 -4 l12 -4 Z" className="mega-float" />
      <path d="M196 70 l2.5 7 l7 2.5 l-7 2.5 l-2.5 7 l-2.5 -7 l-7 -2.5 l7 -2.5 Z" />
    </g>
  ),
};

/* props desenhados na frente do corpo (antes dos braços) */
const FRONT = {
  work: (
    <g>
      <rect x="64" y="204" width="92" height="36" rx="5" fill="#94a3b8" stroke="#475569" strokeWidth="2" />
      <circle cx="110" cy="222" r="5" fill="#e2e8f0" />
    </g>
  ),
  learn: (
    <g>
      <rect x="76" y="204" width="68" height="36" rx="4" fill="#1d4ed8" stroke="#1e3a8a" strokeWidth="2" />
      <path d="M110 204 V240" stroke="#93c5fd" strokeWidth="2" />
    </g>
  ),
  love: (
    <path
      transform="translate(110 214) scale(2.6)"
      d="M0 8 C-18 -6 -10 -24 0 -12 C10 -24 18 -6 0 8 Z"
      fill="#ef4444"
      stroke="#b91c1c"
      strokeWidth="1.2"
    />
  ),
};

/* ------------------------ EXPRESSÕES ------------------------ */
export const MEGA_EXPRESSIONS = {
  idle: { label: 'Normal', eyes: 'open', mouth: 'smile', arms: 'down', blink: true },
  hello: { label: 'Olá', eyes: 'happy', mouth: 'bigsmile', arms: 'wave', prop: 'hello' },
  thinking: { label: 'Pensando', eyes: 'sad', mouth: 'flat', arms: 'chin', prop: 'thinking', bias: { r: -5 } },
  idea: { label: 'Ideia', eyes: 'happy', mouth: 'bigsmile', arms: 'thumb', prop: 'idea' },
  love: { label: 'Carinho', eyes: 'happy', mouth: 'smile', arms: 'hug', prop: 'love', front: 'love' },
  cool: { label: 'Estilosa', eyes: 'cool', mouth: 'smile', arms: 'cross', prop: 'cool' },
  cheer: { label: 'Comemorando', eyes: 'joy', mouth: 'bigsmile', arms: 'up', prop: 'party' },
  work: { label: 'Trabalhando', eyes: 'happy', mouth: 'smile', arms: 'typing', front: 'work' },
  confused: { label: 'Confusa', eyes: 'sad', mouth: 'frown', arms: 'cross', prop: 'confused' },
  ok: { label: 'Tudo certo', eyes: 'wink', mouth: 'smile', arms: 'thumb', prop: 'ok' },
  bye: { label: 'Até logo', eyes: 'happy', mouth: 'bigsmile', arms: 'wave', prop: 'bye' },
  processing: { label: 'Processando', eyes: 'angry', mouth: 'flat', arms: 'typing', front: 'work', prop: 'processing' },
  alert: { label: 'Atenção!', eyes: 'wow', mouth: 'open', arms: 'cheeks', prop: 'alert', shake: true },
  sleep: { label: 'Dormindo', eyes: 'closed', mouth: 'none', arms: 'cross', prop: 'sleep', bias: { y: 9, r: -9 }, trackScale: 0.15 },
  learn: { label: 'Aprendendo', eyes: 'glasses', mouth: 'smile', arms: 'reading', prop: 'learn', front: 'learn' },
};

const Arm = ({ d, hand, cls, thumb }) => (
  <g className={cls || ''}>
    <path d={d} fill="none" stroke={OUT} strokeWidth="21" strokeLinecap="round" />
    <path d={d} fill="none" stroke="#fff" strokeWidth="16" strokeLinecap="round" />
    <path d={d} fill="none" stroke="#dbe7ff" strokeWidth="3" strokeLinecap="round" opacity="0.8" transform="translate(-3 1)" />
    <circle cx={hand[0]} cy={hand[1]} r="11" fill="#fff" stroke={OUT} strokeWidth="2.5" />
    {thumb && <rect x={hand[0] - 4} y={hand[1] - 24} width="9" height="18" rx="4.5" fill="#fff" stroke={OUT} strokeWidth="2.5" />}
  </g>
);

export default function MegaRobot({ expression = 'idle', size = 120, track = true, className = '', title = 'Mega' }) {
  const rootRef = useRef(null);
  const headRef = useRef(null);
  const eyesRef = useRef(null);
  const exprRef = useRef(expression);

  const cfg = MEGA_EXPRESSIONS[expression] || MEGA_EXPRESSIONS.idle;
  exprRef.current = cfg;

  useEffect(() => {
    if (!track) return undefined;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };

    const onMove = (e) => {
      const el = rootRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.4;
      // Normaliza pela distância até a borda da tela para o olhar ficar proporcional
      target.x = clamp((e.clientX - cx) / (window.innerWidth * 0.45), -1, 1);
      target.y = clamp((e.clientY - cy) / (window.innerHeight * 0.45), -1, 1);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });

    let raf = 0;
    const tick = () => {
      const c = exprRef.current || {};
      const scale = (c.trackScale ?? 1) * (reduce ? 0.3 : 1);
      cur.x += (target.x * scale - cur.x) * 0.14;
      cur.y += (target.y * scale - cur.y) * 0.14;
      const b = c.bias || {};
      if (headRef.current) {
        headRef.current.setAttribute(
          'transform',
          `translate(${(b.x || 0) + cur.x * 8} ${(b.y || 0) + cur.y * 5}) rotate(${(b.r || 0) + cur.x * 10} 110 154)`
        );
      }
      if (eyesRef.current) {
        eyesRef.current.setAttribute('transform', `translate(${cur.x * 8} ${cur.y * 6})`);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      cancelAnimationFrame(raf);
    };
  }, [track]);

  const arms = ARMS[cfg.arms] || ARMS.down;

  return (
    <svg
      ref={rootRef}
      className={`mega-robot ${cfg.shake ? 'is-shaking' : ''} ${className}`}
      width={size}
      height={size * 0.9}
      viewBox="-30 -10 290 262"
      role="img"
      aria-label={title}
    >
      <title>{title}</title>
      <ellipse cx="110" cy="246" rx="62" ry="6" fill="rgba(0,0,0,0.28)" />

      <g className="mega-bob">
        {/* Corpo */}
        <path d="M58 244 Q56 170 110 168 Q164 170 162 244 Z" fill="#fff" stroke={OUT} strokeWidth="3" />
        <path d="M62 196 Q60 176 84 172 L84 244 L62 244 Z" fill="#dbe7ff" opacity="0.7" />
        <path d="M80 170 Q110 184 140 170" fill="none" stroke="#3b82f6" strokeWidth="6" strokeLinecap="round" />
        <text x="110" y="214" textAnchor="middle" fontSize="26" fontWeight="900" fill="#2563eb" fontFamily="inherit">
          IA
        </text>

        {FRONT[cfg.front]}

        {arms.map((a, i) => (
          <Arm key={`${cfg.arms}-${i}`} {...a} />
        ))}

        {/* Cabeça (acompanha o ponteiro) */}
        <g ref={headRef}>
          {/* Antena */}
          <path d="M110 48 V28" stroke={OUT} strokeWidth="4" strokeLinecap="round" />
          <circle cx="110" cy="22" r="8" fill="#3b82f6" stroke={OUT} strokeWidth="3" className="mega-antenna" />
          {/* Fones */}
          <ellipse cx="36" cy="102" rx="14" ry="26" fill="#3b82f6" stroke={OUT} strokeWidth="3" />
          <ellipse cx="184" cy="102" rx="14" ry="26" fill="#3b82f6" stroke={OUT} strokeWidth="3" />
          <ellipse cx="36" cy="102" rx="6" ry="13" fill="#93c5fd" opacity="0.8" />
          <ellipse cx="184" cy="102" rx="6" ry="13" fill="#93c5fd" opacity="0.8" />
          {/* Casco */}
          <rect x="44" y="46" width="132" height="110" rx="46" fill="#fff" stroke={OUT} strokeWidth="3.5" />
          <path d="M58 62 Q70 50 92 50" fill="none" stroke="#dbe7ff" strokeWidth="5" strokeLinecap="round" />
          {/* Visor */}
          <rect x="55" y="60" width="110" height="82" rx="34" fill="#080d1a" stroke="#1e3a8a" strokeWidth="2" />
          <path d="M70 68 Q82 62 100 64" fill="none" stroke="rgba(148,197,255,0.25)" strokeWidth="3" strokeLinecap="round" />
          {/* Olhos (LED) */}
          <g ref={eyesRef}>
            <g className={`mega-led ${cfg.blink ? 'mega-blink' : ''}`}>{EYES[cfg.eyes]}</g>
            <g className="mega-led">{MOUTH[cfg.mouth]}</g>
          </g>
        </g>

        {PROPS[cfg.prop]}
      </g>
    </svg>
  );
}
