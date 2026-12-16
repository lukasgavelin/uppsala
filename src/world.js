// Single source of truth for Uppsala urban coordinate frame (u, v), elevations, zones, and colliders.
// 1 unit = 1 meter, +Y up. Playable area approx [-70, 70] m.
// (u, v) frame is rotated by RIVER_ANGLE around +Y so Fyrisån runs gently NNW -> SSE.

export const RIVER_ANGLE = 0.14; // ~8 deg diagonal
const COS_A = Math.cos(RIVER_ANGLE);
const SIN_A = Math.sin(RIVER_ANGLE);

export const WATER_Y = -2.4;
export const RIVERBED_Y = -4.2;
export const QUAY_HALF_W = 11.0;
export const QUAY_COPING_W = 0.65;

export const BRIDGE_HALF_U = 14.5;
export const BRIDGE_HALF_V = 6.5;
export const BRIDGE_PEAK_Y = 1.15;

export const SIDEWALK_Y = 0.14;
export const GUTTER_Y = -0.035;
export const COPING_Y = 0.06;
export const TERRACE_Y = 0.22;

export const PLAYABLE_HALF = 68.0;

// Convert local river-aligned (u, v) -> Three.js world (x, z)
// Matches Group.rotation.y = RIVER_ANGLE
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

// Bridge deck centerline height profile in UV space
export function bridgeHeight(u) {
  const t = Math.min(1, Math.abs(u) / BRIDGE_HALF_U);
  return BRIDGE_PEAK_Y * Math.pow(Math.cos(t * Math.PI * 0.5), 1.35);
}

// Stair recesses
export const EAST_STAIR = {
  minU: 11.0,
  maxU: 13.8,
  topV: -14.5,
  bottomV: -19.5,
  landingMinV: -23.0,
  landingY: -2.05,
};

export const WEST_STAIR = {
  minU: -13.8,
  maxU: -11.0,
  topV: 15.0,
  bottomV: 20.0,
  landingMaxV: 23.5,
  landingY: -2.05,
};

// Saluhallen & river terrace
export const SALUHALL_BOX = {
  minU: 20.0,
  maxU: 38.0,
  minV: 9.5,
  maxV: 47.5,
};

export const SALUHALL_TERRACE = {
  minU: 14.2,
  maxU: 19.95,
  minV: 12.0,
  maxV: 37.5,
};

// Sidewalk blocks (raised Y = SIDEWALK_Y)
export const SIDEWALK_ZONES = [
  // East river promenade sidewalk edge? Actually promenade is cobble/paving, sidewalks hug building blocks:
  { minU: 19.2, maxU: 40.5, minV: 8.5, maxV: 50.0 }, // Around Saluhallen
  { minU: 19.5, maxU: 69.5, minV: -66.0, maxV: -41.2 }, // North square block
  { minU: 51.8, maxU: 69.5, minV: -41.2, maxV: 9.5 }, // East square block
  { minU: 40.8, maxU: 69.5, minV: 11.5, maxV: 66.0 }, // South-east block
  { minU: 19.2, maxU: 39.5, minV: 51.5, maxV: 69.0 }, // Far south Saluhall block
  // West Bank sidewalks
  { minU: -46.0, maxU: -19.8, minV: -66.0, maxV: -7.8 }, // West north block
  { minU: -46.0, maxU: -19.8, minV: 7.8, maxV: 66.0 }, // West south block
  { minU: -70.0, maxU: -49.0, minV: -66.0, maxV: -7.8 }, // Far west north
  { minU: -70.0, maxU: -49.0, minV: 7.8, maxV: 66.0 }, // Far west south
];

// Building footprints (used for both buildings.js and colliders)
export const BUILDING_FOOTPRINTS = [
  // 0: Hero - Uppsala Saluhall
  {
    id: 'saluhall',
    minU: 20.0,
    maxU: 38.0,
    minV: 9.5,
    maxV: 47.5,
    floors: 2,
    height: 11.8,
    style: 'saluhall',
  },
  // 1: North Square West (Konditori / Café corner facing square & river)
  {
    id: 'north_sq_west',
    minU: 20.5,
    maxU: 35.5,
    minV: -58.5,
    maxV: -42.5,
    floors: 4,
    floorH: 3.4,
    material: 'plasterTerracotta',
    sign: 'KONDITORI',
    awningColor: 0x8f342c,
    faceDir: '+v',
  },
  // 2: North Square East
  {
    id: 'north_sq_east',
    minU: 36.2,
    maxU: 52.0,
    minV: -59.5,
    maxV: -42.5,
    floors: 3,
    floorH: 3.5,
    material: 'plasterPaleYellow',
    sign: 'BOKHANDEL',
    awningColor: 0x264b3c,
    faceDir: '+v',
  },
  // 3: East Square North
  {
    id: 'east_sq_north',
    minU: 53.0,
    maxU: 68.5,
    minV: -40.5,
    maxV: -17.0,
    floors: 4,
    floorH: 3.35,
    material: 'plasterCream',
    sign: 'ANTIKVARIAT',
    awningColor: 0x38465a,
    faceDir: '-u',
  },
  // 4: East Square South
  {
    id: 'east_sq_south',
    minU: 53.0,
    maxU: 68.5,
    minV: -16.2,
    maxV: 6.5,
    floors: 3,
    floorH: 3.55,
    material: 'brickRed',
    sign: 'BLOMMOR',
    awningColor: 0x3b5c3b,
    faceDir: '-u',
  },
  // 5: South-East Corner behind Saluhallen
  {
    id: 'se_block',
    minU: 42.5,
    maxU: 66.0,
    minV: 13.5,
    maxV: 42.0,
    floors: 4,
    floorH: 3.35,
    material: 'plasterOchre',
    sign: 'SKRÄDDERI',
    awningColor: 0x4b3b2d,
    faceDir: '-u',
  },
  // 6: South Saluhall neighbor
  {
    id: 'south_east_river',
    minU: 20.5,
    maxU: 38.0,
    minV: 53.0,
    maxV: 67.5,
    floors: 3,
    floorH: 3.4,
    material: 'plasterTerracotta',
    sign: null,
    faceDir: '-u',
  },
  // 7: West North-1 (facing Dombron / Västra Ågatan, keep 3 floors for cathedral sightline!)
  {
    id: 'west_north_1',
    minU: -36.0,
    maxU: -21.0,
    minV: -29.0,
    maxV: -9.0,
    floors: 3,
    floorH: 3.35,
    material: 'plasterCream',
    sign: 'CAFÉ ÅKANTEN',
    awningColor: 0x2b455e,
    faceDir: '+u',
  },
  // 8: West North-2 (further north on Västra Ågatan)
  {
    id: 'west_north_2',
    minU: -37.0,
    maxU: -21.0,
    minV: -54.0,
    maxV: -29.8,
    floors: 3,
    floorH: 3.45,
    material: 'plasterOchre',
    sign: null,
    faceDir: '+u',
  },
  // 9: West South-1 (by bridge west end)
  {
    id: 'west_south_1',
    minU: -36.5,
    maxU: -21.0,
    minV: 9.0,
    maxV: 31.0,
    floors: 4,
    floorH: 3.35,
    material: 'plasterTerracotta',
    sign: 'APOTEKET',
    awningColor: 0x2c4b3c,
    faceDir: '+u',
  },
  // 10: West South-2
  {
    id: 'west_south_2',
    minU: -36.5,
    maxU: -21.0,
    minV: 31.8,
    maxV: 56.0,
    floors: 3,
    floorH: 3.45,
    material: 'brickRed',
    sign: null,
    faceDir: '+u',
  },
  // 11: Far West Backdrop North
  {
    id: 'far_west_n',
    minU: -66.0,
    maxU: -50.0,
    minV: -34.0,
    maxV: -9.5,
    floors: 3,
    floorH: 3.4,
    material: 'plasterPaleYellow',
    sign: null,
    faceDir: '+v',
  },
  // 12: Far West Backdrop South
  {
    id: 'far_west_s',
    minU: -66.0,
    maxU: -50.0,
    minV: 9.5,
    maxV: 34.0,
    floors: 4,
    floorH: 3.35,
    material: 'plasterCream',
    sign: null,
    faceDir: '-v',
  },
];

// Domkyrkan position in UV space (NW outside playable bounds)
export const CATHEDRAL_POS_UV = { u: -146, v: -128 };

// Colliders in UV space: { minU, maxU, minV, maxV, maxY, minY, label }
export const uvColliders = [];

export function initColliders() {
  uvColliders.length = 0;

  // Buildings (keep Saluhallen walkable through its North & South arched portals!)
  for (const b of BUILDING_FOOTPRINTS) {
    if (b.id === 'saluhall') {
      // West & East long walls
      uvColliders.push(
        { minU: b.minU - 0.15, maxU: b.minU + 0.45, minV: b.minV - 0.15, maxV: b.maxV + 0.15, minY: -1, maxY: 30, label: 'saluhall_wall_w' },
        { minU: b.maxU - 0.45, maxU: b.maxU + 0.15, minV: b.minV - 0.15, maxV: b.maxV + 0.15, minY: -1, maxY: 30, label: 'saluhall_wall_e' }
      );
      // North & South gable wings leaving central 3.6m portal open (u in [27.2, 30.8])
      for (const [tag, v0, v1] of [
        ['n', b.minV - 0.15, b.minV + 0.45],
        ['s', b.maxV - 0.45, b.maxV + 0.15],
      ]) {
        uvColliders.push(
          { minU: b.minU - 0.15, maxU: 27.15, minV: v0, maxV: v1, minY: -1, maxY: 30, label: `saluhall_${tag}_l` },
          { minU: 30.85, maxU: b.maxU + 0.15, minV: v0, maxV: v1, minY: -1, maxY: 30, label: `saluhall_${tag}_r` }
        );
      }
      // Left & right interior market stall rows (leaving central 6.4m aisle u in [25.8, 32.2] clear)
      uvColliders.push(
        { minU: b.minU + 0.4, maxU: 25.75, minV: 12.2, maxV: 44.8, minY: 0, maxY: 4.5, label: 'saluhall_stalls_w' },
        { minU: 32.25, maxU: b.maxU - 0.4, minV: 12.2, maxV: 44.8, minY: 0, maxY: 4.5, label: 'saluhall_stalls_e' }
      );
      continue;
    }
    uvColliders.push({
      minU: b.minU - 0.15,
      maxU: b.maxU + 0.15,
      minV: b.minV - 0.15,
      maxV: b.maxV + 0.15,
      minY: -1,
      maxY: 30,
      label: b.id,
    });
  }

  // Saluhallen summer terrace railings / planter border (leave wide openings at North v=12..14 and South v=35..37.5)
  uvColliders.push({
    minU: 14.1,
    maxU: 14.45,
    minV: 14.2,
    maxV: 35.0,
    minY: 0,
    maxY: 1.6,
    label: 'terrace_west_rail',
  });

  // Dombron stone balustrades (v = +-6.2)
  uvColliders.push(
    {
      minU: -BRIDGE_HALF_U,
      maxU: BRIDGE_HALF_U,
      minV: -6.55,
      maxV: -5.85,
      minY: -2,
      maxY: 3.0,
      label: 'bridge_rail_north',
    },
    {
      minU: -BRIDGE_HALF_U,
      maxU: BRIDGE_HALF_U,
      minV: 5.85,
      maxV: 6.55,
      minY: -2,
      maxY: 3.0,
      label: 'bridge_rail_south',
    }
  );

  // East quay iron railing (broken at bridge [-6.5, 6.5] and stair opening [-23.0, -14.5])
  uvColliders.push(
    { minU: 10.95, maxU: 11.45, minV: -72, maxV: -23.0, minY: -3, maxY: 2.2, label: 'east_rail_n1' },
    { minU: 10.95, maxU: 11.45, minV: -14.5, maxV: -6.5, minY: -3, maxY: 2.2, label: 'east_rail_n2' },
    { minU: 10.95, maxU: 11.45, minV: 6.5, maxV: 72, minY: -3, maxY: 2.2, label: 'east_rail_s' },
    // Guard along east stair back wall & north drop-off
    { minU: 10.95, maxU: 13.9, minV: -23.3, maxV: -22.9, minY: -3, maxY: 2.2, label: 'east_stair_end' },
    { minU: 13.7, maxU: 14.0, minV: -23.1, maxV: -14.5, minY: -3, maxY: 2.2, label: 'east_stair_side' },
    { minU: 10.8, maxU: 11.2, minV: -23.1, maxV: -14.5, minY: -3, maxY: 2.2, label: 'east_landing_water_guard' }
  );

  // West quay iron railing (broken at bridge [-6.5, 6.5] and stair opening [15.0, 23.5])
  uvColliders.push(
    { minU: -11.45, maxU: -10.95, minV: -72, maxV: -6.5, minY: -3, maxY: 2.2, label: 'west_rail_n' },
    { minU: -11.45, maxU: -10.95, minV: 6.5, maxV: 15.0, minY: -3, maxY: 2.2, label: 'west_rail_s1' },
    { minU: -11.45, maxU: -10.95, minV: 23.5, maxV: 72, minY: -3, maxY: 2.2, label: 'west_rail_s2' },
    { minU: -13.9, maxU: -10.95, minV: 23.4, maxV: 23.8, minY: -3, maxY: 2.2, label: 'west_stair_end' },
    { minU: -14.0, maxU: -13.7, minV: 15.0, maxV: 23.6, minY: -3, maxY: 2.2, label: 'west_stair_side' },
    { minU: -11.2, maxU: -10.8, minV: 15.0, maxV: 23.6, minY: -3, maxY: 2.2, label: 'west_landing_water_guard' }
  );
}

initColliders();

export function addUVCollider(box) {
  uvColliders.push(box);
}

export function groundHeightUV(u, v) {
  // 1. Dombron deck & bridge sidewalks
  if (Math.abs(u) <= BRIDGE_HALF_U && Math.abs(v) <= BRIDGE_HALF_V) {
    const base = bridgeHeight(u);
    if (Math.abs(v) >= 4.4 && Math.abs(v) <= 6.2) {
      return base + 0.14;
    }
    return base;
  }

  // 2. East stair recess
  if (u >= EAST_STAIR.minU && u <= EAST_STAIR.maxU && v >= EAST_STAIR.landingMinV && v <= EAST_STAIR.topV) {
    if (v <= EAST_STAIR.bottomV) {
      return EAST_STAIR.landingY;
    }
    const t = (EAST_STAIR.topV - v) / (EAST_STAIR.topV - EAST_STAIR.bottomV);
    return t * EAST_STAIR.landingY;
  }

  // 3. West stair recess
  if (u >= WEST_STAIR.minU && u <= WEST_STAIR.maxU && v >= WEST_STAIR.topV && v <= WEST_STAIR.landingMaxV) {
    if (v >= WEST_STAIR.bottomV) {
      return WEST_STAIR.landingY;
    }
    const t = (v - WEST_STAIR.topV) / (WEST_STAIR.bottomV - WEST_STAIR.topV);
    return t * WEST_STAIR.landingY;
  }

  // 4. River channel
  if (Math.abs(u) < QUAY_HALF_W) {
    return WATER_Y;
  }

  // 5. Saluhallen timber terrace
  if (
    u >= SALUHALL_TERRACE.minU &&
    u <= SALUHALL_TERRACE.maxU &&
    v >= SALUHALL_TERRACE.minV &&
    v <= SALUHALL_TERRACE.maxV
  ) {
    return TERRACE_Y;
  }

  // 5b. Interior floor inside Uppsala Saluhall
  if (
    u >= SALUHALL_BOX.minU &&
    u <= SALUHALL_BOX.maxU &&
    v >= SALUHALL_BOX.minV &&
    v <= SALUHALL_BOX.maxV
  ) {
    return SIDEWALK_Y + 0.02;
  }

  // 6. Quay coping strips
  if (Math.abs(u) >= QUAY_HALF_W && Math.abs(u) <= QUAY_HALF_W + QUAY_COPING_W) {
    return COPING_Y;
  }

  // 7. Sidewalks
  for (const sz of SIDEWALK_ZONES) {
    if (u >= sz.minU && u <= sz.maxU && v >= sz.minV && v <= sz.maxV) {
      return SIDEWALK_Y;
    }
  }

  // 8. Street gutters alongside East & West Ågatan curbs
  if ((u >= 18.75 && u <= 19.2 && v >= 8.5 && v <= 50.0) || (u >= -19.8 && u <= -19.35 && Math.abs(v) > 7.8)) {
    return GUTTER_Y;
  }

  return 0.0;
}

export function groundHeight(x, z) {
  const { u, v } = toUV(x, z);
  return groundHeightUV(u, v);
}

export function surfaceTypeUV(u, v) {
  if (Math.abs(u) <= BRIDGE_HALF_U && Math.abs(v) <= BRIDGE_HALF_V) return 'bridge';
  if (
    u >= SALUHALL_TERRACE.minU &&
    u <= SALUHALL_TERRACE.maxU &&
    v >= SALUHALL_TERRACE.minV &&
    v <= SALUHALL_TERRACE.maxV
  ) {
    return 'wood';
  }
  if (
    u >= SALUHALL_BOX.minU &&
    u <= SALUHALL_BOX.maxU &&
    v >= SALUHALL_BOX.minV &&
    v <= SALUHALL_BOX.maxV
  ) {
    return 'granite';
  }
  if (Math.abs(u) <= QUAY_HALF_W + 2.8) return 'granite';
  return 'cobble';
}

export function distanceToRiverEdge(x, z) {
  const { u } = toUV(x, z);
  return Math.max(0, Math.abs(u) - QUAY_HALF_W);
}

export function zoneNameAt(x, z) {
  const { u, v } = toUV(x, z);
  if (Math.abs(u) <= BRIDGE_HALF_U && Math.abs(v) <= BRIDGE_HALF_V) return 'Dombron';
  if (
    u >= SALUHALL_TERRACE.minU &&
    u <= SALUHALL_TERRACE.maxU &&
    v >= SALUHALL_TERRACE.minV &&
    v <= SALUHALL_TERRACE.maxV
  ) {
    return 'Saluhallens uteservering';
  }
  if (
    u >= SALUHALL_BOX.minU &&
    u <= SALUHALL_BOX.maxU &&
    v >= SALUHALL_BOX.minV &&
    v <= SALUHALL_BOX.maxV
  ) {
    return 'Inne i Uppsala Saluhall';
  }
  if (u >= 11 && u <= 14.5 && v >= -24 && v <= -13.5) return 'Östra kajtrappan';
  if (u <= -11 && u >= -14.5 && v >= 14 && v <= 24.5) return 'Västra kajtrappan';
  if (u >= 19.5 && u <= 53 && v >= -43 && v <= 8) return 'S:t Eriks torg';
  if (u >= 11 && u <= 42 && v >= 8 && v <= 52) return 'Vid Uppsala Saluhall';
  if (u < -11) return 'Västra Ågatan';
  return 'Östra Ågatan';
}

export function resolvePlayerCollisionUV(u, v, y, radius = 0.36) {
  let outU = Math.max(-PLAYABLE_HALF, Math.min(PLAYABLE_HALF, u));
  let outV = Math.max(-PLAYABLE_HALF, Math.min(PLAYABLE_HALF, v));

  // Prevent walking into open river channel unless on Dombron or inside stair landings
  const onBridge = Math.abs(outV) <= BRIDGE_HALF_V - 0.5;
  const inEastStair = outU >= EAST_STAIR.minU && outV >= EAST_STAIR.landingMinV && outV <= EAST_STAIR.topV;
  const inWestStair = outU <= WEST_STAIR.maxU && outV >= WEST_STAIR.topV && outV <= WEST_STAIR.landingMaxV;

  if (!onBridge && !inEastStair && !inWestStair) {
    if (outU >= 0 && outU < QUAY_HALF_W + radius) outU = QUAY_HALF_W + radius;
    if (outU < 0 && outU > -(QUAY_HALF_W + radius)) outU = -(QUAY_HALF_W + radius);
  }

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

  return { u: outU, v: outV };
}
