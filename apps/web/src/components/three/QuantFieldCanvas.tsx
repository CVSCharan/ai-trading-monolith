import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface QuantFieldCanvasProps {
  /** Enables pointer-reactive camera parallax on interactive pages like LoginPage */
  interactive?: boolean;
}

/**
 * Institutional FinTech 3D Backdrop:
 * - Holographic Quantitative Volatility Sphere (icosahedron wireframe + counter-rotating orbital rings)
 * - Stepped 3D Price-Action & Dual 9/21 EMA Laser Curves with traveling tick pulses
 * - Depth-plane Order-Book Bid/Ask Liquidity Columns
 * Lazy-loaded so Three.js never bloats the main bundle.
 */
export function QuantFieldCanvas({ interactive = true }: QuantFieldCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x020617, 0.048);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(0, 1.8, 15.5);
    camera.lookAt(0, 0, -2);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Subtle Architectural Horizon Grid
    const gridHelper = new THREE.GridHelper(40, 40, 0x0ea5e9, 0x0f172a);
    gridHelper.position.y = -3.8;
    const gridMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.22;
    });
    rootGroup.add(gridHelper);

    // 2. Central Holographic Volatility Sphere (Geometric Icosahedron + Orbital Rings)
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 0.3, -4.5);
    rootGroup.add(coreGroup);

    const icoGeo = new THREE.IcosahedronGeometry(3.4, 2);
    const icoMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      wireframe: true,
      transparent: true,
      opacity: 0.09,
    });
    const icoMesh = new THREE.Mesh(icoGeo, icoMat);
    coreGroup.add(icoMesh);

    const outerRingGeo = new THREE.RingGeometry(4.6, 4.63, 128);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.16,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = Math.PI * 0.38;
    coreGroup.add(outerRing);

    const innerRingGeo = new THREE.RingGeometry(3.9, 3.93, 96);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.18,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI * 0.28;
    innerRing.rotation.y = Math.PI * 0.18;
    coreGroup.add(innerRing);

    // 3. Authentic Stepped Price-Action Trajectory + Dual 9/21 EMA Curves (Static structure, traveling tick pulses)
    const pathPointsCount = 96;
    const priceCurvePts: THREE.Vector3[] = [];
    const ema9Pts: THREE.Vector3[] = [];
    const ema21Pts: THREE.Vector3[] = [];

    let priceY = -1.1;
    let e9 = -1.1;
    let e21 = -1.2;
    for (let i = 0; i < pathPointsCount; i++) {
      const u = i / (pathPointsCount - 1);
      const x = (u - 0.5) * 24;
      // Deterministic multi-regime price path (consolidation -> breakout -> trend -> pullback -> expansion)
      const drift = u < 0.25 ? 0.01 : u < 0.55 ? 0.065 : u < 0.7 ? -0.025 : 0.055;
      const micro = Math.sin(i * 1.7) * 0.16 + Math.cos(i * 0.65) * 0.12;
      priceY += drift + micro * 0.35;
      e9 = e9 * 0.78 + priceY * 0.22;
      e21 = e21 * 0.9 + priceY * 0.1;

      priceCurvePts.push(new THREE.Vector3(x, priceY, -1.6));
      ema9Pts.push(new THREE.Vector3(x, e9, -1.2));
      ema21Pts.push(new THREE.Vector3(x, e21, -1.4));
    }

    const buildLine = (pts: THREE.Vector3[], color: number, opacity: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      return { geo, mat, line: new THREE.Line(geo, mat) };
    };

    const priceLine = buildLine(priceCurvePts, 0x94a3b8, 0.22);
    const ema9Line = buildLine(ema9Pts, 0x10b981, 0.55);
    const ema21Line = buildLine(ema21Pts, 0x0ea5e9, 0.42);
    rootGroup.add(priceLine.line, ema9Line.line, ema21Line.line);

    // Traveling tick pulse nodes along the EMA9 & EMA21 curves
    const pulseGeo = new THREE.SphereGeometry(0.09, 12, 12);
    const pulseMat9 = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.9 });
    const pulseMat21 = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
    const pulseNode9 = new THREE.Mesh(pulseGeo, pulseMat9);
    const pulseNode21 = new THREE.Mesh(pulseGeo, pulseMat21);
    rootGroup.add(pulseNode9, pulseNode21);

    // 4. Order-Book Bid / Ask Liquidity Depth Bars on Horizon Plane
    const barCount = 36;
    const barGeo = new THREE.BoxGeometry(0.28, 1, 0.28);
    const barMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.26 });
    const depthBars = new THREE.InstancedMesh(barGeo, barMat, barCount);
    const emerald = new THREE.Color(0x10b981);
    const rose = new THREE.Color(0xf43f5e);

    const barSeeds: Array<{ x: number; z: number; baseH: number; phase: number; isBid: boolean }> = [];
    for (let i = 0; i < barCount; i++) {
      const isBid = i < barCount / 2;
      const idx = isBid ? i : i - barCount / 2;
      const x = isBid ? -2.2 - idx * 0.58 : 2.2 + idx * 0.58;
      const z = -2.6 - (idx % 3) * 0.85;
      const baseH = 0.45 + ((idx * 7) % 5) * 0.35;
      barSeeds.push({ x, z, baseH, phase: idx * 0.65, isBid });
      depthBars.setColorAt(i, isBid ? emerald : rose);
    }
    if (depthBars.instanceColor) depthBars.instanceColor.needsUpdate = true;
    rootGroup.add(depthBars);

    // 5. Crisp Starfield / Market Data Constellation
    const starCount = 120;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 32;
      starPos[i * 3 + 1] = Math.random() * 14 - 4;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 18 - 4;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.055,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    rootGroup.add(stars);

    let targetMouseX = 0;
    let targetMouseY = 0;
    let mouseX = 0;
    let mouseY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      targetMouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetMouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    if (interactive) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const dummy = new THREE.Object3D();
    let rafId = 0;
    const startTime = performance.now();

    const sampleCurve = (pts: THREE.Vector3[], progress: number, target: THREE.Vector3) => {
      const scaled = progress * (pts.length - 1);
      const idx = Math.floor(scaled);
      const next = Math.min(pts.length - 1, idx + 1);
      const frac = scaled - idx;
      target.lerpVectors(pts[idx], pts[next], frac);
    };

    const animate = () => {
      const t = (performance.now() - startTime) * 0.001;
      mouseX += (targetMouseX - mouseX) * 0.04;
      mouseY += (targetMouseY - mouseY) * 0.04;

      // Rotate geometric volatility sphere & orbital rings
      icoMesh.rotation.y = t * 0.07;
      icoMesh.rotation.x = t * 0.03;
      outerRing.rotation.z = t * 0.09;
      innerRing.rotation.z = -t * 0.12;

      // Subtle breathing on order-book depth bars (pinned to floor, no floating waves)
      for (let i = 0; i < barCount; i++) {
        const b = barSeeds[i];
        const h = b.baseH + Math.sin(t * 1.4 + b.phase) * 0.16;
        dummy.position.set(b.x, -3.8 + h / 2, b.z);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        depthBars.setMatrixAt(i, dummy.matrix);
      }
      depthBars.instanceMatrix.needsUpdate = true;

      // Traveling market-tick pulses along EMA9 & EMA21 curves
      const prog9 = (t * 0.14) % 1;
      const prog21 = ((t * 0.14) + 0.5) % 1;
      sampleCurve(ema9Pts, prog9, pulseNode9.position);
      sampleCurve(ema21Pts, prog21, pulseNode21.position);

      stars.rotation.y = t * 0.015;

      // Smooth camera parallax
      camera.position.x = mouseX * 1.3;
      camera.position.y = 1.8 - mouseY * 0.55;
      camera.lookAt(0, -0.2, -3);

      renderer.render(scene, camera);

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(animate);
      }
    };

    animate();
    setReady(true);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      if (interactive) {
        window.removeEventListener('pointermove', handlePointerMove);
      }
      gridHelper.dispose();
      icoGeo.dispose();
      icoMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      priceLine.geo.dispose();
      priceLine.mat.dispose();
      ema9Line.geo.dispose();
      ema9Line.mat.dispose();
      ema21Line.geo.dispose();
      ema21Line.mat.dispose();
      pulseGeo.dispose();
      pulseMat9.dispose();
      pulseMat21.dispose();
      barGeo.dispose();
      barMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [interactive]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 transition-opacity duration-700 ${
        ready ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
}
