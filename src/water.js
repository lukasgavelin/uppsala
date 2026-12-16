import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { QUAY_HALF_W, WATER_Y } from './world.js';

// Custom Fyrisån water shader built atop Three's Reflector planar mirror
// Renders linear HDR values (OutputPass handles ACESFilmic tone mapping + sRGB).
const FyrisWaterShader = {
  name: 'FyrisWaterShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uNormalMap: { value: null },
    uTime: { value: 0 },
    uWaveHeight: { value: 1.0 },
    uFlowSpeed: { value: 1.0 },
    uFoamStrength: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(-0.7, 0.1, -0.7) },
    uSunColor: { value: new THREE.Color(0xffb56b) },
    uDeepColor: { value: new THREE.Color(0x1e2b26) },
    uShallowColor: { value: new THREE.Color(0x283b33) },
    uFogColor: { value: new THREE.Color(0xe2b88d) },
    uFogDensity: { value: 0.0042 },
    // (u, v, radius, strength) for duck/boat rings in river UV space
    uRipples: {
      value: [
        new THREE.Vector4(0, 0, 1, 0),
        new THREE.Vector4(0, 0, 1, 0),
        new THREE.Vector4(0, 0, 1, 0),
        new THREE.Vector4(0, 0, 1, 0),
        new THREE.Vector4(0, 0, 1, 0),
        new THREE.Vector4(0, 0, 1, 0),
      ],
    },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    uniform float uTime;
    uniform float uWaveHeight;
    uniform float uFlowSpeed;

    varying vec4 vProjUv;
    varying vec3 vWorldPos;
    varying vec2 vRiverUV;
    varying float vViewDist;

    void main() {
      // PlaneGeometry lies in local X-Y; Reflector mesh has rotation.x = -PI/2
      // so local +X = u, local -Y = v (downstream +v), local +Z = world +Y (normal up)
      vec3 pos = position;
      float t = uTime * uFlowSpeed;
      float ripple = sin(pos.x * 1.4 - pos.y * 0.7 - t * 2.1) * 0.016
                   + cos(pos.x * 2.3 + pos.y * 1.3 - t * 1.7) * 0.011;
      pos.z += ripple * uWaveHeight;

      vec4 worldPos = modelMatrix * vec4(pos, 1.0);
      vec4 mvPos = viewMatrix * worldPos;
      vWorldPos = worldPos.xyz;
      vRiverUV = vec2(pos.x, -pos.y);
      vViewDist = length(mvPos.xyz);
      vProjUv = textureMatrix * vec4(pos, 1.0);

      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D uNormalMap;
    uniform float uTime;
    uniform float uWaveHeight;
    uniform float uFlowSpeed;
    uniform float uFoamStrength;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform vec4 uRipples[6];

    varying vec4 vProjUv;
    varying vec3 vWorldPos;
    varying vec2 vRiverUV;
    varying float vViewDist;

    void main() {
      float t = uTime * uFlowSpeed;

      // Two scrolling wave normal layers flowing southward (+v)
      vec2 uv1 = vec2(vRiverUV.x * 0.14, vRiverUV.y * 0.10 - t * 0.042);
      vec2 uv2 = vec2(vRiverUV.x * 0.24 + 0.37, vRiverUV.y * 0.17 - t * 0.072);

      vec3 n1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
      vec3 n2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;
      vec2 waveSlope = (n1.xy * 0.58 + n2.xy * 0.42) * (0.16 * uWaveHeight);

      // Subtle concentric rings around swimming ducks and moored boats
      float ringFoam = 0.0;
      for (int i = 0; i < 6; i++) {
        vec4 rp = uRipples[i];
        if (rp.w > 0.01) {
          vec2 dVec = vRiverUV - rp.xy;
          float d = length(dVec);
          if (d < rp.z * 3.8 && d > 0.05) {
            float wave = sin(d * 10.0 - uTime * 3.8) * exp(-d * 0.85) * rp.w;
            waveSlope += normalize(dVec) * wave * 0.14;
            ringFoam += smoothstep(0.35, 0.9, wave) * 0.22;
          }
        }
      }

      vec3 N = normalize(vec3(waveSlope.x, 1.0, waveSlope.y));
      vec3 V = normalize(cameraPosition - vWorldPos);

      // Distort planar reflection coordinates smoothly by wave slope
      vec4 projUv = vProjUv;
      projUv.xy += waveSlope * (0.30 * projUv.w);
      vec3 refl = texture2DProj(tDiffuse, projUv).rgb;

      // Schlick Fresnel for water (F0 = 0.04)
      float NdotV = clamp(dot(N, V), 0.0, 1.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 3.6);
      fresnel = clamp(fresnel * 1.12, 0.06, 0.92);

      // Nordic river body absorption (#1E2B26 deep, slightly lighter along stone quays)
      float bankProximity = smoothstep(7.2, 11.0, abs(vRiverUV.x));
      vec3 waterBody = mix(uDeepColor, uShallowColor, bankProximity * 0.65);

      // Subtle underwater bounce from evening sky
      waterBody *= 0.72 + 0.28 * clamp(dot(N, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);

      vec3 col = mix(waterBody, refl, fresnel);

      // Crisp golden evening sun specular highlights ("solglitter")
      vec3 H = normalize(uSunDir + V);
      float NdotH = max(dot(N, H), 0.0);
      float specTight = pow(NdotH, 240.0) * 2.8;
      float specBroad = pow(NdotH, 32.0) * 0.24;
      col += uSunColor * (specTight + specBroad);

      // Foam & eddy ripples around Dombron abutments (|u| in 8..11.2, |v| in 4.5..9) and quay edges
      float abutU = smoothstep(7.6, 10.6, abs(vRiverUV.x));
      // Downstream (+v) wake trails longer than upstream (-v)
      float abutWakeV = vRiverUV.y > 0.0
        ? smoothstep(13.5, 5.2, vRiverUV.y)
        : smoothstep(-8.2, -5.0, vRiverUV.y);
      float abutMask = abutU * abutWakeV * smoothstep(2.2, 5.6, abs(vRiverUV.y));

      float quayEdgeMask = smoothstep(10.35, 11.02, abs(vRiverUV.x));
      float foamNoise = (n1.z * 0.5 + n2.x * 0.5) * 0.5 + 0.5;
      float eddyLines = sin(vRiverUV.x * 4.2 + vRiverUV.y * 1.8 - t * 2.4 + n1.x * 3.0) * 0.5 + 0.5;

      float foam = (abutMask * 0.78 + quayEdgeMask * 0.52) * smoothstep(0.38, 0.85, foamNoise * 0.65 + eddyLines * 0.45);
      foam = clamp((foam + ringFoam) * uFoamStrength, 0.0, 0.85);
      vec3 foamCol = mix(vec3(0.66, 0.72, 0.68), uSunColor * 0.85 + 0.25, 0.45);
      col = mix(col, foamCol, foam);

      // Apply FogExp2 linearly before OutputPass
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
      col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function buildWater(urbanGroup, texLib, settings, skySystem) {
  const w = (QUAY_HALF_W + 0.4) * 2;
  const len = 1040;
  const geo = new THREE.PlaneGeometry(w, len, 48, 260);

  const scale = settings.waterReflectScale || 0.65;
  const texW = Math.max(256, Math.floor(window.innerWidth * scale));
  const texH = Math.max(256, Math.floor(window.innerHeight * scale));

  const reflector = new Reflector(geo, {
    color: 0x1e2b26,
    textureWidth: texW,
    textureHeight: texH,
    clipBias: 0.003,
    multisample: settings.preset === 'Låg' ? 0 : 2,
    shader: FyrisWaterShader,
  });

  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, WATER_Y, 0);
  reflector.name = 'fyrisan_water';

  const u = reflector.material.uniforms;
  u.uNormalMap.value = texLib.waterNormalTex;
  u.uWaveHeight.value = settings.waterWaveHeight;
  u.uFlowSpeed.value = settings.waterFlowSpeed;
  u.uFoamStrength.value = settings.waterFoam;
  u.uSunDir.value.copy(skySystem.sunDir);
  u.uFogColor.value.copy(skySystem.fog.color);
  u.uFogDensity.value = skySystem.fog.density;

  urbanGroup.add(reflector);

  // Subtle horizontal river surface evening mist ("markdimma") hovering over Fyrisån
  const mistGeo = new THREE.PlaneGeometry(QUAY_HALF_W * 1.96, 860, 1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: skySystem.fog.color.clone() },
      uSunColor: { value: new THREE.Color(0xffbd78) },
      uFogDensity: { value: settings.fogDensity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vRiverUV;
      varying float vViewDist;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * wp;
        vRiverUV = vec2(position.x, position.z);
        vViewDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform vec3 uSunColor;
      uniform float uFogDensity;
      varying vec2 vRiverUV;
      varying float vViewDist;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        vec2 p1 = vec2(vRiverUV.x * 0.16 + uTime * 0.015, vRiverUV.y * 0.045 - uTime * 0.025);
        vec2 p2 = vec2(vRiverUV.x * 0.32 - uTime * 0.01, vRiverUV.y * 0.09 - uTime * 0.042);
        float n = vnoise(p1) * 0.6 + vnoise(p2) * 0.4;

        // Soft fade near quay walls and zero mist right under Dombron piers so no sharp arch seams appear
        float bankFade = smoothstep(10.6, 5.2, abs(vRiverUV.x));
        float bridgeFade = smoothstep(8.5, 24.0, abs(vRiverUV.y));
        float distMist = (smoothstep(18.0, 95.0, abs(vRiverUV.y)) * 0.44 + 0.14) * bridgeFade;
        float alpha = bankFade * distMist * smoothstep(0.30, 0.85, n);
        float fogFade = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
        vec3 col = mix(uFogColor, uSunColor, 0.22);
        gl_FragColor = vec4(col, clamp(alpha * (0.68 + 0.32 * fogFade), 0.0, 0.44));
      }
    `,
  });

  const mistLow = new THREE.Mesh(mistGeo, mistMat);
  mistLow.position.set(0, WATER_Y + 0.26, 0);
  mistLow.renderOrder = 2;
  urbanGroup.add(mistLow);

  const mistHigh = new THREE.Mesh(mistGeo, mistMat);
  mistHigh.position.set(0, WATER_Y + 0.78, 0);
  mistHigh.renderOrder = 3;
  urbanGroup.add(mistHigh);

  function syncSettings(s) {
    u.uWaveHeight.value = s.waterWaveHeight;
    u.uFlowSpeed.value = s.waterFlowSpeed;
    u.uFoamStrength.value = s.waterFoam;
    u.uFogDensity.value = s.fogDensity;
    u.uSunDir.value.copy(skySystem.sunDir);
    mistMat.uniforms.uFogDensity.value = s.fogDensity;
  }

  function update(elapsed, rippleList) {
    u.uTime.value = elapsed;
    u.uSunDir.value.copy(skySystem.sunDir);
    mistMat.uniforms.uTime.value = elapsed;
    if (rippleList) {
      for (let i = 0; i < 6; i++) {
        if (i < rippleList.length) {
          u.uRipples.value[i].copy(rippleList[i]);
        } else {
          u.uRipples.value[i].set(0, 0, 1, 0);
        }
      }
    }
  }

  return {
    mesh: reflector,
    syncSettings,
    update,
  };
}
