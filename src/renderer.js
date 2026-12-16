import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { N8AOPass } from 'n8ao';

// Screen-space radial light shafts from the low NW sun behind Domkyrkan
const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
    uStrength: { value: 0.25 },
    uActive: { value: 1.0 },
    uSunColor: { value: new THREE.Color(1.0, 0.72, 0.38) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreen;
    uniform float uStrength;
    uniform float uActive;
    uniform vec3 uSunColor;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uActive <= 0.001 || uStrength <= 0.001) {
        gl_FragColor = base;
        return;
      }

      const int SAMPLES = 24;
      vec2 delta = (vUv - uSunScreen) * (0.52 / float(SAMPLES));
      vec2 tc = vUv;
      float illum = 1.0;
      float decay = 0.92;
      vec3 accum = vec3(0.0);

      for (int i = 0; i < SAMPLES; i++) {
        tc -= delta;
        if (tc.x < 0.0 || tc.x > 1.0 || tc.y < 0.0 || tc.y > 1.0) continue;
        vec3 s = texture2D(tDiffuse, tc).rgb;
        // Restrict scatter to bright sky sun-disc & horizon near sun, never sunlit rooftops/cobbles
        float lum = dot(s, vec3(0.299, 0.587, 0.114));
        float skyMask = smoothstep(2.4, 5.5, lum);
        float nearSun = smoothstep(0.55, 0.04, length(tc - uSunScreen));
        accum += min(s, vec3(3.2)) * skyMask * nearSun * illum;
        illum *= decay;
      }

      float radialFade = smoothstep(0.75, 0.02, length(vUv - uSunScreen));
      vec3 rays = (accum / float(SAMPLES)) * uSunColor * uStrength * uActive * radialFade * 1.1;
      gl_FragColor = vec4(base.rgb + rays, base.a);
    }
  `,
};

// Post-OutputPass subtle golden-hour grade, vignette, and fine film grain
const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uWarmth: { value: 0.14 },
    uContrast: { value: 0.08 },
    uVignette: { value: 0.22 },
    uGrain: { value: 0.012 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Gentle midsummer golden-hour split tone
      vec3 warmMul = vec3(1.0 + uWarmth * 0.22, 1.0 + uWarmth * 0.06, 1.0 - uWarmth * 0.18);
      col *= warmMul;

      // Gentle S-curve contrast around mid-grey
      col = mix(col, col * col * (3.0 - 2.0 * col), uContrast);

      // Soft corner vignette
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 1.65;
      col *= clamp(vig, 0.45, 1.0);

      // Subtle micro film grain
      if (uGrain > 0.0001) {
        float g = (hash12(vUv * 1024.0 + fract(uTime * 17.3)) - 0.5) * uGrain;
        col += g;
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

export function createRendererPipeline(container, scene, camera, settings) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: Boolean(settings.isShotMode),
  });
  renderer.info.autoReset = false;

  const initW = Math.max(1, container.clientWidth || window.innerWidth);
  const initH = Math.max(1, container.clientHeight || window.innerHeight);

  renderer.setPixelRatio(settings.renderScale);
  renderer.setSize(initW, initH);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = settings.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const composerTarget = new THREE.WebGLRenderTarget(initW, initH, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
  });
  const composer = new EffectComposer(renderer, composerTarget);
  composer.setPixelRatio(settings.renderScale);
  composer.setSize(initW, initH);

  let aoPass = null;
  let aoKind = 'none';
  let renderPass = null;

  try {
    aoPass = new N8AOPass(scene, camera, initW, initH);
    aoPass.configuration.gammaCorrection = false;
    aoPass.configuration.aoRadius = settings.aoRadius;
    aoPass.configuration.intensity = settings.aoStrength;
    aoPass.configuration.aoSamples = 16;
    aoPass.configuration.denoiseSamples = 8;
    aoPass.configuration.denoiseIterations = 2;
    aoPass.configuration.distanceFalloff = 1.0;
    aoPass.configuration.halfRes = settings.aoHalfRes;
    aoPass.configuration.color = new THREE.Color(0x161c26);
    aoPass.configuration.renderMode = settings.aoEnabled ? 0 : 2;
    composer.addPass(aoPass);
    aoKind = 'n8ao';
  } catch (err) {
    console.warn('N8AOPostPass fallback to RenderPass + SSAOPass:', err);
    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    aoPass = new SSAOPass(scene, camera, initW, initH);
    aoPass.kernelRadius = settings.aoRadius * 4;
    aoPass.minDistance = 0.004;
    aoPass.maxDistance = 0.14;
    aoPass.enabled = settings.aoEnabled;
    composer.addPass(aoPass);
    aoKind = 'ssao';
  }

  const godRaysPass = new ShaderPass(GodRaysShader);
  godRaysPass.enabled = settings.godRaysEnabled;
  composer.addPass(godRaysPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(initW, initH),
    settings.bloomStrength,
    settings.bloomRadius,
    settings.bloomThreshold
  );
  composer.addPass(bloomPass);

  const bokehPass = new BokehPass(scene, camera, {
    focus: 14.0,
    aperture: settings.dofAperture,
    maxblur: 0.008,
  });
  bokehPass.enabled = false; // Enabled only in photo/drone mode
  composer.addPass(bokehPass);

  const smaaPass = new SMAAPass();
  smaaPass.enabled = settings.smaaEnabled;
  composer.addPass(smaaPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const gradePass = new ShaderPass(ColorGradeShader);
  composer.addPass(gradePass);

  const sunScreenPos = new THREE.Vector3();
  const camForward = new THREE.Vector3();

  function syncSettings(s, isPhotoMode = false) {
    renderer.toneMappingExposure = s.exposure;

    if (aoKind === 'n8ao') {
      aoPass.configuration.aoRadius = s.aoRadius;
      aoPass.configuration.intensity = s.aoStrength;
      aoPass.configuration.halfRes = s.aoHalfRes;
      aoPass.configuration.renderMode = s.aoEnabled ? 0 : 2;
    } else if (aoKind === 'ssao') {
      aoPass.enabled = s.aoEnabled;
      aoPass.kernelRadius = s.aoRadius * 4;
    }

    godRaysPass.enabled = s.godRaysEnabled;
    godRaysPass.uniforms.uStrength.value = s.godRaysStrength;

    bloomPass.strength = s.bloomStrength;
    bloomPass.threshold = s.bloomThreshold;
    bloomPass.radius = s.bloomRadius;
    bloomPass.enabled = s.bloomStrength > 0.001;

    bokehPass.enabled = isPhotoMode && s.dofEnabled;
    bokehPass.uniforms.aperture.value = s.dofAperture;

    smaaPass.enabled = s.smaaEnabled;

    gradePass.uniforms.uWarmth.value = s.gradeWarmth;
    gradePass.uniforms.uContrast.value = s.gradeContrast;
    gradePass.uniforms.uVignette.value = s.vignette;
    gradePass.uniforms.uGrain.value = s.filmGrain;
  }

  function resize(w, h, renderScale) {
    const rw = Math.max(1, w);
    const rh = Math.max(1, h);
    renderer.setPixelRatio(renderScale);
    renderer.setSize(rw, rh);
    composer.setPixelRatio(renderScale);
    composer.setSize(rw, rh);
    if (aoPass && typeof aoPass.setSize === 'function') {
      aoPass.setSize(Math.floor(rw * renderScale), Math.floor(rh * renderScale));
    }
    bloomPass.resolution.set(rw, rh);
  }

  function updateGodRays(sunDir, time) {
    gradePass.uniforms.uTime.value = time;
    if (!godRaysPass.enabled) return;

    camera.getWorldDirection(camForward);
    const alignment = camForward.dot(sunDir);
    if (alignment <= 0.05) {
      godRaysPass.uniforms.uActive.value = 0.0;
      return;
    }

    sunScreenPos.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
    const sx = sunScreenPos.x * 0.5 + 0.5;
    const sy = sunScreenPos.y * 0.5 + 0.5;
    godRaysPass.uniforms.uSunScreen.value.set(sx, sy);
    godRaysPass.uniforms.uActive.value = THREE.MathUtils.smoothstep(alignment, 0.05, 0.45);
  }

  let pendingCaptureCb = null;
  function requestCapture(cb) {
    pendingCaptureCb = cb;
  }

  function renderFrame(sunDir, time) {
    renderer.info.reset();
    updateGodRays(sunDir, time);
    composer.render();
    if (pendingCaptureCb) {
      const cb = pendingCaptureCb;
      pendingCaptureCb = null;
      cb(renderer.domElement.toDataURL('image/png'));
    }
  }

  syncSettings(settings, false);

  return {
    renderer,
    composer,
    bokehPass,
    aoKind,
    syncSettings,
    resize,
    requestCapture,
    renderFrame,
  };
}
