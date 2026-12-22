import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, Quaternion } from 'three';
import type { Track } from '../track/track';
import { roadCollisionRibbon } from '../world/roadGeometry';
import type { Layout } from '../world/layout';
import type { Terrain } from '../world/terrain';
import type { SurfaceLookup } from './vehicle';

export const FIXED_DT = 1 / 120;

export interface PhysicsScene {
  world: RAPIER.World;
  surfaceAt: SurfaceLookup;
}

export function gantryPostOffset(track: Track) {
  return track.halfWidth + track.shoulder + 0.7;
}

export function createPhysics(track: Track, terrain: Terrain, layout: Layout): PhysicsScene {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_DT;
  const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES;

  const ground = terrain.block(0, 0, terrain.nx - 1, terrain.nz - 1);
  const terrainCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(ground.positions, ground.indices, flags).setFriction(0.7),
  );
  const road = roadCollisionRibbon(track);
  const roadCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(road.positions, road.indices, flags).setFriction(0.8),
  );

  // Guard rails are slippery walls so the car scrapes along instead of snagging.
  const euler = new Euler(0, 0, 0, 'YXZ');
  const quat = new Quaternion();
  for (const seg of layout.rails) {
    const dx = seg.bx - seg.ax;
    const dy = seg.by - seg.ay;
    const dz = seg.bz - seg.az;
    const flat = Math.hypot(dx, dz);
    const len = Math.hypot(flat, dy);
    quat.setFromEuler(euler.set(-Math.atan2(dy, flat), Math.atan2(dx, dz), 0));
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.18, 0.7, len / 2 + 0.05)
        .setTranslation((seg.ax + seg.bx) / 2, (seg.ay + seg.by) / 2 + 0.55, (seg.az + seg.bz) / 2)
        .setRotation(quat)
        .setFriction(0.05)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.08),
    );
  }

  const near = (x: number, z: number, d: number) => terrain.roadDistAt(x, z) < d;
  for (const tree of [...layout.pines, ...layout.broadleaf]) {
    if (!near(tree.x, tree.z, 45)) continue;
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(1.8, 0.3 * tree.scale)
        .setTranslation(tree.x, tree.y + 1.8, tree.z)
        .setRestitution(0.1),
    );
  }
  for (const rock of layout.rocks) {
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.85 * rock.scale).setTranslation(rock.x, rock.y + 0.2 * rock.scale, rock.z),
    );
  }
  const offset = gantryPostOffset(track);
  for (const side of [-1, 1]) {
    const post = track.pointAt(0, side * offset);
    world.createCollider(RAPIER.ColliderDesc.cylinder(3.5, 0.3).setTranslation(post.x, post.y + 3.3, post.z));
  }

  // One step so the broad phase knows about the static world before any raycast.
  world.step();

  const surfaceAt: SurfaceLookup = (collider, x, z) => {
    if (collider.handle === terrainCollider.handle) return 'grass';
    if (collider.handle === roadCollider.handle) {
      return Math.abs(track.nearest(x, z).lateral) > track.halfWidth + 0.15 ? 'gravel' : 'asphalt';
    }
    return 'asphalt';
  };
  return { world, surfaceAt };
}
