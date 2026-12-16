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
  const uSunColor = uniform(new THREE.Color(0xffb56b));
  const uDeepColor = uniform(new THREE.Color(0x1e2b26));
  const uShallowColor = uniform(new THREE.Color(0x283b33));
  const uFogColor = uniform(skySystem.fog.color.clone());
  const uFogDensity = uniform(skySystem.fog.density);
  const rippleUniforms = Array.from({ length: 6 }, () => uniform(new THREE.Vector4(0, 0, 1, 0)));

  const mirror = reflector({
    resolutionScale: settings.waterReflectScale || 0.65,
    bounces: false,
  });
  const baseMirrorUV = mirror.uvNode;

  const waterMat = new THREE.NodeMaterial();
  waterMat.fog = false;
  // Write roughness = 1.0 so SSRNode skips planar water (which already renders full 3D mirror reflector)
  waterMat.mrtNode = mrt({ normalRough: vec4(normalView, 1.0) });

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
    const refl = mirror.rgb;

    // Schlick Fresnel for water
    const NdotV = clamp(dot(N, V), 0.0, 1.0);
    const fresnelRaw = float(0.05).add(float(0.95).mul(pow(float(1.0).sub(NdotV), 3.6)));
    const fresnel = clamp(fresnelRaw.mul(1.16), 0.11, 0.92);

    // Nordic river body absorption (#1E2B26 deep, slightly lighter along stone quays)
    const bankProximity = smoothstep(7.2, 11.0, abs(riverUV.x));
    const waterBodyBase = mix(uDeepColor, uShallowColor, bankProximity.mul(0.65));
    const waterBody = waterBodyBase.mul(float(0.8).add(float(0.2).mul(clamp(dot(N, vec3(0.0, 1.0, 0.0)), 0.0, 1.0))));

    const col = mix(waterBody, refl, fresnel).toVar();

    // Crisp golden evening sun specular highlights ("solglitter")
    const H = normalize(uSunDir.add(V));
    const NdotH = max(dot(N, H), 0.0);
    const specTight = pow(NdotH, 240.0).mul(2.8);
    const specBroad = pow(NdotH, 32.0).mul(0.24);
    col.addAssign(uSunColor.mul(specTight.add(specBroad)));

    // Foam & eddy ripples around Dombron abutments and quay edges
    const abutU = smoothstep(7.6, 10.6, abs(riverUV.x));
    const abutDown = smoothstep(13.5, 5.2, riverUV.y);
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
    const foam = clamp(rawFoam.add(ringFoam).mul(uFoamStrength), 0.0, 0.85);
    const foamCol = mix(vec3(0.66, 0.72, 0.68), uSunColor.mul(0.85).add(0.25), 0.45);
    col.assign(mix(col, foamCol, foam));

    // Apply FogExp2 linearly before RenderPipeline tone mapping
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

  // Subtle horizontal river surface evening mist ("markdimma") hovering over Fyrisån
  const mistGeo = new THREE.PlaneGeometry(QUAY_HALF_W * 1.96, 860, 1, 1);
  mistGeo.rotateX(-Math.PI / 2);

  const hash21 = Fn(([p]) => {
    const q = fract(p.mul(vec2(123.34, 456.21))).toVar();
    q.addAssign(dot(q, q.add(45.32)));
    return fract(q.x.mul(q.y));
  });

  const vnoise = Fn(([p]) => {
    const i = floor(p);
    const f = fract(p);
    const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
    const a = hash21(i);
    const b = hash21(i.add(vec2(1.0, 0.0)));
    const c = hash21(i.add(vec2(0.0, 1.0)));
    const d = hash21(i.add(vec2(1.0, 1.0)));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  });

  const mistSunCol = uniform(new THREE.Color(0xffbd78));
  const mistMat = new THREE.NodeMaterial();
  mistMat.transparent = true;
  mistMat.depthWrite = false;
  mistMat.fog = false;

  mistMat.colorNode = Fn(() => {
    const ruv = vec2(positionLocal.x, positionLocal.z).toVarying('vMistUV');
    const viewDist = positionView.length().toVarying('vMistViewDist');

    const p1 = vec2(ruv.x.mul(0.16).add(uTime.mul(0.015)), ruv.y.mul(0.045).sub(uTime.mul(0.025)));
    const p2 = vec2(ruv.x.mul(0.32).sub(uTime.mul(0.01)), ruv.y.mul(0.09).sub(uTime.mul(0.042)));
    const n = vnoise(p1).mul(0.6).add(vnoise(p2).mul(0.4));

    const bankFade = smoothstep(10.6, 5.2, abs(ruv.x));
    const bridgeFade = smoothstep(8.5, 24.0, abs(ruv.y));
    const distMist = smoothstep(18.0, 95.0, abs(ruv.y)).mul(0.44).add(0.14).mul(bridgeFade);
    const alpha = bankFade.mul(distMist).mul(smoothstep(0.3, 0.85, n));
    const fogFade = float(1.0).sub(exp(uFogDensity.mul(uFogDensity).mul(viewDist).mul(viewDist).negate()));
    const col = mix(uFogColor, mistSunCol, 0.22);

    return vec4(col, clamp(alpha.mul(float(0.68).add(fogFade.mul(0.32))), 0.0, 0.44));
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
    mirror.reflector.resolutionScale = s.waterReflectScale || 0.65;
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
