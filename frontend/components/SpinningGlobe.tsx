'use client';

import { useEffect, useRef } from 'react';

// Illustrative payment points. The amounts are example prices in each local currency.
const CITIES = [
  { name: 'London', lat: 51.5, lon: -0.1, label: '£45' },
  { name: 'New York', lat: 40.7, lon: -74, label: '$48' },
  { name: 'Paris', lat: 48.9, lon: 2.3, label: '€35' },
  { name: 'Toronto', lat: 43.7, lon: -79.4, label: 'CA$65' },
  { name: 'Sydney', lat: -33.9, lon: 151.2, label: 'A$72' },
  { name: 'Tokyo', lat: 35.7, lon: 139.7, label: '¥6,800' },
  { name: 'Dubai', lat: 25.2, lon: 55.3, label: 'AED 180' },
  { name: 'São Paulo', lat: -23.5, lon: -46.6, label: 'R$240' },
];

// Pairs of cities joined by an arc, by index into CITIES.
const ARCS: [number, number][] = [
  [0, 1],
  [0, 2],
  [4, 5],
  [6, 0],
  [3, 7],
  [1, 7],
];

const SIZE = 480;
const MAX_TILT = 1.1;
const RAD = Math.PI / 180;
const INK = '#eef4fb';
const ARC = '#7ec8ff';
const GRID = 'rgba(148, 196, 240, 0.16)';

type Vec = [number, number, number];
type View = { yaw: number; pitch: number };

const toVec = (lat: number, lon: number): Vec => [
  Math.cos(lat * RAD) * Math.sin(lon * RAD),
  Math.sin(lat * RAD),
  Math.cos(lat * RAD) * Math.cos(lon * RAD),
];

// Turns a point on the globe into the viewer's frame: turn around the vertical axis (yaw), then tilt (pitch).
// The third value is positive when the point faces the viewer.
const toView = ([x, y, z]: Vec, { yaw, pitch }: View): Vec => {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
};

// Points along the great-circle arc between two unit vectors, lifted off the surface in the middle.
const arcPoint = (a: Vec, b: Vec, t: number): Vec => {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const omega = Math.acos(dot);
  const s = Math.sin(omega) || 1;
  const lift = 1 + 0.3 * Math.sin(Math.PI * t);
  const wa = (Math.sin((1 - t) * omega) / s) * lift;
  const wb = (Math.sin(t * omega) / s) * lift;
  return [wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]];
};

type Point = { x: number; y: number; z: number };

const roundedRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

// Cuts a polyline where it slips behind the globe, so coasts and routes meet the edge cleanly.
const frontSegments = (points: Point[]): Point[][] => {
  const segments: Point[][] = [];
  let current: Point[] = [];
  const horizon = (a: Point, b: Point): Point => {
    const t = a.z / (a.z - b.z);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 0 };
  };
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a.z > 0) current.push(a);
    if (!b) break;
    const aFront = a.z > 0;
    const bFront = b.z > 0;
    if (aFront !== bFront) {
      const edge = horizon(a, b);
      current.push(edge);
      if (!bFront && current.length > 1) segments.push(current);
      current = bFront ? [edge] : [];
    }
  }
  if (current.length > 1) segments.push(current);
  return segments;
};

const traceSegments = (ctx: CanvasRenderingContext2D, segments: Point[][]) => {
  ctx.beginPath();
  for (const segment of segments) {
    segment.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  }
  ctx.stroke();
};

const draw = (ctx: CanvasRenderingContext2D, view: View, time: number, land: Vec[][]) => {
  const c = SIZE / 2;
  const R = SIZE * 0.4;
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const project = (v: Vec): Point => {
    const [x, y, z] = toView(v, view);
    return { x: c + R * x, y: c - R * y, z };
  };

  // Soft atmosphere, drawn before the sphere so the rim reads as light rather than a hard disc.
  const atmosphere = ctx.createRadialGradient(c, c, R * 0.92, c, c, R * 1.22);
  atmosphere.addColorStop(0, 'rgba(90, 168, 255, 0)');
  atmosphere.addColorStop(0.55, 'rgba(126, 200, 255, 0.22)');
  atmosphere.addColorStop(1, 'rgba(126, 200, 255, 0)');
  ctx.beginPath();
  ctx.arc(c, c, R * 1.22, 0, Math.PI * 2);
  ctx.fillStyle = atmosphere;
  ctx.fill();

  const ocean = ctx.createRadialGradient(c - R * 0.42, c - R * 0.48, R * 0.05, c, c, R * 1.05);
  ocean.addColorStop(0, '#1d3d66');
  ocean.addColorStop(0.55, '#10243f');
  ocean.addColorStop(1, '#070e1a');
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fillStyle = ocean;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = GRID;
  ctx.lineWidth = 0.7;
  for (let lon = -180; lon < 180; lon += 20) {
    const pts: Point[] = [];
    for (let lat = -80; lat <= 80; lat += 2) pts.push(project(toVec(lat, lon)));
    traceSegments(ctx, frontSegments(pts));
  }
  for (let lat = -60; lat <= 60; lat += 20) {
    const pts: Point[] = [];
    for (let lon = -180; lon <= 180; lon += 2) pts.push(project(toVec(lat, lon)));
    traceSegments(ctx, frontSegments(pts));
  }

  // A coast that slips behind the globe is closed along the rim, so the country stays filled to the edge.
  const alongRim = (a: Point, b: Point): Point[] => {
    const angle = (p: Point) => Math.atan2(p.y - c, p.x - c);
    let delta = angle(b) - angle(a);
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 28)));
    const pts: Point[] = [];
    for (let i = 1; i < steps; i++) {
      const t = angle(a) + (delta * i) / steps;
      pts.push({ x: c + Math.cos(t) * R, y: c + Math.sin(t) * R, z: 0 });
    }
    return pts;
  };

  for (const ring of land) {
    for (const segment of frontSegments(ring.map(project))) {
      if (segment.length < 2) continue;
      const endsOnRim = segment[0].z === 0 && segment[segment.length - 1].z === 0;
      const outline = endsOnRim ? [...segment, ...alongRim(segment[segment.length - 1], segment[0])] : segment;
      if (outline.length < 3) continue;
      ctx.beginPath();
      outline.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(198, 224, 250, 0.34)';
      ctx.fill();
      ctx.beginPath();
      segment.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = 'rgba(226, 240, 255, 0.9)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  const sheen = ctx.createRadialGradient(c - R * 0.38, c - R * 0.46, 0, c - R * 0.05, c - R * 0.08, R * 0.95);
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.4, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(190, 220, 255, 0.55)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const vectors = CITIES.map((city) => toVec(city.lat, city.lon));
  ctx.save();
  ctx.shadowColor = 'rgba(126, 200, 255, 0.85)';
  ctx.shadowBlur = 8;
  ARCS.forEach(([from, to], index) => {
    const samples: Point[] = [];
    for (let i = 0; i <= 64; i++) samples.push(project(arcPoint(vectors[from], vectors[to], i / 64)));
    ctx.strokeStyle = ARC;
    ctx.lineWidth = 1.35;
    traceSegments(ctx, frontSegments(samples));

    const t = (time * 0.08 + index * 0.17) % 1;
    const dot = project(arcPoint(vectors[from], vectors[to], t));
    if (dot.z > 0) {
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#f4fbff';
      ctx.fill();
    }
  });
  ctx.restore();

  const placed: { x: number; y: number; w: number; h: number }[] = [];
  CITIES.forEach((city, index) => {
    const p = project(vectors[index]);
    if (p.z <= 0) return;

    const pulse = 0.5 + 0.5 * Math.sin(time * 1.8 + index * 0.9);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4 + pulse * 8, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(126,200,255,${0.15 + 0.4 * (1 - pulse)})`;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#f4fbff';
    ctx.fill();
    ctx.strokeStyle = ARC;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (p.z < 0.35) return;
    const text = `${city.label} paid`;
    ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const width = ctx.measureText(text).width + 28;
    const height = 22;
    const x = p.x + 10;
    const y = p.y - 28;
    const overlaps = placed.some((b) => x < b.x + b.w + 8 && x + width + 8 > b.x && y < b.y + b.h + 8 && y + height + 8 > b.y);
    if (overlaps) return;
    placed.push({ x, y, w: width, h: height });
    roundedRect(ctx, x, y, width, height, 6);
    ctx.fillStyle = 'rgba(7, 14, 26, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(143, 193, 239, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 11, y + height / 2, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = '#7dffa1';
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 19, y + height / 2 + 0.5);
  });
};

export default function SpinningGlobe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landRef = useRef<Vec[][]>([]);
  const viewRef = useRef<View>({ yaw: 0.6, pitch: 0.35 });

  // Country outlines, loaded once from the public folder.
  useEffect(() => {
    let cancelled = false;
    fetch('/geo/countries-110m.json')
      .then((response) => (response.ok ? response.json() : []))
      .then((rings: [number, number][][]) => {
        if (cancelled) return;
        landRef.current = rings.map((ring) => ring.map(([lon, lat]) => toVec(lat, lon)));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let lastMove = performance.now();
    let lastInteraction = -Infinity;
    let yawVel = 0;
    let pitchVel = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMove = performance.now();
      yawVel = 0;
      pitchVel = 0;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const dt = Math.max(0.008, (now - lastMove) / 1000);
      const view = viewRef.current;
      const dyaw = (e.clientX - lastX) * 0.005;
      const dpitch = (e.clientY - lastY) * 0.005;
      view.yaw += dyaw;
      view.pitch = Math.max(-MAX_TILT, Math.min(MAX_TILT, view.pitch + dpitch));
      yawVel = dyaw / dt;
      pitchVel = dpitch / dt;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMove = now;
      lastInteraction = now;
    };
    const onUp = () => {
      dragging = false;
      canvas.style.cursor = 'grab';
      lastInteraction = performance.now();
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // Dragging keeps the globe under the pointer. After release it coasts, then eases back into a slow spin.
      if (!dragging) {
        const idleFor = (now - lastInteraction) / 1000;
        const target = !reduceMotion && idleFor > 0.8 ? 0.1 : 0;
        yawVel += (target - yawVel) * Math.min(1, dt * 1.6);
        pitchVel *= Math.exp(-dt * 3.4);
        const view = viewRef.current;
        view.yaw += yawVel * dt;
        view.pitch = Math.max(-MAX_TILT, Math.min(MAX_TILT, view.pitch + pitchVel * dt));
      }
      draw(ctx, viewRef.current, now / 1000, landRef.current);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="A globe you can drag to turn, showing payments arriving from customers in London, New York, Paris, Toronto, Sydney, Tokyo, Dubai and São Paulo"
      className="mx-auto aspect-square w-full max-w-[480px] cursor-grab touch-pan-y select-none [filter:drop-shadow(0_22px_36px_rgba(12,28,52,0.28))]"
    />
  );
}
