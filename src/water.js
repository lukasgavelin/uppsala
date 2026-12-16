import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  mrt,
  normalView,
  normalize,
  positionLocal,
  positionView,
  positionWorld,
  pow,
  reflector,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  BRIDGE_CENTER_V,
  BRIDGE_HALF_V,
  MILLRACE_BOX,
  QUAY_HALF_W,
  WATER_LOWER_Y,
  WATER_UPPER_Y,
  WEIR_V,
} from './world.js';

export function buildWater(urbanGroup, texLib, settings, skySystem) {
  const uTime = uniform(0);
  const uWaveHeight = uniform(settings.waterWaveHeight);
  const uFlowSpeed = uniform(settings.waterFlowSpeed);
  const uFoamStrength = uniform(settings.waterFoam);
  const uSunDir = uniform(skySystem.sunDir.clone());
  const uFogColor = uniform(new THREE.Color(0xfaf9f5));
  const uFogDensity = uniform(skySystem.fog.density);
  const rippleUniforms = Array.from({ length: 6 }, () => uniform(new THREE.Vector4(0, 0, 1, 0)));

  const mirror = reflector({
    resolutionScale: settings.isShotMode ? 0.35 : settings.waterReflectScale || 0.45,
    bounces: false,
  });
  const baseMirrorUV = mirror.uvNode;

  // Main Lower Fyrisån (under Dombron at v=20, south of Kvarnfallet v=4)
  const lowerWaterMat = new THREE.NodeMaterial();
  lowerWaterMat.fog = false;
  lowerWaterMat.mrtNode = mrt({ normal: vec4(normalView, 1.0) });

  lowerWaterMat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const t = uTime.mul(uFlowSpeed);
    const ripple = sin(pos.x.mul(1.3).sub(pos.y.mul(0.8)).sub(t.mul(2.4)))
      .mul(0.018)
      .add(cos(pos.x.mul(2.1).add(pos.y.mul(1.2)).sub(t.mul(1.9))).mul(0.012));
    pos.z.addAssign(ripple.mul(uWaveHeight));
    return pos;
  })();

  const PAPER_LUM = float(0.98);

  lowerWaterMat.colorNode = Fn(() => {
    const worldPos = positionWorld.toVarying('vWaterLowerWorld');
    const localUV = vec2(positionLocal.x.sub(4.8), positionLocal.y.negate()).toVarying('vWaterLowerLocal');
    const riverV = positionLocal.y.negate().add(263.2);
    const viewDist = positionView.length().toVarying('vWaterLowerDist');

    const t = uTime.mul(uFlowSpeed);
    const uv1 = vec2(localUV.x.mul(0.14), localUV.y.mul(0.11).sub(t.mul(0.055)));
    const uv2 = vec2(localUV.x.mul(0.24).add(0.37), localUV.y.mul(0.19).sub(t.mul(0.09)));

    const n1 = texture(texLib.waterNormalTex, uv1).xyz.mul(2.0).sub(1.0);
    const n2 = texture(texLib.waterNormalTex, uv2).xyz.mul(2.0).sub(1.0);
    const waveSlope = n1.xy.mul(0.55).add(n2.xy.mul(0.45)).mul(float(0.18).mul(uWaveHeight)).toVar();

    // Animated duck/boat rings
    const ringFoam = float(0.0).toVar();
    for (const rp of rippleUniforms) {
      If(rp.w.greaterThan(0.01), () => {
        const dVec = vec2(localUV.x, riverV).sub(rp.xy);
        const d = length(dVec);
        If(d.lessThan(rp.z.mul(3.6)).and(d.greaterThan(0.05)), () => {
          const wave = sin(d.mul(10.0).sub(uTime.mul(4.0))).mul(exp(d.mul(-0.85))).mul(rp.w);
          ringFoam.addAssign(smoothstep(0.3, 0.85, wave).mul(0.25));
        });
      });
    }

    const N = normalize(vec3(waveSlope.x, 1.0, waveSlope.y));
    const V = normalize(cameraPosition.sub(worldPos));

    mirror.uvNode = clamp(baseMirrorUV.add(vec2(waveSlope.x, waveSlope.y.negate()).mul(0.095)), 0.002, 0.998);
    const reflLum = dot(mirror.rgb, vec3(0.299, 0.587, 0.114));

    const NdotV = clamp(dot(N, V), 0.0, 1.0);
    const fresnel = clamp(float(0.18).add(float(0.75).mul(pow(float(1.0).sub(NdotV), 3.0))), 0.25, 0.88);

    // Clean bright sketchpad river with long inked cartoon stream lines (zero blotchy amoeba puddles!)
    const streamWave = sin(localUV.x.mul(2.2).add(sin(localUV.y.mul(0.22).sub(t.mul(2.4))).mul(0.75)));
    const dashMask = smoothstep(0.15, 0.45, sin(localUV.y.mul(0.28).sub(t.mul(3.1)).add(localUV.x.mul(0.9))));
    const inkRibbon = smoothstep(0.78, 0.95, streamWave).mul(dashMask);
    const baseBodyLum = mix(float(0.96), float(0.38), inkRibbon.mul(0.75));
    const tone = mix(baseBodyLum, max(reflLum, float(0.68)), fresnel.mul(0.28)).toVar();

    // Paper-white cartoon glitter crests + quay/bridge eddy wakes
    const H = normalize(uSunDir.add(V));
    const spec = pow(max(dot(N, H), 0.0), 80.0).mul(0.38);
    tone.assign(clamp(tone.add(spec), 0.18, 0.97));

    const nearWeirFoam = float(1.0).sub(smoothstep(5.5, 11.5, riverV));
    const nearBridgeDist = abs(riverV.sub(BRIDGE_CENTER_V));
    const abutU = smoothstep(7.8, 10.8, abs(localUV.x));
    const abutWake = float(1.0).sub(smoothstep(5.0, 11.0, nearBridgeDist));
    const quayEdge = smoothstep(10.2, 11.0, abs(localUV.x)).mul(0.45);
    const foamVal = clamp(
      max(nearWeirFoam.mul(0.92), abutU.mul(abutWake).mul(0.8)).add(quayEdge).add(ringFoam).mul(uFoamStrength),
      0.0,
      0.95
    );
    tone.assign(mix(tone, PAPER_LUM, foamVal));

    const col = vec3(tone).toVar();
    const fogFactor = float(1.0).sub(exp(uFogDensity.mul(uFogDensity).mul(viewDist).mul(viewDist).negate()));
    col.assign(mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0)));
    return vec4(col, 1.0);
  })();

  // Lower water plane covers v in [WEIR_V + 2.4, +520] -> length = 513.6, center V = 263.2
  const lowerLen = 513.6;
  const lowerCenterV = WEIR_V + 2.4 + lowerLen * 0.5;
  const lowerGeo = new THREE.PlaneGeometry(42.0, lowerLen, 42, 140);
  const lowerWaterMesh = new THREE.Mesh(lowerGeo, lowerWaterMat);
  lowerWaterMesh.rotation.x = -Math.PI / 2;
  lowerWaterMesh.position.set(-4.8, WATER_LOWER_Y, lowerCenterV);
  lowerWaterMesh.name = 'fyrisan_lower';
  lowerWaterMesh.add(mirror.target);
  urbanGroup.add(lowerWaterMesh);

  // Upper Fyrisån + Western Millrace water plane (v in [-520, WEIR_V - 0.1], Y = WATER_UPPER_Y)
  const upperWaterMat = new THREE.NodeMaterial();
  upperWaterMat.fog = false;
  upperWaterMat.mrtNode = mrt({ normal: vec4(normalView, 1.0) });

  upperWaterMat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const t = uTime.mul(uFlowSpeed);
    const ripple = sin(pos.x.mul(1.5).sub(pos.y.mul(0.9)).sub(t.mul(2.5))).mul(0.015);
    pos.z.addAssign(ripple.mul(uWaveHeight));
    return pos;
  })();

  upperWaterMat.colorNode = Fn(() => {
    const localUV = vec2(positionLocal.x.sub(4.8), positionLocal.y.negate()).toVarying('vWaterUpLocal');
    const viewDist = positionView.length().toVarying('vWaterUpDist');
    const t = uTime.mul(uFlowSpeed);

    const streamWave = sin(localUV.x.mul(2.2).add(sin(localUV.y.mul(0.22).sub(t.mul(2.4))).mul(0.75)));
    const dashMask = smoothstep(0.15, 0.45, sin(localUV.y.mul(0.28).sub(t.mul(3.1)).add(localUV.x.mul(0.9))));
    const inkRibbon = smoothstep(0.78, 0.95, streamWave).mul(dashMask);
    const baseLum = mix(float(0.96), float(0.38), inkRibbon.mul(0.75)).toVar();

    // White crest buildup approaching Kvarnfallet brink (front edge v ~ +3.9)
    const brinkDist = float(262.0).sub(positionLocal.y.negate());
    const brinkCrest = float(1.0).sub(smoothstep(0.0, 2.2, brinkDist));
    baseLum.assign(mix(baseLum, PAPER_LUM, clamp(brinkCrest.mul(0.88), 0.0, 0.92)));

    const col = vec3(baseLum).toVar();
    const fogFactor = float(1.0).sub(exp(uFogDensity.mul(uFogDensity).mul(viewDist).mul(viewDist).negate()));
    col.assign(mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0)));
    return vec4(col, 1.0);
  })();

  const upperLen = 524.0;
  const upperCenterV = WEIR_V - 0.1 - upperLen * 0.5;
  const upperGeo = new THREE.PlaneGeometry(33.0, upperLen, 32, 120);
  const upperWaterMesh = new THREE.Mesh(upperGeo, upperWaterMat);
  upperWaterMesh.rotation.x = -Math.PI / 2;
  upperWaterMesh.position.set(-4.8, WATER_UPPER_Y, upperCenterV);
  upperWaterMesh.name = 'fyrisan_upper';
  urbanGroup.add(upperWaterMesh);

  // Kvarnfallet Sloped Cartoon Waterfall Spillways (main channel & millrace)
  const fallMat = new THREE.NodeMaterial();
  fallMat.fog = false;
  fallMat.mrtNode = mrt({ normal: vec4(normalView, 1.0) });

  fallMat.colorNode = Fn(() => {
    const viewDist = positionView.length().toVarying('vFallDist');
    const t = uTime.mul(uFlowSpeed).mul(3.4);
    const uvCoord = positionLocal.xz;
    const streak = sin(uvCoord.x.mul(4.5).add(sin(uvCoord.y.mul(2.8).sub(t)).mul(1.6))).mul(0.5).add(0.5);
    const froth = sin(uvCoord.y.mul(5.0).sub(t.mul(1.6))).mul(0.5).add(0.5);
    const val = clamp(mix(float(0.45), float(0.97), smoothstep(0.28, 0.65, streak.mul(0.65).add(froth.mul(0.45)))), 0.0, 0.98);
    const col = vec3(val).toVar();
    const fogFactor = float(1.0).sub(exp(uFogDensity.mul(uFogDensity).mul(viewDist).mul(viewDist).negate()));
    col.assign(mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0)));
    return vec4(col, 1.0);
  })();

  function buildSpillway(uMin, uMax) {
    const w = uMax - uMin;
    const chute = new THREE.PlaneGeometry(w, 3.0, 16, 12);
    chute.rotateX(-Math.PI / 2);
    const cPos = chute.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const zv = cPos.getZ(i); // [-1.5 .. +1.5]
      const t = (zv + 1.5) / 3.0;
      const archDrop = Math.pow(t, 1.45);
      cPos.setY(i, WATER_UPPER_Y + (WATER_LOWER_Y - WATER_UPPER_Y) * archDrop + 0.04);
    }
    chute.computeVertexNormals();
    const mesh = new THREE.Mesh(chute, fallMat);
    mesh.position.set((uMin + uMax) * 0.5, 0, WEIR_V + 1.25);
    urbanGroup.add(mesh);
  }
  buildSpillway(-4.6, QUAY_HALF_W + 0.2);
  buildSpillway(MILLRACE_BOX.minU, MILLRACE_BOX.maxU);

  // 28 Animated Tumbling Cartoon Foam Puffs churning at the base of Kvarnfallet!
  const foamMat = texLib.makeMat('cartoonFoliage', { repeat: 1, roughness: 0.95, color: 0xfaf9f5 });
  const foamGeo = new THREE.IcosahedronGeometry(0.46, 2);
  const foamCount = 28;
  const foamInst = new THREE.InstancedMesh(foamGeo, foamMat, foamCount);
  foamInst.castShadow = true;
  foamInst.receiveShadow = true;
  const foamSpecs = [];
  for (let i = 0; i < foamCount; i++) {
    const onMillrace = i < 7;
    const fu = onMillrace
      ? MILLRACE_BOX.minU + 0.5 + (i / 6) * 4.0
      : -4.2 + ((i - 7) / (foamCount - 8)) * 14.6;
    const fv = WEIR_V + 2.4 + (i % 3) * 0.55;
    foamSpecs.push({ fu, fv, phase: i * 1.73, scale: 0.65 + (i % 4) * 0.22 });
  }
  urbanGroup.add(foamInst);

  // Subtle paper-white river mist far upstream/downstream
  const mistGeo = new THREE.PlaneGeometry(QUAY_HALF_W * 1.9, 820, 1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  const hash21Mist = Fn(([p]) => {
    const q = fract(p.mul(vec2(123.34, 456.21))).toVar();
    q.addAssign(dot(q, q.add(45.32)));
    return fract(q.x.mul(q.y));
  }, { p: 'vec2', return: 'float' });
  const vnoiseMist = Fn(([p]) => {
    const i = floor(p);
    const f = fract(p);
    const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
    return mix(
      mix(hash21Mist(i), hash21Mist(i.add(vec2(1.0, 0.0))), u.x),
      mix(hash21Mist(i.add(vec2(0.0, 1.0))), hash21Mist(i.add(vec2(1.0, 1.0))), u.x),
      u.y
    );
  }, { p: 'vec2', return: 'float' });

  const mistMat = new THREE.NodeMaterial();
  mistMat.transparent = true;
  mistMat.depthWrite = false;
  mistMat.fog = false;
  mistMat.colorNode = Fn(() => {
    const ruv = vec2(positionLocal.x, positionLocal.z).toVarying('vMistUV');
    const n = vnoiseMist(vec2(ruv.x.mul(0.14).add(uTime.mul(0.02)), ruv.y.mul(0.045).sub(uTime.mul(0.03))));
    const bankFade = float(1.0).sub(smoothstep(5.5, 10.8, abs(ruv.x)));
    const distMist = smoothstep(55.0, 160.0, abs(ruv.y)).mul(0.45);
    const alpha = bankFade.mul(distMist).mul(smoothstep(0.32, 0.85, n));
    return vec4(uFogColor, clamp(alpha, 0.0, 0.35));
  })();
  const mistMesh = new THREE.Mesh(mistGeo, mistMat);
  mistMesh.position.set(0, WATER_LOWER_Y + 0.45, 0);
  mistMesh.renderOrder = 3;
  urbanGroup.add(mistMesh);

  const fm4 = new THREE.Matrix4();
  const fq = new THREE.Quaternion();
  const fPos = new THREE.Vector3();
  const fSc = new THREE.Vector3();

  function syncSettings(s) {
    uWaveHeight.value = s.waterWaveHeight;
    uFlowSpeed.value = s.waterFlowSpeed;
    uFoamStrength.value = s.waterFoam;
    uFogDensity.value = s.fogDensity;
    uFogColor.value.copy(skySystem.fog.color);
    uSunDir.value.copy(skySystem.sunDir);
    mirror.reflector.resolutionScale = s.waterReflectScale || 0.45;
  }

  function update(elapsed, rippleList) {
    uTime.value = elapsed;
    uSunDir.value.copy(skySystem.sunDir);

    // Churn animated cartoon foam puffs at Kvarnfallet plunge pool
    for (let i = 0; i < foamCount; i++) {
      const sp = foamSpecs[i];
      const bob = Math.sin(elapsed * 4.8 * (settings.waterFlowSpeed || 1) + sp.phase);
      const drift = Math.cos(elapsed * 2.4 + sp.phase) * 0.25;
      const sc = sp.scale * (0.85 + 0.22 * bob);
      fPos.set(sp.fu + drift * 0.5, WATER_LOWER_Y + 0.1 + bob * 0.14, sp.fv + drift);
      fq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), elapsed * 1.4 + sp.phase);
      fSc.set(sc * 1.25, sc * 0.72, sc * 1.05);
      fm4.compose(fPos, fq, fSc);
      foamInst.setMatrixAt(i, fm4);
    }
    foamInst.instanceMatrix.needsUpdate = true;

    if (rippleList) {
      for (let i = 0; i < 6; i++) {
        if (i < rippleList.length) {
          rippleUniforms[i].value.copy(rippleList[i]);
        } else {
          rippleUniforms[i].value.set(0, 0, 1, 0);
        }
      }
    }
  }

  return {
    mesh: lowerWaterMesh,
    syncSettings,
    update,
  };
}
