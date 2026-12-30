// Streams the tiled world (tools/build_tiles.py): loads tiles around the camera and builds their meshes.
// World space: metres, x = east, z = south, y = up. Origin = centre of the map.
import { nightAttribute, nightMaterial, nightUniform } from './nightlights.js';
import * as THREE from 'three';
import { roadJoin } from './roads.js';
import { weathered, waterLook, GRAIN, grainPixels, lookUniforms } from './groundlook.js';
import { FAR_LEAFY } from './woodlook.js';
import { REAL } from './look/look.js';
import { createTreeBreakFX } from './treebreakfx.js';
import { treeCode } from './treeshapes.js';
import { createTrees } from './treestyles.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeWorld, makeTileDataSteps } from './data.js';
import { applyStorefronts, storefrontsFor } from './storefronts.js';
import { readTileRaw, decodeTileSteps, fetchReader, groundFile } from './tilepack.js';
import { createSteadyVelocity, createTileQueue, fetchTileParts, frameBudget, HOLD, REF_FRAME_MS } from './tilequeue.js';
import { buildBridgeSteps, showBridges } from './bridges.js';
import { installPerf } from './perf.js';
import { createTileScenery } from './scenery.js';
import { terrainEdgeShader, TERRAIN_CHUNK } from './terrainmesh.js';
import { buildCampusGateGeometry } from './campusgate.js';
import { campusLook, placeCampus } from './campusmodel.js';
import { plantedGeometries } from './campusgrounds.js';
import { shareCorners } from './sharedcorners.js';
import { holdStill, treeBounds } from './tilerest.js';
import { TRACK } from './campustrack.js';
import { buildTrackMeshes } from './campustrackmodel.js';
import { placeLandmarks } from './landmarksmodel.js';
import { townRange } from './townmodel.js';
import { aerialPaint, AERIAL_PX } from './aerialpaint.js';
import { createTileWorkers } from './tileworkers.js';
import { tileMeshes, simpleChunks, nearHouses, restoreGeometry, restoreRoad } from './tilemeshes.js';
import { PROP_R, addProps, propGeometries, showProps } from './propsmodel.js';
import { SIGN_R, signMaterial, showSigns } from './signsmodel.js';
import { CAMPUS_ITEM_R, addCampusItems, campusItemGeometries, showCampusItems } from './campusitemsmodel.js';

export const SURFACES = ['grass', 'forest floor', 'dirt trail', 'asphalt', 'gravel', 'water', 'concrete', 'running track'];

// Tiles within LOAD_R of the camera are loaded (in the background, a few ms per frame); beyond DROP_R they're dropped.
const LOAD_R = 1300, DROP_R = 2600, FRAME_BUDGET_MS = 5;
const AHEAD_S = 5, AHEAD_MAX = 1200;     // look-ahead loading at speed (AHEAD_MAX + LOAD_R stays inside DROP_R)
const AHEAD_JET = 1800;                   // the detailed look at jet speed: a second earlier (what lies ahead is then kept that far)
// Heights above ground (m). From FIRST_AGL up a tile comes as its simple version first (terrain + aerial picture,
// aerialpaint.js), the full one following at once. Above FULL_AGL (hysteresis) the simple one is enough: between the
// CLIMB heights houses and trees give way to the same ones in the picture, the farthest first.
const FIRST_AGL = 180, FULL_AGL = [1450, 1550], CLIMB = [1350, 1650], CLIMB_R = 2600;
const JET_SPEED = 1000 / 3.6, UPLOAD_BYTES = 1.5e6;     // m/s; new mesh data sent to the graphics card per frame

// detail: Settings → Graphics distances (graphics.js, graphicsapply.js → setDetail); the defaults are High
const DETAIL = { load: 1, terrain: 1, treeNear: 420, treeFar: Infinity, props: 1, scenery: 1, campusItems: 1, townNear: 1, townFar: 1,
  campusNear: 250, shadows: true, water: true };

export async function loadWorld(renderer, detailIn = {}) {
  const detail = { ...DETAIL, ...detailIn };
  const notePerf = installPerf(renderer);
  const base = 'assets/';
  const W = await fetch(base + 'world.json').then(r => r.json());
  // names, limits and routes for the road signs, and paint on the roads (signs.js); without the file there are none
  const signs = fetch(base + 'signs.json').then(r => r.ok ? r.json() : null).catch(() => null);
  W.lite = !!detail.lite;                         // phones: smaller meshes (tilemeshes.js)
  const world = makeWorld(W), closeTown = REAL && !W.lite ? (await import('./look/closetown.js')).createCloseTown() : null, workers = createTileWorkers(W.lite ? 20000 : 0, closeTown?.connect);
  const T = W.tile, HS = W.hstep;
  const group = new THREE.Group();
  const available = new Set(W.tiles.map(([tx, tz]) => world.key(tx, tz)));

  // shared by every tile
  const stripMat = groundMaterial(null);
  const bankMat = weathered(new THREE.MeshLambertMaterial({ vertexColors:true, side:THREE.DoubleSide, flatShading:true }), 'roof');
  const plantedTrees = plantedGeometries().map(shareCorners);
  const windTime = { value: 0 };
  // Sway only the upper canopy. Shader animation avoids rebuilding instance matrices.
  const sway = material => { material.onBeforeCompile = shader => {
    shader.uniforms.windTime = windTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float windTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float windPhase = instanceMatrix[3].x * 0.013 + instanceMatrix[3].z * 0.017;
          float canopy = smoothstep(0.22, 1.1, position.y);
          transformed.x += sin(windTime * 1.15 + windPhase) * 0.012 * canopy;
          transformed.z += cos(windTime * 0.85 + windPhase) * 0.008 * canopy;
        #endif`);
  }; return material; };
  const treeMat = weathered(sway(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), 'tree');
  let woods = createTrees({ sway, finish: material => weathered(material, 'tree'), own: W.lite });
  if (REAL && !W.lite) { woods = await (await import('./look/realtrees.js')).createRealTrees(woods, renderer); group.add(woods.group); }      // the detailed look
  let plants = null;                                // its grass and ferns, once the world is there (below)
  let sceneryTime = 0, nightAmount = 0;
  const buildingMat = weathered(nightMaterial(new THREE.MeshLambertMaterial({ vertexColors: true })), 'roof');
  closeTown?.walls(buildingMat);
  const campusMat = weathered(nightMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), 'roof');
  // the picture of the whole valley (farterrain.js), once it is there: high up the sharp tiles take its colours towards
  // their edge, so no square shows where they end. x, y: distances from the camera (m); z: strength
  const farPicture = { map: { value: null }, leafy: { value: FAR_LEAFY }, rect: { value: new THREE.Vector4(0, 0, 1, 1) }, edge: { value: new THREE.Vector3(1, 2, 0) } };
  const waterUniforms = { time: { value: 0 }, waveAmp: { value: detail.water ? 1 : 0 } };
  const waterMat = new THREE.MeshLambertMaterial({ color: 0x3d8fc4, transparent: true, opacity: 0.8, flatShading: true });
  waterMat.onBeforeCompile = sh => {
    sh.uniforms.time = waterUniforms.time; sh.uniforms.waveAmp = waterUniforms.waveAmp;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;\nuniform float waveAmp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        transformed.y += (sin(wp.x * 0.35 + time * 1.7) * 0.035 + cos(wp.z * 0.42 + time * 1.3) * 0.035) * waveAmp;`);
    sh.vertexShader = towardsCamera(sh.vertexShader, 0.002);
    waterLook(sh);
    sh.vertexShader='attribute float riverSky; varying float vRiverSky;\n'+sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRiverSky=riverSky;');
    sh.fragmentShader='varying float vRiverSky;\n'+sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight*=vRiverSky;\n#include <opaque_fragment>');
  };
  if (REAL) waterMat.transparent = false;          // the detailed look mirrors on it and paints its depth
  const roadside = REAL && !W.lite ? (await import('./look/roadside.js')).realProps() : null, propGeos = roadside?.geos || propGeometries();
  const campusItemGeos = campusItemGeometries();
  const propMat = weathered(nightMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), 'roof');
  const SHARED = new Set([...plantedTrees, ...Object.values(propGeos), ...Object.values(campusItemGeos), ...woods.geometries]);

  const vis = new Map();            // key -> { group, chunks, treeLods, treeMats, textures, materials }
  let version = 0;                  // counts tiles arriving and leaving (farshadows.js)
  let lastShadowAt = null;          // where the shadow casters were last rebuilt
  const standing = [[plantedTrees[0], treeMat], [woods.near[0], woods.levels.near.material]].map(([geometry, material]) => {
    const m = new THREE.InstancedMesh(geometry, material, 1); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.receiveShadow = true; return m;
  });
  if (woods.real) standing.push(...woods.standing());
  const treeFX = createTreeBreakFX(world, group, woods.whole, vis, () => { lastShadowAt = null; woods.changed?.(); }, standing, woods.topMaterial);
  SHARED.add(treeFX.stumpGeo);

  // data and ground bitmaps together; if either fails, the bitmaps made are closed (tilequeue.js fetchTileParts)
  function fetchTile(job) {
    const { tx, tz, reload, abort } = job, simple = job.simple || job.groundFirst;
    const dir = `${base}tiles/${tx}_${tz}/`;
    const options = { signal: abort.signal, ...(reload ? { cache: 'reload' } : {}) };
    const ground = fetch(dir + groundFile(W.packed), options).then(r => {
      if (!r.ok) throw new Error(`${dir}${groundFile(W.packed)}: ${r.status}`);
      return r.blob();
    });
    return fetchTileParts(
      async () => {
        const raw = await readTileRaw(fetchReader(dir, options), W.packed);
        return (await workers.decode(raw, { tx, tz, simple, ground: await ground }, W, job)) || raw;
      },
      // Decode once, then crop the bitmap for four separately budgeted uploads.
      async () => {
        const source = await createImageBitmap(await ground, { imageOrientation: 'none' });
        try {
          return [0, 1, 2, 3].map(q =>
            createImageBitmap(source, (q % 2) * 1024, (q >> 1) * 1024, 1024, 1024));
        } finally {
          source.close();
        }
      });
  }

  // An upgrade replaces its tile in one frame, so its meshes go to the graphics card before that, a share per frame:
  // three.js uploads whatever is in the scene, drawn or not, and these stand-ins have an invisible material.
  const uploads = new THREE.Group(), unseen = new THREE.MeshBasicMaterial({ visible: false });
  group.add(uploads);
  let uploaded = 0;
  function* upload(o) {
    if (o.children.length) for (const child of o.children) yield* upload(child);
    if (!o.isMesh || respawning) return;
    const m = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, unseen, 0) : new THREE.Mesh(o.geometry, unseen);
    if (o.isInstancedMesh) {
      m.instanceMatrix = o.instanceMatrix; m.instanceColor = o.instanceColor;
      uploaded += o.instanceMatrix.array.byteLength + o.instanceColor.array.byteLength;
    } else {
      for (const name in o.geometry.attributes) uploaded += o.geometry.attributes[name].array.byteLength;
      uploaded += o.geometry.index?.array.byteLength || 0;
    }
    m.frustumCulled = false; m.raycast = () => {}; uploads.add(m);
    if (uploaded > UPLOAD_BYTES) yield HOLD;
  }
  const view = { x: 0, z: 0 };                    // the camera, for the levels an upgrade will show first
  const levelAt = c => {
    // A phone can be standing on the corner of a 500 m chunk while its
    // centre is beyond the fine level. Keep the contact mesh underfoot.
    if (c.channel && detail.terrain<1 && Math.abs(c.cx-view.x)<276 && Math.abs(c.cz-view.z)<276) return 0;
    const d = Math.hypot(c.cx - view.x, c.cz - view.z) / detail.terrain;
    return d < 420 ? 0 : d < 850 ? 1 : d < 1500 ? 2 : 3;
  };
  let respawning = false;                         // a hold for loading ground: nothing moves, so upload at will

  // builds one tile's data and meshes, yielding between pieces so the frame budget can pause it. job.partial holds what
  // is built so far, so a failure part-way (tilequeue.js) can free it
  function* buildTile(tx, tz, raw, img, job = {}) {
    const decoded = job.previous ? null : raw.hbuf ? raw : yield* decodeTileSteps(raw);
    const td = job.previous?.td || (yield* makeTileDataSteps(W, tx, tz, decoded));
    const stores = !job.previous && storefrontsFor(tx, tz, base); if (stores) applyStorefronts(td, yield stores);     // named shop fronts
    const g = new THREE.Group(), out = { td, group: new THREE.Group(), detail: g, simple: job.simple, chunks: [], treeLods: [], buildingLods: [], propLods: [], campusLods: [], campusItemLods: [], signBlocks: [], treeMats: null, tgrid: null, solids: [] };
    out.textures = []; out.materials = []; job.partial = out;
    out.group.add(g);
    const quarterMats = job.previous?.materials || [];
    if (!job.previous) {
      const image = decoded.aerial ?? (yield* aerialPaint(W, tx, tz, decoded, img));
      if (image) {
        const map = new THREE.DataTexture(image, AERIAL_PX, AERIAL_PX);
        map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
        map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
        out.textures.push(map);
        // strength 0..1, and the distances from the camera (m) between which it takes over;
        // z: 1 = its water too, 0 = not under the tile's own transparent water
        out.aerial = { map, origin: new THREE.Vector2(td.x0, td.z0), strength: { value: 0 }, edge: { value: new THREE.Vector3(-2, -1, 1) } };
        renderer.initTexture(map); if (W.lite) map.image.data = null; yield W.lite && !job.groundFirst ? HOLD : 'texture';
      }
    }
    for (const bmp of img) {
      const tex = new THREE.Texture(bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true;
      const m = groundMaterial(tex, T, TERRAIN_CHUNK * HS, out.aerial, farPicture); out.textures.push(tex); out.materials.push(m); quarterMats.push(m);
      renderer.initTexture(tex);                   // upload now, one quarter per slice, not on the tile's first frame
      if (W.lite) bmp.close();
      yield W.lite && !job.groundFirst ? HOLD : 'texture';
    }
    if (job.previous) yield 'bridges';
    // Copy bridge metadata onto rendering strips before drawing the shallow road skirts.
    function* bridges() {
      out.bridges = yield* buildBridgeSteps(td, campusMat);
      if (out.bridges) { g.add(out.bridges.near, out.bridges.far); closeTown?.bridge(out.bridges, td.bridgePlan); }
    }
    const groundOnly = REAL && job.groundFirst;      // the detailed look: bridges take as long as all the ground's data, so ground first
    if (!job.simple && !groundOnly) yield* bridges();
    // Keep collision bounds on the original footprints, including on the fallback path.
    if (!job.previous) for (const b of td.buildings) {
      if (b.campusPart || b.landmarkPart || !b.pts || b.pts.length < 3) continue;
      let lo = Infinity, hi = -Infinity;
      for (const [x, z] of b.pts) { const h = td.terrainAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      b.lo = lo; b.top = hi + (b.h || 6);
    }
    // Fast and low: the ground is there now, a second or more before the roads and houses this same job goes on to
    // build. From here on the job is an upgrade of that ground (finish swaps them).
    if (job.groundFirst) {
      const first = { td, group: new THREE.Group(), detail: new THREE.Group(), simple: true, chunks: [], treeLods: [], buildingLods: [], propLods: [], campusLods: [], campusItemLods: [], signBlocks: [], treeSlots: [], treeMats: null, tgrid: null, solids: [],
        aerial: out.aerial, textures: out.textures.splice(0), materials: out.materials.splice(0) };
      first.group.add(first.detail);
      for (const chunk of (raw.simple || (yield* simpleChunks(W, tx, tz, td.H.buffer))).chunks) {
        const m = new THREE.Mesh(restoreGeometry(chunk.levels[0], W.lite), quarterMats[chunk.quarter]); if (REAL) m.renderOrder = .5;      // (the detailed look draws ground last: most of it is under roads and houses)
        m.receiveShadow = true; m.visible = false; first.group.add(m);
        first.chunks.push({ levels: [m], cx: chunk.cx, cz: chunk.cz, lv: -1 });
      }
      showNew(job.k, first);
      job.previous = first; job.img = null;      // (the shown tile owns the bitmaps now)
      yield 'bridges';
      if (groundOnly) yield* bridges();
    }
    if (!job.simple) {
      const known = yield signs, paint = known?.tiles[world.key(tx, tz)] ?? known?.tiles[`${tx}_${tz}`];
      td.signs = paint ? { paint: { s: [], ...paint }, texts: known.texts } : null;
      yield 'mesh-request';
    }
    const paced = job.previous && !job.groundFirst;    // (fast and low the roads must be there in time: no waiting for uploads)
    const focus = { x: view.aheadX ?? view.x, z: view.aheadZ ?? view.z };
    const request = !job.simple && workers.meshes(td, W, job, focus);
    const pack = job.simple ? raw.simple || (yield* simpleChunks(W, tx, tz, td.H.buffer))
      : (request && (yield request)) || (yield* tileMeshes(td, W, focus));
    for (const chunk of pack.chunks) {
      const levels = [];
      for (const geo of chunk.levels) {
        const m = new THREE.Mesh(restoreGeometry(geo, W.lite), quarterMats[chunk.quarter]); if (REAL) m.renderOrder = .5;
        m.receiveShadow = true; m.visible = false; out.group.add(m); levels.push(m);
      }
      chunk.channel = td.channel && levels[0].geometry.attributes.position.count > (TERRAIN_CHUNK+1)**2;
      if (paced) yield* upload(levels[levelAt(chunk)]);
      out.chunks.push({ levels, cx: chunk.cx, cz: chunk.cz, channel:chunk.channel, lv: -1 });
      yield 'terrain';
    }
    if (job.simple) { out.treeSlots = []; return out; }
    for (const road of pack.roads) {
      const o = restoreRoad(road, stripMat, W.lite ? detail : null); g.add(o);
      if (paced) for (const lod of [o, ...o.children]) if (lod.isLOD) yield* upload(lod.levels[1].object);
      yield 'roads';
    }
    out.treeMats = pack.treeMats; out.treeSlots = pack.treeSlots;
    if (woods.real) woods.plant(pack, td);
    for (const { planted, broad, cx, cz, matrices, colors } of pack.treeLods) {
      const own = planted && plantedTrees[broad ? 1 : 0];
      const kind = broad ? 1 : 0;
      if (woods.real) {
        const mesh = woods.block(matrices, colors); mesh.boundingSphere = treeBounds(matrices); mesh.visible = false; woods.stand(mesh, kind);
        g.add(mesh); out.treeLods.push({ near: mesh, far: mesh, cx, cz, broad: kind, top: woods.top, real: true });
        if (paced) yield* upload(mesh);
        yield 'trees'; continue;
      }
      const near = new THREE.InstancedMesh(own || woods.near[kind], own ? treeMat : woods.levels.near.material, matrices.length / 16);
      const far = new THREE.InstancedMesh(own || woods.far[kind], own ? treeMat : woods.material, near.count);
      near.instanceMatrix.array = matrices;
      far.instanceMatrix = near.instanceMatrix;
      near.instanceColor = far.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
      near.boundingSphere = treeBounds(matrices); far.boundingSphere = near.boundingSphere.clone();
      near.receiveShadow = true; near.castShadow = !!own; near.visible = far.visible = false;
      g.add(near, far); out.treeLods.push({ near, far, cx, cz, ...(!own && { broad: kind, top: woods.top }) });
      if (!own) woods.stand(far, kind);
      if (paced) yield* upload(far);
      yield 'trees';
    }
    for (const cell of pack.buildingLods) {
      const near = new THREE.Mesh(cell.near ? restoreGeometry(cell.near) : new THREE.BufferGeometry(), buildingMat);
      const far = new THREE.Mesh(restoreGeometry(cell.far, W.lite), buildingMat);
      near.receiveShadow = far.receiveShadow = true;
      near.visible = far.visible = false;
      if (cell.casts) {                        // shop fronts: the thinnest parts throw no shadow (townmodel.js shadowFirst)
        near.onBeforeShadow = () => near.geometry.setDrawRange(0, cell.casts);
        near.onAfterShadow = () => near.geometry.setDrawRange(0, Infinity);
      }
      g.add(near, far); out.buildingLods.push({ near, far, cx: cell.cx, cz: cell.cz, ids: cell.ids });
      if (cell.close) closeTown?.add(out.buildingLods.at(-1), `${tx},${tz}`, cell);
      if (paced) yield* upload(far);
      yield 'buildings';
    }
    for (const block of pack.banks || []) {
      const build=geo=>{
        const mesh=new THREE.Mesh(restoreGeometry(geo,W.lite),bankMat);
        mesh.receiveShadow=true;
        mesh.matrixAutoUpdate=false;
        g.add(mesh);
        return mesh;
      };
      const near=build(block.near);
      if (block.far!==false) (out.bankLods ||= []).push({
        near, far:block.far && build(block.far), center:block.center, radius2:block.range**2,
      });
    }
    if (pack.water) {                          // ponds + river pools (watermesh.js)
      const m = new THREE.Mesh(restoreGeometry(pack.water, W.lite), waterMat); m.receiveShadow = true; m.renderOrder = 1; g.add(m);
    }
    yield 'campus';
    // buildings: planned town blocks, plus the hand-made campus
    const cGeos = [], lGeos = [], look = campusLook?.tile(td), solidMat = look ? buildingMat : campusMat;      // look: the detailed look (look/campus.js)
    if (td.tx === 0 && td.tz === 0) cGeos.push(buildCampusGateGeometry(td.terrainAt));
    for (const b of td.buildings) {
      if (b.campusPart) {      // hand-made campus building (campus.js), drawn once from its first footprint
        if (b.campus && look) { yield* look.place(g, out.campusLods, cGeos, b.campus, solidMat); yield 'buildings'; }
        else if (b.campus) { placeCampus(g, out.campusLods, cGeos, b.campus, td.terrainAt, campusMat); yield 'buildings'; }
        continue;
      }
      if (b.landmarkPart) {   // hand-made landmark (landmarks.js), drawn once from its first footprint
        if (b.landmark && look) { look.landmark(lGeos, b.landmark); yield 'buildings'; }
        else if (b.landmark) { placeLandmarks(lGeos, b.landmark, td.terrainAt); yield 'buildings'; }
        continue;
      }
    }
    look?.more(cGeos);
    if (cGeos.length) {
      const cm = new THREE.Mesh(mergeGeometries(cGeos.map(g => nightAttribute(g))), solidMat); cm.name = 'campus'; cm.castShadow = cm.receiveShadow = true; g.add(cm); out.solids.push(cm);
      cGeos.forEach(x => x.dispose());
    }
    const [tcx, tcz] = TRACK.c;      // the running track north of the gym (campustrack.js)
    if (tcx >= td.x0 && tcx < td.x0 + T && tcz >= td.z0 && tcz < td.z0 + T) { g.add(...buildTrackMeshes(td.terrainAt)); yield 'track'; }
    if (lGeos.length) {
      const lm = new THREE.Mesh(mergeGeometries(lGeos), solidMat); lm.name = 'landmarks'; lm.castShadow = lm.receiveShadow = true; g.add(lm); out.solids.push(lm);
      lGeos.forEach(x => x.dispose());
    }
    for (const { cx, cz, geometry } of pack.signs) {
      const geo = restoreGeometry(geometry, W.lite), mesh = new THREE.Mesh(geo, signMaterial());
      mesh.name = 'road-signs'; mesh.position.set(cx, 0, cz); mesh.visible = false; g.add(mesh);
      out.signBlocks.push({ mesh, cx, cz, y: geo.boundingSphere.center.y });
      if (paced) yield* upload(mesh);
    }
    yield* addProps(g, out.propLods, td, propGeos, roadside?.material || propMat, pack.props);
    yield* addCampusItems(g, out.campusItemLods, td, campusItemGeos, look ? solidMat : propMat);
    if (look) out.campusTrims = look.finish(g, solidMat);
    out.nightPools = g.children.filter(m => m.name === 'night-lamp-pools');
    out.scenery = createTileScenery(td, roadside?.scenery); g.add(out.scenery.group);
    out.textures.push(...out.scenery.textures); out.materials.push(...out.scenery.materials);
    yield 'scenery';
    return out;
  }

  // A dropped tile's materials are disposed, except one that is the last user of its shader program: three.js would
  // delete that program and compile it again (a stutter) as soon as the next tile using it is drawn, which happens after
  // every teleport, H or far respawn (all old tiles drop before the new ones arrive). Kept, it costs no GPU memory (its
  // textures are freed with the tile); at most one is kept per program.
  const keepers = new Set();
  const lastUser = m => { const ps = renderer.properties?.get(m)?.programs; return !!ps && [...ps.values()].some(p => p.usedTimes === 1); };
  function joinRoads(v) {
    const { tx, tz } = v.td;
    v.joins = new Map();
    for (const [dx, dz] of [[1,0], [-1,0], [0,1], [0,-1]]) {
      const other = vis.get(world.key(tx + dx, tz + dz));
      if (!other?.joins) continue;
      const mesh = dx + dz > 0 ? roadJoin(v.td, other.td, stripMat) : roadJoin(other.td, v.td, stripMat);
      if (!mesh) continue;
      v.joins.set(other, mesh); other.joins.set(v, mesh);
      v.group.add(mesh);
    }
  }
  function dispose(v) {
    closeTown?.drop(v);
    v.joins?.forEach((mesh, other) => {
      other.joins.delete(v); mesh.removeFromParent(); mesh.geometry.dispose();
    });
    v.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose(); });
    v.textures.forEach(t => { t.dispose(); t.image?.close?.(); });
    v.materials.forEach(m => { if (lastUser(m)) keepers.add(m); else m.dispose(); });
    group.remove(v.group);
  }

  function showNew(k, v) {
    world.add(v.td); holdStill(v.group, v.scenery?.group); if (REAL) v.group.userData.still = true;
    vis.set(k, v); group.add(v.group); version++; lastShadowAt = null;
  }

  // fetch → build in time slices → add to the world; a tile that fails is freed and retried later (tilequeue.js)
  const queue = createTileQueue({
    fetch: job => job.previous ? { img: [] } : fetchTile(job),
    build: (job, { data, img }) => { job.img = img; return buildTile(job.tx, job.tz, data, img, job); },
    finish: (job, v) => {
      // Promote in one frame, keeping the same query objects and four textures.
      // The old group owns them until the replacement has finished successfully.
      if (job.previous) {
        const old = job.previous;
        if (vis.get(job.k) !== old) { dispose(v); return; }
        v.aerial = old.aerial;
        v.materials.push(...old.materials.splice(0));
        v.textures.push(...old.textures.splice(0));
        dispose(old);
      } else world.add(v.td);
      holdStill(v.group, v.scenery?.group); if (REAL) v.group.userData.still = true;      // (look/stillshade.js)
      vis.set(job.k, v); group.add(v.group); version++;
      if (!v.simple) { treeFX.attach(v); joinRoads(v); }
      lastShadowAt = null;
    },
    free: job => {
      const v = job.partial;
      if (v) { if (vis.get(job.k) === v) { vis.delete(job.k); world.remove(job.tx, job.tz); } dispose(v); }
      job.img?.forEach(b => b.close?.());
    },
  });
  function startLoad(tx, tz, simple, groundFirst = false) {
    const k = world.key(tx, tz);
    const previous = vis.get(k);
    if ((previous && (!previous.simple || simple)) || !available.has(k)) return null;
    return queue.start(k, { tx, tz, simple, previous, groundFirst: groundFirst && !simple && !previous });
  }
  // distance from a point to a tile's square
  const tileDistance = (tx, tz, x, z) => Math.hypot(Math.max(0, Math.abs(tx * T - x) - T / 2), Math.max(0, Math.abs(tz * T - z) - T / 2));

  // which tiles should be loaded around a point
  function wanted(x, z, R) {
    const out = [];
    const [a0, b0] = world.tileIndex(x - R, z - R), [a1, b1] = world.tileIndex(x + R, z + R);
    for (let tz = b0; tz <= b1; tz++) for (let tx = a0; tx <= a1; tx++) {
      const rx0 = tx * T - T / 2, rz0 = tz * T - T / 2;
      const dx = Math.max(rx0 - x, 0, x - (rx0 + T)), dz = Math.max(rz0 - z, 0, z - (rz0 + T));
      if (Math.hypot(dx, dz) < R && available.has(world.key(tx, tz))) out.push([tx, tz]);
    }
    return out;
  }

  // Start empty: the session picker chooses the streaming focus before any tile is requested.
  const full = ([tx, tz]) => vis.get(world.key(tx, tz))?.simple === false;
  function spawnProgress(x, z) {
    const tiles = wanted(x, z, LOAD_R * detail.load);
    return { done: tiles.filter(full).length, total: tiles.length };
  }

  // vel (m/s, optional): at speed, also load around a point up to AHEAD_S seconds ahead, nearest-to-that-point
  // first, and allow more build time per frame, so the map keeps up even at 1000 km/h
  // extraMs: more build time while the game is paused for the ground to load (a respawn hold, respawnhold.js)
  // The budget is for a 60 Hz frame; slower frames get more (tilequeue.js frameBudget), by the frame interval measured
  // here (smoothed; gaps over 250 ms, a hidden tab or a held frame, are left out).
  let lastAt = 0, frameMs = REF_FRAME_MS, raceLoadTiles = [], raceReturnTiles = [];
  let wantFull = true;
  const steady = createSteadyVelocity();
  const buildStatus = { budget: 0 };
  function update(cam, velocity, extraMs = 0) {
    const at = performance.now(), gap = at - lastAt; lastAt = at;
    const vel = steady(velocity, at, !!extraMs || Math.hypot(cam.x - view.x, cam.z - view.z) > 200);   // (view: the last frame's camera)
    if (gap > 0 && gap < 250) frameMs += (gap - frameMs) * 0.1;
    const sp = vel ? Math.hypot(vel.x, vel.z) : 0, early = REAL && !W.lite && sp >= JET_SPEED, la = Math.min(early ? AHEAD_JET : AHEAD_MAX, sp * AHEAD_S) / (sp || 1);
    const ax = cam.x + (vel ? vel.x * la : 0), az = cam.z + (vel ? vel.z * la : 0);
    // Bias town blocks toward the next second of driving, capped at half a block.
    const lead = Math.min(1, 100 / (sp || 1));
    view.aheadX = cam.x + (vel ? vel.x * lead : 0);
    view.aheadZ = cam.z + (vel ? vel.z * lead : 0);
    const want = new Map();
    const R = LOAD_R * detail.load;
    for (const [tx, tz] of [...wanted(cam.x, cam.z, R), ...(la ? wanted(ax, az, R) : [])]) want.set(world.key(tx, tz), [tx, tz]);
    for (const [tx, tz] of raceLoadTiles) {
      if (available.has(world.key(tx, tz))) want.set(world.key(tx, tz), [tx, tz]);
    }
    const pinned = new Set([...raceLoadTiles, ...raceReturnTiles].map(([tx, tz]) => world.key(tx, tz)));
    const [cx, cz] = world.tileIndex(cam.x, cam.z);
    const nx = (cam.x + ax) / 2, nz = (cam.z + az) / 2;
    const d2 = ([tx, tz]) => tx === cx && tz === cz ? -1 : (tx * T - nx) ** 2 + (tz * T - nz) ** 2;
    // at most 3 tiles in flight, but the tile under the camera never waits behind look-ahead tiles from before a
    // respawn / teleport
    // Ground vehicles need every obstacle even at top speed, so low down tiles load straight to full (at jet speed
    // their ground shows first, buildTile's groundFirst).
    const agl = cam.y - world.terrainAt(cam.x, cam.z);
    view.x = cam.x; view.z = cam.z; view.agl = agl; respawning = !!extraMs;
    wantFull = respawning || agl < FULL_AGL[wantFull ? 1 : 0];
    const simple = !respawning && agl > FIRST_AGL;
    // Drop work left behind by a turn, a respawn or a teleport, before it holds up the tiles needed now.
    for (const job of [...queue.active.values()]) {
      if (!want.has(job.k) && !pinned.has(job.k) && Math.min(tileDistance(job.tx, job.tz, cam.x, cam.z), tileDistance(job.tx, job.tz, ax, az)) > R + 200) queue.cancel(job);
    }
    let loads = 0, upgrades = 0;
    for (const job of queue.active.values()) if (job.previous) upgrades++; else loads++;
    // Upgrades have their own slots, worker and turn in the queue: they never hold up a tile that is not there yet.
    // At jet speed one at a time, and none for a tile already behind.
    const most = sp >= JET_SPEED ? 1 : 2;
    for (const [tx, tz] of [...want.values()].sort((p, q) => d2(p) - d2(q))) {
      const k = world.key(tx, tz), v = vis.get(k), pin = pinned.has(k);
      if (queue.loading.has(k) || (v && !v.simple)) continue;
      if (!v) { if ((loads < (early ? 4 : 3) || (tx === cx && tz === cz)) && startLoad(tx, tz, simple && !pin, sp >= JET_SPEED && !respawning && !pin)) loads++; continue; }
      if (upgrades >= most || !(wantFull || pin)) continue;
      if (sp >= JET_SPEED && !pin && ((tx * T - cam.x) * vel.x + (tz * T - cam.z) * vel.z) / sp < -T / 2) continue;
      if (startLoad(tx, tz, false)) upgrades++;
    }
    // a phone lets ground go soon after it stops being wanted (graphics.js PHONE)
    const drop = detail.keep ? Math.min(DROP_R, R + la * sp + detail.keep) : DROP_R;
    for (const [k, v] of vis) {
      const t = world.tiles.get(k); if (!t) continue;
      const dx = Math.max(t.x0 - cam.x, 0, cam.x - (t.x0 + T)), dz = Math.max(t.z0 - cam.z, 0, cam.z - (t.z0 + T));
      if (Math.hypot(dx, dz) > (early && tileDistance(t.tx, t.tz, ax, az) < R + 200 ? Infinity : drop) && !pinned.has(k)) { dispose(v); vis.delete(k); world.remove(t.tx, t.tz); version++; lastShadowAt = null; }
    }
    // build steps within this frame's budget, nearest tile first, by the same point the loads are ordered by (after a
    // respawn / teleport the queue can still hold tiles from where the vehicle was)
    buildStatus.budget = frameBudget(FRAME_BUDGET_MS + Math.min(4, sp / 60), frameMs) + extraMs;
    // tiles not there yet before upgrades. Stand-ins of the last frame's uploads are done with.
    uploads.clear(); uploaded = 0;
    if (REAL) {
      // The detailed look at jet speed: ground that is not there yet comes before the houses of ground that is, and no
      // full meshes are begun for a tile already behind.
      const jet = sp >= JET_SPEED && !respawning;
      for (const j of queue.active.values()) j.behind = jet && !pinned.has(j.k) && !!j.previous && ((j.tx * T - cam.x) * vel.x + (j.tz * T - cam.z) * vel.z) / sp < -T / 2;
      workers.pump();
      queue.update(buildStatus.budget, j => d2([j.tx, j.tz]) + (j.previous && (jet || !j.groundFirst) ? 1e12 : 0) + (j.behind ? 1e12 : 0), jet ? j => !j.previous : null);
      return;
    }
    queue.update(buildStatus.budget, j => d2([j.tx, j.tz]) + (j.previous && !j.groundFirst ? 1e12 : 0));
  }

  // shadow casters: only trees near the car (that's all the shadow area covers); invisible in the normal view
  const SHADOW_R = 75;
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const casters = woods.near.map(geo => {
    const m = new THREE.InstancedMesh(geo, ghost, 4000);
    m.customDepthMaterial = woods.depth; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(12000), 3);
    m.count = 0; m.castShadow = true; m.frustumCulled = false; group.add(m); return m;
  });
  function updateShadows(p) {
    if (!detail.shadows) { if (lastShadowAt !== 'off') { casters.forEach(m => { m.count = 0; }); woods.shadows?.(vis, p, false); lastShadowAt = 'off'; } return; }
    if (lastShadowAt === 'off') lastShadowAt = null;
    if (lastShadowAt && Math.hypot(p.x - lastShadowAt.x, p.z - lastShadowAt.z) < 10) return;
    lastShadowAt = { x: p.x, z: p.z };
    if (woods.real) { woods.shadows(vis, p, true); return; }
    const n = [0, 0];
    for (const [k, v] of vis) {
      const t = world.tiles.get(k); if (!t || !v.treeMats) continue;
      const dx = Math.max(t.x0 - p.x, 0, p.x - (t.x0 + T)), dz = Math.max(t.z0 - p.z, 0, p.z - (t.z0 + T));
      if (Math.hypot(dx, dz) > SHADOW_R) continue;
      const tr = t.trees;
      for (let i = 0; i < (t.plantedFrom ?? t.treeCount); i++) {      // (planted campus trees cast their own shadow)
        if (t.brokenTrees.has(i)) continue;
        const x = tr[i * 4], z = tr[i * 4 + 1];
        if (Math.abs(x - p.x) > SHADOW_R || Math.abs(z - p.z) > SHADOW_R || Math.hypot(x - p.x, z - p.z) > SHADOW_R) continue;
        const kind = tr[i * 4 + 3] > 0 ? 1 : 0; if (n[kind] >= 4000) continue;
        casters[kind].instanceMatrix.array.set(v.treeMats.subarray(i * 16, i * 16 + 16), n[kind] * 16);
        treeCode(x, z, tr[i * 4 + 2], kind === 1, casters[kind].instanceColor.array, n[kind] * 3);
        n[kind]++;
      }
    }
    casters.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
  }

  // Phones: the detailed houses of the nearest block that has none yet, a little per frame (tilemeshes.js nearHouses)
  const HOUSES_AHEAD = 140, HOUSES_KEEP = 380; let making = null, wish = null, wishD = Infinity;
  function makeHouses(budget) {
    if (making && (vis.get(making.k) !== making.v || !making.v.group.parent)) { making.steps.return(); making = null; }
    if (!making && wish) making = { ...wish, steps: nearHouses(wish.v.td, wish.b.ids) };
    wish = null; wishD = Infinity;
    if (!making) return;
    const until = performance.now() + budget; let r;
    try { do r = making.steps.next(); while (!r.done && performance.now() < until); } catch (e) { console.warn('houses:', e); r = { done: true }; }
    if (!r.done) return;
    const { b } = making; making = null; b.state = 'done';
    if (!r.value) return;
    const { geometry, casts } = r.value, { near } = b;
    near.geometry.dispose(); near.geometry = geometry; b.state = 'ready';
    near.onBeforeShadow = casts ? () => geometry.setDrawRange(0, casts) : () => {};
    near.onAfterShadow = casts ? () => geometry.setDrawRange(0, Infinity) : () => {};
  }
  // may the block's detailed houses be drawn?
  function housesReady(k, v, b, d, nearR) {
    if (b.state === 'ready' && d > nearR + HOUSES_KEEP) { b.near.geometry.dispose(); b.near.geometry = new THREE.BufferGeometry(); b.state = null; }
    if (!b.state && d < nearR + HOUSES_AHEAD && d < wishD && making?.b !== b) { wish = { k, v, b }; wishD = d; }
    return b.state === 'ready';
  }

  function updateLOD(cam, vel, extraMs = 0) {
    update(cam, vel, extraMs); closeTown?.update(vis, cam, vel, detail);
    if (W.lite && !(vel && Math.hypot(vel.x, vel.z) >= JET_SPEED)) makeHouses(extraMs || 2);
    // reach: how far from the camera houses and trees are drawn. The picture takes over where the first of them ends.
    const { agl } = view, climb = (agl - CLIMB[0]) / (CLIMB[1] - CLIMB[0]);
    const reach = climb <= 0 ? Infinity : Math.max(0, 1 - climb) * CLIMB_R;
    const townFar = Math.min(reach, townRange.far * detail.townFar), treeFar = Math.min(reach, detail.treeFar);
    const edge = Math.min(townFar, treeFar);
    woods.range(Math.min(reach, detail.treeNear));
    farPicture.edge.value.set(900 * detail.load, 1330 * detail.load, farPicture.map.value ? THREE.MathUtils.smoothstep(agl, 1300, 1700) : 0);
    for (const [k, v] of vis) {
      v.group.userData.aerial = agl > FIRST_AGL;
      if (v.aerial) {
        v.aerial.strength.value = v.simple || detail.paint ? 1 : THREE.MathUtils.smoothstep(agl, 100, 250);
        if (v.simple) v.aerial.edge.value.set(-2, -1, 1); else v.aerial.edge.value.set(edge - 150, edge, reach > 0 ? 0 : 1);
      }
      v.detail.visible = !v.simple && reach > 0;
      for (const c of v.chunks) {
        const lv = v.simple ? 0 : reach > 0 ? levelAt(c) : Math.max(2, levelAt(c));
        if (lv !== c.lv) { c.levels.forEach((m, i) => m.visible = i === lv); c.lv = lv; }
      }
      if (!v.detail.visible) continue;
      // Cull a shore block once, before the main view and mirror passes.
      if (v.bankLods) for (const block of v.bankLods) {
        const c=block.center, dx=c[0]-cam.x, dy=c[1]-cam.y, dz=c[2]-cam.z;
        block.near.visible=dx*dx+dy*dy+dz*dz < block.radius2;
        if (block.far) block.far.visible=!block.near.visible;
      }
      for (const pool of v.nightPools || []) pool.visible = nightAmount > 0;
      v.scenery?.update(cam, sceneryTime, nightAmount, 650 * detail.scenery);
      for (const l of v.treeLods) {
        const d = Math.hypot(l.cx - cam.x, l.cz - cam.z), near = d < Math.min(reach, detail.treeNear);
        if (l.top && W.lite) {              // to the block's edge (treestyles.js `own`)
          const edge = Math.hypot(Math.max(0, Math.abs(l.cx - cam.x) - 125), Math.max(0, Math.abs(l.cz - cam.z) - 125));
          woods.show(l, edge, Math.min(reach, detail.treeNear), treeFar - 100, !detail.shadows); continue;
        }
        if (l.top) { woods.show(l, d, Math.min(reach, detail.treeNear), treeFar, !detail.shadows); continue; }
        l.near.visible = near; l.far.visible = !near && d < treeFar;
      }
      for (const b of v.buildingLods) {
        const d = Math.hypot(b.cx - cam.x, b.cz - cam.z);
        const nearR = Math.min(townFar, townRange.near * detail.townNear);
        const near = b.ids ? housesReady(k, v, b, d, nearR) && d < nearR : d < nearR;
        b.near.visible = near;
        b.far.visible = !near && d < townFar;
        b.near.castShadow = d < townRange.shadow + (REAL ? 130 : 0);      // (the detailed look: every house near enough, not only blocks whose middle is)
      }
      showBridges(v.bridges, cam);
      showSigns(v.signBlocks, cam, SIGN_R * detail.props);
      showProps(v.propLods, cam, roadside ? roadside.reach(PROP_R * detail.props) + 32 : PROP_R * detail.props);
      showCampusItems(v.campusItemLods, cam, CAMPUS_ITEM_R * detail.campusItems);
      v.campusTrims?.(cam, detail);
      for (const c of v.campusLods) {
        const near = Math.hypot(c.cx - cam.x, c.cz - cam.z) < detail.campusNear;
        c.near.visible = near; c.far.visible = !near;
        // the Low level, which has no shadows, draws the plain models (campusdeco.js)
        if (c.plain) {
          const plain = !detail.shadows;
          c.plain.near.visible = plain && near; c.plain.far.visible = plain && !near;
          if (plain) c.near.visible = c.far.visible = false;
        }
      }
    }
    woods.update?.(vis, cam, version); plants?.update(vis, cam, vel, sceneryTime, version);
    notePerf();
  }
  // Phones let go of a mesh's data once the graphics card has it. When the phone has taken that memory back (a lost
  // context) every tile is loaded again.
  function forget() {
    if (!W.lite) return false;
    for (const job of [...queue.active.values()]) queue.cancel(job);
    for (const [k, v] of vis) { const { tx, tz } = v.td; dispose(v); vis.delete(k); world.remove(tx, tz); }
    keepers.clear(); version++; lastShadowAt = null; return true;
  }
  // Settings → Graphics: new distances from the next updateLOD; props and campus items are copied again at once
  function setDetail(next = {}) {
    Object.assign(detail, next);
    waterUniforms.waveAmp.value = detail.water ? 1 : 0; plants?.size(plantsReach());
    for (const v of vis.values()) for (const t of [...v.propLods, ...v.campusItemLods]) t.x = t.z = Infinity;
    if (lastShadowAt !== 'off') lastShadowAt = null;
  }
  // the detailed look: what of the land throws a shadow that does not move, and when that has changed (look/stillshade.js)
  if (REAL) { for (const m of casters) m.userData.still = true; if (woods.real) woods.group.userData.still = true; group.userData.landKey = () => `${version}|${casters[0].instanceMatrix.version}|${woods.pools?.shade?.instanceMatrix.version}`; }
  const plantsReach = () => detail.treeNear >= 700 ? 64 : detail.treeNear >= 420 ? 44 : detail.treeNear >= 300 ? 30 : 0;
  if (woods.real && !/[?&]grass=0\b/.test(location.search)) { plants = (await import('./look/plants.js')).createPlants(world); plants.size(plantsReach()); group.add(plants.group); }
  return Object.assign(world, { treeFX, closeTown, woods, plants, group, updateLOD, updateShadows, townRange, setDetail, forget, graphicsDetail: () => ({ ...detail }), setWetness(value) { world.wetness = Math.max(0, Math.min(1, Number(value) || 0)); stripMat.color.setScalar(1 - world.wetness * .24); }, setNight(value) { nightAmount = Math.max(0, Math.min(1, Number(value) || 0)); nightUniform.value = nightAmount; },
    tick(t) { treeFX.update(t); waterUniforms.time.value = t; windTime.value = t; if (woods.real) woods.windTime.value = t; sceneryTime = t; },
    // Keep the departure ground resident until loading finishes or is cancelled. It is not part of race readiness.
    setRaceReturnPoint(point) {
      raceReturnTiles = point ? wanted(point.x, point.z, 500).filter(t => vis.has(world.key(...t))) : [];
    },
    buildStatus, spawnProgress, views: vis, viewsVersion: () => version, farPicture,
    setRaceLoadPoints(points = []) {
      const tiles = new Map();
      for (const [x, z] of points) for (const tile of wanted(x, z, 160)) tiles.set(world.key(...tile), tile);
      raceLoadTiles = [...tiles.values()];
    },
    raceLoadProgress: () => raceLoadTiles.length ? raceLoadTiles.filter(full).length / raceLoadTiles.length : 1,
    tileGroup: key => vis.get(key)?.group,
    loadedTiles: () => vis.size, pendingTiles: () => queue.pending(), buildStep: queue.slowStep });
}


// From the air the ground's coarser levels cut through what lies in them, and depth steps grow to a metre: roads and
// creeks flicker. Beyond 80 m such a surface is tested as if this share of its distance closer. Nothing moves on screen.
function towardsCamera(vertexShader, share) {
  return vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    gl_Position.z += projectionMatrix[3][2] * ${share} * smoothstep(80.0, 500.0, length(mvPosition.xyz));`);
}
// Ground: flat-colour map + two layers of world-space grain (fine 3 m and coarse 23 m) so speed reads up
// close, plus flat shading for the low-poly facet look.
export function groundMaterial(tex, tileSize, chunkSize, aerial, far) {
  const mat = tex ? new THREE.MeshLambertMaterial({ map: tex, flatShading: true })
    : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const detail = grainTexture();                 // one shared texture, built once
  mat.onBeforeCompile = sh => {
    sh.uniforms.detailMap = { value: detail };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;\nuniform sampler2D detailMap;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float g1 = texture2D(detailMap, vWorld.xz / 3.1).r;
        float g2 = texture2D(detailMap, vWorld.xz / 23.0 + 0.37).g;
        float camD = length(vWorld - cameraPosition);
        float fade = 1.0 - smoothstep(60.0, 260.0, camD);
        diffuseColor.rgb *= mix(1.0, 0.82 + g1 * 0.32, fade) * (0.9 + g2 * 0.2);`);
    // Roads carry no normals (roads.js): flat shading takes them from the faces, but the shadow lookup (normalBias) reads
    // the vertex's, and a missing one is NaN there: no shadows. Up is close enough on any road. Not
    // material.defaultAttributeValues: WebGL keeps that value outside the VAO, so another material can overwrite it.
    if (!tex) sh.vertexShader = towardsCamera(sh.vertexShader, 0.004)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    if (tex) {
      terrainEdgeShader(sh, tileSize, chunkSize);
      sh.uniforms.aerialStrength = aerial?.strength || { value: 0 };
      sh.uniforms.aerialEdge = aerial?.edge || { value: new THREE.Vector3(-2, -1, 1) };
      sh.uniforms.farMap = far?.map || { value: null }; sh.uniforms.farLeafy = far?.leafy || { value: FAR_LEAFY }; sh.uniforms.farRect = far?.rect || { value: new THREE.Vector4(0, 0, 1, 1) };
      sh.uniforms.farEdge = far?.edge || { value: new THREE.Vector3(1, 2, 0) };
      sh.uniforms.aerialMap = { value: aerial?.map || null };
      sh.uniforms.tileOrigin = { value: aerial?.origin || new THREE.Vector2() };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float aerialStrength;
          uniform vec3 aerialEdge;
          uniform sampler2D aerialMap;
          uniform vec2 tileOrigin;
          uniform sampler2D farMap, farLeafy;
          uniform vec4 farRect;
          uniform vec3 farEdge;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (aerialStrength > 0.0) {
            vec4 aerial = texture2D(aerialMap, (vWorld.xz - tileOrigin) / ${tileSize.toFixed(1)});
            float painted = mix(smoothstep(0.5, 0.9, aerial.a), min(1.0, aerial.a * 2.0), aerialEdge.z);
            float shown = aerialStrength * smoothstep(aerialEdge.x, aerialEdge.y, distance(vWorld.xz, cameraPosition.xz));
            diffuseColor.rgb = mix(diffuseColor.rgb, aerial.rgb, painted * shown); woodPainted(aerial); wood *= shown;
            if (farEdge.z > 0.0) {
              float share = farEdge.z * smoothstep(farEdge.x, farEdge.y, distance(vWorld.xz, cameraPosition.xz)); vec2 there = (vWorld.xz - farRect.xy) / farRect.zw; vec3 valley = texture2D(farMap, there).rgb;
              diffuseColor.rgb = mix(diffuseColor.rgb, valley, share); if (share > 0.0) woodFar(valley, share, textureLod(farLeafy, there, 0.0).r);
            }
          }`);
    }
  };
  return weathered(mat, tex ? 'ground' : 'road');
}
let _grain = null;
function grainTexture() {
  if (_grain) return _grain;
  const n = GRAIN, c = document.createElement('canvas'); c.width = c.height = n;
  const ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  img.data.set(grainPixels()); ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return (_grain = lookUniforms.grainMap.value = t);
}
