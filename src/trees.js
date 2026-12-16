import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from './textures.js';
import { groundHeightUV } from './world.js';

// Generates recursive 3-level curved branching tree trunk + limbs using tapered TubeGeometry & twigs
function buildBranchSkeleton(seed, heightScale = 1.0, spreadScale = 1.0) {
  const rng = createRng(seed);
  const branchGeos = [];
  const leafAnchors = [];

  function addTaperedTube(p0, pMid, p1, r0, r1, tubSegs = 6, radSegs = 8) {
    const curve = new THREE.CatmullRomCurve3([p0, pMid, p1]);
    const tube = new THREE.TubeGeometry(curve, tubSegs, 1.0, radSegs, false);
    const pos = tube.attributes.position;
    const uv = tube.attributes.uv;
    const len = curve.getLength();
    const ringCount = radSegs + 1;
    const center = new THREE.Vector3();
    const vert = new THREE.Vector3();

    for (let s = 0; s <= tubSegs; s++) {
      const t = s / tubSegs;
      curve.getPointAt(t, center);
      const rad = r0 * (1 - t) + r1 * t;
      for (let j = 0; j < ringCount; j++) {
        const idx = s * ringCount + j;
        vert.fromBufferAttribute(pos, idx);
        vert.sub(center).multiplyScalar(rad).add(center);
        pos.setXYZ(idx, vert.x, vert.y, vert.z);
        uv.setXY(idx, (j / radSegs) * (r0 * 6.5), t * (len * 0.75));
      }
    }
    tube.computeVertexNormals();
    const nonIdx = tube.index ? tube.toNonIndexed() : tube;
    for (const attr of Object.keys(nonIdx.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') nonIdx.deleteAttribute(attr);
    }
    branchGeos.push(nonIdx);
  }

  function addSegment(p0, p1, r0, r1, radialSegs) {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.05) return;

    const geo = new THREE.CylinderGeometry(r1, r0, len, radialSegs, 1, false);
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize()
    );
    const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
    nonIdx.applyMatrix4(mat);

    const uv = nonIdx.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (r0 * 6.0), uv.getY(i) * (len * 0.75));
    }
    for (const attr of Object.keys(nonIdx.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') nonIdx.deleteAttribute(attr);
    }
    branchGeos.push(nonIdx);
  }

  function grow(origin, dir, length, radius, depth) {
    const end = origin.clone().addScaledVector(dir, length);
    const rEnd = radius * (depth === 0 ? 0.66 : depth === 1 ? 0.58 : 0.55);

    if (depth <= 1) {
      // Curved organic trunk and primary boughs via tapered TubeGeometry
      const mid = origin.clone().lerp(end, 0.5);
      mid.x += (rng() - 0.5) * length * 0.16;
      mid.z += (rng() - 0.5) * length * 0.16;
      addTaperedTube(origin, mid, end, radius, rEnd, depth === 0 ? 7 : 5, depth === 0 ? 9 : 7);
    } else {
      addSegment(origin, end, radius, rEnd, 5);
    }

    if (depth >= 3) {
      leafAnchors.push({ pos: end.clone(), dir: dir.clone() });
      return;
    }

    if (depth === 2) {
      leafAnchors.push({
        pos: origin.clone().lerp(end, 0.55),
        dir: dir.clone(),
      });
    }

    const childCount = depth === 0 ? 5 : depth === 1 ? 4 : 3;
    const perp1 = new THREE.Vector3(1, 0, 0);
    if (Math.abs(dir.dot(perp1)) > 0.9) perp1.set(0, 0, 1);
    perp1.crossVectors(dir, perp1).normalize();
    const perp2 = new THREE.Vector3().crossVectors(dir, perp1).normalize();

    const baseAngle = rng() * Math.PI * 2;
    for (let i = 0; i < childCount; i++) {
      const az = baseAngle + (i / childCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const tilt = (depth === 0 ? 0.46 : depth === 1 ? 0.52 : 0.48) * spreadScale + rng() * 0.22;
      const sideDir = new THREE.Vector3()
        .addScaledVector(perp1, Math.cos(az))
        .addScaledVector(perp2, Math.sin(az));
      const newDir = dir
        .clone()
        .multiplyScalar(Math.cos(tilt))
        .addScaledVector(sideDir, Math.sin(tilt))
        .add(new THREE.Vector3(0, depth === 0 ? 0.22 : 0.14, 0))
        .normalize();

      const childOrigin = origin.clone().lerp(end, depth === 0 ? 0.68 + rng() * 0.28 : 0.8 + rng() * 0.2);
      const childLen = length * (0.64 + rng() * 0.14);
      const childRad = rEnd * (0.76 + rng() * 0.1);
      grow(childOrigin, newDir, childLen, childRad, depth + 1);
    }
  }

  // Root flare + main curved trunk
  const trunkH = 2.85 * heightScale;
  grow(
    new THREE.Vector3(0, -0.08, 0),
    new THREE.Vector3((rng() - 0.5) * 0.06, 1, (rng() - 0.5) * 0.06).normalize(),
    trunkH,
    0.35 * heightScale,
    0
  );

  return {
    trunkGeo: mergeGeometries(branchGeos, false),
    leafAnchors,
  };
}

// Lightweight 2-card crossed leaf sprig (~0.56 m) for dense organic canopies (360-450 cards/tree)
function createFoliageClusterGeo(cardSize = 0.56) {
  const planes = [];
  for (let i = 0; i < 2; i++) {
    const p = new THREE.PlaneGeometry(cardSize, cardSize, 1, 1);
    p.rotateX(i === 0 ? 0.22 : -0.22);
    p.rotateY(i * (Math.PI * 0.5));
    planes.push(p);
  }
  return mergeGeometries(planes, false);
}

export function buildTrees(urbanGroup, texLib, settings, skySystem) {
  const group = new THREE.Group();
  group.name = 'summer_trees';

  const barkMat = texLib.makeMat('bark', { repeat: 1 });
  const ironMat = texLib.makeMat('castIron', { repeat: 1 });

  const windUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: skySystem.sunDir.clone() },
  };

  function setupFoliageShader(mat, isDepth = false) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uSunDir = windUniforms.uSunDir;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;`
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float phase = instWorld.x * 0.7 + instWorld.z * 0.5 + instWorld.y * 0.4;
        #else
          float phase = position.x + position.z;
        #endif
        float flutter = sin(uTime * 2.3 + phase) * 0.045 + cos(uTime * 3.7 + phase * 1.4) * 0.025;
        float sway = sin(uTime * 0.95 + phase * 0.35) * 0.06;
        transformed.x += (sway + flutter) * (0.4 + uv.y);
        transformed.z += (sway * 0.7 - flutter * 0.8) * (0.4 + uv.y);`
      );

      if (!isDepth) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDir;`
        );
        // Subtle backlit golden-green leaf subsurface translucency
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          vec3 viewDirW = normalize(vViewPosition);
          float backLight = pow(clamp(dot(viewDirW, normalize((viewMatrix * vec4(-uSunDir, 0.0)).xyz)), 0.0, 1.0), 3.0);
          gl_FragColor.rgb += diffuseColor.rgb * vec3(0.72, 0.85, 0.34) * backLight * 0.22;
          #include <dithering_fragment>`
        );
      }
    };
  }

  const lindenMat = texLib.makeMat('lindenCluster', {
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    normalScale: 0.45,
    roughness: 0.65,
    unique: true,
  });
  setupFoliageShader(lindenMat, false);

  const lindenDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: lindenMat.map,
    alphaTest: 0.5,
  });
  setupFoliageShader(lindenDepthMat, true);

  const chestnutMat = texLib.makeMat('chestnutCluster', {
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    normalScale: 0.45,
    roughness: 0.65,
    unique: true,
  });
  setupFoliageShader(chestnutMat, false);

  const chestnutDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: chestnutMat.map,
    alphaTest: 0.5,
  });
  setupFoliageShader(chestnutDepthMat, true);

  // 13 Full-grown high-summer Lindens & Horse Chestnuts framing Fyrisån & S:t Eriks torg
  const placements = [
    // East bank promenade (skip bridge [-6.5,6.5], stair [-24,-13], terrace [11,39])
    { u: 13.0, v: -44.0, kind: 'linden', scale: 1.05, seed: 301 },
    { u: 13.0, v: -31.0, kind: 'chestnut', scale: 1.02, seed: 302 },
    { u: 13.0, v: -9.5, kind: 'linden', scale: 0.96, seed: 303 },
    { u: 13.0, v: 9.2, kind: 'linden', scale: 0.94, seed: 304 },
    { u: 13.0, v: 41.5, kind: 'chestnut', scale: 1.06, seed: 305 },
    { u: 13.0, v: 55.0, kind: 'linden', scale: 1.0, seed: 306 },
    // S:t Eriks torg plaza trees
    { u: 24.5, v: -33.5, kind: 'linden', scale: 1.08, seed: 307 },
    { u: 45.0, v: -33.5, kind: 'chestnut', scale: 1.04, seed: 308 },
    { u: 46.5, v: -5.0, kind: 'linden', scale: 0.98, seed: 309 },
    // West bank promenade (Västra Ågatan, keep clear of bridge [-7,7] and stair [14,24])
    { u: -13.1, v: -38.0, kind: 'linden', scale: 1.04, seed: 310 },
    { u: -13.1, v: -13.0, kind: 'chestnut', scale: 0.98, seed: 311 },
    { u: -13.1, v: 11.2, kind: 'linden', scale: 0.95, seed: 312 },
    { u: -13.1, v: 35.0, kind: 'chestnut', scale: 1.05, seed: 313 },
  ];

  const lindenMatrices = [];
  const lindenColors = [];
  const chestnutMatrices = [];
  const chestnutColors = [];
  const grateMatrices = [];

  const density = settings.leafDensity || 1.0;
  // ~80 leaf anchors/tree * 5 crossed cards = ~400 small organic leaf cards per tree!
  const subClustersPerAnchor = Math.max(3, Math.round(5 * density));

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();

  for (const tp of placements) {
    const gy = groundHeightUV(tp.u, tp.v);
    const rng = createRng(tp.seed);
    const { trunkGeo, leafAnchors } = buildBranchSkeleton(tp.seed, tp.scale, 1.0);

    const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
    trunkMesh.position.set(tp.u, gy, tp.v);
    trunkMesh.rotation.y = rng() * Math.PI * 2;
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);

    grateMatrices.push(new THREE.Matrix4().makeTranslation(tp.u, gy + 0.015, tp.v));

    const trunkRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), trunkMesh.rotation.y);
    const listMat = tp.kind === 'linden' ? lindenMatrices : chestnutMatrices;
    const listCol = tp.kind === 'linden' ? lindenColors : chestnutColors;

    for (const anc of leafAnchors) {
      const worldTip = anc.pos.clone().applyQuaternion(trunkRot).add(new THREE.Vector3(tp.u, gy, tp.v));
      for (let k = 0; k < subClustersPerAnchor; k++) {
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        const rad = (0.18 + Math.pow(rng(), 0.7) * 0.72) * tp.scale;
        const rx = Math.sin(phi) * Math.cos(theta) * rad;
        const ry = Math.cos(phi) * rad * 0.8 + 0.08;
        const rz = Math.sin(phi) * Math.sin(theta) * rad;
        posV.set(worldTip.x + rx, worldTip.y + ry, worldTip.z + rz);
        euler.set((rng() - 0.5) * 1.1, rng() * Math.PI * 2, (rng() - 0.5) * 1.1);
        q.setFromEuler(euler);
        const sc = (0.78 + rng() * 0.56) * tp.scale;
        scaleV.set(sc, sc, sc);
        m4.compose(posV, q, scaleV);
        listMat.push(m4.clone());

        // Rich summer greens + occasional sun-warmed golden-lime linden bract highlights
        const isSunTip = ry > 0.15 && rng() < 0.24;
        const col = new THREE.Color().setHSL(
          isSunTip ? 0.18 + rng() * 0.04 : 0.25 + (rng() - 0.5) * 0.055,
          isSunTip ? 0.54 + rng() * 0.14 : 0.44 + rng() * 0.16,
          isSunTip ? 0.48 + rng() * 0.12 : 0.36 + rng() * 0.17
        );
        listCol.push(col);
      }
    }
  }

  // Cast-iron square tree grates
  const grateGeo = new THREE.BoxGeometry(1.45, 0.03, 1.45);
  const grateInst = new THREE.InstancedMesh(grateGeo, ironMat, grateMatrices.length);
  grateInst.receiveShadow = true;
  grateMatrices.forEach((m, i) => grateInst.setMatrixAt(i, m));
  group.add(grateInst);

  const clusterGeo = createFoliageClusterGeo(0.58);

  function buildFoliageInst(matrices, colors, mat, depthMat) {
    if (matrices.length === 0) return null;
    const inst = new THREE.InstancedMesh(clusterGeo, mat, matrices.length);
    inst.customDepthMaterial = depthMat;
    inst.castShadow = true;
    inst.receiveShadow = true;
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
      inst.setColorAt(i, colors[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return inst;
  }

  const lindenInst = buildFoliageInst(lindenMatrices, lindenColors, lindenMat, lindenDepthMat);
  if (lindenInst) group.add(lindenInst);
  const chestnutInst = buildFoliageInst(chestnutMatrices, chestnutColors, chestnutMat, chestnutDepthMat);
  if (chestnutInst) group.add(chestnutInst);

  urbanGroup.add(group);

  function update(elapsed) {
    windUniforms.uTime.value = elapsed;
    windUniforms.uSunDir.value.copy(skySystem.sunDir);
  }

  return {
    group,
    treeCount: placements.length,
    clusterCount: lindenMatrices.length + chestnutMatrices.length,
    update,
  };
}
