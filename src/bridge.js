import * as THREE from 'three/webgpu';
import {
  BRIDGE_CENTER_V,
  BRIDGE_HALF_U,
  BRIDGE_HALF_V,
  RIVERBED_Y,
  bridgeHeight,
} from './world.js';

function applyPlanarWorldUV(geo, scale = 3.0) {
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

export function buildDombron(urbanGroup, texLib, settings) {
  const group = new THREE.Group();
  group.name = 'dombron';
  group.position.z = BRIDGE_CENTER_V;

  const quayMat = texLib.makeMat('graniteQuay', { repeat: 1 });
  const quayWetMat = texLib.makeMat('graniteQuayWet', { repeat: 1 });
  const cobbleMat = texLib.makeMat('cobblestone', { repeat: 1 });
  const pavingMat = texLib.makeMat('pavingStone', { repeat: 1 });
  const ironMat = texLib.makeMat('castIron', { repeat: 1 });
  const potMat = texLib.makeMat('terracottaPot', { repeat: 1 });
  const flowerMat = texLib.makeMat('summerFlowers', {
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    normalScale: 0.4,
  });

  // --- 1. Stone Arch Spandrel & Vault Body ---
  // Segmental arch opening u in [-10.4, +10.4] from Y = -2.55 up to crown Y = +0.35
  const archSpanHalf = 10.4;
  const springY = -2.55;
  const crownY = 0.35;
  const archSteps = 32;

  const shape = new THREE.Shape();
  shape.moveTo(-BRIDGE_HALF_U, -0.35);
  // Top deck profile
  for (let i = 0; i <= archSteps; i++) {
    const u = -BRIDGE_HALF_U + (i / archSteps) * (BRIDGE_HALF_U * 2);
    shape.lineTo(u, bridgeHeight(u) - 0.04);
  }
  shape.lineTo(BRIDGE_HALF_U, -0.35);
  shape.lineTo(archSpanHalf + 0.6, RIVERBED_Y);
  shape.lineTo(archSpanHalf, RIVERBED_Y);
  shape.lineTo(archSpanHalf, springY);

  // Arch soffit back to -archSpanHalf
  for (let i = archSteps; i >= 0; i--) {
    const t = i / archSteps;
    const u = -archSpanHalf + t * (archSpanHalf * 2);
    const archFactor = Math.sqrt(Math.max(0, 1 - Math.pow(u / archSpanHalf, 2)));
    const ay = springY + (crownY - springY) * Math.pow(archFactor, 0.85);
    shape.lineTo(u, ay);
  }

  shape.lineTo(-archSpanHalf, RIVERBED_Y);
  shape.lineTo(-archSpanHalf - 0.6, RIVERBED_Y);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: BRIDGE_HALF_V * 2,
    bevelEnabled: false,
    curveSegments: 24,
  });
  extrudeGeo.translate(0, 0, -BRIDGE_HALF_V);
  applyPlanarWorldUV(extrudeGeo, 3.2);

  const archMesh = new THREE.Mesh(extrudeGeo, quayWetMat);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  group.add(archMesh);

  // Stone abutment piers flanking the arch faces (create distinct abutment shoulders in the river)
  for (const side of [-1, 1]) {
    const pierGeo = new THREE.BoxGeometry(1.4, -RIVERBED_Y + 0.3, BRIDGE_HALF_V * 2 + 0.45);
    applyPlanarWorldUV(pierGeo, 2.8);
    const pier = new THREE.Mesh(pierGeo, quayWetMat);
    pier.position.set(side * (archSpanHalf + 0.35), (RIVERBED_Y + 0.3) * 0.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
  }

  // --- 2. Instanced Granite Voussoirs (Kilstenar) along North & South arch faces ---
  const voussoirCount = 31;
  const voussoirGeo = new THREE.BoxGeometry(0.68, 0.58, 0.16);
  applyPlanarWorldUV(voussoirGeo, 1.4);
  const voussoirInst = new THREE.InstancedMesh(voussoirGeo, quayMat, voussoirCount * 2);
  voussoirInst.castShadow = true;
  voussoirInst.receiveShadow = true;

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();
  let vIdx = 0;

  for (const faceSide of [-1, 1]) {
    for (let i = 0; i < voussoirCount; i++) {
      const t = i / (voussoirCount - 1);
      const u = -archSpanHalf * 0.96 + t * (archSpanHalf * 1.92);
      const eps = 0.12;
      const yAt = (uu) => {
        const f = Math.sqrt(Math.max(0, 1 - Math.pow(uu / archSpanHalf, 2)));
        return springY + (crownY - springY) * Math.pow(f, 0.85);
      };
      const y0 = yAt(u);
      const dy = yAt(Math.min(archSpanHalf * 0.98, u + eps)) - yAt(Math.max(-archSpanHalf * 0.98, u - eps));
      const slopeAng = Math.atan2(dy, eps * 2);
      const isKeystone = i === Math.floor(voussoirCount / 2);

      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), slopeAng);
      posV.set(u, y0 + 0.24, faceSide * (BRIDGE_HALF_V + 0.04));
      scaleV.set(isKeystone ? 1.15 : 0.95, isKeystone ? 1.28 : 1.0, isKeystone ? 1.45 : 1.0);
      m4.compose(posV, q, scaleV);
      voussoirInst.setMatrixAt(vIdx++, m4);
    }
  }
  group.add(voussoirInst);

  // --- 3. Curved Cobblestone Roadway, Sidewalks & Cornice Mouldings ---
  const deckSegs = 28;
  function makeCurvedStrip(minV, maxV, yOffset, thickness, mat, tileScale) {
    const w = BRIDGE_HALF_U * 2;
    const d = maxV - minV;
    const geo = new THREE.BoxGeometry(w, thickness, d, deckSegs, 1, 1);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const localY = pos.getY(i);
      const localZ = pos.getZ(i);
      const ny = Math.abs(norm.getY(i));
      const nx = Math.abs(norm.getX(i));
      const base = bridgeHeight(u) + yOffset;
      const wy = localY + base;
      pos.setY(i, wy);
      if (ny > 0.5) {
        uv.setXY(i, u / tileScale, (localZ + (minV + maxV) * 0.5) / tileScale);
      } else if (nx > 0.5) {
        uv.setXY(i, (localZ + (minV + maxV) * 0.5) / tileScale, wy / tileScale);
      } else {
        uv.setXY(i, u / tileScale, wy / tileScale);
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0, (minV + maxV) * 0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // Central cobblestone carriageway
  group.add(makeCurvedStrip(-4.4, 4.4, -0.05, 0.1, cobbleMat, 1.9));
  // Raised granite sidewalks
  group.add(makeCurvedStrip(-6.2, -4.4, 0.06, 0.16, pavingMat, 2.2));
  group.add(makeCurvedStrip(4.4, 6.2, 0.06, 0.16, pavingMat, 2.2));
  // Outer cornice mouldings
  group.add(makeCurvedStrip(-6.64, -6.18, -0.02, 0.24, quayMat, 2.5));
  group.add(makeCurvedStrip(6.18, 6.64, -0.02, 0.24, quayMat, 2.5));

  // --- 4. Stone Balustrades (Plinth Rail, Handrail, Turned Balusters, Piers) ---
  // Continuous curved plinth & top handrail
  group.add(makeCurvedStrip(-6.45, -5.95, 0.22, 0.16, quayMat, 2.2));
  group.add(makeCurvedStrip(5.95, 6.45, 0.22, 0.16, quayMat, 2.2));
  group.add(makeCurvedStrip(-6.46, -5.94, 1.02, 0.14, quayMat, 2.2));
  group.add(makeCurvedStrip(5.94, 6.46, 1.02, 0.14, quayMat, 2.2));

  // Turned classical baluster profile (LatheGeometry)
  const balPts = [
    new THREE.Vector2(0.085, 0.0),
    new THREE.Vector2(0.09, 0.08),
    new THREE.Vector2(0.052, 0.16),
    new THREE.Vector2(0.082, 0.32),
    new THREE.Vector2(0.072, 0.44),
    new THREE.Vector2(0.045, 0.54),
    new THREE.Vector2(0.08, 0.66),
    new THREE.Vector2(0.085, 0.72),
  ];
  const balGeo = new THREE.LatheGeometry(balPts, 10);
  const balUs = [];
  for (let u = -13.6; u <= 13.6; u += 0.48) {
    // Skip piers at -14.2, -7.2, 0, 7.2, 14.2
    if (
      Math.abs(u - -7.2) < 0.45 ||
      Math.abs(u) < 0.45 ||
      Math.abs(u - 7.2) < 0.45
    ) {
      continue;
    }
    balUs.push(u);
  }
  const balInst = new THREE.InstancedMesh(balGeo, quayMat, balUs.length * 2);
  balInst.castShadow = true;
  balInst.receiveShadow = true;
  let bIdx = 0;
  q.identity();
  scaleV.set(1, 1, 1);
  for (const fv of [-6.2, 6.2]) {
    for (const bu of balUs) {
      posV.set(bu, bridgeHeight(bu) + 0.29, fv);
      m4.compose(posV, q, scaleV);
      balInst.setMatrixAt(bIdx++, m4);
    }
  }
  group.add(balInst);

  // Heavy stone balustrade piers
  const pierUs = [-14.2, -7.2, 0.0, 7.2, 14.2];
  const pierBlockGeo = new THREE.BoxGeometry(0.68, 1.15, 0.68);
  applyPlanarWorldUV(pierBlockGeo, 1.6);
  const pierCapGeo = new THREE.BoxGeometry(0.76, 0.14, 0.76);
  applyPlanarWorldUV(pierCapGeo, 1.6);

  for (const fv of [-6.2, 6.2]) {
    for (const pu of pierUs) {
      const py = bridgeHeight(pu) + 0.14;
      const pb = new THREE.Mesh(pierBlockGeo, quayMat);
      pb.position.set(pu, py + 0.56, fv);
      pb.castShadow = true;
      pb.receiveShadow = true;
      group.add(pb);

      const pc = new THREE.Mesh(pierCapGeo, quayMat);
      pc.position.set(pu, py + 1.18, fv);
      pc.castShadow = true;
      pc.receiveShadow = true;
      group.add(pc);
    }
  }

  // --- 5. Six Ornate Uppsala Cast-Iron Bridge Lamps ---
  const lampPts = [
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.16, 0.25),
    new THREE.Vector2(0.11, 0.55),
    new THREE.Vector2(0.085, 0.75),
    new THREE.Vector2(0.068, 1.85),
    new THREE.Vector2(0.12, 1.98),
    new THREE.Vector2(0.055, 2.15),
  ];
  const postLatheGeo = new THREE.LatheGeometry(lampPts, 10);
  const lanternCapGeo = new THREE.ConeGeometry(0.24, 0.22, 6);
  const lanternRingGeo = new THREE.CylinderGeometry(0.2, 0.14, 0.06, 6);
  const lanternGlassGeo = new THREE.CylinderGeometry(0.19, 0.13, 0.34, 6);

  const lampGlassMat = texLib.makeEmissiveMat(0xffd28c, 2.1 * (settings.lampIntensity || 1));
  const bridgeLights = [];

  const lampUs = [-7.2, 0.0, 7.2];
  for (const fv of [-6.2, 6.2]) {
    for (const lu of lampUs) {
      const baseY = bridgeHeight(lu) + 1.38;
      const lGroup = new THREE.Group();
      lGroup.position.set(lu, baseY, fv);

      const post = new THREE.Mesh(postLatheGeo, ironMat);
      post.castShadow = true;
      lGroup.add(post);

      const ring = new THREE.Mesh(lanternRingGeo, ironMat);
      ring.position.y = 2.17;
      lGroup.add(ring);

      const glass = new THREE.Mesh(lanternGlassGeo, lampGlassMat);
      glass.position.y = 2.36;
      lGroup.add(glass);

      const cap = new THREE.Mesh(lanternCapGeo, ironMat);
      cap.position.y = 2.63;
      lGroup.add(cap);

      const ptLight = new THREE.PointLight(0xffb45a, 3.6 * (settings.lampIntensity || 1), 16, 1.65);
      ptLight.position.y = 2.36;
      ptLight.castShadow = false;
      lGroup.add(ptLight);
      bridgeLights.push(ptLight);

      group.add(lGroup);
    }
  }

  // --- 6. Summer Geranium Flower Boxes mounted firmly atop balustrade handrail ---
  const boxGeo = new THREE.BoxGeometry(1.1, 0.22, 0.34);
  applyPlanarWorldUV(boxGeo, 1.0);
  const flowerCardGeo = new THREE.PlaneGeometry(0.95, 0.38);
  const flowerBoxUs = [-10.8, -3.6, 3.6, 10.8];

  for (const fv of [-6.2, 6.2]) {
    for (const fu of flowerBoxUs) {
      const fy = bridgeHeight(fu) + 1.18;
      const box = new THREE.Mesh(boxGeo, potMat);
      box.position.set(fu, fy, fv);
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);

      for (let k = 0; k < 3; k++) {
        const fc = new THREE.Mesh(flowerCardGeo, flowerMat);
        fc.position.set(fu + (k - 1) * 0.22, fy + 0.22, fv + (k - 1) * 0.04);
        fc.rotation.y = (k - 1) * 0.45;
        group.add(fc);
      }
    }
  }

  urbanGroup.add(group);

  function syncSettings(s) {
    const mul = s.lampIntensity;
    lampGlassMat.emissiveIntensity = 2.1 * mul;
    for (const l of bridgeLights) {
      l.intensity = 3.6 * mul;
    }
  }

  return { group, syncSettings };
}
