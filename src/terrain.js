import * as THREE from 'three/webgpu';
import {
  COPING_Y,
  EAST_STAIR,
  GUTTER_Y,
  QUAY_COPING_W,
  QUAY_HALF_W,
  RIVERBED_Y,
  SALUHALL_TERRACE,
  SIDEWALK_Y,
  SIDEWALK_ZONES,
  TERRACE_Y,
  WEST_STAIR,
  groundHeightUV,
} from './world.js';
import { createRng } from './textures.js';

// Helper to create a ground plane with consistent world-space UV scale
function makeGroundSlab(minU, maxU, minV, maxV, y, mat, tileMeters = 3.2) {
  const w = maxU - minU;
  const d = maxV - minV;
  const geo = new THREE.PlaneGeometry(w, d, 1, 1);
  geo.rotateX(-Math.PI / 2);

  // Rewrite UVs to match world meters so adjacent slabs tile seamlessly
  const uv = geo.attributes.uv;
  const pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const wu = pos.getX(i) + (minU + maxU) * 0.5;
    const wv = pos.getZ(i) + (minV + maxV) * 0.5;
    uv.setXY(i, wu / tileMeters, wv / tileMeters);
  }
  uv.needsUpdate = true;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((minU + maxU) * 0.5, y, (minV + maxV) * 0.5);
  mesh.receiveShadow = true;
  return mesh;
}

function makeBoxUV(w, h, d, mat, tileMeters = 3.0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, x / tileMeters, z / tileMeters);
    } else if (nx > 0.5) {
      uv.setXY(i, z / tileMeters, y / tileMeters);
    } else {
      uv.setXY(i, x / tileMeters, y / tileMeters);
    }
  }
  uv.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildTerrain(urbanGroup, texLib, settings) {
  const group = new THREE.Group();
  group.name = 'terrain';

  const cobbleMat = texLib.makeMat('cobblestone', { repeat: 1 });
  const pavingMat = texLib.makeMat('pavingStone', { repeat: 1 });
  const quayMat = texLib.makeMat('graniteQuay', { repeat: 1 });
  const quayWetMat = texLib.makeMat('graniteQuayWet', { repeat: 1, roughness: 0.42 });
  const woodDeckMat = texLib.makeMat('woodWeathered', { repeat: 1 });
  const ironMat = texLib.makeMat('castIron', { repeat: 1 });

  // --- 1. Base Cobblestone Ground (split cleanly around East and West stair cutouts) ---
  const slabs = [
    // East bank
    [EAST_STAIR.maxU, 74, -74, 74],
    [QUAY_HALF_W, EAST_STAIR.maxU, -74, EAST_STAIR.landingMinV],
    [QUAY_HALF_W, EAST_STAIR.maxU, EAST_STAIR.topV, 74],
    // West bank
    [-74, WEST_STAIR.minU, -74, 74],
    [WEST_STAIR.minU, -QUAY_HALF_W, -74, WEST_STAIR.topV],
    [WEST_STAIR.minU, -QUAY_HALF_W, WEST_STAIR.landingMaxV, 74],
  ];
  for (const [u0, u1, v0, v1] of slabs) {
    group.add(makeGroundSlab(u0, u1, v0, v1, 0.0, cobbleMat, 1.9));
  }

  // Outer distant landscape skirt (560 m radius) + gentle Uppland horizon hills
  const farGroundMat = texLib.makeMat('fabric', { repeat: 1, color: 0x2e3b28, roughness: 0.95 });
  group.add(makeGroundSlab(-560, -74, -560, 560, -0.02, farGroundMat, 14));
  group.add(makeGroundSlab(74, 560, -560, 560, -0.02, farGroundMat, 14));
  group.add(makeGroundSlab(-74, -QUAY_HALF_W, -560, -74, -0.02, farGroundMat, 14));
  group.add(makeGroundSlab(QUAY_HALF_W, 74, -560, -74, -0.02, farGroundMat, 14));
  group.add(makeGroundSlab(-74, -QUAY_HALF_W, 74, 560, -0.02, farGroundMat, 14));
  group.add(makeGroundSlab(QUAY_HALF_W, 74, 74, 560, -0.02, farGroundMat, 14));

  const hillGeo = new THREE.RingGeometry(315, 560, 64, 4);
  hillGeo.rotateX(-Math.PI / 2);
  const hPos = hillGeo.attributes.position;
  const hUv = hillGeo.attributes.uv;
  for (let i = 0; i < hPos.count; i++) {
    const hx = hPos.getX(i);
    const hz = hPos.getZ(i);
    const r = Math.hypot(hx, hz);
    const t = Math.max(0, Math.min(1, (r - 315) / 245));
    const riverDip = Math.min(1, Math.max(0.15, Math.abs(hx) / 36));
    const ridge = (Math.sin(hx * 0.021) * Math.cos(hz * 0.017) * 0.45 + 0.75) * t * t * 11.5 * riverDip;
    hPos.setY(i, -0.15 + ridge);
    hUv.setXY(i, hx / 16, hz / 16);
  }
  hillGeo.computeVertexNormals();
  const hillMesh = new THREE.Mesh(hillGeo, farGroundMat);
  hillMesh.receiveShadow = true;
  group.add(hillMesh);

  // Outer ring (120-345 m) of ~120 Uppsala silhouette blocks with pitched roofs and glowing window specks
  const distRng = createRng(6240);
  const distFacadeMat = texLib.makeMat('distantFacade', {
    repeat: 1,
    emissive: 0xffffff,
    emissiveIntensity: 0.95 * (settings.windowGlow ?? 1),
    roughness: 0.9,
  });
  const distRoofMat = texLib.makeMat('sheetMetalRoof', { repeat: 2 });

  const distPlacements = [];
  for (let i = 0; i < 126; i++) {
    const ang = (i / 126) * Math.PI * 2 + (distRng() - 0.5) * 0.08;
    const rad = 112 + distRng() * 225;
    const bu = Math.cos(ang) * rad;
    const bv = Math.sin(ang) * rad;
    // Keep river channel clear (|u| > 16) and clear foreground around Domkyrkan base itself
    if (Math.abs(bu) < 17) continue;
    if (Math.hypot(bu - -146, bv - -128) < 42) continue;
    // Also keep close NW foreground clear so Domkyrkan stands grandly above 2-3 storey roofs
    const nearCathedralView = bu < -48 && bu > -120 && bv < -40 && bv > -115;
    const bw = 12 + distRng() * 14;
    const bd = 14 + distRng() * 18;
    const bh = nearCathedralView ? 7.5 + distRng() * 3.5 : 8.5 + distRng() * 6.5;
    const ry = Math.round(distRng() * 4) * (Math.PI / 2) + (distRng() - 0.5) * 0.14;
    distPlacements.push({ bu, bv, bw, bh, bd, ry });
  }

  const distBodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const distRoofShape = new THREE.Shape();
  distRoofShape.moveTo(-0.54, 0);
  distRoofShape.lineTo(0.54, 0);
  distRoofShape.lineTo(0, 1.0);
  distRoofShape.closePath();
  const distRoofGeo = new THREE.ExtrudeGeometry(distRoofShape, { depth: 1.06, bevelEnabled: false });
  distRoofGeo.translate(0, 0, -0.53);

  const distBodyInst = new THREE.InstancedMesh(distBodyGeo, distFacadeMat, distPlacements.length);
  const distRoofInst = new THREE.InstancedMesh(distRoofGeo, distRoofMat, distPlacements.length);
  const distTints = [0xc9ae7e, 0xb8846c, 0xcbc0aa, 0x995d4c, 0xbfa87d, 0xa89b89];
  const dm = new THREE.Matrix4();
  const dq = new THREE.Quaternion();
  const dUp = new THREE.Vector3(0, 1, 0);

  distPlacements.forEach((dp, i) => {
    dq.setFromAxisAngle(dUp, dp.ry);
    dm.compose(new THREE.Vector3(dp.bu, dp.bh * 0.5 - 0.1, dp.bv), dq, new THREE.Vector3(dp.bw, dp.bh, dp.bd));
    distBodyInst.setMatrixAt(i, dm);
    distBodyInst.setColorAt(i, new THREE.Color(distTints[i % distTints.length]));

    const roofH = 2.4 + (i % 3) * 0.6;
    dm.compose(new THREE.Vector3(dp.bu, dp.bh - 0.1, dp.bv), dq, new THREE.Vector3(dp.bw, roofH, dp.bd));
    distRoofInst.setMatrixAt(i, dm);
  });
  if (distBodyInst.instanceColor) distBodyInst.instanceColor.needsUpdate = true;
  group.add(distBodyInst, distRoofInst);

  // Dense 360-degree summer horizon tree curtain (280 trees at r = 82..340 m)
  const treeCanopyBgMat = texLib.makeMat('lindenCluster', {
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    color: 0x355828,
  });
  const bgBarkMat = texLib.makeMat('bark', { repeat: 1 });
  const bgTreeCenters = [];
  const bgRng = createRng(9911);
  for (let i = 0; i < 180; i++) {
    const ang = (i / 180) * Math.PI * 2 + (bgRng() - 0.5) * 0.06;
    const rad = 84 + bgRng() * 255;
    const tu = Math.cos(ang) * rad;
    const tv = Math.sin(ang) * rad;
    if (Math.abs(tu) < 13.5) continue;
    if (Math.hypot(tu - -146, tv - -128) < 38) continue;
    bgTreeCenters.push([tu, tv, 0.95 + bgRng() * 0.55]);
  }
  // Additional dense riverside parkland lining both banks North & South
  for (let i = 0; i < 84; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tv = i < 54 ? -72 - bgRng() * 220 : 72 + bgRng() * 190;
    const tu = side * (13.6 + bgRng() * 38);
    bgTreeCenters.push([tu, tv, 0.95 + bgRng() * 0.5]);
  }
  // Far northern & southern river bend tree closure
  for (let i = 0; i < 22; i++) {
    bgTreeCenters.push([-32 + i * 3.1, -295 - bgRng() * 35, 1.15 + bgRng() * 0.45]);
    bgTreeCenters.push([-28 + i * 2.7, 290 + bgRng() * 35, 1.15 + bgRng() * 0.45]);
  }

  const bgTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.4, 6);
  const bgTrunkInst = new THREE.InstancedMesh(bgTrunkGeo, bgBarkMat, bgTreeCenters.length);
  const cardsPerBgTree = 10;
  const bgCardGeo = new THREE.PlaneGeometry(2.2, 2.2);
  const bgTreeInst = new THREE.InstancedMesh(bgCardGeo, treeCanopyBgMat, bgTreeCenters.length * cardsPerBgTree);
  const bgQ = new THREE.Quaternion();
  const bgE = new THREE.Euler();
  const bgM = new THREE.Matrix4();

  let bgCardIdx = 0;
  bgTreeCenters.forEach(([tu, tv, sc], i) => {
    bgTrunkInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(tu, 2.1 * sc, tv));
    for (let c = 0; c < cardsPerBgTree; c++) {
      const ang = (c / cardsPerBgTree) * Math.PI * 2 + bgRng() * 0.5;
      const rad = (0.35 + bgRng() * 1.45) * sc;
      const cx = tu + Math.cos(ang) * rad;
      const cz = tv + Math.sin(ang) * rad;
      const cy = (3.6 + bgRng() * 2.8) * sc;
      bgE.set((bgRng() - 0.5) * 0.55, bgRng() * Math.PI, (bgRng() - 0.5) * 0.55);
      bgQ.setFromEuler(bgE);
      const cs = (0.9 + bgRng() * 0.5) * sc;
      bgM.compose(new THREE.Vector3(cx, cy, cz), bgQ, new THREE.Vector3(cs, cs, cs));
      bgTreeInst.setMatrixAt(bgCardIdx++, bgM);
    }
  });
  group.add(bgTrunkInst, bgTreeInst);

  // Riverbed
  group.add(makeGroundSlab(-QUAY_HALF_W - 0.8, QUAY_HALF_W + 0.8, -560, 560, RIVERBED_Y, quayWetMat, 4.0));

  // --- 2. Granite Quay Walls & Coping Stones ---
  const wallH = -RIVERBED_Y;
  const wallMidY = RIVERBED_Y * 0.5;
  const wallSegments = [
    // East quay wall split at stair recess [-23, -14.5], continuing smoothly out to horizon (+/-560m)
    { u: QUAY_HALF_W + 0.25, v0: -560, v1: EAST_STAIR.landingMinV },
    { u: QUAY_HALF_W + 0.25, v0: EAST_STAIR.topV, v1: 560 },
    // West quay wall split at stair recess [15, 23.5], continuing smoothly out to horizon (+/-560m)
    { u: -(QUAY_HALF_W + 0.25), v0: -560, v1: WEST_STAIR.topV },
    { u: -(QUAY_HALF_W + 0.25), v0: WEST_STAIR.landingMaxV, v1: 560 },
  ];

  for (const ws of wallSegments) {
    const len = ws.v1 - ws.v0;
    const wall = makeBoxUV(0.5, wallH, len, quayWetMat, 3.8);
    wall.position.set(ws.u, wallMidY, (ws.v0 + ws.v1) * 0.5);
    group.add(wall);

    // Granite coping stone strip (leaving opening at Dombron v in [-6.5, 6.5])
    const addCoping = (c0, c1) => {
      if (c1 <= c0) return;
      const cop = makeBoxUV(QUAY_COPING_W + 0.08, 0.14, c1 - c0, quayMat, 2.2);
      cop.position.set(
        Math.sign(ws.u) * (QUAY_HALF_W + QUAY_COPING_W * 0.5 - 0.02),
        COPING_Y - 0.07,
        (c0 + c1) * 0.5
      );
      group.add(cop);
    };
    if (ws.v1 <= -6.5 || ws.v0 >= 6.5) {
      addCoping(ws.v0, ws.v1);
    } else {
      addCoping(ws.v0, -6.5);
      addCoping(6.5, ws.v1);
    }
  }

  // --- 3. East & West Granite Quay Stairs + Landings ---
  function buildStairRecess(stair, isEast) {
    const w = stair.maxU - stair.minU;
    const midU = (stair.minU + stair.maxU) * 0.5;
    const vStart = isEast ? stair.landingMinV : stair.topV;
    const vEnd = isEast ? stair.topV : stair.landingMaxV;
    const totalLen = vEnd - vStart;

    // Outer backing wall & cheek walls
    const backWallU = isEast ? stair.maxU + 0.18 : stair.minU - 0.18;
    const backWall = makeBoxUV(0.36, -RIVERBED_Y + 0.15, totalLen + 0.4, quayMat, 3.0);
    backWall.position.set(backWallU, wallMidY + 0.05, (vStart + vEnd) * 0.5);
    group.add(backWall);

    const endV = isEast ? stair.landingMinV - 0.18 : stair.landingMaxV + 0.18;
    const endWall = makeBoxUV(w + 0.4, -RIVERBED_Y + 0.15, 0.36, quayMat, 3.0);
    endWall.position.set(midU, wallMidY + 0.05, endV);
    group.add(endWall);

    // Lower stone landing platform
    const lV0 = isEast ? stair.landingMinV : stair.bottomV;
    const lV1 = isEast ? stair.bottomV : stair.landingMaxV;
    const lH = stair.landingY - RIVERBED_Y;
    const landing = makeBoxUV(w + 0.1, lH, lV1 - lV0, quayWetMat, 2.5);
    landing.position.set(midU, RIVERBED_Y + lH * 0.5, (lV0 + lV1) * 0.5);
    group.add(landing);

    // 12 dressed granite steps
    const steps = 12;
    const stepLen = Math.abs(stair.topV - stair.bottomV) / steps;
    for (let i = 0; i < steps; i++) {
      const t = (i + 1) / steps;
      const topY = t * stair.landingY;
      const stepH = topY - RIVERBED_Y;
      const sV = isEast
        ? stair.topV - (i + 0.5) * stepLen
        : stair.topV + (i + 0.5) * stepLen;
      const stepMesh = makeBoxUV(w + 0.04, stepH, stepLen + 0.03, quayMat, 2.0);
      stepMesh.position.set(midU, RIVERBED_Y + stepH * 0.5, sV);
      group.add(stepMesh);
    }
  }

  buildStairRecess(EAST_STAIR, true);
  buildStairRecess(WEST_STAIR, false);

  // --- 4. Raised Granite Sidewalks & Beveled Curbs ---
  for (const sz of SIDEWALK_ZONES) {
    const sw = sz.maxU - sz.minU;
    const sd = sz.maxV - sz.minV;
    const slab = makeBoxUV(sw, SIDEWALK_Y + 0.04, sd, pavingMat, 2.4);
    slab.position.set((sz.minU + sz.maxU) * 0.5, (SIDEWALK_Y - 0.04) * 0.5, (sz.minV + sz.maxV) * 0.5);
    group.add(slab);
  }

  // Sunken street gutters along major curbs
  const gutterMat = texLib.makeMat('cobblestone', { repeat: 1, color: 0x8e8c86 });
  group.add(makeGroundSlab(18.7, 19.22, 8.5, 50.0, GUTTER_Y, gutterMat, 2.2));
  group.add(makeGroundSlab(-19.82, -19.3, -64.0, -7.8, GUTTER_Y, gutterMat, 2.2));
  group.add(makeGroundSlab(-19.82, -19.3, 7.8, 64.0, GUTTER_Y, gutterMat, 2.2));

  // --- 5. Saluhallen Timber River Terrace ---
  const tW = SALUHALL_TERRACE.maxU - SALUHALL_TERRACE.minU;
  const tD = SALUHALL_TERRACE.maxV - SALUHALL_TERRACE.minV;
  const tMidU = (SALUHALL_TERRACE.minU + SALUHALL_TERRACE.maxU) * 0.5;
  const tMidV = (SALUHALL_TERRACE.minV + SALUHALL_TERRACE.maxV) * 0.5;
  const terraceDeck = makeBoxUV(tW, TERRACE_Y + 0.02, tD, woodDeckMat, 2.6);
  terraceDeck.position.set(tMidU, TERRACE_Y * 0.5 - 0.01, tMidV);
  group.add(terraceDeck);

  // Low timber & planter border along terrace west edge (leaving N and S walk openings)
  const terraceRail = makeBoxUV(0.28, 0.72, 20.6, woodDeckMat, 2.0);
  terraceRail.position.set(SALUHALL_TERRACE.minU + 0.14, TERRACE_Y + 0.36, 24.6);
  group.add(terraceRail);

  // --- 6. Classic Black Wrought-Iron Quay Railings (InstancedMesh) ---
  const railSpans = [
    // East bank
    { u0: 11.2, v0: -68, u1: 11.2, v1: -23.0 },
    { u0: 11.2, v0: -14.5, u1: 11.2, v1: -6.5 },
    { u0: 11.2, v0: 6.5, u1: 11.2, v1: 68 },
    // East stair perimeter guards
    { u0: 11.2, v0: -23.0, u1: 13.85, v1: -23.0 },
    { u0: 13.85, v0: -23.0, u1: 13.85, v1: -14.5 },
    // West bank
    { u0: -11.2, v0: -68, u1: -11.2, v1: -6.5 },
    { u0: -11.2, v0: 6.5, u1: -11.2, v1: 15.0 },
    { u0: -11.2, v0: 23.5, u1: -11.2, v1: 68 },
    // West stair perimeter guards
    { u0: -11.2, v0: 23.5, u1: -13.85, v1: 23.5 },
    { u0: -13.85, v0: 23.5, u1: -13.85, v1: 15.0 },
  ];

  // Collect transforms for pickets, finials, posts, and horizontal bars
  const picketMats = [];
  const postMats = [];
  const barMats = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();

  for (const span of railSpans) {
    const du = span.u1 - span.u0;
    const dv = span.v1 - span.v0;
    const len = Math.hypot(du, dv);
    const angle = Math.atan2(du, dv);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);

    // Determine Y along span (sloping only if needed; here stair perimeter on street/landing is level!)
    const baseY =
      Math.abs(span.v0 - -23.0) < 0.1 && Math.abs(span.v1 - -23.0) < 0.1
        ? EAST_STAIR.landingY
        : Math.abs(span.v0 - 23.5) < 0.1 && Math.abs(span.v1 - 23.5) < 0.1
          ? WEST_STAIR.landingY
          : COPING_Y;

    // Posts every 2.8m
    const numPosts = Math.max(2, Math.round(len / 2.8) + 1);
    for (let i = 0; i < numPosts; i++) {
      const t = i / (numPosts - 1);
      posV.set(span.u0 + du * t, baseY + 0.56, span.v0 + dv * t);
      scaleV.set(1, 1, 1);
      m4.compose(posV, q, scaleV);
      postMats.push(m4.clone());
    }

    // Pickets every 0.22m
    const numPickets = Math.max(2, Math.floor(len / 0.22));
    for (let i = 1; i < numPickets; i++) {
      const t = i / numPickets;
      posV.set(span.u0 + du * t, baseY + 0.52, span.v0 + dv * t);
      scaleV.set(1, 1, 1);
      m4.compose(posV, q, scaleV);
      picketMats.push(m4.clone());
    }

    // Top + bottom horizontal bars
    for (const barY of [0.16, 0.94, 1.03]) {
      posV.set((span.u0 + span.u1) * 0.5, baseY + barY, (span.v0 + span.v1) * 0.5);
      scaleV.set(barY > 1.0 ? 1.5 : 1.0, barY > 1.0 ? 1.4 : 1.0, len);
      m4.compose(posV, q, scaleV);
      barMats.push(m4.clone());
    }
  }

  const picketGeo = new THREE.BoxGeometry(0.024, 0.96, 0.024);
  const picketInst = new THREE.InstancedMesh(picketGeo, ironMat, picketMats.length);
  picketInst.castShadow = true;
  picketInst.receiveShadow = true;
  picketMats.forEach((m, i) => picketInst.setMatrixAt(i, m));
  group.add(picketInst);

  const finialGeo = new THREE.ConeGeometry(0.024, 0.09, 4);
  const finialInst = new THREE.InstancedMesh(finialGeo, ironMat, picketMats.length);
  const finialOffset = new THREE.Matrix4().makeTranslation(0, 0.52, 0);
  picketMats.forEach((m, i) => finialInst.setMatrixAt(i, m.clone().multiply(finialOffset)));
  group.add(finialInst);

  const postGeo = new THREE.BoxGeometry(0.075, 1.12, 0.075);
  const postInst = new THREE.InstancedMesh(postGeo, ironMat, postMats.length);
  postInst.castShadow = true;
  postInst.receiveShadow = true;
  postMats.forEach((m, i) => postInst.setMatrixAt(i, m));
  group.add(postInst);

  const ballGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const ballInst = new THREE.InstancedMesh(ballGeo, ironMat, postMats.length);
  const ballOffset = new THREE.Matrix4().makeTranslation(0, 0.6, 0);
  postMats.forEach((m, i) => ballInst.setMatrixAt(i, m.clone().multiply(ballOffset)));
  group.add(ballInst);

  const barGeo = new THREE.BoxGeometry(0.036, 0.03, 1.0);
  const barInst = new THREE.InstancedMesh(barGeo, ironMat, barMats.length);
  barInst.castShadow = true;
  barMats.forEach((m, i) => barInst.setMatrixAt(i, m));
  group.add(barInst);

  // --- 7. Iron Mooring Rings along both granite quays ---
  const ringMats = [];
  const plateMats = [];
  for (let v = -56; v <= 56; v += 9.5) {
    if (Math.abs(v) < 7.5) continue;
    for (const side of [-1, 1]) {
      if (side === 1 && v >= -23.5 && v <= -14.0) continue;
      if (side === -1 && v >= 14.5 && v <= 24.0) continue;
      const ru = side * (QUAY_HALF_W - 0.04);
      const ry = -1.45;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), side > 0 ? -Math.PI / 2 : Math.PI / 2);
      posV.set(ru, ry, v);
      scaleV.set(1, 1, 1);
      m4.compose(posV, q, scaleV);
      plateMats.push(m4.clone());

      posV.set(ru - side * 0.06, ry - 0.09, v);
      const rq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.15));
      m4.compose(posV, rq, scaleV);
      ringMats.push(m4.clone());
    }
  }
  const plateInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), ironMat, plateMats.length);
  plateMats.forEach((m, i) => plateInst.setMatrixAt(i, m));
  group.add(plateInst);

  const ringInst = new THREE.InstancedMesh(new THREE.TorusGeometry(0.11, 0.022, 8, 16), ironMat, ringMats.length);
  ringMats.forEach((m, i) => ringInst.setMatrixAt(i, m));
  group.add(ringInst);

  // --- 8. Cast-iron Storm Drains (gatubrunnar) & Manholes ---
  const grateMats = [];
  for (let v = -52; v <= 52; v += 14) {
    if (Math.abs(v) < 8) continue;
    grateMats.push(new THREE.Matrix4().makeTranslation(18.96, GUTTER_Y + 0.008, v));
    grateMats.push(new THREE.Matrix4().makeTranslation(-19.56, GUTTER_Y + 0.008, v));
  }
  const grateInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.02, 0.56), ironMat, grateMats.length);
  grateMats.forEach((m, i) => grateInst.setMatrixAt(i, m));
  group.add(grateInst);

  const manholePts = [
    [16.0, -24],
    [16.2, 18],
    [25.5, -18],
    [34.0, -12],
    [-16.2, -18],
    [-16.0, 26],
  ];
  const mhInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 16), ironMat, manholePts.length);
  manholePts.forEach(([mu, mv], i) => {
    mhInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(mu, 0.005, mv));
  });
  group.add(mhInst);

  // --- 9. Subtle High-Summer Grass Tufts & Wildflowers along Quay Joints, Tree Bases & Bridge Abutments ---
  const grassMat = texLib.makeMat('grassTuft', {
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    normalScale: 0.4,
  });
  const flowerMat = texLib.makeMat('summerFlowers', {
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    normalScale: 0.4,
  });

  const rng = createRng(4419);
  const tuftGeo = new THREE.PlaneGeometry(0.45, 0.36);
  tuftGeo.translate(0, 0.17, 0);

  const grassCount = Math.round(280 * (settings.clutterDensity || 1));
  const flowerCount = Math.round(70 * (settings.clutterDensity || 1));

  // Tree bases & Dombron abutment joints where small summer grass/weeds gather naturally
  const treeBaseCoords = [
    [13.0, -44.0], [13.0, -31.0], [13.0, -9.5], [13.0, 9.2], [13.0, 41.5], [13.0, 55.0],
    [24.5, -33.5], [45.0, -33.5], [46.5, -5.0],
    [-13.1, -38.0], [-13.1, -13.0], [-13.1, 11.2], [-13.1, 35.0],
  ];
  const abutmentJoints = [
    [11.6, -6.7], [11.6, 6.7], [14.3, -6.5], [14.3, 6.5],
    [-11.6, -6.7], [-11.6, 6.7], [-14.3, -6.5], [-14.3, 6.5],
  ];

  function buildTuftInstanced(count, mat, seedOffset, includeBases = false) {
    const inst = new THREE.InstancedMesh(tuftGeo, mat, (count + 110) * 2);
    inst.receiveShadow = true;
    const r = createRng(seedOffset);
    let idx = 0;

    const placeCrossed = (tu, tv, yBase, sc) => {
      const ry = r() * Math.PI;
      for (let c = 0; c < 2; c++) {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry + c * (Math.PI / 2));
        posV.set(tu, yBase, tv);
        scaleV.set(sc, sc, sc);
        m4.compose(posV, q, scaleV);
        inst.setMatrixAt(idx++, m4);
      }
    };

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const v = (r() - 0.5) * 116;
      if (Math.abs(v) < 7.5) {
        const su = 19.3 + r() * 0.2;
        const sv = 10 + r() * 38;
        placeCrossed(su, sv, groundHeightUV(su, sv) - 0.01, 0.55 + r() * 0.5);
        continue;
      }
      const u = side * (QUAY_HALF_W + 0.56 + r() * 0.18);
      placeCrossed(u, v, groundHeightUV(u, v) - 0.02, 0.55 + r() * 0.6);
    }

    if (includeBases) {
      // Around all 13 tree grates
      for (const [tu, tv] of treeBaseCoords) {
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2 + r() * 0.5;
          const pu = tu + Math.cos(ang) * (0.76 + r() * 0.14);
          const pv = tv + Math.sin(ang) * (0.76 + r() * 0.14);
          placeCrossed(pu, pv, groundHeightUV(pu, pv) - 0.01, 0.55 + r() * 0.45);
        }
      }
      // At Dombron abutment corners
      for (const [au, av] of abutmentJoints) {
        for (let k = 0; k < 4; k++) {
          const pu = au + (r() - 0.5) * 0.55;
          const pv = av + (r() - 0.5) * 0.55;
          placeCrossed(pu, pv, groundHeightUV(pu, pv) - 0.01, 0.6 + r() * 0.45);
        }
      }
    }

    inst.count = idx;
    inst.instanceMatrix.needsUpdate = true;
    return inst;
  }

  group.add(buildTuftInstanced(grassCount, grassMat, 5001, true));
  group.add(buildTuftInstanced(flowerCount, flowerMat, 5002, false));

  // Decorative wall-climbing summer ivy on East Square brick building edge
  const ivyMat = texLib.makeMat('lindenCluster', {
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    color: 0x3b6c2b,
  });
  const ivyGeo = new THREE.PlaneGeometry(1.1, 1.3);
  const ivyInst = new THREE.InstancedMesh(ivyGeo, ivyMat, 22);
  for (let i = 0; i < 22; i++) {
    const iy = 0.8 + (i % 7) * 0.95 + rng() * 0.3;
    const iv = -14.5 + Math.floor(i / 7) * 1.15 + (rng() - 0.5) * 0.3;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
    posV.set(52.88, iy, iv);
    const sc = 0.8 + rng() * 0.45;
    scaleV.set(sc, sc, sc);
    m4.compose(posV, q, scaleV);
    ivyInst.setMatrixAt(i, m4);
  }
  group.add(ivyInst);

  urbanGroup.add(group);
  return group;
}
