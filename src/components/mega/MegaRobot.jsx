import React, { useEffect, useRef } from 'react';
import META from './megaMeta.json';

/* ============================================================================
   MEGA — Robô assistente (arte oficial dos stickers aprovados)
   - Cada expressão usa a arte original do sticker.
   - O "rosto" (olhos/boca LED) é uma camada separada que desliza dentro do
     visor seguindo o ponteiro; a cabeça/corpo inclina em 3D na mesma direção.
   ============================================================================ */

const BASE = '/images/mega/';
const VER = '?v=3';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const MEGA_EXPRESSIONS = {
  idle: { label: 'Normal', sticker: 'idle' },
  hello: { label: 'Olá', sticker: 'hello' },
  thinking: { label: 'Pensando', sticker: 'thinking' },
  idea: { label: 'Ideia', sticker: 'idea' },
  love: { label: 'Carinho', sticker: 'love' },
  lovestruck: { label: 'Apaixonada', sticker: 'lovestruck' },
  cheer: { label: 'Comemorando', sticker: 'cheer' },
  party: { label: 'Festa', sticker: 'party' },
  laugh: { label: 'Rindo', sticker: 'laugh' },
  work: { label: 'Trabalhando', sticker: 'work' },
  sad: { label: 'Triste', sticker: 'sad' },
  ok: { label: 'Tudo certo', sticker: 'ok' },
  angry: { label: 'Brava', sticker: 'angry', shake: true },
  alert: { label: 'Atenção!', sticker: 'alert', shake: true },
  sleep: { label: 'Dormindo', sticker: 'sleep', trackScale: 0.15, still: true },
  learn: { label: 'Aprendendo', sticker: 'learn' },
};

let preloaded = false;
function preloadAll() {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  Object.values(MEGA_EXPRESSIONS).forEach(({ sticker }) => {
    [`${sticker}.png${VER}`, `${sticker}-face.png${VER}`].forEach((f) => {
      const i = new Image();
      i.src = BASE + f;
    });
  });
}

export default function MegaRobot({ expression = 'idle', size = 150, track = true, className = '', title = 'Mega' }) {
  const rootRef = useRef(null);
  const tiltRef = useRef(null);
  const faceRef = useRef(null);
  const cfgRef = useRef(null);

  const cfg = MEGA_EXPRESSIONS[expression] || MEGA_EXPRESSIONS.idle;
  const meta = META[cfg.sticker] || META.idle;

  useEffect(() => {
    cfgRef.current = { ...cfg, meta };
  });

  useEffect(() => {
    preloadAll();
  }, []);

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
      target.x = clamp((e.clientX - cx) / (window.innerWidth * 0.45), -1, 1);
      target.y = clamp((e.clientY - cy) / (window.innerHeight * 0.45), -1, 1);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });

    let raf = 0;
    const tick = () => {
      const c = cfgRef.current;
      const root = rootRef.current;
      if (c && root) {
        const scale = (c.trackScale ?? 1) * (reduce ? 0.3 : 1);
        cur.x += (target.x * scale - cur.x) * 0.13;
        cur.y += (target.y * scale - cur.y) * 0.13;
        const k = root.clientWidth / c.meta.size[0]; // px de tela por px da arte
        if (tiltRef.current) {
          tiltRef.current.style.transform =
            `perspective(700px) rotateY(${(cur.x * 13).toFixed(2)}deg) rotateX(${(-cur.y * 8).toFixed(2)}deg) ` +
            `rotateZ(${(cur.x * 2.6).toFixed(2)}deg) translate(${(cur.x * 3.5 * k).toFixed(2)}px, ${(cur.y * 2.5 * k).toFixed(2)}px)`;
        }
        if (faceRef.current) {
          faceRef.current.style.transform = `translate(${(cur.x * 11 * k).toFixed(2)}px, ${(cur.y * 7.5 * k).toFixed(2)}px)`;
        }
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

  const [bw, bh] = meta.size;
  const [vx0, vy0, vx1, vy1] = meta.visor;
  const vw = vx1 - vx0 + 1;
  const vh = vy1 - vy0 + 1;
  const face = meta.face;

  return (
    <div
      ref={rootRef}
      className={`mega-robot ${cfg.shake ? 'is-shaking' : ''} ${className}`}
      style={{ width: size, aspectRatio: `${bw} / ${bh}` }}
      role="img"
      aria-label={title}
      title={title}
    >
      <div ref={tiltRef} className="mega-tilt" key={cfg.sticker}>
        <img className="mega-base" src={`${BASE}${cfg.sticker}.png${VER}`} alt="" draggable={false} />
        {face && (
          <div
            className="mega-visor"
            style={{
              left: `${(vx0 / bw) * 100}%`,
              top: `${(vy0 / bh) * 100}%`,
              width: `${(vw / bw) * 100}%`,
              height: `${(vh / bh) * 100}%`,
            }}
          >
            <div ref={faceRef} className="mega-face-shift">
              <img
                className={`mega-face ${cfg.still ? '' : 'mega-blink'}`}
                src={`${BASE}${cfg.sticker}-face.png${VER}`}
                alt=""
                draggable={false}
                style={{
                  left: `${((face[0] - vx0) / vw) * 100}%`,
                  top: `${((face[1] - vy0) / vh) * 100}%`,
                  width: `${(face[2] / vw) * 100}%`,
                  height: `${(face[3] / vh) * 100}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
