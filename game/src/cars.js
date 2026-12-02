// CINDER LOOP — the cars and the race.
// cars.js: one Car class for the player and the rivals, the AI driver that
// steers the rivals around the racing line, and the Race class that counts
// laps, checkpoints, positions and times. Pure logic, no DOM, so Node can
// drive a whole race headlessly and the browser just renders the result.

import { CAR, PLAYER, RACE, RIVALS, TRACK } from './config.js';
import { clamp, wrapAngle } from './random.js';
import { TRACK_LENGTH, curvatureAt, nearestOnTrack, pointAt, startPose } from './track.js';

/** A single car on the circuit. */
export class Car {
  constructor(spec, slot, totalSlots) {
    this.name = spec.name;
    this.color = spec.color;
    this.topSpeed = spec.topSpeed;
    this.aggression = spec.aggression ?? 1;
    this.lateral = spec.lateral ?? 0;
    this.isPlayer = spec === PLAYER;
    const pose = startPose(slot, totalSlots);
    this.x = pose.x;
    this.y = pose.y;
    this.heading = pose.heading;
    this.speed = 0;
    this.s = pose.s; // progress around the lap, 0..1
    this.lat = 0;
    this.offroad = false;
    this.nitro = 0; // seconds of boost left
    this.nitroCooldown = 0;
    this.drifting = false;
    this.skid = 0; // 0..1, how hard the tyres are sliding
    this.lap = 1;
    this.lapStart = 0; // race time when the current lap began
    this.lastLapMs = 0;
    this.bestLapMs = 0;
    this.totalProgress = 0; // laps completed * length + distance this lap
    this.finished = false;
    this.finishMs = 0;
    this.checkpointsHit = 0;
    this.raceTime = 0;
    this.steerVisual = 0; // smoothed steering, for the drawn wheels
  }

  /** One physics step. `drive` is { throttle 0..1, brake 0..1, steer -1..1, drift }. */
  step(drive, dt) {
    const near = nearestOnTrack(this.x, this.y, this.s);
    this.s = near.s;
    this.lat = near.lat;
    this.offroad = Math.abs(near.lat) > TRACK.roadHalfWidth - 4;

    const top = this.nitro > 0
      ? CAR.nitroTopSpeed
      : this.offroad ? CAR.offroadTopSpeed : this.topSpeed;
    const grip = this.offroad ? CAR.offroadGrip : CAR.grip;

    // Longitudinal: throttle, brake, reverse, drag, boost.
    if (drive.throttle > 0) this.speed += CAR.accel * drive.throttle * dt;
    if (drive.brake > 0) {
      this.speed -= (this.speed > 5 ? CAR.brake : CAR.accel * 0.6) * drive.brake * dt;
    }
    this.speed -= this.speed * CAR.drag * dt;
    if (this.offroad) this.speed -= this.speed * 0.9 * dt;
    if (this.speed > top) this.speed = Math.max(top, this.speed - 900 * dt);
    if (this.speed < -CAR.reverseTop) this.speed = -CAR.reverseTop;
    if (Math.abs(this.speed) < 2 && drive.throttle === 0 && drive.brake === 0) this.speed = 0;

    // Steering: less authority at very low speed, none in reverse past a point.
    const speedFactor = clamp(Math.abs(this.speed) / 180, 0, 1);
    const driftFactor = drive.drift && Math.abs(this.speed) > 120 ? 1.45 : 1;
    const turn = drive.steer * grip * speedFactor * driftFactor;
    this.heading += turn * dt * (this.speed < 0 ? -1 : 1);
    this.steerVisual += (drive.steer - this.steerVisual) * Math.min(1, dt * 10);

    // Drift costs a little speed but lets the car rotate; it also marks
    // the tyres as sliding so the renderer can lay smoke and skid marks.
    this.drifting = drive.drift && Math.abs(this.speed) > 120 && Math.abs(drive.steer) > 0.3;
    if (this.drifting) this.speed -= 26 * dt;
    const lateralSlip = Math.abs(turn) * Math.abs(this.speed);
    this.skid = clamp(lateralSlip / 260, 0, 1) * (this.drifting ? 1 : 0.55);

    this.x += Math.cos(this.heading) * this.speed * dt;
    this.y += Math.sin(this.heading) * this.speed * dt;

    // The road edge is a soft wall: scrape along it and lose speed,
    // instead of stopping dead or clipping through.
    const edge = TRACK.roadHalfWidth + 6;
    if (Math.abs(this.lat) > edge) {
      const over = Math.abs(this.lat) - edge;
      const push = Math.min(over, 60 * dt * 10);
      const nx = -Math.sin(this.heading);
      const ny = Math.cos(this.heading);
      const side = this.lat > 0 ? -1 : 1;
      this.x += nx * side * push;
      this.y += ny * side * push;
      if (this.speed > 240) this.speed -= 260 * dt;
    }

    if (this.nitro > 0) this.nitro -= dt;
    if (this.nitroCooldown > 0) this.nitroCooldown -= dt;
  }

  /** Cross a nitro pad: a short burst of extra top speed. */
  boost() {
    if (this.nitroCooldown <= 0) {
      this.nitro = CAR.nitroSeconds;
      this.nitroCooldown = CAR.nitroSeconds + 2;
    }
  }
}

/**
 * The AI driver: aim at a point a little ahead on the racing line, slow
 * for the corner after it, and keep a personal lateral offset so the
 * rivals do not all queue on the same line.
 */
export function aiDrive(car, dt, raceTime) {
  void dt;
  void raceTime;
  const look = RACE.lookAhead;
  const target = pointAt(car.s + look / TRACK_LENGTH);
  const tx = target.x + -Math.sin(target.heading) * car.lateral;
  const ty = target.y + Math.cos(target.heading) * car.lateral;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(wrapAngle(desired - car.heading) * 1.9, -1, 1);
  // Corner speed: the sharper the road ahead, the slower the target.
  const curve = Math.abs(curvatureAt(car.s, look));
  const cornerSpeed = clamp(560 - curve * 260000, 300, car.topSpeed);
  const throttle = car.speed < cornerSpeed ? 1 : 0;
  const brake = car.speed > cornerSpeed + 40 ? 0.8 : 0;
  return { throttle, brake, steer, drift: false };
}

/** Car-vs-car shove: overlapping cars push each other apart. */
export function resolveCollisions(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 30;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg * 0.96;
        b.speed = avg * 0.96;
      }
    }
  }
}

/** The race: laps, checkpoints, positions, timing, nitro pads. */
export class Race {
  constructor(seed = 1) {
    void seed;
    this.cars = [];
    const total = RIVALS.length + 1;
    this.cars.push(new Car(PLAYER, 0, total));
    RIVALS.forEach((spec, i) => this.cars.push(new Car(spec, i + 1, total)));
    this.player = this.cars[0];
    this.time = 0; // seconds since GO
    this.state = 'countdown'; // countdown | racing | finished
    this.countdown = RACE.countdownSeconds;
    this.winner = null;
    this.events = []; // { at, text } — recent race messages for the HUD
    this.padStates = new Map(); // car -> last pad index crossed
  }

  get positions() {
    // Finished cars rank by finish time; the rest by distance covered.
    // A finisher always places ahead of a car still racing.
    return [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
  }

  playerPosition() {
    return this.positions.indexOf(this.player) + 1;
  }

  note(text) {
    this.events.push({ at: this.time, text });
    if (this.events.length > 4) this.events.shift();
  }

  /** Advance the race by dt seconds. `drive` is the player's input. */
  update(drive, dt) {
    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.note('GO! Three laps — chase the line.');
      }
      return;
    }
    if (this.state === 'finished') return;
    this.time += dt;

    for (const car of this.cars) {
      const input = car.isPlayer ? drive : this.aiFor(car);
      const prevS = car.s;
      car.step(input, dt);
      // Lap progress: unwrap the 0/1 seam so totalProgress never jumps.
      // A finished car's progress freezes at the line: it keeps cruising
      // visually, but its place is decided by its finish, not by how far
      // it coasts afterwards.
      let ds = car.s - prevS;
      if (ds < -0.5) ds += 1;
      if (ds > 0.5) ds -= 1;
      if (!car.finished) {
        car.totalProgress += ds * TRACK_LENGTH;
        this.checkLap(car, prevS);
        this.checkPads(car);
      }
    }
    resolveCollisions(this.cars);

    // Rubber-banding: keep the field close for the whole race.
    const order = this.positions;
    const playerRank = order.indexOf(this.player);
    for (const car of this.cars) {
      if (car.isPlayer || car.finished) continue;
      const rank = order.indexOf(car);
      const behind = rank > playerRank;
      car.band = behind ? RACE.rubberBand : -RACE.rubberBand * 0.6;
    }
    if (this.cars.every((c) => c.finished)) {
      this.state = 'finished';
      this.winner = order[0];
    } else if (this.player.finished && this.time - this.player.finishMs / 1000 > 8) {
      // The player is done; give the stragglers a few seconds, then call it.
      this.state = 'finished';
      this.winner = order[0];
    }
  }

  aiFor(car) {
    const drive = aiDrive(car, 0, this.time);
    // Apply the rubber-band to the AI's corner speed indirectly: a car
    // behind the player is allowed a higher top speed.
    const banded = (car.band ?? 0);
    if (banded !== 0) {
      const curve = Math.abs(curvatureAt(car.s, RACE.lookAhead));
      const cornerSpeed = clamp(560 - curve * 260000, 300, car.topSpeed + banded);
      drive.throttle = car.speed < cornerSpeed ? 1 : 0;
      drive.brake = car.speed > cornerSpeed + 40 ? 0.8 : 0;
    }
    return drive;
  }

  checkLap(car, prevS) {
    if (car.finished) return;
    // Checkpoint: the next one in order, at its progress fraction.
    const nextCp = TRACK.checkpoints[car.checkpointsHit];
    if (nextCp !== undefined) {
      const crossed = prevS < nextCp && car.s >= nextCp;
      if (crossed) car.checkpointsHit++;
    }
    // Finish line: s wraps from ~1 back to ~0 while moving forwards.
    const rawDs = car.s - prevS;
    if (rawDs < -0.5) {
      if (car.checkpointsHit >= TRACK.checkpoints.length) {
        const lapMs = Math.round((this.time - car.lapStart) * 1000);
        car.lastLapMs = lapMs;
        if (car.bestLapMs === 0 || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
        car.checkpointsHit = 0;
        car.lap++;
        car.lapStart = this.time;
        if (car.lap > TRACK.laps) {
          car.finished = true;
          car.finishMs = Math.round(this.time * 1000);
          if (car.isPlayer) this.note(`Finished! ${formatMs(car.finishMs)} — P${this.playerPosition()}`);
          else this.note(`${car.name} finished P${this.positions.indexOf(car) + 1}`);
        } else if (car.isPlayer) {
          this.note(`Lap ${car.lap} — last ${formatMs(lapMs)}`);
        }
      } else {
        // Crossed the line without the checkpoints: no lap, and the
        // checkpoints reset so the driver must run the lap properly.
        car.checkpointsHit = 0;
      }
    }
  }

  checkPads(car) {
    const padIndex = Math.floor(car.s * 4) % 4;
    // Nitro pads sit at fixed progress fractions; crossing one boosts.
    const pads = [0.12, 0.46, 0.68, 0.88];
    const prev = this.padStates.get(car) ?? -1;
    for (let i = 0; i < pads.length; i++) {
      if (prev !== i && Math.abs(car.s - pads[i]) < 0.012 && Math.abs(car.lat) < 44) {
        car.boost();
        if (car.isPlayer) this.note('NITRO!');
        this.padStates.set(car, i);
        return;
      }
    }
    void padIndex;
  }
}

/** Format milliseconds as M:SS.mmm. */
export function formatMs(ms) {
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const rest = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(rest).padStart(3, '0')}`;
}

/** Speed in km/h for the HUD: world units map to ~0.55 km/h each. */
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.55);
}
