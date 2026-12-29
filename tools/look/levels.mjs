// One tree of the detailed look alone, each of its levels (near model, mid model, picture) at the same distances, or as the game
// mixes them: how much it covers for its distance, its outline, its brightness and colour. For handovers nobody can see.
//   YR_URL=... node tools/look/levels.mjs [--shapes 0,5,7] [--at 80,65,58,50,35,26,22,15] [--levels near,mid,card,game] [--strip out.jpg] [--query treepass=one] [--sides 6]
// cover: covered pixels / (height in pixels)², in %; wide, high: outline (between the 1st and the 99th hundredth of the cover) / height in pixels
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors, GAME_URL } from '../lib/startgame.mjs';
const { values: v } = parseArgs({ options: { shapes: { type: 'string', default: '0,5,7' }, at: { type: 'string', default: '80,65,58,50,35,26,22,15' }, levels: { type: 'string', default: 'near,mid,card,game' }, strip: { type: 'string' }, query: { type: 'string', default: 'treepass=one' }, sides: { type: 'string', default: '6' }, json: { type: 'string' }, level: { type: 'string', default: 'high' } } }), win = process.platform === 'win32', errors = [];
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, protocolTimeout: 100000, ...(process.env.PROFILE && { userDataDir: process.env.PROFILE }), args: ['--enable-gpu', '--ignore-gpu-blocklist', win ? '--use-angle=d3d11' : '--use-angle=metal'] }), stop = setTimeout(() => { console.log('TIME LIMIT'); b.close(); }, 100000);
try {
  const page = await b.newPage(); await page.setViewport({ width: 960, height: 600 }); watchErrors(page, 'levels', errors); page.on('console', m => { if (/GL_|THREE/.test(m.text())) console.log(m.text().slice(0, 300)); });
  await startGame(page, { url: GAME_URL + '?nostats&look=real&' + v.query, spawn: { x: 3835, z: 1301 }, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
  const out = await page.evaluate(async ({ shapes, at, levels, sides, strip }) => {
    const THREE = await import('three'), leaf = await import(new URL('./src/look/foliage.js', location)), g = game, r = g.renderer, W = g.world.woods, S = 720, scene = new THREE.Scene(), eye = new THREE.PerspectiveCamera(70, 1, .3, 3000); window.requestAnimationFrame = () => 0;
    const range = W.range.bind(W); range(g.graphics.settings.treeNear); const F = leaf.fades || { near: { value: new THREE.Vector2(-2, -1) }, mid: leaf.fade }, N = F.near.value.clone(), M = F.mid.value.clone();       // (fades: up to 5a1b530f, with a mid model)
    const hemi = g.scene.children.find(o => o.isHemisphereLight).clone(), sun = new THREE.DirectionalLight(g.sun.color, g.sun.intensity * 2.15); hemi.intensity *= .78; sun.position.set(-.45, .8, .35); scene.add(hemi, sun);
    const target = new THREE.WebGLRenderTarget(S, S, { samples: 4, internalFormat: 'RGBA8', colorSpace: THREE.SRGBColorSpace }); target.isXRRenderTarget = true; r.toneMapping = THREE.CustomToneMapping; r.shadowMap.autoUpdate = false; eye.setViewOffset(1440, 1440, 360, 360, S, S);
    const height = 14, wide = s => height * ((s & 7) > 3 ? .65 : .28), res = {}, pictures = {};
    // the trees as the game itself would pick them: one block with one tree
    const block = { real: true, cx: 0, cz: 0, near: { visible: true, count: 1, instanceMatrix: { array: new Float32Array(16) }, instanceColor: { array: new Float32Array(3) }, userData: {} }, far: {} }, views = new Map([['x', { simple: false, detail: { visible: true }, treeLods: [block], td: { x0: 1e6, z0: 1e6 }, woods: [] }]]);
    const cards = new THREE.InstancedMesh(W.far.geometry, W.far.once, 1); cards.frustumCulled = false; cards.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(W.group, cards);
    const a = new Uint8Array(S * S * 4), c = new Uint8Array(S * S * 4), lin = v => (v /= 255) < .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    const shot = (bg, into) => { r.setClearColor(bg, 1); r.setRenderTarget(target); r.clear(); r.render(scene, eye); r.readRenderTargetPixels(target, 0, 0, S, S, into); };
    for (const shape of shapes) for (const d of at) for (const level of levels) {
      const sum = [0, 0, 0, 0, 0, 0]; const from = level === 'game' && strip ? 1 : 0;
      for (let q = 0; q < sides; q++) {
        const turn = q / sides * Math.PI * 2 + .2, m = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(wide(shape), height, wide(shape)));
        m.toArray(block.near.instanceMatrix.array); block.near.instanceColor.array.set([1 + shape * 10, 1, 1]);
        eye.position.set(0, 2.2, d); eye.rotation.set(Math.atan2(height / 2 - 2.2, d), 0, 0); eye.updateMatrixWorld(); const mid = new THREE.Vector3(0, height / 2, 0).distanceTo(eye.position);
        if (level === 'near') { F.near.value.set(1e5, 2e5); F.mid.value.set(1e5, 2e5); } else if (level === 'mid') { F.near.value.set(-2, -1); F.mid.value.set(1e5, 2e5); } else if (level === 'card') { F.near.value.set(-2, -1); F.mid.value.set(-2, -1); } else { F.near.value.copy(N); F.mid.value.copy(M); }
        cards.visible = false; W.view = null; W.changed(); const pace = performance.now; W.update(views, eye.position, 'v' + Math.random());
        W.group.updateMatrixWorld(true); shot(0x000000, a); shot(0xffffff, c);
        let cover = 0, R = 0, G = 0, B = 0; const cols = new Float64Array(S), rows = new Float64Array(S);
        for (let i = 0; i < a.length; i += 4) { const k = 1 - (c[i + 1] - a[i + 1]) / 255; if (k <= .01) continue; cover += k; const p = i / 4; cols[p % S] += k; rows[p / S | 0] += k; R += lin(a[i]); G += lin(a[i + 1]); B += lin(a[i + 2]); }
        const span = l => { let s = 0, lo = 0, hi = 0; for (let i = 0; i < S; i++) { s += l[i]; if (s < cover * .01) lo = i; if (s < cover * .99) hi = i; } return hi - lo; }, tall = height / d * 720 / Math.tan(35 * Math.PI / 180);
        [cover / tall ** 2, span(cols) / tall, span(rows) / tall, R / cover, G / cover, B / cover].forEach((v, i) => { sum[i] += v / sides; });
        if (q === 0 && strip && level === 'game') { const cv = new OffscreenCanvas(S, S), im = new ImageData(new Uint8ClampedArray(S * S * 4), S, S); shot(0xb8cfe0, c); for (let y = 0; y < S; y++) im.data.set(c.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; cv.getContext('2d').putImageData(im, 0, 0); pictures[shape + '|' + d] = [cv, tall]; }
      }
      const [cover, w, h, R, G, B] = sum; ((res[shape] ||= {})[d] ||= {})[level] = { cover: +(cover * 100).toFixed(2), wide: +w.toFixed(3), high: +h.toFixed(3), light: +((.2126 * R + .7152 * G + .0722 * B) * 100).toFixed(2), red: +(R / G).toFixed(2), blue: +(B / G).toFixed(2) };
    }
    let jpg = null; if (strip) { const P = 260, cv = new OffscreenCanvas(P * at.length, P * shapes.length), x = cv.getContext('2d'); shapes.forEach((s, j) => at.forEach((d, i) => { const [p, tall] = pictures[s + '|' + d], k = Math.min(S, tall * 1.18); x.drawImage(p, (S - k) / 2, (S - k) / 2, k, k, i * P, j * P, P, P); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText(d + ' m', i * P + 6, j * P + 18); })); const blob = new Uint8Array(await (await cv.convertToBlob({ type: 'image/jpeg', quality: .9 })).arrayBuffer()); let t = ''; for (let i = 0; i < blob.length; i += 8192) t += String.fromCharCode(...blob.subarray(i, i + 8192)); jpg = btoa(t); }
    return { res, near: N.toArray(), mid: M.toArray(), jpg };
  }, { shapes: v.shapes.split(',').map(Number), at: v.at.split(',').map(Number), levels: v.levels.split(','), sides: +v.sides, strip: !!v.strip });
  console.log('near model until', out.near.map(n => n.toFixed(1)).join('-'), 'm, mid model until', out.mid.map(n => n.toFixed(1)).join('-'), 'm');
  for (const [s, ds] of Object.entries(out.res)) for (const d of v.at.split(',')) console.log(`shape ${s} ${d.padStart(4)} m  ` + Object.entries(ds[d]).map(([l, m]) => `${l} ${m.light === null ? "NOTHING" : ""}${m.cover.toFixed(2).padStart(5)}% ${m.wide.toFixed(2)}x${m.high.toFixed(2)} light ${m.light?.toFixed(2)} r${m.red?.toFixed(2)} b${m.blue?.toFixed(2)}`).join('  | '));
  if (v.strip) writeFileSync(v.strip, Buffer.from(out.jpg, 'base64')); if (v.json) writeFileSync(v.json, JSON.stringify(out.res)); console.log('page errors', errors.length); if (errors.length) process.exitCode = 1;
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; } finally { clearTimeout(stop); await b.close().catch(() => {}); }
