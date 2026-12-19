import {
  DroppedHat,
  EmoteType,
  HatStyle,
  Material,
  PaletteColor,
  PlayerConfig,
  SPELL_DEFS,
  SpellId,
  Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WIZARD_PALETTES,
  WizardInput,
} from '../types';
import {
  VerletNode,
  clamp,
  createVerletChain,
  damp,
  raycastGrid,
  solveTwoBoneIK,
  stepVerletChain,
} from '../math';
import type { DestructibleTerrain } from '../terrain/DestructibleTerrain';
import type { LightingAndParticles } from '../vfx/LightingAndParticles';
import type { SoundEngine } from '../audio/SoundEngine';

export interface DashAfterimage {
  x: number;
  y: number;
  lean: number;
  facing: number;
  alpha: number;
  color: string;
}

export class Wizard {
  public readonly id: string;
  public name: string;
  public readonly controlType: 'p1' | 'p2' | 'bot' | 'remote';
  public palette: PaletteColor;
  public paletteIndex: number;
  public hatStyle: HatStyle;

  // Spatial physics
  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public readonly radius = 5;
  public readonly halfH = 7;

  // Health & Combat state
  public hp = 100;
  public readonly maxHp = 100;
  public alive = true;
  public hitFlashTimer = 0;
  public stunTimer = 0;
  public frozenTimer = 0;
  public panicTimer = 0;
  public lastDamagedBy: string | null = null;
  public lastDamagedTime = 0;

  // Platformer feel (coyote + jump buffer)
  public grounded = false;
  public groundMaterial: Material = Material.EMPTY;
  public coyoteTimer = 0;
  public jumpBufferTimer = 0;
  public prevJumpHeld = false;

  // Dash & Parry
  public dashTimer = 0;
  public dashCooldown = 0;
  public readonly dashCooldownMax = 1.05;
  public parryTimer = 0; // first 110ms of dash reflects projectiles!
  public afterimages: DashAfterimage[] = [];
  private afterimageAccum = 0;

  // Spells
  public activeSlot: 0 | 1 = 0;
  public secondarySpell: SpellId | null = null;
  public secondaryCharges = 0;
  public fireCooldown = 0;
  public aimAngle = 0;
  public facing = 1; // +1 right, -1 left
  public staffRecoil = 0;

  // Procedural animation state
  public leanAngle = 0;
  public scaleX = 1;
  public scaleY = 1;
  public walkCycle = 0;
  public blinkTimer = 2.4;
  public blinkDur = 0;
  public stepSoundFlip = false;
  public cape: VerletNode[];

  // 3-node spring hat (brim -> mid -> tip)
  public hatMidX = 0;
  public hatMidY = 0;
  public hatMidVx = 0;
  public hatMidVy = 0;
  public hatTipX = 0;
  public hatTipY = 0;
  public hatTipVx = 0;
  public hatTipVy = 0;

  // 2-bone IK foot memory
  public leftFootX = 0;
  public leftFootY = 0;
  public rightFootX = 0;
  public rightFootY = 0;

  // Ragdoll KO state
  public ragdollAngle = 0;
  public ragdollAngVel = 0;
  public ragdollSettled = false;

  // Emotes
  public emote: EmoteType | null = null;
  public emoteTimer = 0;

  // Grapple state indicator
  public isGrappling = false;
  public pulledByBlackHole = false;

  // Distance tracking for Pacifist Runner award
  public distanceTraveled = 0;

  constructor(config: PlayerConfig, spawnX: number, spawnY: number) {
    this.id = config.id;
    this.name = config.name;
    this.controlType = config.controlType;
    const pIdx = WIZARD_PALETTES.findIndex((p) => p.id === config.paletteId);
    this.paletteIndex = pIdx >= 0 ? pIdx : 0;
    this.palette = WIZARD_PALETTES[this.paletteIndex];
    this.hatStyle = config.hatStyle;

    this.x = spawnX;
    this.y = spawnY;
    this.cape = createVerletChain(7, spawnX, spawnY - 2, 2.2);
    this.hatMidX = spawnX;
    this.hatMidY = spawnY - 12;
    this.hatTipX = spawnX - 2;
    this.hatTipY = spawnY - 17;
    this.leftFootX = spawnX - 3;
    this.leftFootY = spawnY + 7;
    this.rightFootX = spawnX + 3;
    this.rightFootY = spawnY + 7;
  }

  public getActiveSpell(): SpellId {
    if (this.activeSlot === 1 && this.secondarySpell && this.secondaryCharges > 0) {
      return this.secondarySpell;
    }
    return 'arcane_bolt';
  }

  public grantPickupSpell(spellId: SpellId): void {
    const def = SPELL_DEFS[spellId];
    this.secondarySpell = spellId;
    this.secondaryCharges = def.charges;
    this.activeSlot = 1;
  }

  public consumeActiveSpellCharge(): void {
    if (this.activeSlot === 1 && this.secondarySpell) {
      this.secondaryCharges--;
      if (this.secondaryCharges <= 0) {
        this.secondarySpell = null;
        this.secondaryCharges = 0;
        this.activeSlot = 0;
      }
    }
  }

  public triggerEmote(emote: EmoteType, sound?: SoundEngine): void {
    this.emote = emote;
    this.emoteTimer = 2.1;
    sound?.playEmote(emote);
  }

  public applyCapeBlast(cx: number, cy: number, strength: number): void {
    for (let i = 1; i < this.cape.length; i++) {
      const n = this.cape[i];
      const dx = n.x - cx;
      const dy = n.y - cy;
      const d = Math.hypot(dx, dy) + 4;
      if (d < 95) {
        const push = (1 - d / 95) * strength * 0.04;
        n.oldX -= (dx / d) * push;
        n.oldY -= (dy / d) * push;
      }
    }
  }

  public takeDamage(
    amount: number,
    attackerId: string | null,
    knockX: number,
    knockY: number,
    nowTime: number,
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine
  ): { killed: boolean; droppedHat: DroppedHat | null } {
    if (!this.alive) return { killed: false, droppedHat: null };

    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.09;
    this.vx += knockX;
    this.vy += knockY;
    this.scaleX = 1.26;
    this.scaleY = 0.78;
    if (attackerId && attackerId !== this.id) {
      this.lastDamagedBy = attackerId;
      this.lastDamagedTime = nowTime;
    }

    // Splatter wizard ectoplasm onto nearby walls
    terrain.paintSplatter(this.x, this.y, 6, this.paletteIndex + 1);
    vfx.spawnBurst(this.x, this.y, 8, [this.palette.primary, this.palette.highlight, '#ffffff'], 35, 110, 0.16, 0.36, 160, 1.5, true);

    if (this.hp <= 0) {
      return { killed: true, droppedHat: this.kill(vfx, sound, terrain) };
    }
    sound.playHit();
    return { killed: false, droppedHat: null };
  }

  public kill(
    vfx: LightingAndParticles,
    sound: SoundEngine,
    terrain: DestructibleTerrain
  ): DroppedHat | null {
    if (!this.alive) return null;
    this.alive = false;
    this.hp = 0;
    this.frozenTimer = 0;
    this.ragdollAngle = 0;
    this.ragdollAngVel = (this.vx >= 0 ? 1 : -1) * (8 + Math.random() * 6);
    this.vy = Math.min(this.vy - 95, -80);
    this.vx += (Math.random() - 0.5) * 60;

    terrain.paintSplatter(this.x, this.y, 10, this.paletteIndex + 1);
    vfx.spawnBurst(
      this.x,
      this.y,
      20,
      [this.palette.primary, this.palette.highlight, this.palette.trim, '#ffffff'],
      40,
      155,
      0.24,
      0.62,
      170,
      2,
      true
    );
    vfx.spawnRing(this.x, this.y, 24, this.palette.highlight, 0.3);
    vfx.triggerHitStop(0.045);
    vfx.addShake(0.45, Math.sign(this.vx), -0.4);
    sound.playKo();

    // Pop the wizard's hat into the air as a persistent physics prop!
    return {
      x: this.x,
      y: this.y - 10,
      vx: this.vx * 0.45 + (Math.random() - 0.5) * 75,
      vy: -135 - Math.random() * 55,
      angle: 0,
      angVel: (Math.random() > 0.5 ? 1 : -1) * (9 + Math.random() * 7),
      palette: this.palette,
      hatStyle: this.hatStyle,
      grounded: false,
    };
  }

  public update(
    dt: number,
    input: WizardInput,
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine
  ): void {
    // Decay timers
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.parryTimer > 0) this.parryTimer = Math.max(0, this.parryTimer - dt);
    if (this.emoteTimer > 0) {
      this.emoteTimer = Math.max(0, this.emoteTimer - dt);
      if (this.emoteTimer <= 0) this.emote = null;
    }
    if (this.panicTimer > 0) this.panicTimer = Math.max(0, this.panicTimer - dt);
    this.staffRecoil = damp(this.staffRecoil, 0, 14, dt);

    // Update dash afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].alpha -= dt * 3.8;
      if (this.afterimages[i].alpha <= 0) {
        this.afterimages.splice(i, 1);
      }
    }

    if (!this.alive) {
      this.updateRagdoll(dt, terrain);
      return;
    }

    // Handle emote trigger
    if (input.emote) {
      this.triggerEmote(input.emote, sound);
    }

    // Handle spell switch
    if (input.switchSpellJustPressed && this.secondarySpell && this.secondaryCharges > 0) {
      this.activeSlot = this.activeSlot === 0 ? 1 : 0;
    }

    // Aim & Facing
    this.aimAngle = input.aimAngle;
    const aimCos = Math.cos(this.aimAngle);
    if (Math.abs(aimCos) > 0.08) {
      this.facing = aimCos >= 0 ? 1 : -1;
    }

    const prevX = this.x;
    const prevY = this.y;

    // Frozen ice-cube physics!
    if (this.frozenTimer > 0) {
      this.frozenTimer = Math.max(0, this.frozenTimer - dt);
      this.vy += 380 * dt;
      this.vx *= Math.pow(0.65, dt); // slippery sliding block!
      this.moveAndCollide(dt, terrain, vfx, sound, true);
      this.updateProceduralRig(dt, terrain, vfx);
      return;
    }

    // 8-Way Dash & Parry Window
    if (input.dashJustPressed && this.dashCooldown <= 0 && this.stunTimer <= 0) {
      let dx = input.dashDirX;
      let dy = input.dashDirY;
      if (Math.hypot(dx, dy) < 0.1) {
        dx = Math.cos(this.aimAngle);
        dy = Math.sin(this.aimAngle);
      } else {
        const l = Math.hypot(dx, dy);
        dx /= l;
        dy /= l;
      }
      this.vx = dx * 245;
      this.vy = dy * 220;
      this.dashTimer = 0.14;
      this.parryTimer = 0.115; // 115ms parry window!
      this.dashCooldown = this.dashCooldownMax;
      this.scaleX = Math.abs(dx) > Math.abs(dy) ? 1.35 : 0.78;
      this.scaleY = Math.abs(dx) > Math.abs(dy) ? 0.75 : 1.32;
      this.afterimageAccum = 0;
      sound.playDash();
      vfx.spawnBurst(this.x, this.y, 7, [this.palette.highlight, '#ffffff', '#ffd54f'], 20, 75, 0.14, 0.3, 20, 1.5, true);
    }

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.afterimageAccum += dt;
      if (this.afterimageAccum >= 0.032) {
        this.afterimageAccum = 0;
        this.afterimages.push({
          x: this.x,
          y: this.y,
          lean: this.leanAngle,
          facing: this.facing,
          alpha: 0.72,
          color: this.parryTimer > 0 ? '#ffd54f' : this.palette.primary,
        });
      }
      // Gentle damping at end of dash
      this.vx *= Math.pow(0.18, dt);
      this.vy *= Math.pow(0.18, dt);
    } else {
      // Standard agile platformer physics
      const onIce = this.grounded && this.groundMaterial === Material.ICE;
      const moveSpeed = 108;
      const accel = this.grounded ? (onIce ? 260 : 940) : 520;
      const friction = this.grounded ? (onIce ? 0.45 : 0.0006) : 0.32;

      if (this.stunTimer <= 0 && Math.abs(input.moveX) > 0.05) {
        const targetVx = input.moveX * moveSpeed;
        if ((targetVx > 0 && this.vx < targetVx) || (targetVx < 0 && this.vx > targetVx)) {
          this.vx += Math.sign(targetVx - this.vx) * Math.min(Math.abs(targetVx - this.vx), accel * dt);
        }
      } else if (this.grounded) {
        this.vx *= Math.pow(friction, dt);
        if (Math.abs(this.vx) < 2) this.vx = 0;
      } else {
        this.vx *= Math.pow(0.6, dt);
      }

      // Gravity
      this.vy += 420 * dt;
      if (this.vy > 320) this.vy = 320;

      // Coyote time & Jump buffer (100ms each)
      if (this.grounded) {
        this.coyoteTimer = 0.1;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }

      if (input.jumpJustPressed) {
        this.jumpBufferTimer = 0.11;
      } else {
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      }

      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && this.stunTimer <= 0) {
        this.vy = -182;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.scaleX = 0.8;
        this.scaleY = 1.26;
        sound.playJump();
        vfx.spawnBurst(this.x, this.y + 6, 5, ['#9aa6c4', '#d8e2ff'], 14, 48, 0.14, 0.28, 80, 1.5, false);
      }

      // Variable jump cut when releasing jump early while ascending
      if (this.prevJumpHeld && !input.jumpHeld && this.vy < -55) {
        this.vy *= 0.48;
      }
      this.prevJumpHeld = input.jumpHeld;
    }

    this.moveAndCollide(dt, terrain, vfx, sound, false);

    this.distanceTraveled += Math.hypot(this.x - prevX, this.y - prevY);

    // Panic eyes if falling fast or pulled by black hole
    if (this.vy > 145 || this.pulledByBlackHole) {
      this.panicTimer = 0.18;
    }
    this.pulledByBlackHole = false;

    this.updateProceduralRig(dt, terrain, vfx);
  }

  private moveAndCollide(
    dt: number,
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles,
    sound: SoundEngine,
    isIceCube: boolean
  ): void {
    const wasGrounded = this.grounded;
    const preVy = this.vy;

    // Horizontal step with pixel slope climbing (up to 4px jagged crater lips!)
    const dx = this.vx * dt;
    const stepsX = Math.max(1, Math.ceil(Math.abs(dx)));
    const sx = dx / stepsX;
    for (let i = 0; i < stepsX; i++) {
      const nextX = this.x + sx;
      const sideX = nextX + Math.sign(sx || 1) * this.radius;
      const blockedMid = terrain.isSolid(sideX, this.y) || terrain.isSolid(sideX, this.y - 4);
      const blockedLow = terrain.isSolid(sideX, this.y + 4);

      if (!blockedMid && !blockedLow) {
        this.x = nextX;
      } else if (!blockedMid && blockedLow) {
        // Attempt smooth pixel step-up over jagged terrain!
        let climbed = false;
        for (let up = 1; up <= 4; up++) {
          if (
            !terrain.isSolid(sideX, this.y + 4 - up) &&
            !terrain.isSolid(nextX, this.y - this.halfH - up)
          ) {
            this.x = nextX;
            this.y -= up;
            climbed = true;
            break;
          }
        }
        if (!climbed) {
          this.vx = isIceCube ? -this.vx * 0.55 : 0;
          break;
        }
      } else {
        this.vx = isIceCube ? -this.vx * 0.55 : 0;
        break;
      }
    }

    // Keep inside horizontal arena bounds
    this.x = clamp(this.x, 12, WORLD_WIDTH - 12);

    // Vertical step
    const dy = this.vy * dt;
    const stepsY = Math.max(1, Math.ceil(Math.abs(dy)));
    const sy = dy / stepsY;
    let landed = false;

    for (let i = 0; i < stepsY; i++) {
      const nextY = this.y + sy;
      if (sy >= 0) {
        const footY = nextY + this.halfH;
        if (
          terrain.isSolid(this.x - 3, footY) ||
          terrain.isSolid(this.x, footY) ||
          terrain.isSolid(this.x + 3, footY)
        ) {
          landed = true;
          this.groundMaterial =
            terrain.getMaterial(this.x, footY) ||
            terrain.getMaterial(this.x - 3, footY) ||
            terrain.getMaterial(this.x + 3, footY);
          this.vy = 0;
          break;
        } else {
          this.y = nextY;
        }
      } else {
        const headY = nextY - this.halfH;
        if (
          terrain.isSolid(this.x - 3, headY) ||
          terrain.isSolid(this.x, headY) ||
          terrain.isSolid(this.x + 3, headY)
        ) {
          this.vy = 0;
          break;
        } else {
          this.y = nextY;
        }
      }
    }

    // Also verify resting ground contact if vy === 0
    if (!landed && this.vy >= 0) {
      const checkY = this.y + this.halfH + 1;
      if (
        terrain.isSolid(this.x - 3, checkY) ||
        terrain.isSolid(this.x, checkY) ||
        terrain.isSolid(this.x + 3, checkY)
      ) {
        landed = true;
        this.groundMaterial =
          terrain.getMaterial(this.x, checkY) ||
          terrain.getMaterial(this.x - 3, checkY) ||
          terrain.getMaterial(this.x + 3, checkY);
      }
    }

    this.grounded = landed;

    // Landing squash & dust puff scaled by impact speed!
    if (!wasGrounded && landed && preVy > 55) {
      const impact = clamp((preVy - 55) / 220, 0.15, 1.0);
      this.scaleX = 1 + 0.34 * impact;
      this.scaleY = 1 - 0.28 * impact;
      sound.playLand(impact > 0.55);
      vfx.spawnBurst(
        this.x,
        this.y + this.halfH,
        Math.round(3 + impact * 5),
        ['#94a3b8', '#cbd5e1'],
        12,
        45 * impact + 16,
        0.14,
        0.3,
        60,
        1.5,
        false
      );
    }

    // Ceiling clamp
    if (this.y < 10) {
      this.y = 10;
      if (this.vy < 0) this.vy = 0;
    }
  }

  private updateRagdoll(dt: number, terrain: DestructibleTerrain): void {
    if (this.ragdollSettled) {
      stepVerletChain(this.cape, 2.2, Math.sin(this.y) * 8, 220, 0.9, dt, 3, this.x, this.y - 2);
      return;
    }
    this.vy += 400 * dt;
    const nx = this.x + this.vx * dt;
    const ny = this.y + this.vy * dt;
    if (terrain.isSolid(nx, this.y)) {
      this.vx *= -0.45;
      this.ragdollAngVel *= -0.7;
    } else {
      this.x = clamp(nx, 10, WORLD_WIDTH - 10);
    }
    if (terrain.isSolid(this.x, ny + 4)) {
      if (Math.abs(this.vy) > 45) {
        this.vy *= -0.35;
        this.vx *= 0.65;
        this.ragdollAngVel *= 0.65;
      } else {
        this.vy = 0;
        this.vx *= 0.6;
        this.ragdollAngVel *= 0.5;
        if (Math.abs(this.vx) < 4) this.ragdollSettled = true;
      }
    } else {
      this.y = ny;
    }
    this.ragdollAngle += this.ragdollAngVel * dt;
    stepVerletChain(this.cape, 2.2, 0, 260, 0.92, dt, 3, this.x, this.y);
  }

  private updateProceduralRig(
    dt: number,
    terrain: DestructibleTerrain,
    vfx: LightingAndParticles
  ): void {
    // 1. Squash & Stretch spring return + velocity body lean
    this.scaleX = damp(this.scaleX, 1, 13, dt);
    this.scaleY = damp(this.scaleY, 1, 13, dt);
    const targetLean = clamp(this.vx * 0.0024, -0.28, 0.28) - Math.cos(this.aimAngle) * this.staffRecoil * 0.06;
    this.leanAngle = damp(this.leanAngle, targetLean, 14, dt);

    // 2. Eye blinking
    if (this.blinkDur > 0) {
      this.blinkDur -= dt;
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkDur = 0.11;
        this.blinkTimer = 2.0 + Math.random() * 2.8;
      }
    }

    // 3. 7-Node Verlet Flowing Cape
    const shoulderX = this.x - this.facing * 2.2;
    const shoulderY = this.y - 2.5;
    const windX = -this.vx * 1.15 - this.facing * 22 + Math.sin(this.walkCycle * 0.7 + this.x * 0.05) * 28;
    stepVerletChain(this.cape, 2.1, windX, 240, 0.91, dt, 4, shoulderX, shoulderY);

    // 4. 3-Node Spring Pointy Wizard Hat
    const headX = this.x + Math.sin(this.leanAngle) * 5;
    const headY = this.y - 6.5 * this.scaleY;

    const midTargetX = headX - this.facing * 1.2 - this.vx * 0.025;
    const midTargetY = headY - 4.8;
    this.hatMidVx += ((midTargetX - this.hatMidX) * 160 - this.hatMidVx * 11) * dt;
    this.hatMidVy += ((midTargetY - this.hatMidY) * 160 - this.hatMidVy * 11) * dt;
    this.hatMidX += this.hatMidVx * dt;
    this.hatMidY += this.hatMidVy * dt;

    const tipTargetX = this.hatMidX - this.facing * 3.0 - this.vx * 0.032;
    const tipTargetY = this.hatMidY - 4.2 + clamp(this.vy * 0.015, -3, 3);
    this.hatTipVx += ((tipTargetX - this.hatTipX) * 110 - this.hatTipVx * 8.5) * dt;
    this.hatTipVy += ((tipTargetY - this.hatTipY) * 110 - this.hatTipVy * 8.5) * dt;
    this.hatTipX += this.hatTipVx * dt;
    this.hatTipY += this.hatTipVy * dt;

    // 5. Procedural 2-Bone Leg IK on Jagged Terrain
    const speed = Math.abs(this.vx);
    if (this.grounded) {
      if (speed > 8) {
        const prevPhase = Math.floor(this.walkCycle / Math.PI);
        this.walkCycle += speed * dt * 0.19;
        const curPhase = Math.floor(this.walkCycle / Math.PI);
        if (curPhase !== prevPhase) {
          this.stepSoundFlip = !this.stepSoundFlip;
          // Tiny footstep dust mote on foot contact!
          vfx.spawnParticle(
            this.x + (this.stepSoundFlip ? -2 : 2),
            this.y + this.halfH,
            -this.vx * 0.18 + (Math.random() - 0.5) * 10,
            -8 - Math.random() * 10,
            '#94a3b8',
            0.22,
            1,
            40,
            0.94,
            false
          );
        }
      } else {
        this.walkCycle = damp(this.walkCycle, Math.round(this.walkCycle / Math.PI) * Math.PI, 10, dt);
      }

      // Compute gait offsets & cast downward terrain rays for each foot!
      const stride = clamp(speed * 0.042, 0, 4.4);
      const lift = clamp(speed * 0.03, 0, 3.2);

      const lx = this.x - 2.4 + Math.cos(this.walkCycle) * stride;
      const lyLift = Math.max(0, Math.sin(this.walkCycle)) * lift;
      const rx = this.x + 2.4 + Math.cos(this.walkCycle + Math.PI) * stride;
      const ryLift = Math.max(0, Math.sin(this.walkCycle + Math.PI)) * lift;

      const leftRay = raycastGrid(lx, this.y + 1, 0, 1, 13, (px, py) => terrain.isSolid(px, py), 1);
      const rightRay = raycastGrid(rx, this.y + 1, 0, 1, 13, (px, py) => terrain.isSolid(px, py), 1);

      const targetLY = (leftRay.hit ? leftRay.y : this.y + this.halfH) - lyLift;
      const targetRY = (rightRay.hit ? rightRay.y : this.y + this.halfH) - ryLift;

      this.leftFootX = damp(this.leftFootX, lx, 26, dt);
      this.leftFootY = damp(this.leftFootY, targetLY, 26, dt);
      this.rightFootX = damp(this.rightFootX, rx, 26, dt);
      this.rightFootY = damp(this.rightFootY, targetRY, 26, dt);
    } else {
      // Airborne dangling feet trailing velocity naturally
      const trailX = clamp(-this.vx * 0.032, -4.5, 4.5);
      const trailY = clamp(-this.vy * 0.015, -2.5, 2.5);
      this.leftFootX = damp(this.leftFootX, this.x - 2.6 + trailX, 12, dt);
      this.leftFootY = damp(this.leftFootY, this.y + 7.2 + trailY, 12, dt);
      this.rightFootX = damp(this.rightFootX, this.x + 2.4 + trailX * 0.7, 12, dt);
      this.rightFootY = damp(this.rightFootY, this.y + 6.4 + trailY * 0.6, 12, dt);
    }

    // Subtle elemental idle particle on staff crystal
    if (Math.random() < dt * 8) {
      const tip = this.getStaffTip();
      const sDef = SPELL_DEFS[this.getActiveSpell()];
      vfx.spawnParticle(
        tip.x,
        tip.y,
        (Math.random() - 0.5) * 14,
        -12 - Math.random() * 14,
        sDef.color,
        0.24,
        1,
        -8,
        0.95,
        true
      );
    }
  }

  public getStaffTip(): Vec2 {
    const reach = 10.5 - this.staffRecoil * 3.5;
    return {
      x: this.x + Math.cos(this.aimAngle) * reach,
      y: this.y - 1.5 + Math.sin(this.aimAngle) * reach,
    };
  }

  public render(ctx: CanvasRenderingContext2D, isLocalPlayer: boolean): void {
    // 1. Render Dash Afterimages
    for (let i = 0; i < this.afterimages.length; i++) {
      const ai = this.afterimages[i];
      ctx.save();
      ctx.globalAlpha = clamp(ai.alpha * 0.65, 0, 1);
      ctx.translate(Math.round(ai.x), Math.round(ai.y));
      ctx.rotate(ai.lean);
      ctx.fillStyle = ai.color;
      ctx.fillRect(-3, -6, 6, 11);
      ctx.fillRect(-4, -9, 8, 3);
      ctx.restore();
    }

    // 2. Render 7-Node Verlet Flowing Cape (behind body)
    if (this.cape.length >= 2) {
      ctx.save();
      // Shadowed inner cape layer
      ctx.fillStyle = this.hitFlashTimer > 0 ? '#ffffff' : this.palette.shadow;
      ctx.beginPath();
      ctx.moveTo(Math.round(this.cape[0].x), Math.round(this.cape[0].y));
      for (let i = 1; i < this.cape.length; i++) {
        ctx.lineTo(Math.round(this.cape[i].x + (i * 0.35)), Math.round(this.cape[i].y));
      }
      for (let i = this.cape.length - 1; i >= 1; i--) {
        ctx.lineTo(Math.round(this.cape[i].x - (1.8 + i * 0.45)), Math.round(this.cape[i].y + 0.5));
      }
      ctx.closePath();
      ctx.fill();

      // Main vibrant cape polygon
      ctx.fillStyle = this.hitFlashTimer > 0 ? '#ffffff' : this.palette.primary;
      ctx.beginPath();
      ctx.moveTo(Math.round(this.cape[0].x), Math.round(this.cape[0].y));
      for (let i = 1; i < this.cape.length; i++) {
        ctx.lineTo(Math.round(this.cape[i].x + i * 0.15), Math.round(this.cape[i].y));
      }
      for (let i = this.cape.length - 1; i >= 1; i--) {
        ctx.lineTo(Math.round(this.cape[i].x - (1.2 + i * 0.32)), Math.round(this.cape[i].y));
      }
      ctx.closePath();
      ctx.fill();

      // Gold/trim hem at tip of cape
      const tip = this.cape[this.cape.length - 1];
      ctx.fillStyle = this.palette.trim;
      ctx.fillRect(Math.round(tip.x - 2), Math.round(tip.y), 3, 1);
      ctx.restore();
    }

    // KO Ragdoll rendering
    if (!this.alive) {
      ctx.save();
      ctx.translate(Math.round(this.x), Math.round(this.y));
      ctx.rotate(this.ragdollAngle);
      // Robe body
      ctx.fillStyle = this.palette.shadow;
      ctx.fillRect(-4, -5, 8, 9);
      ctx.fillStyle = this.palette.primary;
      ctx.fillRect(-3, -4, 6, 7);
      // Head with X_X eyes
      ctx.fillStyle = '#0d101d';
      ctx.fillRect(-3, -8, 6, 5);
      ctx.fillStyle = '#ff5252';
      ctx.fillRect(-2, -7, 1, 1);
      ctx.fillRect(-1, -6, 1, 1);
      ctx.fillRect(-2, -5, 1, 1);
      ctx.fillRect(1, -7, 1, 1);
      ctx.fillRect(2, -6, 1, 1);
      ctx.fillRect(1, -5, 1, 1);
      ctx.restore();
      return;
    }

    // 3. Procedural 2-Bone Leg IK rendering
    const hipY = this.y + 1.8;
    const leftIK = solveTwoBoneIK(this.x - 1.5, hipY, this.leftFootX, this.leftFootY, 3.4, 3.4, this.facing);
    const rightIK = solveTwoBoneIK(this.x + 1.5, hipY, this.rightFootX, this.rightFootY, 3.4, 3.4, this.facing);

    const drawLeg = (hx: number, hy: number, joint: Vec2, end: Vec2, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'square';
      ctx.beginPath();
      ctx.moveTo(Math.round(hx), Math.round(hy));
      ctx.lineTo(Math.round(joint.x), Math.round(joint.y));
      ctx.lineTo(Math.round(end.x), Math.round(end.y));
      ctx.stroke();
      // Little pixel boot
      ctx.fillStyle = '#1d1a26';
      ctx.fillRect(Math.round(end.x - 1), Math.round(end.y - 1), 3, 2);
    };

    drawLeg(this.x - 1.5, hipY, leftIK.joint, leftIK.end, '#1a1d2e');
    drawLeg(this.x + 1.5, hipY, rightIK.joint, rightIK.end, '#2a2f47');

    // 4. Dynamic Squash/Stretch & Leaning Body
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y + 3));
    ctx.rotate(this.leanAngle);
    ctx.scale(this.scaleX, this.scaleY);
    ctx.translate(0, -3);

    const flash = this.hitFlashTimer > 0;

    // Parry golden aura ring during first 115ms of dash!
    if (this.parryTimer > 0) {
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -1, 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Robe silhouette + highlight + arcane trim
    ctx.fillStyle = flash ? '#ffffff' : this.palette.shadow;
    ctx.fillRect(-4, -3, 8, 8);
    ctx.fillStyle = flash ? '#ffffff' : this.palette.primary;
    ctx.fillRect(-3, -3, 6, 7);
    ctx.fillStyle = flash ? '#ffffff' : this.palette.highlight;
    ctx.fillRect(this.facing > 0 ? 1 : -3, -3, 2, 5);
    // Belt/trim sash
    ctx.fillStyle = this.palette.trim;
    ctx.fillRect(-3, 1, 6, 1);

    // Shadowed arcane hood/head
    ctx.fillStyle = '#090b14';
    ctx.fillRect(-3, -8, 6, 5);
    ctx.fillStyle = flash ? '#ffffff' : this.palette.shadow;
    ctx.fillRect(-4, -7, 1, 4);
    ctx.fillRect(3, -7, 1, 4);

    // Expressive glowing pixel eyes tracking aim vector!
    if (this.blinkDur <= 0) {
      const lookX = Math.round(Math.cos(this.aimAngle) * 1.1);
      const lookY = Math.round(Math.sin(this.aimAngle) * 0.7);
      ctx.fillStyle = this.panicTimer > 0 ? '#ffffff' : this.palette.eye;

      if (this.panicTimer > 0) {
        // Comedic panic O_O wide eyes!
        ctx.fillRect(-2 + lookX, -7 + lookY, 2, 2);
        ctx.fillRect(1 + lookX, -7 + lookY, 2, 2);
      } else {
        ctx.fillRect(-2 + lookX, -6 + lookY, 1, 2);
        ctx.fillRect(1 + lookX, -6 + lookY, 1, 2);
      }
    }

    ctx.restore();

    // 5. 3-Node Spring-Physics Hat (drawn in world coordinates for natural lag!)
    this.renderSpringHat(ctx, flash);

    // 6. 360° Aiming Arm & Elemental Staff
    this.renderStaff(ctx);

    // 7. Frozen Ice Cube encapsulation
    if (this.frozenTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(130, 224, 255, 0.52)';
      ctx.fillRect(Math.round(this.x - 7), Math.round(this.y - 10), 14, 18);
      ctx.strokeStyle = '#d8f6ff';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(this.x - 7) + 0.5, Math.round(this.y - 10) + 0.5, 13, 17);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(this.x - 5), Math.round(this.y - 8), 2, 5);
      ctx.restore();
    }

    // 8. Subtle diegetic P1/P2 chevron marker + mini HP bar when damaged
    if (isLocalPlayer || this.hp < this.maxHp) {
      const barY = Math.round(this.y - 18);
      if (this.hp < this.maxHp) {
        const bw = 12;
        const bx = Math.round(this.x - bw * 0.5);
        ctx.fillStyle = '#090b14';
        ctx.fillRect(bx - 1, barY - 1, bw + 2, 3);
        ctx.fillStyle = this.hp > 35 ? this.palette.primary : '#ff3d00';
        ctx.fillRect(bx, barY, Math.max(1, Math.round((this.hp / this.maxHp) * bw)), 1);
      }
      if (isLocalPlayer) {
        ctx.fillStyle = this.palette.highlight;
        const cy = barY - 4;
        ctx.fillRect(Math.round(this.x - 2), cy, 5, 1);
        ctx.fillRect(Math.round(this.x - 1), cy + 1, 3, 1);
        ctx.fillRect(Math.round(this.x), cy + 2, 1, 1);
      }
    }

    // 9. Pixel Speech Bubble Emotes!
    if (this.emote && this.emoteTimer > 0) {
      this.renderEmoteBubble(ctx);
    }
  }

  private renderSpringHat(ctx: CanvasRenderingContext2D, flash: boolean): void {
    const brimX = this.x + Math.sin(this.leanAngle) * 5;
    const brimY = this.y - 7.2 * this.scaleY;
    const primary = flash ? '#ffffff' : this.palette.primary;
    const shadow = flash ? '#ffffff' : this.palette.shadow;
    const trim = this.palette.trim;

    ctx.save();
    if (this.hatStyle === 'pointy') {
      // Wide brim
      ctx.fillStyle = shadow;
      ctx.fillRect(Math.round(brimX - 6), Math.round(brimY), 12, 2);
      ctx.fillStyle = primary;
      ctx.fillRect(Math.round(brimX - 5), Math.round(brimY - 1), 10, 2);
      // Articulated cone using brim -> hatMid -> hatTip
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.moveTo(Math.round(brimX - 3.5), Math.round(brimY - 1));
      ctx.lineTo(Math.round(this.hatMidX - 1.5), Math.round(this.hatMidY));
      ctx.lineTo(Math.round(this.hatTipX), Math.round(this.hatTipY));
      ctx.lineTo(Math.round(this.hatMidX + 2), Math.round(this.hatMidY));
      ctx.lineTo(Math.round(brimX + 3.5), Math.round(brimY - 1));
      ctx.closePath();
      ctx.fill();
      // Gold band
      ctx.fillStyle = trim;
      ctx.fillRect(Math.round(brimX - 3), Math.round(brimY - 2), 6, 1);
    } else if (this.hatStyle === 'crown') {
      ctx.fillStyle = '#f5b014';
      ctx.fillRect(Math.round(brimX - 4), Math.round(brimY - 3), 8, 3);
      ctx.fillRect(Math.round(brimX - 4), Math.round(brimY - 5), 2, 2);
      ctx.fillRect(Math.round(brimX - 1), Math.round(brimY - 6), 2, 3);
      ctx.fillRect(Math.round(brimX + 2), Math.round(brimY - 5), 2, 2);
      ctx.fillStyle = primary;
      ctx.fillRect(Math.round(brimX - 1), Math.round(brimY - 2), 2, 1);
    } else if (this.hatStyle === 'mushroom') {
      const capX = Math.round((brimX + this.hatMidX) * 0.5);
      const capY = Math.round(brimY - 4);
      ctx.fillStyle = shadow;
      ctx.fillRect(capX - 6, capY + 2, 12, 2);
      ctx.fillStyle = primary;
      ctx.fillRect(capX - 6, capY, 12, 3);
      ctx.fillRect(capX - 4, capY - 2, 8, 2);
      // White mushroom spots
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(capX - 4, capY, 2, 1);
      ctx.fillRect(capX + 1, capY - 1, 2, 1);
      ctx.fillRect(capX + 3, capY + 1, 1, 1);
    } else {
      // Cyber hood with glowing visor band
      ctx.fillStyle = shadow;
      ctx.fillRect(Math.round(brimX - 4), Math.round(brimY - 4), 8, 5);
      ctx.fillStyle = primary;
      ctx.fillRect(Math.round(brimX - 3), Math.round(brimY - 5), 6, 4);
      // Trailing cyber ribbon
      ctx.fillStyle = trim;
      ctx.fillRect(Math.round(this.hatTipX), Math.round(this.hatTipY + 4), 3, 1);
      ctx.fillRect(Math.round(brimX - 3), Math.round(brimY - 2), 6, 1);
    }
    ctx.restore();
  }

  private renderStaff(ctx: CanvasRenderingContext2D): void {
    const sDef = SPELL_DEFS[this.getActiveSpell()];
    const originX = this.x;
    const originY = this.y - 1.5;
    const cos = Math.cos(this.aimAngle);
    const sin = Math.sin(this.aimAngle);
    const back = -2.5 - this.staffRecoil * 3;
    const front = 9.5 - this.staffRecoil * 3.5;

    const x0 = Math.round(originX + cos * back);
    const y0 = Math.round(originY + sin * back);
    const x1 = Math.round(originX + cos * front);
    const y1 = Math.round(originY + sin * front);

    // Wooden/arcane staff shaft
    ctx.strokeStyle = '#6d4c41';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Glowing elemental crystal orb at tip
    ctx.fillStyle = sDef.glowColor;
    ctx.fillRect(x1 - 2, y1 - 2, 4, 4);
    ctx.fillStyle = sDef.color;
    ctx.fillRect(x1 - 1, y1 - 1, 2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x1 - 1, y1 - 1, 1, 1);
  }

  private renderEmoteBubble(ctx: CanvasRenderingContext2D): void {
    const bx = Math.round(this.x);
    const by = Math.round(this.y - 25);
    const pop = Math.min(1, (2.1 - this.emoteTimer) * 8);
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(pop, pop);

    // Crisp pixel bubble
    ctx.fillStyle = '#0c1020';
    ctx.fillRect(-7, -7, 14, 12);
    ctx.fillStyle = '#eef2ff';
    ctx.fillRect(-6, -6, 12, 10);
    ctx.fillRect(-1, 4, 2, 2);

    // Pixel art icons inside bubble!
    if (this.emote === 'coffee') {
      // Steaming mug
      ctx.fillStyle = '#6d4c41';
      ctx.fillRect(-3, -2, 5, 5);
      ctx.fillStyle = '#8d6e63';
      ctx.fillRect(2, -1, 2, 3);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-2, -5, 1, 2);
      ctx.fillRect(0, -5, 1, 2);
    } else if (this.emote === 'skull') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-3, -4, 6, 5);
      ctx.fillRect(-2, 1, 4, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2, -3, 1, 2);
      ctx.fillRect(1, -3, 1, 2);
    } else if (this.emote === 'confused') {
      // Bold pixel '?'
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(-2, -5, 4, 1);
      ctx.fillRect(1, -4, 1, 2);
      ctx.fillRect(-1, -2, 2, 1);
      ctx.fillRect(-1, -1, 1, 1);
      ctx.fillRect(-1, 1, 1, 2);
    } else if (this.emote === 'laugh') {
      // XD laughing face
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-4, -4, 8, 7);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-3, -3, 2, 1);
      ctx.fillRect(1, -3, 2, 1);
      ctx.fillRect(-2, 0, 4, 2);
    }
    ctx.restore();
  }
}

export function renderDroppedHat(ctx: CanvasRenderingContext2D, hat: DroppedHat): void {
  ctx.save();
  ctx.translate(Math.round(hat.x), Math.round(hat.y));
  ctx.rotate(hat.angle);
  if (hat.hatStyle === 'crown') {
    ctx.fillStyle = '#f5b014';
    ctx.fillRect(-4, -2, 8, 3);
    ctx.fillRect(-4, -4, 2, 2);
    ctx.fillRect(-1, -5, 2, 3);
    ctx.fillRect(2, -4, 2, 2);
  } else if (hat.hatStyle === 'mushroom') {
    ctx.fillStyle = hat.palette.primary;
    ctx.fillRect(-5, -2, 10, 3);
    ctx.fillRect(-3, -4, 6, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-2, -2, 2, 1);
    ctx.fillRect(2, -1, 1, 1);
  } else {
    ctx.fillStyle = hat.palette.shadow;
    ctx.fillRect(-5, 0, 10, 2);
    ctx.fillStyle = hat.palette.primary;
    ctx.fillRect(-3, -4, 6, 4);
    ctx.fillRect(-1, -7, 3, 3);
    ctx.fillStyle = hat.palette.trim;
    ctx.fillRect(-3, -1, 6, 1);
  }
  ctx.restore();
}
