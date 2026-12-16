import * as THREE from 'three/webgpu';
import { Fn, float, positionLocal, sin, time } from 'three/tsl';
import { createRng } from './textures.js';
import {
  BRIDGE_CENTER_V,
  EAST_STAIR,
  SALUHALL_TERRACE,
  TERRACE_Y,
  groundHeightUV,
  toXZ,
} from './world.js';
import { batchGroupByMaterial } from './batching.js';

export function buildClutter(urbanGroup, texLib, settings) {
  const group = new THREE.Group();
  group.name = 'clutter';

  const ironMat = texLib.makeMat('castIron', { repeat: 1 });
  const woodBenchMat = texLib.makeMat('woodVarnished', { repeat: 1 });
  const woodCrateMat = texLib.makeMat('woodWeathered', { repeat: 1 });
  const metalTintMat = texLib.makeMat('paintedMetal', { repeat: 1 });
  const fabricMat = texLib.makeMat('fabric', { repeat: 1 });
  const potMat = texLib.makeMat('terracottaPot', { repeat: 1 });
  const flowerMat = texLib.makeMat('summerFlowers', { alphaTest: 0.42, side: THREE.DoubleSide });
  const litterMat = texLib.makeMat('summerLitter', { alphaTest: 0.42, side: THREE.DoubleSide });

  const lampGlassMat = texLib.makeEmissiveMat(0xfaf9f5, 1.9 * (settings.lampIntensity || 1));
  const festoonBulbMat = texLib.makeEmissiveMat(0xfaf9f5, 2.2 * (settings.lampIntensity || 1));
  const phoneGlowMat = texLib.makeEmissiveMat(0xfaf9f5, 1.8);

  const groundAuditList = [];
  const recordGroundCheck = (u, v, y, label) => {
    groundAuditList.push({ u, v, y, expectedY: groundHeightUV(u, v), label });
  };

  const q = new THREE.Quaternion();
  const rng = createRng(7474);
  const density = settings.clutterDensity || 1.0;
  const upAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  // =========================================================================
  // 1. 54+ PARKED BICYCLES + STEEL RACKS (Re-seated onto Real Uppsala Map)
  // =========================================================================
  const bikeSpots = [];
  // Row A: Flanking Saluhallen SW portal on S:t Eriks torg (Y = +3.0 m)
  for (let i = 0; i < 8; i++) {
    bikeSpots.push({ u: -39.6, v: -44.2 + i * 0.78, yaw: Math.PI / 2 + (rng() - 0.5) * 0.14, lean: (rng() - 0.5) * 0.08 });
  }
  for (let i = 0; i < 8; i++) {
    bikeSpots.push({ u: -39.6, v: -32.8 + i * 0.78, yaw: Math.PI / 2 + (rng() - 0.5) * 0.14, lean: (rng() - 0.5) * 0.08 });
  }
  // Row B: Vattugränd & Kvarnparken (near Upplandsmuseet footbridge)
  for (let i = 0; i < 12; i++) {
    bikeSpots.push({ u: -21.8, v: -20.0 + i * 0.88, yaw: -Math.PI / 2 + (rng() - 0.5) * 0.16, lean: (rng() - 0.5) * 0.08 });
  }
  // Row C: Östra Ågatan / Centralbadet edge
  for (let i = 0; i < 12; i++) {
    bikeSpots.push({ u: 21.8, v: -19.0 + i * 0.95, yaw: -Math.PI / 2 + (rng() - 0.5) * 0.15, lean: (rng() - 0.5) * 0.08 });
  }
  // Row D: BASTA / S:t Persgatan East corner
  for (let i = 0; i < 8; i++) {
    bikeSpots.push({ u: 21.8, v: 27.5 + i * 0.9, yaw: -Math.PI / 2 + (rng() - 0.5) * 0.14, lean: (rng() - 0.5) * 0.08 });
  }
  // Row E: Fyristorg quay racks
  for (let i = 0; i < 8; i++) {
    bikeSpots.push({ u: -13.8, v: 28.5 + i * 0.88, yaw: Math.PI / 2 + (rng() - 0.5) * 0.14, lean: (rng() - 0.5) * 0.08 });
  }
  // "5 minutes ago" unlocked bicycle resting slightly askew beside Saluhallen SW rack
  bikeSpots.push({ u: -40.8, v: -33.4, yaw: 0.72, lean: 0.22 });

  const totalBikes = Math.max(40, Math.round(bikeSpots.length * Math.min(1, density + 0.1)));
  const spokeMat = texLib.makeMat('bikeSpokes', {
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    metalness: 0.25,
    roughness: 0.55,
  });
  const wheelGeo = new THREE.TorusGeometry(0.32, 0.036, 8, 18);
  const spokeGeo = new THREE.CircleGeometry(0.305, 14);
  const tubeGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.0, 6);
  const saddleGeo = new THREE.CapsuleGeometry(0.06, 0.14, 4, 8);
  saddleGeo.rotateX(Math.PI / 2);
  saddleGeo.scale(1.05, 0.52, 1.0);
  const basketGeo = new THREE.BoxGeometry(0.32, 0.2, 0.24);
  const rackLoopGeo = new THREE.TorusGeometry(0.35, 0.024, 6, 12, Math.PI);

  const wheelInst = new THREE.InstancedMesh(wheelGeo, ironMat, totalBikes * 2);
  const spokeInst = new THREE.InstancedMesh(spokeGeo, spokeMat, totalBikes * 2);
  const frameInst = new THREE.InstancedMesh(tubeGeo, metalTintMat, totalBikes * 7);
  const barInst = new THREE.InstancedMesh(tubeGeo, ironMat, totalBikes);
  const saddleInst = new THREE.InstancedMesh(saddleGeo, ironMat, totalBikes);
  const basketInst = new THREE.InstancedMesh(basketGeo, ironMat, totalBikes);
  const rackInst = new THREE.InstancedMesh(rackLoopGeo, ironMat, totalBikes);

  wheelInst.castShadow = true;
  frameInst.castShadow = true;
  rackInst.castShadow = true;

  let wI = 0;
  let spI = 0;
  let fI = 0;
  let bI = 0;
  let bskI = 0;

  const segA = new THREE.Vector3();
  const segB = new THREE.Vector3();
  const segDir = new THREE.Vector3();
  const segMid = new THREE.Vector3();

  for (let i = 0; i < totalBikes; i++) {
    const bs = bikeSpots[i];
    const gy = groundHeightUV(bs.u, bs.v);
    recordGroundCheck(bs.u, bs.v, gy, 'bicycle');

    const rootQ = new THREE.Quaternion()
      .setFromAxisAngle(upAxis, bs.yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, bs.lean));
    const rootMat = new THREE.Matrix4().compose(new THREE.Vector3(bs.u, gy, bs.v), rootQ, new THREE.Vector3(1, 1, 1));

    const rLocal = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0.02, 0.5),
      new THREE.Quaternion().setFromAxisAngle(upAxis, Math.PI / 2),
      new THREE.Vector3(1, 1, 1)
    );
    rackInst.setMatrixAt(i, rootMat.clone().multiply(rLocal));

    for (const wz of [-0.52, 0.52]) {
      const wLocal = new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0.34, wz),
        new THREE.Quaternion().setFromAxisAngle(upAxis, Math.PI / 2),
        new THREE.Vector3(1, 1, 1)
      );
      const wMat = rootMat.clone().multiply(wLocal);
      wheelInst.setMatrixAt(wI++, wMat);
      spokeInst.setMatrixAt(spI++, wMat);
    }

    const shade = 0.28 + (i % 5) * 0.14;
    const col = new THREE.Color(shade, shade, shade);
    const placeSegment = (x1, y1, z1, x2, y2, z2) => {
      segA.set(x1, y1, z1);
      segB.set(x2, y2, z2);
      segDir.subVectors(segB, segA);
      const len = segDir.length();
      segDir.normalize();
      segMid.addVectors(segA, segB).multiplyScalar(0.5);
      const tq = new THREE.Quaternion().setFromUnitVectors(upAxis, segDir);
      const lm = new THREE.Matrix4().compose(segMid, tq, new THREE.Vector3(1, len, 1));
      frameInst.setMatrixAt(fI, rootMat.clone().multiply(lm));
      frameInst.setColorAt(fI, col);
      fI++;
    };

    placeSegment(0, 0.34, -0.05, 0, 0.87, -0.21);
    placeSegment(0, 0.81, -0.19, 0, 0.84, 0.35);
    placeSegment(0, 0.34, -0.05, 0, 0.7, 0.39);
    placeSegment(0, 0.34, 0.52, 0, 0.88, 0.34);
    placeSegment(0, 0.34, -0.52, 0, 0.34, -0.05);
    placeSegment(0, 0.34, -0.52, 0, 0.8, -0.19);
    placeSegment(0, 0.86, 0.34, 0, 1.0, 0.36);

    const hbLocal = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 1.0, 0.36),
      new THREE.Quaternion().setFromAxisAngle(zAxis, Math.PI / 2),
      new THREE.Vector3(1, 0.52, 1)
    );
    barInst.setMatrixAt(bI++, rootMat.clone().multiply(hbLocal));
    saddleInst.setMatrixAt(i, rootMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.9, -0.22)));

    if (i % 2 === 0) {
      basketInst.setMatrixAt(bskI++, rootMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.86, 0.48)));
    }
  }
  basketInst.count = bskI;
  if (frameInst.instanceColor) frameInst.instanceColor.needsUpdate = true;
  group.add(wheelInst, spokeInst, frameInst, barInst, saddleInst, basketInst, rackInst);

  // =========================================================================
  // 2. OUTDOOR SUMMER CAFÉS (S:t Eriks torg, Åkanten, BASTA, Fyristorg)
  // =========================================================================
  const cafeTables = [];
  // S:t Eriks torg plaza outside Saluhallen entrance
  for (let i = 0; i < 6; i++) {
    const cu = -43.5 - (i % 2) * 2.5;
    const cv = -41.5 + Math.floor(i / 2) * 3.8;
    cafeTables.push({ u: cu, v: cv, y: groundHeightUV(cu, cv), parasol: i % 2 === 0 });
  }
  // BASTA outdoor terrace along Östra Ågatan / S:t Persgatan
  for (let i = 0; i < 5; i++) {
    const cu = 21.8;
    const cv = 29.0 + i * 3.2;
    cafeTables.push({ u: cu, v: cv, y: groundHeightUV(cu, cv), parasol: i % 2 === 1 });
  }
  // Fyristorg Konditori tables
  for (let i = 0; i < 4; i++) {
    const cu = -27.5 + i * 3.2;
    const cv = 46.2;
    cafeTables.push({ u: cu, v: cv, y: groundHeightUV(cu, cv), parasol: i % 2 === 0 });
  }
  // Åkanten waterside timber terrace tables clear of Saluhallen river apse
  for (const [cu, cv] of [
    [-13.8, -44.2],
    [-13.8, -42.3],
    [-13.8, -29.8],
    [-13.8, -27.8],
  ]) {
    cafeTables.push({ u: cu, v: cv, y: groundHeightUV(cu, cv), parasol: cv < -40 });
  }

  const nT = cafeTables.length;
  const tblTopInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 14), woodBenchMat, nT);
  const tblLegInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.74, 8), ironMat, nT);
  const tblBaseInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.28, 0.04, 12), ironMat, nT);
  tblTopInst.castShadow = true;

  const nC = nT * 2;
  const chSeatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), woodBenchMat, nC);
  const chBackInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.42, 0.035), woodBenchMat, nC);
  const chLegInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.014, 0.45, 6), ironMat, nC * 4);

  const parasolTables = cafeTables.filter((t) => t.parasol);
  const parPoleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.028, 2.35, 8), woodBenchMat, parasolTables.length);
  const parCanInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1.48, 0.46, 8), fabricMat, parasolTables.length);
  parCanInst.castShadow = true;

  let chIdx = 0;
  let chLegIdx = 0;
  let pIdx = 0;
  const specialTableA = cafeTables[2]; // Coffee + open book outside Saluhallen on S:t Eriks torg
  const specialTableB = cafeTables[16]; // Glowing smartphone + espresso cup on Åkanten deck

  for (let i = 0; i < nT; i++) {
    const ct = cafeTables[i];
    recordGroundCheck(ct.u, ct.v, ct.y, 'cafe_table');
    tblTopInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 0.74, ct.v));
    tblLegInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 0.37, ct.v));
    tblBaseInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 0.02, ct.v));

    for (const side of [-1, 1]) {
      const pushedBack = (i === 2 || i === 16) && side === 1;
      const dist = pushedBack ? 0.92 : 0.64;
      const yaw = (side < 0 ? 0 : Math.PI) + (pushedBack ? 0.4 : (rng() - 0.5) * 0.2);
      const cu = ct.u + (pushedBack ? 0.14 : 0);
      const cv = ct.v + side * dist;
      const cq = new THREE.Quaternion().setFromAxisAngle(upAxis, yaw);
      const cBase = new THREE.Matrix4().compose(new THREE.Vector3(cu, ct.y, cv), cq, new THREE.Vector3(1, 1, 1));

      chSeatInst.setMatrixAt(chIdx, cBase.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.45, 0)));
      chBackInst.setMatrixAt(chIdx, cBase.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.67, -0.19)));
      chIdx++;
      for (const lx of [-0.18, 0.18]) {
        for (const lz of [-0.18, 0.18]) {
          chLegInst.setMatrixAt(chLegIdx++, cBase.clone().multiply(new THREE.Matrix4().makeTranslation(lx, 0.225, lz)));
        }
      }
    }

    if (ct.parasol) {
      parPoleInst.setMatrixAt(pIdx, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 1.18, ct.v));
      parCanInst.setMatrixAt(pIdx, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 2.38, ct.v));
      pIdx++;
    }
  }
  group.add(tblTopInst, tblLegInst, tblBaseInst, chSeatInst, chBackInst, chLegInst, parPoleInst, parCanInst);

  // Fluttering cartoon summer bunting pennants (vimplar) across S:t Eriks torg!
  {
    const buntingMat = texLib.makeMat('awningStripe', { repeat: 1, side: THREE.DoubleSide, unique: true });
    buntingMat.positionNode = Fn(() => {
      const p = positionLocal.toVar();
      const flutter = sin(time.mul(5.2).add(p.z.mul(2.4))).mul(0.11);
      const tipMask = float(0.22).sub(p.y).max(0.0).mul(2.4);
      p.x.addAssign(flutter.mul(tipMask));
      return p;
    })();
    buntingMat.needsUpdate = true;

    const penGeo = new THREE.ConeGeometry(0.22, 0.42, 3);
    penGeo.rotateX(Math.PI);
    const penCount = 24;
    const penInst = new THREE.InstancedMesh(penGeo, buntingMat, penCount);
    const u0 = -38.5;
    const v0 = -43.5;
    const u1 = -58.5;
    const v1 = -31.0;
    const mPen = new THREE.Matrix4();
    for (let i = 0; i < penCount; i++) {
      const t = (i + 0.5) / penCount;
      const sag = Math.sin(t * Math.PI) * 1.1;
      const pu = u0 + (u1 - u0) * t;
      const pv = v0 + (v1 - v0) * t;
      const py = 7.4 - sag;
      mPen.makeTranslation(pu, py, pv);
      penInst.setMatrixAt(i, mPen);
    }
    group.add(penInst);
  }

  // =========================================================================
  // 3. OPEN ICE-CREAM KIOSK ("GLASS"), POSTBOX & NOTICEBOARD ON S:T ERIKS TORG
  // =========================================================================
  {
    const kioskU = -48.5;
    const kioskV = -21.5;
    const kioskY = groundHeightUV(kioskU, kioskV);
    recordGroundCheck(kioskU, kioskV, kioskY, 'ice_cream_kiosk');

    const kiosk = new THREE.Group();
    kiosk.position.set(kioskU, kioskY, kioskV);
    kiosk.rotation.y = 0.35;

    const kBodyMat = texLib.makeMat('paintedMetal', { repeat: 2, color: 0xf4f2eb });
    const kRoofMat = texLib.makeMat('sheetMetalRoof', { repeat: 2 });
    const kBody = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.55, 2.2), kBodyMat);
    kBody.position.y = 1.275;
    kBody.castShadow = true;
    kiosk.add(kBody);

    const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.95, 0.06), kBodyMat);
    hatch.position.set(0, 1.98, 1.48);
    hatch.rotation.x = -1.15;
    kiosk.add(hatch);

    const kGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.95), texLib.makeEmissiveMat(0xfaf9f5, 1.4));
    kGlow.position.set(0, 1.45, 1.11);
    kiosk.add(kGlow);

    const kSign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.46, 0.08), texLib.makeSignMat('GLASS & KAFFE'));
    kSign.position.set(0, 2.42, 1.14);
    kiosk.add(kSign);

    const kRoof = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.95, 4), kRoofMat);
    kRoof.rotation.y = Math.PI / 4;
    kRoof.position.y = 3.0;
    kRoof.castShadow = true;
    kiosk.add(kRoof);
    group.add(kiosk);

    // Chalkboard menu outside Saluhallen entrance
    const mbU = -39.0;
    const mbV = -33.2;
    const mbY = groundHeightUV(mbU, mbV);
    recordGroundCheck(mbU, mbV, mbY, 'menu_board');
    const menuBoard = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 0.08), texLib.makeSignMat('DAGENS FIKA'));
    menuBoard.position.set(mbU, mbY + 0.5, mbV);
    menuBoard.rotation.y = -Math.PI / 2 + 0.3;
    menuBoard.castShadow = true;
    group.add(menuBoard);

    // PostNord yellow postlåda beside Saluhallen portal
    const pbU = -39.4;
    const pbV = -38.8;
    const pbGround = groundHeightUV(pbU, pbV);
    recordGroundCheck(pbU, pbV, pbGround, 'postbox');
    const postBox = new THREE.Group();
    const pbMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0xe6e0d2 });
    const pbLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.88, 10), ironMat);
    pbLeg.position.y = 0.44;
    const pbBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.36), pbMat);
    pbBody.position.y = 1.12;
    const pbRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.46, 10), pbMat);
    pbRoof.rotation.z = Math.PI / 2;
    pbRoof.position.y = 1.4;
    const pbBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.14), texLib.makeSignMat('POST'));
    pbBadge.rotation.y = Math.PI;
    pbBadge.position.set(0, 1.11, -0.184);
    postBox.add(pbLeg, pbBody, pbRoof, pbBadge);
    postBox.position.set(pbU, pbGround, pbV);
    postBox.rotation.y = Math.PI / 2;
    group.add(postBox);

    // Community Noticeboard (Anslagstavla) on S:t Eriks torg
    const nbU = -46.5;
    const nbV = -28.0;
    const nbGround = groundHeightUV(nbU, nbV);
    recordGroundCheck(nbU, nbV, nbGround, 'noticeboard');
    const board = new THREE.Group();
    const nbRoofMat = texLib.makeMat('sheetMetalRoof', { repeat: 1 });
    for (const px of [-0.88, 0.88]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.25, 0.11), woodBenchMat);
      post.position.set(px, 1.125, 0);
      board.add(post);
    }
    const nbBack = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.18, 0.08), woodCrateMat);
    nbBack.position.set(0, 1.56, 0);
    const nbFaceF = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 1.04), texLib.makeNoticeboardMat());
    nbFaceF.position.set(0, 1.56, 0.045);
    const nbFaceB = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 1.04), texLib.makeNoticeboardMat());
    nbFaceB.rotation.y = Math.PI;
    nbFaceB.position.set(0, 1.56, -0.045);
    const nbRoof = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.34, 4), nbRoofMat);
    nbRoof.rotation.y = Math.PI / 4;
    nbRoof.scale.set(1.2, 1.0, 0.42);
    nbRoof.position.set(0, 2.34, 0);
    board.add(nbBack, nbFaceF, nbFaceB, nbRoof);
    board.position.set(nbU, nbGround, nbV);
    board.rotation.y = 0.5;
    group.add(board);
  }

  // =========================================================================
  // 4. BENCHES, BOLLARDS, TRASH BINS, STREET LAMPS & SUMMER FLOWER URNS
  // =========================================================================
  const benchPositions = [
    { u: 12.6, v: -44.0, yaw: -Math.PI / 2 },
    { u: 12.6, v: -31.0, yaw: -Math.PI / 2 },
    { u: 12.6, v: -1.0, yaw: -Math.PI / 2 },
    { u: 12.6, v: 42.0, yaw: -Math.PI / 2 },
    { u: -6.2, v: 2.2, yaw: 0 }, // Kvarnholmen park tip overlooking Kvarnfallet & Dombron!
    { u: -23.0, v: -4.2, yaw: Math.PI / 2 }, // Kvarnparken next to stroller!
    { u: -23.0, v: -14.5, yaw: Math.PI / 2 },
    { u: -48.0, v: -36.0, yaw: Math.PI / 2 }, // S:t Eriks torg
    { u: -13.0, v: 39.0, yaw: Math.PI / 2 }, // Fyristorg riverside
    { u: -54.0, v: 21.5, yaw: Math.PI / 2 }, // Domkyrkoplan overlooking Domberget!
  ];

  const bSeatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 0.05, 0.46), woodBenchMat, benchPositions.length);
  const bBackInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 0.4, 0.05), woodBenchMat, benchPositions.length);
  const bLegInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.78, 0.5), ironMat, benchPositions.length * 2);
  bSeatInst.castShadow = true;
  bBackInst.castShadow = true;

  benchPositions.forEach((bp, i) => {
    const gy = groundHeightUV(bp.u, bp.v);
    recordGroundCheck(bp.u, bp.v, gy, 'bench');
    const bMat = new THREE.Matrix4().compose(
      new THREE.Vector3(bp.u, gy, bp.v),
      new THREE.Quaternion().setFromAxisAngle(upAxis, bp.yaw),
      new THREE.Vector3(1, 1, 1)
    );
    bSeatInst.setMatrixAt(i, bMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.45, 0)));
    bBackInst.setMatrixAt(i, bMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.72, -0.22)));
    bLegInst.setMatrixAt(i * 2, bMat.clone().multiply(new THREE.Matrix4().makeTranslation(-0.75, 0.39, 0)));
    bLegInst.setMatrixAt(i * 2 + 1, bMat.clone().multiply(new THREE.Matrix4().makeTranslation(0.75, 0.39, 0)));
  });
  group.add(bSeatInst, bBackInst, bLegInst);

  // Cast-iron Bollards
  const bollardSpots = [];
  for (let v = -32; v <= 52; v += 6.5) {
    if (v > 12 && v < 28) continue;
    bollardSpots.push([21.0, v]);
  }
  for (let v = -44; v <= -26; v += 4.5) bollardSpots.push([-39.2, v]);
  for (let v = 28; v <= 46; v += 6.0) bollardSpots.push([-13.2, v]);
  const bolInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 0.88, 10), ironMat, bollardSpots.length);
  const bolCapInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, 10, 8), ironMat, bollardSpots.length);
  bolInst.castShadow = false;
  bollardSpots.forEach(([bu, bv], i) => {
    const gy = groundHeightUV(bu, bv);
    recordGroundCheck(bu, bv, gy, 'bollard');
    bolInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(bu, gy + 0.44, bv));
    bolCapInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(bu, gy + 0.9, bv));
  });
  group.add(bolInst, bolCapInst);

  // Public Trash Bins
  const binSpots = [
    [12.2, -34.0],
    [12.2, 8.0],
    [19.5, 29.0],
    [-22.0, -7.0],
    [-40.5, -39.5],
    [-12.5, 32.0],
    [-53.5, 16.0],
  ];
  const binInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.19, 0.82, 10),
    texLib.makeMat('paintedMetal', { repeat: 1, color: 0x26322b }),
    binSpots.length
  );
  binInst.castShadow = true;
  binSpots.forEach(([bu, bv], i) => {
    const gy = groundHeightUV(bu, bv);
    recordGroundCheck(bu, bv, gy, 'trash_bin');
    binInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(bu, gy + 0.41, bv));
  });
  group.add(binInst);

  // Street Lampposts matching Dombron style across quays, S:t Eriks torg, Fyristorg & Domkyrkoplan
  const streetLampSpots = [
    [12.2, -48],
    [12.2, -20],
    [12.2, 4.0],
    [12.2, 36.0],
    [-12.2, -46.0],
    [-21.2, -22.0],
    [-21.2, -5.0],
    [-12.2, 34.0],
    [-12.2, 52.0],
    [-42.0, -45.5],
    [-42.0, -25.0],
    [-54.0, 10.0],
    [-54.0, 32.0],
  ];
  const sPostInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.13, 3.6, 10), ironMat, streetLampSpots.length);
  const sGlInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.12, 0.34, 6), lampGlassMat, streetLampSpots.length);
  const sCapInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.25, 0.24, 6), ironMat, streetLampSpots.length);
  sPostInst.castShadow = true;

  const streetLights = [];
  streetLampSpots.forEach(([lu, lv], i) => {
    const gy = groundHeightUV(lu, lv);
    recordGroundCheck(lu, lv, gy, 'street_lamp');
    sPostInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(lu, gy + 1.8, lv));
    sGlInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(lu, gy + 3.77, lv));
    sCapInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(lu, gy + 4.04, lv));
  });
  group.add(sPostInst, sGlInst, sCapInst);

  // Summer Flower Urns
  const urnSpots = [
    [-39.2, -39.5],
    [-39.2, -32.2],
    [15.6, BRIDGE_CENTER_V - 5.8],
    [15.6, BRIDGE_CENTER_V + 5.8],
    [-15.6, BRIDGE_CENTER_V - 5.8],
    [-15.6, BRIDGE_CENTER_V + 5.8],
    [-52.0, -10.5],
    [-52.0, -6.5],
  ];
  const urnInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.24, 0.56, 12), potMat, urnSpots.length);
  urnInst.castShadow = true;
  const urnFlowerInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.75, 0.58), flowerMat, urnSpots.length * 3);
  urnSpots.forEach(([uu, uvCoord], i) => {
    const gy = groundHeightUV(uu, uvCoord);
    recordGroundCheck(uu, uvCoord, gy, 'flower_urn');
    urnInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(uu, gy + 0.28, uvCoord));
    for (let k = 0; k < 3; k++) {
      const fq = new THREE.Quaternion().setFromAxisAngle(upAxis, (k / 3) * Math.PI);
      urnFlowerInst.setMatrixAt(
        i * 3 + k,
        new THREE.Matrix4().compose(new THREE.Vector3(uu, gy + 0.68, uvCoord), fq, new THREE.Vector3(1, 1, 1))
      );
    }
  });
  group.add(urnInst, urnFlowerInst);

  // Sparse linden bract summer litter near Saluhallen entrance & quays
  const litterCount = Math.round(140 * density);
  const litterGeo = new THREE.PlaneGeometry(0.24, 0.24);
  litterGeo.rotateX(-Math.PI / 2);
  const litterInst = new THREE.InstancedMesh(litterGeo, litterMat, litterCount);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < litterCount; i++) {
    const lu = i % 2 === 0 ? -39.2 + (rng() - 0.5) * 1.4 : 11.8 + rng() * 1.5;
    const lv = i % 2 === 0 ? -44.0 + rng() * 18.0 : -45.0 + rng() * 25.0;
    const gy = groundHeightUV(lu, lv);
    const lq = new THREE.Quaternion().setFromAxisAngle(upAxis, rng() * Math.PI * 2);
    const sc = 0.75 + rng() * 0.65;
    m4.compose(new THREE.Vector3(lu, gy + 0.01, lv), lq, new THREE.Vector3(sc, 1, sc));
    litterInst.setMatrixAt(i, m4);
  }
  group.add(litterInst);

  // =========================================================================
  // 5. SUBTLE "VANISHED 5 MINUTES AGO" NARRATIVE TRACES
  // =========================================================================
  const traces = new THREE.Group();
  traces.name = 'vanished_traces';
  const ceramicMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0xf7f5ee });
  const coffeeMat = texLib.makeMat('woodVarnished', { repeat: 1, color: 0x3b2c20 });
  const coverMat = texLib.makeMat('fabric', { repeat: 1, color: 0x455866 });

  if (specialTableA) {
    const ty = specialTableA.y + 0.76;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.034, 0.08, 10), ceramicMat);
    cup.position.set(specialTableA.u - 0.14, ty + 0.04, specialTableA.v + 0.08);
    const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.01, 10), coffeeMat);
    coffee.position.set(specialTableA.u - 0.14, ty + 0.06, specialTableA.v + 0.08);
    const bookBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.17), coverMat);
    bookBase.position.set(specialTableA.u + 0.14, ty + 0.007, specialTableA.v - 0.05);
    bookBase.rotation.y = 0.4;
    traces.add(cup, coffee, bookBase);
  }

  const phoneWorld = specialTableB ? toXZ(specialTableB.u, specialTableB.v) : { x: 0, z: 0 };
  if (specialTableB) {
    const ty = specialTableB.y + 0.76;
    const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.16), ironMat);
    phoneBody.position.set(specialTableB.u + 0.06, ty + 0.006, specialTableB.v + 0.08);
    const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.14), phoneGlowMat);
    phoneScreen.rotation.x = -Math.PI / 2;
    phoneScreen.position.set(specialTableB.u + 0.06, ty + 0.013, specialTableB.v + 0.08);
    traces.add(phoneBody, phoneScreen);
  }

  // Baby stroller in Kvarnparken overlooking Kvarnfallet
  {
    const su = -23.0;
    const sv = -2.2;
    const gy = groundHeightUV(su, sv);
    recordGroundCheck(su, sv, gy, 'stroller');
    const st = new THREE.Group();
    st.position.set(su, gy, sv);
    st.rotation.y = Math.PI / 2;
    const strollerCloth = texLib.makeMat('fabric', { repeat: 1, color: 0x353b42 });
    const bassinet = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.88), strollerCloth);
    bassinet.position.y = 0.62;
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.52, 10, 1, false, 0, Math.PI), strollerCloth);
    hood.rotation.z = Math.PI / 2;
    hood.position.set(0, 0.78, -0.22);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 6, 12, Math.PI), ironMat);
    handle.position.set(0, 0.88, -0.46);
    handle.rotation.x = -0.5;
    for (const wx of [-0.26, 0.26]) {
      for (const wz of [-0.32, 0.32]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 6, 12), ironMat);
        w.rotation.y = Math.PI / 2;
        w.position.set(wx, 0.16, wz);
        st.add(w);
      }
    }
    st.add(bassinet, hood, handle);
    traces.add(st);
  }

  // Dog leash tied to Östra Ågatan bollard
  {
    const lu = 21.0;
    const lv = -19.0;
    const gy = groundHeightUV(lu, lv);
    const leashMat = texLib.makeMat('fabric', { repeat: 1, color: 0x523c34 });
    const collarLoop = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 6, 14), leashMat);
    collarLoop.rotation.x = Math.PI / 2;
    collarLoop.position.set(lu, gy + 0.58, lv);
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.95, 6), leashMat);
    strap.position.set(lu - 0.24, gy + 0.28, lv + 0.22);
    strap.rotation.set(0.55, 0, 0.58);
    traces.add(collarLoop, strap);
  }

  // Grocery basket outside Saluhallen SW portal
  {
    const bu = -38.8;
    const bv = -39.4;
    const gy = groundHeightUV(bu, bv);
    recordGroundCheck(bu, bv, gy, 'shopping_basket');
    const bsk = new THREE.Group();
    bsk.position.set(bu, gy, bv);
    bsk.rotation.y = 0.4;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.28), woodCrateMat);
    box.position.y = 0.09;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.014, 6, 12, Math.PI), ironMat);
    handle.rotation.y = Math.PI / 2;
    handle.position.y = 0.19;
    bsk.add(box, handle);
    traces.add(bsk);
  }

  // Fishing rod leaning by East Quay stair
  {
    const fu = 11.45;
    const fv = -11.5;
    const gy = groundHeightUV(fu, fv);
    recordGroundCheck(fu, fv, gy, 'tackle_box');
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.02, 2.25, 6), woodCrateMat);
    rod.position.set(fu + 0.16, gy + 1.05, fv);
    rod.rotation.z = 0.24;
    const tackle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.22), ironMat);
    tackle.position.set(fu + 0.42, gy + 0.1, fv + 0.2);
    traces.add(rod, tackle);
  }

  group.add(traces);
  // Merge static props (kiosk, postbox, noticeboard, traces) per material
  batchGroupByMaterial(group);
  urbanGroup.add(group);

  const radioWorld = toXZ(-43.5, -36.0);

  function syncSettings(s) {
    const mul = s.lampIntensity;
    lampGlassMat.emissiveIntensity = 1.9 * mul;
    festoonBulbMat.emissiveIntensity = 2.2 * mul;
    for (const l of streetLights) l.intensity = 2.8 * mul;
  }

  return {
    group,
    groundAuditList,
    bikeCount: totalBikes,
    radioPos: new THREE.Vector3(radioWorld.x, 3.8, radioWorld.z),
    phonePos: new THREE.Vector3(phoneWorld.x, TERRACE_Y + 0.8, phoneWorld.z),
    syncSettings,
  };
}
