// Single source of truth for real-world Uppsala POC coordinate frame (u, v),
// 3-tier topography (Fyrisån/Quays -> S:t Eriks torg/Saluhallen -> Domberget/Domkyrkoplan),
// Kvarnholmen island & Kvarnfallet weir, zones, and colliders.
// 1 unit = 1 meter, +Y up.
// Rotation aligns +v downstream (SE), -v upstream (NW), +u NE (Östra Ågatan), -u SW (Domberget/Domkyrkan).

export const RIVER_ANGLE = 0.72; // ~41.25 deg matching Google Maps NW -> SE Fyrisån course
const COS_A = Math.cos(RIVER_ANGLE);
const SIN_A = Math.sin(RIVER_ANGLE);

export const WATER_UPPER_Y = -1.15;
export const WATER_LOWER_Y = -2.50;
export const WATER_Y = WATER_LOWER_Y; // Backward-compatible reference for downstream water level
export const WEIR_V = 4.0;
export const RIVERBED_Y = -4.2;
export const QUAY_HALF_W = 11.0;
export const QUAY_COPING_W = 0.65;

export const BRIDGE_CENTER_V = 20.0;
export const BRIDGE_HALF_U = 14.5;
export const BRIDGE_HALF_V = 6.5;
export const BRIDGE_PEAK_Y = 1.25;

export const SIDEWALK_Y = 0.14;
export const GUTTER_Y = -0.035;
export const COPING_Y = 0.06;
export const TERRACE_Y = 0.42;
export const DOMBERGET_Y = 8.5;

export const PLAYABLE_HALF = 76.0;
export const PLAYABLE_MIN_U = -114.0;
export const PLAYABLE_MAX_U = 62.0;
export const PLAYABLE_MIN_V = -72.0;
export const PLAYABLE_MAX_V = 70.0;

// Convert local river-aligned (u, v) -> Three.js world (x, z)
// Matches urbanGroup.rotation.y = RIVER_ANGLE
export function toXZ(u, v) {
  return {
    x: u * COS_A + v * SIN_A,
    z: -u * SIN_A + v * COS_A,
  };
}

// Convert Three.js world (x, z) -> local river-aligned (u, v)
export function toUV(x, z) {
  return {
    u: x * COS_A - z * SIN_A,
    v: x * SIN_A + z * COS_A,
  };
}

function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function smoothRamp(x, edge0, edge1) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Bridge deck centerline height profile in U space
export function bridgeHeight(u) {
  const t = Math.min(1, Math.abs(u) / BRIDGE_HALF_U);
  return 0.12 + (BRIDGE_PEAK_Y - 0.12) * Math.pow(Math.cos(t * Math.PI * 0.5), 1.3);
}

// Kvarnholmen Island (Upplandsmuseet / Akademikvarnen) & Western Millrace
export const KVARNHOLMEN_BOX = {
  minU: -15.5,
  maxU: -4.5,
  minV: -20.0,
  maxV: 4.5,
  y: 0.35,
};

export const MILLRACE_BOX = {
  minU: -20.5,
  maxU: -15.5,
  minV: -22.5,
  maxV: 12.5,
};

export const FOOTBRIDGE_N = {
  minU: -21.0,
  maxU: -15.0,
  minV: -14.5,
  maxV: -11.5,
  y: 0.48,
};

export const FOOTBRIDGE_S = {
  minU: -21.0,
  maxU: -15.0,
  minV: -1.5,
  maxV: 1.5,
  y: 0.48,
};

// East Quay Granite Staircase (Östra Ågatan landing down toward upper Fyrisån)
export const EAST_STAIR = {
  minU: 11.0,
  maxU: 13.8,
  topV: -7.5,
  bottomV: -12.2,
  landingMinV: -15.5,
  landingY: -0.88,
};

// Uppsala Saluhall ("Köttbasilikan") on the West bank at S:t Eriks torg & Vattugränd
export const SALUHALL_BOX = {
  minU: -38.0,
  maxU: -17.0,
  minV: -45.0,
  maxV: -27.0,
  floorY: 3.05,
};

export const SALUHALL_APSE = {
  centerU: -17.0,
  centerV: -36.0,
  radius: 5.2,
};

// Riverside quay terrace (Åkanten) along Fyrisån east of Saluhallen
export const SALUHALL_TERRACE = {
  minU: -16.8,
  maxU: -11.2,
  minV: -45.5,
  maxV: -26.5,
  y: TERRACE_Y,
};

// Walkable Gillbergska genomfarten & Valvgatan corridors for collision/terrain sync
export const GILLBERGSKA_BOX = {
  minU: -33.0,
  maxU: -17.5,
  minV: 2.5,
  maxV: 13.5,
  tunnelMinU: -27.5,
  tunnelMaxU: -21.5,
};

export const SKYTTEANUM_BOX = {
  minU: -50.5,
  maxU: -40.5,
  minV: 31.0,
  maxV: 53.5,
  tunnelMinV: 36.5,
  tunnelMaxV: 41.8,
};

// East bank flat sidewalks (Y = SIDEWALK_Y)
export const SIDEWALK_ZONES = [
  { minU: 21.5, maxU: 58.0, minV: -34.0, maxV: 13.5 }, // Centralbadet & Kloster block
  { minU: 21.5, maxU: 60.0, minV: 25.0, maxV: 56.0 }, // BASTA & S:t Persgatan SE block
  { minU: 11.6, maxU: 21.5, minV: 25.0, maxV: 68.0 }, // Östra Ågatan south promenade border
];

// Deterministic 3-tier terrain surface for the West Bank (u <= -11.0)
// Tier 1: River quays / Fyristorg / Kvarnparken (0.22..1.05 m)
// Tier 2: S:t Eriks torg & Saluhallen street front (+3.00 m), sloping down via Vattugränd & Gillbergska
// Tier 3: Domberget / Domkyrkoplan / Riddartorget (+8.50 m), climbed via Valvgatan (Skytteanum) or Domkyrkotrappan
export function westLandHeightUV(u, v) {
  // Smooth NE-to-SW mid-terrace rise (Vattugränd, Kvarnparken, Saluhallen frontage -> S:t Eriks torg)
  const midFactorU = smoothRamp(-u, 18.8, 37.5);
  // Slopes smoothly down SE along Gillbergska genomfarten (v = 0..+17.5) to Dombron/Fyristorg
  const midFactorV = 1.0 - smoothRamp(v, 0.0, 17.5);
  // Gentle SW tilt across Fyristorg & Skytteanska trädgården toward base of Valvgatan
  const fyrisRise = smoothRamp(-u, 14.0, 35.0) * 0.85;
  const midY = 0.22 + 2.78 * (midFactorU * midFactorV) + fyrisRise * (1.0 - midFactorV);

  // High Ridge Plateau (Domberget / Domkyrkoplan) south of Konsistoriehuset & west of u = -40..48
  const ridgeNorthBlend = smoothRamp(v, -21.0, -13.0);
  const escBlend = smoothRamp(-u, 40.5, 48.0);

  // Corridor 1: Valvgatan road climbing smoothly from Fyristorg through Skytteanum arch (v in [34, 44])
  const valvMask = smoothRamp(v, 31.0, 35.5) * (1.0 - smoothRamp(v, 42.5, 47.0));
  const valvRamp = smoothRamp(-u, 33.5, 54.0);

  // Corridor 2: Domkyrkotrappan stone staircase climbing from S:t Eriks torg to Domkyrkoplan (v in [-12, -5])
  const stairMask = smoothRamp(v, -13.5, -10.5) * (1.0 - smoothRamp(v, -6.0, -3.5));
  const stairRamp = smoothRamp(-u, 38.0, 48.5);

  const edgeBlend = Math.max(escBlend * (1.0 - valvMask * 0.99) * (1.0 - stairMask * 0.99), valvRamp * valvMask, stairRamp * stairMask);
  const ridgeBlend = ridgeNorthBlend * clamp01(edgeBlend);

  return midY + (DOMBERGET_Y - midY) * ridgeBlend;
}

// Two-tier Fyrisån water elevation separated by Kvarnfallet weir at v = WEIR_V
export function waterSurfaceYAtUV(_u, v) {
  if (v <= WEIR_V - 0.5) return WATER_UPPER_Y;
  if (v >= WEIR_V + 3.0) return WATER_LOWER_Y;
  const t = clamp01((v - (WEIR_V - 0.5)) / 3.5);
  return WATER_UPPER_Y + (WATER_LOWER_Y - WATER_UPPER_Y) * t;
}

// Building footprints mapped to real Uppsala Google Maps POC layout
export const BUILDING_FOOTPRINTS = [
  // 0: Hero - Uppsala Saluhall (West bank at S:t Eriks torg & Vattugränd)
  {
    id: 'saluhall',
    minU: SALUHALL_BOX.minU,
    maxU: SALUHALL_BOX.maxU,
    minV: SALUHALL_BOX.minV,
    maxV: SALUHALL_BOX.maxV,
    floors: 2,
    height: 11.8,
    style: 'saluhall',
  },
  // 1: Upplandsmuseet (Akademikvarnen on Kvarnholmen island!)
  {
    id: 'upplandsmuseet',
    minU: -14.8,
    maxU: -5.5,
    minV: -17.0,
    maxV: 0.5,
    floors: 4,
    floorH: 3.15,
    material: 'plasterCream',
    sign: 'UPPLANDSMUSEET',
    faceDir: '-u',
    style: 'mill',
    baseY: KVARNHOLMEN_BOX.y,
  },
  // 2: Gillbergska huset (spanning walkable Gillbergska genomfarten archway)
  {
    id: 'gillbergska',
    minU: GILLBERGSKA_BOX.minU,
    maxU: GILLBERGSKA_BOX.maxU,
    minV: GILLBERGSKA_BOX.minV,
    maxV: GILLBERGSKA_BOX.maxV,
    floors: 3,
    floorH: 3.3,
    material: 'plasterPaleYellow',
    sign: 'GILLBERGSKA',
    faceDir: '+v',
    style: 'archBlock',
    tunnelAxis: 'v',
    tunnelMin: GILLBERGSKA_BOX.tunnelMinU,
    tunnelMax: GILLBERGSKA_BOX.tunnelMaxU,
    tunnelH: 4.5,
  },
  // 3: Skytteanum (spanning walkable Valvgatan vaulted street archway)
  {
    id: 'skytteanum',
    minU: SKYTTEANUM_BOX.minU,
    maxU: SKYTTEANUM_BOX.maxU,
    minV: SKYTTEANUM_BOX.minV,
    maxV: SKYTTEANUM_BOX.maxV,
    floors: 3,
    floorH: 3.4,
    material: 'plasterCream',
    sign: 'SKYTTEANUM',
    faceDir: '+u',
    style: 'archBlock',
    tunnelAxis: 'u',
    tunnelMin: SKYTTEANUM_BOX.tunnelMinV,
    tunnelMax: SKYTTEANUM_BOX.tunnelMaxV,
    tunnelH: 5.2,
  },
  // 4: East Bank — BASTA corner at Östra Ågatan / S:t Persgatan (SE of Dombron)
  {
    id: 'basta_corner',
    minU: 23.0,
    maxU: 46.0,
    minV: 26.5,
    maxV: 48.5,
    floors: 4,
    floorH: 3.35,
    material: 'plasterTerracotta',
    sign: 'BASTA',
    awningColor: 0x3b4852,
    faceDir: '-u',
  },
  // 5: East Bank — Centralbadet along Östra Ågatan (opposite Upplandsmuseet / Kvarnfallet)
  {
    id: 'centralbadet',
    minU: 24.0,
    maxU: 52.0,
    minV: -21.0,
    maxV: 11.0,
    floors: 3,
    floorH: 3.6,
    material: 'plasterPaleYellow',
    sign: 'CENTRALBADET',
    awningColor: 0x2b455e,
    faceDir: '-u',
  },
  // 6: East Bank — SE block towards Drottninggatan
  {
    id: 'se_drottninggatan',
    minU: 22.5,
    maxU: 49.0,
    minV: 50.5,
    maxV: 69.0,
    floors: 3,
    floorH: 3.4,
    material: 'brickRed',
    sign: 'ANTIKVARIAT',
    awningColor: 0x2c4b3c,
    faceDir: '-u',
  },
  // 7: East Bank — Klosterparken North block
  {
    id: 'kloster_north',
    minU: 34.0,
    maxU: 60.0,
    minV: -54.0,
    maxV: -30.0,
    floors: 4,
    floorH: 3.3,
    material: 'plasterOchre',
    sign: null,
    faceDir: '-u',
  },
  // 8: West Bank — Fyristorg East Hillside Row (between Gillbergska & Skytteanum)
  {
    id: 'fyristorg_hillside',
    minU: -40.0,
    maxU: -33.2,
    minV: 16.0,
    maxV: 30.2,
    floors: 3,
    floorH: 3.25,
    material: 'plasterOchre',
    sign: 'APOTEKET',
    awningColor: 0x2c4b3c,
    faceDir: '+u',
  },
  // 9: West Bank — Fyristorg South shopfront corner (facing Fyristorg & Dombron)
  {
    id: 'fyristorg_south',
    minU: -31.5,
    maxU: -14.5,
    minV: 49.0,
    maxV: 66.5,
    floors: 4,
    floorH: 3.35,
    material: 'plasterTerracotta',
    sign: 'KONDITORI',
    awningColor: 0x8f342c,
    faceDir: '-v',
  },
  // 10: Domberget — Konsistoriehuset along North edge of Domkyrkoplan (beside Domkyrkotrappan)
  {
    id: 'konsistoriehuset',
    minU: -86.0,
    maxU: -50.5,
    minV: -16.5,
    maxV: -7.5,
    floors: 2,
    floorH: 3.55,
    material: 'plasterPaleYellow',
    sign: 'DOMKAPITLET',
    faceDir: '+v',
    baseY: DOMBERGET_Y,
  },
  // 11: West S:t Eriks torg block (facing Saluhallen across the square)
  {
    id: 'st_eriks_west',
    minU: -78.0,
    maxU: -59.5,
    minV: -56.0,
    maxV: -26.0,
    floors: 3,
    floorH: 3.4,
    material: 'plasterTerracotta',
    sign: 'BOKHANDEL',
    awningColor: 0x38465a,
    faceDir: '+u',
    baseY: 3.0,
  },
  // 12: North Vattugränd / S:t Olofsgatan block (north of Saluhallen & Vattugränd)
  {
    id: 'vattugrand_north',
    minU: -46.0,
    maxU: -22.0,
    minV: -70.0,
    maxV: -54.0,
    floors: 3,
    floorH: 3.35,
    material: 'plasterCream',
    sign: null,
    faceDir: '+v',
  },
  // 13: Gustavianum (West side of Domkyrkoplan plateau, topped with anatomical cupola dome!)
  {
    id: 'gustavianum',
    minU: -120.0,
    maxU: -104.0,
    minV: -18.0,
    maxV: 2.0,
    floors: 3,
    floorH: 3.6,
    material: 'plasterOchre',
    sign: 'GUSTAVIANUM',
    faceDir: '+u',
    style: 'gustavianum',
    baseY: DOMBERGET_Y,
  },
];

// Uppsala Domkyrka perched on top of Domberget (+8.50 m Domkyrkoplan), oriented true West-to-East!
export const CATHEDRAL_POS_UV = { u: -88.0, v: 8.5, y: DOMBERGET_Y };

// Colliders in UV space: { minU, maxU, minV, maxV, maxY, minY, label }
export const uvColliders = [];

export function initColliders() {
  uvColliders.length = 0;

  for (const b of BUILDING_FOOTPRINTS) {
    if (b.id === 'saluhall') {
      // North (Vattugränd), South (Kvarnparken), and East (river apse) walls;
      // Leave central SW portal on S:t Eriks torg (u = -38, v in [-38.2, -33.8]) walkable!
      uvColliders.push(
        { minU: b.minU - 0.15, maxU: b.maxU + 0.15, minV: b.minV - 0.15, maxV: b.minV + 0.45, minY: -2, maxY: 30, label: 'saluhall_nw' },
        { minU: b.minU - 0.15, maxU: b.maxU + 0.15, minV: b.maxV - 0.45, maxV: b.maxV + 0.15, minY: -2, maxY: 30, label: 'saluhall_se' },
        { minU: b.maxU - 0.45, maxU: b.maxU + 4.8, minV: b.minV - 0.15, maxV: b.maxV + 0.15, minY: -2, maxY: 30, label: 'saluhall_apse_e' },
        // SW gable piers leaving central portal [-38.2, -33.8] wide open
        { minU: b.minU - 0.15, maxU: b.minU + 0.45, minV: b.minV - 0.15, maxV: -38.25, minY: -2, maxY: 30, label: 'saluhall_sw_l' },
        { minU: b.minU - 0.15, maxU: b.minU + 0.45, minV: -33.75, maxV: b.maxV + 0.15, minY: -2, maxY: 30, label: 'saluhall_sw_r' },
        // Interior North & South stall rows keeping central aisle (v in [-38.6, -33.4]) open
        { minU: b.minU + 1.8, maxU: b.maxU - 0.6, minV: b.minV + 0.4, maxV: -38.7, minY: 0, maxY: 10, label: 'saluhall_stalls_n' },
        { minU: b.minU + 1.8, maxU: b.maxU - 0.6, minV: -33.3, maxV: b.maxV - 0.4, minY: 0, maxY: 10, label: 'saluhall_stalls_s' }
      );
      continue;
    }

    if (b.id === 'gillbergska') {
      // Split around walkable Gillbergska genomfarten tunnel (u in [-27.5, -21.5])!
      uvColliders.push(
        { minU: b.minU - 0.15, maxU: b.tunnelMin + 0.05, minV: b.minV - 0.15, maxV: b.maxV + 0.15, minY: -2, maxY: 30, label: 'gillbergska_sw' },
        { minU: b.tunnelMax - 0.05, maxU: b.maxU + 0.15, minV: b.minV - 0.15, maxV: b.maxV + 0.15, minY: -2, maxY: 30, label: 'gillbergska_ne' }
      );
      continue;
    }

    if (b.id === 'skytteanum') {
      // Split around walkable Valvgatan vaulted arch (v in [36.5, 41.8])!
      uvColliders.push(
        { minU: b.minU - 0.15, maxU: b.maxU + 0.15, minV: b.minV - 0.15, maxV: b.tunnelMin + 0.05, minY: -2, maxY: 30, label: 'skytteanum_nw' },
        { minU: b.minU - 0.15, maxU: b.maxU + 0.15, minV: b.tunnelMax - 0.05, maxV: b.maxV + 0.15, minY: -2, maxY: 30, label: 'skytteanum_se' }
      );
      continue;
    }

    uvColliders.push({
      minU: b.minU - 0.15,
      maxU: b.maxU + 0.15,
      minV: b.minV - 0.15,
      maxV: b.maxV + 0.15,
      minY: -2,
      maxY: 40,
      label: b.id,
    });
  }

  // Dombron stone balustrades centered at BRIDGE_CENTER_V = 20.0
  uvColliders.push(
    {
      minU: -BRIDGE_HALF_U,
      maxU: BRIDGE_HALF_U,
      minV: BRIDGE_CENTER_V - 6.55,
      maxV: BRIDGE_CENTER_V - 5.85,
      minY: -2,
      maxY: 3.5,
      label: 'bridge_rail_n',
    },
    {
      minU: -BRIDGE_HALF_U,
      maxU: BRIDGE_HALF_U,
      minV: BRIDGE_CENTER_V + 5.85,
      maxV: BRIDGE_CENTER_V + 6.55,
      minY: -2,
      maxY: 3.5,
      label: 'bridge_rail_s',
    }
  );

  // East quay iron railing (broken at Dombron [13.5, 26.5] and East stair [-15.5, -7.5])
  uvColliders.push(
    { minU: 10.95, maxU: 11.45, minV: -74, maxV: -15.5, minY: -3, maxY: 2.2, label: 'east_rail_n1' },
    { minU: 10.95, maxU: 11.45, minV: -7.5, maxV: 13.5, minY: -3, maxY: 2.2, label: 'east_rail_n2' },
    { minU: 10.95, maxU: 11.45, minV: 26.5, maxV: 74, minY: -3, maxY: 2.2, label: 'east_rail_s' },
    { minU: 10.95, maxU: 13.9, minV: -15.8, maxV: -15.4, minY: -3, maxY: 2.2, label: 'east_stair_end' },
    { minU: 13.7, maxU: 14.0, minV: -15.6, maxV: -7.5, minY: -3, maxY: 2.2, label: 'east_stair_side' },
    { minU: 10.8, maxU: 11.2, minV: -15.6, maxV: -7.5, minY: -3, maxY: 2.2, label: 'east_landing_guard' }
  );

  // West quay & Kvarnparken railing (broken at Dombron [13.5, 26.5])
  uvColliders.push(
    { minU: -11.45, maxU: -10.95, minV: -74, maxV: -22.5, minY: -3, maxY: 2.2, label: 'west_rail_n' },
    { minU: -11.45, maxU: -10.95, minV: 4.5, maxV: 13.5, minY: -3, maxY: 2.2, label: 'west_rail_s1' },
    { minU: -11.45, maxU: -10.95, minV: 26.5, maxV: 74, minY: -3, maxY: 2.2, label: 'west_rail_s2' }
  );

  // Western millrace railings along Kvarnparken (leaving FOOTBRIDGE_N & FOOTBRIDGE_S open!)
  uvColliders.push(
    { minU: -20.85, maxU: -20.35, minV: -22.5, maxV: FOOTBRIDGE_N.minV, minY: -3, maxY: 2.5, label: 'millrace_w1' },
    { minU: -20.85, maxU: -20.35, minV: FOOTBRIDGE_N.maxV, maxV: FOOTBRIDGE_S.minV, minY: -3, maxY: 2.5, label: 'millrace_w2' },
    { minU: -20.85, maxU: -20.35, minV: FOOTBRIDGE_S.maxV, maxV: 8.0, minY: -3, maxY: 2.5, label: 'millrace_w3' }
  );

  // Guard rails along Domberget retaining wall crest (leaving Domkyrkotrappan & Valvgatan open!)
  uvColliders.push(
    { minU: -48.2, maxU: -47.4, minV: 16.0, maxV: 35.8, minY: DOMBERGET_Y - 2.0, maxY: DOMBERGET_Y + 2.5, label: 'domberget_guard_e' },
    { minU: -48.2, maxU: -47.4, minV: 42.5, maxV: 62.0, minY: DOMBERGET_Y - 2.0, maxY: DOMBERGET_Y + 2.5, label: 'domberget_guard_se' }
  );
}

initColliders();

export function addUVCollider(box) {
  uvColliders.push(box);
}

export function groundHeightUV(u, v) {
  // 1. Dombron deck & bridge sidewalks centered at BRIDGE_CENTER_V
  const dvBridge = Math.abs(v - BRIDGE_CENTER_V);
  if (Math.abs(u) <= BRIDGE_HALF_U && dvBridge <= BRIDGE_HALF_V) {
    const base = bridgeHeight(u);
    if (dvBridge >= 4.4 && dvBridge <= 6.2) {
      return base + 0.14;
    }
    return base;
  }

  // 2. Walkable footbridges crossing western millrace to Kvarnholmen
  if (
    (u >= FOOTBRIDGE_N.minU && u <= FOOTBRIDGE_N.maxU && v >= FOOTBRIDGE_N.minV && v <= FOOTBRIDGE_N.maxV) ||
    (u >= FOOTBRIDGE_S.minU && u <= FOOTBRIDGE_S.maxU && v >= FOOTBRIDGE_S.minV && v <= FOOTBRIDGE_S.maxV)
  ) {
    return FOOTBRIDGE_N.y;
  }

  // 3. Kvarnholmen island
  if (
    u >= KVARNHOLMEN_BOX.minU &&
    u <= KVARNHOLMEN_BOX.maxU &&
    v >= KVARNHOLMEN_BOX.minV &&
    v <= KVARNHOLMEN_BOX.maxV
  ) {
    return KVARNHOLMEN_BOX.y;
  }

  // 4. East quay stair recess
  if (u >= EAST_STAIR.minU && u <= EAST_STAIR.maxU && v >= EAST_STAIR.landingMinV && v <= EAST_STAIR.topV) {
    if (v <= EAST_STAIR.bottomV) {
      return EAST_STAIR.landingY;
    }
    const t = (EAST_STAIR.topV - v) / (EAST_STAIR.topV - EAST_STAIR.bottomV);
    return t * EAST_STAIR.landingY;
  }

  // 5. Open Fyrisån river channel & western millrace
  if (Math.abs(u) < QUAY_HALF_W) {
    return waterSurfaceYAtUV(u, v);
  }
  if (u >= MILLRACE_BOX.minU && u <= MILLRACE_BOX.maxU && v >= MILLRACE_BOX.minV && v <= MILLRACE_BOX.maxV) {
    return waterSurfaceYAtUV(u, v);
  }
  // Open basin south of Kvarnholmen between u=-15.5 and u=-11.0 (v in [4.5, 13.5])
  if (u >= -15.5 && u <= -11.0 && v >= KVARNHOLMEN_BOX.maxV && v <= 13.5) {
    return waterSurfaceYAtUV(u, v);
  }

  // 6. Uppsala Saluhall elevated hall floor & semicircular river apse interior
  const inSaluhallMain =
    u >= SALUHALL_BOX.minU && u <= SALUHALL_BOX.maxU && v >= SALUHALL_BOX.minV && v <= SALUHALL_BOX.maxV;
  const distApse = Math.hypot(u - SALUHALL_APSE.centerU, v - SALUHALL_APSE.centerV);
  if (inSaluhallMain || (u >= SALUHALL_APSE.centerU && distApse <= SALUHALL_APSE.radius)) {
    return SALUHALL_BOX.floorY;
  }

  // 7. Saluhallen riverside lower terrace (Åkanten)
  if (
    u >= SALUHALL_TERRACE.minU &&
    u <= SALUHALL_TERRACE.maxU &&
    v >= SALUHALL_TERRACE.minV &&
    v <= SALUHALL_TERRACE.maxV
  ) {
    return SALUHALL_TERRACE.y;
  }

  // 8. West Bank continuous 3-tier Uppsala topography
  if (u <= -QUAY_HALF_W) {
    return westLandHeightUV(u, v);
  }

  // 9. East Bank quay coping, sidewalks & Östra Ågatan / Gotlandsparken
  if (u >= QUAY_HALF_W && u <= QUAY_HALF_W + QUAY_COPING_W) {
    return COPING_Y;
  }

  for (const sz of SIDEWALK_ZONES) {
    if (u >= sz.minU && u <= sz.maxU && v >= sz.minV && v <= sz.maxV) {
      return SIDEWALK_Y;
    }
  }

  return 0.0;
}

export function groundHeight(x, z) {
  const { u, v } = toUV(x, z);
  return groundHeightUV(u, v);
}

export function surfaceTypeUV(u, v) {
  if (Math.abs(u) <= BRIDGE_HALF_U && Math.abs(v - BRIDGE_CENTER_V) <= BRIDGE_HALF_V) return 'bridge';
  if (
    (u >= FOOTBRIDGE_N.minU && u <= FOOTBRIDGE_N.maxU && v >= FOOTBRIDGE_N.minV && v <= FOOTBRIDGE_N.maxV) ||
    (u >= FOOTBRIDGE_S.minU && u <= FOOTBRIDGE_S.maxU && v >= FOOTBRIDGE_S.minV && v <= FOOTBRIDGE_S.maxV)
  ) {
    return 'wood';
  }
  if (u >= SALUHALL_BOX.minU && u <= SALUHALL_BOX.maxU && v >= SALUHALL_BOX.minV && v <= SALUHALL_BOX.maxV) {
    return 'granite';
  }
  if (Math.abs(u) <= QUAY_HALF_W + 3.0) return 'granite';
  return 'cobble';
}

export function distanceToRiverEdge(x, z) {
  const { u } = toUV(x, z);
  return Math.max(0, Math.abs(u) - QUAY_HALF_W);
}

export function zoneNameAt(x, z) {
  const { u, v } = toUV(x, z);
  if (Math.abs(u) <= BRIDGE_HALF_U && Math.abs(v - BRIDGE_CENTER_V) <= BRIDGE_HALF_V) return 'Dombron';
  if (u >= -15.5 && u <= -4.5 && v >= -20.5 && v <= 5.0) return 'Kvarnholmen · Upplandsmuseet';
  if (Math.abs(u) <= 18 && v >= 0 && v <= 10.5) return 'Kvarnfallet';
  if (
    u >= SALUHALL_BOX.minU &&
    u <= SALUHALL_BOX.maxU &&
    v >= SALUHALL_BOX.minV &&
    v <= SALUHALL_BOX.maxV
  ) {
    return 'Inne i Uppsala Saluhall';
  }
  if (
    u >= GILLBERGSKA_BOX.minU &&
    u <= GILLBERGSKA_BOX.maxU &&
    v >= GILLBERGSKA_BOX.minV - 2.0 &&
    v <= GILLBERGSKA_BOX.maxV + 2.0
  ) {
    return 'Gillbergska genomfarten';
  }
  if (u >= -54 && u <= -35 && v >= 33 && v <= 46) return 'Valvgatan · Skytteanum';
  if (u >= -46 && u <= -12 && v >= 47 && v <= 72) return 'Skytteanska trädgården';
  if (u >= -42 && u <= -11 && v >= 26 && v <= 49) return 'Fyristorg';
  if (u >= -42 && u <= -11 && v >= -53 && v <= -45) return 'Vattugränd';
  if (u >= -58 && u <= -36 && v >= -48 && v <= -4) return 'S:t Eriks torg';
  if (u < -47 && v >= -22 && v <= 46) return 'Domkyrkoplan · Uppsala domkyrka';
  if (u >= 11 && u <= 32 && v < -22) return 'Gotlandsparken · Östra Ågatan';
  if (u >= 11 && v >= 14 && v <= 30) return 'S:t Persgatan · Östra Ågatan';
  if (u >= 11) return 'Östra Ågatan';
  return 'Kvarnparken';
}

export function resolvePlayerCollisionUV(u, v, y, radius = 0.36) {
  let outU = Math.max(PLAYABLE_MIN_U, Math.min(PLAYABLE_MAX_U, u));
  let outV = Math.max(PLAYABLE_MIN_V, Math.min(PLAYABLE_MAX_V, v));

  const onBridge = Math.abs(outV - BRIDGE_CENTER_V) <= BRIDGE_HALF_V - 0.5;
  const onKvarnholmen =
    outU >= KVARNHOLMEN_BOX.minU + radius &&
    outU <= KVARNHOLMEN_BOX.maxU - radius &&
    outV >= KVARNHOLMEN_BOX.minV + radius &&
    outV <= KVARNHOLMEN_BOX.maxV - radius;
  const onFootbridgeN =
    outU >= FOOTBRIDGE_N.minU - 0.5 &&
    outU <= FOOTBRIDGE_N.maxU + 0.5 &&
    outV >= FOOTBRIDGE_N.minV + radius &&
    outV <= FOOTBRIDGE_N.maxV - radius;
  const onFootbridgeS =
    outU >= FOOTBRIDGE_S.minU - 0.5 &&
    outU <= FOOTBRIDGE_S.maxU + 0.5 &&
    outV >= FOOTBRIDGE_S.minV + radius &&
    outV <= FOOTBRIDGE_S.maxV - radius;
  const inEastStair = outU >= EAST_STAIR.minU && outV >= EAST_STAIR.landingMinV && outV <= EAST_STAIR.topV;

  // Keep player safely on Kvarnholmen quay deck & out of open river channels
  if (!onBridge && !inEastStair) {
    if (outU >= 0 && outU < QUAY_HALF_W + radius) {
      outU = QUAY_HALF_W + radius;
    } else if (outU < 0) {
      if (onKvarnholmen || (outU > -15.5 && outV >= KVARNHOLMEN_BOX.minV && outV <= KVARNHOLMEN_BOX.maxV)) {
        // Inside Kvarnholmen zone: keep off East drop & North/South river ends
        if (outU > KVARNHOLMEN_BOX.maxU - radius) outU = KVARNHOLMEN_BOX.maxU - radius;
        if (outV < KVARNHOLMEN_BOX.minV + radius) outV = KVARNHOLMEN_BOX.minV + radius;
        if (outV > KVARNHOLMEN_BOX.maxV - radius) outV = KVARNHOLMEN_BOX.maxV - radius;
      } else if (outU > -(QUAY_HALF_W + radius)) {
        outU = -(QUAY_HALF_W + radius);
      }
    }
  }

  // Keep player out of western millrace unless crossing Footbridge N/S
  if (!onFootbridgeN && !onFootbridgeS) {
    if (outV >= MILLRACE_BOX.minV && outV <= MILLRACE_BOX.maxV) {
      if (outU > MILLRACE_BOX.minU - radius && outU < MILLRACE_BOX.maxU + radius) {
        outU = outU > -18.0 ? MILLRACE_BOX.maxU + radius : MILLRACE_BOX.minU - radius;
      }
    }
  }

  // Axis-aligned UV colliders (buildings, arch portals, railings, retaining wall guards)
  for (const box of uvColliders) {
    if (y >= box.maxY || y + 1.75 <= box.minY) continue;
    const minU = box.minU - radius;
    const maxU = box.maxU + radius;
    const minV = box.minV - radius;
    const maxV = box.maxV + radius;
    if (outU > minU && outU < maxU && outV > minV && outV < maxV) {
      const dLeft = outU - minU;
      const dRight = maxU - outU;
      const dTop = outV - minV;
      const dBot = maxV - outV;
      const m = Math.min(dLeft, dRight, dTop, dBot);
      if (m === dLeft) outU = minU;
      else if (m === dRight) outU = maxU;
      else if (m === dTop) outV = minV;
      else outV = maxV;
    }
  }

  // Cathedral outer collision box on Domberget (transformed into Cathedral East-West local axes)
  if (y > 6.5) {
    const du = outU - CATHEDRAL_POS_UV.u;
    const dv = outV - CATHEDRAL_POS_UV.v;
    const px = du * COS_A + dv * SIN_A;
    const pz = -du * SIN_A + dv * COS_A;
    const minX = -17.0 - radius;
    const maxX = 46.5 + radius;
    const minZ = -17.5 - radius;
    const maxZ = 17.5 + radius;
    if (px > minX && px < maxX && pz > minZ && pz < maxZ) {
      const dL = px - minX;
      const dR = maxX - px;
      const dT = pz - minZ;
      const dB = maxZ - pz;
      const m = Math.min(dL, dR, dT, dB);
      let npx = px;
      let npz = pz;
      if (m === dL) npx = minX;
      else if (m === dR) npx = maxX;
      else if (m === dT) npz = minZ;
      else npz = maxZ;
      outU = CATHEDRAL_POS_UV.u + npx * COS_A - npz * SIN_A;
      outV = CATHEDRAL_POS_UV.v + npx * SIN_A + npz * COS_A;
    }
  }

  return { u: outU, v: outV };
}
