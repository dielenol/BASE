import { ORBIT_RINGS } from "./orbit-geometry";

export interface FlowGeometry {
  width: number;
  height: number;
  /** Orbit center in canvas CSS pixels. */
  centerX: number;
  centerY: number;
  /** Canvas CSS pixels per orbit viewBox unit; 0 until the orbit stage is measured. */
  scale: number;
}

export interface FlowPointer {
  x: number;
  y: number;
  /** 1 while the pointer stirs the scene, easing to 0 after it leaves. */
  strength: number;
}

export interface FlowStepOptions {
  /** 0 keeps every particle drifting freely, 1 lets the orbit bands capture them. */
  gather: number;
  pointer?: FlowPointer | null;
}

export interface FlowSimulationOptions {
  count: number;
  trailLength: number;
  seed?: number;
}

export interface FlowSimulation {
  readonly count: number;
  readonly trailLength: number;
  resize(geometry: FlowGeometry): void;
  step(delta: number, elapsed: number, options: FlowStepOptions): void;
  pulse(x: number, y: number): void;
  draw(context: CanvasRenderingContext2D): void;
  /** Paints a settled long-exposure frame for reduced motion. */
  drawStill(context: CanvasRenderingContext2D): void;
  /** Mean distance between banded particles and their target radius, in ring radii. */
  ringError(): number;
}

interface BandShape {
  rx: number;
  ry: number;
  tilt: number;
  direction: 1 | -1;
  /** Particle revolution time; faster than the domain nodes so the flow reads as a current. */
  period: number;
}

interface ResolvedBand {
  rx: number;
  aspect: number;
  cos: number;
  sin: number;
  direction: number;
  speed: number;
}

const BANDS: readonly BandShape[] = [
  ...ORBIT_RINGS.map((ring, index) => ({ ...ring, period: 13_000 + index * 2_500 })),
  // A wide halo gathers dust from the whole hero before it settles into the drawn rings.
  { rx: 330, ry: 158, tilt: -8, direction: 1, period: 21_000 },
];
/** Cumulative band weights; particles past the last weight stay free-floating dust. */
const BAND_WEIGHTS = [0.34, 0.6, 0.75, 0.9] as const;
/** Silver dust, pale light and a few white sparks; additive blending lets dense rings glow. */
const TONES = [
  { rgb: "150, 150, 148", alpha: 0.42, width: 1.1 },
  { rgb: "222, 222, 220", alpha: 0.6, width: 1.35 },
  { rgb: "255, 255, 255", alpha: 0.9, width: 1.6 },
] as const;
const TONE_WEIGHTS = [0.5, 0.92] as const;
/** Fragments still travelling toward a ring, and loose dust, stay dim so the rings read first. */
const TRANSIT_ALPHA = 0.24;
/** Soft halo drawn under the freshest part of each ringed trail. */
const GLOW = { segments: 6, width: 4.5, alpha: 0.1 } as const;
/** Share of respawns that re-enter as scattered fragments instead of joining their ring. */
const SCATTERED_RESPAWN = 0.16;
const DRIFT_SPEED = 0.032;
const SPRING = 0.0005;
/** Cap on the inward pull so distant fragments spiral in instead of snapping to a ring. */
const MAX_APPROACH_SPEED = 0.12;
const INERTIA = 0.0042;
const POINTER_RADIUS = 150;
const PULSE_RADIUS = 240;
const EDGE_MARGIN = 48;
const MAX_STEP = 34;

export function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function flowParticleCount(width: number, height: number, coarsePointer: boolean) {
  const density = coarsePointer ? 1 / 2_600 : 1 / 1_900;
  const max = coarsePointer ? 320 : 700;
  return Math.round(Math.min(max, Math.max(160, width * height * density)));
}

/** Eases the scattered opening into the orbit flow shortly after the headline settles. */
export function gatherProgress(elapsed: number) {
  const progress = Math.min(1, Math.max(0, (elapsed - 400) / 2_200));
  return progress * progress * (3 - 2 * progress);
}

export function createFlowSimulation({ count, trailLength, seed = 20_260_928 }: FlowSimulationOptions): FlowSimulation {
  let random = createRandom(seed);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const vx = new Float32Array(count);
  const vy = new Float32Array(count);
  const age = new Float32Array(count);
  const life = new Float32Array(count);
  const radius = new Float32Array(count);
  const speed = new Float32Array(count);
  const drift = new Float32Array(count);
  const band = new Int8Array(count);
  const tone = new Uint8Array(count);
  const fading = new Uint8Array(count);
  const onRing = new Uint8Array(count);
  const trail = new Float32Array(count * trailLength * 2);
  const members: number[][] = TONES.map(() => []);
  const strokeStyles = [1, TRANSIT_ALPHA].map((emphasis) =>
    TONES.map(({ rgb, alpha }) =>
      Array.from({ length: trailLength - 1 }, (_, segment) =>
        `rgba(${rgb}, ${(emphasis * alpha * ((segment + 1) / (trailLength - 1)) ** 1.6).toFixed(3)})`,
      ),
    ),
  );
  const glowStyles = TONES.map(({ rgb }) => `rgba(${rgb}, ${GLOW.alpha})`);
  const glowSegments = Math.min(GLOW.segments, trailLength - 1);
  let geometry: FlowGeometry = { width: 0, height: 0, centerX: 0, centerY: 0, scale: 0 };
  let bands: ResolvedBand[] = [];
  let head = 0;

  for (let index = 0; index < count; index += 1) {
    const bandRoll = random();
    band[index] = BAND_WEIGHTS.findIndex((weight) => bandRoll < weight);
    const toneRoll = random();
    tone[index] = toneRoll < TONE_WEIGHTS[0] ? 0 : toneRoll < TONE_WEIGHTS[1] ? 1 : 2;
    members[tone[index]].push(index);
    // Sum of two uniforms keeps most particles on the ring line while letting some stray.
    radius[index] = 1 + (random() + random() - 1) * 0.1;
    speed[index] = 0.72 + random() * 0.56;
    drift[index] = 0.6 + random() * 0.8;
  }

  function spawn(index: number, scattered: boolean) {
    const ring = band[index] >= 0 && geometry.scale > 0 ? bands[band[index]] : undefined;
    let spawnX = random() * geometry.width;
    let spawnY = random() * geometry.height;
    if (ring && !scattered) {
      const angle = random() * Math.PI * 2;
      const u = Math.cos(angle) * ring.rx * radius[index];
      const v = (Math.sin(angle) * ring.rx * radius[index]) / ring.aspect;
      spawnX = geometry.centerX + u * ring.cos - v * ring.sin;
      spawnY = geometry.centerY + u * ring.sin + v * ring.cos;
    }
    x[index] = spawnX;
    y[index] = spawnY;
    const heading = random() * Math.PI * 2;
    vx[index] = Math.cos(heading) * DRIFT_SPEED;
    vy[index] = Math.sin(heading) * DRIFT_SPEED;
    age[index] = 0;
    life[index] = 5_000 + random() * 8_000;
    fading[index] = 0;
    onRing[index] = 0;
    for (let slot = 0; slot < trailLength; slot += 1) {
      const offset = (index * trailLength + slot) * 2;
      trail[offset] = spawnX;
      trail[offset + 1] = spawnY;
    }
  }

  function resolveBands() {
    bands = BANDS.map((shape) => {
      const tilt = (shape.tilt * Math.PI) / 180;
      const rx = shape.rx * geometry.scale;
      return {
        rx,
        aspect: shape.rx / shape.ry,
        cos: Math.cos(tilt),
        sin: Math.sin(tilt),
        direction: shape.direction,
        speed: (Math.PI * 2 * rx) / shape.period,
      };
    });
  }

  function resize(next: FlowGeometry) {
    const previous = geometry;
    geometry = next;
    resolveBands();
    if (previous.width === 0 || previous.height === 0) {
      // The opening frame is pure scatter; gathering it into rings is the intro.
      for (let index = 0; index < count; index += 1) spawn(index, true);
      return;
    }
    const scaleX = next.width / previous.width;
    const scaleY = next.height / previous.height;
    for (let index = 0; index < count; index += 1) {
      x[index] *= scaleX;
      y[index] *= scaleY;
    }
    for (let offset = 0; offset < trail.length; offset += 2) {
      trail[offset] *= scaleX;
      trail[offset + 1] *= scaleY;
    }
  }

  function step(delta: number, elapsed: number, { gather, pointer }: FlowStepOptions) {
    if (geometry.width === 0) return;
    const dt = Math.min(Math.max(delta, 0), MAX_STEP);
    const blend = Math.min(1, dt * INERTIA);
    const stirring = pointer && pointer.strength > 0.01 ? pointer : null;
    const { centerX, centerY, width, height } = geometry;

    for (let index = 0; index < count; index += 1) {
      if (fading[index] > 0) {
        // Hold the head so the tail retracts into it before the particle respawns.
        fading[index] += 1;
        if (fading[index] > trailLength) spawn(index, band[index] < 0 || random() < SCATTERED_RESPAWN);
        continue;
      }
      const px = x[index];
      const py = y[index];
      const angle = flowAngle(px, py, elapsed);
      let targetX = Math.cos(angle) * DRIFT_SPEED * drift[index];
      let targetY = Math.sin(angle) * DRIFT_SPEED * drift[index];
      onRing[index] = 0;

      const ring = band[index] >= 0 && geometry.scale > 0 ? bands[band[index]] : undefined;
      if (ring && gather > 0) {
        // Work in the ring's own frame, stretched so the ellipse becomes a circle of radius rx.
        const dx = px - centerX;
        const dy = py - centerY;
        const u = dx * ring.cos + dy * ring.sin;
        const v = (-dx * ring.sin + dy * ring.cos) * ring.aspect;
        const distance = Math.sqrt(u * u + v * v) || 0.001;
        const offset = ring.rx * radius[index] - distance;
        // Far fragments spiral inward, then pick up full orbital speed as they reach the band.
        const approach = smoothstep(0, ring.rx * 1.2, Math.abs(offset));
        const tangential = ring.speed * speed[index] * ring.direction * (1 - approach * 0.45);
        const radial = Math.max(-MAX_APPROACH_SPEED, Math.min(MAX_APPROACH_SPEED, offset * SPRING));
        const alongU = (-v / distance) * tangential + (u / distance) * radial;
        const alongV = ((u / distance) * tangential + (v / distance) * radial) / ring.aspect;
        const keep = 1 - gather * 0.85;
        targetX = targetX * keep + (alongU * ring.cos - alongV * ring.sin) * gather;
        targetY = targetY * keep + (alongU * ring.sin + alongV * ring.cos) * gather;
        onRing[index] = gather > 0.5 && approach < 0.3 ? 1 : 0;
      }

      if (stirring) {
        const dx = px - stirring.x;
        const dy = py - stirring.y;
        const squared = dx * dx + dy * dy;
        if (squared < POINTER_RADIUS * POINTER_RADIUS) {
          const distance = Math.sqrt(squared) || 1;
          const force = (1 - distance / POINTER_RADIUS) ** 2 * stirring.strength;
          targetX += ((-dy / distance) * 0.26 + (dx / distance) * 0.1) * force;
          targetY += ((dx / distance) * 0.26 + (dy / distance) * 0.1) * force;
        }
      }

      vx[index] += (targetX - vx[index]) * blend;
      vy[index] += (targetY - vy[index]) * blend;
      x[index] = px + vx[index] * dt;
      y[index] = py + vy[index] * dt;
      age[index] += dt;
      const outside = x[index] < -EDGE_MARGIN || x[index] > width + EDGE_MARGIN
        || y[index] < -EDGE_MARGIN || y[index] > height + EDGE_MARGIN;
      if (outside || age[index] > life[index]) fading[index] = 1;
    }

    for (let index = 0; index < count; index += 1) {
      const offset = (index * trailLength + head) * 2;
      trail[offset] = x[index];
      trail[offset + 1] = y[index];
    }
    head = (head + 1) % trailLength;
  }

  function pulse(pulseX: number, pulseY: number) {
    for (let index = 0; index < count; index += 1) {
      const dx = x[index] - pulseX;
      const dy = y[index] - pulseY;
      const squared = dx * dx + dy * dy;
      if (squared >= PULSE_RADIUS * PULSE_RADIUS) continue;
      const distance = Math.sqrt(squared) || 1;
      const force = (1 - distance / PULSE_RADIUS) ** 2 * 0.55;
      vx[index] += (dx / distance) * force;
      vy[index] += (dy / distance) * force;
    }
  }

  function strokeSegments(context: CanvasRenderingContext2D, indexes: number[], ringed: 0 | 1, from: number, to: number) {
    context.beginPath();
    for (const index of indexes) {
      if (onRing[index] !== ringed) continue;
      const start = (index * trailLength + from) * 2;
      const end = (index * trailLength + to) * 2;
      context.moveTo(trail[start], trail[start + 1]);
      context.lineTo(trail[end], trail[end + 1]);
    }
    context.stroke();
  }

  function draw(context: CanvasRenderingContext2D) {
    context.clearRect(0, 0, geometry.width, geometry.height);
    context.globalCompositeOperation = "lighter";
    context.lineCap = "round";
    context.lineWidth = GLOW.width;
    for (let toneIndex = 1; toneIndex < TONES.length; toneIndex += 1) {
      context.strokeStyle = glowStyles[toneIndex];
      context.beginPath();
      for (const index of members[toneIndex]) {
        if (onRing[index] === 0 || fading[index] > 0) continue;
        const newest = (index * trailLength + ((head + trailLength - 1) % trailLength)) * 2;
        const oldest = (index * trailLength + ((head + trailLength - 1 - glowSegments) % trailLength)) * 2;
        context.moveTo(trail[oldest], trail[oldest + 1]);
        context.lineTo(trail[newest], trail[newest + 1]);
      }
      context.stroke();
    }
    context.lineCap = "butt";
    for (let toneIndex = 0; toneIndex < TONES.length; toneIndex += 1) {
      context.lineWidth = TONES[toneIndex].width;
      for (let segment = 0; segment < trailLength - 1; segment += 1) {
        const from = (head + segment) % trailLength;
        const to = (from + 1) % trailLength;
        context.strokeStyle = strokeStyles[0][toneIndex][segment];
        strokeSegments(context, members[toneIndex], 1, from, to);
        context.strokeStyle = strokeStyles[1][toneIndex][segment];
        strokeSegments(context, members[toneIndex], 0, from, to);
      }
    }
    // Spark heads share one blurred fill: a handful of glints riding the rings.
    context.fillStyle = "rgba(255, 255, 255, 0.95)";
    context.shadowColor = "rgba(255, 255, 255, 0.85)";
    context.shadowBlur = 8;
    context.beginPath();
    for (const index of members[2]) {
      if (fading[index] > 0 || onRing[index] === 0) continue;
      context.moveTo(x[index] + 1.5, y[index]);
      context.arc(x[index], y[index], 1.5, 0, Math.PI * 2);
    }
    context.fill();
    context.shadowBlur = 0;
    context.globalCompositeOperation = "source-over";
  }

  function drawStill(context: CanvasRenderingContext2D) {
    if (geometry.width === 0) return;
    // Reseed so every repaint of the still frame (resize, font load) shows the same exposure.
    random = createRandom(seed);
    for (let index = 0; index < count; index += 1) spawn(index, band[index] < 0);
    let elapsed = 0;
    for (let frame = 0; frame < 60; frame += 1) {
      elapsed += MAX_STEP;
      step(MAX_STEP, elapsed, { gather: 1 });
    }
    context.clearRect(0, 0, geometry.width, geometry.height);
    context.globalCompositeOperation = "lighter";
    context.lineCap = "butt";
    const exposure = [1, TRANSIT_ALPHA].map((emphasis) =>
      TONES.map(({ rgb, alpha }) => `rgba(${rgb}, ${(emphasis * alpha * 0.22).toFixed(3)})`),
    );
    for (let frame = 0; frame < 90; frame += 1) {
      elapsed += 24;
      step(24, elapsed, { gather: 1 });
      const newest = (head + trailLength - 1) % trailLength;
      const previous = (head + trailLength - 2) % trailLength;
      for (let toneIndex = 0; toneIndex < TONES.length; toneIndex += 1) {
        context.lineWidth = TONES[toneIndex].width;
        context.strokeStyle = exposure[0][toneIndex];
        strokeSegments(context, members[toneIndex], 1, previous, newest);
        context.strokeStyle = exposure[1][toneIndex];
        strokeSegments(context, members[toneIndex], 0, previous, newest);
      }
    }
    context.globalCompositeOperation = "source-over";
  }

  function ringError() {
    if (geometry.scale === 0) return Number.NaN;
    let total = 0;
    let measured = 0;
    for (let index = 0; index < count; index += 1) {
      const ring = band[index] >= 0 ? bands[band[index]] : undefined;
      if (!ring || fading[index] > 0) continue;
      const dx = x[index] - geometry.centerX;
      const dy = y[index] - geometry.centerY;
      const u = dx * ring.cos + dy * ring.sin;
      const v = (-dx * ring.sin + dy * ring.cos) * ring.aspect;
      total += Math.abs(Math.sqrt(u * u + v * v) - ring.rx * radius[index]) / ring.rx;
      measured += 1;
    }
    return measured === 0 ? Number.NaN : total / measured;
  }

  return { count, trailLength, resize, step, pulse, draw, drawStill, ringError };
}

function flowAngle(x: number, y: number, elapsed: number) {
  return Math.sin(x * 0.0037 + elapsed * 0.00013) * 1.7
    + Math.cos(y * 0.0043 - elapsed * 0.00011) * 1.5
    + Math.sin((x - y) * 0.0019 + elapsed * 0.00007) * 1.2;
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const progress = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return progress * progress * (3 - 2 * progress);
}
