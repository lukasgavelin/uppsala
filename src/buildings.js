import * as THREE from 'three/webgpu';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BUILDING_FOOTPRINTS,
  CATHEDRAL_POS_UV,
  RIVER_ANGLE,
  SALUHALL_APSE,
  SALUHALL_BOX,
  SIDEWALK_Y,
  groundHeightUV,
} from './world.js';
import { createRng } from './textures.js';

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

// Builds a single pierced facade wall with >=0.20 m deep window/shop/arch openings
function createPiercedWall(width, height, depth, openings, mat, tileScale = 3.8) {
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
  geo.translate(0, 0, -depth * 0.5);
  applyWorldUV(geo, tileScale);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function groundExtremesForFootprint(fp) {
  const samples = [
    groundHeightUV(fp.minU, fp.minV),
    groundHeightUV(fp.maxU, fp.minV),
    groundHeightUV(fp.minU, fp.maxV),
    groundHeightUV(fp.maxU, fp.maxV),
    groundHeightUV((fp.minU + fp.maxU) * 0.5, (fp.minV + fp.maxV) * 0.5),
  ];
  return {
    minG: Math.min(...samples),
    maxG: Math.max(...samples),
  };
}

export function buildBuildings(urbanGroup, texLib, settings) {
  if (THREE.RectAreaLightNode && typeof THREE.RectAreaLightNode.setLTC === 'function') {
    THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());
  }

  const group = new THREE.Group();
  group.name = 'buildings';

  const mats = {
    plasterOchre: texLib.makeMat('plasterOchre', { repeat: 1 }),
    plasterTerracotta: texLib.makeMat('plasterTerracotta', { repeat: 1 }),
    plasterCream: texLib.makeMat('plasterCream', { repeat: 1 }),
    plasterPaleYellow: texLib.makeMat('plasterPaleYellow', { repeat: 1 }),
    brickRed: texLib.makeMat('brickRed', { repeat: 1 }),
    brickCathedral: texLib.makeMat('brickCathedral', { repeat: 1 }),
    trimCream: texLib.makeMat('plasterCream', { repeat: 1 }),
    granitePlinth: texLib.makeMat('granitePlinth', { repeat: 1 }),
    checkeredTile: texLib.makeMat('checkeredTile', { repeat: 1, roughness: 0.36 }),
    roof: texLib.makeMat('sheetMetalRoof', { repeat: 1 }),
    frameWhite: texLib.makeMat('paintedMetal', { repeat: 1, color: 0xf4f2ec }),
    frameDark: texLib.makeMat('paintedMetal', { repeat: 1, color: 0x262928 }),
    frameIron: texLib.makeMat('castIron', { repeat: 1 }),
    woodDoor: texLib.makeMat('woodVarnished', { repeat: 1 }),
    woodBeam: texLib.makeMat('woodVarnished', { repeat: 1, color: 0x564030 }),
    marbleTop: texLib.makeMat('pavingStone', { repeat: 1, color: 0xefede6, roughness: 0.45 }),
    curtain: texLib.makeMat('fabric', { repeat: 1, color: 0xf7f5ee }),
    pot: texLib.makeMat('terracottaPot', { repeat: 1 }),
    flower: texLib.makeMat('summerFlowers', { alphaTest: 0.42, side: THREE.DoubleSide }),
    roomDark: texLib.makeMat('fabric', { repeat: 1, color: 0x26282b }),
    foodFish: texLib.makeMat('paintedMetal', { repeat: 1, color: 0xb0b8be }),
    foodIce: texLib.makeMat('fabric', { repeat: 1, color: 0xeaf0f2 }),
    foodBread: texLib.makeMat('plasterOchre', { repeat: 1, color: 0xc8a472 }),
    foodMeat: texLib.makeMat('plasterTerracotta', { repeat: 1, color: 0x76453f }),
    foodCheese: texLib.makeMat('plasterPaleYellow', { repeat: 1, color: 0xe6d69a }),
    bookA: texLib.makeMat('fabric', { repeat: 1, color: 0x5c403c }),
    bookB: texLib.makeMat('fabric', { repeat: 1, color: 0x3b4d44 }),
    bookC: texLib.makeMat('fabric', { repeat: 1, color: 0x424b5c }),
  };

  const glassReflective = texLib.makeGlassMat({ color: 0x1e2226 });
  const glassClear = texLib.makeGlassMat({ color: 0x24282c, transparent: true, opacity: 0.44 });
  const warmRoomMat = texLib.makeEmissiveMat(0xfaf9f5, 0.72 * (settings.windowGlow || 1));
  const lanternGlowMat = texLib.makeEmissiveMat(0xfaf9f5, 0.48 * (settings.windowGlow || 1));
  const shopGlowMat = texLib.makeEmissiveMat(0xfaf9f5, 1.05 * (settings.windowGlow || 1));

  const downspoutMatrices = [];
  const bracketMatrices = [];

  function addDownspout(u, v, topY, botY) {
    const height = Math.max(2.0, topY - botY);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(u, botY + height * 0.5, v),
      new THREE.Quaternion(),
      new THREE.Vector3(1, height, 1)
    );
    downspoutMatrices.push(m);
  }

  // --- Helper: Bold Cartoon 4-pane window cross inside >=0.20 m deep recess ---
  function addWindowDetails(parent, op, wallDepth, rng, isLit, isAjar, isSaluhallArch = false) {
    const outerZ = wallDepth * 0.5;
    const recessDepth = isSaluhallArch ? 0.24 : 0.22;
    const frameZ = outerZ - recessDepth;
    const cx = op.x + op.w * 0.5;
    const cy = op.y + op.h * 0.5;
    const frameMat = mats.frameDark;

    // Projecting stone sill
    const sillGeo = new THREE.BoxGeometry(op.w + 0.16, 0.09, wallDepth + 0.14);
    applyWorldUV(sillGeo, 1.5);
    const sill = new THREE.Mesh(sillGeo, mats.granitePlinth);
    sill.position.set(cx, op.y + 0.01, 0.05);
    sill.castShadow = true;
    sill.receiveShadow = true;
    parent.add(sill);

    const barT = 0.085;
    const topRectY = isSaluhallArch ? op.y + op.h - op.w * 0.5 : op.y + op.h;
    const rectH = topRectY - op.y;

    const addBar = (bx, by, bw, bh, bz = frameZ + 0.05, mat = frameMat) => {
      const g = new THREE.BoxGeometry(bw, bh, 0.06);
      applyWorldUV(g, 2.4);
      const m = new THREE.Mesh(g, mat);
      m.position.set(bx, by, bz);
      m.castShadow = true;
      parent.add(m);
    };

    addBar(op.x + barT * 0.5, op.y + rectH * 0.5, barT, rectH);
    addBar(op.x + op.w - barT * 0.5, op.y + rectH * 0.5, barT, rectH);
    addBar(cx, op.y + barT * 0.5, op.w, barT);
    addBar(cx, topRectY - barT * 0.5, op.w, barT);

    if (isSaluhallArch) {
      const r = op.w * 0.5;
      const archY = op.y + rectH;
      const archRing = new THREE.Mesh(new THREE.TorusGeometry(r - 0.04, 0.055, 6, 16, Math.PI), frameMat);
      archRing.position.set(cx, archY, frameZ + 0.05);
      parent.add(archRing);

      // Bold simplified cartoon cross inside arch window
      addBar(cx, op.y + rectH * 0.5, 0.07, rectH);
      addBar(cx, op.y + rectH * 0.52, op.w - 0.08, 0.07);

      const glRect = new THREE.Mesh(new THREE.PlaneGeometry(op.w - 0.08, rectH - 0.08), glassClear);
      glRect.position.set(cx, op.y + rectH * 0.5, frameZ - 0.02);
      parent.add(glRect);

      const glArch = new THREE.Mesh(new THREE.CircleGeometry(r - 0.05, 16, 0, Math.PI), glassClear);
      glArch.position.set(cx, archY, frameZ - 0.02);
      parent.add(glArch);
      return;
    }

    // Crisp cartoon 4-pane '+' window cross (matches Image 1!)
    addBar(cx, cy, 0.075, op.h - 0.06);
    addBar(cx, op.y + op.h * 0.54, op.w - 0.06, 0.075);

    const gl = new THREE.Mesh(new THREE.PlaneGeometry(op.w - 0.08, op.h - 0.08), glassReflective);
    gl.position.set(cx, cy, frameZ - 0.025);
    parent.add(gl);

    const back = new THREE.Mesh(new THREE.PlaneGeometry(op.w - 0.04, op.h - 0.04), isLit ? warmRoomMat : mats.roomDark);
    back.position.set(cx, cy, frameZ - 0.24);
    parent.add(back);

    if (isAjar) {
      const sashW = (op.w - 0.14) * 0.48;
      const sashH = op.h * 0.58;
      const sashPivot = new THREE.Group();
      sashPivot.position.set(op.x + 0.06, op.y + 0.06, frameZ + 0.04);
      sashPivot.rotation.y = 0.52;
      const sashFrame = new THREE.Mesh(new THREE.BoxGeometry(sashW, sashH, 0.04), frameMat);
      sashFrame.position.set(sashW * 0.5, sashH * 0.5, 0);
      const sashGl = new THREE.Mesh(new THREE.PlaneGeometry(sashW - 0.06, sashH - 0.06), glassClear);
      sashGl.position.set(sashW * 0.5, sashH * 0.5, 0.025);
      sashPivot.add(sashFrame, sashGl);
      parent.add(sashPivot);
    }

    if (!isAjar && rng() < 0.2) {
      const fb = new THREE.Mesh(new THREE.BoxGeometry(op.w * 0.82, 0.16, 0.24), mats.pot);
      fb.position.set(cx, op.y + 0.1, outerZ + 0.08);
      fb.castShadow = true;
      parent.add(fb);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(op.w * 0.76, 0.34), mats.flower);
      fl.position.set(cx, op.y + 0.3, outerZ + 0.12);
      parent.add(fl);
    }
  }

  function createHippedRoofGeo(w, d, roofH, overhang = 0.45) {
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

    pushTri(BR, FR, RN, hz / 3.0, 0, -hz / 3.0, 0, -rz / 3.0, slopeLen / 3.0);
    pushTri(BR, RN, RS, hz / 3.0, 0, -rz / 3.0, slopeLen / 3.0, rz / 3.0, slopeLen / 3.0);
    pushTri(FL, BL, RS, -hz / 3.0, 0, hz / 3.0, 0, rz / 3.0, slopeLen / 3.0);
    pushTri(FL, RS, RN, -hz / 3.0, 0, rz / 3.0, slopeLen / 3.0, -rz / 3.0, slopeLen / 3.0);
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
  // 1. HERO BUILDING: UPPSALA SALUHALL ("Köttbasilikan" on West Bank!)
  //    u in [-38, -17], v in [-45, -27], floorY = 3.05, open SW entrance + NE river apse!
  // =========================================================================
  {
    const w = SALUHALL_BOX.maxV - SALUHALL_BOX.minV; // 18 m across nave (Vattugränd <-> Kvarnparken)
    const l = SALUHALL_BOX.maxU - SALUHALL_BOX.minU; // 21 m long along nave (S:t Eriks torg <-> Fyrisån)
    const midU = (SALUHALL_BOX.minU + SALUHALL_BOX.maxU) * 0.5;
    const midV = (SALUHALL_BOX.minV + SALUHALL_BOX.maxV) * 0.5;
    const floorY = SALUHALL_BOX.floorY;
    const eaveH = 7.4;
    const ridgeH = 12.2;
    const wallD = 0.3;
    const rng = createRng(1888);

    const sh = new THREE.Group();
    sh.name = 'uppsala_saluhall';
    sh.position.set(midU, floorY, midV);
    // Rotate -PI/2 so +z -> -u (SW S:t Eriks torg entrance), -z -> +u (NE river apse), -x -> -v (Vattugränd)
    sh.rotation.y = -Math.PI / 2;

    // Deep granite foundation skirt reaching Y = -0.35 (3.4m below floorY) so sloping Vattugränd never exposes a gap!
    const skirtH = 3.45;
    const addFoundationSeg = (px, pz, pw, pd) => {
      const fg = new THREE.BoxGeometry(pw, skirtH, pd);
      applyWorldUV(fg, 2.2);
      const fm = new THREE.Mesh(fg, mats.granitePlinth);
      fm.position.set(px, -skirtH * 0.5 + 0.9, pz);
      fm.castShadow = true;
      fm.receiveShadow = true;
      sh.add(fm);
    };
    addFoundationSeg(-w * 0.5 + 0.18, 0, 0.46, l + 0.16);
    addFoundationSeg(w * 0.5 - 0.18, 0, 0.46, l + 0.16);
    // NE river end under apse
    addFoundationSeg(0, -l * 0.5 + 0.18, w, 0.46);
    // SW entrance wings leaving central portal x in [-2.2, +2.2] walkable
    addFoundationSeg(-5.6, l * 0.5 - 0.18, 6.9, 0.46);
    addFoundationSeg(5.6, l * 0.5 - 0.18, 6.9, 0.46);

    // NW (Vattugränd) & SE (Kvarnparken) 4 grand arched bays each
    const longOpenings = [];
    for (let i = 0; i < 4; i++) {
      longOpenings.push({ x: 1.8 + i * 4.65, y: 1.15, w: 3.1, h: 5.0, arch: true });
    }
    for (const side of [-1, 1]) {
      const wallGroup = new THREE.Group();
      wallGroup.add(createPiercedWall(l, eaveH, wallD, longOpenings, mats.plasterOchre, 5.2));
      for (const op of longOpenings) {
        addWindowDetails(wallGroup, op, wallD, rng, false, false, true);
      }
      for (let i = 0; i <= 4; i++) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.56, eaveH - 0.9, 0.14), mats.trimCream);
        pil.position.set(1.0 + i * 4.65, 0.9 + (eaveH - 0.9) * 0.5, wallD * 0.5 + 0.06);
        pil.castShadow = true;
        wallGroup.add(pil);
      }
      const corn = new THREE.Mesh(new THREE.BoxGeometry(l + 0.35, 0.38, 0.36), mats.trimCream);
      corn.position.set(l * 0.5, eaveH - 0.16, wallD * 0.5 + 0.06);
      wallGroup.add(corn);

      wallGroup.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      for (const ch of wallGroup.children) ch.position.x -= l * 0.5;
      wallGroup.position.set(side * (w * 0.5 - wallD * 0.5), 0, 0);
      sh.add(wallGroup);
    }

    // SW Main Entrance Gable facing S:t Eriks torg (+z local) & NE Apse Wall (-z local)
    const swOpenings = [
      { x: 2.0, y: 1.25, w: 2.7, h: 4.6, arch: true },
      { x: 6.9, y: 0.0, w: 4.2, h: 5.8, arch: true }, // Open walk-in entrance portal!
      { x: 13.3, y: 1.25, w: 2.7, h: 4.6, arch: true },
    ];
    for (const side of [-1, 1]) {
      const gw = new THREE.Group();
      const ops =
        side > 0
          ? swOpenings
          : [
              { x: 1.6, y: 1.25, w: 2.2, h: 4.4, arch: true },
              { x: 5.5, y: 1.15, w: 7.0, h: 5.6, arch: false }, // Wide opening into NE semicircular river apse!
              { x: 14.2, y: 1.25, w: 2.2, h: 4.4, arch: true },
            ];
      gw.add(createPiercedWall(w, eaveH, wallD, ops, mats.plasterOchre, 5.2));

      for (let k = 0; k < ops.length; k++) {
        const op = ops[k];
        if (side > 0 && k === 1) {
          for (const dSide of [-1, 1]) {
            const leafPivot = new THREE.Group();
            leafPivot.position.set(op.x + (dSide < 0 ? 0.06 : op.w - 0.06), 0.05, wallD * 0.5 - 0.14);
            leafPivot.rotation.y = dSide < 0 ? 1.42 : -1.42;
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.3, 0.08), mats.woodDoor);
            leaf.position.set(dSide < 0 ? 0.95 : -0.95, 1.65, 0);
            leafPivot.add(leaf);
            gw.add(leafPivot);
          }
          const archY = op.y + op.h - op.w * 0.5;
          const fanGl = new THREE.Mesh(new THREE.CircleGeometry(op.w * 0.48, 16, 0, Math.PI), glassClear);
          fanGl.position.set(op.x + op.w * 0.5, archY, wallD * 0.5 - 0.16);
          gw.add(fanGl);
        } else if (side < 0 && k === 1) {
          // Open archway into river apse
        } else {
          addWindowDetails(gw, op, wallD, rng, false, false, true);
        }
      }

      // Gable peak + comic oculus
      const gShape = new THREE.Shape();
      gShape.moveTo(0, eaveH);
      gShape.lineTo(w, eaveH);
      gShape.lineTo(w * 0.5, ridgeH);
      gShape.closePath();
      const oculus = new THREE.Path();
      oculus.absarc(w * 0.5, eaveH + 1.65, 0.9, 0, Math.PI * 2, true);
      gShape.holes.push(oculus);
      const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: wallD, bevelEnabled: false });
      gGeo.translate(0, 0, -wallD * 0.5);
      applyWorldUV(gGeo, 3.8);
      const gMesh = new THREE.Mesh(gGeo, mats.plasterOchre);
      gMesh.castShadow = true;
      gw.add(gMesh);

      const ocGl = new THREE.Mesh(new THREE.CircleGeometry(0.88, 16), glassClear);
      ocGl.position.set(w * 0.5, eaveH + 1.65, wallD * 0.5 - 0.16);
      gw.add(ocGl);

      if (side > 0) {
        const signMat = texLib.makeSignMat('UPPSALA SALUHALL');
        const signMesh = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.95, 0.14), signMat);
        signMesh.position.set(w * 0.5, 6.45, wallD * 0.5 + 0.12);
        signMesh.castShadow = true;
        gw.add(signMesh);
      }

      for (const ch of gw.children) ch.position.x -= w * 0.5;
      gw.position.set(0, 0, side * (l * 0.5 - wallD * 0.5));
      gw.rotation.y = side < 0 ? Math.PI : 0;
      sh.add(gw);
    }

    // Signature Semicircular Glazed Apse ("Halvrund absid") projecting NE toward Fyrisån!
    {
      const apR = SALUHALL_APSE.radius; // 5.2 m
      const apZ = -l * 0.5;
      const apSkirt = new THREE.Mesh(
        new THREE.CylinderGeometry(apR + 0.2, apR + 0.35, 3.45, 16, 1, false, Math.PI * 0.5, Math.PI),
        mats.granitePlinth
      );
      apSkirt.position.set(0, -1.7 + 0.9, apZ);
      apSkirt.castShadow = true;
      sh.add(apSkirt);

      const apFloor = new THREE.Mesh(new THREE.CylinderGeometry(apR, apR, 0.1, 18), mats.checkeredTile);
      apFloor.position.set(0, 0.02, apZ);
      sh.add(apFloor);

      const apGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(apR - 0.18, apR - 0.18, eaveH - 1.2, 16, 1, true, Math.PI * 0.5, Math.PI),
        glassClear
      );
      apGlass.position.set(0, 1.0 + (eaveH - 1.2) * 0.5, apZ);
      sh.add(apGlass);

      // Bold black-ink vertical arcade mullions around semicircular river apse
      for (let i = 0; i <= 6; i++) {
        const ang = Math.PI + (i / 6) * Math.PI;
        const px = Math.cos(ang) * (apR - 0.05);
        const pz = apZ + Math.sin(ang) * (apR - 0.05);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.45, eaveH, 0.45), mats.plasterOchre);
        pier.position.set(px, eaveH * 0.5, pz);
        pier.rotation.y = -ang;
        pier.castShadow = true;
        sh.add(pier);
      }

      const apRoof = new THREE.Mesh(new THREE.ConeGeometry(apR + 0.55, 4.2, 16, 1, false, Math.PI * 0.5, Math.PI), mats.roof);
      apRoof.position.set(0, eaveH + 2.0, apZ);
      apRoof.castShadow = true;
      sh.add(apRoof);

      const apSign = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.72, 0.12), texLib.makeSignMat('SALUHALLEN'));
      apSign.position.set(0, 6.2, apZ - apR - 0.15);
      apSign.rotation.y = Math.PI;
      sh.add(apSign);
    }

    // Pitched roof + raised clerestory roof lantern (taklanternin)
    const slopeRun = w * 0.5 + 0.65;
    const slopeRise = ridgeH - eaveH;
    const slopeLen = Math.hypot(slopeRun, slopeRise);
    const slopeAng = Math.atan2(slopeRise, slopeRun);
    for (const side of [-1, 1]) {
      const rp = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.22, l + 1.0), mats.roof);
      rp.position.set(side * (slopeRun * 0.5 - 0.15), eaveH + slopeRise * 0.5, 0);
      rp.rotation.z = -side * slopeAng;
      rp.castShadow = true;
      sh.add(rp);
    }

    const lantW = 3.8;
    const lantL = 14.5;
    const lantBaseY = ridgeH - 0.4;
    for (const side of [-1, 1]) {
      const lGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, lantL - 0.4), lanternGlowMat);
      lGlow.position.set(side * (lantW * 0.5 - 0.08), lantBaseY + 0.75, 0);
      sh.add(lGlow);
      for (let lv = -lantL * 0.5 + 1.2; lv <= lantL * 0.5 - 1.2; lv += 2.2) {
        const mull = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.45, 0.1), mats.frameDark);
        mull.position.set(side * (lantW * 0.5 - 0.05), lantBaseY + 0.75, lv);
        sh.add(mull);
      }
      const lCap = new THREE.Mesh(new THREE.BoxGeometry(lantW * 0.62, 0.15, lantL + 0.6), mats.roof);
      lCap.position.set(side * (lantW * 0.27), lantBaseY + 1.75, 0);
      lCap.rotation.z = -side * 0.36;
      lCap.castShadow = true;
      sh.add(lCap);
    }

    // Glossy checkered interior floor + dark timber beams + 4 cartoon market stalls + industrial lamps
    const intFloor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.06, l + 1.2), mats.checkeredTile);
    intFloor.position.set(0, 0.01, -0.4);
    intFloor.receiveShadow = true;
    sh.add(intFloor);

    for (let bv = -8; bv <= 8; bv += 4.0) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(w - 0.9, 0.26, 0.26), mats.woodBeam);
      tie.position.set(0, eaveH - 0.2, bv);
      sh.add(tie);
    }

    const stallStripeMat = texLib.makeMat('awningStripe', { repeat: 2 });
    const stallSpecs = [
      { z: -4.2, side: -1, title: 'FISK & SKALDJUR', kind: 'fish' },
      { z: -4.2, side: 1, title: 'BAGERI', kind: 'bakery' },
      { z: 4.2, side: -1, title: 'CHARK', kind: 'meat' },
      { z: 4.2, side: 1, title: 'OST & DELI', kind: 'cheese' },
    ];
    for (const st of stallSpecs) {
      const aisleDir = -st.side;
      const sg = new THREE.Group();
      sg.position.set(st.side * 4.8, 0.04, st.z);
      const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.96, 6.4), mats.woodDoor);
      baseMesh.position.y = 0.48;
      sg.add(baseMesh);
      const topMesh = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.08, 6.6), mats.marbleTop);
      topMesh.position.y = 0.98;
      sg.add(topMesh);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 6.6), stallStripeMat);
      canopy.position.y = 3.2;
      sg.add(canopy);
      const sSign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.6, 0.1), texLib.makeSignMat(st.title));
      sSign.position.set(aisleDir * 1.25, 2.7, -0.3);
      sSign.rotation.y = aisleDir > 0 ? Math.PI / 2 - 0.25 : -Math.PI / 2 + 0.25;
      sg.add(sSign);
      sh.add(sg);
    }

    for (let lv = -6; lv <= 6; lv += 4.0) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.8, 6), mats.frameIron);
      cord.position.set(0, 6.2, lv);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.28, 10, 1, true), mats.frameIron);
      shade.position.set(0, 4.8, lv);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), shopGlowMat);
      bulb.position.set(0, 4.68, lv);
      sh.add(cord, shade, bulb);
    }

    group.add(sh);
    batchGroupByMaterial(sh);
  }

  // =========================================================================
  // 2. SPECIALTY & STANDARD URBAN BLOCKS (Mill, Archways, Gustavianum, Townhouses)
  // =========================================================================
  function buildWalkthroughArchBlock(fp, seed) {
    const rng = createRng(seed);
    const w = fp.maxU - fp.minU;
    const d = fp.maxV - fp.minV;
    const midU = (fp.minU + fp.maxU) * 0.5;
    const midV = (fp.minV + fp.maxV) * 0.5;
    const wallMat = mats[fp.material] || mats.plasterCream;
    const { minG, maxG } = groundExtremesForFootprint(fp);

    // Base starts deep below min ground (-0.6 m), upper floors sit comfortably above tunnel ceiling
    const botY = Math.min(-0.5, minG - 0.8);
    const upperStartY = fp.id === 'skytteanum' ? 11.4 : 4.8;
    const wallTopY = Math.max(upperStartY + 6.4, maxG + 6.8);
    const roofH = 3.2;

    const bg = new THREE.Group();
    bg.name = fp.id;
    bg.position.set(midU, 0, midV);

    if (fp.tunnelAxis === 'v') {
      // Gillbergska huset: tunnel passes along V (u in [tunnelMin, tunnelMax])
      const tL = fp.tunnelMin - fp.minU;
      const tR = fp.maxU - fp.tunnelMax;
      const tW = fp.tunnelMax - fp.tunnelMin;
      const uMidW = ((fp.tunnelMin + fp.tunnelMax) * 0.5) - midU;

      // Left & right full-height wings down to botY
      for (const [wu, uc] of [
        [tL, (fp.minU + fp.tunnelMin) * 0.5 - midU],
        [tR, (fp.tunnelMax + fp.maxU) * 0.5 - midU],
      ]) {
        const wingH = wallTopY - botY;
        const wing = new THREE.Mesh(new THREE.BoxGeometry(wu, wingH, d), wallMat);
        applyWorldUV(wing.geometry, 3.8);
        wing.position.set(uc, botY + wingH * 0.5, 0);
        wing.castShadow = true;
        wing.receiveShadow = true;
        bg.add(wing);

        // Granite plinth skirt
        const pl = new THREE.Mesh(new THREE.BoxGeometry(wu + 0.12, 2.2, d + 0.12), mats.granitePlinth);
        pl.position.set(uc, botY + 1.1, 0);
        bg.add(pl);
      }

      // Arched bridge spandrel spanning over Gillbergska genomfarten tunnel
      const archH = wallTopY - botY;
      const archCenterX = uMidW;
      const springY = upperStartY - 1.2 - botY;
      const spandrel = new THREE.Shape();
      spandrel.moveTo(-tW * 0.5 - 0.05, upperStartY - 1.0 - botY);
      spandrel.absarc(0, upperStartY - 1.0 - botY, tW * 0.5, Math.PI, 0, true);
      spandrel.lineTo(tW * 0.5 + 0.05, archH);
      spandrel.lineTo(-tW * 0.5 - 0.05, archH);
      spandrel.closePath();

      const spanGeo = new THREE.ExtrudeGeometry(spandrel, { depth: d, bevelEnabled: false, curveSegments: 14 });
      spanGeo.translate(archCenterX, botY, -d * 0.5);
      applyWorldUV(spanGeo, 3.8);
      const spanMesh = new THREE.Mesh(spanGeo, wallMat);
      spanMesh.castShadow = true;
      bg.add(spanMesh);

      if (fp.sign) {
        const sMesh = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.78, 0.12), texLib.makeSignMat(fp.sign));
        sMesh.position.set(archCenterX, upperStartY + 2.2, d * 0.5 + 0.1);
        bg.add(sMesh);
      }

      // Bold 4-pane cartoon windows across ALL 4 faces (including East/West wing gables facing Dombron!)
      for (const faceZ of [-d * 0.5 - 0.02, d * 0.5 + 0.02]) {
        for (let wy = upperStartY + 0.8; wy <= wallTopY - 2.0; wy += 3.1) {
          for (let wx = -w * 0.5 + 1.8; wx <= w * 0.5 - 1.8; wx += 3.4) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.85, 0.18), glassReflective);
            win.position.set(wx, wy + 0.9, faceZ);
            const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.85, 0.22), mats.frameDark);
            crossV.position.copy(win.position);
            const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.22), mats.frameDark);
            crossH.position.copy(win.position);
            bg.add(win, crossV, crossH);
          }
        }
      }
      for (const faceX of [-w * 0.5 - 0.02, w * 0.5 + 0.02]) {
        for (let wy = 1.6; wy <= wallTopY - 2.0; wy += 3.2) {
          for (let wz = -d * 0.5 + 1.8; wz <= d * 0.5 - 1.8; wz += 3.4) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.85, 1.35), glassReflective);
            win.position.set(faceX, wy + 0.9, wz);
            const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.85, 0.08), mats.frameDark);
            crossV.position.copy(win.position);
            const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 1.35), mats.frameDark);
            crossH.position.copy(win.position);
            bg.add(win, crossV, crossH);
          }
        }
      }
    } else {
      // Skytteanum: Valvgatan tunnel passes along U (v in [tunnelMin, tunnelMax])!
      const tNW = fp.tunnelMin - fp.minV;
      const tSE = fp.maxV - fp.tunnelMax;
      const tD = fp.tunnelMax - fp.tunnelMin;
      const vMidW = ((fp.tunnelMin + fp.tunnelMax) * 0.5) - midV;

      for (const [dv, vc] of [
        [tNW, (fp.minV + fp.tunnelMin) * 0.5 - midV],
        [tSE, (fp.tunnelMax + fp.maxV) * 0.5 - midV],
      ]) {
        const wingH = wallTopY - botY;
        const wing = new THREE.Mesh(new THREE.BoxGeometry(w, wingH, dv), wallMat);
        applyWorldUV(wing.geometry, 3.8);
        wing.position.set(0, botY + wingH * 0.5, vc);
        wing.castShadow = true;
        wing.receiveShadow = true;
        bg.add(wing);

        const pl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 2.2, dv + 0.12), mats.granitePlinth);
        pl.position.set(0, botY + 1.1, vc);
        bg.add(pl);
      }

      const springH = upperStartY - 1.8 - botY;
      const archH = wallTopY - botY;
      const spandrel = new THREE.Shape();
      spandrel.moveTo(-tD * 0.5 - 0.05, springH);
      spandrel.absarc(0, springH, tD * 0.5, Math.PI, 0, true);
      spandrel.lineTo(tD * 0.5 + 0.05, archH);
      spandrel.lineTo(-tD * 0.5 - 0.05, archH);
      spandrel.closePath();

      const spanGeo = new THREE.ExtrudeGeometry(spandrel, { depth: w, bevelEnabled: false, curveSegments: 14 });
      spanGeo.rotateY(Math.PI / 2);
      spanGeo.translate(-w * 0.5, botY, vMidW);
      applyWorldUV(spanGeo, 3.8);
      const spanMesh = new THREE.Mesh(spanGeo, wallMat);
      spanMesh.castShadow = true;
      bg.add(spanMesh);

      if (fp.sign) {
        const sMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 4.6), texLib.makeSignMat(fp.sign));
        sMesh.position.set(w * 0.5 + 0.1, upperStartY + 1.9, vMidW);
        bg.add(sMesh);
      }

      // Bold 4-pane windows on East (Fyristorg) & West (Domkyrkoplan) facades!
      for (const faceX of [-w * 0.5 - 0.02, w * 0.5 + 0.02]) {
        for (let wy = upperStartY + 0.9; wy <= wallTopY - 2.2; wy += 3.1) {
          for (let wz = -d * 0.5 + 1.8; wz <= d * 0.5 - 1.8; wz += 3.4) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.85, 1.35), glassReflective);
            win.position.set(faceX, wy + 0.9, wz);
            const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.85, 0.08), mats.frameDark);
            crossV.position.copy(win.position);
            const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 1.35), mats.frameDark);
            crossH.position.copy(win.position);
            bg.add(win, crossV, crossH);
          }
        }
      }
    }

    const { geo: roofGeo } = createHippedRoofGeo(w, d, roofH, 0.45);
    const roofMesh = new THREE.Mesh(roofGeo, mats.roof);
    roofMesh.position.y = wallTopY;
    roofMesh.castShadow = true;
    bg.add(roofMesh);

    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.8, 0.85), mats.brickRed);
    ch.position.set(0, wallTopY + roofH + 0.3, 0);
    bg.add(ch);

    group.add(bg);
    batchGroupByMaterial(bg);
  }

  function buildStandardOrHeroBlock(fp, seed) {
    if (fp.style === 'saluhall') return;
    if (fp.style === 'archBlock') {
      buildWalkthroughArchBlock(fp, seed);
      return;
    }

    const rng = createRng(seed);
    const w = fp.maxU - fp.minU;
    const d = fp.maxV - fp.minV;
    const midU = (fp.minU + fp.maxU) * 0.5;
    const midV = (fp.minV + fp.maxV) * 0.5;
    const { minG, maxG } = groundExtremesForFootprint(fp);
    const baseY = fp.baseY !== undefined ? fp.baseY : maxG;
    const skirtDrop = Math.max(0.8, baseY - minG + 1.4);
    const floorH = fp.floorH || 3.4;
    const wallH = fp.floors * floorH;
    const isMill = fp.style === 'mill';
    const isGustavianum = fp.style === 'gustavianum';
    const roofH = isMill ? 4.8 : isGustavianum ? 3.8 : 2.7 + rng() * 1.0;
    const wallD = 0.24;
    const wallMat = mats[fp.material] || mats.plasterCream;

    const bg = new THREE.Group();
    bg.name = fp.id;
    bg.position.set(midU, baseY, midV);

    // Deep granite plinth extending down past lowest sloped corner
    const plinthH = 0.88 + skirtDrop;
    const plinthGeo = new THREE.BoxGeometry(w + 0.14, plinthH, d + 0.14);
    applyWorldUV(plinthGeo, 2.4);
    const plinth = new THREE.Mesh(plinthGeo, mats.granitePlinth);
    plinth.position.y = 0.88 - plinthH * 0.5;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    bg.add(plinth);

    const plinthCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.1, d + 0.22), mats.granitePlinth);
    plinthCap.position.y = 0.9;
    bg.add(plinthCap);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.2, d + 0.2), mats.trimCream);
    belt.position.y = floorH + 0.1;
    bg.add(belt);

    const eaveCorn = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, 0.28, d + 0.36), mats.trimCream);
    eaveCorn.position.y = wallH - 0.12;
    bg.add(eaveCorn);

    const faces = [
      { len: w, dist: d * 0.5 - wallD * 0.5, rotY: 0, dirTag: '+v' },
      { len: w, dist: d * 0.5 - wallD * 0.5, rotY: Math.PI, dirTag: '-v' },
      { len: d, dist: w * 0.5 - wallD * 0.5, rotY: Math.PI / 2, dirTag: '+u' },
      { len: d, dist: w * 0.5 - wallD * 0.5, rotY: -Math.PI / 2, dirTag: '-u' },
    ];

    for (const face of faces) {
      const baySpacing = isMill ? 2.85 : 3.25;
      const bays = Math.max(2, Math.floor((face.len - 1.8) / baySpacing));
      const actualStep = (face.len - 1.4) / bays;
      const openings = [];
      const litFlags = [];
      const ajarFlags = [];
      const isFront = fp.sign && fp.faceDir === face.dirTag;

      for (let f = 0; f < fp.floors; f++) {
        for (let b = 0; b < bays; b++) {
          const ox = 0.7 + b * actualStep + (actualStep - 1.38) * 0.5;
          if (f === 0 && isFront) {
            if (b === Math.floor(bays / 2)) {
              openings.push({ x: ox + 0.1, y: 0.08, w: 1.35, h: 2.5, isDoor: true });
            } else {
              openings.push({ x: ox - 0.18, y: 0.65, w: 1.95, h: 2.1, isShop: true });
            }
          } else {
            openings.push({ x: ox, y: f * floorH + 0.92, w: 1.32, h: 1.92 });
          }
          litFlags.push(rng() < 0.28);
          ajarFlags.push(f > 0 && rng() < 0.14);
        }
      }

      const fw = new THREE.Group();
      fw.add(createPiercedWall(face.len, wallH, wallD, openings, wallMat, 3.8));

      for (let i = 0; i < openings.length; i++) {
        const op = openings[i];
        if (op.isDoor) {
          const door = new THREE.Mesh(new THREE.BoxGeometry(op.w - 0.1, op.h - 0.05, 0.08), mats.woodDoor);
          door.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - 0.22);
          fw.add(door);
        } else if (op.isShop) {
          const gl = new THREE.Mesh(new THREE.PlaneGeometry(op.w - 0.06, op.h - 0.06), glassClear);
          gl.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - 0.24);
          const sill = new THREE.Mesh(new THREE.BoxGeometry(op.w + 0.14, 0.11, wallD + 0.22), mats.granitePlinth);
          sill.position.set(op.x + op.w * 0.5, op.y, 0.05);
          const shopBack = new THREE.Mesh(new THREE.PlaneGeometry(op.w, op.h), shopGlowMat);
          shopBack.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - 0.62);
          const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.08, op.h - 0.06, 0.08), mats.frameDark);
          mullV.position.set(op.x + op.w * 0.5, op.y + op.h * 0.5, wallD * 0.5 - 0.22);
          fw.add(gl, sill, shopBack, mullV);

          if (fp.awningColor !== undefined) {
            const awn = new THREE.Mesh(
              new THREE.BoxGeometry(op.w + 0.24, 0.07, 1.3),
              texLib.makeMat('awningStripe', { repeat: 2 })
            );
            awn.position.set(op.x + op.w * 0.5, op.y + op.h + 0.18, wallD * 0.5 + 0.56);
            awn.rotation.x = 0.36;
            awn.castShadow = true;
            fw.add(awn);
          }
        } else {
          addWindowDetails(fw, op, wallD, rng, litFlags[i], ajarFlags[i], false);
        }
      }

      if (isFront && fp.sign) {
        const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(5.2, face.len * 0.62), 0.72, 0.1), texLib.makeSignMat(fp.sign));
        sign.position.set(face.len * 0.5, floorH + 0.18, wallD * 0.5 + 0.15);
        sign.castShadow = true;
        fw.add(sign);
      }

      for (const ch of fw.children) ch.position.x -= face.len * 0.5;
      fw.rotation.y = face.rotY;
      fw.position.set(Math.sin(face.rotY) * face.dist, 0, Math.cos(face.rotY) * face.dist);
      bg.add(fw);
    }

    if (isMill) {
      // Iconic Upplandsmuseet steep end gables + wooden millrace waterwheel!
      const millShape = new THREE.Shape();
      millShape.moveTo(-w * 0.5 - 0.2, 0);
      millShape.lineTo(w * 0.5 + 0.2, 0);
      millShape.lineTo(0, roofH);
      millShape.closePath();
      const millRoofGeo = new THREE.ExtrudeGeometry(millShape, { depth: d + 0.6, bevelEnabled: false });
      millRoofGeo.translate(0, 0, -(d + 0.6) * 0.5);
      applyWorldUV(millRoofGeo, 3.2);
      const mrMesh = new THREE.Mesh(millRoofGeo, mats.roof);
      mrMesh.position.y = wallH;
      mrMesh.castShadow = true;
      bg.add(mrMesh);

      // End brick/plaster triangular gables & circular mill oculus windows
      for (const endZ of [-d * 0.5, d * 0.5]) {
        const tg = new THREE.Mesh(new THREE.ExtrudeGeometry(millShape, { depth: 0.28, bevelEnabled: false }), wallMat);
        tg.position.set(0, wallH, endZ - 0.14);
        const oc = new THREE.Mesh(new THREE.CircleGeometry(0.75, 14), glassReflective);
        oc.position.set(0, wallH + 1.8, endZ + (endZ > 0 ? 0.16 : -0.16));
        if (endZ < 0) oc.rotation.y = Math.PI;
        bg.add(tg, oc);
      }

      // Rustic cartoon waterwheel dipping into western millrace (u = -15.3)
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(-w * 0.5 - 0.35, -0.5, 1.5);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.14, 7, 16), mats.woodBeam);
      rim.rotation.y = Math.PI / 2;
      wheelGroup.add(rim);
      for (let s = 0; s < 6; s++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.4, 0.12), mats.woodBeam);
        sp.rotation.x = (s / 6) * Math.PI;
        wheelGroup.add(sp);
      }
      bg.add(wheelGroup);
    } else {
      const { geo: roofGeo, W: rW, D: rD, rz, swap } = createHippedRoofGeo(w, d, roofH, 0.44);
      const roofMesh = new THREE.Mesh(roofGeo, mats.roof);
      roofMesh.position.y = wallH;
      roofMesh.castShadow = true;
      bg.add(roofMesh);

      const roofExtras = new THREE.Group();
      if (swap) roofExtras.rotation.y = Math.PI / 2;
      roofExtras.position.y = wallH;

      const slopeAngle = Math.atan2(roofH, rW * 0.5);
      const dormerCount = Math.max(1, Math.floor((rD - 5) / 7.5));
      for (const side of [-1, 1]) {
        for (let di = 0; di < dormerCount; di++) {
          const dz = dormerCount === 1 ? 0 : (-0.5 + di / (dormerCount - 1)) * Math.max(3.0, rz * 1.6);
          const dx = side * (rW * 0.25);
          const dy = rW * 0.25 * Math.tan(slopeAngle) + 0.32;
          const dorm = new THREE.Group();
          dorm.position.set(dx, dy, dz);
          const dBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.25), mats.roof);
          dBody.position.y = 0.25;
          const dWin = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.7), glassReflective);
          dWin.position.set(side * 0.78, 0.58, 0);
          dWin.rotation.y = side * (Math.PI / 2);
          dorm.add(dBody, dWin);
          roofExtras.add(dorm);
        }
      }

      if (isGustavianum) {
        // Signature octagonal cupola & globe dome atop Gustavianum (anatomical theatre)!
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 3.6, 8), mats.trimCream);
        drum.position.y = roofH + 1.1;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(3.1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), mats.roof);
        dome.position.y = roofH + 2.8;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4.2, 6), mats.roof);
        spire.position.y = roofH + 6.4;
        roofExtras.add(drum, dome, spire);
      }

      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.75, 0.85), mats.brickRed);
      ch.position.set(rW * 0.12, roofH * 0.65 + 0.55, 0);
      roofExtras.add(ch);
      bg.add(roofExtras);
    }

    addDownspout(fp.minU - 0.06, fp.minV + 0.3, baseY + wallH, baseY - skirtDrop + 0.9);
    addDownspout(fp.maxU + 0.06, fp.maxV - 0.3, baseY + wallH, baseY - skirtDrop + 0.9);

    group.add(bg);
    batchGroupByMaterial(bg);
  }

  BUILDING_FOOTPRINTS.forEach((fp, idx) => buildStandardOrHeroBlock(fp, 2200 + idx * 71));

  if (downspoutMatrices.length > 0) {
    const pipeInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 7), mats.roof, downspoutMatrices.length);
    pipeInst.castShadow = true;
    downspoutMatrices.forEach((m, i) => pipeInst.setMatrixAt(i, m));
    group.add(pipeInst);

    const brInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.07, 0.18), mats.frameIron, bracketMatrices.length);
    bracketMatrices.forEach((m, i) => brInst.setMatrixAt(i, m));
    group.add(brInst);
  }

  // =========================================================================
  // 3. UPPSALA DOMKYRKA ON DOMBERGET (DOMKYRKOPLAN +8.50 m, True West->East!)
  // =========================================================================
  {
    const cath = new THREE.Group();
    cath.name = 'uppsala_domkyrka';
    cath.position.set(CATHEDRAL_POS_UV.u, CATHEDRAL_POS_UV.y - 0.25, CATHEDRAL_POS_UV.v);
    // Align true West -> East (+X world East, -X world West) regardless of RIVER_ANGLE!
    cath.rotation.y = -RIVER_ANGLE;
    cath.scale.setScalar(0.76);

    const brickC = mats.brickCathedral;
    const copperRoof = mats.roof;

    // Granite cathedral base plinth + Nave
    const basePad = new THREE.Mesh(new THREE.BoxGeometry(72, 1.6, 26), mats.granitePlinth);
    basePad.position.set(17, 0.6, 0);
    cath.add(basePad);

    const nave = new THREE.Mesh(new THREE.BoxGeometry(62, 34, 21), brickC);
    applyWorldUV(nave.geometry, 6);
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

    // Side aisles & bold flying buttresses ("strävpelare")
    for (const side of [-1, 1]) {
      const aisle = new THREE.Mesh(new THREE.BoxGeometry(58, 19, 6.2), brickC);
      aisle.position.set(17, 9.5, side * 13.5);
      cath.add(aisle);

      const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(58.5, 0.7, 7.6), copperRoof);
      aisleRoof.position.set(17, 20.1, side * 13.5);
      aisleRoof.rotation.x = side * 0.34;
      cath.add(aisleRoof);

      for (let bx = -10; bx <= 44; bx += 7.5) {
        if (Math.abs(bx - 22) < 6.5) continue;
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.1, 26, 2.9), brickC);
        pier.position.set(bx, 13, side * 16.8);
        const pierPin = new THREE.Mesh(new THREE.ConeGeometry(1.15, 7.8, 4), copperRoof);
        pierPin.rotation.y = Math.PI / 4;
        pierPin.position.set(bx, 29.6, side * 16.8);
        const flyer = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.9, 7.2), brickC);
        flyer.position.set(bx, 26.8, side * 13.4);
        flyer.rotation.x = -side * 0.44;
        cath.add(pier, pierPin, flyer);
      }
    }

    // 5-sided East choir apse overlooking Gillbergska & Fyristorg!
    const apse = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.8, 33, 6), brickC);
    apse.position.set(48, 16.5, 0);
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(12.2, 16, 6), copperRoof);
    apseRoof.position.set(48, 41, 0);
    cath.add(apse, apseRoof);

    // North & South Transepts + gothic rose windows
    const transept = new THREE.Mesh(new THREE.BoxGeometry(16, 33, 45), brickC);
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

    for (const tzSide of [-1, 1]) {
      const roseRing = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.58, 8, 18), brickC);
      roseRing.position.set(22, 24.5, tzSide * 22.6);
      const roseBack = new THREE.Mesh(new THREE.CircleGeometry(4.0, 18), mats.frameIron);
      roseBack.position.set(22, 24.5, tzSide * 22.52);
      if (tzSide < 0) roseBack.rotation.y = Math.PI;
      cath.add(roseRing, roseBack);
    }

    // Central crossing fleche spire ("takryttare")
    const flecheBase = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 12, 8), copperRoof);
    flecheBase.position.set(22, 46, 0);
    const fleche = new THREE.Mesh(new THREE.ConeGeometry(2.7, 32, 8), copperRoof);
    fleche.position.set(22, 68, 0);
    cath.add(flecheBase, fleche);

    // Iconic Twin Western Brick Towers & 118 m Spires crowning Domberget!
    for (const tz of [-9.8, 9.8]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(12.2, 62, 12.2), brickC);
      tower.position.set(-14, 31, tz);
      tower.castShadow = true;
      cath.add(tower);

      for (const cx of [-5.8, 5.8]) {
        for (const cz of [-5.8, 5.8]) {
          const cb = new THREE.Mesh(new THREE.BoxGeometry(2.2, 59, 2.2), brickC);
          cb.position.set(-14 + cx, 29.5, tz + cz);
          cath.add(cb);
        }
      }

      for (const off of [-2.4, 2.4]) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.55, 21, 1.9), mats.frameIron);
        slit.position.set(-7.8, 43, tz + off);
        const slitS = new THREE.Mesh(new THREE.BoxGeometry(1.9, 21, 0.55), mats.frameIron);
        slitS.position.set(-14 + off, 43, tz + 6.1);
        cath.add(slit, slitS);
      }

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
          const fin = new THREE.Mesh(new THREE.ConeGeometry(1.2, 13, 6), copperRoof);
          fin.position.set(-14 + pu, 73.5, tz + pv);
          cath.add(finBase, fin);
        }
      }

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 5.4, 12, 8), copperRoof);
      collar.position.set(-14, 68, tz);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(4.9, 44, 8), copperRoof);
      spire.position.set(-14, 96, tz);
      spire.castShadow = true;
      const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 5.0, 6), copperRoof);
      crossV.position.set(-14, 118.5, tz);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 0.42), copperRoof);
      crossH.position.set(-14, 119.3, tz);
      cath.add(collar, spire, crossV, crossH);
    }

    group.add(cath);
    batchGroupByMaterial(cath);
  }

  // Pack static opaque building meshes sharing material/shadow flags into BatchedMeshes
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

  const accentLights = [];
  urbanGroup.add(group);

  function syncSettings(s) {
    warmRoomMat.emissiveIntensity = 0.72 * s.windowGlow;
    lanternGlowMat.emissiveIntensity = 0.48 * s.windowGlow;
    shopGlowMat.emissiveIntensity = 1.05 * s.windowGlow;
    const mul = s.lampIntensity || 1;
    for (const pt of accentLights) {
      pt.intensity = 2.4 * mul;
    }
  }

  return { group, syncSettings };
}
