import * as THREE from 'three/webgpu';
import {
  Fn,
  clamp,
  diffuseColor,
  dot,
  float,
  fract,
  isBackgroundDepth,
  metalness,
  mix,
  mrt,
  normalView,
  output,
  pass,
  renderOutput,
  roughness,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  velocity,
} from 'three/tsl';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';

export async function createRendererPipeline(container, scene, camera, settings) {
  let hasWebGPU = false;
  if (typeof navigator !== 'undefined' && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      hasWebGPU = Boolean(adapter);
    } catch {
      hasWebGPU = false;
    }
  }

  let renderer;
  if (!hasWebGPU && settings.isShotMode) {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      depth: true,
      stencil: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer = new THREE.WebGPURenderer({
      canvas,
      context: gl,
      forceWebGL: true,
      antialias: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } else {
    renderer = new THREE.WebGPURenderer({
      antialias: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  }

  await renderer.init();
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

  const backendName = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2-TSL';

  // Reactive post-processing uniforms
  const uAoWeight = uniform(settings.aoEnabled ? 1.0 : 0.0);
  const uSsgiActive = uniform(settings.ssgiEnabled !== false ? 1.0 : 0.0);
  const uSsrWeight = uniform(settings.ssrEnabled !== false ? (settings.ssrStrength ?? 0.55) : 0.0);
  const uGodraysWeight = uniform(settings.godRaysEnabled ? settings.godRaysStrength : 0.0);
  const uGodraysSunCol = uniform(new THREE.Color(1.0, 0.72, 0.38));

  const uWarmth = uniform(settings.gradeWarmth);
  const uContrast = uniform(settings.gradeContrast);
  const uVignette = uniform(settings.vignette);
  const uGrain = uniform(settings.filmGrain);
  const uTime = uniform(0.0);

  const uDofFocus = uniform(14.0);
  const uDofFocalLen = uniform(16.0);
  const uDofScale = uniform(3.5);

  const bokehPass = {
    enabled: false,
    uniforms: {
      focus: uDofFocus,
    },
  };

  let renderPipeline = null;
  let ssgiPass = null;
  let gtaoPass = null;
  let ssrPass = null;
  let godraysPass = null;
  let bloomPass = null;
  let traaPass = null;
  let aoKind = 'none';

  let hdrNode = null;
  let sceneDepthNode = null;
  let sceneViewZNode = null;
  let sceneVelocityNode = null;
  let activeDofState = false;
  let activeTraaState = Boolean(settings.traaEnabled !== false);
  let lastSettings = { ...settings };

  function buildOutputChain(useDof, useTraa) {
    if (!renderPipeline || !hdrNode) return;

    const afterDof = useDof
      ? dof(hdrNode, sceneViewZNode, uDofFocus, uDofFocalLen, uDofScale).getTextureNode()
      : hdrNode;

    const ldrNode = renderOutput(afterDof, THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);
    if (useTraa) {
      traaPass = traa(ldrNode, sceneDepthNode, sceneVelocityNode, camera);
    } else {
      traaPass = null;
    }
    const aaNode = traaPass ? traaPass.getTextureNode() : ldrNode;

    const gradedNode = Fn(() => {
      const pUv = uv();
      const texel = aaNode;
      const warmMul = vec3(
        float(1.0).add(uWarmth.mul(0.22)),
        float(1.0).add(uWarmth.mul(0.06)),
        float(1.0).sub(uWarmth.mul(0.18))
      );
      const col = texel.rgb.mul(warmMul).toVar();

      // Gentle S-curve contrast around mid-grey
      const sCurve = col.mul(col).mul(float(3.0).sub(col.mul(2.0)));
      col.assign(mix(col, sCurve, uContrast));

      // Soft corner vignette
      const d = pUv.sub(0.5);
      const vig = clamp(float(1.0).sub(dot(d, d).mul(uVignette).mul(1.65)), 0.45, 1.0);
      col.mulAssign(vig);

      // Subtle micro film grain
      const noiseP = pUv.mul(1024.0).add(fract(uTime.mul(17.3)));
      const g = fract(sin(dot(noiseP, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
      col.addAssign(g.mul(uGrain));

      return vec4(clamp(col, 0.0, 1.0), texel.a);
    })();

    renderPipeline.outputNode = gradedNode;
    renderPipeline.needsUpdate = true;
    activeDofState = useDof;
    activeTraaState = useTraa;
  }

  async function initPostProcessing(sunLight) {
    // Allocate sunLight.shadow.map.depthTexture using a single dummy mesh so city/POM shaders compile only once for MRT
    const hidden = [];
    for (const ch of scene.children) {
      if (ch !== sunLight && ch !== sunLight.target && ch.visible) {
        ch.visible = false;
        hidden.push(ch);
      }
    }
    const dummyGeo = new THREE.BoxGeometry(1, 1, 1);
    const dummyMat = new THREE.MeshBasicNodeMaterial();
    const dummy = new THREE.Mesh(dummyGeo, dummyMat);
    dummy.castShadow = true;
    dummy.receiveShadow = true;
    scene.add(dummy);
    renderer.render(scene, camera);
    scene.remove(dummy);
    dummyGeo.dispose();
    dummyMat.dispose();
    for (const ch of hidden) {
      ch.visible = true;
    }

    renderPipeline = new THREE.RenderPipeline(renderer);
    renderPipeline.outputColorTransform = false;

    const scenePass = pass(scene, camera);
    scenePass.setMRT(
      mrt({
        output,
        normalRough: vec4(normalView, roughness),
        diffuseMetal: vec4(diffuseColor.rgb, metalness),
        velocity,
      })
    );

    const sceneColor = scenePass.getTextureNode('output');
    sceneDepthNode = scenePass.getTextureNode('depth');
    sceneViewZNode = scenePass.getViewZNode('depth');
    sceneVelocityNode = scenePass.getTextureNode('velocity');
    const normalRoughTex = scenePass.getTextureNode('normalRough');
    const diffuseMetalTex = scenePass.getTextureNode('diffuseMetal');

    const fgMask = isBackgroundDepth(sceneDepthNode).select(float(0.0), float(1.0));

    // SSGI (with GTAO fallback if WebGPU device lacks rg11b10ufloat-renderable)
    const canUseSSGI = !renderer.backend?.isWebGPUBackend || renderer.hasFeature('rg11b10ufloat-renderable');
    let ssgiAOTex = null;
    let ssgiGITex = null;
    let gtaoTex = null;

    if (canUseSSGI) {
      ssgiPass = ssgi(sceneColor, sceneDepthNode, normalRoughTex, camera);
      ssgiPass.resolutionScale = settings.isShotMode ? 0.5 : settings.aoHalfRes ? 0.5 : 0.75;
      ssgiPass.sliceCount.value = settings.isShotMode ? 2 : settings.preset === 'Ultra' ? 3 : 2;
      ssgiPass.stepCount.value = settings.isShotMode ? 6 : settings.preset === 'Ultra' ? 12 : 8;
      ssgiPass.radius.value = 10.0;
      ssgiPass.thickness.value = 0.85;
      ssgiPass.aoIntensity.value = settings.aoStrength * 0.52;
      ssgiPass.giIntensity.value = settings.ssgiIntensity ?? 8.5;
      ssgiPass.useTemporalFiltering = settings.isShotMode ? false : settings.traaEnabled !== false;

      ssgiAOTex = ssgiPass.getAONode();
      ssgiGITex = ssgiPass.getGINode();
      aoKind = 'ssgi+gtao';
    } else {
      gtaoPass = ao(sceneDepthNode, normalRoughTex, camera);
      gtaoPass.resolutionScale = settings.aoHalfRes ? 0.5 : 0.75;
      gtaoPass.radius.value = settings.aoRadius;
      gtaoPass.scale.value = settings.aoStrength * 0.52;
      gtaoTex = gtaoPass.getTextureNode();
      aoKind = 'gtao';
    }

    // Screen-Space Reflections on glossy tiles, wet stone, and glass
    ssrPass = ssr(sceneColor, sceneDepthNode, normalRoughTex, {
      metalnessNode: diffuseMetalTex.a,
      roughnessNode: normalRoughTex.a,
      diffuseNode: diffuseMetalTex,
      reflectNonMetals: true,
      binaryRefine: !settings.isShotMode,
      camera,
    });
    ssrPass.resolutionScale = settings.isShotMode ? 0.45 : 0.5;
    ssrPass.maxDistance.value = 22.0;
    ssrPass.thickness.value = 0.14;
    ssrPass.quality.value = settings.isShotMode ? 0.3 : 0.5;
    const ssrTex = ssrPass.getTextureNode();

    // 3D Volumetric Shadow-Map Godrays + Bilateral Blur
    godraysPass = godrays(sceneDepthNode, camera, sunLight);
    godraysPass.resolutionScale = settings.isShotMode ? 0.4 : 0.5;
    godraysPass.raymarchSteps.value = settings.isShotMode ? 20 : 32;
    godraysPass.density.value = 0.52;
    godraysPass.maxDensity.value = 0.26;
    godraysPass.distanceAttenuation.value = 2.2;
    const blurredRaysPass = bilateralBlur(godraysPass.getTextureNode(), null, 3, 0.12);
    const raysTex = blurredRaysPass.getTextureNode();

    bloomPass = bloom(sceneColor, settings.bloomStrength, settings.bloomRadius, settings.bloomThreshold);
    const bloomTex = bloomPass.getTextureNode();

    hdrNode = Fn(() => {
      const baseCol = sceneColor;
      const aoV = mix(float(1.0), canUseSSGI ? ssgiAOTex.r : gtaoTex.r, uAoWeight);
      const giV = canUseSSGI
        ? ssgiGITex.rgb.mul(diffuseMetalTex.rgb).mul(fgMask).mul(uSsgiActive)
        : vec3(0.0);
      const litRgb = baseCol.rgb.mul(aoV).add(giV);

      const reflSample = ssrTex;
      const matRough = normalRoughTex.a;
      const glossWeight = smoothstep(0.32, 0.06, matRough);
      const reflBlend = reflSample.a.mul(uSsrWeight).mul(glossWeight).mul(fgMask);
      const withSSR = mix(litRgb, reflSample.rgb, clamp(reflBlend, 0.0, 0.78));

      const withRays = withSSR.add(uGodraysSunCol.mul(raysTex.r).mul(uGodraysWeight));
      const withBloom = withRays.add(bloomTex.rgb);
      return vec4(withBloom, baseCol.a);
    })();

    buildOutputChain(false, Boolean(settings.traaEnabled !== false));
    syncSettings(settings, false);
  }

  function syncSettings(s, isPhotoMode = false) {
    lastSettings = s;
    renderer.toneMappingExposure = s.exposure;

    uAoWeight.value = s.aoEnabled ? 1.0 : 0.0;
    uSsgiActive.value = s.ssgiEnabled !== false ? 1.0 : 0.0;
    uSsrWeight.value = s.ssrEnabled !== false ? (s.ssrStrength ?? 0.55) : 0.0;

    if (ssgiPass) {
      ssgiPass.aoIntensity.value = s.aoStrength * 0.52;
      ssgiPass.giIntensity.value = s.ssgiIntensity ?? 8.5;
      ssgiPass.useTemporalFiltering = s.isShotMode ? false : s.traaEnabled !== false;
      ssgiPass.resolutionScale = s.isShotMode ? 0.5 : s.aoHalfRes ? 0.5 : 0.75;
    } else if (gtaoPass) {
      gtaoPass.radius.value = s.aoRadius;
      gtaoPass.scale.value = s.aoStrength * 0.52;
      gtaoPass.resolutionScale = s.aoHalfRes ? 0.5 : 0.75;
    }

    if (bloomPass) {
      bloomPass.strength.value = s.bloomStrength;
      bloomPass.threshold.value = s.bloomThreshold;
      bloomPass.radius.value = s.bloomRadius;
    }

    bokehPass.enabled = Boolean(isPhotoMode && s.dofEnabled);
    uDofScale.value = Math.max(0.5, (s.dofAperture || 0.00016) * 20000);

    uWarmth.value = s.gradeWarmth;
    uContrast.value = s.gradeContrast;
    uVignette.value = s.vignette;
    uGrain.value = s.filmGrain;

    const wantDof = Boolean(isPhotoMode && s.dofEnabled);
    const wantTraa = Boolean(s.traaEnabled !== false);
    if (renderPipeline && (wantDof !== activeDofState || wantTraa !== activeTraaState)) {
      buildOutputChain(wantDof, wantTraa);
    }
  }

  function resize(w, h, renderScale) {
    const rw = Math.max(1, w);
    const rh = Math.max(1, h);
    renderer.setPixelRatio(renderScale);
    renderer.setSize(rw, rh);
  }

  const camForward = new THREE.Vector3();
  function updateGodRays(sunDir, timeSec) {
    uTime.value = timeSec;
    if (!lastSettings.godRaysEnabled || lastSettings.godRaysStrength <= 0.001) {
      uGodraysWeight.value = 0.0;
      return;
    }
    camera.getWorldDirection(camForward);
    const alignment = camForward.dot(sunDir);
    const dirWeight = 0.35 + 0.65 * THREE.MathUtils.smoothstep(alignment, -0.15, 0.65);
    uGodraysWeight.value = lastSettings.godRaysStrength * 3.8 * dirWeight;
  }

  let pendingCaptureCb = null;
  function requestCapture(cb) {
    pendingCaptureCb = cb;
  }

  function renderFrame(sunDir, timeSec) {
    renderer.info.reset();
    updateGodRays(sunDir, timeSec);
    if (renderPipeline) {
      renderPipeline.render();
    } else {
      renderer.render(scene, camera);
    }
    if (pendingCaptureCb) {
      const cb = pendingCaptureCb;
      pendingCaptureCb = null;
      cb(renderer.domElement.toDataURL('image/png'));
    }
  }

  function resetTemporal() {
    if (traaPass && traaPass._historyRenderTarget) {
      traaPass._historyRenderTarget.setSize(1, 1);
    }
  }

  return {
    renderer,
    get backendName() {
      return backendName;
    },
    get aoKind() {
      return aoKind;
    },
    bokehPass,
    initPostProcessing,
    resetTemporal,
    syncSettings,
    resize,
    requestCapture,
    renderFrame,
  };
}
