import * as THREE from 'three';
import { AU, BODIES, bodyPositions, eclipticRotation } from './solarsystem.js';

// Screen coordinates and pick() use CSS pixels. Positions stay in double precision;
// inverse frame rotation gives a true top-down view of the ecliptic, centred on the Sun.
export function createSpaceMap({ container, onPick = () => {}, compact = false }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'space-map';
  canvas.setAttribute('aria-label', 'Solar system map');
  container.append(canvas);
  const ctx = canvas.getContext('2d'), positions = new Map(), inverse = new THREE.Matrix3();
  const point = new THREE.Vector3(), hits = BODIES.map(body => ({ body, x: 0, y: 0, r: 0 }));
  const moonGroups = hits.map(parent => ({ parent, moons: hits.filter(h => h.body.parent === parent.body.id && parent.body.id !== 'sun') })).filter(g => g.moons.length);
  let width = 1, height = 1, zoom = 1, panX = 0, panY = 0, hover = null, drag = null;
  let state = {}, dirty = true, epoch = -1, nextDraw = 0;
  const ship = { x: 0, y: 0 }, local = { x: 0, y: 0 };
  const compressed = metres => Math.log1p(metres / AU * 5) / Math.log1p(32 * 5);
  function resize() {
    const rect = canvas.getBoundingClientRect(), d = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    if (w !== width || h !== height || canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      width = w; height = h; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); dirty = true;
    }
  }
  function project(pos, out) {
    point.copy(pos).sub(positions.get('sun')).applyMatrix3(inverse);
    const length = Math.hypot(point.x, point.y);
    const r = compressed(length) * Math.max(20, Math.min(width, height) / 2 - (compact ? 14 : 52)) * zoom;
    const x = width / 2 + panX + (length ? point.x / length * r : 0), y = height / 2 + panY - (length ? point.y / length * r : 0);
    if (out) { out.x = x; out.y = y; return out; }
    return [x, y];
  }
  const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
  function marker(x, y) {
    circle(x, y, 4); ctx.fillStyle = '#83ffcf'; ctx.fill();
    circle(x, y, 7); ctx.strokeStyle = '#83ffcf'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  function route(x, y, tx, ty) {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty);
    ctx.strokeStyle = '#ff8be9'; ctx.lineWidth = 1; ctx.stroke();
  }
  function drawCorner() {
    const shipPos = state.shipPos || positions.get('earth');
    let nearest = null, distance = Infinity, target = null;
    for (const hit of hits) {
      project(positions.get(hit.body.id), hit);
      hit.r = hit.body.id === 'sun' ? 4 : 2;
      if (hit.body.elements) {
        const r = compressed(hit.body.elements[0][0] * AU) * Math.max(20, Math.min(width, height) / 2 - 14);
        circle(width / 2, height / 2, r); ctx.strokeStyle = '#ffffff18'; ctx.lineWidth = 1; ctx.stroke();
      }
      if (hit.body.id === state.targetId) target = hit;
      if (hit.body.id === 'sun') continue;
      const d = shipPos.distanceTo ? shipPos.distanceTo(positions.get(hit.body.id)) :
        Math.hypot(shipPos.x - positions.get(hit.body.id).x, shipPos.y - positions.get(hit.body.id).y, shipPos.z - positions.get(hit.body.id).z);
      if (d < distance) { nearest = hit; distance = d; }
    }
    project(shipPos, ship);
    if (target) route(ship.x, ship.y, target.x, target.y);
    ctx.font = '9px Archivo, system-ui, sans-serif';
    for (const hit of hits) {
      const selected = hit === target;
      circle(hit.x, hit.y, selected ? 4 : hit.r);
      ctx.fillStyle = selected ? '#ff8be9' : '#' + hit.body.color.toString(16).padStart(6, '0'); ctx.fill();
      if (selected || hit === nearest) {
        ctx.fillStyle = selected ? '#ff8be9' : '#f2f5e9';
        ctx.fillText(hit.body.name, Math.max(2, Math.min(width - 54, hit.x + 5)), Math.max(8, Math.min(height - 8, hit.y + (selected ? -8 : 8))));
      }
    }
    marker(ship.x, ship.y);
    // Keep the system visible and show true, linear local distances in a small inset.
    if (!nearest || distance > nearest.body.radius * 50) return;
    const parentId = nearest.body.parent !== 'sun' ? nearest.body.parent : nearest.body.id;
    const centre = positions.get(parentId);
    let extent = Math.max(distance * 1.3, nearest.body.radius * 4);
    for (const hit of hits) if (hit.body.id === parentId || hit.body.parent === parentId) {
      extent = Math.max(extent, positions.get(hit.body.id).distanceTo(centre) * 1.25);
    }
    extent = Math.max(extent, Math.hypot(shipPos.x - centre.x, shipPos.y - centre.y, shipPos.z - centre.z) * 1.25);
    const size = Math.min(width, height) * .44, left = width - size - 4, top = height - size - 4;
    const scale = (size / 2 - 8) / extent;
    function localPoint(pos, out) {
      point.copy(pos).sub(centre).applyMatrix3(inverse);
      out.x = left + size / 2 + point.x * scale; out.y = top + size / 2 - point.y * scale;
    }
    ctx.fillStyle = '#091513'; ctx.fillRect(left, top, size, size);
    ctx.strokeStyle = '#83ffcf80'; ctx.lineWidth = 1; ctx.strokeRect(left, top, size, size);
    localPoint(shipPos, ship);
    if (target && (target.body.id === parentId || target.body.parent === parentId)) {
      localPoint(positions.get(target.body.id), local); route(ship.x, ship.y, local.x, local.y);
    }
    for (const hit of hits) if (hit.body.id === parentId || hit.body.parent === parentId) {
      localPoint(positions.get(hit.body.id), local);
      circle(local.x, local.y, Math.max(2, Math.min(7, hit.body.radius * scale)));
      ctx.fillStyle = hit === target ? '#ff8be9' : '#' + hit.body.color.toString(16).padStart(6, '0'); ctx.fill();
    }
    marker(ship.x, ship.y);
  }
  function draw(next = state) {
    if (compact) { const time = performance.now(); if (time < nextDraw) return; nextDraw = time + 250; }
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
    if (compact) { ctx.textBaseline = 'middle'; drawCorner(); return; }
    ctx.font = '12px Archivo, system-ui, sans-serif'; ctx.textBaseline = 'middle';
    const cx = width / 2 + panX, cy = height / 2 + panY;
    for (const hit of hits) {
      const b = hit.body;
      if (b.parent && b.parent !== 'sun') continue;
      [hit.x, hit.y] = project(positions.get(b.id));
      hit.r = b.id === 'sun' ? 10 : b.kind === 'gas' ? 7 : b.id === 'ceres' || b.id === 'vesta' ? 3 : 5;
      if (b.elements) {
        const r = compressed(b.elements[0][0] * AU) * Math.max(20, Math.min(width, height) / 2 - (compact ? 14 : 52)) * zoom;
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
  if (!compact) {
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
  }
  return { canvas, draw, pick, resize, zoomBy, reset() { zoom = 1; panX = panY = 0; dirty = true; draw(); } };
}
