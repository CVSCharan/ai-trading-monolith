import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface QuantFieldCanvasProps {
  /** Enables pointer-reactive camera parallax on interactive pages like LoginPage */
  interactive?: boolean;
}

interface OhlcBar {
  open: number;
  high: number;
  low: number;
  close: number;
}

interface TradePulse {
  active: boolean;
  age: number;
  x: number;
  y: number;
  bullish: boolean;
}

/**
 * Live Algorithmic Trading 3D Backdrop:
 * - Real-time scrolling OHLC candlestick tape with a live-ticking rightmost candle
 * - Dynamic 9 EMA (emerald) & 21 EMA (sky) curves computed from the live closes
 * - Automated crossover trade-taking signal rings & execution beams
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
    scene.fog = new THREE.FogExp2(0x020617, 0.045);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 1.5, 16);
    camera.lookAt(0, -0.2, -2);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Architectural Horizon Grid
    const gridHelper = new THREE.GridHelper(44, 44, 0x0ea5e9, 0x0f172a);
    gridHelper.position.y = -4.0;
    const gridMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.2;
    });
    rootGroup.add(gridHelper);

    // 2. Live Scrolling OHLC Candlestick Tape (44 bars)
    const BAR_COUNT = 44;
    const BAR_SPACING = 0.56;
    const TAPE_WIDTH = BAR_COUNT * BAR_SPACING;
    const START_X = -TAPE_WIDTH / 2;

    const bars: OhlcBar[] = [];
    let seedPrice = -0.3;
    for (let i = 0; i < BAR_COUNT; i++) {
      const open = seedPrice;
      const delta = Math.sin(i * 0.42) * 0.48 + Math.cos(i * 0.19) * 0.28;
      const close = open + delta;
      const high = Math.max(open, close) + 0.15 + ((i * 3) % 4) * 0.08;
      const low = Math.min(open, close) - 0.15 - ((i * 5) % 4) * 0.08;
      bars.push({ open, high, low, close });
      seedPrice = close;
    }

    const bodyGeo = new THREE.BoxGeometry(0.28, 1, 0.28);
    const bodyMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42 });
    const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, BAR_COUNT);

    const wickGeo = new THREE.BoxGeometry(0.045, 1, 0.045);
    const wickMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 });
    const wickMesh = new THREE.InstancedMesh(wickGeo, wickMat, BAR_COUNT);

    const bullColor = new THREE.Color(0x10b981);
    const bearColor = new THREE.Color(0xf43f5e);
    const activeColor = new THREE.Color(0x38bdf8);

    rootGroup.add(bodyMesh, wickMesh);

    // 3. Dynamic 9 EMA & 21 EMA Lines computed live from OHLC closes
    const ema9Positions = new Float32Array(BAR_COUNT * 3);
    const ema21Positions = new Float32Array(BAR_COUNT * 3);

    const ema9Geo = new THREE.BufferGeometry();
    ema9Geo.setAttribute('position', new THREE.BufferAttribute(ema9Positions, 3));
    const ema9Mat = new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.75 });
    const ema9Line = new THREE.Line(ema9Geo, ema9Mat);

    const ema21Geo = new THREE.BufferGeometry();
    ema21Geo.setAttribute('position', new THREE.BufferAttribute(ema21Positions, 3));
    const ema21Mat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 });
    const ema21Line = new THREE.Line(ema21Geo, ema21Mat);

    rootGroup.add(ema9Line, ema21Line);

    // Live-ticking cursor beacon at the rightmost active bar
    const beaconGeo = new THREE.SphereGeometry(0.11, 14, 14);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 });
    const liveBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    rootGroup.add(liveBeacon);

    // 4. Trade-Taking Execution Pulse Rings (triggered on 9/21 EMA crossovers)
    const PULSE_POOL = 6;
    const pulseRingGeo = new THREE.RingGeometry(0.22, 0.28, 32);
    const pulseBeamGeo = new THREE.BoxGeometry(0.03, 4.2, 0.03);
    const pulseMeshes: Array<{
      ring: THREE.Mesh;
      ringMat: THREE.MeshBasicMaterial;
      beam: THREE.Mesh;
      beamMat: THREE.MeshBasicMaterial;
      state: TradePulse;
    }> = [];

    for (let i = 0; i < PULSE_POOL; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      });
      const ring = new THREE.Mesh(pulseRingGeo, ringMat);
      ring.rotation.x = Math.PI * 0.35;

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0,
      });
      const beam = new THREE.Mesh(pulseBeamGeo, beamMat);

      rootGroup.add(ring, beam);
      pulseMeshes.push({
        ring,
        ringMat,
        beam,
        beamMat,
        state: { active: false, age: 0, x: 0, y: 0, bullish: true },
      });
    }

    const triggerTradePulse = (x: number, y: number, bullish: boolean) => {
      const slot = pulseMeshes.find((p) => !p.state.active) ?? pulseMeshes[0];
      slot.state = { active: true, age: 0, x, y, bullish };
      const hex = bullish ? 0x10b981 : 0xf43f5e;
      slot.ringMat.color.setHex(hex);
      slot.beamMat.color.setHex(hex);
    };

    // 5. Subtle Market Data Tick Particles
    const starCount = 100;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 30;
      starPos[i * 3 + 1] = Math.random() * 12 - 3.5;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 16 - 4;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.05,
      transparent: true,
      opacity: 0.35,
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
    let lastTime = performance.now();
    let barProgress = 0;
    let tickAccumulator = 0;
    let stepSeed = BAR_COUNT;
    let prevEmaDiff = 0;

    const BAR_DURATION = 1.15; // seconds per live candle
    const TICK_INTERVAL = 0.09; // live micro-ticks every 90ms

    const animate = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) * 0.001);
      lastTime = now;
      const t = now * 0.001;

      mouseX += (targetMouseX - mouseX) * 0.04;
      mouseY += (targetMouseY - mouseY) * 0.04;

      if (!prefersReducedMotion) {
        barProgress += dt / BAR_DURATION;
        tickAccumulator += dt;

        // Live micro-ticks on the rightmost forming candle
        if (tickAccumulator >= TICK_INTERVAL) {
          tickAccumulator = 0;
          const active = bars[BAR_COUNT - 1];
          const regimeWave = Math.sin(stepSeed * 0.28 + t * 0.4) * 0.14;
          const tick = (Math.random() - 0.49) * 0.22 + regimeWave * 0.25;
          active.close = Math.max(-2.6, Math.min(2.6, active.close + tick));
          active.high = Math.max(active.high, active.close);
          active.low = Math.min(active.low, active.close);
        }

        // Candle close -> shift tape left & open next candle
        if (barProgress >= 1) {
          barProgress -= 1;
          stepSeed += 1;
          const prevClose = bars[BAR_COUNT - 1].close;
          bars.shift();
          // Mean-reverting bias so tape stays centered in viewport
          const revertBias = -prevClose * 0.18;
          const nextClose = Math.max(-2.4, Math.min(2.4, prevClose + revertBias + (Math.random() - 0.5) * 0.3));
          bars.push({
            open: prevClose,
            high: Math.max(prevClose, nextClose) + 0.06,
            low: Math.min(prevClose, nextClose) - 0.06,
            close: nextClose,
          });

          // Shift active trade pulses left with the tape
          for (const p of pulseMeshes) {
            if (p.state.active) {
              p.state.x -= BAR_SPACING;
            }
          }
        }
      }

      const scrollOffset = barProgress * BAR_SPACING;

      // Update OHLC InstancedMeshes & compute 9/21 EMA live
      let e9 = bars[0].close;
      let e21 = bars[0].close;
      let latestE9 = e9;
      let latestE21 = e21;
      let latestX = 0;

      for (let i = 0; i < BAR_COUNT; i++) {
        const b = bars[i];
        const x = START_X + i * BAR_SPACING - scrollOffset;
        const isBull = b.close >= b.open;
        const bodyH = Math.max(0.06, Math.abs(b.close - b.open));
        const bodyMid = (b.open + b.close) / 2;
        const wickH = Math.max(0.12, b.high - b.low);
        const wickMid = (b.high + b.low) / 2;

        // Body
        dummy.position.set(x, bodyMid, -2.0);
        dummy.scale.set(1, bodyH, 1);
        dummy.updateMatrix();
        bodyMesh.setMatrixAt(i, dummy.matrix);

        // Wick
        dummy.position.set(x, wickMid, -2.0);
        dummy.scale.set(1, wickH, 1);
        dummy.updateMatrix();
        wickMesh.setMatrixAt(i, dummy.matrix);

        const col = i === BAR_COUNT - 1 ? activeColor : isBull ? bullColor : bearColor;
        bodyMesh.setColorAt(i, col);
        wickMesh.setColorAt(i, col);

        // 9 / 21 EMA
        e9 = e9 * 0.8 + b.close * 0.2;
        e21 = e21 * 0.909 + b.close * 0.091;

        ema9Positions[i * 3] = x;
        ema9Positions[i * 3 + 1] = e9;
        ema9Positions[i * 3 + 2] = -1.55;

        ema21Positions[i * 3] = x;
        ema21Positions[i * 3 + 1] = e21;
        ema21Positions[i * 3 + 2] = -1.7;

        if (i === BAR_COUNT - 1) {
          latestE9 = e9;
          latestE21 = e21;
          latestX = x;
          liveBeacon.position.set(x, b.close, -1.4);
          beaconMat.color.copy(isBull ? bullColor : bearColor);
        }
      }

      bodyMesh.instanceMatrix.needsUpdate = true;
      wickMesh.instanceMatrix.needsUpdate = true;
      if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
      if (wickMesh.instanceColor) wickMesh.instanceColor.needsUpdate = true;

      ema9Geo.attributes.position.needsUpdate = true;
      ema21Geo.attributes.position.needsUpdate = true;

      // Detect 9/21 EMA crossover on the live edge -> fire trade execution pulse
      const emaDiff = latestE9 - latestE21;
      if (!prefersReducedMotion && prevEmaDiff !== 0) {
        if (prevEmaDiff <= 0 && emaDiff > 0) {
          triggerTradePulse(latestX, latestE9, true);
        } else if (prevEmaDiff >= 0 && emaDiff < 0) {
          triggerTradePulse(latestX, latestE9, false);
        }
      }
      prevEmaDiff = emaDiff;

      // Animate active trade-taking signal rings & beams
      for (const p of pulseMeshes) {
        if (!p.state.active) continue;
        p.state.age += dt;
        const life = p.state.age / 2.2;
        if (life >= 1) {
          p.state.active = false;
          p.ringMat.opacity = 0;
          p.beamMat.opacity = 0;
          continue;
        }
        const scale = 1 + life * 4.5;
        p.ring.position.set(p.state.x, p.state.y, -1.45);
        p.ring.scale.set(scale, scale, 1);
        p.ringMat.opacity = (1 - life) * 0.75;

        p.beam.position.set(p.state.x, p.state.y, -1.6);
        p.beamMat.opacity = (1 - life) * 0.28;
      }

      stars.rotation.y = t * 0.012;

      camera.position.x = mouseX * 1.1;
      camera.position.y = 1.5 - mouseY * 0.45;
      camera.lookAt(0, -0.2, -2);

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
      bodyGeo.dispose();
      bodyMat.dispose();
      wickGeo.dispose();
      wickMat.dispose();
      ema9Geo.dispose();
      ema9Mat.dispose();
      ema21Geo.dispose();
      ema21Mat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      pulseRingGeo.dispose();
      pulseBeamGeo.dispose();
      for (const p of pulseMeshes) {
        p.ringMat.dispose();
        p.beamMat.dispose();
      }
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
