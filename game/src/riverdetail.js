// Worker-built shore detail. The barrel runs through the fill. The headwall
// closes the space between the circular pipe and the underside of the road.
import * as THREE from '../vendor/three/three.module.js';
import { REAL } from './look/look.js';

function batch() {
  const pos=[], rgb=[], color=new THREE.Color();
  function tri(a,b,c,hex) {
    pos.push(...a,...b,...c);
    for (let i=0;i<3;i++) {
      color.setHex(Array.isArray(hex) ? hex[i] : hex);
      rgb.push(color.r,color.g,color.b);
    }
  }
  function quad(a,b,c,d,h) { tri(a,b,c,h); tri(a,c,d,h); }
  function geometry() {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
  return { tri,quad,geometry };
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

function pipe(mesh, [x,z,u,v,m,deck,h], fine, random) {
  const top=deck-.55, rise=top-h;
  const point=(a,d,y)=>[x+u*a-v*d,h+y,z+v*a+u*d];
  mesh.quad(point(-m,-3,rise),point(m,-3,rise),point(m,3,rise),point(-m,3,rise),0x777357);
  for (const side of [-1,1]) {
    const sidePoint=(a,y)=>point(a,3*side,y);
    mesh.quad(sidePoint(-m,-1),sidePoint(m,-1),sidePoint(m,rise),sidePoint(-m,rise),0x8d897c);
    const pt=(d,y,a=0)=>point((m+a)*side,d,y);
    const count=fine ? 32 : 12;
    const ring=(i,r,a)=>pt(r*Math.cos(i*2*Math.PI/count),.51+r*Math.sin(i*2*Math.PI/count),a);
    const edge=i=>{
      const t=i*2*Math.PI/count, c=Math.cos(t), s=Math.sin(t);
      const radius=Math.min(3/Math.abs(c),(s>0 ? rise-.51 : 1.25)/Math.abs(s));
      return pt(c*radius,.51+s*radius);
    };
    for (let i=0;i<count;i++) {
      const a=edge(i), b=edge(i+1);
      mesh.quad(a,b,ring(i+1,1.19,0),ring(i,1.19,0),0xa5a193);
      // The four sectors spanning a corner need an extra triangle.
      if (Math.abs(a[1]-b[1])>.001) {
        const p=a[1]>b[1]?a:b, q=p===a?b:a;
        for (const y of [rise,-.74]) if (Math.abs((y>0?p:q)[1]-h-y)<.001) {
          const d=(y>0?q:p);
          if (Math.abs(Math.abs((d[2]-z)*u-(d[0]-x)*v)-3)<.005)
            mesh.tri(a,b,pt(Math.sign((d[2]-z)*u-(d[0]-x)*v)*3,y),0xa5a193);
        }
      }
      const steps=fine ? 12 : 1;
      for (let j=0;j<steps;j++) {
        const a=.61-j*.96/steps,b=a-.96/steps,r=1.1+.035*(j%2),t=1.135-.035*(j%2);
        const col=j%2 ? 0x6c797d : 0x97a3a2;
        mesh.quad(ring(i,r,a),ring(i+1,r,a),ring(i+1,t,b),ring(i,t,b),col);
        if (a>0) mesh.quad(ring(i,r+.065,a),ring(i+1,r+.065,a),ring(i+1,t+.065,b),ring(i,t+.065,b),col);
      }
      mesh.quad(ring(i,1.09,.61),ring(i+1,1.09,.61),ring(i+1,1.18,.61),ring(i,1.18,.61),0xc9d0c8);
      const a0=ring(i,1.1,-.35), b0=ring(i+1,1.1,-.35), c=ring(i+1,1.1,-2.3), d=ring(i,1.1,-2.3);
      mesh.tri(a0,b0,c,[0x272d30,0x272d30,0x070d0f]);
      mesh.tri(a0,c,d,[0x272d30,0x070d0f,0x070d0f]);
      mesh.quad(d,c,ring(i+1,1.1,-m),ring(i,1.1,-m),0x070d0f);
    }
    // A projecting coping, flared wing walls and a darker splash line.
    const slab=(left,right,bottom,top,front,back,col)=>{
      const a=pt(left,bottom,front), b=pt(right,bottom,front), c=pt(right,top,front), d=pt(left,top,front);
      const e=pt(left,bottom,back), f=pt(right,bottom,back), g=pt(right,top,back), j=pt(left,top,back);
      mesh.quad(a,b,c,d,col); mesh.quad(c,d,j,g,col); mesh.quad(a,b,f,e,col);
      mesh.quad(a,d,j,e,col); mesh.quad(b,c,g,f,col); mesh.quad(e,f,g,j,col);
    };
    slab(-3.08,3.08,rise-.13,rise+.045,.105,-.25,0xbab6a4);
    for (const sign of [-1,1]) {
      const at=(i,j,k)=>pt(sign*(2.14+i*.94+j*.25),k<0 ? -.65 : rise-.16-i*(rise-.52),i*2.65+.01);
      mesh.quad(at(0,0,-1),at(1,0,-1),at(1,0,1),at(0,0,1),0x918b7a);
      mesh.quad(at(0,1,-1),at(1,1,-1),at(1,1,1),at(0,1,1),0x918b7a);
      mesh.quad(at(0,0,1),at(1,0,1),at(1,1,1),at(0,1,1),0xb4ad9b);
      mesh.quad(at(1,0,1),at(1,1,1),at(1,1,-1),at(1,0,-1),0x8a8472);
      slab(1.2*sign,2.2*sign,-.38,.24,.012,-.03,0x655f50);
    }
    // Low irregular riprap on the apron. Leave the rolled rim uncovered.
    if (fine) for (const sign of [-1,1]) for (let i=0;i<47;i++) {
      const w=random(), d=1.28+w*1.6, a=.08+random()**2*1.35;
      const y=w*.66*(1.6-a)*random()-.035, r=.08+.23*random();
      stone(mesh,pt(d*sign,y,a),r,[0x706a5a,0x867963,0x938d7c,0x5b5449][i%4],i);
    }
  }
}

export function* riverDetail(td,out,pack) {
  const {keys,slot,tint,water,ground,pipes}=td.channel, fine=REAL && !td.lite;
  let seed=(td.tx*4367+td.tz*531+782)>>>0;
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const add=(mesh,far,range)=>{
    const geometry=mesh.geometry(), center=geometry.boundingSphere.center;
    (out.banks ||= []).push({center:center.toArray(),near:pack(geometry),far:far && pack(far.geometry()),range});
  };
  const owns=(x,z)=>x>=td.x0 && x<td.x0+2000 && z>=td.z0 && z<td.z0+2000;
  for (const p of pipes) if (owns(p[0],p[1])) {
    const near=batch(), far=fine && batch();
    pipe(near,p,fine,random);
    if (far) pipe(far,p,false,random);
    add(near,far,85); yield 'culvert';
  }
  if (!fine) return;
  const blocks=new Map();
  let work=0;
  for (const k of keys) {
    const x=td.gx0+4*(k%td.NN), z=td.gz0+4*Math.floor(k/td.NN);
    if (!owns(x,z)) continue;
    const s=slot[k];
    for (let j=0;j<=4;j++) {
      if (j===2 || tint[s+j]<140) continue;
      const h=ground[s+j]-water[s+j];
      if (h<-.24 || h>.42 || random()>.66) continue;
      const bx=x+2*(j%3), bz=z+2*Math.floor(j/3);
      const id=Math.floor(bx/128)+Math.floor(bz/128)*2048;
      let group=blocks.get(id);
      if (!group) blocks.set(id,group=batch());
      const p=[bx,ground[s+j],bz];
      if (random()<.6) reeds(group,p,.36+random()*.52,random);
      else stone(group,p,.09+.23*random(),[0x726a5a,0x857969,0xaaa08a][j%3],k);
    }
    if (++work%2000===0) yield 'shore';
  }
  for (const mesh of blocks.values()) add(mesh,null,175);
}
