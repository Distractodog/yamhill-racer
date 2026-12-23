import { cellOf } from './geo.js';

// Cell clips and vector tile boundaries can split a strip. Join matching vertices, including bridge approaches.
export function roadNetwork(world, pos, runways = false) {
  const [cx, cz] = cellOf(pos.x, pos.z);
  const nodes = [], edges = [], ids = new Map(), links = [];
  for (let i = cx-1; i <= cx+1; i++) for (let j = cz-1; j <= cz+1; j++) {
    for (const road of world.cellRoads(i,j)) {
      if (road.cls === 2 || !!road.runway !== runways) continue;
      let a;
      for (const [x,z] of road.pts) {
        const key = Math.round(x*2) + ',' + Math.round(z*2);
        let b = ids.get(key);
        if (b == null) {
          b = nodes.length; ids.set(key,b); nodes.push([x,z,runways ? world.heightAt(x,z) : undefined]); links.push(new Map());
        }
        if (a != null && a !== b && !links[a].has(b)) {
          edges.push([a,b,road.w]); links[a].set(b,road.w); links[b].set(a,road.w);
        }
        a = b;
      }
    }
  }
  return { nodes, edges, links };
}

const distance = (a,b) => Math.hypot(b[0]-a[0],b[1]-a[1]);
const yaw = (a,b) => Math.atan2(b[0]-a[0],b[1]-a[1]);

// Bounded depth-first walks prefer continuing straight. Keep a gap between a loop's finish runoff and start.
export function makeCourse(world, pos, target, loop, vehicle) {
  const { nodes, links } = roadNetwork(world,pos);
  const starts = [];
  nodes.forEach(([x,z],i) => {
    const d = Math.hypot(pos.x-x,pos.z-z);
    if (d < 800 && (!loop || links[i].size > 1)) starts.push([d,i]);
  });
  starts.sort((a,b) => a[0]-b[0]);
  let best, score = Infinity;
  for (const [offset,start] of starts.filter((_,i) => i%4===0).slice(0,48)) {
    const path = [], seen = new Set();
    let budget = 5000;
    function walk(id,length,heading,bends = 0) {
      if (--budget < 0 || length > target*1.4 || path.length > 1200) return;
      if (length >= target*.65 && (loop ? id === start : !seen.has(id))) {
        const cost = Math.abs(target-length) + offset + bends*100;
        if (cost < score) { score = cost; best = [...path,id]; }
        if (loop || length >= target) return;
      }
      if (seen.has(id)) return;
      seen.add(id); path.push(id);
      const choices = [];
      for (const next of links[id].keys()) {
        if (seen.has(next) && !(loop && next === start)) continue;
        const angle = yaw(nodes[id],nodes[next]);
        const turn = heading == null ? 1 : Math.cos(angle-heading);
        if (turn > -.55) choices.push({ next, angle, turn });
      }
      choices.sort((a,b) => b.turn-a.turn);
      for (const c of choices) if (budget > 0) walk(c.next,length+distance(nodes[id],nodes[c.next]),c.angle,bends+1-c.turn);
      path.pop(); seen.delete(id);
    }
    walk(start,0);
    if (score < target*.05) break;
  }
  if (!best) return null;
  if (loop) best.splice(-8);
  let length = 0, checkpoint = 180, hash = 2166136261;
  const gates = [], track = [], route = [];
  for (let i=0; i<best.length; i++) {
    const id = best[i], p = nodes[id], [x,z] = p;
    if (i) length += distance(nodes[best[i-1]],p);
    const w = Math.max(4,links[id].get(best[i+1] ?? best[i-1])/2);
    track.push([x,z,w]); route.push([x,z]);
    for (const v of [x,z]) hash = Math.imul(hash ^ Math.round(v*10),16777619);
    if (!i || i===best.length-1 || (length >= checkpoint && i < best.length-18)) {
      gates.push({ x,z,w:w*2,yaw:yaw(nodes[best[Math.max(0,i-2)]],nodes[best[Math.min(i+2,best.length-1)]]) });
      if (i) checkpoint += 180;
    }
  }
  const id = 'earth-'+vehicle+'-'+world.lat.toFixed(5)+'-'+world.lon.toFixed(5)+'-'+(hash>>>0);
  return { id, vehicle, name: loop ? 'Road loop' : 'Road sprint', length, start:gates[0], gates, track, route, ramps:[],
    medals:{ gold:length/30, silver:length/23, bronze:length/16 } };
}

export function racePicker(world, car, start, close) {
  const box = document.createElement('dialog');
  box.style.cssText = 'background:#13252d;color:white;border:1px solid #789;border-radius:16px;padding:24px;font:16px system-ui';
  box.innerHTML = `<h2 style="margin-top:0">Race nearby</h2>
    <select aria-label="Route"><option>A to B</option><option>Loop</option></select>
    <select aria-label="Approximate length"><option value="500">500 m</option><option value="1000">1 km</option><option value="2000">2 km</option></select>
    <select aria-label="Vehicle"><option value="car">Car</option><option value="bike">Bike</option></select>
    <p>Times are saved in this browser.</p><button>Start race</button> <button>Cancel</button>`;
  const [shape, length, kind] = box.querySelectorAll('select');
  kind.value = car.kind === 'bike' ? 'bike' : 'car';
  for (const el of box.querySelectorAll('select,button')) el.style.cssText='font:inherit;padding:8px;border-radius:6px';
  box.querySelector('button').onclick = () => {
    const race = makeCourse(world,car.pos,+length.value,shape.selectedIndex,kind.value);
    if (race) start(race);
    else box.querySelector('p').textContent = 'No route found. Try another length or place.';
  };
  box.querySelector('button:last-child').onclick = close;
  box.oncancel = close;
  document.body.append(box); box.showModal();
  return box;
}
