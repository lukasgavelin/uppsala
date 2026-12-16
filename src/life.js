import * as THREE from 'three/webgpu';
import {
  Fn,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cos,
  float,
  instancedBufferAttribute,
  length,
  max,
  modelWorldMatrix,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import { createRng } from './textures.js';
import {
  BRIDGE_CENTER_V,
  COPING_Y,
  EAST_STAIR,
  QUAY_HALF_W,
  WATER_LOWER_Y,
  WATER_UPPER_Y,
  bridgeHeight,
  waterSurfaceYAtUV,
} from './world.js';
import { batchGroupByMaterial } from './batching.js';

export function buildLife(urbanGroup, texLib, settings, _skySystem) {
  const group = new THREE.Group();
  group.name = 'summer_life';

  const woodHullMat = texLib.makeMat('woodVarnished', { repeat: 2 });
  const paintedBoatMat = texLib.makeMat('paintedMetal', { repeat: 2, color: 0xebe9e2 });
  const canoeMat = texLib.makeMat('paintedMetal', { repeat: 2, color: 0x565a54 });
  const oarMat = texLib.makeMat('woodWeathered', { repeat: 1 });
  const ropeMat = texLib.makeMat('fabric', { repeat: 1, color: 0xc2b9a8 });

  // =========================================================================
  // 1. MOORED WOODEN ROWBOATS (Upper & Lower Fyrisån) & HALF-BEACHED CANOE
  // =========================================================================
  function createRowboat(hullMat) {
    const boat = new THREE.Group();
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, -1.75);
    hullShape.quadraticCurveTo(0.75, -0.8, 0.72, 0.25);
    hullShape.quadraticCurveTo(0.65, 1.35, 0.35, 1.75);
    hullShape.lineTo(-0.35, 1.75);
    hullShape.quadraticCurveTo(-0.65, 1.35, -0.72, 0.25);
    hullShape.quadraticCurveTo(-0.75, -0.8, 0, -1.75);

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.46,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.24;
    hull.castShadow = true;
    boat.add(hull);

    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 2.2), woodHullMat);
    inner.position.set(0, 0.25, 0.1);
    boat.add(inner);

    for (const bz of [-0.55, 0.2, 0.95]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.05, 0.26), woodHullMat);
      bench.position.set(0, 0.29, bz);
      boat.add(bench);
    }

    for (const side of [-1, 1]) {
      const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.1, 6), oarMat);
      oar.rotation.x = Math.PI / 2;
      oar.rotation.z = side * 0.08;
      oar.position.set(side * 0.34, 0.34, 0.2);
      boat.add(oar);
    }
    return boat;
  }

  const mooredBoats = [
    // Upper Fyrisån near Gotlandsparken
    { u: 9.45, v: -26.0, yaw: 3.05, mat: paintedBoatMat, phase: 0.2, waterY: WATER_UPPER_Y },
    // Lower Fyrisån near Fyristorg & Östra Ågatan south of Dombron
    { u: -9.5, v: 32.0, yaw: 0.08, mat: woodHullMat, phase: 1.8, waterY: WATER_LOWER_Y },
    { u: 9.35, v: 36.5, yaw: -0.14, mat: paintedBoatMat, phase: 3.6, waterY: WATER_LOWER_Y },
  ];

  const boatMeshes = mooredBoats.map((mb) => {
    const b = createRowboat(mb.mat);
    b.position.set(mb.u, mb.waterY - 0.04, mb.v);
    b.rotation.y = mb.yaw;
    batchGroupByMaterial(b);
    group.add(b);

    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.65, 5), ropeMat);
    rope.position.set(mb.u + (mb.u < 0 ? -0.75 : 0.75), mb.waterY + 0.45, mb.v - 1.15);
    rope.rotation.z = mb.u < 0 ? 0.95 : -0.95;
    group.add(rope);

    return { mesh: b, base: mb };
  });

  // Half-beached canoe on East quay stone landing ("5 minutes ago")
  {
    const canoe = new THREE.Group();
    const cGeo = new THREE.CylinderGeometry(0.42, 0.24, 3.9, 10, 1, false, 0, Math.PI);
    cGeo.rotateZ(Math.PI / 2);
    cGeo.rotateY(Math.PI / 2);
    const hull = new THREE.Mesh(cGeo, canoeMat);
    hull.castShadow = true;
    canoe.add(hull);
    const paddle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6), oarMat);
    paddle.rotation.z = Math.PI / 2;
    paddle.position.set(0, 0.14, 0.2);
    canoe.add(paddle);
    canoe.position.set(11.1, (EAST_STAIR.landingY + WATER_UPPER_Y) * 0.5 + 0.08, -14.2);
    canoe.rotation.y = -0.62;
    canoe.rotation.x = 0.16;
    batchGroupByMaterial(canoe);
    group.add(canoe);
  }

  // =========================================================================
  // 2. SWIMMING MALLARD DUCKS ON UPPER & LOWER FYRISÅN
  // =========================================================================
  const duckDarkMat = texLib.makeMat('fabric', { repeat: 1, color: 0x3b3d3a });
  const duckBrownMat = texLib.makeMat('fabric', { repeat: 1, color: 0x6c6860 });
  const duckBeakMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0xdfdcd2 });

  const ducks = [];
  const duckSeeds = [
    // Upper Fyrisån near Saluhallen & Upplandsmuseet
    { u: 2.5, v: -32.0, speed: 0.48, male: true, radius: 3.4, phase: 0.2, minU: -3.2, maxU: 9.4 },
    { u: 3.4, v: -31.2, speed: 0.48, male: false, radius: 3.1, phase: 0.6, minU: -3.2, maxU: 9.4 },
    { u: 3.5, v: -12.0, speed: 0.44, male: true, radius: 3.5, phase: 2.1, minU: -3.2, maxU: 9.4 },
    // Lower Fyrisån near Dombron & Fyristorg
    { u: -2.0, v: 30.0, speed: 0.4, male: true, radius: 3.8, phase: 3.7, minU: -9.4, maxU: 9.4 },
    { u: -1.1, v: 31.2, speed: 0.4, male: false, radius: 3.5, phase: 4.1, minU: -9.4, maxU: 9.4 },
  ];

  for (const ds of duckSeeds) {
    const d = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), duckBrownMat);
    body.scale.set(0.85, 0.65, 1.45);
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), ds.male ? duckDarkMat : duckBrownMat);
    head.position.set(0, 0.15, 0.22);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.11, 6), duckBeakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.13, 0.32);
    d.add(body, head, beak);
    d.position.set(ds.u, waterSurfaceYAtUV(ds.u, ds.v) + 0.04, ds.v);
    batchGroupByMaterial(d);
    group.add(d);
    ducks.push({ mesh: d, spec: ds, curU: ds.u, curV: ds.v });
  }

  // =========================================================================
  // 3. PERCHED & 6 LIVELY SOARING CARTOON SEAGULLS (Kvarnfallet, Dombron, Domkyrkan)
  // =========================================================================
  const gullWhiteMat = texLib.makeMat('fabric', { repeat: 1, color: 0xf7f5ef });
  const gullGreyMat = texLib.makeMat('fabric', { repeat: 1, color: 0x7e8286 });

  const gullSpots = [
    { u: 7.2, y: bridgeHeight(7.2) + 4.15, v: BRIDGE_CENTER_V - 6.2 },
    { u: -7.2, y: bridgeHeight(-7.2) + 4.15, v: BRIDGE_CENTER_V + 6.2 },
    { u: 11.2, y: COPING_Y + 1.18, v: -5.0 },
    { u: -11.2, y: 1.4, v: 32.0 },
  ];

  const gulls = gullSpots.map((gs, idx) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), gullWhiteMat);
    body.scale.set(0.8, 0.75, 1.6);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), gullWhiteMat);
    head.position.set(0, 0.12, 0.19);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.09, 5), duckBeakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.11, 0.27);

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.18), gullGreyMat);
    wingL.position.set(-0.24, 0.05, 0);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.18), gullGreyMat);
    wingR.position.set(0.24, 0.05, 0);
    wingL.userData.skipBatch = true;
    wingR.userData.skipBatch = true;

    g.add(body, head, beak, wingL, wingR);
    g.position.set(gs.u, gs.y, gs.v);
    g.rotation.y = idx * 1.1;
    batchGroupByMaterial(g);
    group.add(g);

    return { mesh: g, wingL, wingR, home: new THREE.Vector3(gs.u, gs.y, gs.v), flying: false, flightT: 0 };
  });

  // 6 Soaring cartoon gulls actively flapping over Kvarnfallet, Saluhallen, Dombron & Domkyrkan!
  const soaringSpecs = [
    { cu: -2.0, cv: 6.0, radius: 14.0, alt: 11.5, speed: 0.34, phase: 0.8 },
    { cu: 4.0, cv: 18.0, radius: 17.0, alt: 13.0, speed: -0.28, phase: 2.1 },
    { cu: -24.0, cv: -30.0, radius: 16.0, alt: 15.5, speed: 0.3, phase: 3.4 },
    { cu: -12.0, cv: -8.0, radius: 15.0, alt: 12.8, speed: -0.32, phase: 4.7 },
    { cu: -62.0, cv: 10.0, radius: 22.0, alt: 34.0, speed: 0.24, phase: 1.5 },
    { cu: -74.0, cv: 22.0, radius: 24.0, alt: 38.0, speed: -0.22, phase: 5.2 },
  ];
  const soaringGulls = soaringSpecs.map((spec) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), gullWhiteMat);
    body.scale.set(0.8, 0.72, 1.75);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), gullWhiteMat);
    head.position.set(0, 0.09, 0.22);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.2), gullWhiteMat);
    tail.position.set(0, 0.02, -0.26);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 5), duckBeakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.08, 0.31);

    const wingL = new THREE.Group();
    const wingLInner = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.028, 0.2), gullGreyMat);
    wingLInner.position.set(-0.28, 0, 0);
    wingL.add(wingLInner);
    wingL.position.set(-0.04, 0.04, 0.02);

    const wingR = new THREE.Group();
    const wingRInner = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.028, 0.2), gullGreyMat);
    wingRInner.position.set(0.28, 0, 0);
    wingR.add(wingRInner);
    wingR.position.set(0.04, 0.04, 0.02);
    wingL.userData.skipBatch = true;
    wingR.userData.skipBatch = true;

    g.add(body, head, tail, beak, wingL, wingR);
    batchGroupByMaterial(g);
    group.add(g);
    return { mesh: g, wingL, wingR, spec };
  });

  // =========================================================================
  // 4. LIGHT SUMMER POLLEN & MOTES
  // =========================================================================
  const pollenCount = 850;
  const pRng = createRng(9955);
  const pPos = new Float32Array(pollenCount * 3);
  const pSeed = new Float32Array(pollenCount);
  for (let i = 0; i < pollenCount; i++) {
    pPos[i * 3] = -80 + pRng() * 130;
    pPos[i * 3 + 1] = 0.6 + pRng() * 14.0;
    pPos[i * 3 + 2] = -60 + pRng() * 120;
    pSeed[i] = pRng() * 100.0;
  }

  const pBaseAttr = new THREE.InstancedBufferAttribute(pPos, 3);
  const pSeedAttr = new THREE.InstancedBufferAttribute(pSeed, 1);
  const pGeo = new THREE.PlaneGeometry(0.06, 0.06);
  pGeo.setAttribute('aBasePos', pBaseAttr);
  pGeo.setAttribute('aSeed', pSeedAttr);

  const uPollenOpacity = uniform(settings.pollenEnabled ? 1.0 : 0.0);
  const vPollenAlpha = varyingProperty('float', 'vPollenAlpha');

  const pollenMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  pollenMat.fog = false;
  pollenMat.userData.allowUntextured = true;

  pollenMat.vertexNode = Fn(() => {
    const basePosNode = instancedBufferAttribute(pBaseAttr);
    const seedNode = instancedBufferAttribute(pSeedAttr);
    const drift = vec3(
      sin(time.mul(0.55).add(seedNode)).mul(0.75),
      cos(time.mul(0.7).add(seedNode.mul(1.7))).mul(0.4),
      sin(time.mul(0.45).add(seedNode.mul(2.3))).mul(0.75)
    );
    const worldCenter = modelWorldMatrix.mul(vec4(basePosNode.add(drift), 1.0)).xyz;
    const viewCenter = cameraViewMatrix.mul(vec4(worldCenter, 1.0));
    const viewDist = viewCenter.z.negate();
    vPollenAlpha.assign(
      float(1.0)
        .sub(smoothstep(8.0, 55.0, viewDist))
        .mul(float(0.45).add(float(0.45).mul(sin(time.mul(1.6).add(seedNode)))))
    );
    return cameraProjectionMatrix.mul(viewCenter.add(vec4(positionGeometry.xy, 0.0, 0.0)));
  })();

  pollenMat.colorNode = vec3(0.42, 0.42, 0.42);
  pollenMat.opacityNode = Fn(() => {
    const radialDist = length(uv().sub(0.5)).mul(2.0);
    const circleMask = float(1.0).sub(smoothstep(0.92, 1.0, radialDist));
    const soft = pow(max(0.0, float(1.0).sub(radialDist)), 2.2);
    return soft.mul(circleMask).mul(vPollenAlpha).mul(uPollenOpacity).mul(0.14);
  })();

  const pollenPoints = new THREE.InstancedMesh(pGeo, pollenMat, pollenCount);
  const pIdMat = new THREE.Matrix4();
  for (let i = 0; i < pollenCount; i++) {
    pollenPoints.setMatrixAt(i, pIdMat);
  }
  pollenPoints.instanceMatrix.needsUpdate = true;
  pollenPoints.frustumCulled = false;
  group.add(pollenPoints);

  urbanGroup.add(group);

  const rippleOut = [
    new THREE.Vector4(0, 0, 1, 0),
    new THREE.Vector4(0, 0, 1, 0),
    new THREE.Vector4(0, 0, 1, 0),
    new THREE.Vector4(0, 0, 1, 0),
    new THREE.Vector4(0, 0, 1, 0),
    new THREE.Vector4(0, 0, 1, 0),
  ];

  function syncSettings(s) {
    uPollenOpacity.value = s.pollenEnabled ? 1.0 : 0.0;
  }

  function update(elapsed, dt, playerUV) {
    boatMeshes.forEach((bm, idx) => {
      const ph = bm.base.phase;
      bm.mesh.position.y = bm.base.waterY - 0.04 + Math.sin(elapsed * 1.8 + ph) * 0.04;
      bm.mesh.rotation.z = Math.sin(elapsed * 1.3 + ph) * 0.048;
      bm.mesh.rotation.x = Math.cos(elapsed * 1.0 + ph) * 0.025;
      if (idx > 0 && idx - 1 < 2) {
        rippleOut[idx - 1].set(bm.base.u, bm.base.v, 1.35, 0.45);
      }
    });

    ducks.forEach((dk, idx) => {
      const ang = elapsed * dk.spec.speed * 0.55 + dk.spec.phase;
      const nu = Math.max(dk.spec.minU, Math.min(dk.spec.maxU, dk.spec.u + Math.cos(ang) * dk.spec.radius * 0.45));
      const nv = dk.spec.v + Math.sin(ang) * dk.spec.radius;
      const du = nu - dk.curU;
      const dv = nv - dk.curV;
      dk.curU = nu;
      dk.curV = nv;
      const wy = waterSurfaceYAtUV(nu, nv);
      dk.mesh.position.set(dk.curU, wy + 0.04 + Math.sin(elapsed * 3.5 + idx) * 0.015, dk.curV);
      if (Math.hypot(du, dv) > 0.0001) {
        dk.mesh.rotation.y = Math.atan2(du, dv);
      }
      if (idx >= 3 && idx - 1 < 6) {
        rippleOut[idx - 1].set(dk.curU, dk.curV, 0.7, 0.65);
      }
    });

    if (playerUV) {
      for (const gl of gulls) {
        if (!gl.flying) {
          gl.wingL.rotation.z = -0.15;
          gl.wingR.rotation.z = 0.15;
          const dist = Math.hypot(playerUV.u - gl.home.x, playerUV.v - gl.home.z);
          if (dist < 6.2) {
            gl.flying = true;
            gl.flightT = 0;
          }
        } else {
          gl.flightT += dt;
          const a = gl.flightT * 0.9;
          const rad = Math.min(18, gl.flightT * 3.5);
          const climb = Math.min(14, gl.flightT * 2.5);
          gl.mesh.position.set(
            gl.home.x + Math.cos(a) * rad,
            gl.home.y + climb + Math.sin(gl.flightT * 2.2) * 0.9,
            gl.home.z + Math.sin(a) * rad
          );
          gl.mesh.rotation.y = -a;
          const flap = Math.sin(gl.flightT * 11.5) * 0.68;
          gl.wingL.rotation.z = flap;
          gl.wingR.rotation.z = -flap;
          if (gl.flightT > 18) {
            gl.flying = false;
            gl.mesh.position.copy(gl.home);
          }
        }
      }
    }

    for (const sg of soaringGulls) {
      const { cu, cv, radius, alt, speed, phase } = sg.spec;
      const angle = elapsed * speed + phase;
      const u = cu + Math.cos(angle) * radius;
      const v = cv + Math.sin(angle) * radius;
      const y = alt + Math.sin(elapsed * 0.9 + phase) * 1.4;
      sg.mesh.position.set(u, y, v);

      const dir = speed >= 0 ? 1 : -1;
      sg.mesh.rotation.y = -angle + (dir > 0 ? 0 : Math.PI);
      sg.mesh.rotation.z = dir * 0.28;

      const flap = Math.sin(elapsed * 7.8 + phase) * 0.56;
      sg.wingL.rotation.z = flap;
      sg.wingR.rotation.z = -flap;
    }

    return rippleOut;
  }

  return { group, syncSettings, update };
}
