import * as THREE from 'three/webgpu';
import {
  BRIDGE_CENTER_V,
  BRIDGE_HALF_V,
  CATHEDRAL_POS_UV,
  COPING_Y,
  DOMBERGET_Y,
  EAST_STAIR,
  FOOTBRIDGE_N,
  FOOTBRIDGE_S,
  KVARNHOLMEN_BOX,
  MILLRACE_BOX,
  QUAY_COPING_W,
  QUAY_HALF_W,
  RIVERBED_Y,
  SALUHALL_TERRACE,
  SIDEWALK_Y,
  SIDEWALK_ZONES,
  WATER_UPPER_Y,
  WEIR_V,
  groundHeightUV,
  westLandHeightUV,
} from './world.js';
import { createRng } from './textures.js';
import { batchGroupByMaterial } from './batching.js';

function makeGroundSlab(minU, maxU, minV, maxV, y, mat, tileMeters = 3.6) {
  const w = maxU - minU;
  const d = maxV - minV;
  const geo = new THREE.PlaneGeometry(w, d, 1, 1);
  geo.rotateX(-Math.PI / 2);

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

function makeBoxUV(w, h, d, mat, tileMeters = 3.2) {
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

// Builds a vertex-elevated terrain grid matching westLandHeightUV(u, v) cleanly
function makeSlopedGroundPatch(minU, maxU, minV, maxV, segU, segV, heightFn, mat, tileMeters = 4.0) {
  const w = maxU - minU;
  const d = maxV - minV;
  const geo = new THREE.PlaneGeometry(w, d, segU, segV);
  geo.rotateX(-Math.PI / 2);

  const cx = (minU + maxU) * 0.5;
  const cz = (minV + maxV) * 0.5;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + cx;
    const v = pos.getZ(i) + cz;
    const y = heightFn(u, v);
    pos.setY(i, y);
    uv.setXY(i, u / tileMeters, v / tileMeters);
  }
  geo.computeVertexNormals();
  uv.needsUpdate = true;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(cx, 0, cz);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

export function buildTerrain(urbanGroup, texLib, settings) {
  const group = new THREE.Group();
  group.name = 'terrain';

  const cobbleMat = texLib.makeMat('cobblestone', { repeat: 1 });
  const pavingMat = texLib.makeMat('pavingStone', { repeat: 1 });
  const quayMat = texLib.makeMat('graniteQuay', { repeat: 1 });
  const quayWetMat = texLib.makeMat('graniteQuayWet', { repeat: 1, roughness: 0.45 });
  const woodDeckMat = texLib.makeMat('woodWeathered', { repeat: 1 });
  const ironMat = texLib.makeMat('castIron', { repeat: 1 });
  const parkGrassMat = texLib.makeMat('fabric', { repeat: 1, color: 0xb9bfb2, roughness: 0.94 });

  // =========================================================================
  // 1. EAST BANK FLAT GROUND (Östra Ågatan, Gotlandsparken, BASTA, Centralbadet)
  // =========================================================================
  const eastSlabs = [
    [EAST_STAIR.maxU, 92, -92, 92],
    [QUAY_HALF_W, EAST_STAIR.maxU, -92, EAST_STAIR.landingMinV],
    [QUAY_HALF_W, EAST_STAIR.maxU, EAST_STAIR.topV, 92],
  ];
  for (const [u0, u1, v0, v1] of eastSlabs) {
    group.add(makeGroundSlab(u0, u1, v0, v1, 0.0, cobbleMat, 2.4));
  }

  // Gotlandsparken & Klosterparken lush parkland lawns
  group.add(makeGroundSlab(11.7, 29.0, -76.0, -22.5, 0.025, parkGrassMat, 4.5));
  group.add(makeGroundSlab(29.0, 58.0, -76.0, -55.0, 0.025, parkGrassMat, 4.5));

  // East sidewalks
  for (const sz of SIDEWALK_ZONES) {
    const sw = sz.maxU - sz.minU;
    const sd = sz.maxV - sz.minV;
    const slab = makeBoxUV(sw, SIDEWALK_Y + 0.04, sd, pavingMat, 2.8);
    slab.position.set((sz.minU + sz.maxU) * 0.5, (SIDEWALK_Y - 0.04) * 0.5, (sz.minV + sz.maxV) * 0.5);
    group.add(slab);
  }

  // =========================================================================
  // 2. WEST BANK 3-TIER CONTINUOUS TOPOGRAPHY (Fyristorg -> S:t Eriks torg -> Domberget)
  // =========================================================================
  const westGround = makeSlopedGroundPatch(
    -142,
    -QUAY_HALF_W,
    -88,
    88,
    131,
    176,
    (u, v) => {
      // Depress river millrace & south island channel cleanly down to riverbed
      const inMillrace =
        u > MILLRACE_BOX.minU + 0.08 &&
        u <= -11.0 &&
        v > MILLRACE_BOX.minV + 0.08 &&
        v < MILLRACE_BOX.maxV - 0.08;
      const inSouthBasin = u > -15.5 && u <= -11.0 && v >= KVARNHOLMEN_BOX.maxV && v < 13.4;
      if (inMillrace || inSouthBasin) {
        return RIVERBED_Y;
      }
      return westLandHeightUV(u, v);
    },
    pavingMat,
    3.6
  );
  group.add(westGround);

  // Conforming green park lawns: Kvarnparken, Skytteanska trädgården, and Domberget slopes
  group.add(
    makeSlopedGroundPatch(-33.5, -20.9, -24.5, 1.5, 14, 24, (u, v) => westLandHeightUV(u, v) + 0.03, parkGrassMat, 4.0)
  );
  group.add(
    makeSlopedGroundPatch(-40.2, -13.5, 48.0, 74.0, 22, 22, (u, v) => westLandHeightUV(u, v) + 0.03, parkGrassMat, 4.0)
  );
  group.add(
    makeSlopedGroundPatch(-47.5, -40.5, -3.5, 30.5, 10, 26, (u, v) => westLandHeightUV(u, v) + 0.03, parkGrassMat, 4.0)
  );

  // =========================================================================
  // 3. DISTANT SKIRT, BACKGROUND CITY RING & PUFFY CARTOON HORIZON TREES
  // =========================================================================
  const farGroundMat = texLib.makeMat('fabric', { repeat: 1, color: 0xd8dcd2, roughness: 0.96 });
  group.add(makeGroundSlab(-560, -142, -560, 560, 0.25, farGroundMat, 18));
  group.add(makeGroundSlab(92, 560, -560, 560, -0.02, farGroundMat, 18));
  group.add(makeGroundSlab(-142, -QUAY_HALF_W, -560, -88, 0.25, farGroundMat, 18));
  group.add(makeGroundSlab(QUAY_HALF_W, 92, -560, -92, -0.02, farGroundMat, 18));
  group.add(makeGroundSlab(-142, -QUAY_HALF_W, 88, 560, 0.25, farGroundMat, 18));
  group.add(makeGroundSlab(QUAY_HALF_W, 92, 92, 560, -0.02, farGroundMat, 18));

  // Soft outer Uppland horizon ridge so background never stops as a sharp cut
  const hillGeo = new THREE.RingGeometry(290, 560, 64, 4);
  hillGeo.rotateX(-Math.PI / 2);
  const hPos = hillGeo.attributes.position;
  const hUv = hillGeo.attributes.uv;
  for (let i = 0; i < hPos.count; i++) {
    const hx = hPos.getX(i);
    const hz = hPos.getZ(i);
    const r = Math.hypot(hx, hz);
    const t = Math.max(0, Math.min(1, (r - 290) / 270));
    const riverDip = Math.min(1, Math.max(0.18, Math.abs(hx) / 36));
    const ridge = (Math.sin(hx * 0.02) * Math.cos(hz * 0.017) * 0.45 + 0.78) * t * t * 14.0 * riverDip;
    hPos.setY(i, -0.1 + ridge);
    hUv.setXY(i, hx / 18, hz / 18);
  }
  hillGeo.computeVertexNormals();
  const hillMesh = new THREE.Mesh(hillGeo, farGroundMat);
  hillMesh.receiveShadow = true;
  group.add(hillMesh);

  // Outer ring (115-340 m) of cartoon silhouette blocks framing Domkyrkan & river
  const distRng = createRng(6240);
  const distFacadeMat = texLib.makeMat('distantFacade', { repeat: 1, roughness: 0.92 });
  const distRoofMat = texLib.makeMat('sheetMetalRoof', { repeat: 2 });

  const distPlacements = [];
  for (let i = 0; i < 120; i++) {
    const ang = (i / 120) * Math.PI * 2 + (distRng() - 0.5) * 0.08;
    const rad = 112 + distRng() * 225;
    const bu = Math.cos(ang) * rad;
    const bv = Math.sin(ang) * rad;
    if (Math.abs(bu) < 18) continue;
    if (bu >= -142 && bu <= 92 && bv >= -88 && bv <= 88) continue;
    if (Math.hypot(bu - CATHEDRAL_POS_UV.u, bv - CATHEDRAL_POS_UV.v) < 52) continue;

    const bw = 13 + distRng() * 14;
    const bd = 14 + distRng() * 18;
    const bh = 8.0 + distRng() * 6.5;
    const ry = Math.round(distRng() * 4) * (Math.PI / 2) + (distRng() - 0.5) * 0.14;
    const baseY = bu < -55 && bv > -24 && bv < 55 ? DOMBERGET_Y * 0.45 : 0.0;
    distPlacements.push({ bu, bv, bw, bh, bd, ry, baseY });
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
  const dm = new THREE.Matrix4();
  const dq = new THREE.Quaternion();
  const dUp = new THREE.Vector3(0, 1, 0);

  distPlacements.forEach((dp, i) => {
    dq.setFromAxisAngle(dUp, dp.ry);
    dm.compose(new THREE.Vector3(dp.bu, dp.baseY + dp.bh * 0.5 - 0.1, dp.bv), dq, new THREE.Vector3(dp.bw, dp.bh, dp.bd));
    distBodyInst.setMatrixAt(i, dm);
    const shade = 0.86 + (i % 4) * 0.03;
    distBodyInst.setColorAt(i, new THREE.Color(shade, shade, shade));

    const roofH = 2.6 + (i % 3) * 0.65;
    dm.compose(new THREE.Vector3(dp.bu, dp.baseY + dp.bh - 0.1, dp.bv), dq, new THREE.Vector3(dp.bw, roofH, dp.bd));
    distRoofInst.setMatrixAt(i, dm);
  });
  if (distBodyInst.instanceColor) distBodyInst.instanceColor.needsUpdate = true;
  group.add(distBodyInst, distRoofInst);

  // Puffy Cartoon Horizon Tree Curtain (rounded spheres instead of noisy flat cards!)
  const bgFoliageMat = texLib.makeMat('cartoonFoliage', { repeat: 1, roughness: 0.92 });
  const bgBarkMat = texLib.makeMat('bark', { repeat: 1 });
  const bgTreeCenters = [];
  const bgRng = createRng(9911);
  for (let i = 0; i < 165; i++) {
    const ang = (i / 165) * Math.PI * 2 + (bgRng() - 0.5) * 0.06;
    const rad = 96 + bgRng() * 240;
    const tu = Math.cos(ang) * rad;
    const tv = Math.sin(ang) * rad;
    if (Math.abs(tu) < 14) continue;
    if (tu >= -120 && tu <= 66 && tv >= -74 && tv <= 74) continue;
    if (Math.hypot(tu - CATHEDRAL_POS_UV.u, tv - CATHEDRAL_POS_UV.v) < 46) continue;
    bgTreeCenters.push([tu, tv, 1.0 + bgRng() * 0.65]);
  }
  for (let i = 0; i < 64; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tv = i < 40 ? -82 - bgRng() * 210 : 82 + bgRng() * 190;
    const tu = side * (13.6 + bgRng() * 34);
    bgTreeCenters.push([tu, tv, 1.0 + bgRng() * 0.5]);
  }

  const bgTrunkGeo = new THREE.CylinderGeometry(0.28, 0.44, 4.4, 7);
  const bgTrunkInst = new THREE.InstancedMesh(bgTrunkGeo, bgBarkMat, bgTreeCenters.length);
  const bgPuffGeo = new THREE.IcosahedronGeometry(1.75, 1);
  const puffsPerBgTree = 3;
  const bgPuffInst = new THREE.InstancedMesh(bgPuffGeo, bgFoliageMat, bgTreeCenters.length * puffsPerBgTree);
  const bgM = new THREE.Matrix4();
  const bgQ = new THREE.Quaternion();
  let bgIdx = 0;
  bgTreeCenters.forEach(([tu, tv, sc], i) => {
    const baseY = tu < -55 && tv > -24 && tv < 55 ? DOMBERGET_Y * 0.4 : 0.0;
    bgTrunkInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(tu, baseY + 2.1 * sc, tv));
    const offsets = [
      [0, 5.2, 0, 1.15],
      [-1.1, 4.5, 0.7, 0.88],
      [1.0, 4.6, -0.7, 0.88],
    ];
    for (const [ox, oy, oz, ps] of puffsPerBgTree ? offsets : []) {
      const s = ps * sc;
      bgM.compose(new THREE.Vector3(tu + ox * sc, baseY + oy * sc, tv + oz * sc), bgQ, new THREE.Vector3(s, s * 0.88, s));
      bgPuffInst.setMatrixAt(bgIdx++, bgM);
    }
  });
  group.add(bgTrunkInst, bgPuffInst);

  // =========================================================================
  // 4. RIVERBED, KVARNFALLET WEIR, KVARNHOLMEN ISLAND & FOOTBRIDGES
  // =========================================================================
  group.add(makeGroundSlab(-21.2, QUAY_HALF_W + 0.8, -560, 560, RIVERBED_Y, quayWetMat, 4.0));

  // Kvarnfallet submerged stone weir sill across main channel & millrace at v ~ 4.0
  const mainWeir = makeBoxUV(16.0, 3.2, 3.0, quayWetMat, 2.4);
  mainWeir.position.set(3.25, -2.85, WEIR_V + 0.8);
  group.add(mainWeir);

  const millWeir = makeBoxUV(5.4, 3.2, 2.6, quayWetMat, 2.4);
  millWeir.position.set(-18.0, -2.85, WEIR_V + 0.6);
  group.add(millWeir);

  // Kvarnholmen Island (Upplandsmuseet) — solid granite-clad island above Fyrisån
  const khW = KVARNHOLMEN_BOX.maxU - KVARNHOLMEN_BOX.minU;
  const khD = KVARNHOLMEN_BOX.maxV - KVARNHOLMEN_BOX.minV;
  const khH = KVARNHOLMEN_BOX.y - RIVERBED_Y;
  const kvarnBody = makeBoxUV(khW, khH, khD, quayMat, 3.0);
  kvarnBody.position.set(
    (KVARNHOLMEN_BOX.minU + KVARNHOLMEN_BOX.maxU) * 0.5,
    RIVERBED_Y + khH * 0.5,
    (KVARNHOLMEN_BOX.minV + KVARNHOLMEN_BOX.maxV) * 0.5
  );
  group.add(kvarnBody);
  // Grass park patch on south tip of Kvarnholmen
  group.add(makeGroundSlab(-14.6, -5.4, 0.8, 4.0, KVARNHOLMEN_BOX.y + 0.02, parkGrassMat, 3.0));

  // Two arched timber/iron cartoon footbridges connecting Kvarnparken <-> Kvarnholmen over millrace
  for (const fb of [FOOTBRIDGE_N, FOOTBRIDGE_S]) {
    const span = fb.maxU - fb.minU;
    const fw = fb.maxV - fb.minV;
    const midU = (fb.minU + fb.maxU) * 0.5;
    const midV = (fb.minV + fb.maxV) * 0.5;
    const deck = makeBoxUV(span + 0.6, 0.22, fw, woodDeckMat, 2.0);
    deck.position.set(midU, fb.y - 0.11, midV);
    group.add(deck);
    for (const side of [-1, 1]) {
      const rv = midV + side * (fw * 0.5 - 0.08);
      const beam = makeBoxUV(span + 0.6, 0.12, 0.1, ironMat, 1.5);
      beam.position.set(midU, fb.y + 0.96, rv);
      group.add(beam);
      for (let pu = fb.minU + 0.2; pu <= fb.maxU - 0.2; pu += 0.9) {
        const post = makeBoxUV(0.06, 0.96, 0.06, ironMat, 1.0);
        post.position.set(pu, fb.y + 0.48, rv);
        group.add(post);
      }
    }
  }

  // =========================================================================
  // 5. GRANITE QUAY WALLS, COPING, EAST STAIR & MILLRACE RETAINING WALLS
  // =========================================================================
  const wallH = -RIVERBED_Y + 0.4;
  const wallMidY = RIVERBED_Y + wallH * 0.5;

  // East Quay Wall (split at EAST_STAIR)
  const eastWalls = [
    { u: QUAY_HALF_W + 0.25, v0: -560, v1: EAST_STAIR.landingMinV },
    { u: QUAY_HALF_W + 0.25, v0: EAST_STAIR.topV, v1: 560 },
  ];
  const bridgeVMin = BRIDGE_CENTER_V - BRIDGE_HALF_V;
  const bridgeVMax = BRIDGE_CENTER_V + BRIDGE_HALF_V;

  for (const ws of eastWalls) {
    const wall = makeBoxUV(0.5, wallH, ws.v1 - ws.v0, quayWetMat, 3.8);
    wall.position.set(ws.u, wallMidY, (ws.v0 + ws.v1) * 0.5);
    group.add(wall);

    const addEastCoping = (c0, c1) => {
      if (c1 <= c0) return;
      const cop = makeBoxUV(QUAY_COPING_W + 0.08, 0.14, c1 - c0, quayMat, 2.2);
      cop.position.set(QUAY_HALF_W + QUAY_COPING_W * 0.5 - 0.02, COPING_Y - 0.07, (c0 + c1) * 0.5);
      group.add(cop);
    };
    if (ws.v1 <= bridgeVMin || ws.v0 >= bridgeVMax) {
      addEastCoping(ws.v0, ws.v1);
    } else {
      addEastCoping(ws.v0, bridgeVMin);
      addEastCoping(bridgeVMax, ws.v1);
    }
  }

  // East Granite Quay Staircase down to landing (-0.88 m, above upper river -1.15 m)
  {
    const w = EAST_STAIR.maxU - EAST_STAIR.minU;
    const midU = (EAST_STAIR.minU + EAST_STAIR.maxU) * 0.5;
    const backWall = makeBoxUV(0.36, -RIVERBED_Y + 0.2, EAST_STAIR.topV - EAST_STAIR.landingMinV + 0.4, quayMat, 3.0);
    backWall.position.set(EAST_STAIR.maxU + 0.18, wallMidY, (EAST_STAIR.landingMinV + EAST_STAIR.topV) * 0.5);
    group.add(backWall);

    const endWall = makeBoxUV(w + 0.4, -RIVERBED_Y + 0.2, 0.36, quayMat, 3.0);
    endWall.position.set(midU, wallMidY, EAST_STAIR.landingMinV - 0.18);
    group.add(endWall);

    const lH = EAST_STAIR.landingY - RIVERBED_Y;
    const landing = makeBoxUV(w + 0.1, lH, EAST_STAIR.bottomV - EAST_STAIR.landingMinV, quayWetMat, 2.5);
    landing.position.set(midU, RIVERBED_Y + lH * 0.5, (EAST_STAIR.landingMinV + EAST_STAIR.bottomV) * 0.5);
    group.add(landing);

    const steps = 8;
    const stepLen = (EAST_STAIR.topV - EAST_STAIR.bottomV) / steps;
    for (let i = 0; i < steps; i++) {
      const topY = ((i + 1) / steps) * EAST_STAIR.landingY;
      const stepH = topY - RIVERBED_Y;
      const stepMesh = makeBoxUV(w + 0.04, stepH, stepLen + 0.04, quayMat, 2.0);
      stepMesh.position.set(midU, RIVERBED_Y + stepH * 0.5, EAST_STAIR.topV - (i + 0.5) * stepLen);
      group.add(stepMesh);
    }
  }

  // West Bank Main Quay Walls + Millrace Lining Walls
  const westMainNorth = makeBoxUV(0.55, wallH + 0.25, 560 - MILLRACE_BOX.minV, quayWetMat, 3.8);
  westMainNorth.position.set(-(QUAY_HALF_W + 0.27), wallMidY + 0.1, (-560 + MILLRACE_BOX.minV) * 0.5);
  group.add(westMainNorth);

  const westMainSouth = makeBoxUV(0.55, wallH + 0.25, 560 - 13.5, quayWetMat, 3.8);
  westMainSouth.position.set(-(QUAY_HALF_W + 0.27), wallMidY + 0.1, (13.5 + 560) * 0.5);
  group.add(westMainSouth);

  // Western millrace west wall (along Kvarnparken) + north/south basin retaining walls
  const millWestWall = makeBoxUV(0.55, wallH + 0.25, 36.0, quayWetMat, 3.4);
  millWestWall.position.set(MILLRACE_BOX.minU - 0.27, wallMidY + 0.1, -4.5);
  group.add(millWestWall);

  const millNorthCap = makeBoxUV(9.6, wallH + 0.25, 0.55, quayWetMat, 3.4);
  millNorthCap.position.set(-15.8, wallMidY + 0.1, MILLRACE_BOX.minV - 0.27);
  group.add(millNorthCap);

  const millSouthCap = makeBoxUV(9.6, wallH + 0.25, 0.55, quayWetMat, 3.4);
  millSouthCap.position.set(-15.8, wallMidY + 0.1, 13.5);
  group.add(millSouthCap);

  // West quay coping strips
  for (const [cu, cv0, cv1] of [
    [-(QUAY_HALF_W + 0.35), -560, MILLRACE_BOX.minV],
    [-(QUAY_HALF_W + 0.35), 13.5, bridgeVMin],
    [-(QUAY_HALF_W + 0.35), bridgeVMax, 560],
    [MILLRACE_BOX.minU - 0.35, MILLRACE_BOX.minV, 13.5],
  ]) {
    const cop = makeBoxUV(0.7, 0.16, cv1 - cv0, quayMat, 2.2);
    cop.position.set(cu, 0.2, (cv0 + cv1) * 0.5);
    group.add(cop);
  }

  // Saluhallen Riverside Lower Terrace (Åkanten)
  {
    const tW = SALUHALL_TERRACE.maxU - SALUHALL_TERRACE.minU;
    const tD = SALUHALL_TERRACE.maxV - SALUHALL_TERRACE.minV;
    const terraceDeck = makeBoxUV(tW, 0.65, tD, woodDeckMat, 2.6);
    terraceDeck.position.set(
      (SALUHALL_TERRACE.minU + SALUHALL_TERRACE.maxU) * 0.5,
      SALUHALL_TERRACE.y - 0.32,
      (SALUHALL_TERRACE.minV + SALUHALL_TERRACE.maxV) * 0.5
    );
    group.add(terraceDeck);
  }

  // Sloped stone curb stones lining Valvgatan (Skytteanum arch) & Gillbergska genomfarten
  const curbGeo = new THREE.BoxGeometry(1.1, 0.22, 0.26);
  const curbMats = [];
  for (let cu = -33.5; cu >= -52.5; cu -= 1.1) {
    for (const cv of [36.4, 41.9]) {
      const cy = westLandHeightUV(cu, cv);
      const slope = Math.atan2(westLandHeightUV(cu - 0.5, cv) - westLandHeightUV(cu + 0.5, cv), 1.0);
      curbMats.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(cu, cy + 0.06, cv),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -slope),
          new THREE.Vector3(1, 1, 1)
        )
      );
    }
  }
  const curbInst = new THREE.InstancedMesh(curbGeo, quayMat, curbMats.length);
  curbMats.forEach((m, i) => curbInst.setMatrixAt(i, m));
  group.add(curbInst);

  // =========================================================================
  // 6. DOMBERGET RETAINING WALLS & MONUMENTAL DOMKYRKOTRAPPAN STAIRCASE
  // =========================================================================
  // Escarpment retaining walls supporting Domkyrkoplan (+8.50 m) above S:t Eriks torg & Fyristorg
  const retWalls = [
    // East escarpment north segment (from Domkyrkotrappan to Valvgatan)
    { minU: -48.3, maxU: -47.3, minV: -4.5, maxV: 35.5, topY: DOMBERGET_Y, botY: 0.4 },
    // East escarpment south segment (south of Valvgatan / Skytteanum)
    { minU: -48.3, maxU: -47.3, minV: 42.2, maxV: 64.0, topY: DOMBERGET_Y, botY: 0.4 },
    // North retaining wall beneath Konsistoriehuset facing S:t Eriks torg
    { minU: -96.0, maxU: -48.0, minV: -17.3, maxV: -16.4, topY: DOMBERGET_Y, botY: 2.5 },
    // Skytteanska trädgården garden stone walls (bordering Fyristorg & Valvgatan)
    { minU: -40.2, maxU: -13.5, minV: 47.2, maxV: 47.9, topY: 2.2, botY: -0.2 },
    { minU: -14.2, maxU: -13.5, minV: 47.5, maxV: 74.0, topY: 2.0, botY: -0.2 },
  ];
  for (const rw of retWalls) {
    const h = rw.topY - rw.botY;
    const mesh = makeBoxUV(rw.maxU - rw.minU, h, rw.maxV - rw.minV, quayMat, 3.0);
    mesh.position.set((rw.minU + rw.maxU) * 0.5, rw.botY + h * 0.5, (rw.minV + rw.maxV) * 0.5);
    group.add(mesh);
  }

  // Domkyrkotrappan: 16 wide granite steps climbing from S:t Eriks torg (+3.0m) -> Domkyrkoplan (+8.5m)
  {
    const uStart = -38.0;
    const uEnd = -48.5;
    const vMid = -8.5;
    const stairW = 5.6;
    const nSteps = 16;
    const stepRun = Math.abs(uEnd - uStart) / nSteps;
    for (let i = 0; i < nSteps; i++) {
      const t = (i + 1) / nSteps;
      const topY = 3.0 + t * (DOMBERGET_Y - 3.0);
      const stepH = topY - 2.4;
      const stepU = uStart - (i + 0.5) * stepRun;
      const stMesh = makeBoxUV(stepRun + 0.14, stepH, stairW, quayMat, 2.0);
      stMesh.position.set(stepU, 2.4 + stepH * 0.5, vMid);
      group.add(stMesh);
    }
    // Flanking stone cheek walls + central iron handrail
    for (const side of [-1, 1]) {
      const cheek = makeBoxUV(11.0, 2.0, 0.55, quayMat, 2.5);
      cheek.position.set(-43.25, 5.4, vMid + side * (stairW * 0.5 + 0.25));
      cheek.rotation.z = -Math.atan2(DOMBERGET_Y - 3.0, 10.5);
      group.add(cheek);
    }
    const stairLen = Math.hypot(10.5, DOMBERGET_Y - 3.0);
    const stairAng = Math.atan2(DOMBERGET_Y - 3.0, 10.5);
    const centerRail = makeBoxUV(stairLen, 0.08, 0.08, ironMat, 1.2);
    centerRail.position.set(-43.25, (3.0 + DOMBERGET_Y) * 0.5 + 0.96, vMid);
    centerRail.rotation.z = -stairAng;
    group.add(centerRail);
  }

  // =========================================================================
  // 7. WROUGHT-IRON QUAY & ESCARPMENT RAILINGS (InstancedMesh)
  // =========================================================================
  const railSpans = [
    // East bank
    { u0: 11.2, v0: -70, u1: 11.2, v1: EAST_STAIR.landingMinV, y: COPING_Y },
    { u0: 11.2, v0: EAST_STAIR.topV, u1: 11.2, v1: bridgeVMin, y: COPING_Y },
    { u0: 11.2, v0: bridgeVMax, u1: 11.2, v1: 70, y: COPING_Y },
    // East stair perimeter guards
    { u0: 11.2, v0: EAST_STAIR.landingMinV, u1: 13.85, v1: EAST_STAIR.landingMinV, y: EAST_STAIR.landingY },
    { u0: 13.85, v0: EAST_STAIR.landingMinV, u1: 13.85, v1: EAST_STAIR.topV, y: COPING_Y },
    // West bank main river & Kvarnholmen
    { u0: -11.2, v0: -70, u1: -11.2, v1: MILLRACE_BOX.minV, y: 0.26 },
    { u0: -11.2, v0: 13.5, u1: -11.2, v1: bridgeVMin, y: 0.26 },
    { u0: -11.2, v0: bridgeVMax, u1: -11.2, v1: 70, y: 0.26 },
    { u0: -4.7, v0: KVARNHOLMEN_BOX.minV, u1: -4.7, v1: KVARNHOLMEN_BOX.maxV, y: KVARNHOLMEN_BOX.y },
    // Western millrace along Kvarnparken (leaving FOOTBRIDGE_N & FOOTBRIDGE_S open!)
    { u0: -20.6, v0: MILLRACE_BOX.minV, u1: -20.6, v1: FOOTBRIDGE_N.minV, y: 0.26 },
    { u0: -20.6, v0: FOOTBRIDGE_N.maxV, u1: -20.6, v1: FOOTBRIDGE_S.minV, y: 0.26 },
    { u0: -20.6, v0: FOOTBRIDGE_S.maxV, u1: -20.6, v1: 8.5, y: 0.26 },
    // Domberget escarpment safety rail along Domkyrkoplan east crest (leaving Valvgatan & stair open)
    { u0: -47.8, v0: -4.2, u1: -47.8, v1: 35.5, y: DOMBERGET_Y },
    { u0: -47.8, v0: 42.5, u1: -47.8, v1: 62.0, y: DOMBERGET_Y },
  ];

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
    if (len < 0.5) continue;
    const angle = Math.atan2(du, dv);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const baseY = span.y;

    const numPosts = Math.max(2, Math.round(len / 3.0) + 1);
    for (let i = 0; i < numPosts; i++) {
      const t = i / (numPosts - 1);
      posV.set(span.u0 + du * t, baseY + 0.54, span.v0 + dv * t);
      scaleV.set(1, 1, 1);
      m4.compose(posV, q, scaleV);
      postMats.push(m4.clone());
    }

    const numPickets = Math.max(2, Math.floor(len / 0.36));
    for (let i = 1; i < numPickets; i++) {
      const t = i / numPickets;
      posV.set(span.u0 + du * t, baseY + 0.5, span.v0 + dv * t);
      scaleV.set(1, 1, 1);
      m4.compose(posV, q, scaleV);
      picketMats.push(m4.clone());
    }

    for (const barY of [0.16, 0.98]) {
      posV.set((span.u0 + span.u1) * 0.5, baseY + barY, (span.v0 + span.v1) * 0.5);
      scaleV.set(barY > 0.8 ? 1.5 : 1.0, barY > 0.8 ? 1.4 : 1.0, len);
      m4.compose(posV, q, scaleV);
      barMats.push(m4.clone());
    }
  }

  const picketInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.036, 0.94, 0.036), ironMat, picketMats.length);
  picketInst.castShadow = false;
  picketMats.forEach((m, i) => picketInst.setMatrixAt(i, m));
  group.add(picketInst);

  const postInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 1.08, 0.09), ironMat, postMats.length);
  postInst.castShadow = true;
  postMats.forEach((m, i) => postInst.setMatrixAt(i, m));
  group.add(postInst);

  const ballInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), ironMat, postMats.length);
  const ballOffset = new THREE.Matrix4().makeTranslation(0, 0.58, 0);
  postMats.forEach((m, i) => ballInst.setMatrixAt(i, m.clone().multiply(ballOffset)));
  group.add(ballInst);

  const barInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.04, 1.0), ironMat, barMats.length);
  barInst.castShadow = false;
  barMats.forEach((m, i) => barInst.setMatrixAt(i, m));
  group.add(barInst);

  // =========================================================================
  // 8. CARTOON GRASS TUFTS ALONG QUAYS & PARK EDGES
  // =========================================================================
  const grassMat = texLib.makeMat('grassTuft', { alphaTest: 0.5, side: THREE.DoubleSide, normalScale: 0.25 });
  const tuftGeo = new THREE.PlaneGeometry(0.55, 0.44);
  tuftGeo.translate(0, 0.21, 0);
  const grassCount = Math.round(160 * (settings.clutterDensity || 1));
  const grassInst = new THREE.InstancedMesh(tuftGeo, grassMat, grassCount * 2);
  const gRng = createRng(5001);
  let gi = 0;
  for (let i = 0; i < grassCount; i++) {
    const pick = i % 3;
    let tu, tv;
    if (pick === 0) {
      tu = 11.7 + gRng() * 14.0;
      tv = -70.0 + gRng() * 46.0; // Gotlandsparken
    } else if (pick === 1) {
      tu = -32.0 + gRng() * 10.5;
      tv = -23.0 + gRng() * 23.0; // Kvarnparken
    } else {
      tu = -38.0 + gRng() * 23.0;
      tv = 49.0 + gRng() * 23.0; // Skytteanska trädgården
    }
    const gy = groundHeightUV(tu, tv);
    const ry = gRng() * Math.PI;
    const sc = 0.7 + gRng() * 0.55;
    for (let c = 0; c < 2; c++) {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry + c * (Math.PI / 2));
      posV.set(tu, gy - 0.01, tv);
      scaleV.set(sc, sc, sc);
      m4.compose(posV, q, scaleV);
      grassInst.setMatrixAt(gi++, m4);
    }
  }
  grassInst.count = gi;
  grassInst.instanceMatrix.needsUpdate = true;
  group.add(grassInst);

  // Merge all static terrain meshes (quay walls, stairs, footbridges, slabs) per material
  batchGroupByMaterial(group);
  urbanGroup.add(group);
  return group;
}
