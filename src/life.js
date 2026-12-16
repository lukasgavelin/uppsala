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
  COPING_Y,
  EAST_STAIR,
  QUAY_HALF_W,
  WATER_Y,
  WEST_STAIR,
  bridgeHeight,
} from './world.js';

export function buildLife(urbanGroup, texLib, settings, skySystem) {
  const group = new THREE.Group();
  group.name = 'summer_life';

  const woodHullMat = texLib.makeMat('woodVarnished', { repeat: 2 });
  const paintedBoatMat = texLib.makeMat('paintedMetal', { repeat: 2, color: 0xdfe6e1 });
  const canoeMat = texLib.makeMat('paintedMetal', { repeat: 2, color: 0x335b43 });
  const oarMat = texLib.makeMat('woodWeathered', { repeat: 1 });
  const ropeMat = texLib.makeMat('fabric', { repeat: 1, color: 0xc2b08e });

  // =========================================================================
  // 1. MOORED WOODEN ROWBOATS & HALF-BEACHED CANOE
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
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.24;
    hull.castShadow = true;
    hull.receiveShadow = true;
    boat.add(hull);

    // Inner dark hull well + wooden benches (tofts) + pair of oars
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 2.2), woodHullMat);
    inner.position.set(0, 0.25, 0.1);
    boat.add(inner);

    for (const bz of [-0.55, 0.2, 0.95]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.045, 0.26), woodHullMat);
      bench.position.set(0, 0.29, bz);
      bench.castShadow = true;
      boat.add(bench);
    }

    for (const side of [-1, 1]) {
      const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.1, 6), oarMat);
      oar.rotation.x = Math.PI / 2;
      oar.rotation.z = side * 0.08;
      oar.position.set(side * 0.34, 0.33, 0.2);
      boat.add(oar);
    }

    return boat;
  }

  const mooredBoats = [
    { u: -9.55, v: 19.2, yaw: 0.08, mat: woodHullMat, phase: 0.0 },
    { u: -9.35, v: 24.4, yaw: -0.14, mat: paintedBoatMat, phase: 2.1 },
    { u: 9.45, v: -25.2, yaw: 3.05, mat: woodHullMat, phase: 4.2 },
  ];

  const boatMeshes = mooredBoats.map((mb) => {
    const b = createRowboat(mb.mat);
    b.position.set(mb.u, WATER_Y - 0.05, mb.v);
    b.rotation.y = mb.yaw;
    group.add(b);

    // Slack mooring rope from boat bow toward quay edge
    const ropeLen = 1.65;
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, ropeLen, 5), ropeMat);
    rope.position.set(mb.u + (mb.u < 0 ? -0.75 : 0.75), WATER_Y + 0.45, mb.v - 1.15);
    rope.rotation.z = mb.u < 0 ? 0.95 : -0.95;
    group.add(rope);

    return { mesh: b, base: mb };
  });

  // Half-beached canoe resting partly on the East quay stone landing ("5 minutes ago"!)
  {
    const canoe = new THREE.Group();
    const cGeo = new THREE.CylinderGeometry(0.42, 0.24, 3.9, 10, 1, false, 0, Math.PI);
    cGeo.rotateZ(Math.PI / 2);
    cGeo.rotateY(Math.PI / 2);
    const hull = new THREE.Mesh(cGeo, canoeMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    canoe.add(hull);

    const paddle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.5, 6), oarMat);
    paddle.rotation.z = Math.PI / 2;
    paddle.position.set(0, 0.14, 0.2);
    canoe.add(paddle);

    canoe.position.set(11.1, (EAST_STAIR.landingY + WATER_Y) * 0.5 + 0.08, -21.2);
    canoe.rotation.y = -0.62;
    canoe.rotation.x = 0.16; // Bow resting up on the stone landing, stern in the water
    group.add(canoe);
  }

  // =========================================================================
  // 2. SWIMMING MALLARD DUCKS ON FYRISÅN
  // =========================================================================
  const duckGreenMat = texLib.makeMat('fabric', { repeat: 1, color: 0x1d5235 });
  const duckBrownMat = texLib.makeMat('fabric', { repeat: 1, color: 0x6b533e });
  const duckBeakMat = texLib.makeMat('paintedMetal', { repeat: 1, color: 0xe6a832 });

  const ducks = [];
  const duckSeeds = [
    { u: -3.5, v: -16.0, speed: 0.42, male: true, radius: 3.2, phase: 0.2 },
    { u: -4.2, v: -15.2, speed: 0.42, male: false, radius: 3.0, phase: 0.5 },
    { u: 4.0, v: 16.0, speed: 0.36, male: true, radius: 3.8, phase: 2.4 },
    { u: 4.8, v: 16.7, speed: 0.36, male: false, radius: 3.6, phase: 2.7 },
    { u: -2.0, v: 32.0, speed: 0.32, male: true, radius: 4.2, phase: 4.1 },
  ];

  for (const ds of duckSeeds) {
    const d = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), ds.male ? duckBrownMat : duckBrownMat);
    body.scale.set(0.85, 0.65, 1.45);
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), ds.male ? duckGreenMat : duckBrownMat);
    head.position.set(0, 0.14, 0.21);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.1, 6), duckBeakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.12, 0.31);
    d.add(body, head, beak);
    d.position.set(ds.u, WATER_Y + 0.04, ds.v);
    group.add(d);
    ducks.push({ mesh: d, spec: ds, curU: ds.u, curV: ds.v });
  }

  // =========================================================================
  // 3. PERCHED SEAGULLS (fly away in circles if player approaches!)
  // =========================================================================
  const gullWhiteMat = texLib.makeMat('fabric', { repeat: 1, color: 0xf4f2ed });
  const gullGreyMat = texLib.makeMat('fabric', { repeat: 1, color: 0x8d97a1 });

  const gullSpots = [
    { u: 7.2, y: bridgeHeight(7.2) + 4.15, v: -6.2 },
    { u: -7.2, y: bridgeHeight(-7.2) + 4.15, v: 6.2 },
    { u: 11.2, y: COPING_Y + 1.18, v: -11.2 },
    { u: -11.2, y: COPING_Y + 1.18, v: 11.5 },
    { u: 11.2, y: COPING_Y + 1.18, v: 22.0 },
  ];

  const gulls = gullSpots.map((gs, idx) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), gullWhiteMat);
    body.scale.set(0.8, 0.75, 1.6);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), gullWhiteMat);
    head.position.set(0, 0.11, 0.18);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 5), duckBeakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.1, 0.26);

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.16), gullGreyMat);
    wingL.position.set(-0.22, 0.05, 0);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.16), gullGreyMat);
    wingR.position.set(0.22, 0.05, 0);

    g.add(body, head, beak, wingL, wingR);
    g.position.set(gs.u, gs.y, gs.v);
    g.rotation.y = idx * 1.1;
    group.add(g);

    return {
      mesh: g,
      wingL,
      wingR,
      home: new THREE.Vector3(gs.u, gs.y, gs.v),
      flying: false,
      flightT: 0,
    };
  });

  // High-circling airborne seagulls riding thermals above Fyrisån
  const soaringSpecs = [
    { cu: 1.5, cv: -28.0, radius: 14.0, alt: 13.5, speed: 0.22, phase: 1.2 },
    { cu: 1.5, cv: 12.0, radius: 19.0, alt: 13.4, speed: -0.18, phase: 2.3 },
    { cu: -4.0, cv: -22.0, radius: 15.0, alt: 12.2, speed: 0.19, phase: 4.1 },
  ];
  const soaringGulls = soaringSpecs.map((spec) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), gullWhiteMat);
    body.scale.set(0.78, 0.72, 1.75);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), gullWhiteMat);
    head.position.set(0, 0.08, 0.2);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.18), gullWhiteMat);
    tail.position.set(0, 0.02, -0.25);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.09, 5), duckBeakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.07, 0.28);

    const wingL = new THREE.Group();
    const wingLInner = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.17), gullGreyMat);
    wingLInner.position.set(-0.23, 0, 0);
    wingL.add(wingLInner);
    wingL.position.set(-0.04, 0.04, 0.02);

    const wingR = new THREE.Group();
    const wingRInner = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.17), gullGreyMat);
    wingRInner.position.set(0.23, 0, 0);
    wingR.add(wingRInner);
    wingR.position.set(0.04, 0.04, 0.02);

    g.add(body, head, tail, beak, wingL, wingR);
    group.add(g);
    return { mesh: g, wingL, wingR, spec };
  });

  // =========================================================================
  // 4. GOLDEN-HOUR SUMMER POLLEN & MIDGES (GPU Billboard Instanced Quads in TSL)
  // =========================================================================
  const pollenCount = 1100;
  const pRng = createRng(9955);
  const pPos = new Float32Array(pollenCount * 3);
  const pSeed = new Float32Array(pollenCount);
  for (let i = 0; i < pollenCount; i++) {
    pPos[i * 3] = (pRng() - 0.5) * 105;
    pPos[i * 3 + 1] = 0.45 + pRng() * 9.5;
    pPos[i * 3 + 2] = (pRng() - 0.5) * 115;
    pSeed[i] = pRng() * 100.0;
  }

  const pBaseAttr = new THREE.InstancedBufferAttribute(pPos, 3);
  const pSeedAttr = new THREE.InstancedBufferAttribute(pSeed, 1);
  const pGeo = new THREE.PlaneGeometry(0.055, 0.055);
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
      sin(time.mul(0.45).add(seedNode)).mul(0.65),
      cos(time.mul(0.62).add(seedNode.mul(1.7))).mul(0.35),
      sin(time.mul(0.38).add(seedNode.mul(2.3))).mul(0.65)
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
    return soft.mul(circleMask).mul(vPollenAlpha).mul(uPollenOpacity).mul(0.16);
  })();

  const pollenPoints = new THREE.InstancedMesh(pGeo, pollenMat, pollenCount);
  const pIdMat = new THREE.Matrix4();
  for (let i = 0; i < pollenCount; i++) {
    pollenPoints.setMatrixAt(i, pIdMat);
  }
  pollenPoints.instanceMatrix.needsUpdate = true;
  pollenPoints.castShadow = false;
  pollenPoints.receiveShadow = false;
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

    // Gently bob moored rowboats
    boatMeshes.forEach((bm, idx) => {
      const ph = bm.base.phase;
      bm.mesh.position.y = WATER_Y - 0.05 + Math.sin(elapsed * 1.45 + ph) * 0.028;
      bm.mesh.rotation.z = Math.sin(elapsed * 1.15 + ph) * 0.035;
      bm.mesh.rotation.x = Math.cos(elapsed * 0.9 + ph) * 0.02;
      if (idx < 2) {
        rippleOut[idx].set(bm.base.u, bm.base.v, 1.35, 0.45);
      }
    });

    // Glide mallard ducks lazily along Fyrisån
    ducks.forEach((dk, idx) => {
      const ang = elapsed * dk.spec.speed * 0.45 + dk.spec.phase;
      const nu = dk.spec.u + Math.cos(ang) * dk.spec.radius * 0.45;
      const nv = dk.spec.v + Math.sin(ang) * dk.spec.radius;
      const du = nu - dk.curU;
      const dv = nv - dk.curV;
      dk.curU = Math.max(-(QUAY_HALF_W - 1.2), Math.min(QUAY_HALF_W - 1.2, nu));
      dk.curV = nv;
      dk.mesh.position.set(dk.curU, WATER_Y + 0.04 + Math.sin(elapsed * 3.0 + idx) * 0.012, dk.curV);
      if (Math.hypot(du, dv) > 0.0001) {
        dk.mesh.rotation.y = Math.atan2(du, dv);
      }
      if (idx + 2 < 6) {
        rippleOut[idx + 2].set(dk.curU, dk.curV, 0.7, 0.65);
      }
    });

    // Update seagulls (perched vs spooked flight)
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
          const a = gl.flightT * 0.85;
          const rad = Math.min(18, gl.flightT * 3.2);
          const climb = Math.min(14, gl.flightT * 2.4);
          gl.mesh.position.set(
            gl.home.x + Math.cos(a) * rad,
            gl.home.y + climb + Math.sin(gl.flightT * 2.0) * 0.8,
            gl.home.z + Math.sin(a) * rad
          );
          gl.mesh.rotation.y = -a;
          const flap = Math.sin(gl.flightT * 11.0) * 0.65;
          gl.wingL.rotation.z = flap;
          gl.wingR.rotation.z = -flap;
          if (gl.flightT > 18) {
            gl.flying = false;
            gl.mesh.position.copy(gl.home);
          }
        }
      }
    }

    // Update high-circling airborne gulls above Fyrisån (gliding + gentle flap cycles)
    for (const sg of soaringGulls) {
      const { cu, cv, radius, alt, speed, phase } = sg.spec;
      const angle = elapsed * speed + phase;
      const u = cu + Math.cos(angle) * radius;
      const v = cv + Math.sin(angle) * radius;
      const y = alt + Math.sin(elapsed * 0.65 + phase) * 1.1;
      sg.mesh.position.set(u, y, v);

      const dir = speed >= 0 ? 1 : -1;
      sg.mesh.rotation.y = -angle + (dir > 0 ? 0 : Math.PI);
      sg.mesh.rotation.z = dir * 0.24;

      const glideGate = Math.max(0, Math.sin(elapsed * 0.45 + phase));
      const flap = glideGate > 0.35 ? Math.sin(elapsed * 7.8 + phase) * 0.48 * glideGate : 0.12;
      sg.wingL.rotation.z = flap;
      sg.wingR.rotation.z = -flap;
    }

    return rippleOut;
  }

  return { group, syncSettings, update };
}
