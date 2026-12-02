// CINDER LOOP — the game loop.
// main.js: wires input, race, audio and rendering together. The screens
// are title -> countdown -> racing -> finished, with P to pause and R to
// restart. With ?shot=<name> in the URL the game stages that screenshot
// scene and freezes it: no updates, one deterministic frame.
//
// The camera follows the player with a little lookahead in the direction
// of travel, clamped to the world so the frame never shows past the desert.

import { VIEW } from './config.js';
import { Race } from './cars.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { TRACK_BOUNDS } from './track.js';
import {
  addDust,
  addSkid,
  addSmoke,
  addSpark,
  buildBackground,
  drawCountdown,
  drawFinished,
  drawHUD,
  drawPaused,
  drawTitle,
  drawWorld,
} from './render.js';
import { raceForShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 1) || 1;

const input = createInput();
const audio = createAudio();
buildBackground(seed);

let race = shotName ? raceForShot(shotName, seed) : new Race(seed);
let screen = shotName
  ? shotName === 'cover' ? 'title' : shotName === 'finish' ? 'finished' : 'shot'
  : 'title';
let paused = false;
let camera = { x: race.player.x - VIEW.width / 2, y: race.player.y - VIEW.height / 2 };
let lastBeep = 0;
let lastLapNoted = 0;
let lastTime = performance.now();

function clampCamera() {
  const bw = TRACK_BOUNDS.maxX - TRACK_BOUNDS.minX;
  const bh = TRACK_BOUNDS.maxY - TRACK_BOUNDS.minY;
  const tx = race.player.x + Math.cos(race.player.heading) * race.player.speed * 0.22 - VIEW.width / 2;
  const ty = race.player.y + Math.sin(race.player.heading) * race.player.speed * 0.22 - VIEW.height / 2;
  const k = 1 - Math.pow(0.001, 1 / 60);
  camera.x += (tx - camera.x) * k;
  camera.y += (ty - camera.y) * k;
  camera.x = Math.max(TRACK_BOUNDS.minX, Math.min(TRACK_BOUNDS.maxX - VIEW.width, camera.x));
  camera.y = Math.max(TRACK_BOUNDS.minY, Math.min(TRACK_BOUNDS.maxY - VIEW.height, camera.y));
  void bw;
  void bh;
}

function startRace() {
  race = new Race(seed);
  screen = 'countdown';
  paused = false;
  lastBeep = 0;
  lastLapNoted = 0;
  camera = { x: race.player.x - VIEW.width / 2, y: race.player.y - VIEW.height / 2 };
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (screen === 'shot') {
    // Frozen scene: draw once per frame, never advance the race.
    drawFrame(0);
    requestAnimationFrame(frame);
    return;
  }

  if (input.consume('restart')) startRace();
  if (input.consume('mute')) audio.toggleMute();
  if (input.consume('pause') && (screen === 'racing' || screen === 'paused')) {
    paused = !paused;
    screen = paused ? 'paused' : 'racing';
  }

  if (screen === 'title') {
    audio.ensure();
    if (input.consume('start')) startRace();
  } else if (screen === 'countdown') {
    audio.ensure();
    const n = Math.ceil(race.countdown);
    if (n !== lastBeep && n > 0) {
      lastBeep = n;
      audio.countdown(false);
    }
    race.update({ throttle: 0, brake: 0, steer: 0, drift: false }, dt);
    if (race.state === 'racing') {
      screen = 'racing';
      audio.countdown(true);
    }
  } else if (screen === 'racing' && !paused) {
    const drive = input.read();
    race.update(drive, dt);
    const p = race.player;
    // Countdown beeps are done; lap chimes and nitro whooshes here.
    if (p.lap !== lastLapNoted) {
      if (lastLapNoted !== 0) audio.checkpoint();
      lastLapNoted = p.lap;
    }
    if (p.nitro > 0 && p.nitroCooldown > 2.5) audio.nitro();
    // Dust, smoke and skid marks from what the tyres are doing.
    if (p.offroad && Math.abs(p.speed) > 60) addDust(p.x, p.y, 2);
    if (p.drifting) {
      addSmoke(p.x - Math.cos(p.heading) * 14, p.y - Math.sin(p.heading) * 14);
      const bx = p.x - Math.cos(p.heading) * 12;
      const by = p.y - Math.sin(p.heading) * 12;
      addSkid(bx - Math.sin(p.heading) * 9, by + Math.cos(p.heading) * 9, p.heading);
      addSkid(bx + Math.sin(p.heading) * 9, by - Math.cos(p.heading) * 9, p.heading);
    }
    // A scrape on the road edge throws sparks.
    if (Math.abs(p.lat) > 62 && Math.abs(p.speed) > 240) {
      addSpark(p.x, p.y);
    }
    audio.update(p.speed, p.topSpeed, p.skid, true);
    if (race.state === 'finished') {
      screen = 'finished';
      audio.finish();
    }
  } else if (screen === 'finished') {
    audio.update(0, 1, 0, false);
  }

  drawFrame(dt);
  requestAnimationFrame(frame);
}

function drawFrame(dt) {
  clampCamera();
  ctx.save();
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  ctx.translate(-Math.round(camera.x), -Math.round(camera.y));
  drawWorld(ctx, race, camera, screen === 'shot' ? 0 : dt);
  ctx.restore();

  if (screen === 'title' || shotName === 'cover') {
    drawHUD(ctx, race, VIEW.width, VIEW.height);
    drawTitle(ctx, race, VIEW.width, VIEW.height);
  } else if (screen === 'countdown') {
    drawHUD(ctx, race, VIEW.width, VIEW.height);
    drawCountdown(ctx, race.countdown, VIEW.width, VIEW.height);
  } else if (screen === 'racing' || screen === 'paused' || screen === 'shot' || screen === 'finished') {
    drawHUD(ctx, race, VIEW.width, VIEW.height);
    if (screen === 'paused') drawPaused(ctx, VIEW.width, VIEW.height);
    if (screen === 'finished') drawFinished(ctx, race, VIEW.width, VIEW.height);
  }
}

requestAnimationFrame(frame);
