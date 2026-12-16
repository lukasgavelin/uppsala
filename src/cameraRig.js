import * as THREE from 'three/webgpu';
import { groundHeight, toUV, uvColliders } from './world.js';

export function createCameraRig(camera, pipeline, settings, onToast, onModeChange) {
  const renderer = pipeline.renderer;
  let mode = 'thirdPerson'; // 'thirdPerson' | 'drone'
  let yaw = -2.25;
  let pitch = 0.22;
  let distance = 4.6;

  const dronePos = new THREE.Vector3();
  let droneYaw = yaw;
  let dronePitch = -0.08;
  let isDragging = false;
  let pointerLocked = false;

  const droneKeys = {
    w: false,
    a: false,
    s: false,
    d: false,
    up: false,
    down: false,
    shift: false,
  };

  function toggleMode() {
    if (mode === 'thirdPerson') {
      mode = 'drone';
      dronePos.copy(camera.position);
      droneYaw = yaw;
      dronePitch = -pitch;
      onToast('Drönar- & fotoläge aktiverat (P tar foto, C återgår)');
    } else {
      mode = 'thirdPerson';
      onToast('Tredjepersonsläge aktiverat');
    }
    if (onModeChange) onModeChange(mode);
  }

  function capturePhoto() {
    pipeline.requestCapture((dataUrl) => {
      try {
        const a = document.createElement('a');
        const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.href = dataUrl;
        a.download = `uppsala-3d-${ts}.png`;
        a.click();
        onToast('Skärmbild sparad som PNG');
      } catch (err) {
        console.warn('Screenshot failed:', err);
      }
    });
  }

  // Pointer lock & mouse drag orbit
  const dom = renderer.domElement;
  dom.addEventListener('mousedown', (e) => {
    if (e.button === 0) isDragging = true;
  });
  window.addEventListener('mouseup', () => {
    isDragging = false;
  });
  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === dom;
  });

  window.addEventListener('mousemove', (e) => {
    if (!pointerLocked && !isDragging) return;
    const sens = 0.0024 * (settings.mouseSensitivity || 1.0);
    const inv = settings.invertY ? -1 : 1;
    if (mode === 'thirdPerson') {
      yaw -= e.movementX * sens;
      pitch = THREE.MathUtils.clamp(pitch + e.movementY * sens * inv, -0.22, 1.18);
    } else {
      droneYaw -= e.movementX * sens;
      dronePitch = THREE.MathUtils.clamp(dronePitch - e.movementY * sens * inv, -1.45, 1.45);
    }
  });

  dom.addEventListener(
    'wheel',
    (e) => {
      if (mode !== 'thirdPerson') return;
      distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.0035, 2.2, 11.5);
    },
    { passive: true }
  );

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyW') droneKeys.w = true;
    if (e.code === 'KeyS') droneKeys.s = true;
    if (e.code === 'KeyA') droneKeys.a = true;
    if (e.code === 'KeyD') droneKeys.d = true;
    if (e.code === 'KeyE' || e.code === 'Space') droneKeys.up = true;
    if (e.code === 'KeyQ' || e.code === 'ControlLeft') droneKeys.down = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') droneKeys.shift = true;
    if (e.code === 'KeyC') toggleMode();
    if (e.code === 'KeyP') capturePhoto();
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW') droneKeys.w = false;
    if (e.code === 'KeyS') droneKeys.s = false;
    if (e.code === 'KeyA') droneKeys.a = false;
    if (e.code === 'KeyD') droneKeys.d = false;
    if (e.code === 'KeyE' || e.code === 'Space') droneKeys.up = false;
    if (e.code === 'KeyQ' || e.code === 'ControlLeft') droneKeys.down = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') droneKeys.shift = false;
  });

  // Pull camera forward if ray from focus to desired cam position intersects a building wall
  function resolveCameraOcclusion(target, desiredPos) {
    const steps = 10;
    const test = new THREE.Vector3();
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      test.lerpVectors(target, desiredPos, t);
      const { u, v } = toUV(test.x, test.z);
      for (const box of uvColliders) {
        if (box.maxY - box.minY < 4.5) continue; // Only collide camera with tall buildings, not railings
        if (u > box.minU - 0.35 && u < box.maxU + 0.35 && v > box.minV - 0.35 && v < box.maxV + 0.35) {
          const safeT = Math.max(0.15, (s - 1) / steps);
          return test.lerpVectors(target, desiredPos, safeT).clone();
        }
      }
    }
    return desiredPos;
  }

  const desiredPos = new THREE.Vector3();
  const smoothPos = new THREE.Vector3();
  const lookVec = new THREE.Vector3();
  let initialized = false;
  let manualLocked = false;

  function setManualPose(pos, target) {
    manualLocked = true;
    camera.position.copy(pos);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function update(dt, playerFocus, bokehPass) {
    if (manualLocked) return;

    if (mode === 'thirdPerson') {
      const cosP = Math.cos(pitch);
      const offsetX = Math.sin(yaw) * cosP * distance;
      const offsetY = Math.sin(pitch) * distance;
      const offsetZ = Math.cos(yaw) * cosP * distance;

      desiredPos.set(playerFocus.x + offsetX, playerFocus.y + offsetY, playerFocus.z + offsetZ);
      const gh = groundHeight(desiredPos.x, desiredPos.z);
      if (desiredPos.y < gh + 0.42) desiredPos.y = gh + 0.42;

      const safePos = resolveCameraOcclusion(playerFocus, desiredPos);

      if (!initialized) {
        smoothPos.copy(safePos);
        initialized = true;
      } else {
        smoothPos.lerp(safePos, Math.min(1, dt * 14.0));
      }
      camera.position.copy(smoothPos);
      camera.lookAt(playerFocus);
    } else {
      // Free drone / photo camera
      const speed = droneKeys.shift ? 18.0 : 7.5;
      const fwdX = -Math.sin(droneYaw) * Math.cos(dronePitch);
      const fwdY = Math.sin(dronePitch);
      const fwdZ = -Math.cos(droneYaw) * Math.cos(dronePitch);
      const rightX = Math.cos(droneYaw);
      const rightZ = -Math.sin(droneYaw);

      if (droneKeys.w) {
        dronePos.x += fwdX * speed * dt;
        dronePos.y += fwdY * speed * dt;
        dronePos.z += fwdZ * speed * dt;
      }
      if (droneKeys.s) {
        dronePos.x -= fwdX * speed * dt;
        dronePos.y -= fwdY * speed * dt;
        dronePos.z -= fwdZ * speed * dt;
      }
      if (droneKeys.d) {
        dronePos.x += rightX * speed * dt;
        dronePos.z += rightZ * speed * dt;
      }
      if (droneKeys.a) {
        dronePos.x -= rightX * speed * dt;
        dronePos.z -= rightZ * speed * dt;
      }
      if (droneKeys.up) dronePos.y += speed * 0.8 * dt;
      if (droneKeys.down) dronePos.y -= speed * 0.8 * dt;

      const gh = groundHeight(dronePos.x, dronePos.z);
      if (dronePos.y < gh + 0.35) dronePos.y = gh + 0.35;
      dronePos.y = Math.min(68, dronePos.y);

      camera.position.copy(dronePos);
      lookVec.set(dronePos.x + fwdX, dronePos.y + fwdY, dronePos.z + fwdZ);
      camera.lookAt(lookVec);

      if (bokehPass && bokehPass.enabled) {
        const distToFocus = Math.max(4.5, Math.min(55.0, dronePos.distanceTo(playerFocus)));
        bokehPass.uniforms.focus.value = distToFocus;
      }
    }
  }

  function requestPointerLock() {
    if (dom.requestPointerLock) {
      try {
        dom.requestPointerLock();
      } catch {
        // Ignore if denied
      }
    }
  }

  return {
    get mode() {
      return mode;
    },
    get yaw() {
      return yaw;
    },
    get isPointerLocked() {
      return pointerLocked;
    },
    requestPointerLock,
    setManualPose,
    update,
  };
}
