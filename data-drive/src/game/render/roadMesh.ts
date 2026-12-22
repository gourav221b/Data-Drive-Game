import * as THREE from 'three';
import type { Track } from '../track/track';
import type { Corner } from '../world/layout';
import { buildRibbon, type Ribbon } from '../world/roadGeometry';
import { asphaltTexture, checkerTexture, curbTexture, gravelTexture } from './textures';

function toGeometry(r: Ribbon) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(r.positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(r.uvs, 2));
  g.setIndex(new THREE.BufferAttribute(r.indices, 1));
  g.computeVertexNormals();
  return g;
}

export function createRoadMesh(track: Track, corners: Corner[]) {
  const group = new THREE.Group();
  const h = track.halfWidth;
  const o = h + track.shoulder;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const asphalt = new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.78, metalness: 0.02 });
  const gravel = new THREE.MeshLambertMaterial({ map: gravelTexture() });
  const verge = new THREE.MeshLambertMaterial({ color: '#7d6244' });
  const curb = new THREE.MeshLambertMaterial({ map: curbTexture() });

  const chunk = 120;
  const n = track.samples.length;
  for (let from = 0; from < n; from += chunk) {
    const to = Math.min(n, from + chunk);
    add(toGeometry(buildRibbon(track, [[-h, 0], [-h / 2, 0], [0, 0], [h / 2, 0], [h, 0]], 24, from, to)), asphalt);
    add(toGeometry(buildRibbon(track, [[-o, -0.01], [-h, 0]], 12, from, to)), gravel);
    add(toGeometry(buildRibbon(track, [[h, 0], [o, -0.01]], 12, from, to)), gravel);
    // Skirts hide the seam between road and terrain.
    add(toGeometry(buildRibbon(track, [[-o - 2.6, -1.1], [-o, -0.01]], 24, from, to)), verge);
    add(toGeometry(buildRibbon(track, [[o, -0.01], [o + 2.6, -1.1]], 24, from, to)), verge);
  }

  for (const corner of corners) {
    const from = Math.max(0, corner.from - 4);
    const to = Math.min(n - 1, corner.to + 4);
    add(toGeometry(buildRibbon(track, [[h - 0.05, 0.012], [h + 0.65, 0.05]], 4, from, to)), curb);
    add(toGeometry(buildRibbon(track, [[-h - 0.65, 0.05], [-h + 0.05, 0.012]], 4, from, to)), curb);
  }

  const line = buildRibbon(track, [[-h, 0.016], [h, 0.016]], 24, n - 1, n + 1);
  for (let r = 0; r < 3; r++) {
    line.uvs[r * 4 + 1] = r / 2;
    line.uvs[r * 4 + 3] = r / 2;
  }
  add(
    toGeometry(line),
    new THREE.MeshLambertMaterial({ map: checkerTexture(), polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  return group;
}
