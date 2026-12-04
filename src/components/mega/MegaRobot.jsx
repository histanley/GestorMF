import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { MEGA_EXPRESSIONS } from './megaExpressions';

/* ============================================================================
   MEGA 3D — Robô assistente em tempo real (Three.js / WebGL)
   - Corpo e cabeça em cerâmica branca brilhante com iluminação de estúdio,
     fones azul-celeste, antena com física de mola, logo MegaGestão no peito
     e visor curvo preto brilhante com olhos LED ciano dinâmicos.
   - Cabeça, olhos e braços respondem ao mouse/toque e fazem transições suaves
     entre todas as 16 expressões sem troca brusca de imagens.
   ============================================================================ */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- Desenha o rosto LED no canvas do visor curvo (512x320) ---------- */
function drawVisorFace(ctx, expr, lookX, lookY, blinkAmt, time) {
  const W = 512;
  const H = 320;

  // Fundo preto brilhante do visor
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.42, 30, W * 0.5, H * 0.5, W * 0.6);
  bg.addColorStop(0, '#0a1224');
  bg.addColorStop(1, '#03060f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Reflexo sutil de vidro no topo
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(W * 0.5, H * 0.14, W * 0.34, H * 0.09, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(186, 230, 253, 0.07)';
  ctx.fill();
  ctx.restore();

  // Deslocamento suave e expressivo do rosto acompanhando o olhar
  const ox = lookX * 48;
  const oy = lookY * 32;
  const cx = W * 0.5 + ox;
  const cy = H * 0.48 + oy;
  const eyeDX = 68;
  const lx = cx - eyeDX;
  const rx = cx + eyeDX;
  const ey = cy - 10;

  const LED = '#4be1ff';
  const LED_GLOW = '#22d3ee';
  const openScaleY = Math.max(0.08, 1 - blinkAmt * 0.92);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = LED_GLOW;
  ctx.shadowBlur = 18;
  ctx.fillStyle = LED;
  ctx.strokeStyle = LED;

  const drawOvalEye = (x, y, rxR = 26, ryR = 32) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, openScaleY);
    ctx.beginPath();
    ctx.ellipse(0, 0, rxR, ryR, 0, 0, Math.PI * 2);
    ctx.fill();
    // Brilho interno
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(224, 249, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-rxR * 0.28, -ryR * 0.32, rxR * 0.24, ryR * 0.24, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawHappyArc = (x, y, w = 28, h = 22) => {
    ctx.beginPath();
    ctx.lineWidth = 12;
    ctx.moveTo(x - w, y + 6);
    ctx.quadraticCurveTo(x, y - h * 1.35, x + w, y + 6);
    ctx.stroke();
  };

  const drawHeart = (x, y, s = 28) => {
    ctx.save();
    ctx.translate(x, y + 4);
    ctx.scale(1, 0.94 + Math.sin(time * 7) * 0.06);
    ctx.beginPath();
    ctx.moveTo(0, s * 0.72);
    ctx.bezierCurveTo(-s * 1.15, s * 0.05, -s * 0.95, -s * 0.95, 0, -s * 0.32);
    ctx.bezierCurveTo(s * 0.95, -s * 0.95, s * 1.15, s * 0.05, 0, s * 0.72);
    ctx.fill();
    ctx.restore();
  };

  const drawBlush = (color = 'rgba(251, 113, 133, 0.55)', r = 24) => {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(lx - 18, ey + 44, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.ellipse(rx + 18, ey + 44, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawSmile = (big = false) => {
    if (big) {
      ctx.beginPath();
      ctx.moveTo(cx - 38, cy + 32);
      ctx.quadraticCurveTo(cx, cy + 88, cx + 38, cy + 32);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.lineWidth = 8.5;
      ctx.moveTo(cx - 24, cy + 38);
      ctx.quadraticCurveTo(cx, cy + 56, cx + 24, cy + 38);
      ctx.stroke();
    }
  };

  switch (expr) {
    case 'hello':
    case 'idea':
      drawHappyArc(lx, ey);
      drawHappyArc(rx, ey);
      drawSmile(true);
      break;

    case 'cheer':
    case 'party':
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(lx - 22, ey - 22);
      ctx.lineTo(lx + 18, ey);
      ctx.lineTo(lx - 22, ey + 22);
      ctx.moveTo(rx + 22, ey - 22);
      ctx.lineTo(rx - 18, ey);
      ctx.lineTo(rx + 22, ey + 22);
      ctx.stroke();
      drawSmile(true);
      break;

    case 'laugh':
      drawHappyArc(lx, ey - 4, 28, 22);
      drawHappyArc(rx, ey - 4, 28, 22);
      // Boca aberta rindo com língua rosa
      ctx.beginPath();
      ctx.moveTo(cx - 46, cy + 26);
      ctx.quadraticCurveTo(cx, cy + 94, cx + 46, cy + 26);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 56, 24, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;

    case 'love':
    case 'lovestruck':
      drawBlush('rgba(244, 63, 94, 0.58)', 26);
      drawHeart(lx, ey, 30);
      drawHeart(rx, ey, 30);
      drawSmile(false);
      break;

    case 'ok':
      drawHappyArc(lx, ey);
      drawOvalEye(rx, ey, 24, 30);
      drawSmile(true);
      break;

    case 'thinking':
      drawOvalEye(lx, ey - 2, 24, 30);
      drawOvalEye(rx, ey + 6, 20, 22);
      // Boca pensativa leve
      ctx.beginPath();
      ctx.lineWidth = 8;
      ctx.moveTo(cx - 16, cy + 46);
      ctx.quadraticCurveTo(cx, cy + 40, cx + 16, cy + 46);
      ctx.stroke();
      break;

    case 'angry':
      drawBlush('rgba(239, 68, 68, 0.55)', 28);
      // Olhos inclinados bravos
      ctx.beginPath();
      ctx.moveTo(lx - 26, ey - 18);
      ctx.lineTo(lx + 26, ey + 2);
      ctx.lineTo(lx + 20, ey + 24);
      ctx.lineTo(lx - 24, ey + 18);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(rx + 26, ey - 18);
      ctx.lineTo(rx - 26, ey + 2);
      ctx.lineTo(rx - 20, ey + 24);
      ctx.lineTo(rx + 24, ey + 18);
      ctx.closePath();
      ctx.fill();
      // Boca emburrada
      ctx.beginPath();
      ctx.lineWidth = 9;
      ctx.moveTo(cx - 22, cy + 52);
      ctx.quadraticCurveTo(cx, cy + 34, cx + 22, cy + 52);
      ctx.stroke();
      break;

    case 'alert':
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(lx, ey, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, ey, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy + 48, 15, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'sad':
      // Olhos caídos
      ctx.beginPath();
      ctx.ellipse(lx, ey + 8, 26, 16, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(rx, ey + 8, 26, 16, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.lineWidth = 8.5;
      ctx.moveTo(cx - 22, cy + 54);
      ctx.quadraticCurveTo(cx, cy + 38, cx + 22, cy + 54);
      ctx.stroke();
      break;

    case 'sleep':
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(lx - 26, ey + 4);
      ctx.quadraticCurveTo(lx, ey + 24, lx + 26, ey + 4);
      ctx.moveTo(rx - 26, ey + 4);
      ctx.quadraticCurveTo(rx, ey + 24, rx + 26, ey + 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.lineWidth = 7;
      ctx.moveTo(cx - 10, cy + 48);
      ctx.quadraticCurveTo(cx, cy + 44, cx + 10, cy + 48);
      ctx.stroke();
      break;

    case 'work':
      drawOvalEye(lx, ey + 4, 24, 30);
      drawOvalEye(rx, ey + 4, 24, 30);
      break;

    case 'learn':
      drawOvalEye(lx, ey, 20, 24);
      drawOvalEye(rx, ey, 20, 24);
      drawSmile(false);
      break;

    case 'idle':
    default:
      drawOvalEye(lx, ey, 26, 33);
      drawOvalEye(rx, ey, 26, 33);
      drawSmile(false);
      break;
  }

  ctx.restore();
}

/* ---------- Cria textura de badge/ícone flutuante nítido em Canvas ---------- */
function makeSpriteBadge(drawFn, w = 256, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.renderOrder = 10;
  return { sprite: sp, tex, mat };
}

/* ---------- Cria coração 3D extrudado ---------- */
function createHeartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.35);
  s.bezierCurveTo(-0.55, 0.05, -0.48, 0.52, 0, 0.22);
  s.bezierCurveTo(0.48, 0.52, 0.55, 0.05, 0, -0.35);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.16,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.06,
    bevelThickness: 0.06,
  });
  geo.center();
  return geo;
}

/* ---------- Cria engrenagem 3D ---------- */
function createGearGeometry() {
  const shape = new THREE.Shape();
  const teeth = 8;
  const rOut = 0.28;
  const rIn = 0.2;
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i / (teeth * 2)) * Math.PI * 2;
    const a1 = ((i + 0.65) / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? rOut : rIn;
    if (i === 0) shape.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
    else shape.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
    shape.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.09, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.015,
    bevelThickness: 0.015,
  });
  geo.center();
  return geo;
}

/* ---------- Cria corpo em cápsula/gota (estilo 3D flutuante) ---------- */
function createTorsoGeometry() {
  const pts = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = fundo, 1 = pescoço
    const y = -0.82 + t * 1.48;
    // Perfil suave: fundo arredondado estreito -> barriguinha cheia -> ombros largos -> pescoço
    let r;
    if (t < 0.15) {
      r = Math.sin((t / 0.15) * (Math.PI * 0.5)) * 0.32;
    } else if (t < 0.82) {
      const u = (t - 0.15) / 0.67;
      r = 0.32 + Math.sin(u * Math.PI * 0.72) * 0.42;
    } else {
      const u = (t - 0.82) / 0.18;
      r = lerp(0.64, 0.36, u * u);
    }
    pts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  return new THREE.LatheGeometry(pts, 44);
}

/* ---------- Cria braço cápsula afilada (Modelo 1) ---------- */
function createArmGeometry() {
  const pts = [];
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = mão (baixo), 1 = ombro (topo)
    const y = -0.68 + t * 0.68;
    const r = Math.sin(t * Math.PI) * (0.14 + (1 - t) * 0.055);
    pts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  return new THREE.LatheGeometry(pts, 24);
}

/* ---------- Geometrias do Modelo 2 (Chibi Cartoon 3D) ---------- */
function createChibiHelmetGeometry() {
  // Capacete squircle robusto fiel ao estilo cartoon dos stickers
  const w = 1.56;
  const h = 1.08;
  const r = 0.44;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.64,
    bevelEnabled: true,
    bevelSegments: 10,
    steps: 1,
    bevelSize: 0.32,
    bevelThickness: 0.32,
  });
  geo.center();
  return geo;
}

function createChibiVisorBezelGeometry() {
  // Moldura/tela preta 3D com borda chanfrada que fica à frente do capacete (z > 0.64)
  const w = 1.56;
  const h = 1.06;
  const r = 0.36;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.05,
    bevelThickness: 0.05,
  });
  geo.center();
  return geo;
}

function createChibiVisorGeometry() {
  // Tela frontal LED perfeitamente posicionada na face dianteira do visor 3D
  const w = 1.54;
  const h = 1.04;
  const r = 0.35;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

  const geo = new THREE.ShapeGeometry(shape, 20);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (x + w / 2) / w, (y + h / 2) / h);
    // Leve curvatura convexa para fora (nunca afunda dentro do capacete)
    const z = (1 - (x * x) / (w * w * 0.5) - (y * y) / (h * h * 0.5)) * 0.04;
    pos.setZ(i, Math.max(0, z));
  }
  geo.computeVertexNormals();
  return geo;
}

function createChibiTorsoGeometry() {
  // Tronco chibi arredondado e fofo (base larga e macia, como nos stickers)
  const pts = [];
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = -0.66 + t * 1.24;
    let r;
    if (t < 0.16) {
      r = Math.sin((t / 0.16) * (Math.PI * 0.5)) * 0.62;
    } else if (t < 0.84) {
      const u = (t - 0.16) / 0.68;
      r = 0.62 + Math.sin(u * Math.PI) * 0.08 - u * 0.05;
    } else {
      const u = (t - 0.84) / 0.16;
      r = lerp(0.57, 0.42, u * u);
    }
    pts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  return new THREE.LatheGeometry(pts, 40);
}

export default function MegaRobot({
  expression = 'idle',
  model = 'model1',
  size = 156,
  track = true,
  className = '',
}) {
  const mountRef = useRef(null);
  const exprRef = useRef(expression);

  useEffect(() => {
    exprRef.current = expression;
  }, [expression]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch {
      return undefined;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth || size, container.clientHeight || size, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 30);
    camera.position.set(0, 0.28, 7.55);
    camera.lookAt(0, 0.26, 0);

    // Iluminação de estúdio 3D
    const hemi = new THREE.HemisphereLight(0xf8fbff, 0x2563eb, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
    keyLight.position.set(3.2, 4.8, 5.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.9);
    fillLight.position.set(-4.0, 1.6, 3.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.45);
    rimLight.position.set(0.4, 2.2, -4.4);
    scene.add(rimLight);

    const visorGlowLight = new THREE.PointLight(0x38bdf8, 0.24, 4.5);
    visorGlowLight.position.set(0, 0.85, 2.2);
    scene.add(visorGlowLight);

    // Materiais PBR
    const whiteCeramic = new THREE.MeshPhysicalMaterial({
      color: 0xf7fbff,
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
    });

    const blueAccent = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.22,
      roughness: 0.2,
      metalness: 0.18,
      clearcoat: 0.85,
    });

    const antennaOrbMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
      roughness: 0.14,
      metalness: 0.1,
      clearcoat: 1.0,
    });

    const isChibi = model === 'model2';

    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.65,
    });

    const chibiBlue = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.85,
    });

    const comicOutlineMat = new THREE.MeshBasicMaterial({
      color: 0x172554,
      side: THREE.BackSide,
    });

    const addComicOutline = (mesh, scale = 1.055) => {
      if (!isChibi) return;
      const out = new THREE.Mesh(mesh.geometry, comicOutlineMat);
      out.position.copy(mesh.position);
      out.rotation.copy(mesh.rotation);
      out.scale.copy(mesh.scale).multiplyScalar(scale);
      mesh.parent?.add(out);
    };

    // Hierarquia principal
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Sombra suave abaixo do robô flutuante
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext('2d');
    const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 58);
    sGrad.addColorStop(0, 'rgba(2, 6, 23, 0.42)');
    sGrad.addColorStop(0.55, 'rgba(14, 165, 233, 0.14)');
    sGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.65),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowMesh.rotation.x = -Math.PI * 0.46;
    shadowMesh.position.set(0, -1.42, 0);
    scene.add(shadowMesh);

    // ==================== CORPO ====================
    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(0, isChibi ? -0.38 : -0.35, 0);
    rootGroup.add(bodyGroup);

    const torsoMesh = new THREE.Mesh(
      isChibi ? createChibiTorsoGeometry() : createTorsoGeometry(),
      whiteCeramic
    );
    torsoMesh.scale.set(isChibi ? 1.06 : 1.04, 1.0, isChibi ? 0.88 : 0.94);
    bodyGroup.add(torsoMesh);
    addComicOutline(torsoMesh, 1.055);

    // Anel luminoso no pescoço/colarinho
    const collarMesh = new THREE.Mesh(
      new THREE.TorusGeometry(isChibi ? 0.44 : 0.39, isChibi ? 0.055 : 0.042, 16, 40),
      isChibi ? chibiBlue : blueAccent
    );
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.position.set(0, isChibi ? 0.56 : 0.63, 0);
    bodyGroup.add(collarMesh);

    // Alças/ombreiras azuis esportivas exclusivas do Modelo 2 (Chibi)
    if (isChibi) {
      [-1, 1].forEach((side) => {
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.068, 14, 24, Math.PI * 0.95), chibiBlue);
        strap.position.set(side * 0.52, 0.32, 0.06);
        strap.rotation.set(0.18, side * 0.42, side * -0.4);
        bodyGroup.add(strap);
      });
    }

    // Logo MegaGestão no peito (emblema curvo que abraça o tronco 3D)
    const texLoader = new THREE.TextureLoader();
    const logoTex = texLoader.load('/favicon.png');
    logoTex.colorSpace = THREE.SRGBColorSpace;
    const logoSize = isChibi ? 0.5 : 0.46;
    const logoPatchGeo = new THREE.PlaneGeometry(logoSize, logoSize * 1.05, 8, 8);
    const lPos = logoPatchGeo.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      const px = lPos.getX(i);
      const py = lPos.getY(i);
      const pz = -px * px * (isChibi ? 0.45 : 0.65) - py * py * 0.25;
      lPos.setZ(i, pz);
    }
    logoPatchGeo.computeVertexNormals();
    const chestLogo = new THREE.Mesh(
      logoPatchGeo,
      new THREE.MeshStandardMaterial({
        map: logoTex,
        transparent: true,
        roughness: 0.22,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    chestLogo.position.set(0, isChibi ? -0.02 : 0.09, isChibi ? 0.62 : 0.7);
    bodyGroup.add(chestLogo);

    // ==================== BRAÇOS ARTICULADOS ====================
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(isChibi ? -0.78 : -0.88, isChibi ? 0.32 : 0.36, 0.04);
    bodyGroup.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(isChibi ? 0.78 : 0.88, isChibi ? 0.32 : 0.36, 0.04);
    bodyGroup.add(rightArmPivot);

    if (isChibi) {
      const chibiArmGeo = new THREE.CapsuleGeometry(0.16, 0.34, 12, 20);
      const chibiHandGeo = new THREE.SphereGeometry(0.19, 20, 18);
      const chibiThumbGeo = new THREE.SphereGeometry(0.075, 14, 12);
      const bandGeo = new THREE.TorusGeometry(0.155, 0.024, 10, 24);

      [
        [leftArmPivot, -1],
        [rightArmPivot, 1],
      ].forEach(([pivot, side]) => {
        const limb = new THREE.Mesh(chibiArmGeo, whiteCeramic);
        limb.position.set(0, -0.26, 0);
        pivot.add(limb);
        addComicOutline(limb, 1.09);

        const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 16), chibiBlue);
        shoulder.position.set(side * -0.04, -0.02, 0);
        pivot.add(shoulder);

        const band = new THREE.Mesh(bandGeo, chibiBlue);
        band.rotation.x = Math.PI / 2;
        band.position.set(0, -0.34, 0);
        pivot.add(band);

        const hand = new THREE.Mesh(chibiHandGeo, whiteCeramic);
        hand.position.set(0, -0.56, 0.02);
        pivot.add(hand);
        addComicOutline(hand, 1.1);

        const thumb = new THREE.Mesh(chibiThumbGeo, whiteCeramic);
        thumb.position.set(side * -0.14, -0.51, 0.1);
        pivot.add(thumb);
      });
    } else {
      const armGeo = createArmGeometry();
      const leftArmMesh = new THREE.Mesh(armGeo, whiteCeramic);
      leftArmPivot.add(leftArmMesh);
      const leftShoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), blueAccent);
      leftShoulderCap.position.set(0.05, -0.05, 0);
      leftArmPivot.add(leftShoulderCap);

      const rightArmMesh = new THREE.Mesh(armGeo, whiteCeramic);
      rightArmPivot.add(rightArmMesh);
      const rightShoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), blueAccent);
      rightShoulderCap.position.set(-0.05, -0.05, 0);
      rightArmPivot.add(rightShoulderCap);
    }

    // ==================== CABEÇA + VISOR CURVO ====================
    const headGroup = new THREE.Group();
    headGroup.position.set(0, isChibi ? 0.94 : 0.98, 0);
    rootGroup.add(headGroup);

    const helmet = new THREE.Mesh(
      isChibi ? createChibiHelmetGeometry() : new THREE.SphereGeometry(0.92, 48, 36),
      whiteCeramic
    );
    if (!isChibi) helmet.scale.set(1.13, 0.88, 0.96);
    headGroup.add(helmet);
    addComicOutline(helmet, 1.048);

    // Visor curvo dinâmico (CanvasTexture)
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = 512;
    faceCanvas.height = 320;
    const faceCtx = faceCanvas.getContext('2d');
    const faceTex = new THREE.CanvasTexture(faceCanvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    faceTex.anisotropy = 4;

    const visorMat = new THREE.MeshPhysicalMaterial({
      map: faceTex,
      emissive: 0xffffff,
      emissiveMap: faceTex,
      emissiveIntensity: 0.78,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.18,
    });

    if (isChibi) {
      // Base preta 3D do visor projetada à frente da face do capacete (face está em z = 0.64)
      const visorBezelMat = new THREE.MeshPhysicalMaterial({
        color: 0x040814,
        roughness: 0.12,
        metalness: 0.12,
        clearcoat: 0.9,
      });
      const visorBezel = new THREE.Mesh(createChibiVisorBezelGeometry(), visorBezelMat);
      visorBezel.position.set(0, -0.01, 0.63);
      headGroup.add(visorBezel);

      // Tela LED luminosa perfeitamente visível na frente do bezel preto (z = 0.735)
      const visorMesh = new THREE.Mesh(createChibiVisorGeometry(), visorMat);
      visorMesh.position.set(0, -0.01, 0.735);
      headGroup.add(visorMesh);
    } else {
      const visorGeo = new THREE.SphereGeometry(
        0.935,
        44,
        32,
        Math.PI * 0.5 - 0.72,
        1.44,
        Math.PI * 0.5 - 0.56,
        1.12
      );
      const visorMesh = new THREE.Mesh(visorGeo, visorMat);
      visorMesh.scale.set(1.12, 0.87, 0.975);
      headGroup.add(visorMesh);
    }

    // Fones laterais (esquerdo e direito)
    const makeEar = (side) => {
      const ear = new THREE.Group();
      if (isChibi) {
        ear.position.set(side * 1.11, -0.03, 0.0);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 28), chibiBlue);
        cup.rotation.z = Math.PI / 2;
        ear.add(cup);
        addComicOutline(cup, 1.1);
        const innerDome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 18), blueAccent);
        innerDome.scale.set(0.45, 0.95, 0.95);
        innerDome.position.set(side * 0.1, 0, 0);
        ear.add(innerDome);
      } else {
        ear.position.set(side * 1.01, -0.02, -0.02);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 28), blueAccent);
        ring.rotation.z = Math.PI / 2;
        ear.add(ring);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 20), whiteCeramic);
        cap.scale.set(0.55, 1.0, 0.96);
        cap.position.set(side * 0.09, 0, 0);
        ear.add(cap);
      }
      return ear;
    };
    headGroup.add(makeEar(-1));
    headGroup.add(makeEar(1));

    // Antena com pivô próprio para balanço elástico
    const antennaPivot = new THREE.Group();
    antennaPivot.position.set(0, isChibi ? 0.86 : 0.79, 0);
    headGroup.add(antennaPivot);

    const antBase = new THREE.Mesh(
      new THREE.CylinderGeometry(isChibi ? 0.15 : 0.11, isChibi ? 0.2 : 0.14, isChibi ? 0.1 : 0.08, 22),
      isChibi ? chibiBlue : blueAccent
    );
    antennaPivot.add(antBase);
    const antStem = new THREE.Mesh(
      new THREE.CylinderGeometry(isChibi ? 0.04 : 0.028, isChibi ? 0.05 : 0.036, isChibi ? 0.34 : 0.34, 14),
      isChibi ? chibiBlue : darkMetal
    );
    antStem.position.set(0, 0.19, 0);
    antennaPivot.add(antStem);
    const antOrb = new THREE.Mesh(new THREE.SphereGeometry(isChibi ? 0.145 : 0.115, 24, 20), antennaOrbMat);
    antOrb.position.set(0, 0.4, 0);
    antennaPivot.add(antOrb);
    addComicOutline(antOrb, 1.14);

    // Óculos 3D (usados na expressão "learn")
    const glassesGroup = new THREE.Group();
    glassesGroup.position.set(0, 0.02, isChibi ? 0.84 : 0.94);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.25,
      roughness: 0.2,
      metalness: 0.3,
    });
    const lensL = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.036, 14, 32), glassMat);
    lensL.position.set(-0.27, 0, 0);
    const lensR = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.036, 14, 32), glassMat);
    lensR.position.set(0.27, 0, 0);
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 10), glassMat);
    bridge.rotation.z = Math.PI / 2;
    glassesGroup.add(lensL, lensR, bridge);
    glassesGroup.scale.setScalar(0.001);
    headGroup.add(glassesGroup);

    // ==================== PROPS 3D CONTEXTUAIS ====================
    const propsGroup = new THREE.Group();
    rootGroup.add(propsGroup);

    // 1) Coração 3D (love / lovestruck)
    const heartMat = new THREE.MeshPhysicalMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.28,
      roughness: 0.18,
      clearcoat: 0.9,
    });
    const heartMesh = new THREE.Mesh(createHeartGeometry(), heartMat);
    heartMesh.position.set(0, -0.25, 0.98);
    heartMesh.scale.setScalar(0.001);
    propsGroup.add(heartMesh);

    // 2) Lâmpada 3D brilhante (idea)
    const bulbGroup = new THREE.Group();
    bulbGroup.position.set(0.85, 1.75, 0.25);
    const bulbMat = new THREE.MeshPhysicalMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.15,
      roughness: 0.12,
      clearcoat: 1.0,
    });
    const bulbGlass = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 20), bulbMat);
    const bulbSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.12, 16), darkMetal);
    bulbSocket.position.set(0, -0.22, 0);
    bulbGroup.add(bulbGlass, bulbSocket);
    bulbGroup.scale.setScalar(0.001);
    propsGroup.add(bulbGroup);

    // 3) Engrenagem 3D giratória (work)
    const gearMesh = new THREE.Mesh(createGearGeometry(), blueAccent);
    gearMesh.position.set(1.12, 1.48, 0.05);
    gearMesh.scale.setScalar(0.001);
    propsGroup.add(gearMesh);

    // 4) Confetes 3D (party / cheer)
    const confettiGroup = new THREE.Group();
    const confettiColors = [0xfacc15, 0x22c55e, 0x38bdf8, 0xf43f5e, 0xa855f7, 0xf97316];
    const confettiItems = [];
    const confGeo = new THREE.BoxGeometry(0.11, 0.18, 0.025);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(
        confGeo,
        new THREE.MeshStandardMaterial({
          color: confettiColors[i % confettiColors.length],
          roughness: 0.3,
          emissive: confettiColors[i % confettiColors.length],
          emissiveIntensity: 0.2,
        })
      );
      const angle = (i / 14) * Math.PI * 2;
      const rad = 1.15 + (i % 3) * 0.22;
      confettiItems.push({ mesh: m, angle, rad, yOff: (i % 5) * 0.34 - 0.2, speed: 1.2 + (i % 4) * 0.35 });
      confettiGroup.add(m);
    }
    confettiGroup.scale.setScalar(0.001);
    propsGroup.add(confettiGroup);

    // 5) Badges flutuantes nítidos (Olá!, ?, !!, OK, Zzz, nuvem)
    const disposables = [];
    const registerBadge = (badge, pos, baseScale) => {
      badge.sprite.position.set(pos[0], pos[1], pos[2]);
      badge.sprite.scale.setScalar(0.001);
      badge.baseScale = baseScale;
      propsGroup.add(badge.sprite);
      disposables.push(badge.tex, badge.mat);
      return badge;
    };

    const helloBadge = registerBadge(
      makeSpriteBadge((ctx, w, h) => {
        ctx.fillStyle = '#2563eb';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.roundRect(18, 56, w - 36, h - 112, 64);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 72px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Olá!', w / 2, h / 2 + 4);
      }),
      [-1.08, 1.72, 0.3],
      0.95
    );

    const thinkBadge = registerBadge(
      makeSpriteBadge((ctx, w, h) => {
        ctx.font = '900 175px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 16;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText('?', w / 2, h / 2 + 10);
        ctx.fillStyle = '#2563eb';
        ctx.fillText('?', w / 2, h / 2 + 10);
      }),
      [0.98, 1.66, 0.3],
      0.78
    );

    const alertBadge = registerBadge(
      makeSpriteBadge((ctx, w, h) => {
        ctx.font = '900 170px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 16;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText('!!', w / 2, h / 2 + 8);
        ctx.fillStyle = '#facc15';
        ctx.fillText('!!', w / 2, h / 2 + 8);
      }),
      [1.05, 1.64, 0.35],
      0.86
    );

    const okBadge = registerBadge(
      makeSpriteBadge((ctx, w, h) => {
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 92, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(w * 0.31, h * 0.52);
        ctx.lineTo(w * 0.45, h * 0.66);
        ctx.lineTo(w * 0.7, h * 0.37);
        ctx.stroke();
      }),
      [-1.08, 1.56, 0.3],
      0.76
    );

    const sleepBadge = registerBadge(
      makeSpriteBadge((ctx) => {
        ctx.font = '900 72px system-ui, sans-serif';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 10;
        ctx.fillStyle = '#3b82f6';
        [
          ['z', 72, 190, 56],
          ['Z', 124, 134, 72],
          ['Z', 184, 72, 88],
        ].forEach(([ch, x, y, sz]) => {
          ctx.font = `900 ${sz}px system-ui, sans-serif`;
          ctx.strokeText(ch, x, y);
          ctx.fillText(ch, x, y);
        });
      }),
      [0.95, 1.72, 0.25],
      0.92
    );

    const sadBadge = registerBadge(
      makeSpriteBadge((ctx) => {
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(92, 108, 42, 0, Math.PI * 2);
        ctx.arc(136, 92, 48, 0, Math.PI * 2);
        ctx.arc(178, 112, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        [86, 126, 166].forEach((x, idx) => {
          ctx.beginPath();
          ctx.moveTo(x, 162 + idx * 8);
          ctx.lineTo(x - 10, 194 + idx * 8);
          ctx.stroke();
        });
      }),
      [-0.95, 1.74, 0.25],
      0.86
    );

    // ==================== TRACKING DO PONTEIRO ====================
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const targetLook = { x: 0, y: 0 };
    const curLook = { x: 0, y: 0 };

    const onPointer = (e) => {
      if (!track) return;
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.42;
      targetLook.x = clamp((e.clientX - cx) / (window.innerWidth * 0.42), -1, 1);
      targetLook.y = clamp((e.clientY - cy) / (window.innerHeight * 0.42), -1, 1);
    };

    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });

    // Estado de animação suave
    const clock = new THREE.Clock();
    let blinkTimer = 2.4;
    let blinkProgress = 0;
    let antVelX = 0;
    let antAngX = 0;
    let prevHeadY = 0;
    const targetColor = new THREE.Color(0x38bdf8);

    const animateScale = (obj, show, maxS = 1, speed = 0.14) => {
      const tgt = show ? maxS : 0.001;
      const next = lerp(obj.scale.x, tgt, speed);
      obj.scale.setScalar(next);
      obj.visible = next > 0.015;
    };

    let raf = 0;
    const tick = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const expr = exprRef.current || 'idle';
      const meta = MEGA_EXPRESSIONS[expr] || MEGA_EXPRESSIONS.idle;

      // Suavização do olhar
      const scale = (meta.trackScale ?? 1) * (reduceMotion ? 0.35 : 1);
      const followRate = 1 - Math.exp(-8.5 * dt);
      curLook.x = lerp(curLook.x, targetLook.x * scale, followRate);
      curLook.y = lerp(curLook.y, targetLook.y * scale, followRate);

      // Piscada natural
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkProgress += dt * 7.5;
        if (blinkProgress >= Math.PI) {
          blinkProgress = 0;
          blinkTimer = 2.8 + Math.random() * 2.8;
        }
      }
      const blinkAmt = expr === 'sleep' ? 1 : Math.sin(blinkProgress);

      // Atualiza textura LED do visor
      drawVisorFace(faceCtx, expr, curLook.x, curLook.y, blinkAmt, t);
      faceTex.needsUpdate = true;

      // Cor da antena
      targetColor.setHex(meta.antenna || 0x38bdf8);
      antennaOrbMat.color.lerp(targetColor, 0.12);
      antennaOrbMat.emissive.lerp(targetColor, 0.12);

      // Levitação + bounce por expressão
      let bobY = Math.sin(t * 2.4) * 0.08;
      let shakeX = 0;
      if (expr === 'cheer' || expr === 'party') bobY = Math.abs(Math.sin(t * 6.5)) * 0.18;
      else if (expr === 'laugh') bobY = Math.abs(Math.sin(t * 10.5)) * 0.12;
      else if (expr === 'alert') {
        bobY = 0.1 + Math.sin(t * 14) * 0.04;
        shakeX = Math.sin(t * 28) * 0.035;
      } else if (expr === 'angry') {
        shakeX = Math.sin(t * 24) * 0.025;
      } else if (expr === 'sleep') {
        bobY = Math.sin(t * 1.1) * 0.04 - 0.06;
      }

      rootGroup.position.y = lerp(rootGroup.position.y, bobY, 0.16);
      rootGroup.position.x = lerp(rootGroup.position.x, shakeX, 0.3);

      // Sombra acompanha altura
      const shadowScale = 1 - rootGroup.position.y * 0.45;
      shadowMesh.scale.set(shadowScale, shadowScale, 1);

      // Inclinação leve do corpo acompanhando o olhar
      bodyGroup.rotation.y = lerp(bodyGroup.rotation.y, curLook.x * 0.22, 0.12);
      bodyGroup.rotation.z = lerp(bodyGroup.rotation.z, -curLook.x * 0.06, 0.12);

      // Cabeça gira independentemente em 3D para olhar pro mouse!
      let headBiasX = 0;
      let headBiasZ = 0;
      if (expr === 'thinking') {
        headBiasZ = 0.16;
        headBiasX = -0.06;
      } else if (expr === 'sad') {
        headBiasX = 0.24;
      } else if (expr === 'sleep') {
        headBiasX = 0.3 + Math.sin(t * 1.1) * 0.05;
        headBiasZ = -0.14;
      } else if (expr === 'hello' || expr === 'ok') {
        headBiasZ = -0.08 + Math.sin(t * 3.5) * 0.04;
      } else if (expr === 'angry') {
        headBiasX = 0.12;
      }

      const targetHeadY = curLook.x * 0.56;
      const targetHeadX = curLook.y * 0.36 + headBiasX;
      const targetHeadZ = -curLook.x * 0.12 + headBiasZ;

      headGroup.rotation.y = lerp(headGroup.rotation.y, targetHeadY, 0.18);
      headGroup.rotation.x = lerp(headGroup.rotation.x, targetHeadX, 0.18);
      headGroup.rotation.z = lerp(headGroup.rotation.z, targetHeadZ, 0.16);

      // Física de mola na antena (balança conforme a cabeça vira!)
      const headVel = (headGroup.rotation.y - prevHeadY) / Math.max(dt, 0.008);
      prevHeadY = headGroup.rotation.y;
      antVelX += (-headVel * 0.16 - antAngX * 38 - antVelX * 6.5) * dt;
      antAngX = clamp(antAngX + antVelX * dt, -0.45, 0.45);
      antennaPivot.rotation.z = antAngX + Math.sin(t * 3.1) * 0.03;

      // ==================== POSES DOS BRAÇOS EM 3D ====================
      let lRx = 0.08;
      let lRz = -0.18 + Math.sin(t * 2.4) * 0.05;
      let rRx = 0.08;
      let rRz = 0.18 - Math.sin(t * 2.4) * 0.05;

      if (expr === 'hello') {
        lRx = -0.2;
        lRz = -2.35 + Math.sin(t * 10.5) * 0.34; // Acena animadamente!
        rRx = 0.12;
        rRz = 0.22;
      } else if (expr === 'cheer' || expr === 'party') {
        const pump = Math.sin(t * 9) * 0.24;
        lRx = -0.25;
        lRz = -2.45 + pump;
        rRx = -0.25;
        rRz = 2.45 - pump;
      } else if (expr === 'idea') {
        rRx = -0.3;
        rRz = 2.55 + Math.sin(t * 5) * 0.08;
        lRx = 0.12;
        lRz = -0.2;
      } else if (expr === 'ok') {
        lRx = -0.75;
        lRz = -0.95 + Math.sin(t * 4) * 0.08;
        rRx = 0.1;
        rRz = 0.2;
      } else if (expr === 'thinking') {
        lRx = -1.15;
        lRz = 0.55;
        rRx = 0.18;
        rRz = 0.22;
      } else if (expr === 'love' || expr === 'lovestruck') {
        lRx = -0.85;
        lRz = 0.52 + Math.sin(t * 4) * 0.05;
        rRx = -0.85;
        rRz = -0.52 - Math.sin(t * 4) * 0.05;
      } else if (expr === 'work') {
        lRx = -1.05 + Math.sin(t * 14) * 0.16;
        lRz = 0.32;
        rRx = -1.05 + Math.cos(t * 14) * 0.16;
        rRz = -0.32;
      } else if (expr === 'alert') {
        lRx = -1.25;
        lRz = -0.95;
        rRx = -1.25;
        rRz = 0.95;
      } else if (expr === 'angry') {
        lRx = -0.95 + Math.sin(t * 18) * 0.08;
        lRz = -0.35;
        rRx = -0.95 - Math.sin(t * 18) * 0.08;
        rRz = 0.35;
      } else if (expr === 'laugh') {
        lRx = -0.7 + Math.sin(t * 12) * 0.12;
        lRz = 0.42;
        rRx = -0.7 + Math.sin(t * 12) * 0.12;
        rRz = -0.42;
      } else if (expr === 'sad' || expr === 'sleep') {
        lRx = -0.35;
        lRz = 0.32;
        rRx = -0.35;
        rRz = -0.32;
      } else if (expr === 'learn') {
        lRx = -0.9;
        lRz = 0.4;
        rRx = -1.05;
        rRz = 0.95;
      }

      leftArmPivot.rotation.x = lerp(leftArmPivot.rotation.x, lRx, 0.16);
      leftArmPivot.rotation.z = lerp(leftArmPivot.rotation.z, lRz, 0.16);
      rightArmPivot.rotation.x = lerp(rightArmPivot.rotation.x, rRx, 0.16);
      rightArmPivot.rotation.z = lerp(rightArmPivot.rotation.z, rRz, 0.16);

      // ==================== PROPS 3D ANIMADOS ====================
      animateScale(glassesGroup, expr === 'learn', 1.0, 0.18);

      const showHeart = expr === 'love' || expr === 'lovestruck';
      animateScale(heartMesh, showHeart, 0.95 + Math.sin(t * 6.5) * 0.08, 0.16);
      heartMesh.rotation.y = Math.sin(t * 2.2) * 0.35;

      animateScale(bulbGroup, expr === 'idea', 1.0, 0.18);
      bulbGroup.position.y = 1.78 + Math.sin(t * 4.5) * 0.06;

      animateScale(gearMesh, expr === 'work', 1.0, 0.18);
      gearMesh.rotation.z = -t * 2.4;

      const showConfetti = expr === 'party' || expr === 'cheer';
      animateScale(confettiGroup, showConfetti, 1.0, 0.14);
      if (confettiGroup.visible) {
        confettiItems.forEach((c) => {
          const a = c.angle + t * 0.9;
          c.mesh.position.set(
            Math.cos(a) * c.rad,
            0.55 + Math.sin(t * c.speed + c.angle) * 0.65 + c.yOff,
            Math.sin(a) * 0.55
          );
          c.mesh.rotation.set(t * c.speed * 2, t * c.speed * 1.4, a);
        });
      }

      animateScale(helloBadge.sprite, expr === 'hello', helloBadge.baseScale, 0.18);
      animateScale(thinkBadge.sprite, expr === 'thinking', thinkBadge.baseScale, 0.18);
      animateScale(alertBadge.sprite, expr === 'alert', alertBadge.baseScale, 0.22);
      animateScale(okBadge.sprite, expr === 'ok', okBadge.baseScale, 0.18);
      animateScale(sleepBadge.sprite, expr === 'sleep', sleepBadge.baseScale, 0.14);
      animateScale(sadBadge.sprite, expr === 'sad', sadBadge.baseScale, 0.14);

      if (sleepBadge.sprite.visible) {
        sleepBadge.sprite.position.y = 1.72 + Math.sin(t * 1.8) * 0.1;
      }
      if (thinkBadge.sprite.visible) {
        thinkBadge.sprite.position.y = 1.66 + Math.sin(t * 3.2) * 0.07;
      }
      if (alertBadge.sprite.visible) {
        alertBadge.sprite.position.y = 1.64 + Math.abs(Math.sin(t * 9)) * 0.08;
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      faceTex.dispose();
      shadowTex.dispose();
      logoTex.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [model, size, track]);

  return (
    <div
      ref={mountRef}
      className={`mega-robot-3d ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label="Mega assistente 3D"
    />
  );
}
