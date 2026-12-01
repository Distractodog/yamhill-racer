import * as THREE from 'three';
import { AU, BODIES, bodyPositions, eclipticRotation } from './solarsystem.js';

// Screen coordinates and pick() use CSS pixels. Positions stay in double precision;
// inverse frame rotation gives a true top-down view of the ecliptic, centred on the Sun.
export function createSpaceMap({ container, onPick = () => {} }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'space-map';
  canvas.setAttribute('aria-label', 'Solar system map');
  container.append(canvas);
  const ctx = canvas.getContext('2d'), positions = new Map(), inverse = new THREE.Matrix3();
  const point = new THREE.Vector3(), hits = BODIES.map(body => ({ body, x: 0, y: 0, r: 0 }));
  const moonGroups = hits.map(parent => ({ parent, moons: hits.filter(h => h.body.parent === parent.body.id && parent.body.id !== 'sun') })).filter(g => g.moons.length);
  let width = 1, height = 1, zoom = 1, panX = 0, panY = 0, hover = null, drag = null;
  let state = {}, dirty = true, epoch = -1;
  const compressed = metres => Math.log1p(metres / AU * 5) / Math.log1p(32 * 5);
  function resize() {
    const rect = canvas.getBoundingClientRect(), d = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    if (w !== width || h !== height || canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      width = w; height = h; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); dirty = true;
    }
  }
  function project(pos) {
    point.copy(pos).sub(positions.get('sun')).applyMatrix3(inverse);
    const length = Math.hypot(point.x, point.y);
    const r = compressed(length) * Math.max(20, Math.min(width, height) / 2 - 52) * zoom;
    return [width / 2 + panX + (length ? point.x / length * r : 0), height / 2 + panY - (length ? point.y / length * r : 0)];
  }
  const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
  function draw(next = state) {
    // State may contain mutable vectors supplied by the flight loop.
    if (next.shipPos?.x !== lastX || next.shipPos?.y !== lastY || next.shipPos?.z !== lastZ || next.targetId !== lastTarget) {
      dirty = true; lastX = next.shipPos?.x; lastY = next.shipPos?.y; lastZ = next.shipPos?.z; lastTarget = next.targetId;
    }
    state = next; resize();
    const now = Date.now(), second = Math.floor(now / 1000);
    if (epoch !== second) { bodyPositions(now, positions); eclipticRotation(now, inverse).transpose(); epoch = second; dirty = true; }
    if (!dirty) return;
    dirty = false;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.fillStyle = '#14201e'; ctx.fillRect(0, 0, width, height);
    ctx.font = '12px system-ui, sans-serif'; ctx.textBaseline = 'middle';
    const cx = width / 2 + panX, cy = height / 2 + panY;
    for (const hit of hits) {
      const b = hit.body;
      if (b.parent && b.parent !== 'sun') continue;
      [hit.x, hit.y] = project(positions.get(b.id));
      hit.r = b.id === 'sun' ? 10 : b.kind === 'gas' ? 7 : b.id === 'ceres' || b.id === 'vesta' ? 3 : 5;
      if (b.elements) {
        const r = compressed(b.elements[0][0] * AU) * Math.max(20, Math.min(width, height) / 2 - 52) * zoom;
        circle(cx, cy, r); ctx.strokeStyle = '#ffffff18'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
    // Moon groups are schematic satellites beside each planet; expand as the view zooms.
    for (const { parent, moons } of moonGroups) {
      for (let i = 0; i < moons.length; i++) {
        const hit = moons[i], angle = -Math.PI / 2 + i * Math.PI * 2 / moons.length;
        const r = (zoom >= 2 ? 32 : 16) + (moons.length === 1 ? 4 : 0);
        hit.x = parent.x + Math.cos(angle) * r; hit.y = parent.y + Math.sin(angle) * r; hit.r = zoom >= 2 ? 3.5 : 2;
      }
    }
    for (const hit of hits) {
      const b = hit.body, selected = state.targetId === b.id, hovered = hover === b.id;
      circle(hit.x, hit.y, hit.r); ctx.fillStyle = '#' + b.color.toString(16).padStart(6, '0'); ctx.fill();
      if (selected || hovered) { circle(hit.x, hit.y, hit.r + 5); ctx.strokeStyle = selected ? '#ff2fd6' : '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
      const moon = b.parent && b.parent !== 'sun';
      if ((!moon || zoom >= 3 || selected || hovered) && hit.x >= 0 && hit.x <= width && hit.y >= 0 && hit.y <= height) {
        ctx.fillStyle = selected ? '#ff8be9' : '#f2f5e9'; ctx.fillText(b.name, hit.x + hit.r + 7, hit.y + (moon ? 5 : -10));
      }
    }
    const [x, y] = project(state.shipPos || positions.get('earth'));
    ctx.strokeStyle = '#83ffcf'; ctx.lineWidth = 2;
    circle(x, y, 11); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.stroke();
    ctx.fillStyle = '#83ffcf'; ctx.fillText('You', x + 14, y + 14);
    ctx.fillStyle = '#bdc9c2'; ctx.fillText('Ecliptic view · not to scale', 16, height - 20);
    ctx.fillText('Click a body to navigate · scroll to zoom · drag to move', 16, 26);
  }
  let lastX, lastY, lastZ, lastTarget;
  function pick(x, y) {
    let best = null, distance = Infinity;
    for (const hit of hits) {
      const d = Math.hypot(hit.x - x, hit.y - y);
      if (d <= Math.max(hit.r + 4, 7) && d < distance) { best = hit.body.id; distance = d; }
    }
    return best;
  }
  const coords = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function zoomBy(factor, x = width / 2, y = height / 2) {
    const next = Math.max(.5, Math.min(32, zoom * factor)), f = next / zoom;
    panX = x - width / 2 - (x - width / 2 - panX) * f;
    panY = y - height / 2 - (y - height / 2 - panY) * f;
    zoom = next; dirty = true; draw();
  }
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * .002), ...coords(e)); }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || drag) return;
    const [x, y] = coords(e); drag = { id: e.pointerId, x, y, startX: x, startY: y, moved: false };
    canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', e => {
    const [x, y] = coords(e);
    if (drag && drag.id === e.pointerId) {
      panX += x - drag.x; panY += y - drag.y;
      drag.moved ||= Math.hypot(x - drag.startX, y - drag.startY) >= 6;
      drag.x = x; drag.y = y; dirty = true;
    } else { const id = pick(x, y); if (id !== hover) { hover = id; dirty = true; canvas.title = hits.find(h => h.body.id === id)?.body.name || ''; } }
    draw();
  });
  const end = e => { if (drag?.id === e.pointerId) { drag = null; canvas.classList.remove('drag'); } };
  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return;
    const click = !drag.moved; end(e);
    if (click) { const id = pick(...coords(e)); if (id) onPick(id); }
  });
  canvas.addEventListener('pointercancel', end); canvas.addEventListener('lostpointercapture', end);
  return { draw, pick, resize, zoomBy, reset() { zoom = 1; panX = panY = 0; dirty = true; draw(); } };
}
