import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface QuantFieldCanvasProps {
  /** Slightly intensifies wave motion on interactive pages like LoginPage */
  interactive?: boolean;
}

/**
 * Interactive 3D Quantitative Volatility Surface & Liquidity Particle Field.
 * Lazy-loaded so Three.js never bloats the main application bundle.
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
    scene.fog = new THREE.FogExp2(0x020617, 0.042);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    camera.position.set(0, 5.2, 13.5);
    camera.lookAt(0, 0.2, 0);

    // 1. Volatility Surface Grid (Wireframe + Vertex-colored Points)
    const segX = 48;
    const segY = 32;
    const planeGeo = new THREE.PlaneGeometry(30, 20, segX, segY);
    planeGeo.rotateX(-Math.PI / 2.25);

    const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
    const basePositions = new Float32Array(posAttr.array.length);
    basePositions.set(posAttr.array as Float32Array);

    const colors = new Float32Array(posAttr.count * 3);
    planeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      wireframe: true,
      transparent: true,
      opacity: 0.13,
    });
    const surfaceMesh = new THREE.Mesh(planeGeo, wireMat);
    surfaceMesh.position.y = -1.8;
    scene.add(surfaceMesh);

    const pointsMat = new THREE.PointsMaterial({
      size: 0.085,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const surfacePoints = new THREE.Points(planeGeo, pointsMat);
    surfacePoints.position.copy(surfaceMesh.position);
    scene.add(surfacePoints);

    // 2. Ambient Floating Liquidity Nodes
    const dustCount = 90;
    const dustGeo = new THREE.BufferGeometry();
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 26;
      dustPositions[i * 3 + 1] = Math.random() * 8 - 1.5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0x34d399,
      size: 0.06,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    const skyColor = new THREE.Color(0x0ea5e9);
    const emeraldColor = new THREE.Color(0x10b981);
    const tempColor = new THREE.Color();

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

    const updateWave = (t: number) => {
      const colorAttr = planeGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = basePositions[i * 3] ?? 0;
        const by = basePositions[i * 3 + 1] ?? 0;
        const bz = basePositions[i * 3 + 2] ?? 0;

        const wave1 = Math.sin(bx * 0.35 + t * 0.9) * Math.cos(bz * 0.35 + t * 0.7) * 0.85;
        const wave2 = Math.sin((bx + bz) * 0.22 - t * 0.55) * 0.45;
        const ripple = interactive
          ? Math.exp(-((bx - mouseX * 6) ** 2 + (bz - mouseY * 4) ** 2) * 0.04) * 0.75
          : 0;

        const elev = wave1 + wave2 + ripple;
        posAttr.setY(i, by + elev);

        const mix = THREE.MathUtils.clamp((elev + 1.1) / 2.4, 0, 1);
        tempColor.copy(skyColor).lerp(emeraldColor, mix);
        colorAttr.setXYZ(i, tempColor.r, tempColor.g, tempColor.b);
      }
      posAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
    };

    let rafId = 0;
    const startTime = performance.now();

    const animate = () => {
      const elapsed = (performance.now() - startTime) * 0.001;
      mouseX += (targetMouseX - mouseX) * 0.04;
      mouseY += (targetMouseY - mouseY) * 0.04;

      updateWave(elapsed);

      camera.position.x = mouseX * 1.1;
      camera.position.y = 5.2 - mouseY * 0.45;
      camera.lookAt(0, 0.2, 0);

      dustPoints.rotation.y = elapsed * 0.025;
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
      planeGeo.dispose();
      wireMat.dispose();
      pointsMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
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
