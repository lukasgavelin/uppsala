import * as THREE from 'three/webgpu';
import { createRng } from './textures.js';
import {
  COPING_Y,
  EAST_STAIR,
  GUTTER_Y,
  QUAY_HALF_W,
  SALUHALL_TERRACE,
  SIDEWALK_Y,
  TERRACE_Y,
  WEST_STAIR,
  groundHeightUV,
  toXZ,
} from './world.js';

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

  const lampGlassMat = texLib.makeEmissiveMat(0xffd28c, 1.9 * (settings.lampIntensity || 1));
  const festoonBulbMat = texLib.makeEmissiveMat(0xffd082, 2.2 * (settings.lampIntensity || 1));
  const phoneGlowMat = texLib.makeEmissiveMat(0xaad4ff, 1.8);

  const groundAuditList = [];
  const recordGroundCheck = (u, v, y, label) => {
    groundAuditList.push({ u, v, y, expectedY: groundHeightUV(u, v), label });
  };

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();
  const rng = createRng(7474);
  const density = settings.clutterDensity || 1.0;

  // =========================================================================
  // 1. 54+ PARKED BICYCLES + STEEL RACKS (InstancedMesh parts)
  // =========================================================================
  const bikeSpots = [];
  // Row A1 & A2: Flanking Saluhallen North Plaza entrance (keep central portal approach completely clear!)
  for (let i = 0; i < 6; i++) {
    bikeSpots.push({ u: 20.4 + i * 0.82, v: 7.2, yaw: (rng() - 0.5) * 0.14, lean: (rng() - 0.5) * 0.08 });
  }
  for (let i = 0; i < 7; i++) {
    bikeSpots.push({ u: 33.0 + i * 0.82, v: 7.2, yaw: (rng() - 0.5) * 0.14, lean: (rng() - 0.5) * 0.08 });
  }
  // Row B: S:t Eriks torg North edge (16 bikes)
  for (let i = 0; i < 16; i++) {
    bikeSpots.push({ u: 21.5 + i * 0.96, v: -39.2, yaw: Math.PI + (rng() - 0.5) * 0.16, lean: (rng() - 0.5) * 0.08 });
  }
  // Row C: Near East Dombron / Östra Ågatan (10 bikes)
  for (let i = 0; i < 10; i++) {
    bikeSpots.push({ u: 16.5, v: -12.5 - i * 1.05, yaw: -Math.PI / 2 + (rng() - 0.5) * 0.16, lean: (rng() - 0.5) * 0.08 });
  }
  // Row D: Västra Ågatan racks (12 bikes)
  for (let i = 0; i < 12; i++) {
    bikeSpots.push({ u: -18.2, v: -11.0 - i * 1.02, yaw: Math.PI / 2 + (rng() - 0.5) * 0.16, lean: (rng() - 0.5) * 0.08 });
  }
  // Row E: East Square racks (8 bikes)
  for (let i = 0; i < 8; i++) {
    bikeSpots.push({ u: 50.6, v: -34.0 + i * 1.02, yaw: -Math.PI / 2 + (rng() - 0.5) * 0.14, lean: (rng() - 0.5) * 0.08 });
  }
  // "5 minutes ago" unlocked bike resting askew beside rack!
  bikeSpots.push({ u: 32.1, v: 6.1, yaw: 0.75, lean: 0.22 });

  const totalBikes = Math.max(40, Math.round(bikeSpots.length * Math.min(1, density + 0.1)));
  const bikeColors = [0x264635, 0x7b2c32, 0xe8e0cf, 0x22364d, 0x242629, 0xc79238, 0x456b7a];

  // Instanced bike sub-meshes (diamond frame + stays + spoked wheels + contoured saddle)
  const spokeMat = texLib.makeMat('bikeSpokes', {
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    metalness: 0.72,
    roughness: 0.35,
  });
  const wheelGeo = new THREE.TorusGeometry(0.32, 0.032, 8, 20);
  const spokeGeo = new THREE.CircleGeometry(0.305, 16);
  const tubeGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 6);
  const saddleGeo = new THREE.CapsuleGeometry(0.055, 0.14, 4, 8);
  saddleGeo.rotateX(Math.PI / 2);
  saddleGeo.scale(1.05, 0.52, 1.0);
  const basketGeo = new THREE.BoxGeometry(0.32, 0.2, 0.24);
  const rackLoopGeo = new THREE.TorusGeometry(0.35, 0.02, 6, 12, Math.PI);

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

  const upAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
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
    const rootPos = new THREE.Vector3(bs.u, gy, bs.v);
    const rootMat = new THREE.Matrix4().compose(rootPos, rootQ, new THREE.Vector3(1, 1, 1));

    // Rack loop centered on front wheel
    const rLocal = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0.02, 0.5),
      new THREE.Quaternion().setFromAxisAngle(upAxis, Math.PI / 2),
      new THREE.Vector3(1, 1, 1)
    );
    rackInst.setMatrixAt(i, rootMat.clone().multiply(rLocal));

    // Front & rear wheels + spoke discs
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

    const col = new THREE.Color(bikeColors[i % bikeColors.length]);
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

    // Complete frame diamond + rear triangle + handlebar stem
    placeSegment(0, 0.34, -0.05, 0, 0.87, -0.21); // Seat tube + seatpost
    placeSegment(0, 0.81, -0.19, 0, 0.84, 0.35);  // Top tube
    placeSegment(0, 0.34, -0.05, 0, 0.70, 0.39);  // Down tube
    placeSegment(0, 0.34, 0.52, 0, 0.88, 0.34);   // Front fork & head tube
    placeSegment(0, 0.34, -0.52, 0, 0.34, -0.05); // Chainstays
    placeSegment(0, 0.34, -0.52, 0, 0.80, -0.19); // Seatstays
    placeSegment(0, 0.86, 0.34, 0, 1.00, 0.36);   // Handlebar stem

    // Handlebar crossbar
    const hbLocal = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 1.0, 0.36),
      new THREE.Quaternion().setFromAxisAngle(zAxis, Math.PI / 2),
      new THREE.Vector3(1, 0.52, 1)
    );
    barInst.setMatrixAt(bI++, rootMat.clone().multiply(hbLocal));

    // Contoured saddle
    const sdLocal = new THREE.Matrix4().makeTranslation(0, 0.90, -0.22);
    saddleInst.setMatrixAt(i, rootMat.clone().multiply(sdLocal));

    // Front wire basket on ~50% of bikes
    if (i % 2 === 0) {
      const bkLocal = new THREE.Matrix4().makeTranslation(0, 0.86, 0.48);
      basketInst.setMatrixAt(bskI++, rootMat.clone().multiply(bkLocal));
    }
  }
  basketInst.count = bskI;
  if (frameInst.instanceColor) frameInst.instanceColor.needsUpdate = true;
  group.add(wheelInst, spokeInst, frameInst, barInst, saddleInst, basketInst, rackInst);

  // =========================================================================
  // 2. OUTDOOR SUMMER CAFÉS (Saluhallen River Terrace + Konditori on Square)
  // =========================================================================
  const cafeTables = [];
  // Saluhallen riverside terrace (TERRACE_Y = 0.22)
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 2; col++) {
      cafeTables.push({
        u: 15.6 + col * 2.4,
        v: 14.8 + row * 4.4,
        y: TERRACE_Y,
        parasol: row % 2 === 0 && col === 0,
        tableIdx: cafeTables.length,
      });
    }
  }
  // Konditori sidewalk terrace on North S:t Eriks torg
  for (let i = 0; i < 5; i++) {
    cafeTables.push({
      u: 22.8 + i * 2.55,
      v: -39.5,
      y: 0.0,
      parasol: i % 2 === 1,
      tableIdx: cafeTables.length,
    });
  }
  // Café Åkanten sidewalk bistro tables outside west corner block (west_north_1)
  for (const cv of [-25.8, -22.6, -19.0, -12.8]) {
    cafeTables.push({
      u: -20.0,
      v: cv,
      y: groundHeightUV(-20.0, cv),
      parasol: false,
      tableIdx: cafeTables.length,
    });
  }

  const tblTopGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.04, 14);
  const tblLegGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.74, 8);
  const tblBaseGeo = new THREE.CylinderGeometry(0.26, 0.28, 0.04, 12);
  const chairSeatGeo = new THREE.BoxGeometry(0.42, 0.04, 0.42);
  const chairBackGeo = new THREE.BoxGeometry(0.42, 0.42, 0.035);
  const chairLegGeo = new THREE.CylinderGeometry(0.018, 0.014, 0.45, 6);
  const parasolPoleGeo = new THREE.CylinderGeometry(0.025, 0.025, 2.35, 8);
  const parasolConeGeo = new THREE.ConeGeometry(1.45, 0.45, 8);

  const nT = cafeTables.length;
  const tblTopInst = new THREE.InstancedMesh(tblTopGeo, woodBenchMat, nT);
  const tblLegInst = new THREE.InstancedMesh(tblLegGeo, ironMat, nT);
  const tblBaseInst = new THREE.InstancedMesh(tblBaseGeo, ironMat, nT);
  tblTopInst.castShadow = true;
  tblTopInst.receiveShadow = true;

  const nC = nT * 2;
  const chSeatInst = new THREE.InstancedMesh(chairSeatGeo, woodBenchMat, nC);
  const chBackInst = new THREE.InstancedMesh(chairBackGeo, woodBenchMat, nC);
  const chLegInst = new THREE.InstancedMesh(chairLegGeo, ironMat, nC * 4);
  chSeatInst.castShadow = true;
  chBackInst.castShadow = true;

  const parasolTables = cafeTables.filter((t) => t.parasol);
  const parPoleInst = new THREE.InstancedMesh(parasolPoleGeo, woodBenchMat, parasolTables.length);
  const parCanInst = new THREE.InstancedMesh(parasolConeGeo, fabricMat, parasolTables.length);
  parCanInst.castShadow = true;
  parCanInst.receiveShadow = true;

  let chIdx = 0;
  let chLegIdx = 0;
  let pIdx = 0;

  // Track special café tables for "5 minutes ago" props
  const specialTableA = cafeTables[2]; // Coffee cup, pastry plate, open book
  const specialTableB = cafeTables[5]; // Glowing smartphone + espresso cup + sunglasses

  for (let i = 0; i < nT; i++) {
    const ct = cafeTables[i];
    recordGroundCheck(ct.u, ct.v, ct.y, 'cafe_table');
    tblTopInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 0.74, ct.v));
    tblLegInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 0.37, ct.v));
    tblBaseInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 0.02, ct.v));

    // Two chairs per table; push one chair back casually on table 2 & 5!
    for (const side of [-1, 1]) {
      const pushedBack = (i === 2 || i === 5) && side === 1;
      const dist = pushedBack ? 0.92 : 0.64;
      const yaw = (side < 0 ? 0 : Math.PI) + (pushedBack ? 0.42 : (rng() - 0.5) * 0.2);
      const cu = ct.u + (pushedBack ? 0.14 : 0);
      const cv = ct.v + side * dist;
      const cq = new THREE.Quaternion().setFromAxisAngle(upAxis, yaw);
      const cBase = new THREE.Matrix4().compose(new THREE.Vector3(cu, ct.y, cv), cq, new THREE.Vector3(1, 1, 1));

      chSeatInst.setMatrixAt(chIdx, cBase.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.45, 0)));
      chBackInst.setMatrixAt(chIdx, cBase.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.67, -0.19)));
      chIdx++;

      for (const lx of [-0.18, 0.18]) {
        for (const lz of [-0.18, 0.18]) {
          chLegInst.setMatrixAt(
            chLegIdx++,
            cBase.clone().multiply(new THREE.Matrix4().makeTranslation(lx, 0.225, lz))
          );
        }
      }
    }

    if (ct.parasol) {
      parPoleInst.setMatrixAt(pIdx, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 1.18, ct.v));
      parCanInst.setMatrixAt(pIdx, new THREE.Matrix4().makeTranslation(ct.u, ct.y + 2.38, ct.v));
      parCanInst.setColorAt(pIdx, new THREE.Color(pIdx % 2 === 0 ? 0xf2ead9 : 0xe8dcc4));
      pIdx++;
    }
  }
  if (parCanInst.instanceColor) parCanInst.instanceColor.needsUpdate = true;
  group.add(tblTopInst, tblLegInst, tblBaseInst, chSeatInst, chBackInst, chLegInst, parPoleInst, parCanInst);

  // Festoon string lights (ljusslingor) over Saluhallen riverside terrace!
  const festoonPts = [
    [14.4, 3.2, 13.5],
    [19.8, 3.6, 16.5],
    [14.4, 3.2, 21.5],
    [19.8, 3.6, 25.5],
    [14.4, 3.2, 30.5],
    [19.8, 3.6, 34.5],
  ];
  const festPostMats = [];
  const bulbMats = [];
  for (let i = 0; i < festoonPts.length; i++) {
    const [pu, py, pv] = festoonPts[i];
    if (pu < 16) {
      festPostMats.push(new THREE.Matrix4().makeTranslation(pu, TERRACE_Y + py * 0.5, pv));
    }
    if (i < festoonPts.length - 1) {
      const [u0, y0, v0] = festoonPts[i];
      const [u1, y1, v1] = festoonPts[i + 1];
      for (let b = 0; b <= 7; b++) {
        const t = b / 7;
        const sag = Math.sin(t * Math.PI) * 0.35;
        bulbMats.push(
          new THREE.Matrix4().makeTranslation(
            u0 + (u1 - u0) * t,
            TERRACE_Y + y0 + (y1 - y0) * t - sag,
            v0 + (v1 - v0) * t
          )
        );
      }
    }
  }
  const fPostInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.04, 3.2, 8), ironMat, festPostMats.length);
  festPostMats.forEach((m, i) => fPostInst.setMatrixAt(i, m));
  const fBulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), festoonBulbMat, bulbMats.length);
  bulbMats.forEach((m, i) => fBulbInst.setMatrixAt(i, m));
  group.add(fPostInst, fBulbInst);

  // =========================================================================
  // 3. OPEN ICE-CREAM KIOSK ("GLASS") & CHALKBOARD SIGN ON S:T ERIKS TORG
  // =========================================================================
  {
    const kiosk = new THREE.Group();
    kiosk.position.set(41.5, 0.0, -18.5);
    kiosk.rotation.y = -0.35;
    recordGroundCheck(41.5, -18.5, 0.0, 'ice_cream_kiosk');

    const kBodyMat = texLib.makeMat('paintedMetal', { repeat: 2, color: 0xe9e2cf });
    const kRoofMat = texLib.makeMat('sheetMetalRoof', { repeat: 2 });
    const kBody = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.55, 2.2), kBodyMat);
    kBody.position.y = 1.275;
    kBody.castShadow = true;
    kBody.receiveShadow = true;
    kiosk.add(kBody);

    // Propped-open serving hatch (left open 5 minutes ago!)
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.95, 0.06), kBodyMat);
    hatch.position.set(0, 1.98, 1.48);
    hatch.rotation.x = -1.15;
    hatch.castShadow = true;
    kiosk.add(hatch);

    // Warm lit kiosk interior counter
    const kGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.95), texLib.makeEmissiveMat(0xffd089, 1.4));
    kGlow.position.set(0, 1.45, 1.11);
    kiosk.add(kGlow);

    const kSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.42, 0.06),
      texLib.makeSignMat('GLASS & KAFFE', '#254a3a', '#f6e7c1', '#d8b46a')
    );
    kSign.position.set(0, 2.42, 1.13);
    kiosk.add(kSign);

    const kRoof = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.9, 4), kRoofMat);
    kRoof.rotation.y = Math.PI / 4;
    kRoof.position.y = 2.98;
    kRoof.castShadow = true;
    kiosk.add(kRoof);

    group.add(kiosk);

    // Chalkboard A-frame outside Konditori / Saluhallen
    const menuBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.98, 0.08),
      texLib.makeSignMat('DAGENS KAFFE', '#232826', '#f2efe6', '#8a623c')
    );
    menuBoard.position.set(18.6, 0.49, 10.6);
    menuBoard.rotation.y = -0.45;
    menuBoard.castShadow = true;
    recordGroundCheck(18.6, 10.6, groundHeightUV(18.6, 10.6), 'menu_board');
    group.add(menuBoard);

    // Classic Swedish yellow/red PostNord postlåda near Saluhallen entrance
    const postBox = new THREE.Group();
    const pbGround = groundHeightUV(25.7, 8.9);
    const pbYellowMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0xe6b525 });
    const pbAccentMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0x1e355e });
    const pbLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.88, 10), ironMat);
    pbLeg.position.y = 0.44;
    pbLeg.castShadow = true;
    const pbBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.36), pbYellowMat);
    pbBody.position.y = 1.12;
    pbBody.castShadow = true;
    const pbRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.46, 10), pbYellowMat);
    pbRoof.rotation.z = Math.PI / 2;
    pbRoof.position.y = 1.40;
    const pbSlot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.05), pbAccentMat);
    pbSlot.position.set(0, 1.32, -0.175);
    const pbBadge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.14),
      texLib.makeSignMat('POST', '#1e355e', '#f4c842', '#d23b2c')
    );
    pbBadge.rotation.y = Math.PI;
    pbBadge.position.set(0, 1.11, -0.184);
    postBox.add(pbLeg, pbBody, pbRoof, pbSlot, pbBadge);
    postBox.position.set(25.7, pbGround, 8.9);
    postBox.rotation.y = -0.18;
    recordGroundCheck(25.7, 8.9, pbGround, 'postbox');
    group.add(postBox);

    // Community timber noticeboard (anslagstavla) on S:t Eriks torg
    const board = new THREE.Group();
    const nbGround = groundHeightUV(24.6, -7.8);
    const nbRoofMat = texLib.makeMat('sheetMetalRoof', { repeat: 1, color: 0x26292e });
    for (const px of [-0.88, 0.88]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.25, 0.11), woodBenchMat);
      post.position.set(px, 1.125, 0);
      post.castShadow = true;
      board.add(post);
    }
    const nbBack = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.18, 0.08), woodCrateMat);
    nbBack.position.set(0, 1.56, 0);
    nbBack.castShadow = true;
    const nbFaceFront = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 1.04), texLib.makeNoticeboardMat());
    nbFaceFront.position.set(0, 1.56, 0.044);
    const nbFaceBack = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 1.04), texLib.makeNoticeboardMat());
    nbFaceBack.rotation.y = Math.PI;
    nbFaceBack.position.set(0, 1.56, -0.044);
    const nbRoof = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.34, 4), nbRoofMat);
    nbRoof.rotation.y = Math.PI / 4;
    nbRoof.scale.set(1.2, 1.0, 0.42);
    nbRoof.position.set(0, 2.34, 0);
    nbRoof.castShadow = true;
    board.add(nbBack, nbFaceFront, nbFaceBack, nbRoof);
    board.position.set(24.6, nbGround, -7.8);
    board.rotation.y = 0.35;
    recordGroundCheck(24.6, -7.8, nbGround, 'noticeboard');
    group.add(board);
  }

  // =========================================================================
  // 4. BENCHES, BOLLARDS, TRASH BINS, STREET LAMPS & SUMMER FLOWER URNS
  // =========================================================================
  // Riverside wooden benches
  const benchPositions = [
    { u: 12.6, v: -37.0, yaw: -Math.PI / 2 },
    { u: 12.6, v: -29.0, yaw: -Math.PI / 2 }, // Next to stroller!
    { u: 12.6, v: -11.5, yaw: -Math.PI / 2 },
    { u: 12.6, v: 46.5, yaw: -Math.PI / 2 },
    { u: 28.0, v: -24.0, yaw: 0 },
    { u: 37.0, v: -24.0, yaw: 0 },
    { u: -12.6, v: -28.0, yaw: Math.PI / 2 },
    { u: -12.6, v: -17.5, yaw: Math.PI / 2 },
    { u: -12.6, v: 10.0, yaw: Math.PI / 2 },
    { u: -12.6, v: 30.0, yaw: Math.PI / 2 },
  ];

  const bSlatGeo = new THREE.BoxGeometry(1.75, 0.045, 0.46);
  const bBackGeo = new THREE.BoxGeometry(1.75, 0.4, 0.045);
  const bLegGeo = new THREE.BoxGeometry(0.06, 0.78, 0.5);

  const bSeatInst = new THREE.InstancedMesh(bSlatGeo, woodBenchMat, benchPositions.length);
  const bBackInst = new THREE.InstancedMesh(bBackGeo, woodBenchMat, benchPositions.length);
  const bLegInst = new THREE.InstancedMesh(bLegGeo, ironMat, benchPositions.length * 2);
  bSeatInst.castShadow = true;
  bSeatInst.receiveShadow = true;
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

  // Cast-iron Uppsala Bollards (pollare)
  const bollardSpots = [];
  for (let v = -40; v <= 6; v += 5.5) bollardSpots.push([19.2, v]);
  for (let u = 21; u <= 50; u += 5.8) bollardSpots.push([u, -40.8]);
  for (let v = 10; v <= 48; v += 6.0) bollardSpots.push([19.2, v]);
  for (let v = -40; v <= 42; v += 8.0) {
    if (Math.abs(v) > 8) bollardSpots.push([-19.2, v]);
  }
  const bolGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.88, 10);
  const bolCapGeo = new THREE.SphereGeometry(0.095, 10, 8);
  const bolInst = new THREE.InstancedMesh(bolGeo, ironMat, bollardSpots.length);
  const bolCapInst = new THREE.InstancedMesh(bolCapGeo, ironMat, bollardSpots.length);
  bolInst.castShadow = true;
  bollardSpots.forEach(([bu, bv], i) => {
    const gy = groundHeightUV(bu, bv);
    recordGroundCheck(bu, bv, gy, 'bollard');
    bolInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(bu, gy + 0.44, bv));
    bolCapInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(bu, gy + 0.9, bv));
  });
  group.add(bolInst, bolCapInst);

  // Public Trash Bins (clean, dark green/black)
  const binSpots = [
    [12.2, -33.0],
    [14.8, -13.2],
    [12.2, 8.2],
    [19.5, 9.0],
    [35.0, -39.8],
    [47.5, -16.0],
    [-12.2, -22.0],
    [-12.2, 12.8],
    [-19.6, -12.0],
    [-19.6, 26.0],
  ];
  const binGeo = new THREE.CylinderGeometry(0.22, 0.19, 0.82, 10);
  const binMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0x1e3529 });
  const binInst = new THREE.InstancedMesh(binGeo, binMat, binSpots.length);
  binInst.castShadow = true;
  binSpots.forEach(([bu, bv], i) => {
    const gy = groundHeightUV(bu, bv);
    recordGroundCheck(bu, bv, gy, 'trash_bin');
    binInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(bu, gy + 0.41, bv));
  });
  group.add(binInst);

  // Street Lampposts matching Dombron style along quays & square
  const streetLampSpots = [
    [12.2, -48],
    [12.2, -25],
    [12.2, 15],
    [12.2, 39],
    [25.5, -29],
    [41.0, -29],
    [45.0, -6],
    [23.5, 4.5],
    [-12.2, -46],
    [-12.2, -20],
    [-12.2, 11],
    [-12.2, 39],
  ];
  const sPostGeo = new THREE.CylinderGeometry(0.055, 0.13, 3.6, 10);
  const sGlGeo = new THREE.CylinderGeometry(0.18, 0.12, 0.34, 6);
  const sCapGeo = new THREE.ConeGeometry(0.24, 0.22, 6);

  const sPostInst = new THREE.InstancedMesh(sPostGeo, ironMat, streetLampSpots.length);
  const sGlInst = new THREE.InstancedMesh(sGlGeo, lampGlassMat, streetLampSpots.length);
  const sCapInst = new THREE.InstancedMesh(sCapGeo, ironMat, streetLampSpots.length);
  sPostInst.castShadow = true;

  const streetLights = [];
  streetLampSpots.forEach(([lu, lv], i) => {
    const gy = groundHeightUV(lu, lv);
    recordGroundCheck(lu, lv, gy, 'street_lamp');
    sPostInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(lu, gy + 1.8, lv));
    sGlInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(lu, gy + 3.77, lv));
    sCapInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(lu, gy + 4.04, lv));

    // Add gentle PointLights on key square lamps
    if (i === 4 || i === 5 || i === 7) {
      const pl = new THREE.PointLight(0xffb55a, 2.8 * (settings.lampIntensity || 1), 15, 1.7);
      pl.position.set(lu, gy + 3.75, lv);
      group.add(pl);
      streetLights.push(pl);
    }
  });
  group.add(sPostInst, sGlInst, sCapInst);

  // Terracotta & Cast-Iron Summer Flower Urns (blomurnor)
  const urnSpots = [
    [21.2, 8.6],
    [36.8, 8.6],
    [14.8, 12.4],
    [14.8, 37.0],
    [15.6, -5.8],
    [15.6, 5.8],
    [-15.6, -5.8],
    [-15.6, 5.8],
    [24.0, -37.5],
    [35.0, -37.5],
    [40.0, -16.8],
    [40.0, -20.2],
  ];
  const urnGeo = new THREE.CylinderGeometry(0.36, 0.24, 0.56, 12);
  const urnInst = new THREE.InstancedMesh(urnGeo, potMat, urnSpots.length);
  urnInst.castShadow = true;
  const urnFlowerGeo = new THREE.PlaneGeometry(0.75, 0.58);
  const urnFlowerInst = new THREE.InstancedMesh(urnFlowerGeo, flowerMat, urnSpots.length * 3);

  urnSpots.forEach(([uu, uv], i) => {
    const gy = groundHeightUV(uu, uv);
    recordGroundCheck(uu, uv, gy, 'flower_urn');
    urnInst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(uu, gy + 0.28, uv));
    for (let k = 0; k < 3; k++) {
      const fq = new THREE.Quaternion().setFromAxisAngle(upAxis, (k / 3) * Math.PI);
      urnFlowerInst.setMatrixAt(
        i * 3 + k,
        new THREE.Matrix4().compose(new THREE.Vector3(uu, gy + 0.68, uv), fq, new THREE.Vector3(1, 1, 1))
      );
    }
  });
  group.add(urnInst, urnFlowerInst);

  // =========================================================================
  // 5. HIGH-SUMMER GUTTER & STAIR DRIFTS (Clustered linden bracts "lindblomsfjäll")
  // =========================================================================
  const litterCount = Math.round(960 * density);
  const litterGeo = new THREE.PlaneGeometry(0.24, 0.24);
  litterGeo.rotateX(-Math.PI / 2);
  const litterInst = new THREE.InstancedMesh(litterGeo, litterMat, litterCount);
  let li = 0;
  while (li < litterCount) {
    const bucket = rng();
    let cu, cv;
    let spread = 0.55;
    if (bucket < 0.32) {
      cu = 18.8 + rng() * 0.5;
      cv = 8.5 + rng() * 42.0;
    } else if (bucket < 0.62) {
      cu = -19.7 + rng() * 0.5;
      cv = (rng() - 0.5) * 112.0;
    } else if (bucket < 0.80) {
      // Quay gutters along coping edge
      cu = (rng() < 0.5 ? 12.1 : -12.3) + rng() * 1.4;
      cv = (rng() - 0.5) * 96.0;
      if (Math.abs(cv) < 7.8) cv += 15.0;
    } else if (bucket < 0.90) {
      // Dombron bridge granite curb corners
      const sgnU = rng() < 0.5 ? 1 : -1;
      const sgnV = rng() < 0.5 ? 1 : -1;
      cu = sgnU * (4.0 + rng() * 9.5);
      cv = sgnV * (5.2 + rng() * 0.7);
      spread = 0.36;
    } else {
      // East & West quay stair treads and landings
      const onEast = rng() < 0.5;
      const st = onEast ? EAST_STAIR : WEST_STAIR;
      cu = st.minU + 0.35 + rng() * (st.maxU - st.minU - 0.7);
      cv = onEast ? st.bottomV + rng() * (st.topV - st.bottomV) : st.topV + rng() * (st.bottomV - st.topV);
      spread = 0.3;
    }

    const clusterSize = Math.min(litterCount - li, 3 + Math.floor(rng() * 5));
    for (let k = 0; k < clusterSize; k++) {
      const lu = cu + (rng() - 0.5) * spread;
      const lv = cv + (rng() - 0.5) * spread;
      const gy = groundHeightUV(lu, lv);
      const lq = new THREE.Quaternion().setFromAxisAngle(upAxis, rng() * Math.PI * 2);
      const sc = 0.65 + rng() * 0.85;
      m4.compose(new THREE.Vector3(lu, gy + 0.008 + k * 0.0005, lv), lq, new THREE.Vector3(sc, 1, sc));
      litterInst.setMatrixAt(li++, m4);
    }
  }
  group.add(litterInst);

  // =========================================================================
  // 6. SUBTLE "VANISHED 5 MINUTES AGO" NARRATIVE TRACES
  // =========================================================================
  const traces = new THREE.Group();
  traces.name = 'vanished_traces';

  const ceramicMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0xf6f3eb });
  const coffeeMat = texLib.makeMat('woodVarnished', { repeat: 1, color: 0x3a2416 });
  const coverMat = texLib.makeMat('fabric', { repeat: 1, color: 0x3b6588 });

  // A) Table A: Half-drunk coffee cup, saucer, plate with pastry, open paperback book
  if (specialTableA) {
    const ty = specialTableA.y + 0.76;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.075, 10), ceramicMat);
    cup.position.set(specialTableA.u - 0.14, ty + 0.04, specialTableA.v + 0.08);
    const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.01, 10), coffeeMat);
    coffee.position.set(specialTableA.u - 0.14, ty + 0.06, specialTableA.v + 0.08);
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.014, 12), ceramicMat);
    saucer.position.set(specialTableA.u - 0.14, ty + 0.007, specialTableA.v + 0.08);

    // Open book
    const bookBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.17), coverMat);
    bookBase.position.set(specialTableA.u + 0.14, ty + 0.006, specialTableA.v - 0.05);
    bookBase.rotation.y = 0.4;
    const pageL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.155), ceramicMat);
    pageL.position.set(specialTableA.u + 0.09, ty + 0.015, specialTableA.v - 0.03);
    pageL.rotation.set(0, 0.4, -0.08);
    const pageR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.155), ceramicMat);
    pageR.position.set(specialTableA.u + 0.18, ty + 0.015, specialTableA.v - 0.07);
    pageR.rotation.set(0, 0.4, 0.08);

    traces.add(cup, coffee, saucer, bookBase, pageL, pageR);
  }

  // B) Table B: Smartphone with glowing emissive screen + sunglasses + espresso cup
  const phoneWorld = specialTableB ? toXZ(specialTableB.u, specialTableB.v) : { x: 18, z: 24 };
  if (specialTableB) {
    const ty = specialTableB.y + 0.76;
    const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.01, 0.155), ironMat);
    phoneBody.position.set(specialTableB.u + 0.06, ty + 0.005, specialTableB.v + 0.08);
    phoneBody.rotation.y = -0.35;
    const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.14), phoneGlowMat);
    phoneScreen.rotation.x = -Math.PI / 2;
    phoneScreen.rotation.z = -0.35;
    phoneScreen.position.set(specialTableB.u + 0.06, ty + 0.011, specialTableB.v + 0.08);

    const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.06, 10), ceramicMat);
    cup2.position.set(specialTableB.u - 0.15, ty + 0.03, specialTableB.v - 0.1);
    traces.add(phoneBody, phoneScreen, cup2);
  }

  // C) Baby stroller (barnvagn) parked calmly beside riverside bench at u=13.5, v=-28.8
  {
    const su = 13.55;
    const sv = -28.8;
    const gy = groundHeightUV(su, sv);
    recordGroundCheck(su, sv, gy, 'stroller');
    const st = new THREE.Group();
    st.position.set(su, gy, sv);
    st.rotation.y = 0.25;
    const strollerCloth = texLib.makeMat('fabric', { repeat: 1, color: 0x263547 });
    const bassinet = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.88), strollerCloth);
    bassinet.position.y = 0.62;
    bassinet.castShadow = true;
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

  // D) Dog leash tied to bollard on Västra Ågatan (u=-19.2, v=16.0)
  {
    const lu = -19.2;
    const lv = 16.0;
    const gy = groundHeightUV(lu, lv);
    const leashMat = texLib.makeMat('fabric', { repeat: 1, color: 0x7c3424 });
    const collarLoop = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 6, 14), leashMat);
    collarLoop.rotation.x = Math.PI / 2;
    collarLoop.position.set(lu, gy + 0.58, lv);
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.95, 6), leashMat);
    strap.position.set(lu + 0.24, gy + 0.28, lv + 0.22);
    strap.rotation.set(0.55, 0, -0.58);
    traces.add(collarLoop, strap);
  }

  // E) Open slatted grocery basket with produce beside Saluhallen bicycle rack (u=25.0, v=9.0)
  {
    const bu = 25.0;
    const bv = 9.0;
    const gy = groundHeightUV(bu, bv);
    recordGroundCheck(bu, bv, gy, 'shopping_basket');
    const bsk = new THREE.Group();
    const crateBottom = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.28), woodCrateMat);
    crateBottom.position.y = 0.015;
    bsk.add(crateBottom);
    for (const sz of [-0.13, 0.13]) {
      const wallZ = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.025), woodCrateMat);
      wallZ.position.set(0, 0.105, sz);
      bsk.add(wallZ);
    }
    for (const sx of [-0.18, 0.18]) {
      const wallX = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.18, 0.28), woodCrateMat);
      wallX.position.set(sx, 0.105, 0);
      bsk.add(wallX);
    }
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 6, 12, Math.PI), ironMat);
    handle.rotation.y = Math.PI / 2;
    handle.position.y = 0.19;
    const loaf = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.045, 0.18, 4, 8),
      texLib.makeMat('plasterOchre', { repeat: 1, color: 0xc98a42 })
    );
    loaf.rotation.set(0.1, 0.3, Math.PI / 2);
    loaf.position.set(-0.02, 0.08, 0.02);
    bsk.add(handle, loaf);
    bsk.position.set(bu, gy, bv);
    bsk.rotation.y = 0.42;
    bsk.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    traces.add(bsk);
  }

  // F) Fishing rod leaning against East stair iron railing + tackle box
  {
    const fu = 11.45;
    const fv = -17.6;
    const gy = groundHeightUV(fu, fv);
    recordGroundCheck(fu, fv, gy, 'tackle_box');
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.018, 2.25, 6), woodCrateMat);
    rod.position.set(fu + 0.16, gy + 1.05, fv);
    rod.rotation.z = 0.24;
    rod.castShadow = true;
    const tackle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.22), texLib.makeMat('paintedMetal', { repeat: 1, color: 0x3b5842 }));
    tackle.position.set(fu + 0.42, gy + 0.1, fv + 0.2);
    tackle.rotation.y = 0.3;
    tackle.castShadow = true;
    traces.add(rod, tackle);
  }

  group.add(traces);
  urbanGroup.add(group);

  // Saluhallen empty terrace radio position in world space
  const radioWorld = toXZ(19.6, 24.5);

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
    radioPos: new THREE.Vector3(radioWorld.x, TERRACE_Y + 1.1, radioWorld.z),
    phonePos: new THREE.Vector3(phoneWorld.x, TERRACE_Y + 0.8, phoneWorld.z),
    syncSettings,
  };
}
