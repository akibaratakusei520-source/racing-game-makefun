// CINDER LOOP — screenshot scenes behind ?shot=cover|race|duel|finish.
// Each scene sets up a real race state (a fresh seeded race, real cars on
// the grid or mid-lap, real nitro, real skid marks) and then the render loop
// draws it. Nothing here draws a picture: the frame is what the game itself
// looks like at that moment, so the same seed always gives the same frame.

import { TRACK } from './config.js';
import { TRACK_LENGTH, pointAt } from './track.js';
import { Race } from './cars.js';
import { addSkid, addSmoke } from './render.js';

/**
 * Put a car at progress `s` of lap `lap`, `lat` units off the centreline,
 * rolling at `speed`. Lap timing is faked consistently: the lap began
 * `lapTime` seconds ago, so the HUD's lap counter and times read true.
 */
function placeCarAtS(car, s, lap, lat, speed, lapTime) {
  const p = pointAt(s);
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  car.x = p.x + nx * lat;
  car.y = p.y + ny * lat;
  car.heading = p.heading;
  car.speed = speed;
  car.s = s;
  car.lat = lat;
  car.lap = lap;
  car.lapStart = lapTime;
  car.totalProgress = (lap - 1) * TRACK_LENGTH + s * TRACK_LENGTH;
  car.checkpointsHit = TRACK.checkpoints.filter((c) => c < s).length;
  car.offroad = Math.abs(lat) > TRACK.roadHalfWidth - 4;
}

export function stageShot(race, name) {
  if (name === 'race') {
    // Mid-race, lap 2: the player is P3 in the pack, doing 200+ km/h on
    // the back straight, nitro about to fire.
    race.state = 'racing';
    race.time = 27.4;
    const line = [
      [0.562, 2, 18, 470],
      [0.571, 2, -20, 485],
      [0.58, 2, 26, 490],
      [0.545, 2, 0, 462],
      [0.538, 2, -30, 455],
      [0.53, 2, 14, 450],
    ];
    race.cars.forEach((car, i) => {
      const [s, lap, lat, speed] = line[i];
      placeCarAtS(car, s, lap, lat, speed, 13.8);
      car.bestLapMs = 14800 + i * 340;
      car.lastLapMs = 15200 + i * 260;
    });
    race.player.nitro = 1.2;
    race.note('Lap 2 — last 0:15.204');
    return race;
  }

  if (name === 'duel') {
    // The hairpin: the player dives inside VEX, drifting, smoke up.
    // The hairpin sits near s = 0.40, at the top-right of the circuit.
    race.state = 'racing';
    race.time = 41.6;
    const line = [
      [0.398, 3, 24, 390],
      [0.405, 3, -18, 402],
      [0.389, 3, -32, 375],
      [0.412, 3, 28, 410],
      [0.382, 3, 8, 368],
      [0.419, 3, -8, 415],
    ];
    race.cars.forEach((car, i) => {
      const [s, lap, lat, speed] = line[i];
      placeCarAtS(car, s, lap, lat, speed, 13.1);
      car.bestLapMs = 14100 + i * 310;
    });
    const p = race.player;
    p.drifting = true;
    p.skid = 0.9;
    for (let i = 0; i < 14; i++) {
      const bx = p.x - Math.cos(p.heading) * (10 + i * 3);
      const by = p.y - Math.sin(p.heading) * (10 + i * 3);
      addSkid(bx, by, p.heading);
      if (i % 3 === 0) addSmoke(bx, by);
    }
    addSmoke(p.x - Math.cos(p.heading) * 22, p.y - Math.sin(p.heading) * 22);
    race.note('Lap 3 — inside at the hairpin!');
    return race;
  }

  if (name === 'finish') {
    // Results: a full race, decided. The player took P2 after a last-lap
    // fight; the table shows the whole field and the times.
    race.state = 'finished';
    race.time = 46.8;
    const order = [1, 0, 2, 3, 4, 5]; // VEX wins, player P2
    const times = [45200, 46900, 48100, 49300, 50100, 51800];
    race.cars.forEach((car) => {
      car.finished = true;
      car.lap = TRACK.laps + 1;
    });
    order.forEach((carIndex, pos) => {
      const car = race.cars[carIndex];
      car.finishMs = times[pos];
      car.bestLapMs = 14200 + pos * 260;
      car.totalProgress = TRACK.laps * TRACK_LENGTH + (6 - pos) * 40;
    });
    race.player.finishMs = times[1];
    race.winner = race.cars[1];
    return race;
  }

  // Default: cover — the cars sit on the grid behind the chequered line,
  // the title overlay on top, the HUD on show.
  return race;
}

/** A fresh race staged for the named shot. */
export function raceForShot(name, seed = 1) {
  const race = new Race(seed);
  return stageShot(race, name);
}
