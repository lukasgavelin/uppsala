import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  isBackgroundDepth,
  max,
  min,
  mix,
  mrt,
  normalView,
  output,
  pass,
  pow,
  sin,
  smoothstep,
  sqrt,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';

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
  // Sketch output maps perceptual luminance & strokes directly to paper (#f7f6f2) and graphite (#1c1c1c)
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0xf7f6f2, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const backendName = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2-TSL';

  // Reactive uniforms for pencil sketch shader & camera parameters
  const dbInit = new THREE.Vector2();
  renderer.getDrawingBufferSize(dbInit);
  const uScreenSize = uniform(new THREE.Vector2(Math.max(1, dbInit.x), Math.max(1, dbInit.y)));
  const uInvSize = uniform(new THREE.Vector2(1 / Math.max(1, dbInit.x), 1 / Math.max(1, dbInit.y)));
  const uCamNear = uniform(camera.near);
  const uCamFar = uniform(camera.far);

  const uTime = uniform(0.0);
  const uExposureScale = uniform(settings.exposure ?? 1.15);
  const uAoWeight = uniform(settings.aoEnabled ? (settings.aoStrength ?? 1.45) * 0.42 : 0.0);
  const uLineStrength = uniform(settings.lineStrength ?? 1.0);
  const uBoilActive = uniform(settings.boilEnabled !== false ? 1.0 : 0.0);
  const uBoilFps = uniform(settings.boilFps ?? 5.0);
  const uBoilAmplitude = uniform(settings.boilAmplitude ?? 1.2);
  const uHatchDensity = uniform(settings.hatchDensity ?? 1.0);
  const uHatchStrength = uniform(settings.hatchStrength ?? 1.0);
  const uPaperGrain = uniform(settings.paperGrain ?? 0.34);
  const uDistanceFade = uniform(settings.distanceFade ?? 1.0);
  const uFogDensity = uniform(settings.fogDensity ?? 0.0043);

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
  let sketchNode = null;
  let sceneViewZNode = null;
  let activeDofState = false;
  const aoKind = 'cavity-sketch';

  // Explicit TSL layout signatures prevent inline AST duplication across GLSL/WGSL compilers
  const hash21 = Fn(([p]) => {
    const q = fract(p.mul(vec2(127.1, 311.7))).toVar();
    q.addAssign(dot(q, q.add(19.19)));
    return fract(q.x.mul(q.y));
  }, { p: 'vec2', return: 'float' });

  const grad2 = Fn(([cell]) => {
    const h = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453123));
    const ang = h.mul(6.2831853);
    return vec2(cos(ang), sin(ang));
  }, { cell: 'vec2', return: 'vec2' });

  const perlin2D = Fn(([p]) => {
    const i = floor(p);
    const f = fract(p);
    const u = f.mul(f).mul(f).mul(f.mul(f.mul(6.0).sub(15.0)).add(10.0));

    const g00 = grad2(i);
    const g10 = grad2(i.add(vec2(1.0, 0.0)));
    const g01 = grad2(i.add(vec2(0.0, 1.0)));
    const g11 = grad2(i.add(vec2(1.0, 1.0)));

    const d00 = dot(g00, f);
    const d10 = dot(g10, f.sub(vec2(1.0, 0.0)));
    const d01 = dot(g01, f.sub(vec2(0.0, 1.0)));
    const d11 = dot(g11, f.sub(vec2(1.0, 1.0)));

    return mix(mix(d00, d10, u.x), mix(d01, d11, u.x), u.y).mul(1.414);
  }, { p: 'vec2', return: 'float' });

  const linearEyeDist = Fn(([rawD, near, far]) => {
    const denom = max(0.0001, far.sub(far.sub(near).mul(rawD)));
    return clamp(near.mul(far).div(denom), near, far);
  }, { rawD: 'float', near: 'float', far: 'float', return: 'float' });

  function buildOutputChain(useDof) {
    if (!renderPipeline || !sketchNode) return;
    renderPipeline.outputNode = useDof
      ? dof(sketchNode, sceneViewZNode, uDofFocus, uDofFocalLen, uDofScale).getTextureNode()
      : sketchNode;
    renderPipeline.needsUpdate = true;
    activeDofState = useDof;
  }

  async function initPostProcessing(_sunLight) {
    renderPipeline = new THREE.RenderPipeline(renderer);
    renderPipeline.outputColorTransform = false;

    // Single-pass 2-target MRT: tonal luminance + view-space normals + hardware depth
    const scenePass = pass(scene, camera);
    scenePass.setMRT(
      mrt({
        output,
        normal: vec4(normalView, 1.0),
      })
    );

    const sceneColor = scenePass.getTextureNode('output');
    const sceneDepthNode = scenePass.getTextureNode('depth');
    sceneViewZNode = scenePass.getViewZNode('depth');
    const sceneNormalNode = scenePass.getTextureNode('normal');

    sketchNode = Fn(() => {
      const baseUV = uv();
      const px = baseUV.mul(uScreenSize);

      // Stepped 5-FPS time function for authentic "boiling lines" redraw cadence (floor(uTime * 5.0))
      const boilTick = floor(uTime.mul(uBoilFps));
      const tickShiftA = vec2(boilTick.mul(17.37), boilTick.mul(31.83));
      const tickShiftB = vec2(boilTick.mul(43.13).add(11.5), boilTick.mul(19.75).add(7.2));

      // 4 typed Perlin2D calls (2 octaves per axis) for organic boiling UV offset
      const noiseCoordCoarse = px.div(34.0);
      const noiseCoordFine = px.div(11.0);
      const boilX = perlin2D(noiseCoordCoarse.add(tickShiftA))
        .mul(0.72)
        .add(perlin2D(noiseCoordFine.add(tickShiftB)).mul(0.28));
      const boilY = perlin2D(noiseCoordCoarse.add(tickShiftB).add(vec2(23.1, 9.7)))
        .mul(0.72)
        .add(perlin2D(noiseCoordFine.add(tickShiftA).add(vec2(5.4, 17.8))).mul(0.28));

      // Center depth attenuates displacement amplitude with distance to avoid motion sickness on static geometry
      const rawCenterD = sceneDepthNode.sample(baseUV).r;
      const centerDist = isBackgroundDepth(rawCenterD).select(
        float(900.0),
        linearEyeDist(rawCenterD, uCamNear, uCamFar)
      );
      const distBoilWeight = mix(float(1.0), float(0.32), smoothstep(10.0, 130.0, centerDist));
      const boilAmp = uBoilAmplitude.mul(uBoilActive).mul(distBoilWeight);
      const boilUV = clamp(
        baseUV.add(vec2(boilX, boilY).mul(uInvSize).mul(boilAmp)),
        vec2(0.001),
        vec2(0.999)
      );

      // Stepped 5-FPS stroke-pressure jitter reused from Perlin boil noise (zero extra noise calls)
      const pressureBoil = float(0.9).add(boilX.add(boilY).mul(0.14).mul(uBoilActive));

      // 3x3 Sobel filter across Depth Buffer and Normal Buffer at boiled UV coordinates
      const stepUV = uInvSize.mul(1.05);
      const uv00 = clamp(boilUV.add(vec2(stepUV.x.negate(), stepUV.y.negate())), vec2(0.001), vec2(0.999));
      const uv01 = clamp(boilUV.add(vec2(0.0, stepUV.y.negate())), vec2(0.001), vec2(0.999));
      const uv02 = clamp(boilUV.add(vec2(stepUV.x, stepUV.y.negate())), vec2(0.001), vec2(0.999));
      const uv10 = clamp(boilUV.add(vec2(stepUV.x.negate(), 0.0)), vec2(0.001), vec2(0.999));
      const uv12 = clamp(boilUV.add(vec2(stepUV.x, 0.0)), vec2(0.001), vec2(0.999));
      const uv20 = clamp(boilUV.add(vec2(stepUV.x.negate(), stepUV.y)), vec2(0.001), vec2(0.999));
      const uv21 = clamp(boilUV.add(vec2(0.0, stepUV.y)), vec2(0.001), vec2(0.999));
      const uv22 = clamp(boilUV.add(vec2(stepUV.x, stepUV.y)), vec2(0.001), vec2(0.999));

      // Bound sky distance at 560m so foreground building & spire silhouettes produce crisp outlines
      const sampleDepthDist = (suv) => min(linearEyeDist(sceneDepthNode.sample(suv).r, uCamNear, uCamFar), float(560.0));
      const d00 = sampleDepthDist(uv00);
      const d01 = sampleDepthDist(uv01);
      const d02 = sampleDepthDist(uv02);
      const d10 = sampleDepthDist(uv10);
      const rawBoilD = sceneDepthNode.sample(boilUV).r;
      const d11 = min(linearEyeDist(rawBoilD, uCamNear, uCamFar), float(560.0));
      const d12 = sampleDepthDist(uv12);
      const d20 = sampleDepthDist(uv20);
      const d21 = sampleDepthDist(uv21);
      const d22 = sampleDepthDist(uv22);

      const n00 = sceneNormalNode.sample(uv00).xyz;
      const n01 = sceneNormalNode.sample(uv01).xyz;
      const n02 = sceneNormalNode.sample(uv02).xyz;
      const n10 = sceneNormalNode.sample(uv10).xyz;
      const n11 = sceneNormalNode.sample(boilUV).xyz;
      const n12 = sceneNormalNode.sample(uv12).xyz;
      const n20 = sceneNormalNode.sample(uv20).xyz;
      const n21 = sceneNormalNode.sample(uv21).xyz;
      const n22 = sceneNormalNode.sample(uv22).xyz;

      // Sobel gradient on grazing-compensated relative depth
      const dGx = d00.add(d10.mul(2.0)).add(d20).sub(d02.add(d12.mul(2.0)).add(d22));
      const dGy = d00.add(d01.mul(2.0)).add(d02).sub(d20.add(d21.mul(2.0)).add(d22));
      const minCenterD = min(d11, min(min(d01, d21), min(d10, d12)));
      const grazeComp = mix(float(0.32), float(1.0), clamp(abs(n11.z), 0.22, 1.0));
      const relDepthGrad = sqrt(dGx.mul(dGx).add(dGy.mul(dGy)))
        .div(max(0.55, minCenterD))
        .mul(grazeComp);
      const depthEdge = smoothstep(0.06, 0.2, relDepthGrad);

      // Sobel gradient on view-space normals (splits sharp architectural creases vs gentle surface lines)
      const nGx = n00.add(n10.mul(2.0)).add(n20).sub(n02.add(n12.mul(2.0)).add(n22));
      const nGy = n00.add(n01.mul(2.0)).add(n02).sub(n20.add(n21.mul(2.0)).add(n22));
      const normGrad = sqrt(dot(nGx, nGx).add(dot(nGy, nGy)));
      const fgEdgeMask = isBackgroundDepth(rawBoilD).select(float(0.0), float(1.0));
      const creaseNormEdge = smoothstep(1.65, 2.85, normGrad).mul(fgEdgeMask);
      const fineNormEdge = smoothstep(1.25, 2.35, normGrad).mul(0.12).mul(fgEdgeMask);

      const rawEdge = clamp(
        max(depthEdge, max(creaseNormEdge, fineNormEdge)).mul(pressureBoil).mul(uLineStrength),
        0.0,
        1.0
      );

      // Free 3x3 depth-cavity occlusion from the already-sampled Sobel depth neighborhood
      const avgNeighborD = d00.add(d01).add(d02).add(d10).add(d12).add(d20).add(d21).add(d22).mul(0.125);
      const cavityOcc = clamp(d11.sub(avgNeighborD).div(max(0.35, d11)).mul(14.0), 0.0, 0.55);
      const aoSample = float(1.0).sub(cavityOcc.mul(clamp(uAoWeight, 0.0, 1.0)));

      // Perceptual luminance of lit scene + cavity occlusion for procedural graphite cross-hatching
      const sceneRgb = sceneColor.sample(boilUV).rgb;
      const rawLum = dot(sceneRgb, vec3(0.299, 0.587, 0.114));
      const percLum = pow(clamp(rawLum.mul(uExposureScale), 0.0, 1.0), 0.58).mul(aoSample);
      const L = fgEdgeMask.greaterThan(0.5).select(clamp(percLum, 0.0, 1.0), float(1.0));

      // Gentle hand-sketched wobble on cross-hatching reusing Perlin boil + low-cost trig grain
      const hatchWarp = vec2(boilX, boilY).mul(0.65).add(
        vec2(sin(px.y.mul(0.11)), cos(px.x.mul(0.11))).mul(0.75)
      );
      const warpedPx = px.add(hatchWarp);

      // Staggered hand-drawn diagonal strokes (strictly ascending smoothstep bounds for GLSL ES 3.00 & WGSL)
      // Tier 1: Mid-shadows -> staggered parallel diagonal pencil strokes (~42 deg, ~4.1 px spacing)
      const c1Along = dot(warpedPx, vec2(-0.669, 0.743));
      const c1Across = dot(warpedPx, vec2(0.743, 0.669)).mul(uHatchDensity);
      const wave1 = sin(c1Across.mul(1.52)).mul(0.5).add(0.5);
      const rowPhase1 = floor(c1Across.mul(0.24)).mul(2.37);
      const break1 = smoothstep(-0.85, 0.35, sin(c1Along.mul(0.036).add(rowPhase1).add(boilTick.mul(1.9))));
      const w1 = float(1.0).sub(smoothstep(0.36, 0.7, L));
      const h1Lim = clamp(w1.mul(0.72), 0.02, 0.74);
      const hatch1 = float(1.0).sub(smoothstep(max(0.0, h1Lim.sub(0.22)), h1Lim, wave1)).mul(w1).mul(0.78).mul(float(0.32).add(break1.mul(0.68)));

      // Tier 2: Deep shadows -> counter-diagonal intersecting cross-hatching (~132 deg, ~3.6 px spacing)
      const c2Along = dot(warpedPx, vec2(0.743, 0.669));
      const c2Across = dot(warpedPx, vec2(-0.669, 0.743)).mul(uHatchDensity);
      const wave2 = sin(c2Across.mul(1.74)).mul(0.5).add(0.5);
      const rowPhase2 = floor(c2Across.mul(0.28)).mul(3.13);
      const break2 = smoothstep(-0.85, 0.35, cos(c2Along.mul(0.042).add(rowPhase2).add(boilTick.mul(2.7))));
      const w2 = float(1.0).sub(smoothstep(0.14, 0.44, L));
      const h2Lim = clamp(w2.mul(0.76), 0.02, 0.78);
      const hatch2 = float(1.0).sub(smoothstep(max(0.0, h2Lim.sub(0.22)), h2Lim, wave2)).mul(w2).mul(0.84).mul(float(0.35).add(break2.mul(0.65)));

      // Tier 3: Tight shadow cores & dark signage plaques -> 3rd cross pass in crisp graphite strokes
      const c3Across = dot(warpedPx, vec2(0.242, 0.97)).mul(uHatchDensity);
      const wave3 = sin(c3Across.mul(2.15)).mul(0.5).add(0.5);
      const w3 = float(1.0).sub(smoothstep(0.03, 0.25, L));
      const h3Lim = clamp(w3.mul(0.82), 0.02, 0.84);
      const hatch3 = float(1.0).sub(smoothstep(max(0.0, h3Lim.sub(0.2)), h3Lim, wave3)).mul(w3).mul(0.88);

      const rawHatch = clamp(
        max(hatch1, hatch2).add(hatch1.mul(hatch2).mul(0.34)).add(hatch3),
        0.0,
        1.0
      ).mul(uHatchStrength);

      // Static high-frequency rough cotton drawing-paper grain (zero time dependence)
      const toothMicro = hash21(floor(px)).sub(0.5).mul(2.0);
      const toothSub = hash21(floor(px.mul(0.5).add(0.37))).sub(0.5).mul(2.0);
      const toothCoarse = hash21(floor(px.mul(0.33).add(0.19))).sub(0.5).mul(2.0);
      const toothDimple = perlin2D(px.mul(0.085));
      const paperTooth = toothMicro
        .mul(0.32)
        .add(toothSub.mul(0.3))
        .add(toothCoarse.mul(0.18))
        .add(toothDimple.mul(0.2));

      // Exponential + depth-based contrast fade toward #f7f6f2 background fog
      const effDist = minCenterD;
      const fogExp = float(1.0).sub(exp(uFogDensity.mul(effDist).mul(uFogDensity.mul(effDist)).negate()));
      const farAtten = smoothstep(32.0, 270.0, effDist).mul(0.62);
      const distAtten = float(1.0).sub(clamp(max(fogExp, farAtten).mul(uDistanceFade), 0.0, 0.9));

      const fadedEdge = rawEdge.mul(distAtten);
      const fadedHatch = rawHatch.mul(distAtten).mul(fgEdgeMask);

      // Dry graphite breaks naturally across paper valleys while dark strokes fill tooth
      const toothMod = float(1.0).add(paperTooth.mul(0.2).mul(uPaperGrain.div(0.34).max(0.25)));
      const totalInk = clamp(
        max(fadedEdge, fadedHatch).add(fadedEdge.mul(fadedHatch).mul(0.26)).mul(toothMod),
        0.0,
        1.0
      );

      const PAPER_WHITE = vec3(247 / 255, 246 / 255, 242 / 255); // #f7f6f2
      const GRAPHITE_DARK = vec3(28 / 255, 28 / 255, 28 / 255); // #1c1c1c
      const inked = mix(PAPER_WHITE, GRAPHITE_DARK, totalInk);

      // Visible static rough paper grain across the entire sheet (#f7f6f2 background & shadows)
      const paperOverlay = paperTooth.mul(uPaperGrain).mul(0.105);
      const finalRgb = clamp(inked.add(vec3(paperOverlay)), 0.0, 1.0);

      return vec4(finalRgb, 1.0);
    })();

    buildOutputChain(false);
    syncSettings(settings, false);
  }

  function syncSettings(s, isPhotoMode = false) {
    renderer.toneMapping = THREE.NoToneMapping;
    uExposureScale.value = s.exposure ?? 1.15;
    uAoWeight.value = s.aoEnabled ? (s.aoStrength ?? 1.45) * 0.42 : 0.0;

    uLineStrength.value = s.lineStrength ?? 1.0;
    uBoilActive.value = s.boilEnabled !== false ? 1.0 : 0.0;
    uBoilFps.value = s.boilFps ?? 5.0;
    uBoilAmplitude.value = s.boilAmplitude ?? 1.2;
    uHatchDensity.value = s.hatchDensity ?? 1.0;
    uHatchStrength.value = s.hatchStrength ?? 1.0;
    uPaperGrain.value = s.paperGrain ?? 0.34;
    uDistanceFade.value = s.distanceFade ?? 1.0;
    uFogDensity.value = s.fogDensity ?? 0.0043;

    bokehPass.enabled = Boolean(isPhotoMode && s.dofEnabled);
    uDofScale.value = Math.max(0.5, (s.dofAperture || 0.00016) * 20000);

    const wantDof = Boolean(isPhotoMode && s.dofEnabled);
    if (renderPipeline && wantDof !== activeDofState) {
      buildOutputChain(wantDof);
    }
  }

  function resize(w, h, renderScale) {
    const rw = Math.max(1, w);
    const rh = Math.max(1, h);
    renderer.setPixelRatio(renderScale);
    renderer.setSize(rw, rh);
  }

  function resetTemporal() {
    // No temporal history buffer needed for crisp boiling-line sketch rendering
  }

  let pendingCaptureCb = null;
  function requestCapture(cb) {
    pendingCaptureCb = cb;
  }

  const dbSize = new THREE.Vector2();
  function renderFrame(_sunDir, timeSec) {
    renderer.info.reset();
    uTime.value = timeSec;
    uCamNear.value = camera.near;
    uCamFar.value = camera.far;
    renderer.getDrawingBufferSize(dbSize);
    const dw = Math.max(1, dbSize.x);
    const dh = Math.max(1, dbSize.y);
    uScreenSize.value.set(dw, dh);
    uInvSize.value.set(1 / dw, 1 / dh);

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
