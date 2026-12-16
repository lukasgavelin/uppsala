import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

// Fixed high-summer midsummer Golden Hour (~21:30, sun low in NW behind Domkyrkan)
export function createSkyAndLights(scene, renderer, settings) {
  const sky = new Sky();
  sky.scale.setScalar(4500);
  // Soft-knee HDR sky compression prevents 50+ sun radiance from blowing out UnrealBloomPass
  sky.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'gl_FragColor = vec4( texColor, 1.0 );',
      `texColor = texColor / (1.0 + texColor * 0.28);
      gl_FragColor = vec4( texColor, 1.0 );`
    );
  };
  scene.add(sky);

  const skyU = sky.material.uniforms;
  skyU.turbidity.value = 3.6;
  skyU.rayleigh.value = 1.95;
  skyU.mieCoefficient.value = 0.0018;
  skyU.mieDirectionalG.value = 0.92;
  skyU.cloudScale.value = 0.00018;
  skyU.cloudSpeed.value = 0.000014;
  skyU.cloudCoverage.value = 0.36;
  skyU.cloudDensity.value = 0.34;
  skyU.cloudElevation.value = 0.56;
  skyU.showSunDisc.value = 1;

  const sunDir = new THREE.Vector3();

  // Primary Golden Hour Directional Sun Light with texel-snapped ortho shadow frustum
  const sunLight = new THREE.DirectionalLight(0xffad63, 3.45);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(settings.shadowSize, settings.shadowSize);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.025;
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
  pmrem.compileEquirectangularShader();
  let envRT = null;

  const envScene = new THREE.Scene();
  const envSky = new Sky();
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
    skyU.sunPosition.value.copy(sunDir);
  }

  function bakeEnvironment() {
    const eu = envSky.material.uniforms;
    eu.turbidity.value = skyU.turbidity.value;
    eu.rayleigh.value = skyU.rayleigh.value;
    eu.mieCoefficient.value = skyU.mieCoefficient.value;
    eu.mieDirectionalG.value = skyU.mieDirectionalG.value;
    eu.sunPosition.value.copy(sunDir);
    eu.cloudCoverage.value = skyU.cloudCoverage.value;
    eu.cloudDensity.value = skyU.cloudDensity.value;
    eu.showSunDisc.value = 0; // Prevents bright sun sparkle artifacts in mipmapped IBL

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

  function update(focusPos, elapsed) {
    skyU.time.value = elapsed;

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
