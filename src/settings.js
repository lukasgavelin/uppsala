// Reactive graphics, atmosphere, audio, and controls settings with Swedish presets

const STORAGE_KEY = 'uppsala3d.settings.v2';

export const PRESETS = {
  Ultra: {
    renderScale: Math.min(window.devicePixelRatio || 1, 2),
    fov: 52,
    showFps: true,
    shadowSize: 4096,
    shadowRange: 64,
    shadowSoftness: 1.0,
    exposure: 1.1,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 0.98,
    windowGlow: 1.0,
    lampIntensity: 1.0,
    aoEnabled: true,
    aoStrength: 1.75,
    aoRadius: 1.25,
    aoHalfRes: false,
    ssgiEnabled: true,
    ssgiIntensity: 8.5,
    ssrEnabled: true,
    ssrStrength: 0.72,
    pomEnabled: true,
    pomStrength: 1.0,
    traaEnabled: true,
    bloomStrength: 0.19,
    bloomThreshold: 1.32,
    bloomRadius: 0.42,
    godRaysEnabled: true,
    godRaysStrength: 0.06,
    smaaEnabled: true,
    gradeWarmth: 0.12,
    gradeContrast: 0.08,
    vignette: 0.2,
    filmGrain: 0.012,
    dofEnabled: true,
    dofAperture: 0.00018,
    fogDensity: 0.0031,
    pollenEnabled: true,
    waterReflectScale: 1.0,
    waterWaveHeight: 1.0,
    waterFlowSpeed: 1.0,
    waterFoam: 1.0,
    textureRes: 2048,
    leafDensity: 1.0,
    clutterDensity: 1.0,
    anisotropy: 16,
    mouseSensitivity: 1.0,
    invertY: false,
    masterVolume: 0.7,
    waterVolume: 0.8,
    footstepVolume: 0.8,
    ambienceVolume: 0.75,
  },
  Hög: {
    renderScale: 1.0,
    fov: 52,
    showFps: true,
    shadowSize: 2048,
    shadowRange: 56,
    shadowSoftness: 1.0,
    exposure: 1.1,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 0.98,
    windowGlow: 1.0,
    lampIntensity: 1.0,
    aoEnabled: true,
    aoStrength: 1.65,
    aoRadius: 1.2,
    aoHalfRes: true,
    ssgiEnabled: true,
    ssgiIntensity: 8.5,
    ssrEnabled: true,
    ssrStrength: 0.72,
    pomEnabled: true,
    pomStrength: 1.0,
    traaEnabled: true,
    bloomStrength: 0.19,
    bloomThreshold: 1.32,
    bloomRadius: 0.42,
    godRaysEnabled: true,
    godRaysStrength: 0.06,
    smaaEnabled: true,
    gradeWarmth: 0.12,
    gradeContrast: 0.08,
    vignette: 0.2,
    filmGrain: 0.01,
    dofEnabled: true,
    dofAperture: 0.00016,
    fogDensity: 0.0031,
    pollenEnabled: true,
    waterReflectScale: 0.65,
    waterWaveHeight: 1.0,
    waterFlowSpeed: 1.0,
    waterFoam: 1.0,
    textureRes: 1024,
    leafDensity: 1.0,
    clutterDensity: 1.0,
    anisotropy: 8,
    mouseSensitivity: 1.0,
    invertY: false,
    masterVolume: 0.7,
    waterVolume: 0.8,
    footstepVolume: 0.8,
    ambienceVolume: 0.75,
  },
  Medel: {
    renderScale: 0.9,
    fov: 54,
    showFps: true,
    shadowSize: 2048,
    shadowRange: 40,
    shadowSoftness: 1.0,
    exposure: 1.1,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 0.9,
    windowGlow: 1.0,
    lampIntensity: 1.0,
    aoEnabled: true,
    aoStrength: 1.5,
    aoRadius: 1.1,
    aoHalfRes: true,
    ssgiEnabled: false,
    ssgiIntensity: 0.0,
    ssrEnabled: false,
    ssrStrength: 0.0,
    pomEnabled: true,
    pomStrength: 0.65,
    traaEnabled: true,
    bloomStrength: 0.22,
    bloomThreshold: 0.84,
    bloomRadius: 0.4,
    godRaysEnabled: false,
    godRaysStrength: 0.0,
    smaaEnabled: false,
    gradeWarmth: 0.12,
    gradeContrast: 0.07,
    vignette: 0.18,
    filmGrain: 0.0,
    dofEnabled: false,
    dofAperture: 0.00015,
    fogDensity: 0.0042,
    pollenEnabled: true,
    waterReflectScale: 0.5,
    waterWaveHeight: 0.9,
    waterFlowSpeed: 1.0,
    waterFoam: 0.9,
    textureRes: 1024,
    leafDensity: 0.75,
    clutterDensity: 0.8,
    anisotropy: 4,
    mouseSensitivity: 1.0,
    invertY: false,
    masterVolume: 0.7,
    waterVolume: 0.8,
    footstepVolume: 0.8,
    ambienceVolume: 0.75,
  },
  Låg: {
    renderScale: 0.75,
    fov: 54,
    showFps: true,
    shadowSize: 1024,
    shadowRange: 34,
    shadowSoftness: 0.8,
    exposure: 1.1,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 0.95,
    windowGlow: 1.0,
    lampIntensity: 0.9,
    aoEnabled: false,
    aoStrength: 0.0,
    aoRadius: 1.0,
    aoHalfRes: true,
    ssgiEnabled: false,
    ssgiIntensity: 0.0,
    ssrEnabled: false,
    ssrStrength: 0.0,
    pomEnabled: false,
    pomStrength: 0.0,
    traaEnabled: false,
    bloomStrength: 0.18,
    bloomThreshold: 0.85,
    bloomRadius: 0.35,
    godRaysEnabled: false,
    godRaysStrength: 0.0,
    smaaEnabled: false,
    gradeWarmth: 0.1,
    gradeContrast: 0.05,
    vignette: 0.12,
    filmGrain: 0.0,
    dofEnabled: false,
    dofAperture: 0.00012,
    fogDensity: 0.0042,
    pollenEnabled: false,
    waterReflectScale: 0.25,
    waterWaveHeight: 0.8,
    waterFlowSpeed: 1.0,
    waterFoam: 0.7,
    textureRes: 512,
    leafDensity: 0.5,
    clutterDensity: 0.6,
    anisotropy: 2,
    mouseSensitivity: 1.0,
    invertY: false,
    masterVolume: 0.7,
    waterVolume: 0.8,
    footstepVolume: 0.8,
    ambienceVolume: 0.75,
  },
};

export function parseQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const shotRaw = params.get('shot');
  const shot = shotRaw ? Number.parseInt(shotRaw, 10) : null;
  const presetParam = params.get('preset');
  return {
    shot: Number.isFinite(shot) ? shot : null,
    presetParam,
  };
}

function normalizePresetName(raw) {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower === 'ultra') return 'Ultra';
  if (lower === 'high' || lower === 'hög' || lower === 'hog') return 'Hög';
  if (lower === 'medium' || lower === 'medel') return 'Medel';
  if (lower === 'low' || lower === 'låg' || lower === 'lag') return 'Låg';
  return null;
}

export function createSettings() {
  const { shot, presetParam } = parseQueryParams();
  const isShotMode = shot !== null;

  let initialPreset = 'Ultra';
  let saved = null;

  if (!isShotMode) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
    if (saved && saved.preset && PRESETS[saved.preset]) {
      initialPreset = saved.preset;
    }
  } else {
    initialPreset = 'Hög';
  }

  const forcedPreset = normalizePresetName(presetParam);
  if (forcedPreset && PRESETS[forcedPreset]) {
    initialPreset = forcedPreset;
  }

  const state = {
    preset: initialPreset,
    ...PRESETS[initialPreset],
    ...(!isShotMode && !forcedPreset && saved ? saved : {}),
    isShotMode,
    shotIndex: shot,
  };

  const listeners = new Set();

  function notify(key) {
    if (!isShotMode) {
      try {
        const toSave = { ...state };
        delete toSave.isShotMode;
        delete toSave.shotIndex;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
    for (const fn of listeners) {
      fn(state, key);
    }
  }

  function applyPreset(name) {
    if (!PRESETS[name]) return;
    state.preset = name;
    Object.assign(state, PRESETS[name]);
    notify('preset');
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    state,
    notify,
    applyPreset,
    onChange,
  };
}
