// Tindle Creek trial (?creek=a/b/c). One full-detail tile. Coordinates in metres,
// sampled along OSM way 563423443, with a straight reach normal to the street.
// The stations at either end meet existing pools of the same height.
import * as THREE from 'three';
import { waterLook, weathered } from './groundlook.js';

const line = [
  [-166,-5472.9,-853.3,90.764], [-129,-5449.55,-824.46,90.68], [-86,-5428.56,-786.59,90.55],
  [-37,-5426.17,-737.43,90.42], [-16,-5421.6,-712.1,90.34],
  [0,-5405.73,-709.6,90.29], [16,-5389.9,-707.1,90.24],
  [29,-5380.8,-696,90.08], [85,-5373.87,-641.21,89.56], [102,-5378.13,-625.32,89.48],
  [130,-5370.84,-597.22,89.36], [166,-5353.6,-566.2,89.279],
];
const clamp = u => Math.min(1, Math.max(0, u));
const mix = (a,b,t) => a + t*(b-a);
const smooth = u => clamp(u)**2 * (3 - 2*clamp(u));
function along(s, k) {
  let i = 1;
  while (i < line.length-1 && s > line[i][0]) i++;
  const a = line[i-1], b = line[i];
  return mix(a[k], b[k], (s-a[0])/(b[0]-a[0]));
}
// Smooth the sharp survey corners before offsetting. Keep the barrel straight.
function centre(s, k) {
  let v = 0, n = 0;
  for (let i = -18; i <= 18; i++) {
    const w = Math.exp(-i*i/128);
    v += w*along(s+i,k); n += w;
  }
  const straight = k === 1 ? -5405.73 + .989*s : -709.6 + .148*s;
  return mix(straight, v/n, smooth((Math.abs(s)-9)/19));
}
export function section(s) {
  const x = centre(s,1), z = centre(s,2), y = along(s,3);
  const u = centre(s+.1,1)-centre(s-.1,1), v = centre(s+.1,2)-centre(s-.1,2), l = Math.hypot(u,v);
  return { s, x, z, y, point: (d,h) => [x-v/l*d, y+h, z+u/l*d] };
}

// Triangle height lookup. One immutable local grid per surface; no raycasts
// against scene objects. The highest triangle wins over the buried channel.
function surface() {
  const cells = new Map(), key = (i,j) => i + j*1024;
  function add(a,b,c) {
    const x = a[0], z = a[2], u = b[0]-x, v = b[2]-z, p = c[0]-x, q = c[2]-z;
    const det = u*q-p*v;
    if (Math.abs(det)<1e-8) return;
    const tri = { x,z, y:a[1], u:u/det,v:v/det,p:p/det,q:q/det, h:b[1]-a[1], k:c[1]-a[1] };
    for (let i=Math.floor(Math.min(x,b[0],c[0])/2); i<=Math.floor(Math.max(x,b[0],c[0])/2); i++)
      for (let j=Math.floor(Math.min(z,b[2],c[2])/2); j<=Math.floor(Math.max(z,b[2],c[2])/2); j++) {
        const id = key(i,j);
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(tri);
      }
  }
  function at(x,z) {
    const list = cells.get(key(Math.floor(x/2),Math.floor(z/2)));
    let y = -Infinity;
    if (list) for (let i=0; i<list.length; i++) {
      const t=list[i], dx=x-t.x, dz=z-t.z, a=dx*t.q-dz*t.p, b=dz*t.u-dx*t.v;
      if (a>=-1e-6 && b>=-1e-6 && a+b<=1.000001) y=Math.max(y,t.y+a*t.h+b*t.k);
    }
    return y;
  }
  return { add, at };
}

function batch(hit) {
  const pos=[], rgb=[], color = new THREE.Color();
  function tri(a,b,c,hex) {
    pos.push(...a,...b,...c);
    if (hex !== undefined) for (const h of (Array.isArray(hex) ? hex : [hex,hex,hex])) {
      color.setHex(h); rgb.push(color.r,color.g,color.b);
    }
    hit?.add(a,b,c);
  }
  function quad(a,b,c,d,h) { tri(a,b,c,h); tri(a,c,d,h); }
  function mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    if (rgb.length) g.setAttribute('color', new THREE.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals(); const m = new THREE.Mesh(g,mat); m.receiveShadow = true;
    return m;
  }
  return { tri,quad,mesh };
}

const stoneShape = new THREE.IcosahedronGeometry(1).attributes.position;
function stone(batch, [x,y,z], r, color, spin) {
  const u=Math.cos(spin), v=Math.sin(spin);
  function point(i) {
    const a=stoneShape.getX(i)*r, b=stoneShape.getZ(i)*r*.72;
    return [x+u*a-v*b,y+stoneShape.getY(i)*r*.57,z+v*a+u*b];
  }
  for (let i=0; i<stoneShape.count; i+=3) batch.tri(point(i),point(i+1),point(i+2),color);
}
function reeds(batch, [x,y,z], r, random) {
  for (let k=0; k<16; k++) {
    const a=random()*6.28, h=r*(.48+.62*random()), l=.08+random()*.24;
    const u=Math.cos(a), v=Math.sin(a), bx=x+u*l*.42, bz=z+v*l*.42;
    batch.tri([bx-v*.025,y-.08,bz+u*.025],[bx+v*.025,y-.08,bz-u*.025],
      [bx+u*l,y+h,bz+v*l],[0x536030,0x667337,k%3 ? 0xb5b954 : 0xe1bb69]);
  }
}

const mouth = 8;
// A continuous open barrel with a submerged invert. Darken the inside by
// distance from daylight, independently of the direction of the sun.
function crossing(land, detail, random) {
  for (const sign of [-1,1]) {
    const q=section(sign*mouth), pt=(d,h,a=0) => {
      const p=q.point(d,h); p[0]+=.989*a*sign; p[2]+=.148*a*sign; return p;
    };
    const ring = (i,r,a) => {
      const t=i*Math.PI/24;
      return pt(r*Math.cos(t),.55+r*Math.sin(t)+along(sign*(mouth+a),3)-q.y,a);
    };
    const frame = i => {
      const t=i*Math.PI/24, x=Math.cos(t), y=Math.sin(t);
      const r=Math.min(2.55/Math.abs(x),(y>0?1.66:1.2)/Math.abs(y));
      return pt(x*r,.55+y*r);
    };
    for (let i=0; i<48; i++) {
      detail.quad(frame(i),frame(i+1),ring(i+1,1.19,0),ring(i,1.19,0),0x635841);
      for (let j=0; j<22; j++) {
        const a= .72-j*.08, b=a-.08, r=1.1+.034*(j%2), t=1.134-.034*(j%2);
        const col=j<11 ? (j%2 ? 0x687579:0x99a4a4) : (j%2 ? 0x424d52:0x58666b);
        detail.quad(ring(i,r,a),ring(i+1,r,a),ring(i+1,t,b),ring(i,t,b),col);
        if (j<10) detail.quad(ring(i,r+.064,a),ring(i+1,r+.064,a),ring(i+1,t+.064,b),ring(i,t+.064,b),col);
      }
      detail.quad(ring(i,1.085,.72),ring(i+1,1.085,.72),ring(i+1,1.19,.72),ring(i,1.19,.72),0xc2c9bf);
      detail.quad(ring(i,1.1,-1.04),ring(i+1,1.1,-1.04),ring(i+1,1.1,-mouth),ring(i,1.1,-mouth),0x151d21);
    }
    for (let i=0; i<54; i++) {
      const t=i*.071-.33, r=1.45+random()*.32;
      stone(detail,pt(Math.cos(t)*r,.51+Math.sin(t)*r,.08+random()*.23),.24+random()*.28,
        [0x757260,0x9b917e,0x605c52,0x847864][i%4],i);
    }
    for (const side of [-1,1]) for (let i=0;i<24;i++) {
      const d=1.37+random()*1.21;
      stone(detail,pt(side*d,(d-1.3)*1.1*random(),.1+random()*1.08),.32+random()*.42,
        [0x767065,0x94897c,0x686258][i%3],i);
    }
  }
}

export function prepare(td, style) {
  const ground=surface(), wet=surface(), land=batch(ground), water=batch(wet), detail=batch();
  const old=td.terrainAt, pool=td.waterLevelAt, kind=td.surfaceAt;
  const cut=new Map();
  let seed=782;
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  let prev, lastWater, lastTop;
  for (let s=-166; s<=166; s++) {
    const q=section(s), a=Math.abs(s), open=smooth((a-8)/8), end=smooth((a-154)/12);
    // Only replace pool ids within this stream. The original ground stays
    // available to the tree/road worker until it finishes building the tile.
    const i=Math.round((q.z-td.gz0)/4), j=Math.round((q.x-td.gx0)/4);
    for (let dz=-2; dz<=2; dz++) for (let dx=-2; dx<=2; dx++) {
      const k=(i+dz)*td.NN+j+dx;
      const r=Math.hypot(td.gx0+(j+dx)*4-q.x,td.gz0+(i+dz)*4-q.z);
      if (r<8 && a<=155) td.pondId[k]=0;
      if (r<6.6 && a<=151) cut.set(k,q.y-1.1);
    }
    const w=mix(.94,2.05+.19*Math.sin(.19*s)+.11*Math.sin(.073*s),open);
    const row=[];
    for (let b=-8;b<=8;b++) {
      const side=Math.sign(b), k=Math.abs(b), rough=.5+.5*Math.sin(s*.45+side*3.8);
      const d=[0,w*.57,w,w+.29+rough*.13,w+.8+rough*.25,3.9,5.5,8.6,13.5][k];
      const p=q.point(d*side,0), orig=old(p[0],p[2])-q.y;
      const lip=[-.42,-.25,0,.095,.24,.5,.75,1,1][k];
      const edge=q.point(8*side,0), rise=Math.max(.48,old(edge[0],edge[2])-q.y);
      const h=mix(lip, Math.max(lip,rise*(d-w)/(8-w)), smooth((d-2)/4));
      const top=mix(2.21,orig,smooth((d-2.55)/5));
      const face=mix(lip,top,smooth((d-1.1)/1.45));
      let y=mix(face,h,open);
      if (a<=mouth && d>1.15) y=top;
      y=mix(y,orig+(k===8?-.23:.12),smooth((d-5)/5));
      p[1]+=mix(y,orig-.18,end);
      const colors=[0x51483a,0x655442,0x70563c,0x937350,0x94824f,0x8b9149,0x92a052,0x94a654,0x9eac59];
      row.push({p,c:colors[k]});
    }
    if (prev) for (let b=0;b<16;b++) {
      const A=prev[b], B=prev[b+1], C=row[b+1], D=row[b];
      land.tri(A.p,B.p,C.p,[A.c,B.c,C.c]); land.tri(A.p,C.p,D.p,[A.c,C.c,D.c]);
    }
    prev=row;
    if (a<=mouth) {
      const top=[-2.55,0,2.55].map(d=>{
        const p=q.point(d,2.21), road=td.overlayAt(p[0],p[2]);
        p[1]=mix(q.y+2.21,Number.isFinite(road)?road-.07:old(p[0],p[2])-.03,smooth((8-a)/2.8));
        return p;
      });
      if (lastTop) for (let k=0;k<2;k++) land.quad(lastTop[k],lastTop[k+1],top[k+1],top[k],0x8b9846);
      lastTop=top;
    }
    const span=w+.09, level=-.11*end;
    const sheet=[q.point(-span,level),q.point(span,level)];
    if (lastWater) water.quad(lastWater[0],lastWater[1],sheet[1],sheet[0]);
    lastWater=sheet;
    if (a>10 && a<153) for (const side of [-1,1]) {
      const count=random()<.23 ? 7:1;
      for (let k=0;k<count;k++) {
        const p=q.point(side*(w-.16+random()*.93),0);
        p[1]=ground.at(p[0],p[2]);
        if (!Number.isFinite(p[1])) continue;
        if (k===0 && random()<.62) reeds(detail,p,.35+random()*.6,random);
        else stone(detail,p,.06+random()*.24,[0x726a5a,0x857969,0xaaa08a][k%3],s+k);
      }
    }
  }
  crossing(land,detail,random);
  function install() {
    for (const [k,h] of cut) td.H[k]=h;
    td.terrainAt=(x,z)=>Math.max(old(x,z),ground.at(x,z));
    td.heightAt=(x,z,y)=>Math.max(td.terrainAt(x,z),td.overlayAt(x,z,y));
    td.waterLevelAt=(x,z)=>{
      const h=Math.max(wet.at(x,z),pool(x,z));
      return h>td.heightAt(x,z) ? h:-Infinity;
    };
    td.surfaceAt=(x,z,y)=>{
      const cls=kind(x,z,y);
      if (ground.at(x,z)===-Infinity || td.overlayAt(x,z,y)>-Infinity) return cls;
      if (td.waterLevelAt(x,z)>-Infinity) return 5;
      return cls===5 ? 0:cls;
    };
  }
  function attach(pack,out,mats,restore,waterMat) {
    install();
    // Keep the affected 500 m patch on its 4 m grid so coarse triangles
    // cannot span the cut. All other patches keep their ordinary LODs.
    const index=pack.chunks.findIndex(c=>c.cx===-5250 && c.cz===-750);
    const [chunk]=pack.chunks.splice(index,1), g=restore(chunk.levels[0]), p=g.attributes.position;
    for (let i=0;i<p.count;i++) p.setY(i,old(p.getX(i),p.getZ(i)));
    out.group.add(new THREE.Mesh(g,mats[chunk.quarter]));
    const mat=weathered(new THREE.MeshLambertMaterial({ vertexColors:true,side:THREE.DoubleSide,flatShading:true }), 'roof');
    const liquid=waterMat.clone();
    liquid.onBeforeCompile=shader=>waterLook(shader);
    const surface=water.mesh(liquid); surface.renderOrder=1;
    const objects=detail.mesh(mat); objects.castShadow=true;
    out.materials.push(mat,liquid);
    out.group.add(land.mesh(mat),objects,surface);
  }
  return { attach,install };
}
