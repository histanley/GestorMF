import React, { useEffect, useRef, useState } from 'react';
import META from './megaMeta.json';
import { MEGA_EXPRESSIONS } from './megaExpressions';

/* ============================================================================
   MEGA 2D — Robô assistente fiel aos stickers ilustrados
   - Usa as 16 ilustrações oficiais com logo MegaGestão no peito.
   - Olhos LED em camada independente deslizam continuamente dentro do visor
     seguindo o mouse/toque, enquanto o personagem inclina suavemente em 2.5D.
   - Transição suave (crossfade) entre expressões e piscada natural automática.
   ============================================================================ */

const BASE = '/images/mega/';
const VER = '?v=4';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const STICKER_BY_EXPR = {
  idle: 'idle',
  hello: 'hello',
  thinking: 'thinking',
  idea: 'idea',
  love: 'love',
  lovestruck: 'lovestruck',
  cheer: 'cheer',
  party: 'party',
  laugh: 'laugh',
  work: 'work',
  sad: 'sad',
  ok: 'ok',
  angry: 'angry',
  alert: 'alert',
  sleep: 'sleep',
  learn: 'learn',
};

let preloaded = false;
function preloadStickers() {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  Object.values(STICKER_BY_EXPR).forEach((s) => {
    [`${s}.png${VER}`, `${s}-face.png${VER}`].forEach((file) => {
      const img = new Image();
      img.src = BASE + file;
    });
  });
}

function StickerLayer({ sticker, phaseClass, isSleeping, registerShiftRef, registerBlinkRef }) {
  const meta = META[sticker] || META.idle;
  const [bw, bh] = meta.size;
  const [vx0, vy0, vx1, vy1] = meta.visor;
  const vw = vx1 - vx0 + 1;
  const vh = vy1 - vy0 + 1;
  const face = meta.face;

  return (
    <div className={`mega2d-layer ${phaseClass}`} style={{ aspectRatio: `${bw} / ${bh}` }}>
      <img className="mega2d-base" src={`${BASE}${sticker}.png${VER}`} alt="" draggable={false} />
      {face && (
        <div
          className="mega2d-visor"
          style={{
            left: `${(vx0 / bw) * 100}%`,
            top: `${(vy0 / bh) * 100}%`,
            width: `${(vw / bw) * 100}%`,
            height: `${(vh / bh) * 100}%`,
          }}
        >
          <div ref={registerShiftRef} className="mega2d-face-shift">
            <img
              ref={isSleeping ? null : registerBlinkRef}
              className="mega2d-face"
              src={`${BASE}${sticker}-face.png${VER}`}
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
  );
}

export default function MegaRobot2D({ expression = 'idle', size = 156, track = true, className = '' }) {
  const rootRef = useRef(null);
  const tiltRef = useRef(null);
  const shiftNodesRef = useRef(new Set());
  const blinkNodesRef = useRef(new Set());
  const stateRef = useRef({ trackScale: 1, baseW: 207, expr: expression });

  const [layers, setLayers] = useState(() => ({ current: expression, leaving: null }));
  if (layers.current !== expression) {
    setLayers({ current: expression, leaving: layers.current });
  }

  useEffect(() => {
    preloadStickers();
  }, []);

  useEffect(() => {
    if (!layers.leaving) return undefined;
    const t = setTimeout(() => {
      setLayers((s) => (s.leaving ? { ...s, leaving: null } : s));
    }, 240);
    return () => clearTimeout(t);
  }, [layers.leaving]);

  const curExpr = layers.current;
  const curSticker = STICKER_BY_EXPR[curExpr] || 'idle';
  const prevSticker = layers.leaving ? STICKER_BY_EXPR[layers.leaving] || 'idle' : null;
  const cfg = MEGA_EXPRESSIONS[curExpr] || MEGA_EXPRESSIONS.idle;
  const curMeta = META[curSticker] || META.idle;

  useEffect(() => {
    stateRef.current = {
      trackScale: cfg.trackScale ?? 1,
      baseW: curMeta.size[0] || 207,
      expr: curExpr,
    };
  }, [cfg.trackScale, curMeta.size, curExpr]);

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };

    const onPointer = (e) => {
      if (!track) return;
      const el = rootRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.42;
      target.x = clamp((e.clientX - cx) / (window.innerWidth * 0.4), -1, 1);
      target.y = clamp((e.clientY - cy) / (window.innerHeight * 0.4), -1, 1);
    };

    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });

    let lastTime = performance.now();
    let blinkTimer = 2.6;
    let blinkProgress = 0;
    let raf = 0;

    const tick = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const s = stateRef.current;
      const root = rootRef.current;

      const scale = (track ? s.trackScale : 0) * (reduce ? 0.35 : 1);
      const followRate = 1 - Math.exp(-9 * dt);
      cur.x = lerp(cur.x, target.x * scale, followRate);
      cur.y = lerp(cur.y, target.y * scale, followRate);

      const widthPx = root?.clientWidth || size;
      const k = widthPx / s.baseW;

      if (tiltRef.current) {
        tiltRef.current.style.transform =
          `perspective(720px) rotateY(${(cur.x * 15).toFixed(2)}deg) ` +
          `rotateX(${(-cur.y * 10).toFixed(2)}deg) ` +
          `rotateZ(${(cur.x * 3.5).toFixed(2)}deg) ` +
          `translate(${(cur.x * 4 * k).toFixed(2)}px, ${(cur.y * 2.5 * k).toFixed(2)}px)`;
      }

      const eyeTransform = `translate(${(cur.x * 15 * k).toFixed(2)}px, ${(cur.y * 9.5 * k).toFixed(2)}px)`;
      shiftNodesRef.current.forEach((node) => {
        if (node) node.style.transform = eyeTransform;
      });

      // Piscada natural automática (exceto dormindo)
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkProgress += dt * 8.2;
        if (blinkProgress >= Math.PI) {
          blinkProgress = 0;
          blinkTimer = 2.8 + Math.random() * 2.6;
        }
      }
      const scaleY = s.expr === 'sleep' ? 1 : Math.max(0.1, 1 - Math.sin(blinkProgress) * 0.9);
      const blinkTransform = `scaleY(${scaleY.toFixed(3)})`;
      blinkNodesRef.current.forEach((node) => {
        if (node) node.style.transform = blinkTransform;
      });

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [size, track]);

  const registerShift = (node) => {
    if (node) shiftNodesRef.current.add(node);
  };
  const registerBlink = (node) => {
    if (node) blinkNodesRef.current.add(node);
  };

  const moodClass =
    curExpr === 'cheer' || curExpr === 'party' || curExpr === 'laugh'
      ? 'is-excited'
      : curExpr === 'alert' || curExpr === 'angry'
        ? 'is-alert'
        : curExpr === 'sleep'
          ? 'is-sleep'
          : '';

  return (
    <div
      ref={rootRef}
      className={`mega-robot-2d ${moodClass} ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label="Mega assistente 2D"
    >
      <div className="mega2d-stage">
        <div ref={tiltRef} className="mega2d-tilt">
          {prevSticker && prevSticker !== curSticker && (
            <StickerLayer
              key={`leave-${prevSticker}`}
              sticker={prevSticker}
              phaseClass="is-leaving"
              isSleeping={layers.leaving === 'sleep'}
              registerShiftRef={registerShift}
              registerBlinkRef={registerBlink}
            />
          )}
          <StickerLayer
            key={`cur-${curSticker}`}
            sticker={curSticker}
            phaseClass="is-entering"
            isSleeping={curExpr === 'sleep'}
            registerShiftRef={registerShift}
            registerBlinkRef={registerBlink}
          />
        </div>
      </div>
    </div>
  );
}
