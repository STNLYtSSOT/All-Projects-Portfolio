import { useEffect, useRef } from 'react';

interface GridBackgroundProps {
  isDarkMode: boolean;
  children: React.ReactNode;
  /** Stop animating, e.g. while a full-screen modal covers the page. */
  paused?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  opacity: number;
  pulseOffset: number;
}

const CONNECTION_DIST = 170;
const GRID_CELL = 80;
// One particle per this many pixels of screen. The old version spread 60
// particles over the WHOLE page, so only a handful were ever visible; this
// keeps a similar look on screen without simulating the ones nobody can see.
const AREA_PER_PARTICLE = 45000;
const MIN_PARTICLES = 14;
const MAX_PARTICLES = 40;
// Mobile browsers fire "resize" every time the address bar slides in or out
// (a ~50px height change). Height changes smaller than this are ignored so
// the canvas is not reallocated while the person scrolls.
const RESIZE_HEIGHT_TOLERANCE = 150;

const makeParticles = (width: number, height: number): Particle[] => {
  const count = Math.min(MAX_PARTICLES, Math.max(MIN_PARTICLES, Math.round((width * height) / AREA_PER_PARTICLE)));
  return Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.28,
    vy: (Math.random() - 0.5) * 0.28,
    size: Math.random() * 1.4 + 0.7,
    opacity: Math.random() * 0.35 + 0.25,
    pulseOffset: Math.random() * Math.PI * 2,
  }));
};

const drawGrid = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, scrollY: number, isDarkMode: boolean) => {
  // The canvas covers the screen, not the page. Shifting the lines by the
  // scroll position makes the grid move with the content as before.
  const offsetY = -(scrollY % GRID_CELL);
  const firstRow = Math.floor(scrollY / GRID_CELL);
  const cols = Math.ceil(w / GRID_CELL) + 1;
  const rows = Math.ceil(h / GRID_CELL) + 2;

  ctx.strokeStyle = isDarkMode ? 'rgba(148, 163, 184, 0.04)' : 'rgba(100, 116, 139, 0.07)';
  ctx.lineWidth = 0.5;

  // All lines in a single path, one stroke call.
  ctx.beginPath();
  for (let c = 0; c < cols; c++) {
    ctx.moveTo(c * GRID_CELL, 0);
    ctx.lineTo(c * GRID_CELL, h);
  }
  for (let r = 0; r < rows; r++) {
    const y = r * GRID_CELL + offsetY;
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  // Subtle pulsing dots at intersections only
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const pulse = Math.sin(t * 0.0007 + c * 0.31 + (r + firstRow) * 0.47) * 0.5 + 0.5;
      ctx.fillStyle = isDarkMode
        ? `rgba(56, 189, 248, ${0.12 * pulse})`
        : `rgba(99, 102, 241, ${0.10 * pulse})`;
      ctx.beginPath();
      ctx.arc(c * GRID_CELL, r * GRID_CELL + offsetY, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
};

const drawConnections = (ctx: CanvasRenderingContext2D, particles: Particle[], isDarkMode: boolean) => {
  // A plain colour per line instead of a gradient object per line: the lines
  // are only ~10% opaque so the gradient was barely visible, but creating
  // hundreds of gradients every frame was a steady source of garbage.
  for (let i = 0; i < particles.length; i++) {
    for (let j = i + 1; j < particles.length; j++) {
      const dx = particles[i].x - particles[j].x;
      const dy = particles[i].y - particles[j].y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < CONNECTION_DIST) {
        const strength = 1 - dist / CONNECTION_DIST;
        const alpha = strength * (isDarkMode ? 0.13 : 0.09) * 1.15;
        ctx.strokeStyle = isDarkMode ? `rgba(80, 160, 245, ${alpha})` : `rgba(80, 110, 241, ${alpha})`;
        ctx.lineWidth = strength * 0.7;
        ctx.beginPath();
        ctx.moveTo(particles[i].x, particles[i].y);
        ctx.lineTo(particles[j].x, particles[j].y);
        ctx.stroke();
      }
    }
  }
};

const drawParticles = (ctx: CanvasRenderingContext2D, particles: Particle[], t: number, isDarkMode: boolean) => {
  for (const p of particles) {
    const pulse = Math.sin(t * 0.001 + p.pulseOffset) * 0.3 + 0.7;
    const alpha = p.opacity * pulse;

    // Soft glow from two translucent discs (no gradient objects).
    ctx.fillStyle = isDarkMode ? `rgba(125, 211, 252, ${alpha * 0.06})` : `rgba(99, 102, 241, ${alpha * 0.05})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isDarkMode ? `rgba(125, 211, 252, ${alpha * 0.12})` : `rgba(99, 102, 241, ${alpha * 0.10})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isDarkMode ? `rgba(186, 230, 253, ${alpha})` : `rgba(99, 102, 241, ${alpha})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
};

export default function GridBackground({ isDarkMode, children, paused = false }: GridBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = !paused && !reduceMotion;
    let frameId = 0;
    let resizeTimer = 0;

    // The canvas is the size of the SCREEN (it is position: fixed below), not
    // the size of the whole page. It used to be as wide as the screen and as
    // tall as the entire scrollable page, which is millions of pixels that
    // had to be cleared, redrawn and re-uploaded to the GPU 60 times a
    // second. Turning a phone sideways makes the screen wider, which made
    // that bitmap even bigger.
    const applySize = (): boolean => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w === canvas.width && Math.abs(h - canvas.height) < RESIZE_HEIGHT_TOLERANCE) return false;
      canvas.width = w;
      canvas.height = h;
      return true;
    };

    // Particles are kept in a ref, so toggling dark mode or pausing does not
    // scatter them to new positions.
    if (particlesRef.current.length === 0) {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      particlesRef.current = makeParticles(canvas.width, canvas.height);
    } else if (applySize()) {
      particlesRef.current = makeParticles(canvas.width, canvas.height);
    }

    const draw = (t: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawGrid(ctx, canvas.width, canvas.height, t, window.scrollY, isDarkMode);
      drawConnections(ctx, particlesRef.current, isDarkMode);
      drawParticles(ctx, particlesRef.current, t, isDarkMode);
    };

    const step = () => {
      const w = canvas.width;
      const h = canvas.height;
      for (const p of particlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
      }
    };

    const loop = (t: number) => {
      step();
      draw(t);
      frameId = requestAnimationFrame(loop);
    };

    if (shouldAnimate) {
      frameId = requestAnimationFrame(loop);
    } else {
      // Paused, or the person asked their device for reduced motion:
      // draw one still frame and stop.
      draw(performance.now());
    }

    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (applySize()) {
          particlesRef.current = makeParticles(canvas.width, canvas.height);
          if (!shouldAnimate) draw(performance.now());
        }
      }, 150);
    };

    // Do not burn battery on a tab nobody is looking at.
    const onVisibility = () => {
      cancelAnimationFrame(frameId);
      if (!document.hidden && shouldAnimate) frameId = requestAnimationFrame(loop);
    };

    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frameId);
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isDarkMode, paused]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        minHeight: '100vh',
        backgroundColor: isDarkMode ? '#040c1e' : '#f4f7ff',
      }}
    >
      {/* Soft top bloom — sky blue, very subtle */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: '70%',
          height: '360px',
          background: isDarkMode
            ? 'radial-gradient(ellipse at center top, rgba(56,189,248,0.055) 0%, transparent 70%)'
            : 'radial-gradient(ellipse at center top, rgba(99,102,241,0.05) 0%, transparent 70%)',
          pointerEvents: 'none',
          zIndex: 1,
        }}
      />

      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      />

      <div style={{ position: 'relative', zIndex: 10, width: '100%' }}>
        {children}
      </div>
    </div>
  );
}
