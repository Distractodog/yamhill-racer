// Each river id covers the bed and the first 4 m ring of the bank. Fit the
// channel to that footprint, not to the (often interrupted) submerged part.
// All filters fit inside the tile's padded grid. No loaded neighbours needed.
import { grades } from './rivergrades.js';
import { padding } from './riverpadding.js';
import { culverts } from './culverts.js';
import { eachPiece, waterInput } from './watermesh.js';

const mix = (a,b,t) => a + (b-a)*t;
const clamp = t => t<0 ? 0 : t>1 ? 1 : t;
const ease = t => (t=clamp(t), t*t*(3-2*t));
const byTile = new Map();
for (const p of culverts) {
  for (let i=Math.floor((p[1]+940)/2000); i<=Math.floor((p[1]+1060)/2000); i++)
    for (let j=Math.floor((p[0]+940)/2000); j<=Math.floor((p[0]+1060)/2000); j++) {
      const id=i*256+j;
      if (!byTile.has(id)) byTile.set(id,[]);
      byTile.get(id).push(p);
    }
}

// Separable Gaussian samples at the corners and half-steps of a height cell.
const kernels = [0,.5].map(offset => {
  const a=[];
  for (let d=-3;d<=3+offset*2;d++) a.push(Math.exp(-.5*(d-offset)**2/1.69));
  const sum=a.reduce((s,w)=>s+w);
  return a.map(w=>w/sum);
});

// Same diagonal as the ground. Heights and water share the 3 x 3 samples of
// each refined cell. The centre lane under a pipe is buried by its headwalls.
export function sample(field, k, u, v) {
  if (u>=1) { u--; k++; }
  if (v>=1) { v--; k+=3; }
  return u+v<=1 ? field[k]+(field[k+1]-field[k])*u+(field[k+3]-field[k])*v
    : field[k+4]+(field[k+3]-field[k+4])*(1-u)+(field[k+1]-field[k+4])*(1-v);
}

export function* shape(td, W, rivers) {
  const { NN:n, H, gx0, gz0 }=td;
  let pondId=td.pondId;
  const id=td.tz*256+td.tx, halo=padding[id], sites=byTile.get(id) || [];
  if (W.hstep!==4 || W.tile!==2000 || !rivers && !sites.length && !halo) return;
  const level=new Float32Array(65536).fill(NaN);
  for (const id in rivers) level[id]=rivers[id];
  if (halo) {
    pondId=pondId.slice();
    let key=65535;
    for (let i=0;i<halo.length;i+=2) {
      const y=halo[i+1];
      pondId[halo[i]]=y===0 ? 0 : key;
      if (y>0) level[key]=(y-2)*.001;
      key--;
    }
  }
  const active=new Uint8Array(n*n);
  let any=false;
  for (let k=0;k<pondId.length;k++) {
    if (!pondId[k] || !Number.isFinite(level[pondId[k]])) continue;
    any=true;
    for (let j=k-n*2;j<=k+n;j+=n) if (j>=2 && j+2<active.length) active.fill(1,j-2,j+2);
  }
  if (!any && !sites.length) return;
  // Grade the roof below the lowest pavement over its full footprint.
  const pipes=sites.map(([x,z,a,b,m,deck,h])=>{
    deck=grades[x+","+z] ?? deck;
    for (let s=-m;s<=m;s++) for (let d=-3;d<=3;d++) {
      const road=td.overlayAt(x+a*s-b*d,z+b*s+a*d,-Infinity);
      if (Number.isFinite(road)) deck=Math.min(deck,road+.26);
    }
    return [x,z,a,b,m,deck,Math.min(h,deck-2.45)];
  });
  // Join each end of the straight barrel to its stream. Sample the transverse
  // centre outside the carved road strip, not the often dry road centre.
  const arms=[];
  for (const [x,z,a,b,m,deck,h] of pipes) {
    for (const sign of [-1,1]) {
      const points=[];
      let weight=0, offset=0, height=0;
      for (let t=12;t<=23;t+=2) for (let d=-13;d<=13;d+=2) {
        const i=Math.round((z+sign*b*(m+t)+a*d-gz0)/4), j=Math.round((x+sign*a*(m+t)-b*d-gx0)/4);
        if (i<0 || j<0 || i>=n || j>=n) continue;
        const y=level[pondId[i*n+j]];
        if (!Number.isFinite(y) || Math.abs(y-h)>7) continue;
        const w=1-d*d/225;
        offset+=d*w; height+=y*w; weight+=w;
      }
      // Near a tile edge the other core may not have the whole approach.
      if (Math.abs(x-2000*Math.round(x/2000))>950 || Math.abs(z-2000*Math.round(z/2000))>950) weight=0;
      const end=weight ? offset/weight : 0, far=weight ? height/weight : h;
      for (let t=0;t<=22;t+=2) {
        const f=ease(t/18);
        points.push([x+sign*a*(m+t)-b*end*f,z+sign*b*(m+t)+a*end*f,mix(h,far,f),t]);
      }
      // Retain the reference survey through the sharp turn at Tindle Creek.
      if (x===-5405.73 && sign<0) points.splice(1,points.length-1,
        [-5418,-711.7,90.33,4],[-5421.8,-713.7,90.36,8],[-5425,-718,90.39,13],
        [-5427,-724,90.41,19],[-5428.5,-733,90.43,28],[-5429,-745,90.46,40],[-5429,-753,90.48,48]);
      arms.push({x,z,a,b,m,deck,h,sign,points,length:points.at(-1)[3]});
    }
    const r=m+(x===-5405.73 ? 52 : 28);
    for (let i=Math.max(0,Math.floor((z-gz0-r)/4));i<n && i*4<=z-gz0+r;i++)
      active.fill(1,i*n+Math.max(0,Math.floor((x-gx0-r)/4)),i*n+Math.min(n,Math.ceil((x-gx0+r)/4)));
  }
  yield 'river';
  const keys=[], slot=new Int32Array(n*n);
  for (let i=5;i<n-6;i++) for (let k=i*n+5;k<(i+1)*n-6;k++) if (active[k]) {
    keys.push(k); slot[k]=keys.length*9;
  }
  const size=(keys.length+1)*9;
  const ground=new Float32Array(size), water=new Float32Array(size), tint=new Uint8Array(size);
  const cap=new Float32Array(size).fill(Infinity);
  // Keep every triangle touching the road below it. Include the hypotenuse
  // of a 2 m face in the clearance, and its cross and longitudinal slopes.
  const input=waterInput(td,W,active);
  if (input) eachPiece(input, ([ax,az,bx,bz],height)=>{
    const j0=Math.max(5,Math.floor((ax-gx0-6)/4)), j1=Math.min(n-7,Math.floor((bx-gx0+6)/4));
    for (let i=Math.max(5,Math.floor((az-gz0-6)/4));i<n-6 && i*4<=bz-gz0+6;i++) for(let j=j0;j<=j1;j++) {
      let s=slot[i*n+j]; if (!s) continue;
      for(let v=0;v<2;v++) for(let u=0;u<2;u++) {
        const h=height(gx0+j*4+u*2,gz0+i*4+v*2,1.3,2.9), q=s+3*v+u;
        if (h<cap[q]) cap[q]=h;
      }
    }
  },1.6);
  yield 'river';
  function fit(k,s,u,v) {
    const x=gx0+(k%n)*4+u*2, z=gz0+Math.floor(k/n)*4+v*2;
    const old=u && v ? .5*(H[k+1]+H[k+n]) : u ? .5*(H[k]+H[k+1]) : v ? .5*(H[k]+H[k+n]) : H[k];
    const X=kernels[u], Z=kernels[v];
    let mass=0, total=0, dx=0, dz=0, xx=0, xz=0, zz=0, pond=0;
    for (let i=0;i<Z.length;i++) {
      const b=4*(i-3)-2*v, row=k+(i-3)*n-3;
      for (let j=0;j<X.length;j++) {
        const id=pondId[row+j]; if (!id) continue;
        const y=level[id], w=Z[i]*X[j];
        if (y!==y) { pond+=w; continue; }
        const a=4*(j-3)-2*u;
        mass+=w; total+=w*y; dx+=a*w; dz+=b*w;
        xx+=a*a*w; xz+=a*b*w; zz+=b*b*w;
      }
    }
    let bed=old, y=mass>0 ? total/mass : old-1, paint=0;
    if (mass>.14) {
      // A narrow stream's local transverse axis is the short axis of its
      // footprint. Use that centre estimate below the width of two cells.
      dx/=mass; dz/=mass; xx=xx/mass-dx*dx; zz=zz/mass-dz*dz; xz=xz/mass-dx*dz;
      const gap=Math.sqrt((xx-zz)**2+4*xz*xz), small=.5*(xx+zz-gap);
      const across=Math.sqrt(Math.max(0,(dx*dx*(zz-small)+dz*dz*(xx-small)-2*dx*dz*xz)/Math.max(.01,gap)));
      const narrow=across*1.58-2.3;
      const wide=(.79-mass)*16;
      const d=mix(wide,narrow,ease((gap-6)/8)*ease((.96-mass)/.14)*ease((mass-.27)/.27));
      const blend=ease((mass-.19)/.36)*(1-ease(pond*6));
      const lip=d<0 ? Math.max(-1.85,d*.245-1.02*ease((mass-.93)/.07)) : .24*d+.024*d*d;
      bed=mix(old,y+lip,blend);
      paint=clamp(1-Math.abs(d-.3)/4.2)*blend;
    }
    // The original car grade and all contact heights are kept around roads.
    const ceiling=cap[s];
    if (ceiling<Infinity) {
      if (ceiling<Math.max(old,bed)+.35) { bed=old; paint=0; }
      else bed=Math.min(bed,old);
      y=Math.min(y,ceiling);
    }
    for (let r=0;r<arms.length;r++) {
      const arm=arms[r], {x:cx,z:cz,a,b,m,deck,h,sign,points,length}=arm;
      const along=sign*((x-cx)*a+(z-cz)*b), cross=Math.abs((z-cz)*a-(x-cx)*b);
      if (along<0 || along>m+length+8 || cross>length+8) continue;
      let t=along-m, dist=cross, target=h;
      if (t>0) {
        let best=Infinity;
        for (let j=1;j<points.length;j++) {
          const p=points[j-1], q=points[j], dx=q[0]-p[0],dz=q[1]-p[1];
          const f=clamp(((x-p[0])*dx+(z-p[1])*dz)/(dx*dx+dz*dz));
          const d=(x-p[0]-dx*f)**2+(z-p[1]-dz*f)**2;
          if (d<best) { best=d; t=mix(p[3],q[3],f); target=mix(p[2],q[2],f); }
        }
        dist=Math.sqrt(best);
      }
      if (dist>8) continue;
      const f=ease((length-t)/10)*ease((8-dist)/4), open=ease(t/9);
      const d=dist-mix(1.55,2.36,open);
      const lip=d<0 ? Math.max(-.5,d*.43-.15) : Math.min(deck-h-.35,d*(.95-.68*open));
      bed=mix(bed,target+lip,f);
      y=mix(y,target,f);
      paint=mix(paint,clamp(1-(dist-2)/4),f);
    }
    if (ceiling<Infinity) { bed=Math.min(old,bed); y=Math.min(y,ceiling); }
    if (mass<.2 && !paint) y=Math.min(y,bed-.1);
    ground[s]=bed; water[s]=y; tint[s]=Math.round(255*paint);
  }
  let count=0;
  for (const k of keys) {
    const s=slot[k];
    fit(k,s,0,0); fit(k,s+1,1,0); fit(k,s+3,0,1); fit(k,s+4,1,1);
    if (++count%384===0) yield 'river';
  }
  // The perimeter meets unmodified ground. Copy shared samples exactly.
  for (const k of keys) {
    const s=slot[k];
    for (let v=0;v<3;v++) for (let u=0;u<3;u++) {
      const q=k+(v>>1)*n+(u>>1), t=s+v*3+u, from=slot[q]+(v%2)*3+u%2;
      if (!slot[q] || !(u%2) && !slot[q-1] || !(v%2) && !slot[q-n] || !(u%2+v%2) && !slot[q-n-1]) {
        ground[t]=u%2 ? .5*(H[q]+H[q+1]) : v%2 ? .5*(H[q]+H[q+n]) : H[q];
        water[t]=ground[t]-.25; tint[t]=0;
      } else if (t!==from) { ground[t]=ground[from]; water[t]=water[from]; tint[t]=tint[from]; }
    }
  }
  const channel=td.channel={ slot, keys:Int32Array.from(keys), ground, water, tint, pipes };
  const base=td.terrainAt, pool=td.waterLevelAt, surface=td.surfaceAt, normal=td.deckNormal;
  function terrain(x,z) {
    const u=(x-gx0)*.25, v=(z-gz0)*.25, i=Math.floor(v), j=Math.floor(u), s=slot[i*n+j];
    if (!s) return base(x,z);
    let h=sample(ground,s,2*(u-j),2*(v-i));
    for (let l=0;l<pipes.length;l++) {
      const p=pipes[l], dx=x-p[0], dz=z-p[1];
      if (Math.abs(dx*p[2]+dz*p[3])<=p[4] && Math.abs(dz*p[2]-dx*p[3])<=3)
        h=Math.max(h,p[5]-.55);
    }
    return h;
  }
  td.terrainAt=terrain;
  td.heightAt=(x,z,y)=>Math.max(terrain(x,z),td.overlayAt(x,z,y));
  td.waterLevelAt=(x,z)=>{
    const u=(x-gx0)*.25, v=(z-gz0)*.25, i=Math.floor(v), j=Math.floor(u), s=slot[i*n+j];
    if (!s) return pool(x,z);
    const id=pondId[Math.round(v)*n+Math.round(u)];
    if (id && level[id]!==level[id]) return pool(x,z);
    const y=sample(water,s,2*(u-j),2*(v-i));
    return y>terrain(x,z) && td.overlayAt(x,z,-Infinity)===-Infinity ? y : -Infinity;
  };
  td.surfaceAt=(x,z,y)=>{
    const cls=surface(x,z,y);
    if (!slot[Math.floor((z-gz0)*.25)*n+Math.floor((x-gx0)*.25)] || td.overlayAt(x,z,y)>-Infinity) return cls;
    return td.waterLevelAt(x,z)>-Infinity ? 5 : cls===5 ? 0 : cls;
  };
  td.deckNormal=(x,z,y,out)=>{
    if (normal(x,z,y,out)) return true;
    if (!slot[Math.floor((z-gz0)*.25)*n+Math.floor((x-gx0)*.25)] || td.overlayAt(x,z,y)===-Infinity) return false;
    out.set(base(x-2,z)-base(x+2,z),4,base(x,z-2)-base(x,z+2)).multiplyScalar(.25);
    return true;
  };
  return channel;
}
