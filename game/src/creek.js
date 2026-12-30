// Tindle Creek trial (?creek=a). One full-detail tile. Coordinates in metres,
// sampled along OSM way 563423443, with a straight reach normal to the street.
// The stations at either end meet existing pools of the same height.
import * as THREE from 'three';
import { meshGround } from './meshground.js';
import { waterLook, weathered } from './groundlook.js';

const line = [
  [-166,-5472.9,-853.3,90.764], [-129,-5449.55,-824.46,90.68], [-86,-5428.56,-786.59,90.55],
  [-37,-5428.95,-737.43,90.42], [-16,-5421.6,-712.1,90.34],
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
function smoothed(s, k) {
  let v = 0, n = 0;
  for (let i = -18; i <= 18; i++) {
    const w = Math.exp(-i*i/128);
    v += w*along(s+i,k); n += w;
  }
  return v/n;
}
function centre(s,k) {
  const sign=Math.sign(s), u=Math.abs(s), axis=k===1 ? .989 : .148;
  const start=k===1 ? -5405.73 : -709.6;
  if (u<=9) return start+axis*s;
  if (u>=42) return smoothed(s,k);
  // Ease into the straight pipe with room for both offset banks. The end
  // tangents follow the pipe and the surveyed course respectively.
  const a=start+axis*sign*9, b=a+axis*sign*(sign<0 ? 17.5:15), d=smoothed(sign*42,k);
  const c=d-38*(smoothed(sign*42.1,k)-smoothed(sign*41.9,k));
  const t=(u-9)/33, v=1-t;
  return v*v*v*a+3*v*v*t*b+3*v*t*t*c+t*t*t*d;
}
export function section(s) {
  const x = centre(s,1), z = centre(s,2), y = along(s,3);
  const u = centre(s+.1,1)-centre(s-.1,1), v = centre(s+.1,2)-centre(s-.1,2), l = Math.hypot(u,v);
  return { s, x, z, y, u:u/l, v:v/l, point: (d,h) => [x-v/l*d, y+h, z+u/l*d] };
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
  const pos=[], rgb=[], fade=[], color = new THREE.Color();
  function tri(a,b,c,hex) {
    pos.push(...a,...b,...c);
    if (hex !== undefined) for (const h of (Array.isArray(hex) ? hex : [hex,hex,hex])) {
      color.setHex(h); rgb.push(color.r,color.g,color.b);
    }
    fade.push(a.tint??1,b.tint??1,c.tint??1);
    hit?.add(a,b,c);
  }
  function quad(a,b,c,d,h) { tri(a,b,c,h); tri(a,c,d,h); }
  function mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    if (rgb.length) g.setAttribute('color', new THREE.Float32BufferAttribute(rgb,3));
    g.setAttribute('bankWeight',new THREE.Float32BufferAttribute(fade,1));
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
  for (let k=0; k<13; k++) {
    const a=random()*6.28, h=r*(.48+.62*random()), l=.08+random()*.24;
    const u=Math.cos(a), v=Math.sin(a), bx=x+u*l*.42, bz=z+v*l*.42;
    batch.tri([bx-v*.025,y-.08,bz+u*.025],[bx+v*.025,y-.08,bz-u*.025],
      [bx+u*l,y+h,bz+v*l],[0x536030,0x667337,k%3 ? 0xb5b954 : 0xe1bb69]);
  }
}

const mouth = 8;
// A continuous open barrel with a submerged invert. Darken the inside by
// distance from daylight, independently of the direction of the sun.
function crossing(detail, random) {
  for (const sign of [-1,1]) {
    const q=section(sign*mouth), pt=(d,h,a=0) => {
      const p=q.point(d,h); p[0]+=.989*a*sign; p[2]+=.148*a*sign; return p;
    };
    const ring = (i,r,a) => {
      const t=i*Math.PI/24;
      return pt(r*Math.cos(t),.55+r*Math.sin(t)+along(sign*(mouth+a),3)-q.y,a);
    };
    const frame = i => {
      // Snap four rays to the corners so the square fill has no pinholes.
      if (i===4 || i===20) return pt(i===4 ? 2.55:-2.55,2.21);
      if (i===27 || i===45) return pt(i===45 ? 2.55:-2.55,-.65);
      const t=i*Math.PI/24, x=Math.cos(t), y=Math.sin(t);
      const r=Math.min(2.55/Math.abs(x),(y>0?1.66:1.2)/Math.abs(y));
      return pt(x*r,.55+y*r);
    };
    for (let i=0; i<48; i++) {
      detail.quad(frame(i),frame(i+1),ring(i+1,1.19,0),ring(i,1.19,0),0x635841);
      for (let j=0; j<22; j++) {
        const a= .72-j*.08, b=a-.08, r=1.1+.034*(j%2), t=1.134-.034*(j%2);
        const col=j<11 ? (j%2 ? 0x687579:0x99a4a4) : (j%2 ? 0x353e42:0x465256);
        detail.quad(ring(i,r,a),ring(i+1,r,a),ring(i+1,t,b),ring(i,t,b),col);
        if (j<10) detail.quad(ring(i,r+.064,a),ring(i+1,r+.064,a),ring(i+1,t+.064,b),ring(i,t+.064,b),col);
      }
      detail.quad(ring(i,1.085,.72),ring(i+1,1.085,.72),ring(i+1,1.19,.72),ring(i,1.19,.72),0xc2c9bf);
      const a=ring(i,1.1,-1.04), b=ring(i+1,1.1,-1.04), c=ring(i+1,1.1,-3.1), d=ring(i,1.1,-3.1);
      detail.tri(a,b,c,[0x354043,0x354043,0x070d0f]);
      detail.tri(a,c,d,[0x354043,0x070d0f,0x070d0f]);
      detail.quad(d,c,ring(i+1,1.1,-mouth),ring(i,1.1,-mouth),0x070d0f);
    }
    for (let i=0; i<54; i++) {
      const t=i*.071-.33, r=1.45+random()*.32;
      stone(detail,pt(Math.cos(t)*r,.51+Math.sin(t)*r,.08+random()*.23),.24+random()*.28,
        [0x757260,0x9b917e,0x605c52,0x847864][i%4],i);
    }
    // Rubble retaining the soil at the corners of the mouth. Bed the stones
    // in staggered courses so the upper ones meet the road embankment.
    for (const side of [-1,1]) for (let i=0;i<4;i++) for (let j=0;j<3;j++) {
      const d=1.49+j*.46+.14*(i%2), h=.68+i*.42;
      stone(detail,pt(side*d,h,.13+random()*.15),.40+random()*.14,
        [0x837764,0x6e695e,0x8b7f70,0x6d6358][(j+2*i)%4],i*3+j);
    }
    for (const side of [-1,1]) for (let i=0;i<20;i++) {
      const d=1.37+random()*1.21;
      stone(detail,pt(side*d,(d-1.3)*1.1*random(),.1+random()*1.08),.32+random()*.42,
        [0x767065,0x94897c,0x686258][i%3],i);
    }
  }
}

// The usual 3 m road skirt (roads.js) would plug the barrel even though
// the pavement itself clears it. Trim only its buried bottom row, in both
// road detail levels. Positions in a packed road block are local.
function clearBarrel(road, x, y, z) {
  x+=road.position[0]; y+=road.position[1]; z+=road.position[2];
  const p=road.geometry?.attributes.position[0];
  if (p) for (let i=0; i<p.length; i+=3) {
    if (p[i+1]+y>91) continue;
    const dx=p[i]+x+5405.73, dz=p[i+2]+z+709.6;
    if (Math.abs(.989*dx+.148*dz)<7 && Math.abs(.989*dz-.148*dx)<7) p[i+1]=92.44-y;
  }
  for (const child of road.children) clearBarrel(child,x,y,z);
}

export function* prepare(td) {
  const ground=surface(), wet=surface(), land=batch(ground), water=batch(wet), detail=batch();
  const fringe=Array.from({length:5},()=>batch());
  const old=td.terrainAt, pool=td.waterLevelAt, kind=td.surfaceAt;
  const cut=new Map();
  let seed=782;
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  let prev, lastWater, lastTop;
  for (let s=-166; s<=166; s++) {
    if (s%32===0) yield 'creek';
    const q=section(s), a=Math.abs(s), open=smooth((a-8)/7), end=smooth((a-157)/9);
    // Only replace pool ids within this stream. The original ground stays
    // available to the tree/road worker until it finishes building the tile.
    const i=Math.round((q.z-td.gz0)/4), j=Math.round((q.x-td.gx0)/4);
    for (let dz=-2; dz<=2; dz++) for (let dx=-2; dx<=2; dx++) {
      const k=(i+dz)*td.NN+j+dx;
      const r=Math.hypot(td.gx0+(j+dx)*4-q.x,td.gz0+(i+dz)*4-q.z);
      if (r<8 && a<=153) td.pondId[k]=0;
      if (r<6.6 && a<=154 || r<3 && a<=160) cut.set(k,q.y-1.1);
    }
    const w=mix(.94,2.05+.19*Math.sin(.19*s)+.11*Math.sin(.073*s),open);
    const row=[];
    function fill(p) {
      const road=td.overlayAt(p[0],p[2]);
      const orig=Number.isFinite(road)?road-.065:old(p[0],p[2]);
      return mix(q.y+2.21,orig,smooth((8-a)/2.8));
    }
    for (let b=-8;b<=8;b++) {
      const side=Math.sign(b), k=Math.abs(b), rough=.5+.5*Math.sin(s*.45+side*3.8);
      const d=[0,w*.57,w,w+.29+rough*.13,mix(2.55,w+.8+rough*.25,open),3.9,5.5,8.6,12.6][k];
      const p=q.point(d*side,0), orig=old(p[0],p[2])-q.y;
      const lip=[-.42,-.25,0,.095,.24,.5,.75,1,1][k];
      const edge=q.point(8*side,0), rise=Math.max(.48,old(edge[0],edge[2])-q.y);
      const h=mix(lip, Math.max(lip,rise*(d-w)/(8-w)), smooth((d-2)/4));
      const top=mix(2.21,orig,smooth((d-2.55)/5));
      const face=mix(lip,top,smooth((d-1.45)/2.4));
      let y=mix(face,h,open);
      if (a<=mouth) {
        // Ground outside the headwall rises to the top of the road fill.
        // Keep the two central lanes of triangles below the open barrel.
        if (k>=4) y=fill(p)-q.y;
        else y=k>=2 ? -.07:lip;
      }
      if (a>mouth && k>=4) y=mix(top,y,smooth((a-mouth)/2.7));
      y=mix(y,orig+open*(k===8?-.23:.12),smooth((d-5)/5));
      p[1]+=mix(y,orig-.18,end);
      p.tint=(1-smooth((d-3.2)/3.7))*(1-end);
      const colors=[0x51483a,0x655442,0x634932,0x7b6244,0x807447,0x75803c,0x838f43,0x84934d,0x899956];
      row.push({p,c:colors[k]});
    }
    if (prev) for (let b=0;b<16;b++) {
      const A=prev[b], B=prev[b+1], C=row[b+1], D=row[b];
      land.tri(A.p,B.p,C.p,[A.c,B.c,C.c]); land.tri(A.p,C.p,D.p,[A.c,C.c,D.c]);
    }
    prev=row;
    if (a<=mouth) {
      const top=[-2.55,0,2.55].map(d=>{
        const p=q.point(d,2.21);
        p[1]=fill(p);
        return p;
      });
      if (lastTop) for (let k=0;k<2;k++) land.quad(lastTop[k],lastTop[k+1],top[k+1],top[k],0x8b9846);
      lastTop=top;
    }
    const span=w+.09, level= s<0 ? Math.min(0,90.76-q.y) : Math.max(0,89.282-q.y);
    const sheet=[q.point(-span,level),q.point(span,level)];
    if (lastWater) water.quad(lastWater[0],lastWater[1],sheet[1],sheet[0]);
    lastWater=sheet;
    if (a>10 && a<153) for (const side of [-1,1]) {
      const margin=fringe[Math.floor((s+165)/66)];
      const count=random()<.25 ? 5:1;
      for (let k=0;k<count;k++) {
        const back=random()*.8, p=q.point(side*(w-.16+random()*.93),0);
        p[0]-=back*q.u; p[2]-=back*q.v;
        p[1]=ground.at(p[0],p[2]);
        if (!Number.isFinite(p[1])) continue;
        if (k===0 && random()<.62) reeds(margin,p,.35+random()*.6,random);
        else stone(margin,p,.06+random()*.24,[0x726a5a,0x857969,0xaaa08a][k%3],s+k);
      }
    }
  }
  yield 'creek';
  crossing(detail,random);
  // Small thrown stones, sedge and grass around the two stone aprons.
  for (const sign of [-1,1]) for (const side of [-1,1]) {
    for (let n=0;n<42;n++) {
      const s=sign*(8.25+random()*3.7), r=random(), q=section(s);
      const p=q.point(side*(1.12+r*1.38),0);
      p[1]=ground.at(p[0],p[2]);
      if (!Number.isFinite(p[1]) || p[1]>q.y+.5) continue;
      if (n%5===1) reeds(detail,p,.35+random()*.4,random);
      else stone(detail,p,.06+random()*.18,[0x726657,0x857e73,0x63594f][n%3],n);
    }
  }
  yield 'creek';
  function install() {
    // normalAt normally samples terrain two metres to either side of an
    // asphalt contact. Preserve that exact gradient over the crossing even
    // though the invisible fill beneath the asphalt now has a tunnel.
    const gx0=-5436, gz0=-740, NN=17, H=new Float32Array(NN*NN);
    for (let i=0; i<NN; i++) for (let j=0; j<NN; j++) H[i*NN+j]=old(gx0+j*4,gz0+i*4);
    const before=meshGround({ H, NN, gx0, gz0, hs:4 }), deck=td.deckNormal;
    td.deckNormal=(x,z,y,out)=>{
      if (deck(x,z,y,out)) return true;
      if (Math.abs(x+5406)>16 || Math.abs(z+710)>24 || td.overlayAt(x,z,y)===-Infinity) return false;
      out.set(before(x-2,z)-before(x+2,z),4,before(x,z-2)-before(x,z+2));
      out.multiplyScalar(.25);
      return true;
    };
    for (const [k,h] of cut) td.H[k]=h;
    const near=(x,z)=>x>-5490 && x<-5335 && z>-870 && z<-550;
    td.terrainAt=(x,z)=>near(x,z) ? Math.max(old(x,z),ground.at(x,z)):old(x,z);
    td.heightAt=(x,z,y)=>Math.max(td.terrainAt(x,z),td.overlayAt(x,z,y));
    td.waterLevelAt=(x,z)=>{
      if (!near(x,z)) return pool(x,z);
      const h=Math.max(wet.at(x,z),pool(x,z));
      return h>td.heightAt(x,z) ? h:-Infinity;
    };
    td.surfaceAt=(x,z,y)=>{
      const cls=kind(x,z,y);
      if (!near(x,z) || ground.at(x,z)===-Infinity || td.overlayAt(x,z,y)>-Infinity) return cls;
      if (td.waterLevelAt(x,z)>-Infinity) return 5;
      return cls===5 ? 0:cls;
    };
  }
  function attach(pack,out,mats,restore,waterMat) {
    install();
    for (const road of pack.roads) clearBarrel(road,0,0,0);
    // Keep the affected 500 m patch on its 4 m grid so coarse triangles
    // cannot span the cut. All other patches keep their ordinary LODs.
    const index=pack.chunks.findIndex(c=>c.cx===-5250 && c.cz===-750);
    if (index<0) throw new Error('Missing Tindle Creek terrain patch');
    const [chunk]=pack.chunks.splice(index,1), g=restore(chunk.levels[0]), p=g.attributes.position;
    for (let i=0;i<p.count;i++) p.setY(i,old(p.getX(i),p.getZ(i)));
    const base=mats[chunk.quarter], patch=new THREE.Mesh(g,base); patch.receiveShadow=true;
    out.group.add(patch);
    const soil=base.clone();
    soil.onBeforeCompile=(sh,renderer)=>{
      base.onBeforeCompile(sh,renderer);
      sh.vertexShader='attribute vec3 color; attribute float bankWeight; varying vec4 vBank;\n'+sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBank=vec4(color,bankWeight);');
      sh.fragmentShader='varying vec4 vBank;\n'+sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vBank.rgb,vBank.a);');
    };
    const banks=land.mesh(soil), geo=banks.geometry, positions=geo.attributes.position;
    const uv=new Float32Array(positions.count*2);
    for (let i=0;i<positions.count;i++) {
      uv[i*2]=(positions.getX(i)+6000)/1000; uv[i*2+1]=(positions.getZ(i)+1000)/1000;
    }
    geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geo.setAttribute('edgeNormal',geo.attributes.normal);
    const mat=weathered(new THREE.MeshLambertMaterial({ vertexColors:true,side:THREE.DoubleSide,flatShading:true }), 'roof');
    const liquid=waterMat.clone();
    liquid.onBeforeCompile=shader=>{
      waterLook(shader);
      // Skylight fades inside the barrel. Keep both ends at full brightness.
      shader.vertexShader='varying vec2 vChannel;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvChannel=position.xz-vec2(-5405.73,-709.6);');
      shader.fragmentShader='varying vec2 vChannel;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight*=mix(.035,1.,smoothstep(5.,9.2,length(vChannel)));\n#include <opaque_fragment>');
    };
    const surface=water.mesh(liquid); surface.renderOrder=1;
    const objects=detail.mesh(mat); objects.castShadow=true;
    out.materials.push(mat,liquid,soil);
    out.group.add(banks,objects,surface);
    // A piece at a time, like the road blocks. No tiny grass blades or
    // pebble shadows submitted from the air or across the valley.
    fringe.forEach((batch,i)=>{
      const q=section((i-2)*66), lod=new THREE.LOD(), close=batch.mesh(mat);
      lod.position.set(q.x,q.y,q.z);
      close.position.copy(lod.position).negate();
      lod.addLevel(close,0);
      lod.addLevel(new THREE.Object3D(),100,.08);
      out.group.add(lod);
    });
  }
  return { attach };
}
