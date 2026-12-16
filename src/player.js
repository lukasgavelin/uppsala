import * as THREE from 'three/webgpu';
import {
  RIVER_ANGLE,
  groundHeightUV,
  resolvePlayerCollisionUV,
  surfaceTypeUV,
  toUV,
  toXZ,
} from './world.js';

export function createPlayer(scene, texLib) {
  const group = new THREE.Group();
  group.name = 'player_character';

  // Textured procedural materials from texLib.makeMat (zero flat untextured surfaces)
  const jacketMat = texLib.makeMat('fabric', { repeat: 2, color: 0x4b583c }); // Olive winter/field jacket
  const jacketTrimMat = texLib.makeMat('fabric', { repeat: 2, color: 0x353f2b }); // Collar & hem trim
  const pantsMat = texLib.makeMat('fabric', { repeat: 2, color: 0x363833 }); // Charcoal-olive trousers
  const skinMat = texLib.makeMat('plasterCream', { repeat: 1, color: 0xdfb693, roughness: 0.78 });
  const beanieMat = texLib.makeMat('fabric', { repeat: 3, color: 0x6b2f2d }); // Knit winter beanie ("mössa")
  const bootMat = texLib.makeMat('woodVarnished', { repeat: 1, color: 0x261d17 });
  const packMat = texLib.makeMat('fabric', { repeat: 3, color: 0x6b5d3f }); // Hiking backpack
  const padMat = texLib.makeMat('fabric', { repeat: 2, color: 0x344a3c }); // Rolled sleeping mat
  const strapMat = texLib.makeMat('castIron', { repeat: 1 });

  // Articulated rig (~1.80 m tall) built with CapsuleGeometry and contoured shapes
  const hips = new THREE.Group();
  hips.position.y = 0.9;
  group.add(hips);

  // Contoured Pelvis
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.13, 6, 12), pantsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(1.0, 1.0, 0.78);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // Torso + Padded Winter Jacket + Collar + Backpack + Head
  const torso = new THREE.Group();
  torso.position.y = 0.06;
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.25, 8, 14), jacketMat);
  chest.scale.set(1.18, 1.0, 0.72);
  chest.position.y = 0.28;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  // Jacket lower hem skirt & front zipper placket
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.18, 0.14, 14), jacketTrimMat);
  hem.scale.set(1.14, 1.0, 0.72);
  hem.position.y = 0.04;
  hem.castShadow = true;
  torso.add(hem);

  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.44, 0.02), strapMat);
  zipper.position.set(0, 0.26, 0.115);
  torso.add(zipper);

  // Sculpted jacket collar wrapping neck
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.036, 8, 16, Math.PI * 1.55), jacketTrimMat);
  collar.rotation.x = Math.PI / 2 + 0.12;
  collar.rotation.z = -Math.PI * 0.28;
  collar.position.set(0, 0.56, -0.01);
  collar.castShadow = true;
  torso.add(collar);

  // Neck + Head + Knit Beanie ("mössa")
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.61;
  torso.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.09, 10), skinMat);
  neck.position.y = 0.02;
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), skinMat);
  head.scale.set(0.9, 1.06, 0.96);
  head.position.y = 0.145;
  head.castShadow = true;
  headGroup.add(head);

  const beanieCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.116, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    beanieMat
  );
  beanieCrown.position.set(0, 0.165, -0.012);
  beanieCrown.rotation.x = -0.18;
  beanieCrown.castShadow = true;
  headGroup.add(beanieCrown);

  const beanieCuff = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.026, 8, 16), beanieMat);
  beanieCuff.rotation.x = Math.PI / 2 - 0.18;
  beanieCuff.position.set(0, 0.17, -0.008);
  headGroup.add(beanieCuff);

  // Contoured Hiking Backpack with shoulder straps, chest buckle, side pockets & rolled sleeping mat
  const pack = new THREE.Group();
  pack.position.set(0, 0.3, -0.175);
  torso.add(pack);

  const packMain = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.22, 8, 14), packMat);
  packMain.scale.set(1.08, 1.0, 0.72);
  packMain.castShadow = true;
  packMain.receiveShadow = true;
  pack.add(packMain);

  const packTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    packMat
  );
  packTop.scale.set(1.06, 0.55, 0.72);
  packTop.position.set(0, 0.19, 0.005);
  packTop.castShadow = true;
  pack.add(packTop);

  for (const sx of [-0.132, 0.132]) {
    const pouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.13, 6, 8), packMat);
    pouch.position.set(sx, -0.06, 0.015);
    pouch.castShadow = true;
    pack.add(pouch);

    // Sleek shoulder strap hugging collar-to-chest below shoulder height
    const strapArch = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.017, 6, 14, Math.PI), strapMat);
    strapArch.rotation.y = Math.PI / 2;
    strapArch.scale.set(1.0, 0.72, 1.0);
    strapArch.position.set(sx * 0.72, 0.075, 0.115);
    pack.add(strapArch);

    const strapFront = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.22, 5, 8), strapMat);
    strapFront.position.set(sx * 0.72, -0.04, 0.215);
    pack.add(strapFront);
  }

  // Chest buckle strap
  const chestStrap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.02), strapMat);
  chestStrap.position.set(0, 0.02, 0.235);
  pack.add(chestStrap);

  const sleepRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.30, 12), padMat);
  sleepRoll.rotation.z = Math.PI / 2;
  sleepRoll.position.set(0, -0.225, -0.015);
  sleepRoll.castShadow = true;
  pack.add(sleepRoll);

  // Two-joint articulated Arms (shoulder -> upper arm -> elbow -> forearm -> hand)
  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.215, 0.49, 0);
    shoulder.rotation.z = side * 0.09;

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), jacketMat);
    shoulder.add(shoulderCap);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.18, 6, 10), jacketMat);
    upper.position.y = -0.125;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.25;
    elbow.rotation.x = -0.22; // Natural slight bend forward (+Z)
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.17, 6, 10), jacketMat);
    fore.position.y = -0.115;
    fore.castShadow = true;
    elbow.add(fore);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), skinMat);
    hand.scale.set(0.85, 1.15, 0.78);
    hand.position.y = -0.235;
    elbow.add(hand);

    torso.add(shoulder);
    return { shoulder, elbow };
  }

  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Two-joint articulated Legs (hip -> thigh -> knee -> calf -> rounded laced boot)
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, -0.04, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.27, 6, 12), pantsMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.39;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.27, 6, 12), pantsMat);
    shin.position.y = -0.185;
    shin.castShadow = true;
    knee.add(shin);

    const bootAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.058, 0.1, 10), bootMat);
    bootAnkle.position.y = -0.36;
    bootAnkle.castShadow = true;
    knee.add(bootAnkle);

    const bootFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.12, 6, 10), bootMat);
    bootFoot.rotation.x = Math.PI / 2;
    bootFoot.scale.set(1.05, 1.0, 0.85);
    bootFoot.position.set(0, -0.415, 0.05);
    bootFoot.castShadow = true;
    knee.add(bootFoot);

    hips.add(hip);
    return { hip, knee };
  }

  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  scene.add(group);

  // Helper to apply smooth stride pose given phase & speed blend [0..1]
  function applyStridePose(phase, amp, isRunning = false) {
    const s = Math.sin(phase);
    // Negative rotation.x swings limb FORWARD (+Z); positive knee.rotation.x bends calf BACK (-Z)
    legL.hip.rotation.x = s * amp;
    legR.hip.rotation.x = -s * amp;
    legL.knee.rotation.x = Math.max(0, Math.sin(phase + 0.65)) * amp * 1.15;
    legR.knee.rotation.x = Math.max(0, Math.sin(phase + Math.PI + 0.65)) * amp * 1.15;

    armL.shoulder.rotation.x = -s * amp * 0.72;
    armR.shoulder.rotation.x = s * amp * 0.72;
    armL.elbow.rotation.x = -0.22 - Math.max(0, -s) * 0.36 * amp;
    armR.elbow.rotation.x = -0.22 - Math.max(0, s) * 0.36 * amp;

    hips.position.y = 0.9 + Math.abs(Math.cos(phase)) * (isRunning ? 0.045 : 0.022) * (amp / 0.48);
    torso.rotation.y = s * 0.075 * (amp / 0.48);
    torso.rotation.x = (isRunning ? 0.14 : 0.06) * (amp / 0.48);
    hips.rotation.z = Math.cos(phase) * 0.025 * (amp / 0.48);
    pack.position.y = 0.3 + Math.cos(phase * 2) * 0.012 * (amp / 0.48);
  }

  // Spawn on S:t Eriks torg (Y = +3.0 m) looking toward Saluhallen, Vattugränd & Domkyrkan
  const spawn = toXZ(-45.5, -32.0);
  const state = {
    x: spawn.x,
    y: groundHeightUV(-45.5, -32.0),
    z: spawn.z,
    vy: 0,
    yaw: -1.1,
    onGround: true,
    stridePhase: 0,
    prevSin: 0,
    speed: 0,
    u: -45.5,
    v: -32.0,
  };
  group.position.set(state.x, state.y, state.z);
  group.rotation.y = state.yaw;

  const keys = {
    w: false,
    a: false,
    s: false,
    d: false,
    shift: false,
    space: false,
  };

  function onKey(e, down) {
    const k = e.code;
    if (k === 'KeyW' || k === 'ArrowUp') keys.w = down;
    if (k === 'KeyS' || k === 'ArrowDown') keys.s = down;
    if (k === 'KeyA' || k === 'ArrowLeft') keys.a = down;
    if (k === 'KeyD' || k === 'ArrowRight') keys.d = down;
    if (k === 'ShiftLeft' || k === 'ShiftRight') keys.shift = down;
    if (k === 'Space') keys.space = down;
  }

  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));

  const moveVec = new THREE.Vector3();
  const focusTarget = new THREE.Vector3();

  function update(dt, elapsed, cameraYaw, isInputActive, onFootstep) {
    let fwd = 0;
    let strafe = 0;
    if (isInputActive) {
      if (keys.w) fwd += 1;
      if (keys.s) fwd -= 1;
      if (keys.d) strafe += 1;
      if (keys.a) strafe -= 1;
    }

    const moving = fwd !== 0 || strafe !== 0;
    const isRunning = moving && keys.shift;
    const targetSpeed = moving ? (isRunning ? 5.8 : 3.1) : 0;

    if (moving) {
      const camFwdX = -Math.sin(cameraYaw);
      const camFwdZ = -Math.cos(cameraYaw);
      const camRightX = Math.cos(cameraYaw);
      const camRightZ = -Math.sin(cameraYaw);

      moveVec.set(camFwdX * fwd + camRightX * strafe, 0, camFwdZ * fwd + camRightZ * strafe).normalize();

      const desiredYaw = Math.atan2(moveVec.x, moveVec.z);
      let diff = desiredYaw - state.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      state.yaw += diff * Math.min(1, dt * 11.0);
    }

    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 12.0);

    // Integrate horizontal motion in UV space with collision sliding
    const stepX = moveVec.x * state.speed * dt;
    const stepZ = moveVec.z * state.speed * dt;
    const nextUV = toUV(state.x + stepX, state.z + stepZ);
    const resolved = resolvePlayerCollisionUV(nextUV.u, nextUV.v, state.y, 0.36);
    const nextXZ = toXZ(resolved.u, resolved.v);
    state.x = nextXZ.x;
    state.z = nextXZ.z;
    state.u = resolved.u;
    state.v = resolved.v;

    // Vertical gravity & jump
    const gH = groundHeightUV(state.u, state.v);
    if (isInputActive && keys.space && state.onGround) {
      state.vy = 6.6;
      state.onGround = false;
    }

    const wasOnGround = state.onGround;
    state.vy -= 18.5 * dt;
    state.y += state.vy * dt;

    if (state.y <= gH || (wasOnGround && !keys.space && state.vy <= 0 && state.y - gH < 0.34)) {
      if (!state.onGround && state.vy < -3.0 && onFootstep) {
        onFootstep(surfaceTypeUV(state.u, state.v), isRunning, true);
      }
      state.y = gH;
      state.vy = 0;
      state.onGround = true;
    } else if (state.y > gH + 0.08) {
      state.onGround = false;
    }

    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.yaw;

    // Procedural walk/sprint/idle/jump animation proportional to speed
    if (!state.onGround) {
      legL.hip.rotation.x = -0.35;
      legL.knee.rotation.x = 0.45;
      legR.hip.rotation.x = 0.25;
      legR.knee.rotation.x = 0.25;
      armL.shoulder.rotation.x = 0.38;
      armR.shoulder.rotation.x = -0.42;
      armL.elbow.rotation.x = -0.45;
      armR.elbow.rotation.x = -0.45;
      torso.rotation.x = 0.08;
    } else if (state.speed > 0.15) {
      const speedNorm = Math.min(1.6, state.speed / 3.1);
      const freq = 7.4 * (0.75 + speedNorm * 0.45);
      const amp = 0.46 * Math.min(1.5, speedNorm);
      state.stridePhase += dt * freq;
      const s = Math.sin(state.stridePhase);
      if ((state.prevSin < 0 && s >= 0) || (state.prevSin > 0 && s <= 0)) {
        if (onFootstep) onFootstep(surfaceTypeUV(state.u, state.v), isRunning, false);
      }
      state.prevSin = s;
      applyStridePose(state.stridePhase, amp, isRunning);
    } else {
      // Idle breathing & smooth return to neutral stance
      const breath = Math.sin(elapsed * 1.9);
      legL.hip.rotation.x *= 0.85;
      legR.hip.rotation.x *= 0.85;
      legL.knee.rotation.x *= 0.85;
      legR.knee.rotation.x *= 0.85;
      armL.shoulder.rotation.x *= 0.85;
      armR.shoulder.rotation.x *= 0.85;
      armL.elbow.rotation.x += (-0.2 - armL.elbow.rotation.x) * 0.15;
      armR.elbow.rotation.x += (-0.2 - armR.elbow.rotation.x) * 0.15;
      hips.position.y = 0.9 + breath * 0.008;
      hips.rotation.z *= 0.85;
      torso.rotation.x = breath * 0.012;
      torso.rotation.y *= 0.85;
      pack.position.y = 0.3;
    }
  }

  function setPoseUV(u, v, yawUV, stridePhase = null) {
    const xz = toXZ(u, v);
    const y = groundHeightUV(u, v);
    state.u = u;
    state.v = v;
    state.x = xz.x;
    state.y = y;
    state.z = xz.z;
    state.yaw = yawUV + RIVER_ANGLE;
    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.yaw;
    if (stridePhase !== null) {
      applyStridePose(stridePhase, 0.46, false);
    }
  }

  function getFocusTarget() {
    return focusTarget.set(state.x, state.y + 1.42, state.z);
  }

  return {
    group,
    state,
    update,
    setPoseUV,
    getFocusTarget,
  };
}
