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
  step,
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
  // Cartoon monochrome output maps luminance directly to clean sketchpad paper (#faf9f5), marker greys, & bold ink
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0xfaf9f5, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const backendName = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2-TSL';

  const dbInit = new THREE.Vector2();
  renderer.getDrawingBufferSize(dbInit);
  const uScreenSize = uniform(new THREE.Vector2(Math.max(1, dbInit.x), Math.max(1, dbInit.y)));
  const uInvSize = uniform(new THREE.Vector2(1 / Math.max(1, dbInit.x), 1 / Math.max(1, dbInit.y)));
  const uCamNear = uniform(camera.near);
  const uCamFar = uniform(camera.far);

  const uTime = uniform(0.0);
  const uExposureScale = uniform(settings.exposure ?? 1.22);
  const uAoWeight = uniform(settings.aoEnabled ? (settings.aoStrength ?? 1.35) * 0.4 : 0.0);
  const uLineStrength = uniform(settings.lineStrength ?? 1.15);
  const uBoilActive = uniform(settings.boilEnabled !== false ? 1.0 : 0.0);
  const uBoilFps = uniform(settings.boilFps ?? 6.0);
  const uBoilAmplitude = uniform(settings.boilAmplitude ?? 2.1);
  const uHatchDensity = uniform(settings.hatchDensity ?? 1.0);
  const uHatchStrength = uniform(settings.hatchStrength ?? 1.0);
  const uPaperGrain = uniform(settings.paperGrain ?? 0.24);
  const uDistanceFade = uniform(settings.distanceFade ?? 0.9);
  const uFogDensity = uniform(settings.fogDensity ?? 0.0032);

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
  const aoKind = 'cartoon-cavity';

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

      // Primary contour boil cadence (default 6 FPS) + asynchronous broad marker boil cadence (~4 FPS)
      const boilTick = floor(uTime.mul(uBoilFps));
      const brushTick = floor(uTime.mul(max(1.0, uBoilFps.mul(0.67))));
      const tickShiftA = vec2(boilTick.mul(17.37), boilTick.mul(31.83));
      const tickShiftB = vec2(boilTick.mul(43.13).add(11.5), boilTick.mul(19.75).add(7.2));
      const brushShift = vec2(brushTick.mul(29.41).add(5.3), brushTick.mul(13.91).add(19.1));

      // Hand-drawn loose wrist wobble + medium pencil tremble
      const noiseCoordCoarse = px.div(48.0);
      const noiseCoordMed = px.div(16.0);
      const boilX = perlin2D(noiseCoordCoarse.add(tickShiftA))
        .mul(0.74)
        .add(perlin2D(noiseCoordMed.add(tickShiftB)).mul(0.26));
      const boilY = perlin2D(noiseCoordCoarse.add(tickShiftB).add(vec2(23.1, 9.7)))
        .mul(0.74)
        .add(perlin2D(noiseCoordMed.add(tickShiftA).add(vec2(5.4, 17.8))).mul(0.26));

      // Soft distance taper keeps Domkyrkan sharp while foreground lines dance energetically
      const rawCenterD = sceneDepthNode.sample(baseUV).r;
      const centerDist = isBackgroundDepth(rawCenterD).select(
        float(900.0),
        linearEyeDist(rawCenterD, uCamNear, uCamFar)
      );
      const distBoilWeight = mix(float(1.0), float(0.45), smoothstep(12.0, 145.0, centerDist));
      const boilAmp = uBoilAmplitude.mul(uBoilActive).mul(distBoilWeight);
      const boilUV = clamp(
        baseUV.add(vec2(boilX, boilY).mul(uInvSize).mul(boilAmp)),
        vec2(0.001),
        vec2(0.999)
      );

      // Variable marker pressure along stroke length
      const pressureBoil = float(0.94).add(boilX.add(boilY).mul(0.18).mul(uBoilActive));

      // Chunky 2.15-px 3x3 Sobel filter across Depth & Normal Buffers for bold cartoon outlines
      const stepUV = uInvSize.mul(2.15);
      const uv00 = clamp(boilUV.add(vec2(stepUV.x.negate(), stepUV.y.negate())), vec2(0.001), vec2(0.999));
      const uv01 = clamp(boilUV.add(vec2(0.0, stepUV.y.negate())), vec2(0.001), vec2(0.999));
      const uv02 = clamp(boilUV.add(vec2(stepUV.x, stepUV.y.negate())), vec2(0.001), vec2(0.999));
      const uv10 = clamp(boilUV.add(vec2(stepUV.x.negate(), 0.0)), vec2(0.001), vec2(0.999));
      const uv12 = clamp(boilUV.add(vec2(stepUV.x, 0.0)), vec2(0.001), vec2(0.999));
      const uv20 = clamp(boilUV.add(vec2(stepUV.x.negate(), stepUV.y)), vec2(0.001), vec2(0.999));
      const uv21 = clamp(boilUV.add(vec2(0.0, stepUV.y)), vec2(0.001), vec2(0.999));
      const uv22 = clamp(boilUV.add(vec2(stepUV.x, stepUV.y)), vec2(0.001), vec2(0.999));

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

      const dGx = d00.add(d10.mul(2.0)).add(d20).sub(d02.add(d12.mul(2.0)).add(d22));
      const dGy = d00.add(d01.mul(2.0)).add(d02).sub(d20.add(d21.mul(2.0)).add(d22));
      const minCenterD = min(d11, min(min(d01, d21), min(d10, d12)));
      const grazeComp = mix(float(0.35), float(1.0), clamp(abs(n11.z), 0.25, 1.0));
      const relDepthGrad = sqrt(dGx.mul(dGx).add(dGy.mul(dGy)))
        .div(max(0.55, minCenterD))
        .mul(grazeComp);
      const depthEdge = smoothstep(0.042, 0.145, relDepthGrad);

      const nGx = n00.add(n10.mul(2.0)).add(n20).sub(n02.add(n12.mul(2.0)).add(n22));
      const nGy = n00.add(n01.mul(2.0)).add(n02).sub(n20.add(n21.mul(2.0)).add(n22));
      const normGrad = sqrt(dot(nGx, nGx).add(dot(nGy, nGy)));
      const fgEdgeMask = isBackgroundDepth(rawBoilD).select(float(0.0), float(1.0));
      const creaseNormEdge = smoothstep(1.25, 2.25, normGrad).mul(fgEdgeMask);

      const primaryEdge = clamp(
        max(depthEdge, creaseNormEdge).mul(pressureBoil).mul(uLineStrength),
        0.0,
        1.0
      );

      // Loose Secondary Double-Stroke Silhouette Contour ("drawn twice" cartoon charm!)
      const dblShiftPx = vec2(boilY.negate(), boilX).mul(2.6).add(vec2(1.4, -1.1));
      const boilUV2 = clamp(baseUV.add(dblShiftPx.mul(uInvSize)), vec2(0.001), vec2(0.999));
      const s2 = uInvSize.mul(1.5);
      const dl = sampleDepthDist(clamp(boilUV2.add(vec2(s2.x.negate(), 0.0)), vec2(0.001), vec2(0.999)));
      const dr = sampleDepthDist(clamp(boilUV2.add(vec2(s2.x, 0.0)), vec2(0.001), vec2(0.999)));
      const du = sampleDepthDist(clamp(boilUV2.add(vec2(0.0, s2.y.negate())), vec2(0.001), vec2(0.999)));
      const dd = sampleDepthDist(clamp(boilUV2.add(vec2(0.0, s2.y)), vec2(0.001), vec2(0.999)));
      const dblMin = min(min(dl, dr), min(du, dd));
      const dblDepthGrad = sqrt(dr.sub(dl).mul(dr.sub(dl)).add(dd.sub(du).mul(dd.sub(du)))).div(max(0.6, dblMin));
      const nl = sceneNormalNode.sample(clamp(boilUV2.add(vec2(s2.x.negate(), 0.0)), vec2(0.001), vec2(0.999))).xyz;
      const nr = sceneNormalNode.sample(clamp(boilUV2.add(vec2(s2.x, 0.0)), vec2(0.001), vec2(0.999))).xyz;
      const nu = sceneNormalNode.sample(clamp(boilUV2.add(vec2(0.0, s2.y.negate())), vec2(0.001), vec2(0.999))).xyz;
      const nd = sceneNormalNode.sample(clamp(boilUV2.add(vec2(0.0, s2.y)), vec2(0.001), vec2(0.999))).xyz;
      const dblNormGrad = sqrt(dot(nr.sub(nl), nr.sub(nl)).add(dot(nd.sub(nu), nd.sub(nu))));
      const doubleEdge = max(
        smoothstep(0.11, 0.24, dblDepthGrad),
        smoothstep(1.9, 2.9, dblNormGrad).mul(fgEdgeMask)
      ).mul(uLineStrength);

      // Subtle distance attenuation on depth creases + crisp silhouette ink contours
      const rawEdge = clamp(max(primaryEdge, doubleEdge.mul(0.55)), 0.0, 1.0);

      // Depth-cavity contact AO from 3x3 depth neighborhood
      const avgNeighborD = d00.add(d01).add(d02).add(d10).add(d12).add(d20).add(d21).add(d22).mul(0.125);
      const cavityOcc = clamp(d11.sub(avgNeighborD).div(max(0.4, d11)).mul(10.0), 0.0, 0.42);
      const aoSample = float(1.0).sub(cavityOcc.mul(clamp(uAoWeight, 0.0, 1.0)));

      // Scene perceptual luminance: sunlit surfaces stay pure white paper, shadows take chunky marker strokes
      const sceneRgb = sceneColor.sample(boilUV).rgb;
      const rawLum = dot(sceneRgb, vec3(0.299, 0.587, 0.114));
      const percLum = pow(clamp(rawLum.mul(uExposureScale), 0.0, 1.0), 0.57).mul(aoSample);
      const L = fgEdgeMask.greaterThan(0.5).select(clamp(percLum, 0.0, 1.0), float(1.0));
      const signInk = float(1.0).sub(smoothstep(0.025, 0.085, rawLum)).mul(fgEdgeMask);

      // Straighter chunky felt-marker coordinates with subtle wrist wobble (no wavy zebra stripes!)
      const brushCurveX = perlin2D(px.div(78.0).add(brushShift));
      const brushCurveY = perlin2D(px.div(78.0).add(brushShift).add(vec2(13.7, 29.3)));
      const brushPx = px.add(vec2(boilX, boilY).mul(1.8)).add(vec2(brushCurveX, brushCurveY).mul(2.4));
      // Slight painterly boundary bleed (strictly gated below L=0.52 so open white paper stays pure!)
      const Lbrush = clamp(L.add(brushCurveX.mul(0.032)), 0.0, 1.0);

      // Broad Layer 1: Wide ~22 px Felt-Marker Swipes (~26 deg) in shadows & mid-dark roofs, leaving white paper gaps
      const b1Across = dot(brushPx, vec2(0.899, 0.438)).mul(uHatchDensity);
      const b1Along = dot(brushPx, vec2(-0.438, 0.899));
      const bandCoord1 = b1Across.mul(0.045); // ~22 px wide chunky marker band
      const strokeId1 = floor(bandCoord1);
      const distFromCenter1 = abs(fract(bandCoord1).sub(0.5)).mul(2.0);
      const stNoise1 = hash21(vec2(strokeId1, brushTick.mul(0.37)));

      // Shade real shadows, roofs & shaded facades (Lbrush < 0.60), keeping sunlit paper crisp white!
      const w1 = float(1.0).sub(smoothstep(0.26, 0.6, Lbrush));
      const halfWidth1 = clamp(mix(float(0.62), float(0.86), stNoise1).add(w1.mul(0.08)), 0.5, 0.92);
      const bandFill1 = float(1.0).sub(smoothstep(halfWidth1.sub(0.12), halfWidth1, distFromCenter1));
      const alongSeg1 = floor(b1Along.div(110.0).add(strokeId1.mul(0.37)));
      const alongEdge1 = abs(fract(b1Along.div(110.0).add(strokeId1.mul(0.37))).sub(0.5)).mul(2.0);
      const segAlive1 = step(0.16, hash21(vec2(strokeId1.mul(3.1).add(alongSeg1), brushTick.mul(0.41))));
      const alongBreak1 = float(1.0).sub(smoothstep(0.84, 0.98, alongEdge1)).mul(mix(float(0.45), float(1.0), segAlive1));
      const bristle1 = sin(b1Across.mul(1.4).add(brushCurveY.mul(1.2))).mul(0.5).add(0.5);
      const brushMid = bandFill1
        .mul(w1)
        .mul(float(0.48).add(alongBreak1.mul(0.52)))
        .mul(float(0.82).add(bristle1.mul(0.18)))
        .mul(fgEdgeMask);

      // Broad Layer 2: Wide ~18 px Steep Dark Charcoal Marker Swipes (~ -64 deg) only on deep shadows & black iron
      const b2Across = dot(brushPx, vec2(-0.438, 0.899)).mul(uHatchDensity);
      const b2Along = dot(brushPx, vec2(0.899, 0.438));
      const bandCoord2 = b2Across.mul(0.056); // ~18 px stroke band period
      const strokeId2 = floor(bandCoord2);
      const distFromCenter2 = abs(fract(bandCoord2).sub(0.5)).mul(2.0);
      const stNoise2 = hash21(vec2(strokeId2, brushTick.mul(0.53)));

      const w2 = float(1.0).sub(smoothstep(0.04, 0.16, Lbrush));
      const halfWidth2 = clamp(mix(float(0.64), float(0.88), stNoise2), 0.5, 0.92);
      const bandFill2 = float(1.0).sub(smoothstep(halfWidth2.sub(0.12), halfWidth2, distFromCenter2));
      const alongBreak2 = smoothstep(
        -0.72,
        -0.15,
        cos(b2Along.mul(0.014).add(strokeId2.mul(3.11)).add(brushTick.mul(2.3)))
      );
      const bristle2 = cos(b2Across.mul(1.5).add(brushCurveX.mul(1.1))).mul(0.5).add(0.5);
      const brushDark = bandFill2
        .mul(w2)
        .mul(float(0.52).add(alongBreak2.mul(0.48)))
        .mul(float(0.82).add(bristle2.mul(0.18)))
        .mul(fgEdgeMask);

      // Subtle static cotton sketchpad tooth
      const toothMicro = hash21(floor(px)).sub(0.5).mul(2.0);
      const toothDimple = perlin2D(px.mul(0.075));
      const paperTooth = toothMicro.mul(0.55).add(toothDimple.mul(0.45));

      // Gentle atmospheric contrast fade so Domkyrkan stands bold on Domberget while far ring softens
      const effDist = minCenterD;
      const fogExp = float(1.0).sub(exp(uFogDensity.mul(effDist).mul(uFogDensity.mul(effDist)).negate()));
      const farAtten = smoothstep(65.0, 340.0, effDist).mul(0.55);
      const distAtten = float(1.0).sub(clamp(max(fogExp, farAtten).mul(uDistanceFade), 0.0, 0.88));

      const PAPER_WHITE = vec3(250 / 255, 249 / 255, 245 / 255); // #faf9f5
      const MARKER_GREY = vec3(135 / 255, 135 / 255, 130 / 255); // #878782
      const CHARCOAL_DARK = vec3(43 / 255, 43 / 255, 41 / 255); // #2b2b29
      const INK_BLACK = vec3(18 / 255, 18 / 255, 18 / 255); // #121212

      const col = PAPER_WHITE.toVar();
      col.assign(mix(col, MARKER_GREY, clamp(brushMid.mul(uHatchStrength).mul(distAtten), 0.0, 0.92)));
      col.assign(mix(col, CHARCOAL_DARK, clamp(brushDark.mul(uHatchStrength).mul(distAtten), 0.0, 0.94)));
      col.assign(mix(col, INK_BLACK, clamp(max(rawEdge.mul(distAtten), signInk.mul(0.92)), 0.0, 1.0)));

      const paperOverlay = paperTooth.mul(uPaperGrain).mul(0.075);
      const finalRgb = clamp(col.add(vec3(paperOverlay)), 0.0, 1.0);
      return vec4(finalRgb, 1.0);
    })();

    buildOutputChain(false);
    syncSettings(settings, false);
  }

  function syncSettings(s, isPhotoMode = false) {
    renderer.toneMapping = THREE.NoToneMapping;
    uExposureScale.value = s.exposure ?? 1.22;
    uAoWeight.value = s.aoEnabled ? (s.aoStrength ?? 1.35) * 0.4 : 0.0;

    uLineStrength.value = s.lineStrength ?? 1.15;
    uBoilActive.value = s.boilEnabled !== false ? 1.0 : 0.0;
    uBoilFps.value = s.boilFps ?? 6.0;
    uBoilAmplitude.value = s.boilAmplitude ?? 2.1;
    uHatchDensity.value = s.hatchDensity ?? 1.0;
    uHatchStrength.value = s.hatchStrength ?? 1.0;
    uPaperGrain.value = s.paperGrain ?? 0.24;
    uDistanceFade.value = s.distanceFade ?? 0.9;
    uFogDensity.value = s.fogDensity ?? 0.0032;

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
    // No temporal history buffer needed for crisp boiling cartoon sketch rendering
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
