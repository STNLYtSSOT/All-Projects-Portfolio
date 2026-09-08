import { useEffect, useRef } from 'react';

interface GridBackgroundProps {
  isDarkMode: boolean;
  children: React.ReactNode;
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

export default function GridBackground({ isDarkMode, children }: GridBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const PARTICLE_COUNT = 60;
    const CONNECTION_DIST = 170;
    const GRID_CELL = 80;

    const getFullHeight = () =>
      Math.max(wrapper.scrollHeight, document.documentElement.scrollHeight, window.innerHeight);

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = getFullHeight();
    };

    const initParticles = () => {
      particlesRef.current = Array.from({ length: PARTICLE_COUNT }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.28,
        vy: (Math.random() - 0.5) * 0.28,
        size: Math.random() * 1.4 + 0.7,
        opacity: Math.random() * 0.35 + 0.25,
        pulseOffset: Math.random() * Math.PI * 2,
      }));
    };

    const drawGrid = (t: number) => {
      const cols = Math.ceil(canvas.width / GRID_CELL) + 1;
      const rows = Math.ceil(canvas.height / GRID_CELL) + 1;

      ctx.strokeStyle = isDarkMode
        ? 'rgba(148, 163, 184, 0.04)'
        : 'rgba(100, 116, 139, 0.07)';
      ctx.lineWidth = 0.5;

      for (let c = 0; c < cols; c++) {
        ctx.beginPath();
        ctx.moveTo(c * GRID_CELL, 0);
        ctx.lineTo(c * GRID_CELL, canvas.height);
        ctx.stroke();
      }
      for (let r = 0; r < rows; r++) {
        ctx.beginPath();
        ctx.moveTo(0, r * GRID_CELL);
        ctx.lineTo(canvas.width, r * GRID_CELL);
        ctx.stroke();
      }

      // Subtle pulsing dots at intersections only
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const pulse = Math.sin(t * 0.0007 + c * 0.31 + r * 0.47) * 0.5 + 0.5;
          ctx.beginPath();
          ctx.arc(c * GRID_CELL, r * GRID_CELL, 0.9, 0, Math.PI * 2);
          ctx.fillStyle = isDarkMode
            ? `rgba(56, 189, 248, ${0.12 * pulse})`
            : `rgba(99, 102, 241, ${0.10 * pulse})`;
          ctx.fill();
        }
      }
    };

    const drawConnections = (particles: Particle[]) => {
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < CONNECTION_DIST) {
            const strength = 1 - dist / CONNECTION_DIST;
            const alpha = strength * (isDarkMode ? 0.13 : 0.09);
            const grad = ctx.createLinearGradient(
              particles[i].x, particles[i].y,
              particles[j].x, particles[j].y
            );
            if (isDarkMode) {
              grad.addColorStop(0, `rgba(56, 189, 248, ${alpha})`);
              grad.addColorStop(0.5, `rgba(99, 102, 241, ${alpha * 1.3})`);
              grad.addColorStop(1, `rgba(56, 189, 248, ${alpha})`);
            } else {
              grad.addColorStop(0, `rgba(99, 102, 241, ${alpha})`);
              grad.addColorStop(0.5, `rgba(59, 130, 246, ${alpha * 1.3})`);
              grad.addColorStop(1, `rgba(99, 102, 241, ${alpha})`);
            }
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.strokeStyle = grad;
            ctx.lineWidth = strength * 0.7;
            ctx.stroke();
          }
        }
      }
    };

    const drawParticles = (particles: Particle[], t: number) => {
      particles.forEach((p) => {
        const pulse = Math.sin(t * 0.001 + p.pulseOffset) * 0.3 + 0.7;
        const alpha = p.opacity * pulse;

        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 5);
        glow.addColorStop(0, isDarkMode
          ? `rgba(125, 211, 252, ${alpha * 0.28})`
          : `rgba(99, 102, 241, ${alpha * 0.2})`);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 5, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = isDarkMode
          ? `rgba(186, 230, 253, ${alpha})`
          : `rgba(99, 102, 241, ${alpha})`;
        ctx.fill();
      });
    };

    const animate = (t: number) => {
      const newH = getFullHeight();
      if (Math.abs(canvas.height - newH) > 10) {
        canvas.height = newH;
        initParticles();
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawGrid(t);

      const particles = particlesRef.current;
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
      });

      drawConnections(particles);
      drawParticles(particles, t);

      animationRef.current = requestAnimationFrame(animate);
    };

    resize();
    initParticles();
    animationRef.current = requestAnimationFrame(animate);

    const handleResize = () => { resize(); initParticles(); };
    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(animationRef.current);
      window.removeEventListener('resize', handleResize);
    };
  }, [isDarkMode]);

  return (
    <div
      ref={wrapperRef}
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
        style={{
          position: 'absolute',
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


