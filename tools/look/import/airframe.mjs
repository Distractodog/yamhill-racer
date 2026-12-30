// node tools/look/import/airframe.mjs fighter source.glb
// Only positions, normals and selected triangles leave the source. All colours are our own.
// A hinge can name whole primitives or cut a thin control surface from a larger skin.
// Clip before assigning bones so even a single large triangle can carry a straight hinge.
import { writeFileSync } from 'node:fs';
import { readGlb } from './glb.mjs';
import { simplify, weld, pieces } from './simplify.mjs';
import { pack } from './pack.mjs';
import { Matrix4, Matrix3, Vector3 } from 'three';

const [type, file] = process.argv.slice(2);
const S = (await import('./planes/' + type + '.mjs')).default;
const source = readGlb(file), { fittings, hinges, place } = S;
const paint = S.finish || 'enamel';
const surfaces = {
  skin: ['body', paint], stripe: ['trim', paint], glass: ['fixed','glass','#23384b'],
  steel: ['fixed','alloy','#9da6ac'], dark: ['fixed','plastic','#1b2028'], tyre: ['fixed','rubber','#191b20'],
  grille: ['fixed','grille','#25282c'], hot: ['fixed','burnt','#585659'], black: ['fixed','dark','#080b0e'],
  grey: ['fixed','satin','#727c84'], white: ['fixed','satin','#dde1df'], red: ['fixed','red','#be2424'],
  ...S.surfaces,
};
for (const [key,[role,...rest]] of Object.entries(surfaces)) surfaces['seat '+key] = ['seat '+role,...rest];
const names = Object.keys(surfaces);
const bones = hinges.map(({name, at, axis = [1,0,0], wheel}) => ({name, at, axis, wheel}));
const origin = new Vector3(...place(0,0,0));
const basis = [[1,0,0],[0,1,0],[0,0,1]].map(a => new Vector3(...place(...a)).sub(origin));
const transform = new Matrix4().makeBasis(...basis).setPosition(origin);
const normal = new Matrix3().getNormalMatrix(transform);
if (transform.determinant() <= 0) throw Error('Left-handed frame');

function split(poly, distance) {
  const inside = [], outside = [];
  let a = poly.at(-1), u = distance(...a);
  for (const b of poly) {
    const v = distance(...b);
    if ((u < 0) !== (v < 0)) {
      const cut = a.map((x,i) => x + (b[i]-x)*u/(u-v));
      inside.push(cut); outside.push(cut);
    }
    (v >= 0 ? inside : outside).push(b);
    a = b; u = v;
  }
  return [inside, outside];
}
function divide(poly, start, emit) {
  for (let i=start; i<hinges.length; i++) {
    const planes = hinges[i].cut;
    if (!planes || planes.some(f => poly.every(v => f(...v) < 0))) continue;
    for (const f of planes) {
      const [yes, no] = split(poly, f);
      if (no.length > 2) divide(no, i+1, emit);
      if (yes.length < 3) return;
      poly = yes;
    }
    emit(poly,i+1); return;
  }
  emit(poly,0);
}
const levels = [new Map(), new Map(), new Map()];
const V = new Vector3(), hist = new Uint32Array(bones.length+1);
for (const [id,q] of source.parts.entries()) {
  if (S.skip?.(id)) continue;
  const p = new Float64Array(q.index.length*3), n = new Float64Array(p.length);
  q.index.forEach((j,i) => {
    V.fromArray(q.p,j*3).applyMatrix4(transform).toArray(p,i*3);
    V.fromArray(q.n,j*3).applyNormalMatrix(normal).toArray(n,i*3);
  });
  const count = p.length/9;
  const tag = new Uint8Array(count);
  if (S.separate?.includes(id)) {
    // Split the tyre from a fairing sharing the same material.
    const w = weld(p), groups = pieces(w.id,w.pos.length/3);
    const bottom = new Map();
    groups.forEach((g,t) => bottom.set(g,Math.min(bottom.get(g) ?? Infinity,p[9*t+1],p[9*t+4],p[9*t+7])));
    groups.forEach((g,t) => { if (bottom.get(g)<S.road+.03) tag[t]=1; });
  }
  let soup = {p, n, tag};
  for (const [level,by] of levels.entries()) {
    const fraction = (S.share?.(id) || S.levels)[level];
    if (!fraction) break;
    const target = Math.max(8, Math.round(count*fraction));
    if (target < soup.tag.length) soup = simplify(soup, { target, hold: level ? 1 : 4, crease: level ? 75 : 48 });
    const {p:P,n:N} = soup;
    for (let t=0;t<P.length;t+=9) {
      const poly = [t,t+3,t+6].map(k => [P[k],P[k+1],P[k+2],N[k],N[k+1],N[k+2]]);
      const emit = (points,bone) => {
        for (let k=2;k<points.length;k++) {
          const tri = [points[0],points[k-1],points[k]];
          const [x,y,z] = [0,1,2].map(j => (tri[0][j]+tri[1][j]+tri[2][j])/3);
          const key = S.colour(id,x,y,z,bones[bone-1]?.name);
          if (!key) continue;
          const tag = names.indexOf((S.hide(id,x,y,z,bones[bone-1]?.name) ? 'seat ' : '')+key);
          if (tag < 0) throw Error(key);
          const name = surfaces[names[tag]][0];
          if (!by.has(name)) by.set(name,{level,name,p:[],n:[],tag:[]});
          const part = by.get(name);
          for (const [a,b,c,u,v,w] of tri) { part.p.push(a,b,c); part.n.push(u,v,w); }
          part.tag.push(tag+256*bone); if (!level) hist[bone]++;
        }
      };
      const bone = soup.tag[t/9] ? 'wheel'+(id-S.separate[0]) : S.bone?.(id, ...poly[0]);
      if (bone) {
        const k = bones.findIndex(b => b.name === bone);
        if (k < 0) throw Error(bone);
        emit(poly,k+1);
      } else {
        let patches = [poly];
        for (const line of S.lines?.(id) || []) patches = patches.flatMap(p => split(p,line).filter(part => part.length>2));
        for (const part of patches) divide(part,0,emit);
      }
    }
  }
}
const parts = levels.flatMap(by => [...by.values()]);
for (const p of parts) if (!p.p.every(Number.isFinite) || !p.n.every(Number.isFinite)) throw Error(p.name);
for (const [i,b] of bones.entries()) if (!hist[i+1]) throw Error('Empty hinge '+b.name);
const data = pack(parts,{surfaces, bones, fittings});
console.log(type, data.length, levels.map(by => [...by.values()].reduce((s,g)=>s+g.tag.length,0)),Object.fromEntries(bones.map((b,i)=>[b.name,hist[i+1]])));
if (data.length > 3e6) throw Error('Over budget');
writeFileSync('game/assets/look/vehicles/'+type+'.bin',data);
