import * as THREE from 'three/webgpu';
import {
  Fn,
  cos,
  float,
  instanceIndex,
  positionLocal,
  sin,
  time,
  uniform,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from './textures.js';
import { groundHeightUV } from './world.js';
import { batchGroupByMaterial } from './batching.js';

// Generates stylized cartoon flaring trunk + V-shaped branches + cloud puff anchors
function buildCartoonTreeSkeleton(seed, heightScale = 1.0, puffDensity = 1.0) {
  const rng = createRng(seed);
  const parts = [];
  const puffSpecs = [];

  function addLimb(p0, p1, r0, r1, radSegs = 8) {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.05) return;
    const geo = new THREE.CylinderGeometry(r1, r0, len, radSegs, 1, false);
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize()
    );
    nonIdx.applyMatrix4(new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1)));
    const uv = nonIdx.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (r0 * 4.0), uv.getY(i) * (len * 0.6));
    }
    for (const attr of Object.keys(nonIdx.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') nonIdx.deleteAttribute(attr);
    }
    parts.push(nonIdx);
  }

  // Root-flared bold cartoon trunk
  const trunkTopY = 3.1 * heightScale;
  const leanX = (rng() - 0.5) * 0.36;
  const leanZ = (rng() - 0.5) * 0.36;
  const pBase = new THREE.Vector3(0, -0.18, 0);
  const pMid = new THREE.Vector3(leanX * 0.4, trunkTopY * 0.5, leanZ * 0.4);
  const pFork = new THREE.Vector3(leanX, trunkTopY, leanZ);

  addLimb(pBase, pMid, 0.54 * heightScale, 0.34 * heightScale, 9);
  addLimb(pMid, pFork, 0.34 * heightScale, 0.28 * heightScale, 9);

  // 3-4 stout flaring V-limbs supporting puffy cartoon cloud lobes
  const limbCount = 4;
  const baseAng = rng() * Math.PI * 2;
  for (let i = 0; i < limbCount; i++) {
    const a = baseAng + (i / limbCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const reach = (1.55 + rng() * 0.55) * heightScale;
    const limbEnd = new THREE.Vector3(
      pFork.x + Math.cos(a) * reach,
      pFork.y + (1.35 + rng() * 0.55) * heightScale,
      pFork.z + Math.sin(a) * reach
    );
    addLimb(pFork, limbEnd, 0.24 * heightScale, 0.13 * heightScale, 7);

    // Lower scalloped skirt puffs around each main branch
    const lobeRad = (1.45 + rng() * 0.38) * heightScale;
    puffSpecs.push({
      pos: limbEnd.clone().add(new THREE.Vector3(Math.cos(a) * 0.35, 0.42 * heightScale, Math.sin(a) * 0.35)),
      radius: lobeRad,
      shade: 0.9 + rng() * 0.08,
    });
  }

  // Central big cartoon crown cloud puff + cheeky top cloud cap + side scallops
  puffSpecs.push({
    pos: pFork.clone().add(new THREE.Vector3(0, 2.35 * heightScale, 0)),
    radius: 2.05 * heightScale,
    shade: 0.96,
  });
  puffSpecs.push({
    pos: pFork.clone().add(new THREE.Vector3((rng() - 0.5) * 0.6, 3.65 * heightScale, (rng() - 0.5) * 0.6)),
    radius: 1.48 * heightScale,
    shade: 0.98,
  });

  if (puffDensity >= 0.7) {
    for (let k = 0; k < 4; k++) {
      const a = baseAng + ((k + 0.5) / 4) * Math.PI * 2 + (rng() - 0.5) * 0.3;
      const rDist = (1.65 + rng() * 0.5) * heightScale;
      puffSpecs.push({
        pos: pFork.clone().add(new THREE.Vector3(Math.cos(a) * rDist, (2.25 + rng() * 0.65) * heightScale, Math.sin(a) * rDist)),
        radius: (1.28 + rng() * 0.32) * heightScale,
        shade: 0.92 + rng() * 0.06,
      });
    }
  }

  return {
    trunkGeo: mergeGeometries(parts, false),
    puffSpecs,
  };
}

export function buildTrees(urbanGroup, texLib, settings, skySystem) {
  const group = new THREE.Group();
  group.name = 'cartoon_summer_trees';

  const barkMat = texLib.makeMat('bark', { repeat: 1 });
  const ironMat = texLib.makeMat('castIron', { repeat: 1 });
  const uSunDir = uniform(skySystem.sunDir.clone());

  // Clean bright matte cartoon foliage material with playful TSL wind bounce & cloud squash
  const puffMat = texLib.makeMat('cartoonFoliage', {
    repeat: 1,
    roughness: 0.92,
    normalScale: 0.02,
    unique: true,
  });
  puffMat.emissive = new THREE.Color(0x6e6e6c);
  puffMat.emissiveIntensity = 0.55;
  puffMat.positionNode = Fn(() => {
    const p = positionLocal.toVar();
    const ph = float(instanceIndex).mul(1.137).add(p.y.mul(0.35));
    const swayX = sin(time.mul(2.15).add(ph)).mul(0.14).add(cos(time.mul(3.4).add(ph)).mul(0.05));
    const swayZ = cos(time.mul(1.85).add(ph.mul(1.3))).mul(0.11);
    const squashY = sin(time.mul(2.7).add(ph)).mul(0.055);
    const crownMask = float(0.45).add(p.y.mul(0.35));
    p.x.addAssign(swayX.mul(crownMask));
    p.z.addAssign(swayZ.mul(crownMask));
    p.y.mulAssign(float(1.0).add(squashY));
    return p;
  })();
  puffMat.needsUpdate = true;

  // 26 Summer trees placed across real Uppsala parks, quays & squares
  const placements = [
    // Gotlandsparken (Östra Ågatan NW riverside)
    { u: 13.3, v: -52.0, scale: 1.05, seed: 301 },
    { u: 13.3, v: -38.5, scale: 1.0, seed: 302 },
    { u: 13.3, v: -25.0, scale: 0.96, seed: 303 },
    { u: 21.8, v: -45.5, scale: 1.08, seed: 304 },
    { u: 22.8, v: -31.5, scale: 1.02, seed: 305 },
    // Östra Ågatan south promenade (clear of Kvarnfallet sightline)
    { u: 14.2, v: -17.5, scale: 0.95, seed: 306 },
    { u: 13.3, v: 33.5, scale: 1.0, seed: 307 },
    { u: 13.3, v: 50.0, scale: 1.04, seed: 308 },
    // Kvarnparken & Kvarnholmen south point (near Upplandsmuseet & Millrace!)
    { u: -12.2, v: 2.2, scale: 0.9, seed: 309 },
    { u: -23.5, v: -20.5, scale: 1.02, seed: 310 },
    { u: -29.5, v: -17.5, scale: 1.06, seed: 311 },
    { u: -24.5, v: -6.5, scale: 0.95, seed: 312 },
    // S:t Eriks torg plaza trees framing Saluhallen
    { u: -44.5, v: -44.0, scale: 1.05, seed: 313 },
    { u: -53.0, v: -38.0, scale: 1.08, seed: 314 },
    { u: -53.0, v: -22.5, scale: 1.02, seed: 315 },
    { u: -41.5, v: -20.5, scale: 0.98, seed: 316 },
    // Fyristorg & Skytteanska trädgården (SE garden park)
    { u: -13.4, v: 34.0, scale: 0.96, seed: 317 },
    { u: -13.4, v: 55.0, scale: 1.0, seed: 318 },
    { u: -22.5, v: 55.5, scale: 1.08, seed: 319 },
    { u: -32.5, v: 57.0, scale: 1.12, seed: 320 },
    { u: -28.0, v: 67.0, scale: 1.04, seed: 321 },
    // Domkyrkoplan / Domberget escarpment & plateau framing Uppsala domkyrka!
    { u: -55.0, v: -3.0, scale: 1.02, seed: 322 },
    { u: -55.5, v: 27.0, scale: 1.05, seed: 323 },
    { u: -93.0, v: -15.0, scale: 1.06, seed: 324 },
    { u: -96.0, v: 30.5, scale: 1.08, seed: 325 },
    { u: -53.0, v: 49.0, scale: 1.0, seed: 326 },
  ];

  const puffMatrices = [];
  const puffColors = [];
  const grateMatrices = [];
  const density = settings.leafDensity || 1.0;

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();

  for (const tp of placements) {
    const gy = groundHeightUV(tp.u, tp.v);
    const rng = createRng(tp.seed);
    const { trunkGeo, puffSpecs } = buildCartoonTreeSkeleton(tp.seed, tp.scale, density);

    const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
    trunkMesh.position.set(tp.u, gy, tp.v);
    const rotY = rng() * Math.PI * 2;
    trunkMesh.rotation.y = rotY;
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);

    grateMatrices.push(new THREE.Matrix4().makeTranslation(tp.u, gy + 0.015, tp.v));

    const trunkRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    for (const pf of puffSpecs) {
      const worldPuff = pf.pos.clone().applyQuaternion(trunkRot).add(new THREE.Vector3(tp.u, gy, tp.v));
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
      // Slightly wider squashed cartoon cloud proportions
      scaleV.set(pf.radius * 1.1, pf.radius * 0.88, pf.radius * 1.08);
      posV.copy(worldPuff);
      m4.compose(posV, q, scaleV);
      puffMatrices.push(m4.clone());
      puffColors.push(new THREE.Color(pf.shade, pf.shade, pf.shade));
    }
  }

  // Cast-iron square tree grates strictly flush with groundHeightUV
  const grateGeo = new THREE.BoxGeometry(1.5, 0.03, 1.5);
  const grateInst = new THREE.InstancedMesh(grateGeo, ironMat, grateMatrices.length);
  grateInst.receiveShadow = true;
  grateMatrices.forEach((m, i) => grateInst.setMatrixAt(i, m));
  group.add(grateInst);

  // Single instanced cloud-puff canopy mesh across all 26 cartoon trees
  const puffGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const puffInst = new THREE.InstancedMesh(puffGeo, puffMat, puffMatrices.length);
  puffInst.castShadow = true;
  // Disable self-shadowing across overlapping cloud spheres so crown reads like one clean scalloped cartoon cloud!
  puffInst.receiveShadow = false;
  for (let i = 0; i < puffMatrices.length; i++) {
    puffInst.setMatrixAt(i, puffMatrices[i]);
    puffInst.setColorAt(i, puffColors[i]);
  }
  puffInst.instanceMatrix.needsUpdate = true;
  if (puffInst.instanceColor) puffInst.instanceColor.needsUpdate = true;
  group.add(puffInst);

  // Merge the 26 trunk meshes into a single draw call
  batchGroupByMaterial(group);
  urbanGroup.add(group);

  function update(_elapsed) {
    uSunDir.value.copy(skySystem.sunDir);
  }

  return {
    group,
    treeCount: placements.length,
    clusterCount: puffMatrices.length,
    update,
  };
}
