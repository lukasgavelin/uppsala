import * as THREE from 'three/webgpu';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BUILDING_FOOTPRINTS,
  CATHEDRAL_POS_UV,
  SALUHALL_BOX,
  SIDEWALK_Y,
} from './world.js';
import { createRng } from './textures.js';

// Merges static child meshes sharing identical material & shadow flags to drastically reduce draw calls
function batchGroupByMaterial(rootGroup) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = rootGroup.matrixWorld.clone().invert();
  const buckets = new Map();
  const toRemove = [];

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.userData.skipBatch) return;
    if (Array.isArray(obj.material)) return;
    const mat = obj.material;
    const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, geos: [] };
      buckets.set(key, bucket);
    }

    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
        g.deleteAttribute(attr);
      }
    }
    const relMat = invRoot.clone().multiply(obj.matrixWorld);
    g.applyMatrix4(relMat);
    bucket.geos.push(g);
    toRemove.push(obj);
  });

  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
    m.geometry.dispose();
  }

  for (const b of buckets.values()) {
    if (b.geos.length === 0) continue;
    const merged = mergeGeometries(b.geos, false);
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    rootGroup.add(mesh);
    for (const g of b.geos) g.dispose();
  }
}

function applyWorldUV(geo, scale = 3.0) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.55) {
      uv.setXY(i, x / scale, z / scale);
    } else if (nx > 0.55) {
      uv.setXY(i, z / scale, y / scale);
    } else {
      uv.setXY(i, x / scale, y / scale);
    }
  }
  uv.needsUpdate = true;
}

// Builds a single pierced facade wall (0..width, 0..height) with >=0.20m deep window/shop/arch openings
function createPiercedWall(width, height, depth, openings, mat, tileScale = 3.6) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(width, 0);
  shape.lineTo(width, height);
  shape.lineTo(0, height);
  shape.closePath();

  for (const op of openings) {
    const hole = new THREE.Path();
    if (op.arch) {
      const r = op.w * 0.5;
      const rectH = Math.max(0.2, op.h - r);
      const cx = op.x + r;
      const archCenterY = op.y + rectH;
      hole.moveTo(op.x, op.y);
      hole.lineTo(op.x + op.w, op.y);
      hole.lineTo(op.x + op.w, archCenterY);
      hole.absarc(cx, archCenterY, r, 0, Math.PI, false);
      hole.lineTo(op.x, op.y);
    } else {
      hole.moveTo(op.x, op.y);
      hole.lineTo(op.x + op.w, op.y);
      hole.lineTo(op.x + op.w, op.y + op.h);
      hole.lineTo(op.x, op.y + op.h);
      hole.closePath();
    }
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 14,
  });
  // Extrude goes 0..+depth in Z; shift so outer face is at local z = +depth/2 and inner at -depth/2
  geo.translate(0, 0, -depth * 0.5);
  applyWorldUV(geo, tileScale);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildBuildings(urbanGroup, texLib, settings) {
  if (THREE.RectAreaLightNode && typeof THREE.RectAreaLightNode.setLTC === 'function') {
    THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());
  }

  const group = new THREE.Group();
  group.name = 'buildings';

  const mats = {
    plasterOchre: texLib.applyFacadeWeathering(texLib.makeMat('plasterOchre', { repeat: 1, unique: true }), SIDEWALK_Y),
    plasterTerracotta: texLib.applyFacadeWeathering(texLib.makeMat('plasterTerracotta', { repeat: 1, unique: true }), SIDEWALK_Y),
    plasterCream: texLib.applyFacadeWeathering(texLib.makeMat('plasterCream', { repeat: 1, unique: true }), SIDEWALK_Y),
    plasterPaleYellow: texLib.applyFacadeWeathering(texLib.makeMat('plasterPaleYellow', { repeat: 1, unique: true }), SIDEWALK_Y),
    brickRed: texLib.applyFacadeWeathering(texLib.makeMat('brickRed', { repeat: 1, unique: true }), SIDEWALK_Y),
    brickCathedral: texLib.makeMat('brickCathedral', { repeat: 1 }),
    trimCream: texLib.makeMat('plasterCream', { repeat: 1 }),
    granitePlinth: texLib.makeMat('granitePlinth', { repeat: 1 }),
    checkeredTile: texLib.makeMat('checkeredTile', { repeat: 1, roughness: 0.36, envMapIntensity: 1.8 }),
    roof: texLib.makeMat('sheetMetalRoof', { repeat: 1 }),
    frameWhite: texLib.makeMat('paintedMetal', { repeat: 1, color: 0xf1ece2, roughness: 1.5, metalness: 0.12 }),
    frameDark: texLib.makeMat('paintedMetal', { repeat: 1, color: 0x29332d, roughness: 1.55, metalness: 0.12 }),
    frameIron: texLib.makeMat('castIron', { repeat: 1 }),
    woodDoor: texLib.makeMat('woodVarnished', { repeat: 1 }),
    woodBeam: texLib.makeMat('woodVarnished', { repeat: 1, color: 0x5c3c27 }),
    marbleTop: texLib.makeMat('pavingStone', { repeat: 1, color: 0xede8dd, roughness: 0.45 }),
    curtain: texLib.makeMat('fabric', { repeat: 1, color: 0xf7f2e8 }),
    pot: texLib.makeMat('terracottaPot', { repeat: 1 }),
    flower: texLib.makeMat('summerFlowers', { alphaTest: 0.42, side: THREE.DoubleSide }),
    roomDark: texLib.makeMat('fabric', { repeat: 1, color: 0x161b22 }),
    foodFish: texLib.makeMat('paintedMetal', { repeat: 1, color: 0x9eb2bd, metalness: 0.45 }),
    foodIce: texLib.makeMat('fabric', { repeat: 1, color: 0xdce8ee }),
    foodBread: texLib.makeMat('plasterOchre', { repeat: 1, color: 0xc98842 }),
    foodMeat: texLib.makeMat('plasterTerracotta', { repeat: 1, color: 0x99352b }),
    foodCheese: texLib.makeMat('plasterPaleYellow', { repeat: 1, color: 0xe6b945 }),
    bookA: texLib.makeMat('fabric', { repeat: 1, color: 0x8b3a2e }),
    bookB: texLib.makeMat('fabric', { repeat: 1, color: 0x2c5243 }),
    bookC: texLib.makeMat('fabric', { repeat: 1, color: 0x354b6e }),
  };

  const glassReflective = texLib.makeGlassMat({
    color: 0x121d27,
    roughness: 0.08,
    metalness: 0.2,
    envMapIntensity: 1.55,
  });

  const glassClear = texLib.makeGlassMat({
    color: 0x1a2630,
    roughness: 0.08,
    metalness: 0.2,
    envMapIntensity: 1.45,
    transparent: true,
    opacity: 0.44,
  });

  const warmRoomMat = texLib.makeEmissiveMat(0xffb460, 0.72 * (settings.windowGlow || 1));
  const lanternGlowMat = texLib.makeEmissiveMat(0xffc978, 0.46 * (settings.windowGlow || 1));
  const shopGlowMat = texLib.makeEmissiveMat(0xffc272, 1.08 * (settings.windowGlow || 1));

  // Shared instanced downspout transforms across all buildings
  const downspoutMatrices = [];
  const bracketMatrices = [];
  const downspoutTargets = []; // for later grounding check

  function addDownspout(u, v, height) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(u, SIDEWALK_Y + height * 0.5, v),
      new THREE.Quaternion(),
      new THREE.Vector3(1, height, 1)
    );
    downspoutMatrices.push(m);
    for (let y = 1.2; y < height - 0.5; y += 2.6) {
      bracketMatrices.push(new THREE.Matrix4().makeTranslation(u, SIDEWALK_Y + y, v));
    }
  }

  // --- Helper: Build recessed window assembly inside an opening ---
  function addWindowDetails(parent, op, wallDepth, rng, isLit, isAjar, isSaluhallArch = false) {
    const outerZ = wallDepth * 0.5;
    const recessDepth = isSaluhallArch ? 0.24 : 0.2;
    const frameZ = outerZ - recessDepth;
    const cx = op.x + op.w * 0.5;
    const cy = op.y + op.h * 0.5;
    const frameMat = isSaluhallArch ? mats.frameDark : mats.frameWhite;

    // Projecting sill (fönsterbleck)
    const sillGeo = new THREE.BoxGeometry(op.w + 0.14, 0.075, wallDepth + 0.12);
    applyWorldUV(sillGeo, 1.5);
    const sill = new THREE.Mesh(sillGeo, mats.granitePlinth);
    sill.position.set(cx, op.y + 0.01, 0.04);
    sill.castShadow = true;
    sill.receiveShadow = true;
    parent.add(sill);

    // Outer casing bars inside recess
    const barT = 0.065;
    const topRectY = isSaluhallArch ? op.y + op.h - op.w * 0.5 : op.y + op.h;
    const rectH = topRectY - op.y;

    const addBar = (bx, by, bw, bh, bz = frameZ + 0.045, mat = frameMat) => {
      const g = new THREE.BoxGeometry(bw, bh, 0.05);
      applyWorldUV(g, 2.4);
      const m = new THREE.Mesh(g, mat);
      m.position.set(bx, by, bz);
      m.castShadow = true;
      parent.add(m);
    };

    // Left/right/bottom/transom frame
    addBar(op.x + barT * 0.5, op.y + rectH * 0.5, barT, rectH);
    addBar(op.x + op.w - barT * 0.5, op.y + rectH * 0.5, barT, rectH);
    addBar(cx, op.y + barT * 0.5, op.w, barT);
    addBar(cx, topRectY - barT * 0.5, op.w, barT);

    if (isSaluhallArch) {
      // Radial fanlight spokes + double vertical & multi horizontal grid mullions
      const r = op.w * 0.5;
      const archY = op.y + rectH;
      const archRingGeo = new THREE.TorusGeometry(r - 0.04, 0.045, 6, 18, Math.PI);
      const archRing = new THREE.Mesh(archRingGeo, frameMat);
      archRing.position.set(cx, archY, frameZ + 0.045);
      parent.add(archRing);

      for (let s = 1; s <= 3; s++) {
        const ang = (s / 4) * Math.PI;
        const spokeGeo = new THREE.BoxGeometry(0.038, r - 0.04, 0.045);
        const spoke = new THREE.Mesh(spokeGeo, frameMat);
        spoke.position.set(
          cx + Math.cos(ang) * (r * 0.48),
          archY + Math.sin(ang) * (r * 0.48),
          frameZ + 0.045
        );
        spoke.rotation.z = ang - Math.PI / 2;
        parent.add(spoke);
      }
      // Grid mullions in lower arch window
      addBar(op.x + op.w * 0.34, op.y + rectH * 0.5, 0.036, rectH);
      addBar(op.x + op.w * 0.66, op.y + rectH * 0.5, 0.036, rectH);
      addBar(cx, op.y + rectH * 0.36, op.w, 0.036);
      addBar(cx, op.y + rectH * 0.68, op.w, 0.036);

      // Semi-transparent reflective glass recessed cleanly behind mullions
      const glRectGeo = new THREE.PlaneGeometry(op.w - 0.08, rectH - 0.08);
      const glRect = new THREE.Mesh(glRectGeo, glassClear);
      glRect.position.set(cx, op.y + rectH * 0.5, frameZ - 0.025);
      parent.add(glRect);

      const glArchGeo = new THREE.CircleGeometry(r - 0.05, 16, 0, Math.PI);
      const glArch = new THREE.Mesh(glArchGeo, glassClear);
      glArch.position.set(cx, archY, frameZ - 0.025);
      parent.add(glArch);
      return;
    }

    // Standard rectangular turn-of-the-century window mullions (T-cross "spröjs")
    addBar(cx, cy, 0.045, op.h - 0.06);
    addBar(cx, op.y + op.h * 0.66, op.w - 0.06, 0.045);

    // Glass pane recessed 20cm cleanly behind muntins
    const glGeo = new THREE.PlaneGeometry(op.w - 0.08, op.h - 0.08);
    const gl = new THREE.Mesh(glGeo, glassReflective);
    gl.position.set(cx, cy, frameZ - 0.025);
    parent.add(gl);

    // Interior backing behind glass (warm glowing room or dark backing)
    const backGeo = new THREE.PlaneGeometry(op.w - 0.04, op.h - 0.04);
    const back = new THREE.Mesh(backGeo, isLit ? warmRoomMat : mats.roomDark);
    back.position.set(cx, cy, frameZ - 0.24);
    parent.add(back);

    // Occasional open summer casement sash swinging out + sheer summer curtain
    if (isAjar) {
      const sashW = (op.w - 0.14) * 0.48;
      const sashH = op.h * 0.6;
      const sashPivot = new THREE.Group();
      sashPivot.position.set(op.x + 0.06, op.y + 0.06, frameZ + 0.03);
      sashPivot.rotation.y = 0.48; // swung open ~28 deg outward
      const sashFrame = new THREE.Mesh(new THREE.BoxGeometry(sashW, sashH, 0.035), frameMat);
      sashFrame.position.set(sashW * 0.5, sashH * 0.5, 0);
      const sashGl = new THREE.Mesh(new THREE.PlaneGeometry(sashW - 0.06, sashH - 0.06), glassClear);
      sashGl.position.set(sashW * 0.5, sashH * 0.5, 0.02);
      sashPivot.add(sashFrame, sashGl);
      parent.add(sashPivot);

      const curt = new THREE.Mesh(new THREE.PlaneGeometry(op.w * 0.36, op.h * 0.85), mats.curtain);
      curt.position.set(op.x + op.w * 0.24, cy, frameZ - 0.08);
      curt.rotation.y = 0.2;
      parent.add(curt);
    }

    // Occasional window flower box on lower upper-floor windows
    if (!isAjar && rng() < 0.22) {
      const fb = new THREE.Mesh(new THREE.BoxGeometry(op.w * 0.82, 0.16, 0.22), mats.pot);
      fb.position.set(cx, op.y + 0.11, outerZ + 0.06);
      fb.castShadow = true;
      parent.add(fb);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(op.w * 0.76, 0.34), mats.flower);
      fl.position.set(cx, op.y + 0.31, outerZ + 0.11);
      parent.add(fl);
    }
  }

  // Helper: proper hipped ridge roof with slope-aligned standing-seam UVs
  function createHippedRoofGeo(w, d, roofH, overhang = 0.42) {
    const swap = w > d;
    const W = (swap ? d : w) + overhang * 2;
    const D = (swap ? w : d) + overhang * 2;
    const hx = W * 0.5;
    const hz = D * 0.5;
    const rz = Math.max(0.25, (D - W) * 0.5);

    const pos = [];
    const uv = [];
    const slopeLen = Math.hypot(hx, roofH);

    const pushTri = (a, b, c, u0, v0, u1, v1, u2, v2) => {
      pos.push(...a, ...b, ...c);
      uv.push(u0, v0, u1, v1, u2, v2);
    };

    const BL = [-hx, 0, hz];
    const BR = [hx, 0, hz];
    const FR = [hx, 0, -hz];
    const FL = [-hx, 0, -hz];
    const RS = [0, roofH, rz];
    const RN = [0, roofH, -rz];

    // East slope
    pushTri(BR, FR, RN, hz / 3.0, 0, -hz / 3.0, 0, -rz / 3.0, slopeLen / 3.0);
    pushTri(BR, RN, RS, hz / 3.0, 0, -rz / 3.0, slopeLen / 3.0, rz / 3.0, slopeLen / 3.0);
    // West slope
    pushTri(FL, BL, RS, -hz / 3.0, 0, hz / 3.0, 0, rz / 3.0, slopeLen / 3.0);
    pushTri(FL, RS, RN, -hz / 3.0, 0, rz / 3.0, slopeLen / 3.0, -rz / 3.0, slopeLen / 3.0);
    // South & North hip triangles
    pushTri(BL, BR, RS, -hx / 3.0, 0, hx / 3.0, 0, 0, slopeLen / 3.0);
    pushTri(FR, FL, RN, hx / 3.0, 0, -hx / 3.0, 0, 0, slopeLen / 3.0);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    if (swap) geo.rotateY(Math.PI / 2);
    return { geo, W, D, rz, swap };
  }

  // =========================================================================
  // 1. HERO BUILDING: UPPSALA SALUHALL (u in [20, 38], v in [9.5, 47.5])
  // =========================================================================
  {
    const su0 = SALUHALL_BOX.minU;
    const su1 = SALUHALL_BOX.maxU;
    const sv0 = SALUHALL_BOX.minV;
    const sv1 = SALUHALL_BOX.maxV;
    const w = su1 - su0; // 18m
    const l = sv1 - sv0; // 38m
    const midU = (su0 + su1) * 0.5;
    const midV = (sv0 + sv1) * 0.5;
    const eaveH = 8.4;
    const ridgeH = 13.6;
    const wallD = 0.3;
    const rng = createRng(1888);

    const sh = new THREE.Group();
    sh.name = 'uppsala_saluhall';
    sh.position.set(midU, SIDEWALK_Y, midV);

    // Perimeter Granite Plinth (split around North & South central 3.8m portals so interior is walkable!)
    const addPlinthSeg = (px, pz, pw, pd) => {
      const pg = new THREE.BoxGeometry(pw, 1.05, pd);
      applyWorldUV(pg, 1.8);
      const pm = new THREE.Mesh(pg, mats.granitePlinth);
      pm.position.set(px, 0.525, pz);
      pm.castShadow = true;
      pm.receiveShadow = true;
      sh.add(pm);
      // Projecting moulded granite plinth cap
      const capG = new THREE.BoxGeometry(pw + 0.08, 0.09, pd + 0.08);
      applyWorldUV(capG, 1.8);
      const capM = new THREE.Mesh(capG, mats.granitePlinth);
      capM.position.set(px, 1.08, pz);
      sh.add(capM);
    };
    // West & East long plinth bases
    addPlinthSeg(-w * 0.5 + 0.18, 0, 0.44, l + 0.16);
    addPlinthSeg(w * 0.5 - 0.18, 0, 0.44, l + 0.16);
    // North & South plinth wings leaving central x in [-1.9, +1.9] completely open!
    for (const side of [-1, 1]) {
      const pz = side * (l * 0.5 - 0.18);
      addPlinthSeg(-5.45, pz, 7.2, 0.44);
      addPlinthSeg(5.45, pz, 7.2, 0.44);
    }

    // West & East long facades (38m long, 6 grand arched bays each!)
    const longOpenings = [];
    for (let i = 0; i < 6; i++) {
      const ox = 2.8 + i * 5.75;
      longOpenings.push({ x: ox, y: 1.25, w: 3.0, h: 5.5, arch: true });
    }

    for (const side of [-1, 1]) {
      const wallGroup = new THREE.Group();
      const wallMesh = createPiercedWall(l, eaveH, wallD, longOpenings, mats.plasterOchre, 6.0);
      wallGroup.add(wallMesh);
      for (const op of longOpenings) {
        addWindowDetails(wallGroup, op, wallD, rng, false, false, true);
      }
      // Rusticated pilasters between bays
      for (let i = 0; i <= 6; i++) {
        const px = 1.35 + i * 5.75;
        const pilGeo = new THREE.BoxGeometry(0.55, eaveH - 1.05, 0.12);
        applyWorldUV(pilGeo, 2.8);
        const pil = new THREE.Mesh(pilGeo, mats.trimCream);
        pil.position.set(px, 1.05 + (eaveH - 1.05) * 0.5, wallD * 0.5 + 0.05);
        pil.castShadow = true;
        pil.receiveShadow = true;
        wallGroup.add(pil);
      }
      // Top cornice + eaves gutter ("hängränna")
      const cornGeo = new THREE.BoxGeometry(l + 0.3, 0.38, 0.34);
      applyWorldUV(cornGeo, 2.5);
      const corn = new THREE.Mesh(cornGeo, mats.trimCream);
      corn.position.set(l * 0.5, eaveH - 0.16, wallD * 0.5 + 0.06);
      wallGroup.add(corn);

      const gutterMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, l + 0.6, 8), mats.roof);
      gutterMesh.rotation.z = Math.PI / 2;
      gutterMesh.position.set(l * 0.5, eaveH - 0.04, wallD * 0.5 + 0.45);
      wallGroup.add(gutterMesh);

      wallGroup.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      for (const ch of wallGroup.children) ch.position.x -= l * 0.5;
      wallGroup.position.set(side * (w * 0.5 - wallD * 0.5), 0, 0);
      sh.add(wallGroup);
    }

    // North (Main Entrance facing Dombron & S:t Eriks torg) & South Gable Walls
    const gableOpenings = [
      { x: 2.3, y: 1.35, w: 2.5, h: 4.8, arch: true },
      { x: 7.1, y: 0.0, w: 3.8, h: 5.95, arch: true }, // Grand open walk-in central arched portal!
      { x: 13.2, y: 1.35, w: 2.5, h: 4.8, arch: true },
    ];

    for (const side of [-1, 1]) {
      // Pierced rectangular lower gable wall (0..eaveH) + triangular pediment
      const gw = new THREE.Group();
      const lowerWall = createPiercedWall(w, eaveH, wallD, gableOpenings, mats.plasterOchre, 6.0);
      gw.add(lowerWall);

      for (let k = 0; k < gableOpenings.length; k++) {
        const op = gableOpenings[k];
        if (k === 1) {
          // Wide-open double oak doors swung cleanly inward against inner jambs!
          for (const dSide of [-1, 1]) {
            const leafPivot = new THREE.Group();
            leafPivot.position.set(op.x + (dSide < 0 ? 0.06 : op.w - 0.06), 0.05, wallD * 0.5 - 0.14);
            leafPivot.rotation.y = dSide < 0 ? 1.42 : -1.42;
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.75, 3.3, 0.08), mats.woodDoor);
            leaf.position.set(dSide < 0 ? 0.87 : -0.87, 1.65, 0);
            leaf.castShadow = true;
            leafPivot.add(leaf);
            gw.add(leafPivot);
          }
          // Fanlight glass above open doors
          const archY = op.y + op.h - op.w * 0.5;
          const fanGl = new THREE.Mesh(new THREE.CircleGeometry(op.w * 0.48, 16, 0, Math.PI), glassClear);
          fanGl.position.set(op.x + op.w * 0.5, archY, wallD * 0.5 - 0.16);
          gw.add(fanGl);
        } else {
          addWindowDetails(gw, op, wallD, rng, false, false, true);
        }
      }

      // Triangular gable peak with decorative oculus window
      const gShape = new THREE.Shape();
      gShape.moveTo(0, eaveH);
      gShape.lineTo(w, eaveH);
      gShape.lineTo(w * 0.5, ridgeH);
      gShape.closePath();
      const oculus = new THREE.Path();
      oculus.absarc(w * 0.5, eaveH + 1.85, 0.85, 0, Math.PI * 2, true);
      gShape.holes.push(oculus);
      const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: wallD, bevelEnabled: false });
      gGeo.translate(0, 0, -wallD * 0.5);
      applyWorldUV(gGeo, 3.8);
      const gMesh = new THREE.Mesh(gGeo, mats.plasterOchre);
      gMesh.castShadow = true;
      gMesh.receiveShadow = true;
      gw.add(gMesh);

      const ocGl = new THREE.Mesh(new THREE.CircleGeometry(0.84, 18), glassClear);
      ocGl.position.set(w * 0.5, eaveH + 1.85, wallD * 0.5 - 0.18);
      gw.add(ocGl);

      // Classic Signboard "UPPSALA SALUHALL" above North entrance
      if (side < 0) {
        const signMat = texLib.makeSignMat('UPPSALA SALUHALL', '#1d2722', '#f1d48e', '#c69b53');
        const signMesh = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.78, 0.1), signMat);
        signMesh.position.set(w * 0.5, 6.65, wallD * 0.5 + 0.08);
        signMesh.castShadow = true;
        gw.add(signMesh);
      }

      for (const ch of gw.children) ch.position.x -= w * 0.5;
      gw.position.set(0, 0, side * (l * 0.5 - wallD * 0.5));
      gw.rotation.y = side < 0 ? Math.PI : 0;
      sh.add(gw);
    }

    // Pitched standing-seam sheet-metal roof + raised glazed clerestory roof lantern!
    const slopeRun = w * 0.5 + 0.65;
    const slopeRise = ridgeH - eaveH;
    const slopeLen = Math.hypot(slopeRun, slopeRise);
    const slopeAng = Math.atan2(slopeRise, slopeRun);

    for (const side of [-1, 1]) {
      const rpGeo = new THREE.BoxGeometry(slopeLen, 0.2, l + 1.1);
      // Standing-seam texture ribs run along V (constant U); map Z (ridge) -> U and X (slope) -> V
      const rPos = rpGeo.attributes.position;
      const rUv = rpGeo.attributes.uv;
      for (let i = 0; i < rUv.count; i++) {
        rUv.setXY(i, rPos.getZ(i) / 3.2, rPos.getX(i) / 3.2);
      }
      rUv.needsUpdate = true;
      const rp = new THREE.Mesh(rpGeo, mats.roof);
      rp.position.set(side * (slopeRun * 0.5 - 0.15), eaveH + slopeRise * 0.5, 0);
      rp.rotation.z = -side * slopeAng;
      rp.castShadow = true;
      rp.receiveShadow = true;
      sh.add(rp);
    }

    // Raised Roof Lantern (taklanternin) running along ridge
    const lantW = 3.6;
    const lantL = 29.0;
    const lantBaseY = ridgeH - 0.5;
    const lantH = 1.9;
    for (const side of [-1, 1]) {
      const lGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, lantL - 0.4), lanternGlowMat);
      lGlow.position.set(side * (lantW * 0.5 - 0.08), lantBaseY + 0.75, 0);
      sh.add(lGlow);
      // Vertical mullions & mid transom bar along lantern
      for (let lv = -lantL * 0.5 + 1.5; lv <= lantL * 0.5 - 1.5; lv += 2.2) {
        const mull = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.45, 0.09), mats.frameDark);
        mull.position.set(side * (lantW * 0.5 - 0.05), lantBaseY + 0.75, lv);
        sh.add(mull);
      }
      const transom = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, lantL - 0.2), mats.frameDark);
      transom.position.set(side * (lantW * 0.5 - 0.05), lantBaseY + 0.78, 0);
      sh.add(transom);
      const lCapGeo = new THREE.BoxGeometry(lantW * 0.62, 0.14, lantL + 0.6);
      applyWorldUV(lCapGeo, 2.2);
      const lCap = new THREE.Mesh(lCapGeo, mats.roof);
      lCap.position.set(side * (lantW * 0.27), lantBaseY + lantH - 0.15, 0);
      lCap.rotation.z = -side * 0.36;
      lCap.castShadow = true;
      sh.add(lCap);
    }

    // Glossy Checkered Tile Floor (roughness ~0.24 on tiles), Dark Timber Beams,
    // Specialty Stalls ("Fisk & Skaldjur", "Bageri", "Chark", "Ost") & Industrial Lamps
    const intFloorGeo = new THREE.BoxGeometry(w - 0.6, 0.04, l - 0.4);
    applyWorldUV(intFloorGeo, 3.0);
    const intFloor = new THREE.Mesh(intFloorGeo, mats.checkeredTile);
    intFloor.position.y = 0.02;
    intFloor.receiveShadow = true;
    sh.add(intFloor);

    // Interior warm cream roof lining + dark-stained structural timber roof trusses
    for (const side of [-1, 1]) {
      const ceilGeo = new THREE.BoxGeometry(slopeLen - 1.2, 0.08, l - 0.9);
      applyWorldUV(ceilGeo, 3.0);
      const ceil = new THREE.Mesh(ceilGeo, mats.trimCream);
      ceil.position.set(side * (slopeRun * 0.46), eaveH + slopeRise * 0.45, 0);
      ceil.rotation.z = -side * slopeAng;
      sh.add(ceil);
    }
    for (let bv = -15; bv <= 15; bv += 6.0) {
      const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(w - 0.9, 0.26, 0.26), mats.woodBeam);
      tieBeam.position.set(0, eaveH - 0.2, bv);
      sh.add(tieBeam);
      const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, ridgeH - eaveH - 0.8, 0.22), mats.woodBeam);
      kingPost.position.set(0, (eaveH + ridgeH) * 0.5 - 0.3, bv);
      sh.add(kingPost);
      for (const sSide of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 0.16), mats.woodBeam);
        strut.position.set(sSide * 2.4, eaveH + 1.05, bv);
        strut.rotation.z = sSide * 0.52;
        sh.add(strut);
      }
    }

    // 6 Specialty Market Stalls with Glass Refrigerated Counters & Illuminated Swedish Signs
    const stallStripeMat = texLib.makeMat('awningStripe', { repeat: 2, color: 0xb84a39 });
    const stallCreamMat = texLib.makeMat('awningStripe', { repeat: 2, color: 0x3b624c });
    const stallSpecs = [
      { z: -12.6, side: -1, title: 'FISK & SKALDJUR', kind: 'fish', bg: '#1e3547' },
      { z: -12.6, side: 1, title: 'BAGERI', kind: 'bakery', bg: '#4e2f1e' },
      { z: -1.0, side: -1, title: 'CHARK', kind: 'meat', bg: '#4f1e22' },
      { z: -1.0, side: 1, title: 'OST', kind: 'cheese', bg: '#3e391b' },
      { z: 10.6, side: -1, title: 'DELIKATESSER', kind: 'bakery', bg: '#263d2d' },
      { z: 10.6, side: 1, title: 'KAFFE & KONFEKT', kind: 'cheese', bg: '#382722' },
    ];

    for (const st of stallSpecs) {
      const sx = st.side * 4.75;
      const aisleDir = -st.side; // Faces central aisle (x=0)
      const sg = new THREE.Group();
      sg.position.set(sx, 0.04, st.z);

      // Lower wooden stall counter + marble service lip
      const baseGeo = new THREE.BoxGeometry(2.6, 0.96, 6.2);
      applyWorldUV(baseGeo, 1.6);
      const baseMesh = new THREE.Mesh(baseGeo, mats.woodDoor);
      baseMesh.position.y = 0.48;
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      sg.add(baseMesh);

      const topGeo = new THREE.BoxGeometry(2.85, 0.08, 6.4);
      applyWorldUV(topGeo, 1.4);
      const topMesh = new THREE.Mesh(topGeo, mats.marbleTop);
      topMesh.position.y = 0.98;
      sg.add(topMesh);

      // Glass refrigerated display case ("kyldisk med glasfront") facing the central aisle
      const caseBed = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.08, 5.6),
        st.kind === 'fish' ? mats.foodIce : mats.marbleTop
      );
      caseBed.position.set(aisleDir * 0.72, 1.05, 0);
      sg.add(caseBed);

      const glassFront = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.62), glassClear);
      glassFront.position.set(aisleDir * 1.24, 1.32, 0);
      glassFront.rotation.y = aisleDir > 0 ? Math.PI / 2 : -Math.PI / 2;
      glassFront.rotation.order = 'YXZ';
      glassFront.rotation.x = -0.32;
      sg.add(glassFront);

      const glassTop = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 5.6), glassClear);
      glassTop.position.set(aisleDir * 0.78, 1.6, 0);
      sg.add(glassTop);

      // Display goods inside refrigerated showcase
      for (let gi = -2.2; gi <= 2.2; gi += 0.85) {
        if (st.kind === 'fish') {
          const fish = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.42, 6), mats.foodFish);
          fish.rotation.z = Math.PI / 2;
          fish.rotation.y = 0.35;
          fish.position.set(aisleDir * 0.76, 1.13, gi);
          sg.add(fish);
        } else if (st.kind === 'bakery') {
          const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mats.foodBread);
          loaf.scale.set(1.2, 0.7, 1.6);
          loaf.position.set(aisleDir * 0.72, 1.14, gi);
          sg.add(loaf);
        } else if (st.kind === 'meat') {
          const cut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.36, 8), mats.foodMeat);
          cut.rotation.x = Math.PI / 2;
          cut.position.set(aisleDir * 0.74, 1.14, gi);
          sg.add(cut);
        } else {
          const cheese = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12), mats.foodCheese);
          cheese.position.set(aisleDir * 0.72, 1.14, gi);
          sg.add(cheese);
        }
      }

      // Rear timber stall shelves + canopy awning + support posts
      const backShelf = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.35, 6.2), mats.woodBeam);
      backShelf.position.set(-aisleDir * 1.45, 1.2, 0);
      sg.add(backShelf);
      for (const pz of [-2.9, 2.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.3, 0.12), mats.woodBeam);
        post.position.set(aisleDir * 1.25, 1.65, pz);
        sg.add(post);
      }

      const canopyGeo = new THREE.BoxGeometry(3.4, 0.1, 6.4);
      applyWorldUV(canopyGeo, 1.4);
      const canopy = new THREE.Mesh(canopyGeo, st.side < 0 ? stallStripeMat : stallCreamMat);
      canopy.position.set(0, 3.25, 0);
      sg.add(canopy);

      // Illuminated Swedish Stall Signboard angled slightly toward entrance & central aisle!
      const sSignMat = texLib.makeSignMat(st.title, st.bg, '#f7dfb0', '#cfa35a');
      const sSignRot = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.54, 0.08), sSignMat);
      sSignRot.position.set(aisleDir * 1.24, 2.75, -0.35);
      sSignRot.rotation.y = aisleDir > 0 ? Math.PI / 2 - 0.36 : -Math.PI / 2 + 0.36;
      sg.add(sSignRot);

      const signGlowStrip = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.05, 0.08), lanternGlowMat);
      signGlowStrip.position.set(aisleDir * 1.24, 3.05, -0.35);
      signGlowStrip.rotation.y = sSignRot.rotation.y;
      sg.add(signGlowStrip);

      sh.add(sg);
    }

    // 5 Hanging Industrial Shade Pendant Lamps + 3 warm PointLights illuminating checkered floor
    for (let lv = -12; lv <= 12; lv += 6) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 3.3, 6), mats.frameIron);
      cord.position.set(0, 6.85, lv);
      sh.add(cord);

      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 12, 1, true), mats.frameIron);
      shade.position.set(0, 5.2, lv);
      sh.add(shade);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), shopGlowMat);
      bulb.position.set(0, 5.08, lv);
      sh.add(bulb);
    }

    for (const lz of [-11.0, 0.0, 11.0]) {
      const iLight = new THREE.PointLight(0xffbd68, 6.2 * (settings.windowGlow || 1), 19, 1.5);
      iLight.position.set(0, 4.9, lz);
      sh.add(iLight);
    }

    // Warm RectAreaLight inside hall spilling out through north doorway & terrace arches
    const hallAreaLight = new THREE.RectAreaLight(0xffb866, 4.5 * (settings.windowGlow || 1), 6.0, 26.0);
    hallAreaLight.position.set(0, 5.6, 0);
    hallAreaLight.rotation.x = -Math.PI / 2;
    sh.add(hallAreaLight);

    const northDoorLight = new THREE.PointLight(0xffb562, 5.8 * (settings.windowGlow || 1), 16, 1.6);
    northDoorLight.position.set(0, 3.6, -l * 0.5 + 1.2);
    sh.add(northDoorLight);

    // Downspouts at Saluhallen corners
    addDownspout(su0 - 0.1, sv0 + 0.25, eaveH);
    addDownspout(su1 + 0.1, sv0 + 0.25, eaveH);
    addDownspout(su0 - 0.1, sv1 - 0.25, eaveH);
    addDownspout(su1 + 0.1, sv1 - 0.25, eaveH);

    group.add(sh);
    batchGroupByMaterial(sh);
  }

  // =========================================================================
  // 2. TURN-OF-THE-CENTURY CITY BLOCKS (8+ buildings around Square & Västra Ågatan)
  // =========================================================================
  function buildTurnOfCenturyBlock(fp, seed) {
    if (fp.style === 'saluhall') return;
    const rng = createRng(seed);
    const w = fp.maxU - fp.minU;
    const d = fp.maxV - fp.minV;
    const midU = (fp.minU + fp.maxU) * 0.5;
    const midV = (fp.minV + fp.maxV) * 0.5;
    const floorH = fp.floorH || 3.4;
    const wallH = fp.floors * floorH;
    const roofH = 2.6 + rng() * 1.1;
    const wallD = 0.24;
    const wallMat = mats[fp.material] || mats.plasterCream;

    const bg = new THREE.Group();
    bg.name = fp.id;
    bg.position.set(midU, SIDEWALK_Y, midV);

    // Granite plinth sockel + projecting moulded plinth cap ("utstickande sockellist")
    const plinthGeo = new THREE.BoxGeometry(w + 0.12, 0.88, d + 0.12);
    applyWorldUV(plinthGeo, 2.4);
    const plinth = new THREE.Mesh(plinthGeo, mats.granitePlinth);
    plinth.position.y = 0.44;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    bg.add(plinth);

    const plinthCapGeo = new THREE.BoxGeometry(w + 0.2, 0.08, d + 0.2);
    applyWorldUV(plinthCapGeo, 2.0);
    const plinthCap = new THREE.Mesh(plinthCapGeo, mats.granitePlinth);
    plinthCap.position.y = 0.9;
    plinthCap.castShadow = true;
    bg.add(plinthCap);

    // Floor cornice / belt course above ground floor
    const beltGeo = new THREE.BoxGeometry(w + 0.18, 0.2, d + 0.18);
    applyWorldUV(beltGeo, 2.2);
    const belt = new THREE.Mesh(beltGeo, mats.trimCream);
    belt.position.y = floorH + 0.1;
    belt.castShadow = true;
    bg.add(belt);

    // Top roof eaves cornice + continuous eaves gutters ("hängrännor")
    const eaveCornGeo = new THREE.BoxGeometry(w + 0.34, 0.28, d + 0.34);
    applyWorldUV(eaveCornGeo, 2.2);
    const eaveCorn = new THREE.Mesh(eaveCornGeo, mats.trimCream);
    eaveCorn.position.y = wallH - 0.12;
    eaveCorn.castShadow = true;
    bg.add(eaveCorn);

    for (const side of [-1, 1]) {
      const gutZ = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, d + 0.6, 7), mats.roof);
      gutZ.rotation.x = Math.PI / 2;
      gutZ.position.set(side * (w * 0.5 + 0.24), wallH - 0.04, 0);
      bg.add(gutZ);

      const gutX = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w + 0.6, 7), mats.roof);
      gutX.rotation.z = Math.PI / 2;
      gutX.position.set(0, wallH - 0.04, side * (d * 0.5 + 0.24));
      bg.add(gutX);
    }

    // Build 4 pierced faces
    const faces = [
      { len: w, dist: d * 0.5 - wallD * 0.5, rotY: 0, dirTag: '+v' },
      { len: w, dist: d * 0.5 - wallD * 0.5, rotY: Math.PI, dirTag: '-v' },
      { len: d, dist: w * 0.5 - wallD * 0.5, rotY: Math.PI / 2, dirTag: '+u' },
      { len: d, dist: w * 0.5 - wallD * 0.5, rotY: -Math.PI / 2, dirTag: '-u' },
    ];

    for (const face of faces) {
      const baySpacing = 3.15;
      const bays = Math.max(2, Math.floor((face.len - 2.0) / baySpacing));
      const actualStep = (face.len - 1.6) / bays;
      const openings = [];
      const litFlags = [];
      const ajarFlags = [];
      const isFront = fp.sign && fp.faceDir === face.dirTag;

      for (let f = 0; f < fp.floors; f++) {
        for (let b = 0; b < bays; b++) {
          const ox = 0.8 + b * actualStep + (actualStep - 1.42) * 0.5;
          if (f === 0) {
            if (isFront) {
              // Ground floor shopfront windows + entrance doorway
              const isDoor = b === Math.floor(bays / 2);
              if (isDoor) {
                openings.push({ x: ox + 0.1, y: 0.08, w: 1.35, h: 2.55, isDoor: true });
              } else {
                openings.push({ x: ox - 0.25, y: 0.65, w: 2.05, h: 2.15, isShop: true });
              }
            } else {
              openings.push({ x: ox, y: 1.05, w: 1.35, h: 1.95 });
            }
          } else {
            openings.push({ x: ox, y: f * floorH + 0.92, w: 1.32, h: 1.95 });
          }
          litFlags.push(rng() < 0.34);
          ajarFlags.push(f > 0 && rng() < 0.14);
        }
      }

      const fw = new THREE.Group();
      const wallMesh = createPiercedWall(face.len, wallH, wallD, openings, wallMat, 3.8);
      fw.add(wallMesh);

      for (let i = 0; i < openings.length; i++) {
        const op = openings[i];
        if (op.isDoor) {
          const doorPivot = new THREE.Group();
          doorPivot.position.set(op.x + 0.05, op.y, wallD * 0.5 - 0.18);
          // Prop select shop doors slightly ajar!
          doorPivot.rotation.y = rng() < 0.55 ? 0.55 : 0.0;
          const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(op.w - 0.1, op.h - 0.05, 0.07), mats.woodDoor);
          doorLeaf.position.set((op.w - 0.1) * 0.5, (op.h - 0.05) * 0.5, 0);
          doorPivot.add(doorLeaf);
          fw.add(doorPivot);
          const back = new THREE.Mesh(new THREE.PlaneGeometry(op.w, op.h), shopGlowMat);
          back.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - 0.34);
          fw.add(back);
        } else if (op.isShop) {
          // Deep 0.48m recessed shop display window with visible 3D interior shelves/café furniture!
          const shopRecess = 0.48;
          const gl = new THREE.Mesh(new THREE.PlaneGeometry(op.w - 0.06, op.h - 0.06), glassClear);
          gl.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - shopRecess * 0.55);
          fw.add(gl);
          const sill = new THREE.Mesh(new THREE.BoxGeometry(op.w + 0.14, 0.11, wallD + 0.22), mats.granitePlinth);
          sill.position.set(op.x + op.w * 0.5, op.y, 0.05);
          fw.add(sill);

          // Recessed alcove walls & warm back wall 0.68m inside
          const alcoveBox = new THREE.Mesh(new THREE.BoxGeometry(0.08, op.h, 0.65), mats.trimCream);
          alcoveBox.position.set(op.x + 0.02, op.y + op.h * 0.5, wallD * 0.5 - 0.34);
          const alcoveR = new THREE.Mesh(new THREE.BoxGeometry(0.08, op.h, 0.65), mats.trimCream);
          alcoveR.position.set(op.x + op.w - 0.02, op.y + op.h * 0.5, wallD * 0.5 - 0.34);
          fw.add(alcoveBox, alcoveR);

          const shopBack = new THREE.Mesh(new THREE.PlaneGeometry(op.w, op.h), shopGlowMat);
          shopBack.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - 0.72);
          fw.add(shopBack);

          const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.065, op.h - 0.06, 0.08), mats.frameDark);
          mullV.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - 0.24);
          fw.add(mullV);

          const isCafeShop = fp.sign && (fp.sign.includes('CAFÉ') || fp.sign.includes('KONDITORI'));
          if (isCafeShop) {
            // Indoor café bistro table + display counter
            const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 10), mats.woodDoor);
            tbl.position.set(op.x + op.w * 0.34, op.y + 0.68, wallD * 0.5 - 0.48);
            const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.68, 6), mats.frameIron);
            ped.position.set(op.x + op.w * 0.34, op.y + 0.34, wallD * 0.5 - 0.48);
            const pastryCase = new THREE.Mesh(new THREE.BoxGeometry(op.w * 0.42, 0.72, 0.26), mats.woodDoor);
            pastryCase.position.set(op.x + op.w * 0.72, op.y + 0.36, wallD * 0.5 - 0.5);
            fw.add(tbl, ped, pastryCase);
          } else {
            // 3-tier wall display shelves with colorful books / apothecary jars!
            const counterSil = new THREE.Mesh(new THREE.BoxGeometry(op.w * 0.85, 0.52, 0.22), mats.woodDoor);
            counterSil.position.set(op.x + op.w * 0.5, op.y + 0.26, wallD * 0.5 - 0.45);
            fw.add(counterSil);
            const bookMats = [mats.bookA, mats.bookB, mats.bookC];
            for (let shIdx = 0; shIdx < 2; shIdx++) {
              const sy = op.y + 0.92 + shIdx * 0.54;
              const plank = new THREE.Mesh(new THREE.BoxGeometry(op.w * 0.84, 0.04, 0.2), mats.woodDoor);
              plank.position.set(op.x + op.w * 0.5, sy, wallD * 0.5 - 0.56);
              fw.add(plank);
              for (let bi = 0; bi < 5; bi++) {
                const bx = op.x + 0.35 + bi * ((op.w - 0.7) / 4);
                const bk = new THREE.Mesh(
                  new THREE.BoxGeometry(0.18, 0.22 + ((bi + shIdx) % 2) * 0.08, 0.14),
                  bookMats[(bi + shIdx) % 3]
                );
                bk.position.set(bx, sy + 0.14, wallD * 0.5 - 0.56);
                fw.add(bk);
              }
            }
          }

          // Striped summer canvas awning projecting over shopfront
          const awnMat = texLib.makeMat('awningStripe', {
            repeat: 2,
            color: fp.awningColor || 0x2b455e,
          });
          const awnGeo = new THREE.BoxGeometry(op.w + 0.25, 0.06, 1.35);
          applyWorldUV(awnGeo, 1.2);
          const awn = new THREE.Mesh(awnGeo, awnMat);
          awn.position.set(op.x + op.w * 0.5, op.y + op.h + 0.18, wallD * 0.5 + 0.56);
          awn.rotation.x = 0.38;
          awn.castShadow = true;
          fw.add(awn);
        } else {
          addWindowDetails(fw, op, wallD, rng, litFlags[i], ajarFlags[i], false);
        }
      }

      if (isFront && fp.sign) {
        const signMat = texLib.makeSignMat(fp.sign, '#1b2420', '#f3dc9d', '#b89452');
        const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(4.2, face.len * 0.45), 0.58, 0.08), signMat);
        sign.position.set(face.len * 0.5, floorH + 0.14, wallD * 0.5 + 0.14);
        sign.castShadow = true;
        fw.add(sign);
      }

      for (const ch of fw.children) ch.position.x -= face.len * 0.5;
      fw.rotation.y = face.rotY;
      fw.position.set(
        Math.sin(face.rotY) * face.dist,
        0,
        Math.cos(face.rotY) * face.dist
      );
      bg.add(fw);
    }

    // Hipped ridged standing-seam metal roof + dormers + chimneys + vents + snow guards!
    const { geo: roofGeo, W: rW, D: rD, rz, swap } = createHippedRoofGeo(w, d, roofH, 0.42);
    const roofMesh = new THREE.Mesh(roofGeo, mats.roof);
    roofMesh.position.y = wallH;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    bg.add(roofMesh);

    // Roof extras group (rotated if w > d to align with ridge axis)
    const roofExtras = new THREE.Group();
    if (swap) roofExtras.rotation.y = Math.PI / 2;
    roofExtras.position.y = wallH;

    // Metal ridge cap flashing ("nockplåt")
    const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, rz * 2 + 0.2), mats.roof);
    ridgeCap.position.y = roofH + 0.02;
    roofExtras.add(ridgeCap);

    // Gabled roof dormers ("takkupor") & twin-rail snow guards ("snörasskydd") along both main slopes
    const dormerCount = Math.max(2, Math.floor((rD - 5) / 6.5));
    const slopeAngle = Math.atan2(roofH, rW * 0.5);
    for (const side of [-1, 1]) {
      // Twin-rail snow guard near lower eaves
      const guardX = side * (rW * 0.5 - 0.85);
      const guardY = 0.85 * Math.tan(slopeAngle) + 0.12;
      const guardLen = Math.max(3.0, rz * 2 + 1.8);
      for (const railOff of [0, 0.11]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, guardLen, 6), mats.frameIron);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(guardX, guardY + railOff, 0);
        roofExtras.add(rail);
      }
      for (let gz = -guardLen * 0.45; gz <= guardLen * 0.45; gz += 2.2) {
        const brk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.04), mats.frameIron);
        brk.position.set(guardX, guardY, gz);
        roofExtras.add(brk);
      }

      // Dormer windows lifted cleanly above roof slope plane so slope never clips pane
      for (let di = 0; di < dormerCount; di++) {
        const dz = dormerCount === 1 ? 0 : (-0.5 + di / (dormerCount - 1)) * Math.max(3.5, rz * 1.7);
        const dx = side * (rW * 0.26);
        const dy = (rW * 0.24) * Math.tan(slopeAngle) + 0.34;
        const dorm = new THREE.Group();
        dorm.position.set(dx, dy, dz);
        const dBody = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.35), mats.roof);
        dBody.position.y = 0.28;
        dBody.castShadow = true;
        const dFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.86, 0.92), mats.frameWhite);
        dFrame.position.set(side * 0.81, 0.62, 0);
        const dWin = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.74), glassReflective);
        dWin.position.set(side * 0.845, 0.62, 0);
        dWin.rotation.y = side * (Math.PI / 2);
        const dCap = new THREE.Mesh(new THREE.ConeGeometry(1.16, 0.64, 4), mats.roof);
        dCap.rotation.y = Math.PI / 4;
        dCap.position.y = 1.3;
        dorm.add(dBody, dFrame, dWin, dCap);
        roofExtras.add(dorm);
      }
    }

    // Corbelled brick chimneys with sheet-metal caps + cylindrical sheet-metal roof vents ("ventilationshuvar")
    for (let c = 0; c < 2; c++) {
      const chZ = (c - 0.5) * Math.max(3.2, rz * 1.3);
      const chX = (c % 2 === 0 ? -1 : 1) * (rW * 0.14);
      const chY = (rW * 0.5 - Math.abs(chX)) * Math.tan(slopeAngle);
      const chGeo = new THREE.BoxGeometry(0.76, 1.65, 0.76);
      applyWorldUV(chGeo, 1.6);
      const ch = new THREE.Mesh(chGeo, mats.brickRed);
      ch.position.set(chX, chY + 0.65, chZ);
      ch.castShadow = true;
      const chCap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.9), mats.roof);
      chCap.position.set(chX, chY + 1.5, chZ);
      roofExtras.add(ch, chCap);

      // Cylindrical ventilation hood ("ventilationshuv")
      const ventX = -chX * 1.1;
      const ventY = (rW * 0.5 - Math.abs(ventX)) * Math.tan(slopeAngle);
      const ventStack = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.75, 10), mats.roof);
      ventStack.position.set(ventX, ventY + 0.35, -chZ * 0.6);
      const ventHat = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 10), mats.roof);
      ventHat.position.set(ventX, ventY + 0.82, -chZ * 0.6);
      roofExtras.add(ventStack, ventHat);
    }

    bg.add(roofExtras);

    // Downspouts at corners
    addDownspout(fp.minU - 0.06, fp.minV + 0.3, wallH);
    addDownspout(fp.maxU + 0.06, fp.maxV - 0.3, wallH);

    group.add(bg);
    batchGroupByMaterial(bg);
  }

  BUILDING_FOOTPRINTS.forEach((fp, idx) => buildTurnOfCenturyBlock(fp, 2200 + idx * 71));

  // Build instanced downspouts across all buildings
  if (downspoutMatrices.length > 0) {
    const pipeGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.0, 8);
    const pipeInst = new THREE.InstancedMesh(pipeGeo, mats.roof, downspoutMatrices.length);
    pipeInst.castShadow = true;
    downspoutMatrices.forEach((m, i) => pipeInst.setMatrixAt(i, m));
    group.add(pipeInst);

    const brGeo = new THREE.BoxGeometry(0.16, 0.06, 0.16);
    const brInst = new THREE.InstancedMesh(brGeo, mats.frameIron, bracketMatrices.length);
    bracketMatrices.forEach((m, i) => brInst.setMatrixAt(i, m));
    group.add(brInst);
  }

  // =========================================================================
  // 3. UPPSALA DOMKYRKA (Refined Gothic Silhouette with Buttresses, Apse & Twin Spires)
  // =========================================================================
  {
    const cath = new THREE.Group();
    cath.name = 'uppsala_domkyrka';
    cath.position.set(CATHEDRAL_POS_UV.u, -0.5, CATHEDRAL_POS_UV.v);
    cath.rotation.y = 0.2;

    const brickC = mats.brickCathedral;
    const copperRoof = mats.roof;

    // High Gothic Nave + lower side aisles + sloped copper aisle roofs
    const naveGeo = new THREE.BoxGeometry(62, 34, 21);
    applyWorldUV(naveGeo, 6);
    const nave = new THREE.Mesh(naveGeo, brickC);
    nave.position.set(17, 17, 0);
    nave.castShadow = true;
    cath.add(nave);

    const naveRoofShape = new THREE.Shape();
    naveRoofShape.moveTo(-11.2, 0);
    naveRoofShape.lineTo(11.2, 0);
    naveRoofShape.lineTo(0, 15.5);
    naveRoofShape.closePath();
    const naveRoofGeo = new THREE.ExtrudeGeometry(naveRoofShape, { depth: 63, bevelEnabled: false });
    naveRoofGeo.rotateY(Math.PI / 2);
    naveRoofGeo.translate(-31.5, 0, 0);
    const naveRoof = new THREE.Mesh(naveRoofGeo, copperRoof);
    naveRoof.position.set(17, 34, 0);
    cath.add(naveRoof);

    // Side aisles & 8 rhythmic Gothic exterior buttresses + flying buttress struts ("strävpelare")
    for (const side of [-1, 1]) {
      const aisleGeo = new THREE.BoxGeometry(58, 19, 6.2);
      applyWorldUV(aisleGeo, 5);
      const aisle = new THREE.Mesh(aisleGeo, brickC);
      aisle.position.set(17, 9.5, side * 13.5);
      cath.add(aisle);

      const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(58.5, 0.6, 7.6), copperRoof);
      aisleRoof.position.set(17, 20.1, side * 13.5);
      aisleRoof.rotation.x = side * 0.34;
      cath.add(aisleRoof);

      for (let bx = -10; bx <= 44; bx += 7.5) {
        if (Math.abs(bx - 22) < 6.5) continue; // Skip transept intersection
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.0, 26, 2.8), brickC);
        pier.position.set(bx, 13, side * 16.8);
        cath.add(pier);
        const pierPin = new THREE.Mesh(new THREE.ConeGeometry(1.1, 7.5, 4), copperRoof);
        pierPin.rotation.y = Math.PI / 4;
        pierPin.position.set(bx, 29.5, side * 16.8);
        cath.add(pierPin);
        // Angled flying buttress arch beam bridging outer pier to high clerestory wall
        const flyer = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.8, 7.2), brickC);
        flyer.position.set(bx, 26.8, side * 13.4);
        flyer.rotation.x = -side * 0.44;
        cath.add(flyer);
      }
    }

    // 5-sided polygonal Gothic choir apse at East end
    const apse = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.8, 33, 6), brickC);
    apse.position.set(48, 16.5, 0);
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(12.2, 16, 6), copperRoof);
    apseRoof.position.set(48, 41, 0);
    cath.add(apse, apseRoof);

    // North & South Transepts with steep gabled roofs & Gothic rose window
    const transeptGeo = new THREE.BoxGeometry(16, 33, 45);
    applyWorldUV(transeptGeo, 6);
    const transept = new THREE.Mesh(transeptGeo, brickC);
    transept.position.set(22, 16.5, 0);
    cath.add(transept);

    const trRoofShape = new THREE.Shape();
    trRoofShape.moveTo(-8.5, 0);
    trRoofShape.lineTo(8.5, 0);
    trRoofShape.lineTo(0, 14);
    trRoofShape.closePath();
    const trRoofGeo = new THREE.ExtrudeGeometry(trRoofShape, { depth: 46, bevelEnabled: false });
    trRoofGeo.translate(0, 0, -23);
    const trRoof = new THREE.Mesh(trRoofGeo, copperRoof);
    trRoof.position.set(22, 33, 0);
    cath.add(trRoof);

    // Gothic rose window recess + lancet slits on south transept
    const roseRing = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.55, 8, 20), brickC);
    roseRing.position.set(22, 24.5, 22.6);
    const roseBack = new THREE.Mesh(new THREE.CircleGeometry(4.0, 20), mats.frameIron);
    roseBack.position.set(22, 24.5, 22.52);
    cath.add(roseRing, roseBack);
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 7.8, 0.3), brickC);
      spoke.position.set(22, 24.5, 22.65);
      spoke.rotation.z = (s / 4) * Math.PI;
      cath.add(spoke);
    }

    // Crossing central fleche spire ("takryttare")
    const flecheBase = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 12, 8), copperRoof);
    flecheBase.position.set(22, 46, 0);
    const fleche = new THREE.Mesh(new THREE.ConeGeometry(2.6, 32, 8), copperRoof);
    fleche.position.set(22, 68, 0);
    cath.add(flecheBase, fleche);

    // Iconic Twin Western Brick Towers with buttresses, tower gables, fial pinnacles & 118 m spires!
    for (const tz of [-9.8, 9.8]) {
      const towerBaseGeo = new THREE.BoxGeometry(12.2, 62, 12.2);
      applyWorldUV(towerBaseGeo, 5);
      const tower = new THREE.Mesh(towerBaseGeo, brickC);
      tower.position.set(-14, 31, tz);
      tower.castShadow = true;
      cath.add(tower);

      // Stepped corner buttresses on each tower
      for (const cx of [-5.8, 5.8]) {
        for (const cz of [-5.8, 5.8]) {
          const cb = new THREE.Mesh(new THREE.BoxGeometry(2.1, 59, 2.1), brickC);
          cb.position.set(-14 + cx, 29.5, tz + cz);
          cath.add(cb);
        }
      }

      // Paired tall recessed belfry lancet windows on tower faces
      for (const off of [-2.4, 2.4]) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 21, 1.9), mats.frameIron);
        slit.position.set(-7.8, 43, tz + off);
        const slitS = new THREE.Mesh(new THREE.BoxGeometry(1.9, 21, 0.5), mats.frameIron);
        slitS.position.set(-14 + off, 43, tz + 6.1);
        cath.add(slit, slitS);
      }

      // 4 Steep Triangular Tower Gables ("tornkrönsgavlar") + 4 tall corner fial pinnacles at spire base
      for (let gi = 0; gi < 4; gi++) {
        const gAng = (gi / 4) * Math.PI * 2;
        const gTri = new THREE.Mesh(new THREE.ConeGeometry(5.6, 13, 3), copperRoof);
        gTri.position.set(-14 + Math.cos(gAng) * 3.8, 66.5, tz + Math.sin(gAng) * 3.8);
        gTri.rotation.y = -gAng;
        cath.add(gTri);
      }
      for (const pu of [-5.1, 5.1]) {
        for (const pv of [-5.1, 5.1]) {
          const finBase = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7, 1.4), brickC);
          finBase.position.set(-14 + pu, 64, tz + pv);
          const fin = new THREE.Mesh(new THREE.ConeGeometry(1.15, 13, 6), copperRoof);
          fin.position.set(-14 + pu, 73.5, tz + pv);
          cath.add(finBase, fin);
        }
      }

      // Octagonal spire collar + two-stage slender needle spire reaching ~118 m + cross finial
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 5.4, 12, 8), copperRoof);
      collar.position.set(-14, 68, tz);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(4.9, 44, 8), copperRoof);
      spire.position.set(-14, 96, tz);
      spire.castShadow = true;
      const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.5, 6), copperRoof);
      crossV.position.set(-14, 118.5, tz);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 0.35), copperRoof);
      crossH.position.set(-14, 119.3, tz);
      cath.add(collar, spire, crossV, crossH);
    }

    group.add(cath);
    batchGroupByMaterial(cath);
  }

  // Pack static opaque building meshes sharing material/shadow flags into Multi-Draw BatchedMeshes
  function packGroupIntoBatchedMeshes(rootGroup) {
    rootGroup.updateMatrixWorld(true);
    const invRoot = rootGroup.matrixWorld.clone().invert();
    const buckets = new Map();

    rootGroup.traverse((obj) => {
      if (!obj.isMesh || obj.isInstancedMesh || obj.isBatchedMesh || obj.userData.skipBatch) return;
      if (Array.isArray(obj.material) || obj.material.transparent) return;
      const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(obj);
    });

    for (const items of buckets.values()) {
      if (items.length < 2) continue;
      const first = items[0];
      const mat = first.material;
      let totalVertices = 0;
      const prepared = [];

      for (const obj of items) {
        const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
        if (!g.attributes.normal) g.computeVertexNormals();
        for (const attr of Object.keys(g.attributes)) {
          if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
            g.deleteAttribute(attr);
          }
        }
        g.computeBoundingBox();
        g.computeBoundingSphere();
        totalVertices += g.attributes.position.count;
        const relMat = invRoot.clone().multiply(obj.matrixWorld);
        prepared.push({ g, relMat, obj });
      }

      const bm = new THREE.BatchedMesh(prepared.length, totalVertices, 0, mat);
      bm.perObjectFrustumCulled = true;
      bm.castShadow = first.castShadow;
      bm.receiveShadow = first.receiveShadow;

      for (const item of prepared) {
        const gid = bm.addGeometry(item.g);
        const iid = bm.addInstance(gid);
        bm.setMatrixAt(iid, item.relMat);
        if (item.obj.parent) item.obj.parent.remove(item.obj);
        item.obj.geometry.dispose();
        item.g.dispose();
      }
      bm.computeBoundingBox();
      bm.computeBoundingSphere();
      rootGroup.add(bm);
    }
  }

  packGroupIntoBatchedMeshes(group);

  // Warm clustered local PointLights under shopfront awnings & Saluhallen terrace
  const accentLights = [];
  const accentSpecs = [
    { u: -20.4, y: 2.95, v: -19.0, col: 0xffbc68, dist: 12 },
    { u: -20.4, y: 2.95, v: 20.0, col: 0xffc476, dist: 12 },
    { u: 28.0, y: 2.95, v: -40.7, col: 0xffb862, dist: 13 },
    { u: 17.8, y: 3.1, v: 24.5, col: 0xffb55e, dist: 14 },
  ];
  for (const al of accentSpecs) {
    const pt = new THREE.PointLight(al.col, 2.4 * (settings.lampIntensity || 1), al.dist, 1.7);
    pt.position.set(al.u, al.y, al.v);
    pt.castShadow = false;
    group.add(pt);
    accentLights.push(pt);
  }

  urbanGroup.add(group);

  function syncSettings(s) {
    warmRoomMat.emissiveIntensity = 0.72 * s.windowGlow;
    lanternGlowMat.emissiveIntensity = 0.46 * s.windowGlow;
    shopGlowMat.emissiveIntensity = 1.08 * s.windowGlow;
    const mul = s.lampIntensity || 1;
    for (const pt of accentLights) {
      pt.intensity = 2.4 * mul;
    }
  }

  return { group, syncSettings };
}
