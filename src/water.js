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
import { QUAY_HALF_W, WATER_Y } from './world.js';

export function buildWater(urbanGroup, texLib, settings, skySystem) {
  const w = (QUAY_HALF_W + 0.4) * 2;
  const len = 1040;
  const geo = new THREE.PlaneGeometry(w, len, 48, 260);

  const uTime = uniform(0);
  const uWaveHeight = uniform(settings.waterWaveHeight);
  const uFlowSpeed = uniform(settings.waterFlowSpeed);
  const uFoamStrength = uniform(settings.waterFoam);
  const uSunDir = uniform(skySystem.sunDir.clone());
  const uFogColor = uniform(new THREE.Color(0xf7f6f2));
  const uFogDensity = uniform(skySystem.fog.density);
  const rippleUniforms = Array.from({ length: 6 }, () => uniform(new THREE.Vector4(0, 0, 1, 0)));

  const mirror = reflector({
    resolutionScale: settings.isShotMode ? 0.35 : settings.waterReflectScale || 0.5,
    bounces: false,
  });
  const baseMirrorUV = mirror.uvNode;

  const waterMat = new THREE.NodeMaterial();
  waterMat.fog = false;
  waterMat.mrtNode = mrt({ normal: vec4(normalView, 1.0) });

  waterMat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const t = uTime.mul(uFlowSpeed);
    const ripple = sin(pos.x.mul(1.4).sub(pos.y.mul(0.7)).sub(t.mul(2.1)))
      .mul(0.016)
      .add(cos(pos.x.mul(2.3).add(pos.y.mul(1.3)).sub(t.mul(1.7))).mul(0.011));
    pos.z.addAssign(ripple.mul(uWaveHeight));
    return pos;
  })();

  waterMat.colorNode = Fn(() => {
    const riverUV = vec2(positionLocal.x, positionLocal.y.negate()).toVarying('vWaterRiverUV');
    const worldPos = positionWorld.toVarying('vWaterWorldPos');
    const viewDist = positionView.length().toVarying('vWaterViewDist');

    const t = uTime.mul(uFlowSpeed);
    const uv1 = vec2(riverUV.x.mul(0.14), riverUV.y.mul(0.1).sub(t.mul(0.042)));
    const uv2 = vec2(riverUV.x.mul(0.24).add(0.37), riverUV.y.mul(0.17).sub(t.mul(0.072)));

    const n1 = texture(texLib.waterNormalTex, uv1).xyz.mul(2.0).sub(1.0);
    const n2 = texture(texLib.waterNormalTex, uv2).xyz.mul(2.0).sub(1.0);
    const waveSlope = n1.xy.mul(0.58).add(n2.xy.mul(0.42)).mul(float(0.16).mul(uWaveHeight)).toVar();

    // Subtle concentric rings around swimming ducks and moored boats
    const ringFoam = float(0.0).toVar();
    for (const rp of rippleUniforms) {
      If(rp.w.greaterThan(0.01), () => {
        const dVec = riverUV.sub(rp.xy);
        const d = length(dVec);
        If(d.lessThan(rp.z.mul(3.8)).and(d.greaterThan(0.05)), () => {
          const wave = sin(d.mul(10.0).sub(uTime.mul(3.8)))
            .mul(exp(d.mul(-0.85)))
            .mul(rp.w);
          waveSlope.addAssign(normalize(dVec).mul(wave).mul(0.14));
          ringFoam.addAssign(smoothstep(0.35, 0.9, wave).mul(0.22));
        });
      });
    }

    const N = normalize(vec3(waveSlope.x, 1.0, waveSlope.y));
    const V = normalize(cameraPosition.sub(worldPos));

    mirror.uvNode = clamp(baseMirrorUV.add(vec2(waveSlope.x, waveSlope.y.negate()).mul(0.085)), 0.002, 0.998);
    const reflLum = dot(mirror.rgb, vec3(0.299, 0.587, 0.114));

    // Schlick Fresnel in monochrome values for reflective pencil water shading
    const NdotV = clamp(dot(N, V), 0.0, 1.0);
    const fresnelRaw = float(0.1).add(float(0.9).mul(pow(float(1.0).sub(NdotV), 3.2)));
    const fresnel = clamp(fresnelRaw.mul(1.15), 0.22, 0.9);

    // Bright silvery river tone with strong horizontal ripple variation so water sketches organically
    const bankProximity = smoothstep(7.2, 11.0, abs(riverUV.x));
    const baseBodyLum = mix(float(0.52), float(0.68), bankProximity.mul(0.65));
    const waveContrast = clamp(waveSlope.x.mul(1.8).add(waveSlope.y.mul(3.4)), -0.26, 0.28);
    const bodyLum = clamp(baseBodyLum.add(waveContrast), 0.2, 0.94);

    const tone = mix(bodyLum, reflLum, fresnel).toVar();

    // Bright paper-white highlights on sun glitter ("solglitter")
    const H = normalize(uSunDir.add(V));
    const NdotH = max(dot(N, H), 0.0);
    const specTight = pow(NdotH, 200.0).mul(0.95);
    const specBroad = pow(NdotH, 28.0).mul(0.18);
    tone.assign(clamp(tone.add(specTight).add(specBroad), 0.0, 0.97));

    // Foam & eddy wakes around Dombron abutments and quay edges drawn in crisp paper-white
    const abutU = smoothstep(7.6, 10.6, abs(riverUV.x));
    const abutDown = float(1.0).sub(smoothstep(5.2, 13.5, riverUV.y));
    const abutUp = smoothstep(-8.2, -5.0, riverUV.y);
    const abutWakeV = riverUV.y.greaterThan(0.0).select(abutDown, abutUp);
    const abutMask = abutU.mul(abutWakeV).mul(smoothstep(2.2, 5.6, abs(riverUV.y)));

    const quayEdgeMask = smoothstep(10.35, 11.02, abs(riverUV.x));
    const foamNoise = n1.z.mul(0.5).add(n2.x.mul(0.5)).mul(0.5).add(0.5);
    const eddyLines = sin(riverUV.x.mul(4.2).add(riverUV.y.mul(1.8)).sub(t.mul(2.4)).add(n1.x.mul(3.0)))
      .mul(0.5)
      .add(0.5);

    const rawFoam = abutMask
      .mul(0.78)
      .add(quayEdgeMask.mul(0.52))
      .mul(smoothstep(0.38, 0.85, foamNoise.mul(0.65).add(eddyLines.mul(0.45))));
    const foam = clamp(rawFoam.add(ringFoam).mul(uFoamStrength), 0.0, 0.88);
    tone.assign(mix(tone, float(0.96), foam));

    // Blend smoothly toward #f7f6f2 paper-white FogExp2 with view distance
    const col = vec3(tone).toVar();
    const fogFactor = float(1.0).sub(exp(uFogDensity.mul(uFogDensity).mul(viewDist).mul(viewDist).negate()));
    col.assign(mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0)));

    return vec4(col, 1.0);
  })();

  const waterMesh = new THREE.Mesh(geo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, WATER_Y, 0);
  waterMesh.name = 'fyrisan_water';
  waterMesh.add(mirror.target);

  urbanGroup.add(waterMesh);

  // Paper-white river mist ("markdimma") hovering softly over Fyrisån in the distance
  const mistGeo = new THREE.PlaneGeometry(QUAY_HALF_W * 1.96, 860, 1, 1);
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
    const a = hash21Mist(i);
    const b = hash21Mist(i.add(vec2(1.0, 0.0)));
    const c = hash21Mist(i.add(vec2(0.0, 1.0)));
    const d = hash21Mist(i.add(vec2(1.0, 1.0)));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }, { p: 'vec2', return: 'float' });

  const mistMat = new THREE.NodeMaterial();
  mistMat.transparent = true;
  mistMat.depthWrite = false;
  mistMat.fog = false;

  mistMat.colorNode = Fn(() => {
    const ruv = vec2(positionLocal.x, positionLocal.z).toVarying('vMistUV');
    const viewDist = positionView.length().toVarying('vMistViewDist');

    const p1 = vec2(ruv.x.mul(0.16).add(uTime.mul(0.015)), ruv.y.mul(0.045).sub(uTime.mul(0.025)));
    const p2 = vec2(ruv.x.mul(0.32).sub(uTime.mul(0.01)), ruv.y.mul(0.09).sub(uTime.mul(0.042)));
    const n = vnoiseMist(p1).mul(0.6).add(vnoiseMist(p2).mul(0.4));

    const bankFade = float(1.0).sub(smoothstep(5.2, 10.6, abs(ruv.x)));
    const bridgeFade = smoothstep(8.5, 24.0, abs(ruv.y));
    const distMist = smoothstep(18.0, 95.0, abs(ruv.y)).mul(0.46).add(0.14).mul(bridgeFade);
    const alpha = bankFade.mul(distMist).mul(smoothstep(0.3, 0.85, n));
    const fogFade = float(1.0).sub(exp(uFogDensity.mul(uFogDensity).mul(viewDist).mul(viewDist).negate()));

    return vec4(uFogColor, clamp(alpha.mul(float(0.68).add(fogFade.mul(0.32))), 0.0, 0.44));
  })();

  const mistLow = new THREE.Mesh(mistGeo, mistMat);
  mistLow.position.set(0, WATER_Y + 0.26, 0);
  mistLow.renderOrder = 2;
  urbanGroup.add(mistLow);

  const mistHigh = new THREE.Mesh(mistGeo, mistMat);
  mistHigh.position.set(0, WATER_Y + 0.78, 0);
  mistHigh.renderOrder = 3;
  urbanGroup.add(mistHigh);

  function syncSettings(s) {
    uWaveHeight.value = s.waterWaveHeight;
    uFlowSpeed.value = s.waterFlowSpeed;
    uFoamStrength.value = s.waterFoam;
    uFogDensity.value = s.fogDensity;
    uFogColor.value.copy(skySystem.fog.color);
    uSunDir.value.copy(skySystem.sunDir);
    mirror.reflector.resolutionScale = s.waterReflectScale || 0.5;
  }

  function update(elapsed, rippleList) {
    uTime.value = elapsed;
    uSunDir.value.copy(skySystem.sunDir);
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
    mesh: waterMesh,
    syncSettings,
    update,
  };
}
