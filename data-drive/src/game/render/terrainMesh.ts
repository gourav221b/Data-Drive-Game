import * as THREE from 'three';
import { clamp, Noise2D, smoothstep } from '../util';
import type { Terrain } from '../world/terrain';
import { detailTexture } from './textures';

export function createTerrainMesh(terrain: Terrain) {
  const noise = new Noise2D(99);
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTexture() });

  const c = (hex: string) => new THREE.Color(hex);
  const grassDark = c('#4b5e2c');
  const grass = c('#7d7f35');
  const grassDry = c('#bd9a48');
  const dirt = c('#93704d');
  const rock = c('#7c6762');
  const rockLight = c('#a88f7f');
  const snow = c('#f1e3e6');
  const tmp = new THREE.Color();
  const size = 64;

  for (let j0 = 0; j0 < terrain.nz - 1; j0 += size) {
    for (let i0 = 0; i0 < terrain.nx - 1; i0 += size) {
      const { positions, indices } = terrain.block(i0, j0, size, size);
      const count = positions.length / 3;
      const colors = new Float32Array(count * 3);
      const normals = new Float32Array(count * 3);
      const uvs = new Float32Array(count * 2);
      const e = terrain.cell;
      for (let v = 0; v < count; v++) {
        const x = positions[v * 3];
        const y = positions[v * 3 + 1];
        const z = positions[v * 3 + 2];
        // Normals from the heightfield itself, so chunk edges shade seamlessly.
        const nx = (terrain.heightAt(x - e, z) - terrain.heightAt(x + e, z)) / (2 * e);
        const nz = (terrain.heightAt(x, z - e) - terrain.heightAt(x, z + e)) / (2 * e);
        const len = Math.hypot(nx, 1, nz);
        normals.set([nx / len, 1 / len, nz / len], v * 3);
        const flat = 1 / len;

        const patch = noise.fbm(x / 55, z / 55, 3);
        const fine = noise.noise(x / 11, z / 11);
        tmp.copy(grass).lerp(grassDark, smoothstep(0.0, 0.35, patch));
        tmp.lerp(grassDry, smoothstep(0.02, 0.4, -patch));
        const d = terrain.roadDistAt(x, z);
        tmp.lerp(dirt, (1 - smoothstep(8.5, 13.5, d)) * 0.85);
        const rocky = smoothstep(0.86, 0.66, flat + fine * 0.05);
        const strata = 0.5 + 0.5 * Math.sin(y * 0.45 + patch * 6);
        tmp.lerp(strata > 0.55 ? rockLight : rock, rocky);
        const high = y - terrain.maxRoadY;
        tmp.lerp(rock, smoothstep(30, 52, high + patch * 14) * 0.7);
        tmp.lerp(snow, smoothstep(58, 74, high + patch * 16) * smoothstep(0.55, 0.85, flat));
        const shade = clamp(1 + fine * 0.13, 0.8, 1.2);
        colors.set([tmp.r * shade, tmp.g * shade, tmp.b * shade], v * 3);
        uvs[v * 2] = x / 9;
        uvs[v * 2 + 1] = z / 9;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}
