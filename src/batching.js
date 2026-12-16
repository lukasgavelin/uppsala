import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Merges static child meshes of `rootGroup` that share material & shadow flags into one mesh per bucket.
// Drastically reduces draw calls in the main pass AND the shadow pass.
// Skips InstancedMesh/BatchedMesh, multi-material meshes and anything tagged `userData.skipBatch`
// (e.g. animated wings). Geometry is baked into rootGroup's local space.
export function batchGroupByMaterial(rootGroup) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = rootGroup.matrixWorld.clone().invert();
  const buckets = new Map();
  const toRemove = [];

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isBatchedMesh || obj.userData.skipBatch) return;
    if (Array.isArray(obj.material)) return;
    // Never merge something nested under a skipBatch node (its transform is animated)
    let p = obj.parent;
    while (p && p !== rootGroup) {
      if (p.userData.skipBatch) return;
      p = p.parent;
    }
    const mat = obj.material;
    const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${obj.renderOrder}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        mat,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        renderOrder: obj.renderOrder,
        geos: [],
      };
      buckets.set(key, bucket);
    }

    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
        g.deleteAttribute(attr);
      }
    }
    g.clearGroups();
    g.applyMatrix4(invRoot.clone().multiply(obj.matrixWorld));
    bucket.geos.push(g);
    toRemove.push(obj);
  });

  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }

  for (const b of buckets.values()) {
    if (b.geos.length === 0) continue;
    const merged = mergeGeometries(b.geos, false);
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.renderOrder = b.renderOrder;
    rootGroup.add(mesh);
    for (const g of b.geos) g.dispose();
  }
}
