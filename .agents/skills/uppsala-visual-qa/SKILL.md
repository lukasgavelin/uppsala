---
name: uppsala-visual-qa
description: Visual QA and self-critique checklist for the Uppsala 3D Three.js scene. Use when inspecting rendered screenshots across passes.
---

# Uppsala 3D Visual QA Checklist

When capturing and inspecting screenshots (`01_overview.png`, `02_water_closeup.png`, `03_street_player.png`, `04_bridge_river.png`), evaluate each image rigorously:

1. **Surface Texture Richness:** Do cobblestones, granite quays, lime plaster (`#DFC080` ochre, `#C98A73` terracotta), brick, and standing-seam roofs show crisp albedo variation, relief under grazing golden-hour light, and realistic specular roughness contrast (especially cobblestone tops vs dark mortar)?
2. **Architectural Depth:** Are window openings genuinely recessed (>= 18 cm) with visible sills, frames, mullions, reflective glass, and warm interior planes? Does Saluhallen feature grand arched glazed bays, open portals, a glazed roof lantern, and visible lit market stalls inside?
3. **Fyrisån Water & Dombron:** Does the water display dark Nordic green-brown body tone (`#1E2B26`), convincing planar reflections of sky/bridge/buildings, flowing directional wave ripples, warm sun glitter, and subtle foam/wake at Dombron's stone abutments and moored boats? Are Dombron's stone arch voussoirs, balustrade, lamps, and geranium flower boxes clearly defined?
4. **Scale & Proportions:** Does the 1.80 m player character feel naturally scaled against doorways, benches, bicycles, street lamps, and building storeys?
5. **Lighting, Shadows & Post-Processing:** Are shadows sharp near the player without shadow acne or peter-panning? Is exposure balanced (~1.1) so yellow plaster doesn't blow out under bloom (`strength 0.25`) while street lamps and lit interiors glow warmly? Do AO contact shadows ground benches, curbs, bike tires, and building bases?
6. **Atmosphere & Domkyrkan:** Are Domkyrkan's twin spires clearly visible as an atmospheric hazy silhouette against the low NW golden-hour sky (`FogExp2`), without being erased by overly thick fog?
7. **High Summer & "Vanished 5 Minutes Ago" Clutter:** Are trees organic branching lindens/chestnuts with volumetric alpha-leaf clusters (never spheres/cones), casting dappled shadows (`solkatter`)? Are 50+ parked bicycles, café terraces, flower urns, boats, ducks, and subtle vanished-people traces clearly visible and strictly grounded with 0 floating objects?
