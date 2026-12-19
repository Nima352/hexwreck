import {
  Material,
  SPELL_DEFS,
  SpellId,
  TntBarrel,
  Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types';
import {
  VerletNode,
  clamp,
  createVerletChain,
  normalize,
  raycastGrid,
  stepVerletChain,
} from '../math';
import type { DestructibleTerrain } from '../terrain/DestructibleTerrain';
import type { DynamicLight, LightingAndParticles } from '../vfx/LightingAndParticles';
import type { SoundEngine } from '../audio/SoundEngine';
import type { Wizard } from '../entities/Wizard';

export interface Projectile {
  id: number;
  spellId: SpellId;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  bounces: number;
  maxBounces: number;
  gravity: number;
  parried: boolean;
  spinAngle: number;
  alive: boolean;
}

export interface GrappleRope {
  ownerId: string;
  active: boolean;
  state: 'extending' | 'latched_terrain' | 'latched_wizard' | 'latched_tnt';
  tipX: number;
  tipY: number;
  vx: number;
  vy: number;
  targetWizardId: string | null;
  targetTntId: number | null;
  restLength: number;
  life: number;
  nodes: VerletNode[];
}

export interface BlackHoleEntity {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  alive: boolean;
}

export interface LightningArc {
  points: Vec2[];
  life: number;
  maxLife: number;
}

export interface WindConeFx {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
}

export interface PendingMeteor {
  ownerId: string;
  targetX: number;
  delay: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  launched: boolean;
  alive: boolean;
}

export interface SpellCallbacks {
  nowTime: number;
  onExplosion: (
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    knockback: number,
    ownerId: string | null,
    igniteWood: boolean,
    colorHex: string
  ) => void;
  onWizardDamaged: (
    victim: Wizard,
    attackerId: string | null,
    damage: number,
    kx: number,
    ky: number
  ) => void;
  onParrySuccess: (parrier: Wizard) => void;
  onSwapSuccess: (caster: Wizard, victim: Wizard) => void;
  onTntHit: (barrel: TntBarrel, attackerId: string | null, kx: number, ky: number, ignite: boolean) => void;
}

export class SpellManager {
  public projectiles: Projectile[] = [];
  public grapples: Map<string, GrappleRope> = new Map();
  public blackHoles: BlackHoleEntity[] = [];
  public lightningArcs: LightningArc[] = [];
  public windCones: WindConeFx[] = [];
  public meteors: PendingMeteor[] = [];
  private nextId = 1;

  public clear(): void {
    this.projectiles = [];
    this.grapples.clear();
    this.blackHoles = [];
    this.lightningArcs = [];
    this.windCones = [];
    this.meteors = [];
  }

  public releaseGrapple(ownerId: string): void {
    this.grapples.delete(ownerId);
  }

  public castSpell(
    caster: Wizard,
    wizards: Wizard[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): boolean {
    const spellId = caster.getActiveSpell();
    const def = SPELL_DEFS[spellId];

    // Special toggle: if grapple is already active, casting again releases it without spending extra charge
    if (spellId === 'grapple' && this.grapples.has(caster.id)) {
      this.grapples.delete(caster.id);
      caster.isGrappling = false;
      caster.fireCooldown = 0.16;
      return true;
    }

    if (caster.fireCooldown > 0 || caster.stunTimer > 0 || caster.frozenTimer > 0) {
      return false;
    }

    const tip = caster.getStaffTip();
    const dirX = Math.cos(caster.aimAngle);
    const dirY = Math.sin(caster.aimAngle);

    caster.fireCooldown = def.cooldown;
    caster.staffRecoil = 1.0;
    caster.vx -= dirX * def.recoil;
    caster.vy -= dirY * def.recoil * 0.65;
    caster.consumeActiveSpellCharge();

    // Muzzle flash burst
    vfx.spawnBurst(tip.x, tip.y, 5, [def.color, '#ffffff'], 25, 75, 0.08, 0.2, 10, 1.5, true);

    switch (spellId) {
      case 'arcane_bolt': {
        this.projectiles.push({
          id: this.nextId++,
          spellId,
          ownerId: caster.id,
          x: tip.x,
          y: tip.y,
          vx: dirX * 265,
          vy: dirY * 265,
          radius: 2.5,
          life: 1.5,
          maxLife: 1.5,
          bounces: 0,
          maxBounces: 0,
          gravity: 16,
          parried: false,
          spinAngle: 0,
          alive: true,
        });
        sound.playArcaneBolt();
        break;
      }

      case 'fireball': {
        this.projectiles.push({
          id: this.nextId++,
          spellId,
          ownerId: caster.id,
          x: tip.x,
          y: tip.y,
          vx: dirX * 198,
          vy: dirY * 198 - 22,
          radius: 4.5,
          life: 2.6,
          maxLife: 2.6,
          bounces: 0,
          maxBounces: 0,
          gravity: 195,
          parried: false,
          spinAngle: 0,
          alive: true,
        });
        sound.playFireballCast();
        vfx.addShake(0.14, -dirX, -dirY);
        break;
      }

      case 'grapple': {
        const nodes = createVerletChain(12, tip.x, tip.y, 4);
        this.grapples.set(caster.id, {
          ownerId: caster.id,
          active: true,
          state: 'extending',
          tipX: tip.x,
          tipY: tip.y,
          vx: dirX * 380,
          vy: dirY * 380,
          targetWizardId: null,
          targetTntId: null,
          restLength: 60,
          life: 2.6,
          nodes,
        });
        caster.isGrappling = true;
        sound.playGrappleZip();
        break;
      }

      case 'black_hole': {
        this.blackHoles.push({
          id: this.nextId++,
          ownerId: caster.id,
          x: tip.x + dirX * 4,
          y: tip.y + dirY * 4,
          vx: dirX * 56,
          vy: dirY * 56,
          life: 2.5,
          maxLife: 2.5,
          radius: 108,
          alive: true,
        });
        sound.playBlackHole();
        vfx.addShake(0.18, dirX, dirY);
        break;
      }

      case 'gale_cannon': {
        this.castGaleCannon(caster, tip, dirX, dirY, wizards, barrels, terrain, vfx, sound, cb);
        break;
      }

      case 'chain_lightning': {
        this.castChainLightning(caster, tip, dirX, dirY, wizards, barrels, terrain, vfx, sound, cb);
        break;
      }

      case 'frost_ray': {
        this.projectiles.push({
          id: this.nextId++,
          spellId,
          ownerId: caster.id,
          x: tip.x,
          y: tip.y,
          vx: dirX * 290,
          vy: dirY * 290,
          radius: 3.5,
          life: 0.42, // sculpts an ice bridge at end of flight if nothing hit!
          maxLife: 0.42,
          bounces: 0,
          maxBounces: 0,
          gravity: 0,
          parried: false,
          spinAngle: 0,
          alive: true,
        });
        sound.playFrostFreeze();
        break;
      }

      case 'sawblade': {
        this.projectiles.push({
          id: this.nextId++,
          spellId,
          ownerId: caster.id,
          x: tip.x,
          y: tip.y,
          vx: dirX * 265,
          vy: dirY * 265,
          radius: 5,
          life: 4.5,
          maxLife: 4.5,
          bounces: 0,
          maxBounces: 5,
          gravity: 14,
          parried: false,
          spinAngle: 0,
          alive: true,
        });
        sound.playSawblade(false);
        break;
      }

      case 'blink_swap': {
        this.projectiles.push({
          id: this.nextId++,
          spellId,
          ownerId: caster.id,
          x: tip.x,
          y: tip.y,
          vx: dirX * 340,
          vy: dirY * 340,
          radius: 3.5,
          life: 1.15,
          maxLife: 1.15,
          bounces: 0,
          maxBounces: 0,
          gravity: 0,
          parried: false,
          spinAngle: 0,
          alive: true,
        });
        sound.playBlinkSwap();
        break;
      }

      case 'meteor_apocalypse': {
        const targetX = clamp(caster.x + dirX * 110, 40, WORLD_WIDTH - 40);
        for (let i = 0; i < 3; i++) {
          const offset = (i - 1) * 44 + (Math.random() - 0.5) * 14;
          const tx = clamp(targetX + offset, 26, WORLD_WIDTH - 26);
          const startX = clamp(tx - 65 + Math.random() * 20, 10, WORLD_WIDTH - 10);
          this.meteors.push({
            ownerId: caster.id,
            targetX: tx,
            delay: 0.25 + i * 0.34,
            x: startX,
            y: -18,
            vx: (tx - startX) * 1.15,
            vy: 235 + i * 16,
            launched: false,
            alive: true,
          });
        }
        sound.playMeteor();
        vfx.spawnCallout(targetX, 34, 'METEOR STORM!', '#ffd54f');
        vfx.addShake(0.32, 0, 1);
        break;
      }
    }

    return true;
  }

  private castGaleCannon(
    caster: Wizard,
    tip: Vec2,
    dirX: number,
    dirY: number,
    wizards: Wizard[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    const reach = 102;
    const minDot = Math.cos(0.68); // wide wind cone
    sound.playGaleCannon();
    vfx.addShake(0.24, dirX, dirY);
    this.windCones.push({
      x: tip.x,
      y: tip.y,
      angle: caster.aimAngle,
      life: 0.22,
      maxLife: 0.22,
    });

    // Wind streaks
    for (let i = 0; i < 16; i++) {
      const spread = (Math.random() - 0.5) * 1.05;
      const a = caster.aimAngle + spread;
      const spd = 140 + Math.random() * 145;
      vfx.spawnParticle(
        tip.x,
        tip.y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        i % 2 === 0 ? '#e6fffa' : '#5eead4',
        0.22 + Math.random() * 0.16,
        1.5,
        0,
        0.92,
        true
      );
    }

    // Blast rival wizards!
    for (let i = 0; i < wizards.length; i++) {
      const w = wizards[i];
      if (!w.alive || w.id === caster.id) continue;
      const dx = w.x - tip.x;
      const dy = w.y - tip.y;
      const d = Math.hypot(dx, dy);
      if (d < reach && d > 0.1) {
        const dot = (dx / d) * dirX + (dy / d) * dirY;
        if (dot >= minDot || d < 18) {
          const power = (1 - d / reach) * 240 + 145;
          cb.onWizardDamaged(w, caster.id, 6, dirX * power, dirY * power - 85);
          w.applyCapeBlast(tip.x, tip.y, 180);
          w.panicTimer = 0.55;
        }
      }
    }

    // Blast TNT barrels across the arena!
    for (let i = 0; i < barrels.length; i++) {
      const b = barrels[i];
      if (!b.alive) continue;
      const dx = b.x - tip.x;
      const dy = b.y - tip.y;
      const d = Math.hypot(dx, dy);
      if (d < reach && d > 0.1) {
        const dot = (dx / d) * dirX + (dy / d) * dirY;
        if (dot >= minDot || d < 20) {
          cb.onTntHit(b, caster.id, dirX * 280, dirY * 240 - 95, false);
        }
      }
    }

    // Reflect incoming projectiles!
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.alive) continue;
      const dx = p.x - tip.x;
      const dy = p.y - tip.y;
      const d = Math.hypot(dx, dy);
      if (d < reach) {
        const dot = d > 0.1 ? (dx / d) * dirX + (dy / d) * dirY : 1;
        if (dot >= minDot || d < 22) {
          const spd = Math.max(220, Math.hypot(p.vx, p.vy) * 1.35);
          p.vx = dirX * spd;
          p.vy = dirY * spd;
          p.ownerId = caster.id;
          p.parried = true;
          vfx.spawnCallout(p.x, p.y - 8, 'DEFLECT!', '#5eead4');
        }
      }
    }

    // Ripple liquid surface if blasting downward
    if (tip.y + dirY * reach >= terrain.liquidY - 10) {
      terrain.splashLiquid(tip.x + dirX * 50, 26);
    }
  }

  private castChainLightning(
    caster: Wizard,
    tip: Vec2,
    dirX: number,
    dirY: number,
    wizards: Wizard[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    sound.playChainLightning();
    vfx.addShake(0.28, dirX, dirY);

    const maxRange = 175;
    const hitIds = new Set<string>([caster.id]);

    // Find primary target near ray, else strike terrain ray endpoint
    const ray = raycastGrid(tip.x, tip.y, dirX, dirY, maxRange, (x, y) => terrain.isSolid(x, y), 2);
    let firstTarget: Wizard | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < wizards.length; i++) {
      const w = wizards[i];
      if (!w.alive || w.id === caster.id) continue;
      const dx = w.x - tip.x;
      const dy = w.y - tip.y;
      const along = dx * dirX + dy * dirY;
      if (along < 0 || along > ray.distance + 10) continue;
      const perp = Math.abs(dx * -dirY + dy * dirX);
      if (perp < 26 && along < bestScore) {
        bestScore = along;
        firstTarget = w;
      }
    }

    let curX = tip.x;
    let curY = tip.y;

    if (firstTarget) {
      const targets: Wizard[] = [firstTarget];
      hitIds.add(firstTarget.id);

      // Chain up to 2 additional nearby foes (3 total!)
      let anchor: Wizard = firstTarget;
      for (let hop = 0; hop < 2; hop++) {
        let nextTarget: Wizard | null = null;
        let minDist = 105;
        for (let i = 0; i < wizards.length; i++) {
          const w = wizards[i];
          if (!w.alive || hitIds.has(w.id)) continue;
          const d = Math.hypot(w.x - anchor.x, w.y - anchor.y);
          if (d < minDist) {
            minDist = d;
            nextTarget = w;
          }
        }
        if (nextTarget) {
          targets.push(nextTarget);
          hitIds.add(nextTarget.id);
          anchor = nextTarget;
        } else {
          break;
        }
      }

      for (let t = 0; t < targets.length; t++) {
        const victim = targets[t];
        this.spawnJaggedArc(curX, curY, victim.x, victim.y);
        const dir = normalize(victim.x - curX, victim.y - curY);
        const dmg = t === 0 ? 28 : 20;
        victim.stunTimer = Math.max(victim.stunTimer, 0.38);
        cb.onWizardDamaged(victim, caster.id, dmg, dir.x * 135, dir.y * 95 - 55);
        vfx.spawnBurst(victim.x, victim.y, 12, ['#ffffff', '#7dd3fc', '#38bdf8'], 40, 130, 0.12, 0.32, 40, 1.5, true);
        curX = victim.x;
        curY = victim.y;
      }
      vfx.triggerHitStop(0.035);
    } else {
      // Strike terrain or TNT barrel along ray
      this.spawnJaggedArc(tip.x, tip.y, ray.x, ray.y);
      vfx.spawnBurst(ray.x, ray.y, 10, ['#ffffff', '#7dd3fc', '#38bdf8'], 35, 110, 0.12, 0.3, 60, 1.5, true);
      if (ray.hit) {
        terrain.carveExplosion(ray.x, ray.y, 6, { igniteWood: true, meltIce: true, maxDebris: 6 });
      }
      for (let i = 0; i < barrels.length; i++) {
        const b = barrels[i];
        if (!b.alive) continue;
        if (Math.hypot(b.x - ray.x, b.y - ray.y) < 22) {
          cb.onTntHit(b, caster.id, dirX * 70, -60, true);
        }
      }
    }
  }

  private spawnJaggedArc(x1: number, y1: number, x2: number, y2: number): void {
    const segs = Math.max(5, Math.min(14, Math.floor(Math.hypot(x2 - x1, y2 - y1) / 11)));
    const pts: Vec2[] = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const jitter = (Math.random() - 0.5) * 14;
      pts.push({
        x: x1 + dx * t + nx * jitter,
        y: y1 + dy * t + ny * jitter,
      });
    }
    pts.push({ x: x2, y: y2 });
    this.lightningArcs.push({ points: pts, life: 0.22, maxLife: 0.22 });
  }

  public update(
    dt: number,
    wizards: Wizard[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    this.updateProjectiles(dt, wizards, barrels, terrain, vfx, sound, cb);
    this.updateGrapples(dt, wizards, barrels, terrain, vfx, sound);
    this.updateBlackHoles(dt, wizards, barrels, terrain, vfx, sound, cb);
    this.updateMeteors(dt, terrain, vfx, sound, cb);

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) this.lightningArcs.splice(i, 1);
    }

    for (let i = this.windCones.length - 1; i >= 0; i--) {
      this.windCones[i].life -= dt;
      if (this.windCones[i].life <= 0) this.windCones.splice(i, 1);
    }
  }

  private updateProjectiles(
    dt: number,
    wizards: Wizard[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.alive) {
        this.projectiles.splice(i, 1);
        continue;
      }

      p.life -= dt;
      p.vy += p.gravity * dt;
      p.spinAngle += dt * 22;

      // Sub-step fast projectiles so they never tunnel through thin bridges or wizards
      const moveDist = Math.hypot(p.vx * dt, p.vy * dt);
      const subSteps = Math.max(1, Math.ceil(moveDist / 3));
      const subDt = dt / subSteps;

      for (let s = 0; s < subSteps && p.alive; s++) {
        const nx = p.x + p.vx * subDt;
        const ny = p.y + p.vy * subDt;

        // 1. Check wizard collisions (including Skill Parry!)
        for (let wIdx = 0; wIdx < wizards.length; wIdx++) {
          const w = wizards[wIdx];
          if (!w.alive) continue;
          // Sawblade can hurt its own caster after 1st bounce!
          const canHitOwner = p.spellId === 'sawblade' && p.bounces >= 1;
          if (w.id === p.ownerId && !canHitOwner && !p.parried) continue;

          const d = Math.hypot(nx - w.x, ny - (w.y - 1));
          if (d <= p.radius + w.radius + 1.5) {
            // Check 115ms Dash Parry window!
            if (w.parryTimer > 0 && w.id !== p.ownerId) {
              const spd = Math.hypot(p.vx, p.vy) * 1.5;
              const aimDirX = Math.cos(w.aimAngle);
              const aimDirY = Math.sin(w.aimAngle);
              p.vx = aimDirX * spd;
              p.vy = aimDirY * spd;
              p.ownerId = w.id;
              p.parried = true;
              p.life = Math.max(p.life, 1.2);
              p.x = w.x + aimDirX * 10;
              p.y = w.y + aimDirY * 10;
              sound.playParry();
              vfx.triggerHitStop(0.055);
              vfx.addShake(0.32, aimDirX, aimDirY);
              vfx.spawnRing(w.x, w.y, 22, '#ffd54f', 0.25);
              vfx.spawnBurst(w.x, w.y, 16, ['#ffd54f', '#ffffff', '#ffab00'], 45, 140, 0.16, 0.4, 60, 2, true);
              vfx.spawnCallout(w.x, w.y - 14, 'PARRY!', '#ffd54f');
              cb.onParrySuccess(w);
              break;
            }

            this.handleProjectileWizardHit(p, w, wizards, terrain, vfx, sound, cb);
            break;
          }
        }
        if (!p.alive) break;

        // 2. Check TNT barrel hits
        for (let bIdx = 0; bIdx < barrels.length; bIdx++) {
          const b = barrels[bIdx];
          if (!b.alive) continue;
          if (Math.hypot(nx - b.x, ny - b.y) <= p.radius + b.radius + 1) {
            const dir = normalize(p.vx, p.vy);
            if (p.spellId === 'fireball') {
              cb.onExplosion(nx, ny, 24, 34, 210, p.ownerId, true, '#ff6d00');
              cb.onTntHit(b, p.ownerId, dir.x * 90, -80, true);
              p.alive = false;
            } else {
              cb.onTntHit(b, p.ownerId, dir.x * 110, dir.y * 80 - 40, p.spellId === 'sawblade' || p.spellId === 'arcane_bolt');
              if (p.spellId !== 'sawblade') p.alive = false;
            }
            break;
          }
        }
        if (!p.alive) break;

        // 3. Check Terrain collision
        const hitMat = terrain.getMaterial(nx, ny);
        if (hitMat !== Material.EMPTY) {
          this.handleProjectileTerrainHit(p, nx, ny, hitMat, wizards, terrain, vfx, sound, cb);
          break;
        }

        // 4. Liquid surface splash
        if (ny >= terrain.getSurfaceLiquidY(nx)) {
          terrain.splashLiquid(nx, p.spellId === 'fireball' ? 32 : 12);
          sound.playAcidSplash();
          const col = terrain.hazardType === 'acid' ? '#76ff03' : '#ff9100';
          vfx.spawnBurst(nx, ny - 2, 8, [col, '#ffffff'], 25, 75, 0.18, 0.35, 140, 1.5, true);
          p.alive = false;
          break;
        }

        p.x = nx;
        p.y = ny;
      }

      // Trail particles
      if (p.alive) {
        if (p.spellId === 'fireball') {
          vfx.spawnParticle(p.x, p.y, (Math.random() - 0.5) * 20, -15 - Math.random() * 15, Math.random() < 0.5 ? '#ff6d00' : '#ffea00', 0.22, 2, -20, 0.94, true);
          if (Math.random() < 0.45) {
            vfx.spawnParticle(p.x, p.y, (Math.random() - 0.5) * 14, -22, '#475569', 0.35, 2, -15, 0.96, false);
          }
        } else if (p.spellId === 'arcane_bolt' && Math.random() < 0.65) {
          vfx.spawnParticle(p.x, p.y, 0, 0, '#63e6ff', 0.14, 1.2, 0, 0.9, true);
        } else if (p.spellId === 'frost_ray') {
          vfx.spawnParticle(p.x, p.y, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, '#c7f0ff', 0.18, 1.5, 10, 0.94, true);
        } else if (p.spellId === 'blink_swap') {
          vfx.spawnParticle(p.x, p.y, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24, '#ff66cc', 0.2, 1.5, 0, 0.92, true);
        } else if (p.spellId === 'sawblade' && Math.random() < 0.5) {
          vfx.spawnParticle(p.x, p.y, -p.vx * 0.15, -p.vy * 0.15, '#fde047', 0.15, 1.2, 50, 0.95, true);
        }
      }

      // End-of-life special behavior (Frost Ray builds an ice bridge in open air!)
      if (p.alive && p.life <= 0) {
        if (p.spellId === 'frost_ray') {
          const dir = normalize(p.vx, p.vy);
          const perpX = -dir.y;
          const perpY = dir.x;
          // Build a horizontal-leaning platform/bridge centered at end point
          terrain.buildIceBridge(p.x - 16, p.y, p.x + 16, p.y + clamp(perpY * 4, -4, 4), 5);
          vfx.spawnBurst(p.x, p.y, 12, ['#c7f0ff', '#74d3ff', '#ffffff'], 20, 65, 0.2, 0.4, 40, 1.5, true);
          vfx.spawnCallout(p.x, p.y - 8, 'ICE BRIDGE', '#9ee8ff');
          sound.playFrostFreeze();
        }
        p.alive = false;
      }

      if (!p.alive || p.x < -10 || p.x > WORLD_WIDTH + 10 || p.y > WORLD_HEIGHT + 20) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private handleProjectileWizardHit(
    p: Projectile,
    victim: Wizard,
    wizards: Wizard[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    const dir = normalize(p.vx, p.vy);

    if (p.spellId === 'arcane_bolt') {
      cb.onWizardDamaged(victim, p.ownerId, p.parried ? 22 : 12, dir.x * 78, dir.y * 55 - 24);
      vfx.spawnBurst(p.x, p.y, 7, ['#63e6ff', '#ffffff'], 30, 85, 0.12, 0.28, 60, 1.5, true);
      p.alive = false;
    } else if (p.spellId === 'fireball') {
      cb.onExplosion(p.x, p.y, 26, p.parried ? 48 : 34, 215, p.ownerId, true, '#ff6d00');
      p.alive = false;
    } else if (p.spellId === 'frost_ray') {
      victim.frozenTimer = 2.2;
      cb.onWizardDamaged(victim, p.ownerId, 10, dir.x * 110, -45);
      vfx.spawnBurst(victim.x, victim.y, 14, ['#c7f0ff', '#74d3ff', '#ffffff'], 30, 95, 0.2, 0.45, 70, 2, true);
      vfx.spawnCallout(victim.x, victim.y - 14, 'FROZEN!', '#9ee8ff');
      sound.playFrostFreeze();
      p.alive = false;
    } else if (p.spellId === 'sawblade') {
      cb.onWizardDamaged(victim, p.ownerId, 34, dir.x * 165, dir.y * 110 - 65);
      vfx.triggerHitStop(0.04);
      vfx.addShake(0.28, dir.x, dir.y);
      vfx.spawnBurst(victim.x, victim.y, 16, ['#fde047', '#ff6d00', '#ffffff'], 40, 145, 0.16, 0.36, 120, 1.5, true);
      p.alive = false;
    } else if (p.spellId === 'blink_swap') {
      const caster = wizards.find((w) => w.id === p.ownerId && w.alive);
      if (caster && caster.id !== victim.id) {
        const cx = caster.x;
        const cy = caster.y;
        const cvx = caster.vx;
        const cvy = caster.vy;
        caster.x = victim.x;
        caster.y = victim.y;
        caster.vx = victim.vx * 0.5;
        caster.vy = -45;
        victim.x = cx;
        victim.y = cy;
        victim.vx = cvx;
        victim.vy = cvy;
        victim.panicTimer = 0.7;
        victim.lastDamagedBy = caster.id;
        victim.lastDamagedTime = cb.nowTime;
        vfx.spawnBurst(caster.x, caster.y, 16, ['#ff66cc', '#ffffff', '#d946ef'], 35, 110, 0.2, 0.45, 40, 2, true);
        vfx.spawnBurst(victim.x, victim.y, 16, ['#ff66cc', '#ffffff', '#d946ef'], 35, 110, 0.2, 0.45, 40, 2, true);
        vfx.spawnCallout(victim.x, victim.y - 14, 'SWAPPED!', '#ff66cc');
        vfx.triggerHitStop(0.04);
        sound.playBlinkSwap();
        cb.onSwapSuccess(caster, victim);
      } else {
        terrain.paintSplatter(victim.x, victim.y, 5, 6);
      }
      p.alive = false;
    }
  }

  private handleProjectileTerrainHit(
    p: Projectile,
    nx: number,
    ny: number,
    mat: Material,
    wizards: Wizard[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    if (p.spellId === 'arcane_bolt') {
      terrain.carveExplosion(nx, ny, 3.2, { igniteWood: false, meltIce: false, charRingWidth: 2, maxDebris: 3 });
      vfx.spawnBurst(p.x, p.y, 6, ['#63e6ff', '#ffffff'], 25, 85, 0.1, 0.24, 90, 1.2, true);
      p.alive = false;
    } else if (p.spellId === 'fireball') {
      cb.onExplosion(nx, ny, 26, p.parried ? 46 : 32, 215, p.ownerId, true, '#ff6d00');
      p.alive = false;
    } else if (p.spellId === 'frost_ray') {
      // Sculpt an ice bridge extending out from the struck ledge!
      const dir = normalize(p.vx, p.vy);
      terrain.buildIceBridge(p.x - dir.x * 16, p.y, p.x + dir.x * 12, p.y, 5);
      vfx.spawnBurst(p.x, p.y, 10, ['#c7f0ff', '#74d3ff', '#ffffff'], 25, 75, 0.18, 0.36, 50, 1.5, true);
      sound.playFrostFreeze();
      p.alive = false;
    } else if (p.spellId === 'sawblade') {
      // Slices cleanly straight through WOOD and ICE!
      if (mat === Material.WOOD || mat === Material.ICE) {
        terrain.carveExplosion(nx, ny, 6.5, { sliceWoodOnly: true, igniteWood: false, maxDebris: 4 });
        vfx.spawnBurst(nx, ny, 4, ['#fde047', '#b57a42'], 30, 80, 0.12, 0.25, 140, 1.5, false);
        p.x = nx;
        p.y = ny;
        return;
      }
      // Bounces up to 5 times off STONE / BEDROCK with spark shower!
      if (p.bounces < p.maxBounces) {
        // Estimate reflection normal
        const hitX = terrain.isSolid(nx, p.y);
        const hitY = terrain.isSolid(p.x, ny);
        if (hitX && !hitY) {
          p.vx = -p.vx * 0.96;
        } else if (hitY && !hitX) {
          p.vy = -p.vy * 0.96;
        } else {
          p.vx = -p.vx * 0.94;
          p.vy = -p.vy * 0.94;
        }
        p.bounces++;
        sound.playSawblade(true);
        vfx.spawnBurst(p.x, p.y, 12, ['#fde047', '#ffab00', '#ffffff'], 45, 130, 0.12, 0.3, 140, 1.5, true);
        vfx.addShake(0.1, 0, 0);
      } else {
        vfx.spawnBurst(p.x, p.y, 14, ['#fde047', '#ff6d00', '#ffffff'], 40, 120, 0.15, 0.35, 120, 1.5, true);
        p.alive = false;
      }
    } else if (p.spellId === 'blink_swap') {
      const caster = wizards.find((w) => w.id === p.ownerId && w.alive);
      if (caster) {
        vfx.spawnBurst(caster.x, caster.y, 12, ['#ff66cc', '#ffffff'], 30, 95, 0.18, 0.38, 30, 1.5, true);
        // Safe teleport offset just outside struck wall
        const dir = normalize(p.vx, p.vy);
        caster.x = clamp(p.x - dir.x * 7, 14, WORLD_WIDTH - 14);
        caster.y = clamp(p.y - dir.y * 7 - 3, 14, terrain.liquidY - 12);
        caster.vx = dir.x * 40;
        caster.vy = -55;
        vfx.spawnBurst(caster.x, caster.y, 14, ['#ff66cc', '#f0abfc', '#ffffff'], 35, 110, 0.18, 0.4, 30, 2, true);
        sound.playBlinkSwap();
      }
      p.alive = false;
    }
  }

  private updateGrapples(
    dt: number,
    wizards: Wizard[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine
  ): void {
    for (const [ownerId, g] of this.grapples) {
      const owner = wizards.find((w) => w.id === ownerId && w.alive);
      if (!owner) {
        this.grapples.delete(ownerId);
        continue;
      }
      g.life -= dt;
      if (g.life <= 0) {
        owner.isGrappling = false;
        this.grapples.delete(ownerId);
        continue;
      }

      if (g.state === 'extending') {
        const steps = 4;
        const sdt = dt / steps;
        for (let s = 0; s < steps; s++) {
          g.tipX += g.vx * sdt;
          g.tipY += g.vy * sdt;

          // Check hooking onto another wizard!
          for (let i = 0; i < wizards.length; i++) {
            const w = wizards[i];
            if (!w.alive || w.id === ownerId) continue;
            if (Math.hypot(g.tipX - w.x, g.tipY - w.y) < 10) {
              g.state = 'latched_wizard';
              g.targetWizardId = w.id;
              g.life = 0.65;
              w.panicTimer = 0.7;
              sound.playGrappleClink();
              vfx.spawnCallout(w.x, w.y - 12, 'YOINK!', '#38bdf8');
              vfx.spawnBurst(w.x, w.y, 8, ['#e2e8f0', '#38bdf8'], 30, 90, 0.15, 0.3, 40, 1.5, true);
              break;
            }
          }
          if (g.state !== 'extending') break;

          // Check hooking onto TNT barrel
          for (let i = 0; i < barrels.length; i++) {
            const b = barrels[i];
            if (!b.alive) continue;
            if (Math.hypot(g.tipX - b.x, g.tipY - b.y) < 10) {
              g.state = 'latched_tnt';
              g.targetTntId = b.id;
              g.life = 0.75;
              sound.playGrappleClink();
              break;
            }
          }
          if (g.state !== 'extending') break;

          // Check latching onto terrain
          if (terrain.isSolid(g.tipX, g.tipY)) {
            g.state = 'latched_terrain';
            g.restLength = clamp(Math.hypot(g.tipX - owner.x, g.tipY - owner.y) * 0.78, 18, 120);
            g.life = 2.0;
            sound.playGrappleClink();
            vfx.spawnBurst(g.tipX, g.tipY, 7, ['#fde047', '#ffffff'], 25, 75, 0.12, 0.25, 90, 1.2, true);
            break;
          }

          if (Math.hypot(g.tipX - owner.x, g.tipY - owner.y) > 175) {
            owner.isGrappling = false;
            this.grapples.delete(ownerId);
            break;
          }
        }
      } else if (g.state === 'latched_terrain') {
        if (!terrain.isSolid(g.tipX, g.tipY)) {
          // Anchor was blasted out from under the grapple!
          owner.isGrappling = false;
          this.grapples.delete(ownerId);
          continue;
        }
        // Pendulum tension + slight motorized reel-in
        g.restLength = Math.max(16, g.restLength - 28 * dt);
        const dx = g.tipX - owner.x;
        const dy = g.tipY - owner.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > g.restLength) {
          const pull = (d - g.restLength) * 14 + 95;
          owner.vx += (dx / d) * pull * dt * 4.2;
          owner.vy += (dy / d) * pull * dt * 4.2;
        }
      } else if (g.state === 'latched_wizard') {
        const victim = wizards.find((w) => w.id === g.targetWizardId && w.alive);
        if (!victim) {
          owner.isGrappling = false;
          this.grapples.delete(ownerId);
          continue;
        }
        g.tipX = victim.x;
        g.tipY = victim.y;
        const dx = owner.x - victim.x;
        const dy = owner.y - victim.y;
        const d = Math.hypot(dx, dy) || 1;
        // Yank rival dramatically toward caster!
        victim.vx += (dx / d) * 640 * dt;
        victim.vy += ((dy / d) * 520 - 160) * dt;
        victim.panicTimer = 0.25;
        owner.vx -= (dx / d) * 140 * dt;
        if (d < 16) {
          owner.isGrappling = false;
          this.grapples.delete(ownerId);
          continue;
        }
      } else if (g.state === 'latched_tnt') {
        const barrel = barrels.find((b) => b.id === g.targetTntId && b.alive);
        if (!barrel) {
          owner.isGrappling = false;
          this.grapples.delete(ownerId);
          continue;
        }
        g.tipX = barrel.x;
        g.tipY = barrel.y;
        const dx = owner.x - barrel.x;
        const dy = owner.y - barrel.y;
        const d = Math.hypot(dx, dy) || 1;
        barrel.vx += (dx / d) * 520 * dt;
        barrel.vy += ((dy / d) * 440 - 150) * dt;
        barrel.lastTouchedBy = ownerId;
        if (d < 18) {
          owner.isGrappling = false;
          this.grapples.delete(ownerId);
          continue;
        }
      }

      // Solve Verlet rope nodes between owner hand & grapple tip
      const ropeDist = Math.hypot(g.tipX - owner.x, g.tipY - owner.y);
      const segLen = Math.max(1.5, ropeDist / (g.nodes.length - 1));
      stepVerletChain(g.nodes, segLen, 0, 210, 0.94, dt, 5, owner.x, owner.y - 1, g.tipX, g.tipY);
    }
  }

  private updateBlackHoles(
    dt: number,
    wizards: Wizard[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    for (let i = this.blackHoles.length - 1; i >= 0; i--) {
      const bh = this.blackHoles[i];
      bh.life -= dt;
      bh.vx *= Math.pow(0.28, dt);
      bh.vy *= Math.pow(0.28, dt);
      bh.x = clamp(bh.x + bh.vx * dt, 18, WORLD_WIDTH - 18);
      bh.y = clamp(bh.y + bh.vy * dt, 18, terrain.liquidY - 14);

      // Violently pull particles & debris
      vfx.pullTowards(bh.x, bh.y, bh.radius, 390, dt);

      // Swirl void sparks
      if (Math.random() < 0.7) {
        const ang = Math.random() * Math.PI * 2;
        const r = 18 + Math.random() * 24;
        vfx.spawnParticle(
          bh.x + Math.cos(ang) * r,
          bh.y + Math.sin(ang) * r,
          -Math.cos(ang) * 45 - Math.sin(ang) * 35,
          -Math.sin(ang) * 45 + Math.cos(ang) * 35,
          Math.random() < 0.5 ? '#c084fc' : '#7c3aed',
          0.32,
          1.5,
          0,
          0.95,
          true
        );
      }

      // Pull all wizards!
      for (let wIdx = 0; wIdx < wizards.length; wIdx++) {
        const w = wizards[wIdx];
        if (!w.alive) continue;
        const dx = bh.x - w.x;
        const dy = bh.y - w.y;
        const d = Math.hypot(dx, dy);
        if (d < bh.radius && d > 3) {
          const factor = 1 - d / bh.radius;
          const strength = (w.id === bh.ownerId ? 240 : 480) * (0.35 + factor);
          w.vx += (dx / d) * strength * dt;
          w.vy += (dy / d) * strength * dt;
          w.pulledByBlackHole = true;
        }
      }

      // Pull TNT barrels
      for (let bIdx = 0; bIdx < barrels.length; bIdx++) {
        const b = barrels[bIdx];
        if (!b.alive) continue;
        const dx = bh.x - b.x;
        const dy = bh.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < bh.radius && d > 3) {
          const f = (1 - d / bh.radius) * 460 + 110;
          b.vx += (dx / d) * f * dt;
          b.vy += (dy / d) * f * dt;
        }
      }

      // Curve projectiles into the gravity well!
      for (let pIdx = 0; pIdx < this.projectiles.length; pIdx++) {
        const p = this.projectiles[pIdx];
        if (!p.alive) continue;
        const dx = bh.x - p.x;
        const dy = bh.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < bh.radius && d > 3) {
          const f = (1 - d / bh.radius) * 620;
          p.vx += (dx / d) * f * dt;
          p.vy += (dy / d) * f * dt;
        }
      }

      if (bh.life <= 0) {
        // Implode then explode violently outward!
        cb.onExplosion(bh.x, bh.y, 32, 30, 265, bh.ownerId, false, '#b366ff');
        sound.playExplosion(1.3);
        vfx.spawnRing(bh.x, bh.y, 44, '#c084fc', 0.35);
        this.blackHoles.splice(i, 1);
      }
    }
  }

  private updateMeteors(
    dt: number,
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    cb: SpellCallbacks
  ): void {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      if (!m.alive) {
        this.meteors.splice(i, 1);
        continue;
      }
      if (!m.launched) {
        m.delay -= dt;
        if (m.delay <= 0) {
          m.launched = true;
          sound.playMeteor();
        }
        continue;
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;

      // Fiery meteor trail
      vfx.spawnParticle(m.x, m.y, -m.vx * 0.15 + (Math.random() - 0.5) * 30, -m.vy * 0.15, '#ff6d00', 0.3, 2.5, -10, 0.94, true);
      vfx.spawnParticle(m.x, m.y, (Math.random() - 0.5) * 20, -20, '#ffd54f', 0.2, 1.8, -10, 0.94, true);

      if (m.y > 18 && (terrain.isSolid(m.x, m.y) || m.y >= terrain.getSurfaceLiquidY(m.x))) {
        cb.onExplosion(m.x, m.y, 34, 42, 240, m.ownerId, true, '#ff9100');
        vfx.addShake(0.55, 0, 1);
        m.alive = false;
        this.meteors.splice(i, 1);
      } else if (m.y > WORLD_HEIGHT + 16) {
        this.meteors.splice(i, 1);
      }
    }
  }

  public collectLights(lights: DynamicLight[]): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.alive) continue;
      if (p.spellId === 'fireball') {
        lights.push({ x: p.x, y: p.y, radius: 58, r: 255, g: 120, b: 30, intensity: 0.95, castShadows: true });
      } else if (p.spellId === 'arcane_bolt') {
        lights.push({ x: p.x, y: p.y, radius: 26, r: 80, g: 220, b: 255, intensity: 0.7 });
      } else if (p.spellId === 'frost_ray') {
        lights.push({ x: p.x, y: p.y, radius: 34, r: 120, g: 230, b: 255, intensity: 0.8 });
      } else if (p.spellId === 'sawblade') {
        lights.push({ x: p.x, y: p.y, radius: 34, r: 255, g: 210, b: 60, intensity: 0.82 });
      } else if (p.spellId === 'blink_swap') {
        lights.push({ x: p.x, y: p.y, radius: 36, r: 255, g: 90, b: 205, intensity: 0.85 });
      }
    }

    for (let i = 0; i < this.blackHoles.length; i++) {
      const bh = this.blackHoles[i];
      lights.push({ x: bh.x, y: bh.y, radius: 75, r: 175, g: 75, b: 255, intensity: 0.95, castShadows: true });
    }

    for (let i = 0; i < this.lightningArcs.length; i++) {
      const arc = this.lightningArcs[i];
      const mid = arc.points[Math.floor(arc.points.length * 0.5)];
      if (mid) {
        lights.push({ x: mid.x, y: mid.y, radius: 95, r: 160, g: 235, b: 255, intensity: 1.0, castShadows: true });
      }
    }

    for (let i = 0; i < this.meteors.length; i++) {
      const m = this.meteors[i];
      if (m.launched) {
        lights.push({ x: m.x, y: m.y, radius: 72, r: 255, g: 135, b: 40, intensity: 1.0, castShadows: true });
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Grapple Verlet Ropes
    for (const g of this.grapples.values()) {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < g.nodes.length; i++) {
        const n = g.nodes[i];
        if (i === 0) ctx.moveTo(Math.round(n.x), Math.round(n.y));
        else ctx.lineTo(Math.round(n.x), Math.round(n.y));
      }
      ctx.stroke();

      // Hook claw tip
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(Math.round(g.tipX - 2), Math.round(g.tipY - 2), 4, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(g.tipX - 1), Math.round(g.tipY - 1), 2, 2);
    }

    // 2. Gale Wind Cones
    for (let i = 0; i < this.windCones.length; i++) {
      const wc = this.windCones[i];
      const alpha = clamp(wc.life / wc.maxLife, 0, 1);
      ctx.save();
      ctx.translate(Math.round(wc.x), Math.round(wc.y));
      ctx.rotate(wc.angle);
      ctx.strokeStyle = `rgba(178, 245, 234, ${alpha * 0.8})`;
      ctx.lineWidth = 1.5;
      for (let ring = 1; ring <= 3; ring++) {
        const dist = (1 - alpha) * 45 + ring * 24;
        ctx.beginPath();
        ctx.arc(0, 0, dist, -0.52, 0.52);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Black Holes
    for (let i = 0; i < this.blackHoles.length; i++) {
      const bh = this.blackHoles[i];
      const pulse = 1 + Math.sin(bh.life * 22) * 0.16;
      const r = 7 * pulse;
      ctx.save();
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(Math.round(bh.x), Math.round(bh.y), r + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#070312';
      ctx.beginPath();
      ctx.arc(Math.round(bh.x), Math.round(bh.y), r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e9d5ff';
      ctx.fillRect(Math.round(bh.x - 1), Math.round(bh.y - 1), 2, 2);
      ctx.restore();
    }

    // 4. Projectiles
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.alive) continue;
      const px = Math.round(p.x);
      const py = Math.round(p.y);

      if (p.spellId === 'arcane_bolt') {
        ctx.fillStyle = p.parried ? '#ffd54f' : '#00b8ff';
        ctx.fillRect(px - 2, py - 2, 4, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 1, py - 1, 2, 2);
      } else if (p.spellId === 'fireball') {
        ctx.fillStyle = '#ff3d00';
        ctx.fillRect(px - 4, py - 4, 8, 8);
        ctx.fillStyle = '#ffab00';
        ctx.fillRect(px - 3, py - 3, 6, 6);
        ctx.fillStyle = '#fff9c4';
        ctx.fillRect(px - 1, py - 1, 3, 3);
      } else if (p.spellId === 'frost_ray') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px - 3, py - 2, 6, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 1, py - 1, 3, 2);
      } else if (p.spellId === 'sawblade') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.spinAngle);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-5, -1, 10, 2);
        ctx.fillRect(-1, -5, 2, 10);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(-3, -3, 6, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      } else if (p.spellId === 'blink_swap') {
        ctx.fillStyle = '#ec4899';
        ctx.fillRect(px - 3, py - 3, 6, 6);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }
    }

    // 5. Chain Lightning Arcs
    for (let i = 0; i < this.lightningArcs.length; i++) {
      const arc = this.lightningArcs[i];
      const alpha = clamp(arc.life / arc.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      // Outer cyan glow stroke
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      arc.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();

      // Core blinding white bolt
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // 6. Meteors & Sky Warning Reticles
    for (let i = 0; i < this.meteors.length; i++) {
      const m = this.meteors[i];
      if (!m.launched) {
        // Vertical telegraph warning beam
        ctx.save();
        ctx.fillStyle = 'rgba(255, 171, 0, 0.25)';
        ctx.fillRect(Math.round(m.targetX - 3), 0, 6, WORLD_HEIGHT);
        ctx.fillStyle = '#ffd54f';
        ctx.fillRect(Math.round(m.targetX - 4), 10, 8, 2);
        ctx.restore();
      } else {
        const mx = Math.round(m.x);
        const my = Math.round(m.y);
        ctx.fillStyle = '#ff3d00';
        ctx.fillRect(mx - 6, my - 6, 12, 12);
        ctx.fillStyle = '#ffab00';
        ctx.fillRect(mx - 4, my - 4, 8, 8);
        ctx.fillStyle = '#fff59d';
        ctx.fillRect(mx - 2, my - 2, 4, 4);
      }
    }
  }
}
