import * as THREE from 'three/webgpu';

// Fixed high-summer NW illumination angle (~5.5 deg) & crisp cartoon paper backdrop (#faf9f5)
export function createSkyAndLights(scene, _renderer, settings) {
  const PAPER_WHITE_HEX = 0xfaf9f5;
  scene.background = new THREE.Color(PAPER_WHITE_HEX);
  scene.environment = null;

  const sunDir = new THREE.Vector3();

  // Primary directional light aligned with fixed NW zenith for sculptural cross-hatching relief
  const sunLight = new THREE.DirectionalLight(0xffffff, 3.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(settings.shadowSize, settings.shadowSize);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Neutral greyscale hemisphere sky fill so sunlit plaster reaches paper white while shadows stay legible
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x6c6c6c, settings.hemiIntensity);
  scene.add(hemiLight);

  // Soft opposite bounce so deep architectural reveals hold distinct mid-tone gradients
  const bounceLight = new THREE.DirectionalLight(0xffffff, 0.45);
  bounceLight.castShadow = false;
  scene.add(bounceLight);

  // Paper-white FogExp2 matching background so distant silhouettes separate cleanly from foreground ink
  const fog = new THREE.FogExp2(PAPER_WHITE_HEX, settings.fogDensity);
  scene.fog = fog;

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
    sunDir,
    sunLight,
    hemiLight,
    fog,
    applySettings,
    update,
  };
}
