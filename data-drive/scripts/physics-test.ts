/**
 * Headless physics checks. Runs the real vehicle code in Rapier, first on a
 * flat pad for repeatable numbers, then around the actual track.
 *   npm run test:physics
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { autopilot } from '../src/game/autopilot';
import { PRESETS, type PresetId } from '../src/game/physics/presets';
import { Vehicle } from '../src/game/physics/vehicle';
import { createPhysics, FIXED_DT } from '../src/game/physics/world';
import { spawnPose } from '../src/game/spawn';
import { DEMO_ROUTE } from '../src/game/track/route';
import { Track } from '../src/game/track/track';
import { buildLayout } from '../src/game/world/layout';
import { Terrain } from '../src/game/world/terrain';

await RAPIER.init();
const dt = FIXED_DT;
let failures = 0;
const check = (ok: boolean, label: string) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
};

function pad(id: PresetId) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 1, 4000).setTranslation(0, -1, 0));
  world.step();
  const car = new Vehicle(world, PRESETS[id], () => 'asphalt');
  car.reset(new Vector3(0, 0.8, 0), new Quaternion());
  const run = (seconds: number, each?: (t: number) => boolean | void) => {
    for (let t = 0; t < seconds; t += dt) {
      if (each?.(t) === true) return t;
      car.step(dt);
      world.step();
      car.afterStep(dt);
    }
    return seconds;
  };
  return { world, car, run };
}

const upY = (car: Vehicle) => {
  const r = car.body.rotation();
  return new Vector3(0, 1, 0).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w)).y;
};
const heading = (car: Vehicle) => {
  const r = car.body.rotation();
  const f = new Vector3(0, 0, 1).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w));
  return Math.atan2(f.x, f.z);
};

for (const id of ['arcade', 'sport', 'sim'] as PresetId[]) {
  console.log(`\n=== ${id.toUpperCase()} (flat pad) ===`);
  {
    const { car, run } = pad(id);
    run(3);
    const v = car.body.linvel();
    const y = car.body.translation().y;
    console.log(`  mass ${car.body.mass().toFixed(0)} kg, rest height ${y.toFixed(3)} m, suspension ${car.wheels.map((w) => w.suspension.toFixed(3)).join('/')}`);
    check(Math.abs(car.body.mass() - PRESETS[id].mass) < 1, 'mass applied');
    check(car.grounded === 4, 'all four wheels on the ground at rest');
    check(Math.hypot(v.x, v.y, v.z) < 0.05, `still at rest (|v| = ${Math.hypot(v.x, v.y, v.z).toFixed(3)})`);

    car.input.throttle = 1;
    let t100 = 0;
    let maxPitch = 0;
    run(40, (t) => {
      if (!t100 && car.speed * 3.6 >= 100) t100 = t;
      maxPitch = Math.max(maxPitch, Math.abs(1 - upY(car)));
    });
    const top = car.speed * 3.6;
    console.log(`  0-100 km/h ${t100.toFixed(2)} s, top ${top.toFixed(0)} km/h in gear ${car.gear}`);
    check(t100 > 3 && t100 < 8, '0-100 in a sporty range');
    check(top > 180 && top < 290, 'believable top speed');
    check(Math.abs(car.body.translation().x) < 3, `tracks straight (drift ${car.body.translation().x.toFixed(2)} m)`);
  }
  {
    const { car, run } = pad(id);
    run(1);
    car.input.throttle = 1;
    run(30, () => car.speed * 3.6 >= 100);
    const z0 = car.body.translation().z;
    car.input.throttle = 0;
    car.input.brake = 1;
    const t = run(10, () => car.speed < 0.3);
    const d = car.body.translation().z - z0;
    console.log(`  100-0 km/h in ${d.toFixed(1)} m / ${t.toFixed(2)} s`);
    check(d > 25 && d < 60, 'braking distance sensible');
    run(1.5);
    check(car.gear === -1 && car.speed < -0.5, `holding brake selects reverse (gear ${car.gear}, ${(car.speed * 3.6).toFixed(1)} km/h)`);
  }
  for (const kmh of [50, 110]) {
    const { car, run } = pad(id);
    run(1);
    car.input.throttle = 1;
    run(30, () => car.speed * 3.6 >= kmh);
    let maxRoll = 0;
    let yawSum = 0;
    let samples = 0;
    run(3, (t) => {
      car.input.steer = 1;
      car.input.throttle = car.speed * 3.6 < kmh ? 0.7 : 0.1;
      maxRoll = Math.max(maxRoll, Math.acos(Math.min(1, upY(car))));
      if (t > 1.5) {
        yawSum += car.body.angvel().y;
        samples++;
      }
    });
    const yaw = yawSum / samples;
    const latG = (Math.abs(car.speed) * yaw) / 9.81;
    console.log(`  full left at ${kmh}: yaw ${yaw.toFixed(2)} rad/s, radius ${(car.speed / yaw).toFixed(0)} m, ${latG.toFixed(2)} g, slip ${((car.slipAngle * 180) / Math.PI).toFixed(1)}°, roll ${((maxRoll * 180) / Math.PI).toFixed(1)}°`);
    check(yaw > 0.1, 'turns left on left input');
    check(upY(car) > 0.95, 'stays on its wheels');
    check(Math.abs(car.slipAngle) < 0.4, 'no spin from steering alone');
  }
  {
    const { car, run } = pad(id);
    run(1);
    car.input.throttle = 1;
    run(30, () => car.speed * 3.6 >= 80);
    let maxSlip = 0;
    let turned = 0;
    let last = heading(car);
    const track = () => {
      maxSlip = Math.max(maxSlip, Math.abs(car.slipAngle));
      const h = heading(car);
      turned += Math.atan2(Math.sin(h - last), Math.cos(h - last));
      last = h;
    };
    // Sim has no assists: shorter tug on the lever, and the test driver counter-steers.
    // (Hands-off, the sim car spins. That is intended.)
    const counter = () => (id === 'sim' ? Math.max(-1, Math.min(1, car.slipAngle * 2)) : 0);
    run(id === 'sim' ? 0.8 : 1.1, () => {
      car.input.steer = id === 'sim' ? 0.7 : 1;
      car.input.handbrake = true;
      car.input.throttle = 0.4;
      track();
    });
    run(3, () => {
      car.input.handbrake = false;
      car.input.steer = counter();
      car.input.throttle = 0.55;
      track();
    });
    const deg = 180 / Math.PI;
    console.log(`  handbrake turn at 80: peak slip ${(maxSlip * deg).toFixed(0)}°, rotated ${(turned * deg).toFixed(0)}°, exit speed ${(car.speed * 3.6).toFixed(0)} km/h, final slip ${(car.slipAngle * deg).toFixed(1)}°`);
    check(maxSlip > 0.3, 'handbrake breaks the rear loose');
    check(maxSlip < 1.3 && car.speed > 5, 'does not spin out');
    check(Math.abs(car.slipAngle) < 0.12 && upY(car) > 0.95, 'recovers after release');
  }
}

console.log('\n=== TRACK ===');
const t0 = performance.now();
const track = new Track(DEMO_ROUTE);
const terrain = new Terrain(track);
const layout = buildLayout(track, terrain);
const t1 = performance.now();
const { world, surfaceAt } = createPhysics(track, terrain, layout);
console.log(`  world built in ${(t1 - t0).toFixed(0)} ms + physics ${(performance.now() - t1).toFixed(0)} ms`);
console.log(`  grid ${terrain.nx}x${terrain.nz}, pines ${layout.pines.length}, broadleaf ${layout.broadleaf.length}, rocks ${layout.rocks.length}, grass ${layout.grass.length}, rails ${layout.rails.length}, corners ${layout.corners.length}`);

let poke = 0;
for (let i = 0; i < track.samples.length; i++) {
  const q = track.samples[i];
  for (let lat = -track.halfWidth - track.shoulder; lat <= track.halfWidth + track.shoulder; lat += 1.5) {
    const gap = track.surfaceY(i, lat) - terrain.heightAt(q.x + q.rx * lat, q.z + q.rz * lat);
    if (gap < 0.05) poke++;
  }
}
check(poke === 0, `terrain never pokes through the road (${poke} points)`);

for (const id of ['arcade', 'sport', 'sim'] as PresetId[]) {
  const car = new Vehicle(world, PRESETS[id], surfaceAt);
  const start = spawnPose(track, track.length - 15);
  car.reset(start.position, start.rotation);
  let progress = 0;
  let lastS = track.length - 15;
  let maxOff = 0;
  let minUp = 1;
  let maxImpact = 0;
  let time = 0;
  let top = 0;
  let airborne = 0;
  while (progress < track.length + 15 && time < 260) {
    autopilot(car, track);
    car.step(dt);
    world.step();
    car.afterStep(dt);
    time += dt;
    const p = car.body.translation();
    const hit = track.nearest(p.x, p.z);
    let ds = hit.s - lastS;
    if (ds < -track.length / 2) ds += track.length;
    if (ds > track.length / 2) ds -= track.length;
    progress += ds;
    lastS = hit.s;
    maxOff = Math.max(maxOff, Math.abs(hit.lateral));
    minUp = Math.min(minUp, upY(car));
    maxImpact = Math.max(maxImpact, car.impact);
    top = Math.max(top, car.speed * 3.6);
    if (car.grounded === 0) airborne += dt;
  }
  console.log(`  ${id}: lap ${time.toFixed(1)} s, top ${top.toFixed(0)} km/h, max off-centre ${maxOff.toFixed(1)} m, min up ${minUp.toFixed(2)}, hardest hit ${maxImpact.toFixed(1)} m/s, airborne ${airborne.toFixed(2)} s`);
  check(progress >= track.length, `${id} completes a lap`);
  check(minUp > 0.9, `${id} never tips over`);
  check(maxOff < track.halfWidth + track.shoulder, `${id} stays on the road`);
  car.dispose();
}

{
  // Ram the guard rail at speed: the car must stay on the road side of it.
  const car = new Vehicle(world, PRESETS.sport, surfaceAt);
  const s = 180;
  const pose = spawnPose(track, s);
  const side = track.outerSign;
  const q = track.samples[track.indexAtS(s)];
  const dir = new Vector3(q.tx, 0, q.tz).normalize().multiplyScalar(0.77).add(new Vector3(q.rx * side, 0, q.rz * side).multiplyScalar(0.64));
  pose.rotation.setFromUnitVectors(new Vector3(0, 0, 1), dir.normalize());
  car.reset(pose.position, pose.rotation);
  car.body.setLinvel({ x: dir.x * 45, y: 0, z: dir.z * 45 }, true);
  let worst = 0;
  for (let t = 0; t < 2.5; t += dt) {
    car.input.throttle = 0.6;
    car.step(dt);
    world.step();
    car.afterStep(dt);
    const p = car.body.translation();
    worst = Math.max(worst, track.nearest(p.x, p.z).lateral * side);
  }
  console.log(`  rail strike at 162 km/h: furthest out ${worst.toFixed(2)} m, up ${upY(car).toFixed(2)}`);
  check(worst < track.halfWidth + track.shoulder + 0.5, 'guard rail holds');
  car.dispose();
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
