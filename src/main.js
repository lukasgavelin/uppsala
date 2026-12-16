import * as THREE from 'three/webgpu';
import { createSettings } from './settings.js';
import { createTextureLibrary } from './textures.js';
import { createRendererPipeline } from './renderer.js';
import { createSkyAndLights } from './sky.js';
import { createSettingsGUI } from './gui.js';
import { buildTerrain } from './terrain.js';
import { buildWater } from './water.js';
import { buildDombron } from './bridge.js';
import { buildBuildings } from './buildings.js';
import { buildTrees } from './trees.js';
import { buildClutter } from './clutter.js';
import { buildLife } from './life.js';
import { createPlayer } from './player.js';
import { createCameraRig } from './cameraRig.js';
import { createAudioEngine } from './audio.js';
import { RIVER_ANGLE, toXZ, zoneNameAt } from './world.js';

const app = document.getElementById('app');
const loaderEl = document.getElementById('loader');
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const enterBtn = document.getElementById('enter-btn');
const hudTop = document.getElementById('hud-top');
const hudZone = document.getElementById('hud-zone');
const hudFps = document.getElementById('hud-fps');
const hudControls = document.getElementById('hud-controls');
const hudPhoto = document.getElementById('hud-photo');
const toastEl = document.getElementById('toast');
const crosshairEl = document.getElementById('crosshair');

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 3200);
}

function setProgress(pct, text) {
  progressFill.style.width = `${Math.round(pct * 100)}%`;
  progressText.textContent = text;
}

function auditScene(scene, groundAuditList) {
  let untexturedStandardMaterials = 0;
  const untexturedNames = [];
  const checkedMats = new Set();

  scene.traverse((obj) => {
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || checkedMats.has(mat)) continue;
      checkedMats.add(mat);
      if (mat.isMeshStandardMaterial && !mat.userData.allowUntextured) {
        const hasMaps = Boolean(mat.map && mat.roughnessMap && (mat.normalMap || mat.bumpMap));
        if (!hasMaps) {
          untexturedStandardMaterials++;
          untexturedNames.push(mat.name || obj.name || 'unnamed');
        }
      }
    }
  });

  let floatingInstances = 0;
  const floatingDetails = [];
  for (const item of groundAuditList) {
    const diff = Math.abs(item.y - item.expectedY);
    if (diff > 0.08) {
      floatingInstances++;
      floatingDetails.push({ ...item, diff });
    }
  }

  return {
    untexturedStandardMaterials,
    untexturedNames,
    floatingInstances,
    floatingDetails,
  };
}

async function main() {
  const settingsCtrl = createSettings();
  const settings = settingsCtrl.state;
  let dynScale = settings.renderScale;

  const scene = new THREE.Scene();
  const urbanGroup = new THREE.Group();
  urbanGroup.name = 'uppsala_urban';
  urbanGroup.rotation.y = RIVER_ANGLE;
  scene.add(urbanGroup);

  const initW = Math.max(1, app.clientWidth || window.innerWidth);
  const initH = Math.max(1, app.clientHeight || window.innerHeight);
  const camera = new THREE.PerspectiveCamera(settings.fov, initW / initH, 0.15, 900);

  setProgress(0.05, 'Initierar WebGPU / tecknad tuschskiss & penseldrag…');
  const pipeline = await createRendererPipeline(app, scene, camera, settings);
  const skySystem = createSkyAndLights(scene, pipeline.renderer, settings);

  const texLib = await createTextureLibrary(settings, (p, label) => {
    setProgress(0.08 + p * 0.52, label);
  });

  setProgress(0.64, 'Bygger kajer, Fyrisån och Dombron…');
  buildTerrain(urbanGroup, texLib, settings);
  const waterSystem = buildWater(urbanGroup, texLib, settings, skySystem);
  const bridgeSystem = buildDombron(urbanGroup, texLib, settings);

  setProgress(0.76, 'Reser Saluhallen, Upplandsmuseet, Skytteanum och Domkyrkan…');
  const buildingsSystem = buildBuildings(urbanGroup, texLib, settings);

  setProgress(0.86, 'Planterar sommarlindar, cyklar och spår av liv…');
  const treeSystem = buildTrees(urbanGroup, texLib, settings, skySystem);
  const clutterSystem = buildClutter(urbanGroup, texLib, settings);
  const lifeSystem = buildLife(urbanGroup, texLib, settings, skySystem);

  setProgress(0.95, 'Förbereder spelkaraktär och ljudbild…');
  const player = createPlayer(scene, texLib);
  const audio = createAudioEngine(settings);
  const guiCtrl = createSettingsGUI(settingsCtrl, showToast);

  skySystem.update(new THREE.Vector3(0, 0, 0), 0);
  setProgress(0.97, 'Bygger breda penseldrag, dubbelkonturer & kokande skisslinjer…');
  await pipeline.initPostProcessing(skySystem.sunLight);

  const camRig = createCameraRig(camera, pipeline, settings, showToast, (mode) => {
    const isPhoto = mode === 'drone';
    hudPhoto.hidden = !isPhoto;
    hudControls.hidden = isPhoto || controlsHidden;
    crosshairEl.hidden = isPhoto || !camRig.isPointerLocked;
    pipeline.syncSettings(settings, isPhoto);
  });

  // Wire reactive settings updates
  settingsCtrl.onChange((s, key) => {
    if (key === 'fov') {
      camera.fov = s.fov;
      camera.updateProjectionMatrix();
    }
    if (key === 'renderScale' || key === 'preset' || key === 'adaptiveResolution') {
      dynScale = s.renderScale;
      pipeline.resize(app.clientWidth || window.innerWidth, app.clientHeight || window.innerHeight, dynScale);
    }
    if (key === 'showFps') {
      hudFps.hidden = !s.showFps || s.isShotMode;
    }
    pipeline.syncSettings(s, camRig.mode === 'drone');
    texLib.syncSettings(s);
    skySystem.applySettings(s);
    waterSystem.syncSettings(s);
    bridgeSystem.syncSettings(s);
    buildingsSystem.syncSettings(s);
    clutterSystem.syncSettings(s);
    lifeSystem.syncSettings(s);
  });

  window.addEventListener('resize', () => {
    const w = Math.max(1, app.clientWidth || window.innerWidth);
    const h = Math.max(1, app.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.resize(w, h, dynScale);
  });

  let controlsHidden = false;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyG') guiCtrl.toggleVisible();
    if (e.code === 'KeyH') {
      controlsHidden = !controlsHidden;
      hudControls.hidden = controlsHidden || camRig.mode === 'drone';
    }
  });

  // Deterministic headless screenshot mode (?shot=1..4)
  if (settings.isShotMode) {
    loaderEl.style.display = 'none';
    hudTop.hidden = true;
    hudControls.hidden = true;
    hudPhoto.hidden = true;
    crosshairEl.hidden = true;

    const uvVec = (u, y, v) => {
      const xz = toXZ(u, v);
      return new THREE.Vector3(xz.x, y, xz.z);
    };

    function applyShotPose(shot) {
      if (shot === 1) {
        // Elevated overview fitting 100% of Uppsala Domkyrka spire finials, Saluhallen, Upplandsmuseet, Kvarnfallet & Dombron
        player.setPoseUV(-45.5, -32.0, 1.57);
        camRig.setManualPose(uvVec(68.0, 62.0, 60.0), uvVec(-44.0, 23.5, -2.0));
      } else if (shot === 2) {
        // Unobstructed East quay view framing Kvarnfallet waterfall + foam, Upplandsmuseet & Saluhallen apse
        player.setPoseUV(-45.5, -32.0, 1.57);
        camRig.setManualPose(uvVec(12.2, 3.35, 11.2), uvVec(-13.5, 4.5, -11.5));
      } else if (shot === 3) {
        // Street-level on S:t Eriks torg (+3m) behind striding player approaching Saluhallen open SW portal & bunting
        player.setPoseUV(-44.8, -36.0, 1.57, 0.95);
        camRig.setManualPose(uvVec(-49.2, 4.88, -35.2), uvVec(-26.0, 6.0, -36.2));
      } else if (shot === 4) {
        // Eye-level on Dombron looking across Fyristorg, Gillbergska & Skytteanum arch up to Domkyrkan (+8.5m ridge!)
        player.setPoseUV(-45.5, -32.0, 1.57);
        camRig.setManualPose(uvVec(5.5, 3.35, 20.8), uvVec(-62.0, 21.0, 12.0));
      }
      camera.updateMatrixWorld(true);
    }

    async function captureShot(shot) {
      applyShotPose(shot);
      pipeline.resetTemporal();

      // Warm up 2 frames + 1 RAF frame so TRAA, SSGI, SSR, Reflector, shadow maps & water converge cleanly
      for (let f = 0; f < 2; f++) {
        await new Promise((r) => setTimeout(r, 0));
        const t = 4.0 + f * 0.016;
        const ripples = lifeSystem.update(t, 0.016, player.state);
        treeSystem.update(t);
        waterSystem.update(t, ripples);
        skySystem.update(camera.position.clone().lerp(new THREE.Vector3(0, 0, 0), 0.35), t);
        pipeline.renderFrame(skySystem.sunDir, t);
      }

      await new Promise((resolve) => {
        requestAnimationFrame(() => {
          const t = 4.16;
          const ripples = lifeSystem.update(t, 0.016, player.state);
          treeSystem.update(t);
          waterSystem.update(t, ripples);
          skySystem.update(camera.position.clone().lerp(new THREE.Vector3(0, 0, 0), 0.35), t);
          pipeline.renderFrame(skySystem.sunDir, t);
          resolve();
        });
      });

      const audit = auditScene(scene, clutterSystem.groundAuditList);
      window.__stats = {
        drawCalls: pipeline.renderer.info.render.drawCalls ?? pipeline.renderer.info.render.calls,
        triangles: pipeline.renderer.info.render.triangles,
        backend: pipeline.backendName,
        aoKind: pipeline.aoKind,
        bikeCount: clutterSystem.bikeCount,
        treeCount: treeSystem.treeCount,
        leafClusters: treeSystem.clusterCount,
        ...audit,
      };
      return window.__stats;
    }

    window.__setShot = captureShot;
    await captureShot(settings.shotIndex);
    window.__ready = true;
    return;
  }

  // Interactive startup
  setProgress(1.0, 'Redo');
  enterBtn.hidden = false;

  let entered = false;
  enterBtn.addEventListener('click', () => {
    entered = true;
    audio.init();
    loaderEl.classList.add('fade-out');
    setTimeout(() => {
      loaderEl.style.display = 'none';
    }, 580);
    hudTop.hidden = false;
    hudControls.hidden = false;
    hudFps.hidden = !settings.showFps;
    camRig.requestPointerLock();
  });

  pipeline.renderer.domElement.addEventListener('click', () => {
    if (entered) {
      audio.init();
      camRig.requestPointerLock();
    }
  });

  const timer = new THREE.Timer();
  let fpsAccum = 0;
  let fpsFrames = 0;

  // Adaptive resolution: lower render scale when the frame rate drops, raise it again when there is headroom
  const MIN_DYN_SCALE = 0.55;
  let adaptAccum = 0;
  let adaptFrames = 0;
  let upCooldown = 0;
  let lastFrameTs = 0;

  function applyDynScale(next) {
    if (Math.abs(next - dynScale) < 0.001) return;
    dynScale = next;
    pipeline.resize(app.clientWidth || window.innerWidth, app.clientHeight || window.innerHeight, dynScale);
  }

  document.addEventListener('visibilitychange', () => {
    lastFrameTs = 0;
    adaptAccum = 0;
    adaptFrames = 0;
  });

  function animate(timestamp) {
    requestAnimationFrame(animate);

    // Frame-rate cap (saves GPU/battery on 120-144 Hz displays)
    const cap = settings.fpsCap || 0;
    if (cap > 0 && lastFrameTs > 0) {
      const interval = 1000 / cap;
      const sinceLast = timestamp - lastFrameTs;
      if (sinceLast < interval - 1) return;
      lastFrameTs = timestamp - (sinceLast % interval);
    } else {
      lastFrameTs = timestamp;
    }

    timer.update(timestamp);
    const rawDt = timer.getDelta();
    const dt = Math.min(0.05, rawDt);
    const elapsed = timer.getElapsed();

    const canWalk = entered && camRig.mode === 'thirdPerson';
    player.update(dt, elapsed, camRig.yaw, canWalk, (surface, isRunning, isLanding) => {
      audio.playFootstep(surface, isRunning, isLanding);
    });

    const focus = player.getFocusTarget();
    camRig.update(dt, focus, pipeline.bokehPass);
    crosshairEl.hidden = !entered || camRig.mode === 'drone' || !camRig.isPointerLocked;

    const ripples = lifeSystem.update(elapsed, dt, player.state);
    treeSystem.update(elapsed);
    waterSystem.update(elapsed, ripples);
    skySystem.update(camRig.mode === 'drone' ? camera.position : focus, elapsed);

    if (entered) {
      const listener = camRig.mode === 'drone' ? camera.position : focus;
      audio.update(elapsed, listener, clutterSystem.radioPos, clutterSystem.phonePos);
      hudZone.textContent = zoneNameAt(player.state.x, player.state.z);
    }

    pipeline.renderFrame(skySystem.sunDir, elapsed);

    if (entered && settings.adaptiveResolution) {
      adaptAccum += Math.min(rawDt, 0.25);
      adaptFrames++;
      upCooldown = Math.max(0, upCooldown - rawDt);
      if (adaptAccum >= 1.5) {
        const measuredFps = adaptFrames / adaptAccum;
        const target = cap > 0 ? cap : 60;
        if (measuredFps < target * 0.85 && dynScale > MIN_DYN_SCALE) {
          applyDynScale(Math.max(MIN_DYN_SCALE, dynScale - 0.1));
          upCooldown = 6.0;
        } else if (measuredFps > target * 0.95 && dynScale < settings.renderScale && upCooldown <= 0) {
          applyDynScale(Math.min(settings.renderScale, dynScale + 0.05));
        }
        adaptAccum = 0;
        adaptFrames = 0;
      }
    }

    fpsAccum += rawDt;
    fpsFrames++;
    if (fpsAccum >= 0.5) {
      const fps = Math.round(fpsFrames / fpsAccum);
      const calls = pipeline.renderer.info.render.drawCalls ?? pipeline.renderer.info.render.calls;
      hudFps.textContent = `${fps} FPS · ${pipeline.backendName} · ${calls} anrop · ${Math.round(dynScale * 100)} % upplösning`;
      fpsAccum = 0;
      fpsFrames = 0;
    }
  }

  requestAnimationFrame(animate);
}

main().catch((err) => {
  console.error(err);
  progressText.textContent = `Fel vid laddning: ${err.message}`;
});
