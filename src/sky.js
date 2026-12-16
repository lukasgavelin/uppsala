import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { vec3, vec4 } from 'three/tsl';

// Fixed high-summer midsummer Golden Hour (~21:30, sun low in NW behind Domkyrkan)
export function createSkyAndLights(scene, renderer, settings) {
  const sky = new SkyMesh();
  sky.scale.setScalar(4500);
  // Soft-knee HDR sky compression prevents 50+ sun radiance from blowing out BloomNode
  const rawSky = sky.material.colorNode;
  sky.material.colorNode = vec4(rawSky.rgb.div(vec3(1.0).add(rawSky.rgb.mul(0.28))), 1.0);
  scene.add(sky);

  sky.turbidity.value = 3.6;
  sky.rayleigh.value = 1.95;
  sky.mieCoefficient.value = 0.0018;
  sky.mieDirectionalG.value = 0.92;
  sky.cloudScale.value = 0.00018;
  sky.cloudSpeed.value = 0.000014;
  sky.cloudCoverage.value = 0.36;
  sky.cloudDensity.value = 0.34;
  sky.cloudElevation.value = 0.56;
  sky.showSunDisc.value = 1;

  const sunDir = new THREE.Vector3();

  // Primary Golden Hour Directional Sun Light with texel-snapped ortho shadow frustum
  const sunLight = new THREE.DirectionalLight(0xffad63, 3.45);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(settings.shadowSize, settings.shadowSize);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Cool blue evening sky fill + warm ground bounce
  const hemiLight = new THREE.HemisphereLight(0x93b5df, 0x6f5a40, settings.hemiIntensity);
  scene.add(hemiLight);

  // Subtle warm bounce from SE facades so shaded ochre/terracotta reveals still read crisply
  const bounceLight = new THREE.DirectionalLight(0xffe0b8, 0.32);
  bounceLight.castShadow = false;
  scene.add(bounceLight);

  // Warm summer twilight haze FogExp2
  const fog = new THREE.FogExp2(0xdfb488, settings.fogDensity);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  if (typeof pmrem.compileEquirectangularShader === 'function') {
    pmrem.compileEquirectangularShader();
  }
  let envRT = null;

  const envScene = new THREE.Scene();
  const envSky = new SkyMesh();
  const rawEnvSky = envSky.material.colorNode;
  envSky.material.colorNode = vec4(rawEnvSky.rgb.div(vec3(1.0).add(rawEnvSky.rgb.mul(0.28))), 1.0);
  envSky.scale.setScalar(100);
  envScene.add(envSky);

  function computeSunDirection(elevationDeg, azimuthDeg) {
    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(azimuthDeg);
    // Compass azimuth: 0 = N (-Z), 90 = E (+X), 180 = S (+Z), 270 = W (-X), 312 = NW
    sunDir
      .set(
        Math.sin(phi) * Math.sin(theta),
        Math.cos(phi),
        -Math.sin(phi) * Math.cos(theta)
      )
      .normalize();
    sky.sunPosition.value.copy(sunDir);
  }

  function bakeEnvironment() {
    envSky.turbidity.value = sky.turbidity.value;
    envSky.rayleigh.value = sky.rayleigh.value;
    envSky.mieCoefficient.value = sky.mieCoefficient.value;
    envSky.mieDirectionalG.value = sky.mieDirectionalG.value;
    envSky.sunPosition.value.copy(sunDir);
    envSky.cloudCoverage.value = sky.cloudCoverage.value;
    envSky.cloudDensity.value = sky.cloudDensity.value;
    envSky.cloudElevation.value = sky.cloudElevation.value;
    envSky.showSunDisc.value = 0; // Prevents bright sun sparkle artifacts in mipmapped IBL

    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.65;
  }

  function applySettings(s) {
    computeSunDirection(s.sunElevation, s.sunAzimuth);
    hemiLight.intensity = s.hemiIntensity;
    fog.density = s.fogDensity;

    bounceLight.position.set(-sunDir.x * 80, 35, -sunDir.z * 80);

    const cam = sunLight.shadow.camera;
    const r = s.shadowRange;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.updateProjectionMatrix();

    if (sunLight.shadow.mapSize.x !== s.shadowSize) {
      sunLight.shadow.mapSize.set(s.shadowSize, s.shadowSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    sunLight.shadow.radius = s.shadowSoftness * 1.4;
    bakeEnvironment();
  }

  const lightView = new THREE.Matrix4();
  const focusSnapped = new THREE.Vector3();

  function update(focusPos, _elapsed) {
    // Snap shadow camera target in light space to texel increments (eliminates shadow crawl/shimmer)
    const range = sunLight.shadow.camera.right * 2;
    const texelSize = range / sunLight.shadow.mapSize.x;

    sunLight.target.position.copy(focusPos);
    sunLight.position.copy(focusPos).addScaledVector(sunDir, 125);
    sunLight.target.updateMatrixWorld();
    sunLight.updateMatrixWorld();

    lightView.lookAt(sunLight.position, sunLight.target.position, sunLight.up).invert();
    focusSnapped.copy(focusPos).applyMatrix4(lightView);
    focusSnapped.x = Math.round(focusSnapped.x / texelSize) * texelSize;
    focusSnapped.y = Math.round(focusSnapped.y / texelSize) * texelSize;
    lightView.copy(sunLight.matrixWorld);
    focusSnapped.applyMatrix4(lightView);

    sunLight.target.position.copy(focusSnapped);
    sunLight.position.copy(focusSnapped).addScaledVector(sunDir, 125);
  }

  applySettings(settings);

  return {
    sky,
    sunDir,
    sunLight,
    hemiLight,
    fog,
    applySettings,
    update,
  };
}
