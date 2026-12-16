// Reactive sketch, atmosphere, audio, and controls settings with Swedish presets

const STORAGE_KEY = 'uppsala3d.settings.cartoon_sketch.v3';

export const PRESETS = {
  Ultra: {
    renderScale: Math.min(window.devicePixelRatio || 1, 1.5),
    fov: 52,
    showFps: true,
    shadowSize: 4096,
    shadowRange: 55,
    shadowSoftness: 1.0,
    exposure: 1.22,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 1.2,
    windowGlow: 1.0,
    lampIntensity: 1.0,
    aoEnabled: true,
    aoStrength: 1.35,
    aoRadius: 1.25,
    aoHalfRes: false,
    lineStrength: 1.15,
    boilEnabled: true,
    boilFps: 6,
    boilAmplitude: 2.1,
    hatchDensity: 1.0,
    hatchStrength: 1.0,
    paperGrain: 0.24,
    distanceFade: 0.9,
    dofEnabled: true,
    dofAperture: 0.00018,
    fogDensity: 0.0032,
    pollenEnabled: true,
    adaptiveResolution: true,
    fpsCap: 60,
    waterWaveHeight: 1.0,
    waterFlowSpeed: 1.0,
    waterFoam: 1.0,
    textureRes: 1024,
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
    shadowRange: 46,
    shadowSoftness: 1.0,
    exposure: 1.22,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 1.2,
    windowGlow: 1.0,
    lampIntensity: 1.0,
    aoEnabled: true,
    aoStrength: 1.35,
    aoRadius: 1.2,
    aoHalfRes: true,
    lineStrength: 1.15,
    boilEnabled: true,
    boilFps: 6,
    boilAmplitude: 2.1,
    hatchDensity: 1.0,
    hatchStrength: 1.0,
    paperGrain: 0.24,
    distanceFade: 0.9,
    dofEnabled: true,
    dofAperture: 0.00016,
    fogDensity: 0.0032,
    pollenEnabled: true,
    adaptiveResolution: true,
    fpsCap: 60,
    waterWaveHeight: 1.0,
    waterFlowSpeed: 1.0,
    waterFoam: 1.0,
    textureRes: 512,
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
    renderScale: 0.85,
    fov: 54,
    showFps: true,
    shadowSize: 2048,
    shadowRange: 40,
    shadowSoftness: 1.0,
    exposure: 1.2,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 1.2,
    windowGlow: 1.0,
    lampIntensity: 1.0,
    aoEnabled: true,
    aoStrength: 1.25,
    aoRadius: 1.1,
    aoHalfRes: true,
    lineStrength: 1.1,
    boilEnabled: true,
    boilFps: 6,
    boilAmplitude: 2.0,
    hatchDensity: 1.0,
    hatchStrength: 1.0,
    paperGrain: 0.24,
    distanceFade: 0.9,
    dofEnabled: false,
    dofAperture: 0.00015,
    fogDensity: 0.0034,
    pollenEnabled: true,
    adaptiveResolution: true,
    fpsCap: 60,
    waterWaveHeight: 0.9,
    waterFlowSpeed: 1.0,
    waterFoam: 0.9,
    textureRes: 512,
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
    renderScale: 0.7,
    fov: 54,
    showFps: true,
    shadowSize: 1024,
    shadowRange: 32,
    shadowSoftness: 0.8,
    exposure: 1.2,
    sunElevation: 5.5,
    sunAzimuth: 312,
    hemiIntensity: 1.22,
    windowGlow: 1.0,
    lampIntensity: 0.9,
    aoEnabled: false,
    aoStrength: 0.0,
    aoRadius: 1.0,
    aoHalfRes: true,
    lineStrength: 1.05,
    boilEnabled: true,
    boilFps: 6,
    boilAmplitude: 1.8,
    hatchDensity: 1.0,
    hatchStrength: 0.95,
    paperGrain: 0.2,
    distanceFade: 0.9,
    dofEnabled: false,
    dofAperture: 0.00012,
    fogDensity: 0.0036,
    pollenEnabled: false,
    adaptiveResolution: true,
    fpsCap: 60,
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

  let initialPreset = 'Hög';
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
