import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface QuantFieldCanvasProps {
  /** Enables pointer-reactive camera parallax on interactive pages like LoginPage */
  interactive?: boolean;
}

/**
 * 3D Quantitative Trading Matrix:
 * - Instanced 3D emerald/rose candlesticks with wicks pulsing in depth
 * - Dual 9/21 EMA glowing ribbons flowing through the price action
 * - Orbital strike-ladder ring & drifting order-flow particles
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

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 100);
    camera.position.set(0, 2.8, 14.5);
    camera.lookAt(0, 0, 0);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Subtle Floor Perspective Grid (Trading Depth Plane)
    const gridHelper = new THREE.GridHelper(34, 34, 0x0ea5e9, 0x1e293b);
    gridHelper.position.y = -3.4;
    const gridMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.16;
    });
    rootGroup.add(gridHelper);

    // 2. 3D Candlesticks (Instanced Bodies + Wicks across 2 depth rows)
    const candleCount = 44;
    const bodyGeo = new THREE.BoxGeometry(0.24, 1, 0.24);
    const bodyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.42,
    });
    const candleBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, candleCount);

    const wickGeo = new THREE.BoxGeometry(0.035, 1, 0.035);
    const wickMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.35,
    });
    const candleWicks = new THREE.InstancedMesh(wickGeo, wickMat, candleCount);

    const emerald = new THREE.Color(0x10b981);
    const rose = new THREE.Color(0xf43f5e);
    const sky = new THREE.Color(0x0ea5e9);

    interface CandleSeed {
      x: number;
      z: number;
      phase: number;
      baseHeight: number;
      bullish: boolean;
    }
    const seeds: CandleSeed[] = [];
    for (let i = 0; i < candleCount; i++) {
      const col = i % 22;
      const row = Math.floor(i / 22);
      const x = (col - 10.5) * 0.92;
      const z = row === 0 ? -1.5 : -4.2;
      const bullish = Math.sin(col * 0.7 + row * 1.4) >= -0.15;
      seeds.push({
        x,
        z,
        phase: col * 0.42 + row * 1.1,
        baseHeight: 0.65 + (Math.abs(Math.sin(col * 1.3 + row)) * 1.5),
        bullish,
      });
      candleBodies.setColorAt(i, bullish ? emerald : rose);
    }
    if (candleBodies.instanceColor) {
      candleBodies.instanceColor.needsUpdate = true;
    }
    rootGroup.add(candleBodies);
    rootGroup.add(candleWicks);

    // 3. Dual 9/21 EMA Flowing Ribbons
    const ribbonPointsCount = 80;
    const buildRibbon = (colorHex: number, opacity: number) => {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(ribbonPointsCount * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
      });
      return { geo, mat, line: new THREE.Line(geo, mat), positions };
    };

    const ema9 = buildRibbon(0x34d399, 0.72); // Fast 9 EMA (emerald)
    const ema21 = buildRibbon(0x38bdf8, 0.55); // Slow 21 EMA (sky)
    rootGroup.add(ema9.line);
    rootGroup.add(ema21.line);

    // 4. Orbital Options Strike-Ladder Rings in deep background
    const ringGeo = new THREE.RingGeometry(5.6, 5.66, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.14,
    });
    const strikeRing = new THREE.Mesh(ringGeo, ringMat);
    strikeRing.position.set(0, 0.4, -6.5);
    rootGroup.add(strikeRing);

    const innerRingGeo = new THREE.RingGeometry(4.2, 4.24, 72);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.12,
    });
    const innerStrikeRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerStrikeRing.position.set(0, 0.4, -6.5);
    rootGroup.add(innerStrikeRing);

    // 5. Drifting Order-Flow Particles
    const particleCount = 110;
    const particleGeo = new THREE.BufferGeometry();
    const particlePos = new Float32Array(particleCount * 3);
    const particleColors = new Float32Array(particleCount * 3);
    const tempColor = new THREE.Color();

    for (let i = 0; i < particleCount; i++) {
      particlePos[i * 3] = (Math.random() - 0.5) * 26;
      particlePos[i * 3 + 1] = Math.random() * 9 - 3.2;
      particlePos[i * 3 + 2] = (Math.random() - 0.5) * 16 - 2;
      tempColor.copy(i % 3 === 0 ? emerald : sky);
      particleColors[i * 3] = tempColor.r;
      particleColors[i * 3 + 1] = tempColor.g;
      particleColors[i * 3 + 2] = tempColor.b;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
    const particleMat = new THREE.PointsMaterial({
      size: 0.065,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    rootGroup.add(particles);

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

    const animate = () => {
      const t = (performance.now() - startTime) * 0.001;
      mouseX += (targetMouseX - mouseX) * 0.045;
      mouseY += (targetMouseY - mouseY) * 0.045;

      // Update 3D candlesticks & wicks
      for (let i = 0; i < candleCount; i++) {
        const s = seeds[i];
        const trendY = Math.sin(s.x * 0.28 + t * 0.65) * 1.1 + Math.cos(s.z * 0.5 + t * 0.4) * 0.35;
        const bodyH = Math.max(0.28, s.baseHeight + Math.sin(t * 1.3 + s.phase) * 0.45);
        const wickH = bodyH + 0.75 + Math.abs(Math.cos(t * 0.9 + s.phase)) * 0.5;

        dummy.position.set(s.x, trendY - 0.6, s.z);
        dummy.scale.set(1, bodyH, 1);
        dummy.updateMatrix();
        candleBodies.setMatrixAt(i, dummy.matrix);

        dummy.position.set(s.x, trendY - 0.6, s.z);
        dummy.scale.set(1, wickH, 1);
        dummy.updateMatrix();
        candleWicks.setMatrixAt(i, dummy.matrix);
      }
      candleBodies.instanceMatrix.needsUpdate = true;
      candleWicks.instanceMatrix.needsUpdate = true;

      // Update Dual 9/21 EMA ribbons
      for (let i = 0; i < ribbonPointsCount; i++) {
        const u = i / (ribbonPointsCount - 1);
        const x = (u - 0.5) * 22;
        const y9 = Math.sin(x * 0.28 + t * 0.65) * 1.15 + Math.cos(x * 0.55 - t * 0.9) * 0.22 - 0.3;
        const y21 = Math.sin(x * 0.26 + t * 0.52 - 0.4) * 0.95 - 0.55;

        ema9.positions[i * 3] = x;
        ema9.positions[i * 3 + 1] = y9;
        ema9.positions[i * 3 + 2] = -0.9;

        ema21.positions[i * 3] = x;
        ema21.positions[i * 3 + 1] = y21;
        ema21.positions[i * 3 + 2] = -1.2;
      }
      (ema9.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (ema21.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // Subtle orbital ring tilt
      strikeRing.rotation.z = t * 0.08;
      strikeRing.rotation.x = Math.PI * 0.12 + mouseY * 0.1;
      innerStrikeRing.rotation.z = -t * 0.11;
      innerStrikeRing.rotation.x = -Math.PI * 0.08 + mouseY * 0.08;

      // Gentle upward order-flow particle drift
      const pAttr = particleGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        let py = pAttr.getY(i) + 0.008;
        if (py > 5.8) py = -3.2;
        pAttr.setY(i, py);
      }
      pAttr.needsUpdate = true;

      // Camera parallax
      camera.position.x = mouseX * 1.4;
      camera.position.y = 2.6 - mouseY * 0.65;
      camera.lookAt(0, -0.2, -1.5);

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
      bodyGeo.dispose();
      bodyMat.dispose();
      wickGeo.dispose();
      wickMat.dispose();
      ema9.geo.dispose();
      ema9.mat.dispose();
      ema21.geo.dispose();
      ema21.mat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      gridHelper.dispose();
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
