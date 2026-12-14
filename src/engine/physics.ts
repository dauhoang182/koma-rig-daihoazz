import type { MotionId, PhysicsState, RigParams } from '../types/rig';

export function createInitialPhysicsState(): PhysicsState {
  return {
    hairL: { angle: 0, vel: 0 },
    hairR: { angle: 0, vel: 0 },
    bangs: { angle: 0, vel: 0 },
    backHair: { angle: 0, vel: 0 },
    skirtFront: { angle: 0, vel: 0 },
    skirtBack: { angle: 0, vel: 0 },
    accessory: { angle: 0, vel: 0 },
    hairLTip: { angle: 0, vel: 0 },
    hairRTip: { angle: 0, vel: 0 },
    backHairTip: { angle: 0, vel: 0 },
    skirtFrontTip: { angle: 0, vel: 0 },
    skirtBackTip: { angle: 0, vel: 0 },
    bust: { offsetY: 0, velY: 0, offsetX: 0, velX: 0 },
    bounce: { offsetY: 0, velY: 0 },
    prevAngleX: 0,
    prevAngleY: 0,
    prevAngleZ: 0,
    prevBodyX: 0,
    windPhase: 0,
    windGust: 0,
  };
}

/** Deterministic smooth 1D value noise in [-1..1] for organic non-robotic wind gusts (0-GC). */
function hash1D(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2 - 1;
}

function smoothNoise1D(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1D(i) * (1 - u) + hash1D(i + 1) * u;
}

function sampleOrganicGust(phase: number, seedOffset: number): { gust: number; envelope: number } {
  const t = phase * 0.42 + seedOffset;
  // Slow gust envelope: calm lulls -> rising swell -> gust peak -> gentle settle
  const envRaw = 0.5 + 0.5 * smoothNoise1D(t * 0.55 + 3.7);
  const envelope = 0.25 + 0.95 * Math.pow(envRaw, 1.45);
  // Multi-octave organic turbulence
  const n1 = smoothNoise1D(t * 1.15);
  const n2 = smoothNoise1D(t * 2.45 + 11.3) * 0.45;
  const n3 = smoothNoise1D(t * 4.8 + 23.1) * 0.2;
  const directionalBias = 0.42 * envelope;
  const gust = directionalBias + (n1 + n2 + n3) * 0.36 * envelope;
  return { gust, envelope };
}

/**
 * Trigger a cute vertical bounce ("ぴょん") impulse with secondary hair, skirt & bust recoil.
 */
export function triggerBounceImpulse(state: PhysicsState, strength = 1.0): void {
  state.bounce.velY = -1.75 * strength;
  state.bust.velY = 0.85 * strength;
  state.hairL.vel += (Math.random() > 0.5 ? 1 : -1) * 1.1 * strength;
  state.hairR.vel += (Math.random() > 0.5 ? -1 : 1) * 1.1 * strength;
  state.skirtFront.vel += (Math.random() > 0.5 ? 1 : -1) * 0.9 * strength;
  state.skirtBack.vel += (Math.random() > 0.5 ? -1 : 1) * 1.1 * strength;
  state.accessory.vel += 1.25 * strength;
}

/**
 * Advance spring-damper pendulum physics for hair, bangs, twin-tails, bust, and bounce.
 */
export function stepPhysics(
  state: PhysicsState,
  params: RigParams,
  dt: number,
  enabled: boolean
): void {
  const clampedDt = Math.min(Math.max(dt, 0.001), 0.04);

  // Compute angular velocities from parameter deltas
  const velX = (params.angleX - state.prevAngleX) / clampedDt;
  const velY = (params.angleY - state.prevAngleY) / clampedDt;
  const velZ = (params.angleZ - state.prevAngleZ) / clampedDt;
  const velBodyX = (params.bodyAngleX - state.prevBodyX) / clampedDt;

  state.prevAngleX = params.angleX;
  state.prevAngleY = params.angleY;
  state.prevAngleZ = params.angleZ;
  state.prevBodyX = params.bodyAngleX;

  // Vertical click bounce spring
  {
    const k = 170;
    const d = 14.5;
    const acc = -k * state.bounce.offsetY - d * state.bounce.velY;
    state.bounce.velY += acc * clampedDt;
    state.bounce.offsetY += state.bounce.velY * clampedDt;
    if (Math.abs(state.bounce.offsetY) < 0.0005 && Math.abs(state.bounce.velY) < 0.001) {
      state.bounce.offsetY = 0;
      state.bounce.velY = 0;
    }
  }

  const rawMix = (params as unknown as { physicsMix?: number }).physicsMix;
  const physicsMix = rawMix !== undefined ? Math.max(0, Math.min(1, rawMix)) : 1;

  if (!enabled || params.physicsStrength <= 0.001 || physicsMix <= 0.001) {
    // Smooth decay back to neutral
    const decay = Math.exp(-8 * clampedDt);
    state.hairL.angle *= decay;
    state.hairL.vel *= decay;
    state.hairR.angle *= decay;
    state.hairR.vel *= decay;
    state.bangs.angle *= decay;
    state.bangs.vel *= decay;
    state.backHair.angle *= decay;
    state.backHair.vel *= decay;
    state.skirtFront.angle *= decay;
    state.skirtFront.vel *= decay;
    state.skirtBack.angle *= decay;
    state.skirtBack.vel *= decay;
    state.accessory.angle *= decay;
    state.accessory.vel *= decay;
    state.hairLTip.angle *= decay;
    state.hairLTip.vel *= decay;
    state.hairRTip.angle *= decay;
    state.hairRTip.vel *= decay;
    state.backHairTip.angle *= decay;
    state.backHairTip.vel *= decay;
    state.skirtFrontTip.angle *= decay;
    state.skirtFrontTip.vel *= decay;
    state.skirtBackTip.angle *= decay;
    state.skirtBackTip.vel *= decay;
    state.bust.offsetY *= decay;
    state.bust.offsetX *= decay;
    state.windGust *= decay;
    return;
  }

  state.windPhase += clampedDt * (1.75 + params.wind * 1.55);
  const orgL = sampleOrganicGust(state.windPhase, 0.0);
  const orgR = sampleOrganicGust(state.windPhase * 0.96, 4.17);
  state.windGust = params.wind * orgL.envelope;
  const gustL = params.wind * orgL.gust;
  const gustR = params.wind * orgR.gust;

  const physScale = params.physicsStrength * physicsMix;
  const hairScale = params.hairPhysics * physScale;
  const bustScale = params.bustPhysics * physScale;

  // Target gravity pull from head tilt (AngleZ) + inertial impulse from head motion
  const gravityTilt = -params.angleZ * 0.032;
  const inertiaX = (-velX * 0.0042 - velZ * 0.0048 - velBodyX * 0.008) * hairScale;
  const bounceRecoil = -state.bounce.velY * 0.18;

  // Left twin-tail / side hair pendulum
  stepPendulum(
    state.hairL,
    gravityTilt + gustL * 0.42 * hairScale + inertiaX + bounceRecoil * 0.35,
    46,
    5.2,
    clampedDt
  );

  // Right twin-tail / side hair pendulum (slightly different stiffness for natural asymmetry)
  stepPendulum(
    state.hairR,
    gravityTilt + gustR * 0.42 * hairScale + inertiaX * 0.95 - bounceRecoil * 0.35,
    42,
    4.9,
    clampedDt
  );

  // Front bangs pendulum (stiffer, quicker settle)
  stepPendulum(
    state.bangs,
    gravityTilt * 0.55 + gustL * 0.24 * hairScale + inertiaX * 0.55,
    78,
    7.8,
    clampedDt
  );

  // Back hair pendulum (heavier, slower sway)
  stepPendulum(
    state.backHair,
    gravityTilt * 0.8 + gustR * 0.32 * hairScale + inertiaX * 0.72,
    30,
    4.4,
    clampedDt
  );

  // Skirt front & rear cloth pendulums (driven by body sway, wind gusts & vertical bounce!)
  const skirtBodyInertia = (-velBodyX * 0.016 - params.bodyAngleZ * 0.04) * physScale;
  stepPendulum(
    state.skirtFront,
    skirtBodyInertia + gustL * 0.55 * physScale + bounceRecoil * 0.25,
    36,
    4.6,
    clampedDt
  );
  stepPendulum(
    state.skirtBack,
    skirtBodyInertia * 1.15 + gustR * 0.72 * physScale - bounceRecoil * 0.3,
    24,
    3.8,
    clampedDt
  );

  // Hair accessory / ribbon brooch pendulum (crisp springy secondary bounce)
  stepPendulum(
    state.accessory,
    gravityTilt * 0.75 + gustL * 0.48 * hairScale + inertiaX * 0.9 + bounceRecoil * 0.45,
    62,
    6.0,
    clampedDt
  );

  // Coupled 2nd-segment tip pendulums (S-curve follow-through: tip lags behind root & whips on stop!)
  stepPendulum(
    state.hairLTip,
    state.hairL.angle * 1.22 - state.hairL.vel * 0.085 + gustL * 0.34 * hairScale,
    24,
    3.4,
    clampedDt
  );
  stepPendulum(
    state.hairRTip,
    state.hairR.angle * 1.22 - state.hairR.vel * 0.085 + gustR * 0.34 * hairScale,
    22,
    3.2,
    clampedDt
  );
  stepPendulum(
    state.backHairTip,
    state.backHair.angle * 1.18 - state.backHair.vel * 0.095 + gustR * 0.28 * hairScale,
    18,
    3.0,
    clampedDt
  );
  stepPendulum(
    state.skirtFrontTip,
    state.skirtFront.angle * 1.2 - state.skirtFront.vel * 0.08 + gustL * 0.42 * physScale,
    21,
    3.3,
    clampedDt
  );
  stepPendulum(
    state.skirtBackTip,
    state.skirtBack.angle * 1.25 - state.skirtBack.vel * 0.09 + gustR * 0.52 * physScale,
    16,
    2.9,
    clampedDt
  );

  // Bust / torso accessory secondary spring
  {
    const targetY = (state.bounce.velY * 0.08 + velY * 0.0005 + params.breath * 0.015) * bustScale;
    const targetX = (-velBodyX * 0.0018 - velX * 0.0004) * bustScale;
    const k = 125;
    const d = 9.5;
    const accY = k * (targetY - state.bust.offsetY) - d * state.bust.velY;
    const accX = k * (targetX - state.bust.offsetX) - d * state.bust.velX;
    state.bust.velY += accY * clampedDt;
    state.bust.offsetY += state.bust.velY * clampedDt;
    state.bust.velX += accX * clampedDt;
    state.bust.offsetX += state.bust.velX * clampedDt;
  }
}

function stepPendulum(
  p: { angle: number; vel: number },
  target: number,
  stiffness: number,
  damping: number,
  dt: number
): void {
  const clampedTarget = Math.max(-1.6, Math.min(1.6, target));
  const acc = stiffness * (clampedTarget - p.angle) - damping * p.vel;
  p.vel += acc * dt;
  p.angle += p.vel * dt;
  p.angle = Math.max(-1.8, Math.min(1.8, p.angle));
}

/**
 * Evaluates procedural motion timeline overrides at normalized progress t in [0, 1].
 */
export function evaluateMotion(motionId: MotionId, t: number): Partial<RigParams> {
  const env = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI); // Smooth fade in/out envelope
  switch (motionId) {
    case 'nod': {
      const wave = Math.sin(t * Math.PI * 4) * env;
      return {
        angleY: -14 * Math.abs(wave) + 4 * env,
        bodyAngleZ: wave * 1.4,
        eyeLOpen: 1 - 0.15 * Math.max(0, -wave),
        eyeROpen: 1 - 0.15 * Math.max(0, -wave),
      };
    }
    case 'tilt': {
      const wave = Math.sin(t * Math.PI * 1.5);
      return {
        angleZ: 18 * wave * env,
        angleX: 7 * wave * env,
        bodyAngleZ: 3.5 * wave * env,
        browY: 0.25 * env,
        eyeBallX: -0.25 * wave * env,
      };
    }
    case 'talk': {
      const syllables =
        0.5 +
        0.5 *
          Math.sin(t * Math.PI * 16) *
          Math.cos(t * Math.PI * 5.5);
      return {
        mouthOpenY: Math.max(0, Math.min(1, syllables * 0.85 * env)),
        angleY: Math.sin(t * Math.PI * 6) * 4.5 * env,
        angleZ: Math.cos(t * Math.PI * 4) * 4 * env,
        browY: 0.2 * Math.sin(t * Math.PI * 8) * env,
      };
    }
    case 'breeze': {
      return {
        wind: 1.75 * env + 0.35,
        angleZ: -6 * Math.sin(t * Math.PI * 2) * env,
        angleX: 6 * Math.sin(t * Math.PI) * env,
        eyeLOpen: 1 - 0.3 * env,
        eyeROpen: 1 - 0.3 * env,
      };
    }
    case 'bounce': {
      const hop = Math.sin(t * Math.PI * 3) * (1 - t);
      return {
        angleY: hop * 10,
        angleZ: Math.sin(t * Math.PI * 2) * 8 * env,
        mouthOpenY: 0.45 * env,
        browY: 0.4 * env,
      };
    }
  }
}

// ============================================================================
// Bake Physics to Timeline (30 floats / frame, 0-GC runtime sampling)
// ============================================================================

const BAKED_STRIDE = 30;

export interface BakedPhysicsTrack {
  fps: number;
  durationSec: number;
  frameCount: number;
  data: Float32Array;
}

function packPhysicsFrame(data: Float32Array, offset: number, s: PhysicsState): void {
  data[offset] = s.hairL.angle;
  data[offset + 1] = s.hairL.vel;
  data[offset + 2] = s.hairR.angle;
  data[offset + 3] = s.hairR.vel;
  data[offset + 4] = s.bangs.angle;
  data[offset + 5] = s.bangs.vel;
  data[offset + 6] = s.backHair.angle;
  data[offset + 7] = s.backHair.vel;
  data[offset + 8] = s.skirtFront.angle;
  data[offset + 9] = s.skirtFront.vel;
  data[offset + 10] = s.skirtBack.angle;
  data[offset + 11] = s.skirtBack.vel;
  data[offset + 12] = s.accessory.angle;
  data[offset + 13] = s.accessory.vel;
  data[offset + 14] = s.bust.offsetY;
  data[offset + 15] = s.bust.offsetX;
  data[offset + 16] = s.bounce.offsetY;
  data[offset + 17] = s.bounce.velY;
  data[offset + 18] = s.windPhase;
  data[offset + 19] = s.hairLTip.angle;
  data[offset + 20] = s.hairLTip.vel;
  data[offset + 21] = s.hairRTip.angle;
  data[offset + 22] = s.hairRTip.vel;
  data[offset + 23] = s.backHairTip.angle;
  data[offset + 24] = s.backHairTip.vel;
  data[offset + 25] = s.skirtFrontTip.angle;
  data[offset + 26] = s.skirtFrontTip.vel;
  data[offset + 27] = s.skirtBackTip.angle;
  data[offset + 28] = s.skirtBackTip.vel;
  data[offset + 29] = s.windGust;
}

export function bakePhysicsTimeline(opts: {
  durationSec: number;
  fps?: number;
  enabled: boolean;
  evaluateParamsAt: (timeSec: number) => RigParams;
  warmUpLoop?: boolean;
}): BakedPhysicsTrack {
  const fps = Math.max(15, Math.min(120, Math.round(opts.fps ?? 60)));
  const durationSec = Math.max(0.1, opts.durationSec);
  const dt = 1 / fps;
  const frameCount = Math.max(2, Math.ceil(durationSec * fps) + 1);
  const data = new Float32Array(frameCount * BAKED_STRIDE);

  const sim = createInitialPhysicsState();
  const initT = opts.warmUpLoop ? Math.max(0, durationSec - 1.5) : 0;
  const initParams = opts.evaluateParamsAt(initT);
  sim.prevAngleX = initParams.angleX;
  sim.prevAngleY = initParams.angleY;
  sim.prevAngleZ = initParams.angleZ;
  sim.prevBodyX = initParams.bodyAngleX;

  if (opts.warmUpLoop) {
    const warmSteps = Math.max(1, Math.round(1.5 * fps));
    const warmStart = durationSec - 1.5;
    for (let wi = 0; wi < warmSteps; wi++) {
      const rawT = warmStart + wi * dt;
      const wrappedT = ((rawT % durationSec) + durationSec) % durationSec;
      stepPhysics(sim, opts.evaluateParamsAt(wrappedT), dt, opts.enabled);
    }
  }

  for (let f = 0; f < frameCount; f++) {
    const t = Math.min(durationSec, f * dt);
    if (f > 0 || opts.warmUpLoop) {
      stepPhysics(sim, opts.evaluateParamsAt(t), dt, opts.enabled);
    }
    packPhysicsFrame(data, f * BAKED_STRIDE, sim);
  }

  return { fps, durationSec, frameCount, data };
}

export function sampleBakedPhysics(
  track: BakedPhysicsTrack,
  timeSec: number,
  out: PhysicsState,
  physicsMix = 1
): void {
  if (track.frameCount <= 0) return;
  const mix = physicsMix < 0 ? 0 : physicsMix > 1 ? 1 : physicsMix;
  const clampedT =
    timeSec < 0 ? 0 : timeSec > track.durationSec ? track.durationSec : timeSec;
  const exactFrame = clampedT * track.fps;
  const f0 = Math.min(track.frameCount - 1, Math.max(0, Math.floor(exactFrame)));
  const f1 = Math.min(track.frameCount - 1, f0 + 1);
  const alpha = exactFrame - f0;

  const d = track.data;
  const o0 = f0 * BAKED_STRIDE;
  const o1 = f1 * BAKED_STRIDE;

  out.hairL.angle = (d[o0] + (d[o1] - d[o0]) * alpha) * mix;
  out.hairL.vel = (d[o0 + 1] + (d[o1 + 1] - d[o0 + 1]) * alpha) * mix;
  out.hairR.angle = (d[o0 + 2] + (d[o1 + 2] - d[o0 + 2]) * alpha) * mix;
  out.hairR.vel = (d[o0 + 3] + (d[o1 + 3] - d[o0 + 3]) * alpha) * mix;
  out.bangs.angle = (d[o0 + 4] + (d[o1 + 4] - d[o0 + 4]) * alpha) * mix;
  out.bangs.vel = (d[o0 + 5] + (d[o1 + 5] - d[o0 + 5]) * alpha) * mix;
  out.backHair.angle = (d[o0 + 6] + (d[o1 + 6] - d[o0 + 6]) * alpha) * mix;
  out.backHair.vel = (d[o0 + 7] + (d[o1 + 7] - d[o0 + 7]) * alpha) * mix;
  out.skirtFront.angle = (d[o0 + 8] + (d[o1 + 8] - d[o0 + 8]) * alpha) * mix;
  out.skirtFront.vel = (d[o0 + 9] + (d[o1 + 9] - d[o0 + 9]) * alpha) * mix;
  out.skirtBack.angle = (d[o0 + 10] + (d[o1 + 10] - d[o0 + 10]) * alpha) * mix;
  out.skirtBack.vel = (d[o0 + 11] + (d[o1 + 11] - d[o0 + 11]) * alpha) * mix;
  out.accessory.angle = (d[o0 + 12] + (d[o1 + 12] - d[o0 + 12]) * alpha) * mix;
  out.accessory.vel = (d[o0 + 13] + (d[o1 + 13] - d[o0 + 13]) * alpha) * mix;
  out.bust.offsetY = (d[o0 + 14] + (d[o1 + 14] - d[o0 + 14]) * alpha) * mix;
  out.bust.offsetX = (d[o0 + 15] + (d[o1 + 15] - d[o0 + 15]) * alpha) * mix;
  out.bounce.offsetY = (d[o0 + 16] + (d[o1 + 16] - d[o0 + 16]) * alpha) * mix;
  out.bounce.velY = (d[o0 + 17] + (d[o1 + 17] - d[o0 + 17]) * alpha) * mix;
  out.windPhase = d[o0 + 18] + (d[o1 + 18] - d[o0 + 18]) * alpha;
  out.hairLTip.angle = (d[o0 + 19] + (d[o1 + 19] - d[o0 + 19]) * alpha) * mix;
  out.hairLTip.vel = (d[o0 + 20] + (d[o1 + 20] - d[o0 + 20]) * alpha) * mix;
  out.hairRTip.angle = (d[o0 + 21] + (d[o1 + 21] - d[o0 + 21]) * alpha) * mix;
  out.hairRTip.vel = (d[o0 + 22] + (d[o1 + 22] - d[o0 + 22]) * alpha) * mix;
  out.backHairTip.angle = (d[o0 + 23] + (d[o1 + 23] - d[o0 + 23]) * alpha) * mix;
  out.backHairTip.vel = (d[o0 + 24] + (d[o1 + 24] - d[o0 + 24]) * alpha) * mix;
  out.skirtFrontTip.angle = (d[o0 + 25] + (d[o1 + 25] - d[o0 + 25]) * alpha) * mix;
  out.skirtFrontTip.vel = (d[o0 + 26] + (d[o1 + 26] - d[o0 + 26]) * alpha) * mix;
  out.skirtBackTip.angle = (d[o0 + 27] + (d[o1 + 27] - d[o0 + 27]) * alpha) * mix;
  out.skirtBackTip.vel = (d[o0 + 28] + (d[o1 + 28] - d[o0 + 28]) * alpha) * mix;
  out.windGust = (d[o0 + 29] + (d[o1 + 29] - d[o0 + 29]) * alpha) * mix;
}
