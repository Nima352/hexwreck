import {
  HazardType,
  MAP_DEFS,
  MapId,
  Material,
  Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types';
import { clamp, createRng, hash2D, valueNoise2D } from '../math';

export interface GrassTuft {
  x: number;
  y: number;
  height: number;
  angle: number;
  angVel: number;
  color: string;
  tipColor: string;
  alive: boolean;
}

export interface WallTorch {
  x: number;
  y: number;
  phase: number;
}

export interface DebrisSample {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  material: Material;
}

export interface CarveResult {
  destroyedCount: number;
  woodDestroyed: number;
  iceDestroyed: number;
  debris: DebrisSample[];
}

export interface FireParticleEvent {
  x: number;
  y: number;
  kind: 'fire' | 'smoke' | 'ember';
}

const LIQUID_COLS = 80;

export class DestructibleTerrain {
  public readonly width = WORLD_WIDTH;
  public readonly height = WORLD_HEIGHT;
  public grid: Uint8Array;
  public charred: Uint8Array;
  public splatter: Uint8Array; // 0 none, else index into splatter palette
  public mapId: MapId = 'ruined_spire';
  public hazardType: HazardType = 'acid';

  // Liquid 1D spring-column simulation
  public baseLiquidY = WORLD_HEIGHT - 18;
  public liquidY = WORLD_HEIGHT - 18;
  public targetLiquidY = WORLD_HEIGHT - 18;
  public waveHeights: Float32Array = new Float32Array(LIQUID_COLS);
  public waveVels: Float32Array = new Float32Array(LIQUID_COLS);
  public liquidTime = 0;

  // Interactive foliage & torches
  public grass: GrassTuft[] = [];
  public torches: WallTorch[] = [];
  public spawnPoints: Vec2[] = [];
  public tntSpawns: Vec2[] = [];

  // Fire propagation state: pixel index -> remaining burn time (seconds)
  public burningCells: Map<number, number> = new Map();
  private fireTickAccum = 0;

  // Offscreen baked pixel canvas
  public canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private imageData: ImageData | null = null;
  public version = 0;

  private seed = 42;

  private static readonly SPLATTER_RGB: Array<[number, number, number]> = [
    [0, 0, 0],
    [229, 57, 53],   // crimson
    [0, 212, 255],   // cyan
    [245, 176, 20],  // gold
    [156, 77, 255],  // violet
    [22, 214, 109],  // emerald
    [255, 42, 157],  // magenta
    [255, 109, 31],  // amber
    [216, 232, 255], // frost
  ];

  constructor() {
    this.grid = new Uint8Array(this.width * this.height);
    this.charred = new Uint8Array(this.width * this.height);
    this.splatter = new Uint8Array(this.width * this.height);
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.width;
      this.canvas.height = this.height;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
      if (this.ctx) {
        this.imageData = this.ctx.createImageData(this.width, this.height);
      }
    }
  }

  public generate(mapId: MapId, seed = 101): void {
    this.mapId = mapId;
    this.seed = seed;
    this.hazardType = MAP_DEFS[mapId].hazard;
    this.grid.fill(Material.EMPTY);
    this.charred.fill(0);
    this.splatter.fill(0);
    this.burningCells.clear();
    this.grass = [];
    this.torches = [];
    this.spawnPoints = [];
    this.tntSpawns = [];
    this.waveHeights.fill(0);
    this.waveVels.fill(0);
    this.baseLiquidY = WORLD_HEIGHT - 17;
    this.liquidY = this.baseLiquidY;
    this.targetLiquidY = this.baseLiquidY;

    const rng = createRng(seed);

    if (mapId === 'ruined_spire') {
      this.buildRuinedSpire(rng);
    } else if (mapId === 'magma_foundry') {
      this.buildMagmaFoundry(rng);
    } else {
      this.buildShatteredLibrary(rng);
    }

    // Apply moss top layer over exposed stone surfaces (mostly Ruined Spire & Library)
    this.applySurfaceMoss();

    // Guarantee every spawn point sits in open air above walkable ground
    this.ensureSafeSpawnPoints();

    // Generate interactive grass tufts on moss ledges
    this.populateGrass(rng);

    // Bake full canvas texture
    this.bakeRect(0, 0, this.width - 1, this.height - 1);
  }

  private ensureSafeSpawnPoints(): void {
    for (let i = 0; i < this.spawnPoints.length; i++) {
      const sp = this.spawnPoints[i];
      // Lift upward if overlapping solid stone/wood until clear with 10px headroom
      let y = Math.floor(sp.y);
      while (
        y > 16 &&
        (this.isSolid(sp.x, y) ||
          this.isSolid(sp.x - 4, y) ||
          this.isSolid(sp.x + 4, y) ||
          this.isSolid(sp.x, y - 6))
      ) {
        y -= 2;
      }
      sp.y = y;
    }
  }

  private fillRect(x: number, y: number, w: number, h: number, mat: Material): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width - 1, Math.floor(x + w - 1));
    const y1 = Math.min(this.height - 1, Math.floor(y + h - 1));
    for (let py = y0; py <= y1; py++) {
      const row = py * this.width;
      for (let px = x0; px <= x1; px++) {
        this.grid[row + px] = mat;
      }
    }
  }

  private fillOrganicIsland(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    mat: Material,
    flatTop = true
  ): void {
    const x0 = Math.max(0, Math.floor(cx - rx - 6));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + rx + 6));
    const y0 = Math.max(0, Math.floor(cy - ry - 6));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + ry + 6));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const nx = (px - cx) / rx;
        const ny = (py - cy) / ry;
        if (flatTop && py < cy - ry * 0.42) continue;
        const n = valueNoise2D(px * 0.06, py * 0.06, this.seed) * 0.34 - 0.12;
        if (nx * nx + ny * ny + n <= 1.0) {
          this.grid[py * this.width + px] = mat;
        }
      }
    }
  }

  private fillBridge(x1: number, y1: number, x2: number, y2: number, sag: number, thickness: number, mat: Material): void {
    const steps = Math.max(1, Math.ceil(Math.abs(x2 - x1)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = Math.round(x1 + (x2 - x1) * t);
      const arch = Math.sin(t * Math.PI) * sag;
      const py = Math.round(y1 + (y2 - y1) * t + arch);
      for (let dy = 0; dy < thickness; dy++) {
        this.setMaterial(px, py + dy, mat);
      }
    }
  }

  private buildRuinedSpire(rng: () => number): void {
    // Side obsidian boundary walls (leave open top)
    this.fillRect(0, 0, 8, this.height, Material.BEDROCK);
    this.fillRect(this.width - 8, 0, 8, this.height, Material.BEDROCK);

    // Bottom bedrock corner anchors
    this.fillRect(0, 224, 58, 46, Material.STONE);
    this.fillRect(this.width - 58, 224, 58, 46, Material.STONE);
    this.fillRect(8, 250, 42, 20, Material.BEDROCK);
    this.fillRect(this.width - 50, 250, 42, 20, Material.BEDROCK);

    // Main left and right stone ruins
    this.fillOrganicIsland(78, 212, 54, 28, Material.STONE, true);
    this.fillOrganicIsland(402, 212, 54, 28, Material.STONE, true);

    // Central spire island (tall focal platform)
    this.fillOrganicIsland(240, 178, 56, 30, Material.STONE, true);
    // Bedrock heart under spire so center doesn't completely vanish immediately
    this.fillRect(226, 186, 28, 12, Material.BEDROCK);

    // Upper left and right crumbling arches / balconies
    this.fillOrganicIsland(118, 118, 44, 18, Material.STONE, true);
    this.fillOrganicIsland(362, 118, 44, 18, Material.STONE, true);

    // Crown top perch
    this.fillRect(204, 72, 72, 11, Material.STONE);
    this.fillRect(210, 68, 12, 6, Material.STONE);
    this.fillRect(258, 68, 12, 6, Material.STONE);

    // Flammable wooden suspension bridges connecting islands!
    this.fillBridge(118, 202, 194, 172, 6, 6, Material.WOOD);
    this.fillBridge(286, 172, 362, 202, 6, 6, Material.WOOD);
    this.fillBridge(154, 113, 210, 79, 5, 5, Material.WOOD);
    this.fillBridge(270, 79, 326, 113, 5, 5, Material.WOOD);
    // Lower central wooden catwalk right over the acid!
    this.fillBridge(126, 226, 354, 226, 7, 5, Material.WOOD);

    // Small ruined stone pillars for cover
    this.fillRect(46, 170, 12, 30, Material.STONE);
    this.fillRect(422, 170, 12, 30, Material.STONE);

    // Wall torches for dramatic dynamic shadows
    this.torches.push(
      { x: 52, y: 168, phase: rng() * 6.28 },
      { x: 428, y: 168, phase: rng() * 6.28 },
      { x: 240, y: 158, phase: rng() * 6.28 },
      { x: 118, y: 102, phase: rng() * 6.28 },
      { x: 362, y: 102, phase: rng() * 6.28 }
    );

    // TNT barrel placements
    this.tntSpawns.push(
      { x: 240, y: 154 },
      { x: 158, y: 182 },
      { x: 322, y: 182 },
      { x: 240, y: 60 }
    );

    // Guaranteed clear spawn coordinates (well above ground)
    this.spawnPoints = [
      { x: 78, y: 180 },
      { x: 402, y: 180 },
      { x: 118, y: 92 },
      { x: 362, y: 92 },
      { x: 240, y: 146 },
      { x: 240, y: 54 },
      { x: 34, y: 204 },
      { x: 446, y: 204 },
    ];
  }

  private buildMagmaFoundry(rng: () => number): void {
    // Basalt frame walls
    this.fillRect(0, 0, 8, this.height, Material.BEDROCK);
    this.fillRect(this.width - 8, 0, 8, this.height, Material.BEDROCK);

    // Heavy left & right basalt cliffside fortresses
    this.fillOrganicIsland(62, 198, 56, 42, Material.STONE, true);
    this.fillOrganicIsland(418, 198, 56, 42, Material.STONE, true);
    this.fillRect(8, 224, 52, 46, Material.BEDROCK);
    this.fillRect(420, 224, 52, 46, Material.BEDROCK);

    // Mid-air crucible anvil island
    this.fillOrganicIsland(240, 206, 54, 24, Material.STONE, true);
    this.fillRect(222, 212, 36, 12, Material.BEDROCK);

    // High basalt ledges
    this.fillOrganicIsland(92, 102, 44, 18, Material.STONE, true);
    this.fillOrganicIsland(388, 102, 44, 18, Material.STONE, true);

    // Slippery Glacial Ice walkways spanning the foundry!
    this.fillBridge(106, 185, 194, 198, 3, 7, Material.ICE);
    this.fillBridge(286, 198, 374, 185, 3, 7, Material.ICE);
    this.fillRect(184, 126, 112, 9, Material.ICE);

    // Suspended wooden scaffolding holding explosive TNT crates
    this.fillRect(138, 152, 44, 6, Material.WOOD);
    this.fillRect(298, 152, 44, 6, Material.WOOD);
    this.fillRect(208, 76, 64, 6, Material.WOOD);

    // Stone shields on cliffs
    this.fillRect(92, 158, 10, 24, Material.STONE);
    this.fillRect(378, 158, 10, 24, Material.STONE);

    this.torches.push(
      { x: 46, y: 164, phase: rng() * 6.28 },
      { x: 434, y: 164, phase: rng() * 6.28 },
      { x: 240, y: 184, phase: rng() * 6.28 },
      { x: 92, y: 84, phase: rng() * 6.28 },
      { x: 388, y: 84, phase: rng() * 6.28 }
    );

    this.tntSpawns.push(
      { x: 160, y: 142 },
      { x: 320, y: 142 },
      { x: 240, y: 114 },
      { x: 240, y: 66 },
      { x: 240, y: 186 }
    );

    this.spawnPoints = [
      { x: 64, y: 160 },
      { x: 416, y: 160 },
      { x: 92, y: 76 },
      { x: 388, y: 76 },
      { x: 240, y: 180 },
      { x: 240, y: 108 },
      { x: 160, y: 136 },
      { x: 320, y: 136 },
    ];
  }

  private buildShatteredLibrary(rng: () => number): void {
    // Obsidian outer walls
    this.fillRect(0, 0, 8, this.height, Material.BEDROCK);
    this.fillRect(this.width - 8, 0, 8, this.height, Material.BEDROCK);

    // 4 stacked destructible timber & stone library floors!
    const floors = [72, 122, 172, 222];
    for (let f = 0; f < floors.length; f++) {
      const fy = floors[f];
      // Side stone alcoves
      this.fillRect(8, fy, 42, 10, Material.STONE);
      this.fillRect(this.width - 50, fy, 42, 10, Material.STONE);

      // Destructible wooden deck across the story with strategic stair/drop gaps
      if (f % 2 === 0) {
        this.fillRect(50, fy, 152, 8, Material.WOOD);
        this.fillRect(278, fy, 152, 8, Material.WOOD);
        // Central stone chandelier platform
        this.fillRect(216, fy + 2, 48, 8, Material.STONE);
      } else {
        this.fillRect(50, fy, 88, 8, Material.WOOD);
        this.fillRect(166, fy, 148, 8, Material.WOOD);
        this.fillRect(342, fy, 88, 8, Material.WOOD);
      }

      // Vertical stone bookshelves / columns between floors
      if (f < floors.length - 1) {
        this.fillRect(114, fy + 8, 10, 42, Material.STONE);
        this.fillRect(356, fy + 8, 10, 42, Material.STONE);
        if (f === 1) {
          this.fillRect(235, fy + 8, 10, 42, Material.STONE);
        }
      }
    }

    // Small bedrock corner anchors on the lowest floor
    this.fillRect(8, 226, 26, 8, Material.BEDROCK);
    this.fillRect(this.width - 34, 226, 26, 8, Material.BEDROCK);

    this.torches.push(
      { x: 28, y: 108, phase: rng() * 6.28 },
      { x: 452, y: 108, phase: rng() * 6.28 },
      { x: 240, y: 108, phase: rng() * 6.28 },
      { x: 28, y: 208, phase: rng() * 6.28 },
      { x: 452, y: 208, phase: rng() * 6.28 }
    );

    this.tntSpawns.push(
      { x: 240, y: 60 },
      { x: 186, y: 110 },
      { x: 294, y: 110 },
      { x: 240, y: 160 },
      { x: 240, y: 210 }
    );

    this.spawnPoints = [
      { x: 76, y: 54 },
      { x: 404, y: 54 },
      { x: 76, y: 104 },
      { x: 404, y: 104 },
      { x: 240, y: 104 },
      { x: 76, y: 154 },
      { x: 404, y: 154 },
      { x: 240, y: 204 },
    ];
  }

  private applySurfaceMoss(): void {
    const mossChance = this.mapId === 'magma_foundry' ? 0.0 : 1.0;
    if (mossChance <= 0) return;

    for (let x = 8; x < this.width - 8; x++) {
      for (let y = 4; y < this.height - 20; y++) {
        const idx = y * this.width + x;
        if (this.grid[idx] === Material.STONE && this.grid[(y - 1) * this.width + x] === Material.EMPTY) {
          const depth = 2 + Math.floor(hash2D(x, y, this.seed + 7) * 3);
          for (let d = 0; d < depth && y + d < this.height; d++) {
            const cIdx = (y + d) * this.width + x;
            if (this.grid[cIdx] === Material.STONE) {
              this.grid[cIdx] = Material.DIRT_MOSS;
            }
          }
        }
      }
    }
  }

  private populateGrass(rng: () => number): void {
    if (this.mapId === 'magma_foundry') return;
    for (let x = 12; x < this.width - 12; x += 4) {
      for (let y = 10; y < this.height - 24; y++) {
        const idx = y * this.width + x;
        if (
          this.grid[idx] === Material.DIRT_MOSS &&
          this.grid[(y - 1) * this.width + x] === Material.EMPTY
        ) {
          if (rng() < 0.68) {
            this.grass.push({
              x: x + Math.floor(rng() * 3) - 1,
              y: y,
              height: 3 + Math.floor(rng() * 4),
              angle: 0,
              angVel: 0,
              color: rng() < 0.5 ? '#2e7d32' : '#388e3c',
              tipColor: rng() < 0.5 ? '#66bb6a' : '#81c784',
              alive: true,
            });
          }
          y += 14; // skip down to avoid stacking
        }
      }
    }
  }

  public getMaterial(x: number, y: number): Material {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) {
      return ix < 0 || ix >= this.width ? Material.BEDROCK : Material.EMPTY;
    }
    return this.grid[iy * this.width + ix] as Material;
  }

  public isSolid(x: number, y: number): boolean {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width) return true;
    if (iy < 0 || iy >= this.height) return false;
    return this.grid[iy * this.width + ix] !== Material.EMPTY;
  }

  public setMaterial(x: number, y: number, mat: Material): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    this.grid[iy * this.width + ix] = mat;
  }

  public getSurfaceLiquidY(x: number): number {
    const col = clamp(Math.floor((x / this.width) * LIQUID_COLS), 0, LIQUID_COLS - 1);
    return this.liquidY + this.waveHeights[col];
  }

  public splashLiquid(x: number, impulse: number): void {
    const col = clamp(Math.floor((x / this.width) * LIQUID_COLS), 0, LIQUID_COLS - 1);
    this.waveVels[col] += impulse;
    if (col > 0) this.waveVels[col - 1] += impulse * 0.55;
    if (col < LIQUID_COLS - 1) this.waveVels[col + 1] += impulse * 0.55;
  }

  /**
   * Paint persistent ectoplasm splatter onto solid surfaces near a hit/death.
   */
  public paintSplatter(cx: number, cy: number, radius: number, colorIndex: number): void {
    const ci = clamp(colorIndex, 1, DestructibleTerrain.SPLATTER_RGB.length - 1);
    const r = Math.ceil(radius);
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + r));
    let touched = false;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * this.width + x;
        if (this.grid[idx] === Material.EMPTY) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d <= radius && hash2D(x, y, ci * 31) < 0.72) {
          this.splatter[idx] = ci;
          touched = true;
        }
      }
    }
    if (touched) {
      this.bakeRect(x0, y0, x1, y1);
    }
  }

  /**
   * Carve an explosion crater, char the newly exposed edge ring, ignite wood, melt ice,
   * disturb nearby foliage, and return pixel debris samples.
   */
  public carveExplosion(
    cx: number,
    cy: number,
    radius: number,
    options?: {
      igniteWood?: boolean;
      meltIce?: boolean;
      charRingWidth?: number;
      maxDebris?: number;
      sliceWoodOnly?: boolean;
    }
  ): CarveResult {
    const igniteWood = options?.igniteWood ?? true;
    const meltIce = options?.meltIce ?? true;
    const charWidth = options?.charRingWidth ?? 4;
    const maxDebris = options?.maxDebris ?? 22;
    const sliceWoodOnly = options?.sliceWoodOnly ?? false;

    const outerR = radius + charWidth + 2;
    const x0 = Math.max(0, Math.floor(cx - outerR));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + outerR));
    const y0 = Math.max(0, Math.floor(cy - outerR));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + outerR));

    let destroyedCount = 0;
    let woodDestroyed = 0;
    let iceDestroyed = 0;
    const debris: DebrisSample[] = [];
    const rSq = radius * radius;
    const charOuterSq = (radius + charWidth) * (radius + charWidth);

    for (let y = y0; y <= y1; y++) {
      const row = y * this.width;
      for (let x = x0; x <= x1; x++) {
        const idx = row + x;
        const mat = this.grid[idx] as Material;
        if (mat === Material.EMPTY || mat === Material.BEDROCK) continue;

        const dx = x - cx;
        const dy = y - cy;
        const dSq = dx * dx + dy * dy;
        const jitter = (hash2D(x, y, this.seed + 99) - 0.5) * radius * 0.28;
        const effectiveRSq = Math.max(1, (radius + jitter) * (radius + jitter));

        if (dSq <= effectiveRSq) {
          if (sliceWoodOnly && mat !== Material.WOOD && mat !== Material.ICE) {
            continue;
          }
          const rgb = this.samplePixelColor(x, y, mat, this.charred[idx], this.splatter[idx]);
          this.grid[idx] = Material.EMPTY;
          this.charred[idx] = 0;
          this.splatter[idx] = 0;
          this.burningCells.delete(idx);
          destroyedCount++;
          if (mat === Material.WOOD) woodDestroyed++;
          if (mat === Material.ICE) iceDestroyed++;

          if (debris.length < maxDebris && ((x + y) & 3) === 0 && hash2D(x, y, 71) < 0.32) {
            debris.push({ x, y, r: rgb[0], g: rgb[1], b: rgb[2], material: mat });
          }
        } else if (!sliceWoodOnly && dSq <= charOuterSq) {
          // Paint dark charred ring on exposed edge
          const d = Math.sqrt(dSq);
          const intensity = Math.floor(clamp(1 - (d - radius) / Math.max(1, charWidth), 0, 1) * 230);
          if (intensity > this.charred[idx]) {
            this.charred[idx] = intensity;
          }
          // Ignite exposed wood on rim
          if (igniteWood && mat === Material.WOOD && hash2D(x, y, 53) < 0.26) {
            this.igniteCell(x, y, 2.0 + hash2D(x, y, 17) * 2.5);
          }
          // Melt ice on rim if fiery
          if (meltIce && mat === Material.ICE && d <= radius + 2.4 && hash2D(x, y, 29) < 0.65) {
            this.grid[idx] = Material.EMPTY;
            iceDestroyed++;
          }
        }
      }
    }

    // Blast shockwave onto grass tufts & cull detached grass
    for (let i = 0; i < this.grass.length; i++) {
      const g = this.grass[i];
      if (!g.alive) continue;
      if (!this.isSolid(g.x, g.y)) {
        g.alive = false;
        continue;
      }
      const dx = g.x - cx;
      const dy = g.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < radius + 34 && d > 0.1) {
        const push = (1 - d / (radius + 34)) * 18;
        g.angVel += (dx >= 0 ? 1 : -1) * push;
      }
    }

    if (destroyedCount > 0 || !sliceWoodOnly) {
      this.bakeRect(x0, y0, x1, y1);
    }

    // Splash liquid if explosion is near liquid surface
    if (cy + radius + 12 >= this.liquidY) {
      this.splashLiquid(cx, clamp(radius * 3.8, 12, 75));
    }

    return { destroyedCount, woodDestroyed, iceDestroyed, debris };
  }

  public igniteCell(x: number, y: number, duration = 2.8): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    const idx = iy * this.width + ix;
    if (this.grid[idx] === Material.WOOD && !this.burningCells.has(idx)) {
      this.burningCells.set(idx, duration);
      this.charred[idx] = Math.max(this.charred[idx], 110);
    }
  }

  public igniteRadius(cx: number, cy: number, radius: number): number {
    let ignited = 0;
    const r = Math.ceil(radius);
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= radius * radius) {
          const idx = y * this.width + x;
          if (this.grid[idx] === Material.WOOD && !this.burningCells.has(idx)) {
            this.burningCells.set(idx, 2.2 + hash2D(x, y, 41) * 2.2);
            this.charred[idx] = Math.max(this.charred[idx], 130);
            ignited++;
          } else if (this.grid[idx] === Material.ICE) {
            this.grid[idx] = Material.EMPTY;
          }
        }
      }
    }
    if (ignited > 0) {
      this.bakeRect(x0, y0, x1, y1);
    }
    return ignited;
  }

  /**
   * Sculpt a temporary/destructible ice bridge segment (used by Frost Ray).
   */
  public buildIceBridge(x1: number, y1: number, x2: number, y2: number, thickness = 5): number {
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
    let minX = this.width;
    let maxX = 0;
    let minY = this.height;
    let maxY = 0;
    let placed = 0;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = Math.round(x1 + (x2 - x1) * t);
      const cy = Math.round(y1 + (y2 - y1) * t);
      for (let oy = -Math.floor(thickness / 2); oy <= Math.floor(thickness / 2); oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const px = cx + ox;
          const py = cy + oy;
          if (px < 8 || px >= this.width - 8 || py < 8 || py >= this.liquidY - 6) continue;
          const idx = py * this.width + px;
          if (this.grid[idx] === Material.EMPTY) {
            this.grid[idx] = Material.ICE;
            this.charred[idx] = 0;
            this.splatter[idx] = 0;
            placed++;
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
        }
      }
    }

    if (placed > 0) {
      this.bakeRect(minX - 1, minY - 1, maxX + 1, maxY + 1);
    }
    return placed;
  }

  /**
   * Advance fire propagation on wood, grass spring oscillators, and 1D spring-column liquid waves.
   */
  public update(
    dt: number,
    suddenDeath: boolean,
    wizardPositions: Array<{ x: number; y: number; vx: number }>
  ): FireParticleEvent[] {
    const fireEvents: FireParticleEvent[] = [];

    // 1. Sudden death rising acid/lava pit
    if (suddenDeath) {
      this.targetLiquidY = Math.max(92, this.targetLiquidY - 6.8 * dt);
    }
    this.liquidY += (this.targetLiquidY - this.liquidY) * Math.min(1, dt * 3);

    // 2. 1D Spring-Column Liquid Wave Simulation
    this.liquidTime += dt;
    const k = 95; // spring stiffness
    const dampFactor = 3.2;
    const spread = 0.24;

    for (let i = 0; i < LIQUID_COLS; i++) {
      const ambient = Math.sin(this.liquidTime * 2.8 + i * 0.45) * 0.65;
      const force = -k * (this.waveHeights[i] - ambient) - dampFactor * this.waveVels[i];
      this.waveVels[i] += force * dt;
      this.waveHeights[i] += this.waveVels[i] * dt;
      this.waveHeights[i] = clamp(this.waveHeights[i], -14, 14);
    }

    // Neighbor wave coupling (2 passes for snappy wave propagation)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < LIQUID_COLS; i++) {
        if (i > 0) {
          const delta = spread * (this.waveHeights[i] - this.waveHeights[i - 1]);
          this.waveVels[i - 1] += delta * 28 * dt;
        }
        if (i < LIQUID_COLS - 1) {
          const delta = spread * (this.waveHeights[i] - this.waveHeights[i + 1]);
          this.waveVels[i + 1] += delta * 28 * dt;
        }
      }
    }

    // 3. Fire Propagation on Wood
    this.fireTickAccum += dt;
    if (this.burningCells.size > 0 && this.fireTickAccum >= 0.12) {
      const stepDt = this.fireTickAccum;
      this.fireTickAccum = 0;

      let dirtyMinX = this.width;
      let dirtyMinY = this.height;
      let dirtyMaxX = -1;
      let dirtyMaxY = -1;

      const toAdd: Array<[number, number]> = [];
      const toDelete: number[] = [];

      let sampled = 0;
      for (const [idx, rem] of this.burningCells) {
        if (this.grid[idx] !== Material.WOOD) {
          toDelete.push(idx);
          continue;
        }
        const x = idx % this.width;
        const y = (idx / this.width) | 0;
        const nextRem = rem - stepDt;

        // Emit visual fire/smoke sample (throttled)
        if (sampled < 16 && Math.random() < 0.25) {
          fireEvents.push({ x, y, kind: Math.random() < 0.7 ? 'fire' : 'smoke' });
          sampled++;
        }

        // Spread to adjacent wood pixels
        if (this.burningCells.size + toAdd.length < 420 && Math.random() < 0.22) {
          const ox = Math.floor(Math.random() * 5) - 2;
          const oy = Math.floor(Math.random() * 5) - 2;
          const nx = x + ox;
          const ny = y + oy;
          if (nx >= 0 && nx < this.width && ny >= 0 && ny < this.height) {
            const nIdx = ny * this.width + nx;
            if (this.grid[nIdx] === Material.WOOD && !this.burningCells.has(nIdx)) {
              toAdd.push([nIdx, 1.8 + Math.random() * 2.2]);
              this.charred[nIdx] = Math.max(this.charred[nIdx], 125);
              if (nx < dirtyMinX) dirtyMinX = nx;
              if (nx > dirtyMaxX) dirtyMaxX = nx;
              if (ny < dirtyMinY) dirtyMinY = ny;
              if (ny > dirtyMaxY) dirtyMaxY = ny;
            }
          }
        }

        if (nextRem <= 0) {
          this.grid[idx] = Material.EMPTY;
          this.charred[idx] = 0;
          toDelete.push(idx);
          if (sampled < 20) {
            fireEvents.push({ x, y, kind: 'ember' });
            sampled++;
          }
          if (x < dirtyMinX) dirtyMinX = x;
          if (x > dirtyMaxX) dirtyMaxX = x;
          if (y < dirtyMinY) dirtyMinY = y;
          if (y > dirtyMaxY) dirtyMaxY = y;
        } else {
          this.burningCells.set(idx, nextRem);
        }
      }

      for (let i = 0; i < toDelete.length; i++) {
        this.burningCells.delete(toDelete[i]);
      }
      for (let i = 0; i < toAdd.length; i++) {
        this.burningCells.set(toAdd[i][0], toAdd[i][1]);
      }

      if (dirtyMaxX >= dirtyMinX) {
        this.bakeRect(dirtyMinX - 1, dirtyMinY - 1, dirtyMaxX + 1, dirtyMaxY + 1);
      }
    }

    // 4. Interactive Grass Spring Oscillators
    const wind = Math.sin(this.liquidTime * 1.9) * 0.12;
    for (let i = 0; i < this.grass.length; i++) {
      const g = this.grass[i];
      if (!g.alive) continue;

      // Wizard proximity push
      for (let w = 0; w < wizardPositions.length; w++) {
        const wp = wizardPositions[w];
        const dx = g.x - wp.x;
        const dy = g.y - wp.y;
        if (dx * dx + dy * dy < 160) {
          g.angVel += clamp(wp.vx * 0.14 + (dx >= 0 ? 4 : -4), -18, 18) * dt * 10;
        }
      }

      const springAcc = -42 * (g.angle - wind) - 5.5 * g.angVel;
      g.angVel += springAcc * dt;
      g.angle = clamp(g.angle + g.angVel * dt, -1.15, 1.15);
    }

    return fireEvents;
  }

  /**
   * Sample pixel RGB for a terrain cell based on material, depth, cracks, moss, charring, and splatters.
   */
  private samplePixelColor(
    x: number,
    y: number,
    mat: Material,
    charVal: number,
    splatVal: number
  ): [number, number, number] {
    let r = 60;
    let g = 70;
    let b = 95;
    const h = hash2D(x, y, this.seed);
    const topExposed = y > 0 && this.grid[(y - 1) * this.width + x] === Material.EMPTY;
    const top2Exposed = y > 1 && this.grid[(y - 2) * this.width + x] === Material.EMPTY;

    if (mat === Material.BEDROCK) {
      const brick = ((x >> 3) + (y >> 2)) & 1;
      r = brick ? 26 : 32;
      g = brick ? 25 : 31;
      b = brick ? 38 : 46;
      if (x % 8 === 0 || y % 6 === 0) {
        r -= 8;
        g -= 8;
        b -= 10;
      }
      if (topExposed) {
        r += 18;
        g += 18;
        b += 26;
      }
    } else if (mat === Material.STONE) {
      const n = valueNoise2D(x * 0.14, y * 0.14, this.seed);
      const isFoundry = this.mapId === 'magma_foundry';
      if (isFoundry) {
        // Dark volcanic basalt
        if (n < 0.36) {
          r = 46; g = 42; b = 54;
        } else if (n < 0.7) {
          r = 68; g = 60; b = 74;
        } else {
          r = 94; g = 82; b = 96;
        }
      } else {
        // Dungeon slate stone (#343b52, #4d5775, #7784a8)
        if (n < 0.35) {
          r = 52; g = 59; b = 82;
        } else if (n < 0.72) {
          r = 77; g = 87; b = 117;
        } else {
          r = 109; g = 122; b = 158;
        }
      }
      // Stone masonry seams & cracks
      const mortarY = y % 7 === 0;
      const mortarX = (x + (Math.floor(y / 7) % 2) * 6) % 12 === 0;
      if ((mortarY || mortarX) && h > 0.25) {
        r = Math.max(14, r - 24);
        g = Math.max(14, g - 24);
        b = Math.max(20, b - 26);
      }
      if (topExposed) {
        r = Math.min(255, r + 32);
        g = Math.min(255, g + 34);
        b = Math.min(255, b + 42);
      }
    } else if (mat === Material.DIRT_MOSS) {
      if (topExposed) {
        r = h > 0.4 ? 102 : 76;
        g = h > 0.4 ? 187 : 158;
        b = h > 0.4 ? 106 : 80;
      } else if (top2Exposed) {
        r = 56;
        g = 142;
        b = 60;
      } else {
        r = 66 + (h > 0.5 ? 12 : 0);
        g = 86 + (h > 0.5 ? 10 : 0);
        b = 72;
      }
    } else if (mat === Material.WOOD) {
      // Timber planks (#5d3a1a, #8c5828, #b57a42)
      const grain = ((y + Math.floor(hash2D(x >> 2, y, this.seed) * 2)) % 3);
      if (grain === 0) {
        r = 93; g = 58; b = 26;
      } else if (grain === 1) {
        r = 140; g = 88; b = 40;
      } else {
        r = 181; g = 122; b = 66;
      }
      if (x % 14 === 0) {
        r -= 28; g -= 20; b -= 12;
      }
      if (topExposed) {
        r = Math.min(255, r + 26);
        g = Math.min(255, g + 22);
        b = Math.min(255, b + 14);
      }
    } else if (mat === Material.ICE) {
      const streak = ((x + y) % 9 === 0) || topExposed;
      if (streak) {
        r = 212; g = 246; b = 255;
      } else if (h > 0.55) {
        r = 152; g = 228; b = 255;
      } else {
        r = 104; g = 198; b = 246;
      }
    }

    // Apply persistent wizard ectoplasm splatter
    if (splatVal > 0 && splatVal < DestructibleTerrain.SPLATTER_RGB.length) {
      const sp = DestructibleTerrain.SPLATTER_RGB[splatVal];
      r = Math.round(r * 0.3 + sp[0] * 0.7);
      g = Math.round(g * 0.3 + sp[1] * 0.7);
      b = Math.round(b * 0.3 + sp[2] * 0.7);
    }

    // Apply blast charring dark ring + faint ember speckle
    if (charVal > 0) {
      const f = clamp(1 - (charVal / 255) * 0.78, 0.18, 1);
      r = Math.round(r * f);
      g = Math.round(g * f * 0.92);
      b = Math.round(b * f * 0.85);
      if (charVal > 185 && h > 0.88) {
        r = 255;
        g = 110;
        b = 30;
      }
    }

    return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
  }

  /**
   * Dirty-rectangle re-bake of terrain pixels into the offscreen terrain canvas.
   */
  public bakeRect(x0: number, y0: number, x1: number, y1: number): void {
    if (!this.ctx || !this.imageData) return;
    const rx0 = clamp(Math.floor(x0), 0, this.width - 1);
    const ry0 = clamp(Math.floor(y0), 0, this.height - 1);
    const rx1 = clamp(Math.ceil(x1), 0, this.width - 1);
    const ry1 = clamp(Math.ceil(y1), 0, this.height - 1);

    const data = this.imageData.data;
    for (let y = ry0; y <= ry1; y++) {
      const row = y * this.width;
      for (let x = rx0; x <= rx1; x++) {
        const idx = row + x;
        const p = idx * 4;
        const mat = this.grid[idx] as Material;
        if (mat === Material.EMPTY) {
          data[p] = 0;
          data[p + 1] = 0;
          data[p + 2] = 0;
          data[p + 3] = 0;
        } else {
          const rgb = this.samplePixelColor(x, y, mat, this.charred[idx], this.splatter[idx]);
          data[p] = rgb[0];
          data[p + 1] = rgb[1];
          data[p + 2] = rgb[2];
          data[p + 3] = mat === Material.ICE ? 236 : 255;
        }
      }
    }

    this.ctx.putImageData(
      this.imageData,
      0,
      0,
      rx0,
      ry0,
      rx1 - rx0 + 1,
      ry1 - ry0 + 1
    );
    this.version++;
  }

  public renderTerrain(ctx: CanvasRenderingContext2D): void {
    // Draw wall torches behind/on terrain
    for (let i = 0; i < this.torches.length; i++) {
      const t = this.torches[i];
      const flicker = Math.sin(this.liquidTime * 14 + t.phase) * 0.8;
      ctx.fillStyle = '#4e342e';
      ctx.fillRect(Math.round(t.x - 1), Math.round(t.y), 2, 7);
      ctx.fillStyle = '#ff6d00';
      ctx.fillRect(Math.round(t.x - 1), Math.round(t.y - 3 + flicker * 0.5), 3, 3);
      ctx.fillStyle = '#fff59d';
      ctx.fillRect(Math.round(t.x), Math.round(t.y - 2), 1, 2);
    }

    // Blit pre-baked pixel terrain canvas
    if (this.canvas) {
      ctx.drawImage(this.canvas, 0, 0);
    }

    // Draw live burning wood flicker pixels
    if (this.burningCells.size > 0) {
      ctx.fillStyle = '#ff6d00';
      let count = 0;
      for (const idx of this.burningCells.keys()) {
        if ((count++ & 1) !== 0) continue;
        const x = idx % this.width;
        const y = (idx / this.width) | 0;
        ctx.fillRect(x, y - 1, 1, 2);
      }
    }

    // Render interactive swaying pixel grass tufts
    for (let i = 0; i < this.grass.length; i++) {
      const g = this.grass[i];
      if (!g.alive) continue;
      const tipX = Math.round(g.x + Math.sin(g.angle) * g.height);
      const tipY = Math.round(g.y - Math.cos(g.angle) * g.height);
      const midX = Math.round((g.x + tipX) * 0.5);
      const midY = Math.round((g.y + tipY) * 0.5);
      ctx.fillStyle = g.color;
      ctx.fillRect(g.x, g.y - 1, 1, 1);
      ctx.fillRect(midX, midY, 1, 2);
      ctx.fillStyle = g.tipColor;
      ctx.fillRect(tipX, tipY, 1, 1);
    }
  }

  public renderLiquid(ctx: CanvasRenderingContext2D): void {
    const isAcid = this.hazardType === 'acid';
    const colW = this.width / LIQUID_COLS;

    // Main translucent liquid body
    ctx.fillStyle = isAcid ? 'rgba(0, 178, 68, 0.84)' : 'rgba(220, 48, 0, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, this.height);
    for (let i = 0; i < LIQUID_COLS; i++) {
      const x = i * colW;
      const y = this.liquidY + this.waveHeights[i];
      ctx.lineTo(x, y);
    }
    ctx.lineTo(this.width, this.liquidY + this.waveHeights[LIQUID_COLS - 1]);
    ctx.lineTo(this.width, this.height);
    ctx.closePath();
    ctx.fill();

    // Bright glowing pixel foam crust along top wave
    ctx.fillStyle = isAcid ? '#76ff03' : '#ffab00';
    for (let i = 0; i < LIQUID_COLS; i++) {
      const x = Math.floor(i * colW);
      const y = Math.round(this.liquidY + this.waveHeights[i]);
      ctx.fillRect(x, y, Math.ceil(colW), 2);
    }

    // Specular hot pixels + rising bubbles
    ctx.fillStyle = isAcid ? '#ccff90' : '#fff59d';
    for (let i = 0; i < 18; i++) {
      const bx = Math.floor(((i * 37 + this.liquidTime * 12) % (this.width - 20)) + 10);
      const surface = this.getSurfaceLiquidY(bx);
      const depth = ((this.liquidTime * 18 + i * 19) % 14);
      const by = Math.round(surface + 14 - depth);
      if (by < this.height) {
        ctx.fillRect(bx, by, 2, 1);
      }
    }
  }
}
