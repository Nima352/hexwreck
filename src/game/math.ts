import type { Vec2 } from './types';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function normalize(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  if (len < 1e-6) return { x: 1, y: 0 };
  return { x: x / len, y: y / len };
}

export function angleDiff(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp(t, 0, 1) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

/**
 * Deterministic PRNG (Mulberry32) for procedural terrain, grass, and textures.
 */
export function createRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 2D value noise in [0, 1] using integer hashing.
 */
export function hash2D(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise2D(x: number, y: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

/**
 * Analytical 2-Bone Inverse Kinematics solver.
 * Returns the knee/elbow joint position and clamped end-effector position.
 */
export function solveTwoBoneIK(
  rootX: number,
  rootY: number,
  targetX: number,
  targetY: number,
  len1: number,
  len2: number,
  bendDirection: number // +1 or -1
): { joint: Vec2; end: Vec2 } {
  const dx = targetX - rootX;
  const dy = targetY - rootY;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = Math.max(0.01, len1 + len2 - 0.01);
  const minReach = Math.max(0.01, Math.abs(len1 - len2) + 0.01);
  const d = clamp(rawDist, minReach, maxReach);

  const dirX = rawDist > 1e-5 ? dx / rawDist : 0;
  const dirY = rawDist > 1e-5 ? dy / rawDist : 1;

  // Law of cosines for angle from root->target to root->joint
  const cosA = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA)) * (bendDirection >= 0 ? 1 : -1);

  const jx = rootX + (dirX * cosA - dirY * sinA) * len1;
  const jy = rootY + (dirX * sinA + dirY * cosA) * len1;

  const ex = rootX + dirX * d;
  const ey = rootY + dirY * d;

  return {
    joint: { x: jx, y: jy },
    end: { x: ex, y: ey },
  };
}

export interface VerletNode {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
  pinned?: boolean;
}

export function createVerletChain(
  count: number,
  startX: number,
  startY: number,
  segLen: number
): VerletNode[] {
  const nodes: VerletNode[] = [];
  for (let i = 0; i < count; i++) {
    nodes.push({
      x: startX,
      y: startY + i * segLen,
      oldX: startX,
      oldY: startY + i * segLen,
      pinned: i === 0,
    });
  }
  return nodes;
}

export function stepVerletChain(
  nodes: VerletNode[],
  segLen: number,
  gravityX: number,
  gravityY: number,
  drag: number,
  dt: number,
  iterations = 4,
  anchorX?: number,
  anchorY?: number,
  endAnchorX?: number,
  endAnchorY?: number
): void {
  const dt2 = dt * dt;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.pinned) continue;
    const vx = (n.x - n.oldX) * drag;
    const vy = (n.y - n.oldY) * drag;
    n.oldX = n.x;
    n.oldY = n.y;
    n.x += vx + gravityX * dt2;
    n.y += vy + gravityY * dt2;
  }

  for (let iter = 0; iter < iterations; iter++) {
    if (anchorX !== undefined && anchorY !== undefined && nodes.length > 0) {
      nodes[0].x = anchorX;
      nodes[0].y = anchorY;
    }
    if (endAnchorX !== undefined && endAnchorY !== undefined && nodes.length > 1) {
      const last = nodes[nodes.length - 1];
      last.x = endAnchorX;
      last.y = endAnchorY;
    }

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = (d - segLen) / d;

      const aPinned = Boolean(a.pinned) || (i === 0 && anchorX !== undefined);
      const bPinned = Boolean(b.pinned) || (i + 1 === nodes.length - 1 && endAnchorX !== undefined);

      if (!aPinned && !bPinned) {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      } else if (aPinned && !bPinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (!aPinned && bPinned) {
        a.x += dx * diff;
        a.y += dy * diff;
      }
    }
  }
}

export interface RayHit {
  hit: boolean;
  x: number;
  y: number;
  nx: number;
  ny: number;
  distance: number;
}

/**
 * Fast DDA/stepping raycast against a solid predicate.
 */
export function raycastGrid(
  startX: number,
  startY: number,
  dirX: number,
  dirY: number,
  maxDist: number,
  isSolid: (x: number, y: number) => boolean,
  step = 1
): RayHit {
  const norm = normalize(dirX, dirY);
  let prevX = startX;
  let prevY = startY;
  for (let d = step; d <= maxDist; d += step) {
    const x = startX + norm.x * d;
    const y = startY + norm.y * d;
    if (isSolid(x, y)) {
      // Estimate surface normal from local neighborhood
      let nx = 0;
      let ny = 0;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          if (ox === 0 && oy === 0) continue;
          if (!isSolid(x + ox, y + oy)) {
            nx += ox;
            ny += oy;
          }
        }
      }
      const nLen = Math.hypot(nx, ny);
      if (nLen > 0.01) {
        nx /= nLen;
        ny /= nLen;
      } else {
        nx = -norm.x;
        ny = -norm.y;
      }
      return { hit: true, x: prevX, y: prevY, nx, ny, distance: d };
    }
    prevX = x;
    prevY = y;
  }
  return {
    hit: false,
    x: startX + norm.x * maxDist,
    y: startY + norm.y * maxDist,
    nx: 0,
    ny: -1,
    distance: maxDist,
  };
}
