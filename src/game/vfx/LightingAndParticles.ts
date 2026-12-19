import {
  LIGHT_HEIGHT,
  LIGHT_SCALE,
  LIGHT_WIDTH,
  MAP_DEFS,
  MapId,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types';
import { clamp, damp, hash2D } from '../math';
import type { DestructibleTerrain } from '../terrain/DestructibleTerrain';

export interface DynamicLight {
  x: number;
  y: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
  castShadows?: boolean;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
  glow: boolean;
}

export interface DebrisChunk {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  g: number;
  b: number;
  size: number;
  life: number;
}

export interface FloatingCallout {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface ShockwaveRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface AmbientMote {
  x: number;
  y: number;
  speedY: number;
  phase: number;
  size: number;
  color: string;
}

const MAX_PARTICLES = 600;
const MAX_DEBRIS = 240;
const MAX_CALLOUTS = 24;
const MAX_RINGS = 24;

export class LightingAndParticles {
  private particles: Particle[] = [];
  private particleCursor = 0;
  private debris: DebrisChunk[] = [];
  private debrisCursor = 0;
  private callouts: FloatingCallout[] = [];
  private rings: ShockwaveRing[] = [];
  private motes: AmbientMote[] = [];

  // Lighting offscreen buffer (240 x 135)
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private shadowCanvas: HTMLCanvasElement | null = null;
  private shadowCtx: CanvasRenderingContext2D | null = null;

  // Camera & Juice
  public camX = WORLD_WIDTH * 0.5;
  public camY = WORLD_HEIGHT * 0.5;
  public camZoom = 1.0;
  public trauma = 0;
  public shakeBiasX = 0;
  public shakeBiasY = 0;
  public shakeOffsetX = 0;
  public shakeOffsetY = 0;
  public hitStopTimer = 0;
  public bgTime = 0;

  // Pre-cached parallax arches & runes
  private chains: Array<{ x: number; len: number; phase: number; depth: number }> = [];
  private runes: Array<{ x: number; y: number; phase: number; glyph: number }> = [];

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false, x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1, size: 1, color: '#fff',
        gravity: 0, drag: 1, glow: false,
      });
    }
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris.push({
        active: false, x: 0, y: 0, vx: 0, vy: 0,
        r: 100, g: 100, b: 100, size: 2, life: 0,
      });
    }
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      this.callouts.push({
        active: false, x: 0, y: 0, vy: -18,
        text: '', color: '#fff', life: 0, maxLife: 0.8,
      });
    }
    for (let i = 0; i < MAX_RINGS; i++) {
      this.rings.push({
        active: false, x: 0, y: 0, radius: 2, maxRadius: 24,
        color: '#fff', life: 0, maxLife: 0.3,
      });
    }

    for (let i = 0; i < 42; i++) {
      this.motes.push({
        x: hash2D(i, 1, 7) * WORLD_WIDTH,
        y: hash2D(i, 2, 7) * WORLD_HEIGHT,
        speedY: 4 + hash2D(i, 3, 7) * 9,
        phase: hash2D(i, 4, 7) * Math.PI * 2,
        size: hash2D(i, 5, 7) > 0.7 ? 2 : 1,
        color: i % 3 === 0 ? '#7c8cff' : i % 3 === 1 ? '#ff9e40' : '#40ffb8',
      });
    }

    for (let i = 0; i < 9; i++) {
      this.chains.push({
        x: 34 + i * 52 + (hash2D(i, 9, 13) - 0.5) * 18,
        len: 46 + hash2D(i, 10, 13) * 65,
        phase: hash2D(i, 11, 13) * Math.PI * 2,
        depth: i % 2 === 0 ? 0.35 : 0.65,
      });
    }

    for (let i = 0; i < 12; i++) {
      this.runes.push({
        x: 28 + hash2D(i, 15, 29) * (WORLD_WIDTH - 56),
        y: 36 + hash2D(i, 16, 29) * 145,
        phase: hash2D(i, 17, 29) * Math.PI * 2,
        glyph: i % 4,
      });
    }

    if (typeof document !== 'undefined') {
      this.lightCanvas = document.createElement('canvas');
      this.lightCanvas.width = LIGHT_WIDTH;
      this.lightCanvas.height = LIGHT_HEIGHT;
      this.lightCtx = this.lightCanvas.getContext('2d');

      this.shadowCanvas = document.createElement('canvas');
      this.shadowCanvas.width = LIGHT_WIDTH;
      this.shadowCanvas.height = LIGHT_HEIGHT;
      this.shadowCtx = this.shadowCanvas.getContext('2d');
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles[i].active = false;
    for (let i = 0; i < MAX_DEBRIS; i++) this.debris[i].active = false;
    for (let i = 0; i < MAX_CALLOUTS; i++) this.callouts[i].active = false;
    for (let i = 0; i < MAX_RINGS; i++) this.rings[i].active = false;
    this.trauma = 0;
    this.hitStopTimer = 0;
    this.camX = WORLD_WIDTH * 0.5;
    this.camY = WORLD_HEIGHT * 0.5;
    this.camZoom = 1.0;
  }

  public addShake(amount: number, biasX = 0, biasY = 0): void {
    this.trauma = clamp(this.trauma + amount, 0, 1.0);
    this.shakeBiasX = clamp(this.shakeBiasX + biasX * 0.6, -1, 1);
    this.shakeBiasY = clamp(this.shakeBiasY + biasY * 0.6, -1, 1);
  }

  public triggerHitStop(seconds: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, seconds);
  }

  public spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    life: number,
    size = 1.5,
    gravity = 120,
    drag = 0.96,
    glow = false
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.color = color;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.gravity = gravity;
    p.drag = drag;
    p.glow = glow;
  }

  public spawnBurst(
    x: number,
    y: number,
    count: number,
    colors: string[],
    speedMin: number,
    speedMax: number,
    lifeMin = 0.18,
    lifeMax = 0.52,
    gravity = 140,
    size = 1.5,
    glow = true
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const col = colors[i % colors.length];
      this.spawnParticle(
        x + (Math.random() - 0.5) * 3,
        y + (Math.random() - 0.5) * 3,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        col,
        lifeMin + Math.random() * (lifeMax - lifeMin),
        size,
        gravity,
        0.95,
        glow
      );
    }
  }

  public spawnDebris(
    x: number,
    y: number,
    vx: number,
    vy: number,
    r: number,
    g: number,
    b: number,
    size = 2
  ): void {
    const d = this.debris[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;
    d.active = true;
    d.x = x;
    d.y = y;
    d.vx = vx;
    d.vy = vy;
    d.r = r;
    d.g = g;
    d.b = b;
    d.size = size;
    d.life = 1.5 + Math.random() * 1.4;
  }

  public spawnCallout(x: number, y: number, text: string, color: string): void {
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      const c = this.callouts[i];
      if (!c.active) {
        c.active = true;
        c.x = clamp(x, 32, WORLD_WIDTH - 32);
        c.y = clamp(y, 20, WORLD_HEIGHT - 24);
        c.vy = -22;
        c.text = text;
        c.color = color;
        c.life = 0.85;
        c.maxLife = 0.85;
        return;
      }
    }
  }

  public spawnRing(x: number, y: number, maxRadius: number, color: string, duration = 0.28): void {
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.rings[i];
      if (!r.active) {
        r.active = true;
        r.x = x;
        r.y = y;
        r.radius = 2;
        r.maxRadius = maxRadius;
        r.color = color;
        r.life = duration;
        r.maxLife = duration;
        return;
      }
    }
  }

  /**
   * Apply a gravitational pull (Black Hole!) to all active particles and debris chunks!
   */
  public pullTowards(cx: number, cy: number, radius: number, strength: number, dt: number): void {
    const rSq = radius * radius;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      const dx = cx - d.x;
      const dy = cy - d.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < rSq && dSq > 4) {
        const dist = Math.sqrt(dSq);
        const f = (1 - dist / radius) * strength * dt;
        d.vx += (dx / dist) * f - (dy / dist) * f * 0.25;
        d.vy += (dy / dist) * f + (dx / dist) * f * 0.25;
      }
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const dx = cx - p.x;
      const dy = cy - p.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < rSq && dSq > 4) {
        const dist = Math.sqrt(dSq);
        const f = (1 - dist / radius) * strength * 0.8 * dt;
        p.vx += (dx / dist) * f;
        p.vy += (dy / dist) * f;
      }
    }
  }

  public updateCamera(
    dt: number,
    targets: Array<{ x: number; y: number }>,
    allowZoom: boolean
  ): void {
    this.bgTime += dt;

    // Trauma decay + directional shake
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 2.1);
      const shakeMag = this.trauma * this.trauma * 9.5;
      this.shakeOffsetX = (Math.random() * 2 - 1) * shakeMag + this.shakeBiasX * shakeMag * 0.65;
      this.shakeOffsetY = (Math.random() * 2 - 1) * shakeMag + this.shakeBiasY * shakeMag * 0.65;
      this.shakeBiasX *= Math.pow(0.05, dt);
      this.shakeBiasY *= Math.pow(0.05, dt);
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    if (!allowZoom || targets.length === 0) {
      this.camX = damp(this.camX, WORLD_WIDTH * 0.5, 5, dt);
      this.camY = damp(this.camY, WORLD_HEIGHT * 0.5, 5, dt);
      this.camZoom = damp(this.camZoom, 1.0, 4, dt);
      return;
    }

    let minX = WORLD_WIDTH;
    let maxX = 0;
    let minY = WORLD_HEIGHT;
    let maxY = 0;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t.x < minX) minX = t.x;
      if (t.x > maxX) maxX = t.x;
      if (t.y < minY) minY = t.y;
      if (t.y > maxY) maxY = t.y;
    }

    const spanX = maxX - minX + 130;
    const spanY = maxY - minY + 95;
    const desiredZoom = clamp(
      Math.min(WORLD_WIDTH / spanX, WORLD_HEIGHT / spanY),
      1.0,
      targets.length <= 2 ? 1.48 : 1.24
    );

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;

    this.camZoom = damp(this.camZoom, desiredZoom, 3.6, dt);

    const halfW = (WORLD_WIDTH * 0.5) / this.camZoom;
    const halfH = (WORLD_HEIGHT * 0.5) / this.camZoom;
    const clampedX = clamp(cx, halfW, WORLD_WIDTH - halfW);
    const clampedY = clamp(cy, halfH, WORLD_HEIGHT - halfH);

    this.camX = damp(this.camX, clampedX, 5.2, dt);
    this.camY = damp(this.camY, clampedY, 5.2, dt);
  }

  public updateParticles(dt: number, terrain: DestructibleTerrain): void {
    // Update particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Update bouncing debris chunks with terrain collision & liquid splash
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0 || d.y > WORLD_HEIGHT + 6) {
        d.active = false;
        continue;
      }
      d.vy += 320 * dt;
      const nx = d.x + d.vx * dt;
      const ny = d.y + d.vy * dt;

      if (terrain.isSolid(nx, d.y)) {
        d.vx *= -0.45;
      } else {
        d.x = nx;
      }

      if (terrain.isSolid(d.x, ny)) {
        if (Math.abs(d.vy) > 35) {
          d.vy *= -0.38;
          d.vx *= 0.72;
        } else {
          d.vy = 0;
          d.vx *= 0.65;
        }
      } else {
        d.y = ny;
      }

      if (d.y >= terrain.getSurfaceLiquidY(d.x)) {
        terrain.splashLiquid(d.x, clamp(Math.abs(d.vy) * 0.14, 3, 14));
        const col = terrain.hazardType === 'acid' ? '#76ff03' : '#ff9100';
        this.spawnParticle(d.x, d.y - 2, (Math.random() - 0.5) * 35, -35 - Math.random() * 25, col, 0.25, 1, 140, 0.96, true);
        d.active = false;
      }
    }

    // Floating callouts
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      const c = this.callouts[i];
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= Math.pow(0.15, dt);
    }

    // Shockwave rings
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      r.radius = 2 + (r.maxRadius - 2) * (1 - Math.pow(1 - prog, 2));
    }

    // Ambient floating dust / ember motes
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      m.y -= m.speedY * dt;
      m.x += Math.sin(this.bgTime * 0.9 + m.phase) * 4 * dt;
      if (m.y < -4) {
        m.y = WORLD_HEIGHT + 4;
        m.x = (m.x + 137) % WORLD_WIDTH;
      }
    }
  }

  /**
   * Render multi-layer parallax arcane cavern backdrop.
   */
  public renderBackground(ctx: CanvasRenderingContext2D, mapId: MapId): void {
    const def = MAP_DEFS[mapId];
    const grad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    grad.addColorStop(0, def.bgSkyTop);
    grad.addColorStop(1, def.bgSkyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    const parallaxX = (this.camX - WORLD_WIDTH * 0.5) * 0.14;
    const parallaxY = (this.camY - WORLD_HEIGHT * 0.5) * 0.1;

    // Layer 1: Distant cathedral / dungeon arches
    ctx.fillStyle = mapId === 'magma_foundry' ? '#1c0f15' : '#101526';
    for (let i = 0; i < 6; i++) {
      const ax = Math.round(i * 96 - 16 - parallaxX * 0.5);
      ctx.fillRect(ax, 12, 22, WORLD_HEIGHT);
      ctx.fillRect(ax + 22, 12, 54, 14);
      // Pointed arch cutouts
      ctx.fillRect(ax + 22, 26, 8, 12);
      ctx.fillRect(ax + 68, 26, 8, 12);
    }

    // Layer 2: Mid-ground ruined masonry pillars & library shelves
    ctx.fillStyle = mapId === 'magma_foundry' ? '#25141c' : '#171e35';
    for (let i = 0; i < 4; i++) {
      const bx = Math.round(42 + i * 124 - parallaxX);
      ctx.fillRect(bx, 38 - parallaxY * 0.5, 18, WORLD_HEIGHT);
      if (mapId === 'shattered_library') {
        // Distant arcane bookshelf silhouettes
        for (let s = 0; s < 5; s++) {
          ctx.fillRect(bx - 14, 52 + s * 36, 46, 3);
        }
      }
    }

    // Distant glowing arcane runes
    for (let i = 0; i < this.runes.length; i++) {
      const r = this.runes[i];
      const pulse = 0.18 + Math.sin(this.bgTime * 1.7 + r.phase) * 0.14;
      const rx = Math.round(r.x - parallaxX * 0.65);
      const ry = Math.round(r.y - parallaxY * 0.45);
      ctx.fillStyle = mapId === 'magma_foundry'
        ? `rgba(255, 110, 40, ${pulse})`
        : mapId === 'shattered_library'
          ? `rgba(176, 108, 255, ${pulse})`
          : `rgba(80, 210, 255, ${pulse})`;
      // Crisp 3x5 pixel rune shapes
      ctx.fillRect(rx, ry, 1, 5);
      ctx.fillRect(rx + 2, ry, 1, 5);
      if (r.glyph === 0) ctx.fillRect(rx, ry + 2, 3, 1);
      else if (r.glyph === 1) ctx.fillRect(rx, ry, 3, 1);
      else if (r.glyph === 2) {
        ctx.fillRect(rx, ry, 3, 1);
        ctx.fillRect(rx, ry + 4, 3, 1);
      } else {
        ctx.fillRect(rx + 1, ry + 1, 1, 3);
      }
    }

    // Layer 3: Swaying ceiling pixel chains
    for (let i = 0; i < this.chains.length; i++) {
      const ch = this.chains[i];
      const sway = Math.sin(this.bgTime * 1.3 + ch.phase) * 5;
      const baseX = ch.x - parallaxX * ch.depth;
      ctx.fillStyle = ch.depth > 0.5 ? '#262e47' : '#1b2236';
      for (let seg = 0; seg < ch.len; seg += 4) {
        const t = seg / ch.len;
        const cx = Math.round(baseX + sway * t * t);
        const cy = seg;
        ctx.fillRect(cx, cy, 2, 3);
      }
    }

    // Floating dust / ember motes
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      ctx.globalAlpha = 0.25 + Math.sin(this.bgTime * 2.5 + m.phase) * 0.16;
      ctx.fillStyle = mapId === 'magma_foundry' ? '#ff8a3d' : m.color;
      ctx.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
    }
    ctx.globalAlpha = 1;
  }

  public renderParticlesAndDebris(ctx: CanvasRenderingContext2D): void {
    // Debris chunks
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      ctx.fillStyle = `rgb(${d.r},${d.g},${d.b})`;
      ctx.fillRect(Math.round(d.x), Math.round(d.y), d.size, d.size);
    }

    // Shockwave rings
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      ctx.save();
      ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(Math.round(r.x), Math.round(r.y), r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Standard particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const s = Math.max(1, Math.round(p.size * (0.5 + 0.5 * alpha)));
      ctx.fillRect(Math.round(p.x - s * 0.5), Math.round(p.y - s * 0.5), s, s);
    }
    ctx.globalAlpha = 1;
  }

  public renderCallouts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = 'bold 7px "Silkscreen", monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      const c = this.callouts[i];
      if (!c.active) continue;
      const alpha = clamp(c.life / (c.maxLife * 0.45), 0, 1);
      ctx.globalAlpha = alpha;
      const tx = Math.round(c.x);
      const ty = Math.round(c.y);
      ctx.fillStyle = '#070912';
      ctx.fillText(c.text, tx + 1, ty + 1);
      ctx.fillText(c.text, tx - 1, ty);
      ctx.fillText(c.text, tx + 1, ty);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, tx, ty);
    }
    ctx.restore();
  }

  private cachedTerrainVersion = -1;
  private torchPolyCache: Map<string, Float32Array> = new Map();

  /**
   * Real-time 2D dynamic lighting + raymarched shadow visibility polygons against destructible terrain.
   */
  public renderLighting(
    ctx: CanvasRenderingContext2D,
    terrain: DestructibleTerrain,
    lights: DynamicLight[],
    suddenDeath: boolean
  ): void {
    if (!this.lightCtx || !this.lightCanvas) return;

    if (this.cachedTerrainVersion !== terrain.version) {
      this.cachedTerrainVersion = terrain.version;
      this.torchPolyCache.clear();
    }

    const lctx = this.lightCtx;
    lctx.globalCompositeOperation = 'source-over';
    // Rich moody cavern ambient (high readability for stone masonry, wood, & wizards)
    lctx.fillStyle = suddenDeath
      ? 'rgb(66, 30, 42)'
      : terrain.mapId === 'magma_foundry'
        ? 'rgb(64, 44, 52)'
        : 'rgb(52, 62, 94)';
    lctx.fillRect(0, 0, LIGHT_WIDTH, LIGHT_HEIGHT);

    // Acid / Lava underglow band from bottom hazard pit
    const liqY = terrain.liquidY / LIGHT_SCALE;
    const underGrad = lctx.createLinearGradient(0, liqY - 38, 0, LIGHT_HEIGHT);
    if (terrain.hazardType === 'acid') {
      underGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      underGrad.addColorStop(0.72, 'rgba(42, 225, 76, 0.52)');
      underGrad.addColorStop(1, 'rgba(95, 255, 85, 0.88)');
    } else {
      underGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      underGrad.addColorStop(0.68, 'rgba(255, 86, 22, 0.62)');
      underGrad.addColorStop(1, 'rgba(255, 165, 45, 0.94)');
    }
    lctx.globalCompositeOperation = 'lighter';
    lctx.fillStyle = underGrad;
    lctx.fillRect(0, Math.max(0, liqY - 38), LIGHT_WIDTH, LIGHT_HEIGHT - Math.max(0, liqY - 38));

    // Render each dynamic point light (with 2D raymarched terrain shadows for major sources)
    const maxLights = Math.min(lights.length, 22);
    const rays = 24;
    for (let i = 0; i < maxLights; i++) {
      const L = lights[i];
      const lx = L.x / LIGHT_SCALE;
      const ly = L.y / LIGHT_SCALE;
      const lr = L.radius / LIGHT_SCALE;
      if (lr < 2) continue;

      lctx.save();
      if (L.castShadows) {
        const cacheKey = `${Math.round(L.x / 3)}_${Math.round(L.y / 3)}`;
        let poly = this.torchPolyCache.get(cacheKey);
        if (!poly) {
          poly = new Float32Array(rays * 2);
          for (let a = 0; a < rays; a++) {
            const ang = (a / rays) * Math.PI * 2;
            const dx = Math.cos(ang);
            const dy = Math.sin(ang);
            let dist = L.radius;
            for (let step = 6; step < L.radius; step += 5) {
              if (terrain.isSolid(L.x + dx * step, L.y + dy * step)) {
                dist = step + 4;
                break;
              }
            }
            poly[a * 2] = (L.x + dx * dist) / LIGHT_SCALE;
            poly[a * 2 + 1] = (L.y + dy * dist) / LIGHT_SCALE;
          }
          if (this.torchPolyCache.size < 48) {
            this.torchPolyCache.set(cacheKey, poly);
          }
        }
        lctx.beginPath();
        lctx.moveTo(poly[0], poly[1]);
        for (let a = 1; a < rays; a++) {
          lctx.lineTo(poly[a * 2], poly[a * 2 + 1]);
        }
        lctx.closePath();
        lctx.clip();
      }

      const grad = lctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
      const a0 = clamp(L.intensity, 0, 1);
      grad.addColorStop(0, `rgba(${L.r}, ${L.g}, ${L.b}, ${a0})`);
      grad.addColorStop(0.5, `rgba(${L.r}, ${L.g}, ${L.b}, ${a0 * 0.45})`);
      grad.addColorStop(1, `rgba(${L.r}, ${L.g}, ${L.b}, 0)`);
      lctx.fillStyle = grad;
      lctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      lctx.restore();
    }

    // Composite lighting map over the world via multiply
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCanvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    ctx.restore();

    // Subtle additive bloom pass for intense spells & explosions
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < maxLights; i++) {
      const L = lights[i];
      if (L.intensity < 0.78) continue;
      const br = L.radius * 0.4;
      const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, br);
      g.addColorStop(0, `rgba(${L.r}, ${L.g}, ${L.b}, ${(L.intensity - 0.52) * 0.38})`);
      g.addColorStop(1, `rgba(${L.r}, ${L.g}, ${L.b}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(L.x - br, L.y - br, br * 2, br * 2);
    }
    ctx.restore();
  }
}
