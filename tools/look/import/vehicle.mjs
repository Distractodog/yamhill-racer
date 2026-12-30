// Makes a game vehicle from a model made by somebody else:
//   node tools/look/import/vehicle.mjs <settings.mjs> <source.glb>
// The settings (stealth.mjs is one) say how the source is laid over the old vehicle, what each of its parts is made of,
// how fine each level is and where its lamps are. No picture and no name of the source goes into the file; the tool stops
// if it finds one, or if the file or a level is too large.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readGlb } from './glb.mjs';
import { simplify } from './simplify.mjs';
import { pack } from './pack.mjs';

const [settings, source] = process.argv.slice(2), S = (await import(pathToFileURL(resolve(settings)))).default, glb = readGlb(source, { time: S.time }), t0 = Date.now(), wheelParts = S.wheel?.parts || /^$/;
const named = S.nameOf || (q => q.name.replace(/_[^_]*_\d+$/, '')), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => a.map((v, k) => v - b[k]), unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

// a part bent by `place`: its light directions follow from how the place around each corner is bent
function placed(q, place) {
  // even: laid over with one scale for all directions
  if (S.even) { const p = new Float64Array(q.index.length * 3), N = new Float64Array(p.length); q.index.forEach((j, i) => { p.set(place(...q.p.subarray(j * 3, j * 3 + 3)), i * 3); N.set(q.n.subarray(j * 3, j * 3 + 3), i * 3); }); return { name: named(q), path: q.path, p, n: N }; }
  const n = q.index.length, p = new Float64Array(n * 3), N = new Float64Array(n * 3), h = .02;
  const done = new Map(); q.index.forEach((j, i) => {
    let r = done.get(j); if (!r) {
      const a = [...q.p.subarray(j * 3, j * 3 + 3)], m = [...q.n.subarray(j * 3, j * 3 + 3)], at = place(...a), side = Math.abs(m[0]) < .8 ? [1, 0, 0] : [0, 1, 0], u = unit(cross(m, side)), v = cross(m, u);
      const step = d => sub(place(...a.map((x, k) => x + d[k] * h)), place(...a.map((x, k) => x - d[k] * h))); r = [at, unit(cross(step(u), step(v)))]; done.set(j, r);
    } for (let k = 0; k < 3; k++) { p[i * 3 + k] = r[0][k]; N[i * 3 + k] = r[1][k]; } });
  return { name: named(q), p, n: N };
}
const only = (q, keep) => { const p = [], n = []; for (let t = 0; t < q.p.length; t += 9) { const m = [0, 1, 2].map(k => (q.p[t + k] + q.p[t + 3 + k] + q.p[t + 6 + k]) / 3); const f = [0, 1, 2].map(k => (q.n[t + k] + q.n[t + 3 + k] + q.n[t + 6 + k]) / 3); if (keep(...m, ...f)) for (let k = 0; k < 9; k++) { p.push(q.p[t + k]); n.push(q.n[t + k]); } } return { ...q, p: Float64Array.from(p), n: Float64Array.from(n) }; };
const joined = list => { const total = list.reduce((s, q) => s + q.p.length, 0), p = new Float64Array(total), n = new Float64Array(total), tag = new Uint16Array(total / 9); let at = 0; for (const q of list) { p.set(q.p, at); n.set(q.n, at); tag.set(q.tag, at / 9); at += q.p.length; } return { p, n, tag }; };
const box = p => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); } return [lo, hi]; };

const rule = name => S.parts.find(r => r[0].test(name)), unknown = glb.parts.filter(q => !rule(named(q)) && !wheelParts.test(named(q))); if (unknown.length) throw new Error('no rule for ' + unknown.map(named));
const shell = glb.parts.filter(q => !wheelParts.test(named(q))).map(q => { const part = placed(q, S.place), r = rule(part.name)[1]; return { ...(r.keep ? only(part, r.keep) : part), rule: r, bone: 0 }; });
// ---- what moves: a number for every part, and where its hinge is
const bones = (S.bones || []).map(b => ({ ...b }));
{ const list = glb.parts.filter(q => !wheelParts.test(named(q))); list.forEach((q, i) => bones.forEach((b, k) => { if (q.path.split('/').includes(b.from) && (!b.parts || b.parts.test(named(q)))) shell[i].bone = k + 1; })); }
if (bones.length) {
  const axes = m => [0, 4, 8].map(k => unit([m[k], m[k + 1], m[k + 2]])), times = (A, B) => { const o = [0, 1, 2].map(c => [0, 1, 2].map(r => A.reduce((s, a, k) => s + a[r] * B[k][c], 0))); return o; };      // (columns; B turned back)
  const quat = c => { const [a, b, d] = c, t = a[0] + b[1] + d[2], q = t > 0 ? [b[2] - d[1], d[0] - a[2], a[1] - b[0], 1 + t] : a[0] > b[1] && a[0] > d[2] ? [1 + a[0] - b[1] - d[2], a[1] + b[0], d[0] + a[2], b[2] - d[1]] : b[1] > d[2] ? [a[1] + b[0], 1 - a[0] + b[1] - d[2], b[2] + d[1], d[0] - a[2]] : [d[0] + a[2], b[2] + d[1], 1 - a[0] - b[1] + d[2], a[1] - b[0]], l = Math.hypot(...q); return q.map(v => +(v / l).toFixed(5)); };
  const at = m => S.place(m[12], m[13], m[14]).map(v => +v.toFixed(4)), rest = glb.places, all = [...new Set([...S.keyTimes, ...S.swingTimes])].map(t => [t, readGlb(source, { time: t }).places]);
  for (const b of bones) {
    const turn = m => quat(times(axes(m), axes(rest[b.from])));
    if (b.centre) { const q = shell.filter(q => b.centre.test(q.name)), [lo, hi] = box(q.flatMap(q => [...q.p])); b.at = lo.map((v, k) => +((v + hi[k]) / 2).toFixed(4)); b.r = +((hi[1] - lo[1]) / 2).toFixed(4); b.w = +(hi[0] - lo[0]).toFixed(4); } else b.at = at(rest[b.from]);
    if (b.keys) b.keys = S.keyTimes.map(t => { const m = all.find(a => a[0] === t)[1][b.from]; return [...at(m), ...turn(m)]; });
    if (b.swing) { let most = [0, 0, 0, 1]; for (const t of S.swingTimes) { const q = turn(all.find(a => a[0] === t)[1][b.from]); if (Math.abs(q[3]) < Math.abs(most[3])) most = q; } const e = unit(most.slice(0, 3)), s = e.reduce((s, v, k) => s + v * b.swing[k], 0) < 0 ? -1 : 1; b.axis = e.map(v => +(v * s).toFixed(4)); }
    b.on = b.on ? bones.findIndex(o => o.name === b.on) + 1 : 0; for (const k of ['from', 'parts', 'centre', 'swing']) delete b[k];
  }
}
// a flat cut through what does not move, so that its two sides can be told apart afterwards
if (S.cut !== undefined) { const z = S.place(0, 0, S.cut)[2]; for (const q of shell) if (!q.bone) { const P = [], N = [], add = l => { for (let i = 2; i < l.length; i++) for (const c of [l[0], l[i - 1], l[i]]) { P.push(...c.slice(0, 3)); N.push(...unit(c.slice(3))); } }; for (let t = 0; t < q.p.length; t += 9) { const c = [0, 3, 6].map(k => [...q.p.subarray(t + k, t + k + 3), ...q.n.subarray(t + k, t + k + 3)]), side = c.map(v => v[2] - z); if (side.every(v => v >= 0) || side.every(v => v <= 0)) { add(c); continue; } for (const s of [1, -1]) { const l = []; c.forEach((v, i) => { const w = c[(i + 1) % 3], a = side[i] * s, b = side[(i + 1) % 3] * s; if (a >= 0) l.push(v); if (a * b < 0) { const e = v.map((x, k) => x + (w[k] - x) * a / (a - b)); e[2] = z; l.push(e); } }); add(l); } } q.p = Float64Array.from(P); q.n = Float64Array.from(N); } }
const surfaces = Object.keys(S.surfaces), roleOf = tag => S.surfaces[surfaces[tag]][0], parts = [], counts = [];

S.levels.forEach((level, i) => {
  const by = new Map(); counts[i] = 0;
  for (const q of shell) {
    const of = q.rule.at?.[i] ?? q.rule, name = Array.isArray(of) ? of[0] : of.is ?? q.rule.is, share = (of.share ?? q.rule.share ?? 1) * level.share; if (of === false || q.rule.till !== undefined && i > q.rule.till) continue;
    const count = q.p.length / 9, number = n => { const k = surfaces.indexOf(n); if (k < 0) throw new Error(`${q.name}: no surface ${n}`); return k; }, pick = typeof name === 'function' ? name : null;
    // (a rule may choose by place and light, face by face)
    const tags = new Uint8Array(count); if (pick) for (let t = 0; t < count; t++) { const m = [0, 1, 2].map(k => (q.p[t * 9 + k] + q.p[t * 9 + 3 + k] + q.p[t * 9 + 6 + k]) / 3), e = [0, 3].map(o => [0, 1, 2].map(k => q.p[t * 9 + 3 + o + k] - q.p[t * 9 + k])); tags[t] = number(pick(...m, ...unit(cross(...e)))); } else tags.fill(number(name));
    const fine = simplify({ p: q.p, n: q.n, tag: tags }, { target: Math.max(level.least, Math.round(count * share)), most: (of.off ?? q.rule.off ?? 1) * level.off }); counts[i] += fine.tag.length;
    for (const role of new Set(Array.from(fine.tag, roleOf))) { const keep = Array.from(fine.tag.keys()).filter(t => roleOf(fine.tag[t]) === role), take = a => { const o = new Float32Array(keep.length * 9); keep.forEach((t, k) => o.set(a.subarray(t * 9, t * 9 + 9), k * 9)); return o; }; if (!by.has(role)) by.set(role, []); by.get(role).push({ p: take(fine.p), n: take(fine.n), tag: Uint16Array.from(keep, t => fine.tag[t] + q.bone * 256) }); } if (process.env.V) console.log(i, q.name, pick ? '(by face)' : name, count, '→', fine.tag.length);
  }
  for (const [role, list] of by) parts.push({ name: role, level: i, ...joined(list) });
});

// ---- one wheel: turned upright, its middle at 0, its outer face toward +x; `r` and `w` are set by the game
if (S.wheel) {
const W = S.wheel, rims = glb.parts.filter(q => W.use.test(named(q))).map(q => { const P = [], N = []; for (let t = 0; t < q.index.length; t += 3) { const c = [0, 1, 2].map(k => q.index[t + k]); if (c.reduce((s, j) => s + q.p[j * 3], 0) < 0) continue; for (const j of c) for (let k = 0; k < 3; k++) { P.push(q.p[j * 3 + k]); N.push(q.n[j * 3 + k]); } } return { p: P, n: N }; });
{
  const all = rims.flatMap(q => q.p), n = all.length / 3, [lo, hi] = box(all), c = lo.map((v, k) => (v + hi[k]) / 2);
  // the axis: the direction in which a turned thing is unlike the other two (found by repeated solving, from x)
  const M = Array(9).fill(0), mean = [0, 0, 0]; for (let i = 0; i < all.length; i++) mean[i % 3] += all[i] / n; for (let i = 0; i < all.length; i += 3) { const d = [0, 1, 2].map(k => all[i + k] - mean[k]); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a * 3 + b] += d[a] * d[b] / n; }
  let axis = [1, 0, 0]; for (let i = 0; i < 60; i++) { const shift = M[0] * 1.0001, m = M.map((v, k) => v - (k % 4 ? 0 : shift)), det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]), inv = [m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4], m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5], m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]].map(v => v / det); axis = unit([0, 1, 2].map(a => inv[a * 3] * axis[0] + inv[a * 3 + 1] * axis[1] + inv[a * 3 + 2] * axis[2])); } if (axis[0] < 0) axis = axis.map(v => -v);
  const Z = unit(cross(axis, [0, 1, 0])), Y = cross(Z, axis), turn = v => [axis, Y, Z].map(e => e[0] * v[0] + e[1] * v[1] + e[2] * v[2]);
  let R = 0, x0 = 1e9, x1 = -1e9; const flat = []; for (let i = 0; i < all.length; i += 3) flat.push(turn([0, 1, 2].map(k => all[i + k] - c[k]))); { const y = flat.map(v => v[1]), z = flat.map(v => v[2]), my = (Math.min(...y.slice(0, 1e5)) + Math.max(...y.slice(0, 1e5))) / 2, mz = (Math.min(...z.slice(0, 1e5)) + Math.max(...z.slice(0, 1e5))) / 2; for (const v of flat) { v[1] -= my; v[2] -= mz; R = Math.max(R, Math.hypot(v[1], v[2])); x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); } }
  // x −1 … 1 across the wheel, the rest in shares of the rim's radius
  const P = Float64Array.from(flat.flatMap(([x, y, z]) => [(x - (x0 + x1) / 2) / (x1 - x0) * 2 * W.half, y / R * W.r, z / R * W.r])), N = Float64Array.from(rims.flatMap(q => q.n)); for (let i = 0; i < N.length; i += 3) { const v = turn([N[i], N[i + 1], N[i + 2]]), s = unit([v[0] * (x1 - x0) / 2 / W.half, v[1] * R / W.r, v[2] * R / W.r]); N.set(s, i); }
  S.wheel.levels.forEach((target, i) => { const f = simplify({ p: P, n: N, tag: new Uint8Array(P.length / 9).fill(surfaces.indexOf(W.is)) }, { target, most: i ? .010 : .0005 }); parts.push({ name: 'rim', level: i, ...f }); counts[i] += f.tag.length * 4; });
  console.log('wheel: axis', axis.map(v => v.toFixed(3)).join(' '), 'width/radius', ((x1 - x0) / R).toFixed(3));
}
}

// ---- lamps: their shapes laid on whatever is outermost there, seen along z
const ray = (x, y, dir, list) => { let best = null; for (const q of list) for (let t = 0; t < q.p.length; t += 9) { const p = q.p, ax = p[t] - x, ay = p[t + 1] - y, bx = p[t + 3] - x, by = p[t + 4] - y, cx = p[t + 6] - x, cy = p[t + 7] - y, u = bx * cy - by * cx, v = cx * ay - cy * ax, w = ax * by - ay * bx, s = u + v + w; if (Math.abs(s) < 1e-12 || u / s < -1e-6 || v / s < -1e-6 || w / s < -1e-6) continue; const z = (u * p[t + 2] + v * p[t + 5] + w * p[t + 8]) / s; if (best === null || z * dir > best * dir) best = z; } return best; };
const lift = .004, onto = (x, y, dir) => { const z = ray(x, y, dir, shell); if (z === null) throw new Error(`a lamp's corner is beside the car: ${x.toFixed(3)} ${y.toFixed(3)}`); return [x, y, z + dir * lift].map(v => +v.toFixed(4)); };
// (small enough to follow the glass)
const small = c => { const d = [0, 1, 2].map(i => Math.hypot(c[i][0] - c[(i + 1) % 3][0], c[i][1] - c[(i + 1) % 3][1])), i = d.indexOf(Math.max(...d)); if (d[i] < .045) return [c]; const [a, b, e] = [c[i], c[(i + 1) % 3], c[(i + 2) % 3]], h = a.map((v, k) => (v + b[k]) / 2); return [...small([a, h, e]), ...small([h, b, e])]; };
const lamps = S.lamps?.({ onto,
  // a lamp's own faces (left side), moved out onto its glass
  faces(match, dir) { const out = []; for (const q of shell) if (match.test(q.name)) for (let t = 0; t < q.p.length; t += 9) { const whole = [0, 3, 6].map(k => [q.p[t + k], q.p[t + k + 1]]); if (whole[0][0] + whole[1][0] + whole[2][0] <= 0) continue; const m = [0, 1, 2].reduce((s, k) => s + q.n[t + k * 3 + 2], 0) * dir; if (m < .3) continue; for (const c of small(whole)) try { const at = c.map(([x, y]) => onto(x, y, dir)); const f = cross(sub(at[1], at[0]), sub(at[2], at[0])); out.push(...(f[2] * dir < 0 ? [at[0], at[2], at[1]] : at)); } catch {} } return out; } });

// ---- the highest a tyre's top may come in its arch
const arches = S.hubs?.map(({ y, z, r, x: [a, b] }) => { let rise = 1; for (const q of shell) if (q.rule.is !== 'liner') for (let i = 0; i < q.p.length; i += 3) { const x = Math.abs(q.p[i]), dz = q.p[i + 2] - z, dy = q.p[i + 1] - y; if (x < a || x > b || Math.abs(dz) >= r || dy < 0) continue; rise = Math.min(rise, dy - Math.sqrt(r * r - dz * dz)); } return +(y + r + rise - .005).toFixed(3); });
const mirror = shell.filter(q => S.mirror?.test(q.name)).map(q => box(q.p.filter((_, i) => q.p[i - i % 3] > 0)))[0];
// the mirror's glass is a tilted plane: z = a + b x + c y, from its faces that look back
if (mirror) { const q = shell.find(q => S.mirror.test(q.name)), rows = []; for (let i = 0; i < q.p.length; i += 3) if (q.p[i] > 0 && q.n[i + 2] < -.8) rows.push([1, q.p[i], q.p[i + 1], q.p[i + 2]]); const M = [0, 1, 2].map(a => [0, 1, 2, 3].map(b => rows.reduce((s, r) => s + r[a] * r[b], 0))); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (j !== i) { const f = M[j][i] / M[i][i]; M[j] = M[j].map((v, k) => v - f * M[i][k]); } mirror.push(M.map((r, i) => +(r[3] / r[i]).toFixed(4))); const X = rows.map(r => r[1]), Y = rows.map(r => r[2]); mirror[0] = [Math.min(...X), Math.min(...Y), 0]; mirror[1] = [Math.max(...X), Math.max(...Y), 0]; }
const [lo, hi] = box(joined(shell.map(q => ({ ...q, tag: new Uint8Array(q.p.length / 9) }))).p), top = (x, z) => { x += .0007; let best = -9; for (const q of shell) if (S.decalOn ? !q.bone && /Body/.test(q.name) : q.rule.is === 'paint') for (let t = 0; t < q.p.length; t += 9) { const p = q.p, ax = p[t] - x, ay = p[t + 2] - z, bx = p[t + 3] - x, by = p[t + 5] - z, cx = p[t + 6] - x, cy = p[t + 8] - z, u = bx * cy - by * cx, v = cx * ay - cy * ax, w = ax * by - ay * bx, s = u + v + w; if (Math.abs(s) < 1e-8 || u / s < 0 || v / s < 0 || w / s < 0) continue; best = Math.max(best, (u * p[t + 1] + v * p[t + 4] + w * p[t + 7]) / s); } return best; };
// livery: a flat sheet that rests on the skin's highest places
const decals = (S.decals || []).map(([w, h, x, z]) => { const a = top(x, z + h / 2), b = top(x, z - h / 2), tilt = Math.atan2(b - a, h), y0 = (a + b) / 2; let up = 0; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const dz = j / 8 * h; up = Math.max(up, top(x + i / 8 * w, z + dz) - (y0 - dz * (b - a) / h)); } return [w, h / Math.cos(tilt), x, +(y0 + up + .003).toFixed(4), z, +(-Math.PI / 2 + tilt).toFixed(4)]; });

const file = pack(parts, { surfaces: S.surfaces, lamps, wheels: S.hubs?.map(({ r, w }) => ({ r, w })), arches, mirror, decals, cabin: S.cabin, bones: bones.length ? bones : undefined, spots: S.spots && Object.fromEntries(Object.entries(S.spots).map(([k, [x, z]]) => [k, [x, +top(x, z).toFixed(4), z]])) }), text = file.toString('latin1').toLowerCase(), head = text.slice(8, 8 + file.readUInt32LE(4));
for (const word of S.forbidden) if ((word.length < 5 ? head : text).includes(word)) throw new Error(`"${word}" stands in the file`); if (/\x89PNG\r\n|\xff\xd8\xff[^]{0,4}(JFIF|Exif)|RIFF[^]{4}WEBP/.test(file.toString('latin1'))) throw new Error('a picture stands in the file');
counts.forEach((n, i) => { const [a, b] = S.levels[i].range; if (n < a || n > b) console.log(`! level ${i} has ${n} triangles, wanted ${a}–${b}`); }); if (file.length > 3e6) throw new Error(`${file.length} bytes: too large`);
mkdirSync(dirname(S.out), { recursive: true }); writeFileSync(S.out, file);
console.log(`${S.out}: ${(file.length / 1e6).toFixed(2)} MB, triangles ${counts.join(' / ')} no picture, no name; size ${lo.map(v => v.toFixed(2))} … ${hi.map(v => v.toFixed(2))}, arches ${arches}, mirror ${JSON.stringify(mirror?.map(v => v.map(x => +x.toFixed(3))))}, decals ${JSON.stringify(decals)}, ${Date.now() - t0} ms`);
