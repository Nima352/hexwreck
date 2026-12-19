import {
  EmoteType,
  LootCrate,
  TntBarrel,
  WORLD_WIDTH,
  WizardInput,
} from '../types';
import { clamp, raycastGrid } from '../math';
import type { DestructibleTerrain } from '../terrain/DestructibleTerrain';
import type { Wizard } from '../entities/Wizard';
import type { Projectile } from '../weapons/Spells';

type BotArchetype = 'brawler' | 'sniper' | 'trickster';

interface BotBrain {
  archetype: BotArchetype;
  strafeDir: number;
  strafeTimer: number;
  thinkTimer: number;
  fireDelay: number;
  emoteCooldown: number;
  pendingEmote: EmoteType | null;
}

export class ChaosBotController {
  private brains: Map<string, BotBrain> = new Map();

  public reset(): void {
    this.brains.clear();
  }

  public queueEmote(botId: string, emote: EmoteType): void {
    const b = this.brains.get(botId);
    if (b && b.emoteCooldown <= 0) {
      b.pendingEmote = emote;
      b.emoteCooldown = 3.5;
    }
  }

  private getBrain(botId: string): BotBrain {
    let b = this.brains.get(botId);
    if (!b) {
      const archetypes: BotArchetype[] = ['brawler', 'sniper', 'trickster'];
      let hash = 0;
      for (let i = 0; i < botId.length; i++) hash += botId.charCodeAt(i);
      b = {
        archetype: archetypes[hash % archetypes.length],
        strafeDir: hash % 2 === 0 ? 1 : -1,
        strafeTimer: 1.0 + Math.random() * 1.4,
        thinkTimer: 0.2 + Math.random() * 0.4,
        fireDelay: 0.55 + Math.random() * 0.6, // Gentle opening beat so player isn't insta-sniped!
        emoteCooldown: 2.0,
        pendingEmote: null,
      };
      this.brains.set(botId, b);
    }
    return b;
  }

  public computeInput(
    bot: Wizard,
    dt: number,
    wizards: Wizard[],
    crates: LootCrate[],
    projectiles: Projectile[],
    barrels: TntBarrel[],
    terrain: DestructibleTerrain
  ): WizardInput {
    const brain = this.getBrain(bot.id);
    brain.strafeTimer -= dt;
    brain.fireDelay = Math.max(0, brain.fireDelay - dt);
    brain.emoteCooldown = Math.max(0, brain.emoteCooldown - dt);

    if (brain.strafeTimer <= 0) {
      brain.strafeDir = Math.random() < 0.5 ? -1 : 1;
      brain.strafeTimer = 0.85 + Math.random() * 1.5;
    }

    const input: WizardInput = {
      moveX: 0,
      jumpHeld: false,
      jumpJustPressed: false,
      aimAngle: bot.aimAngle,
      aimX: bot.x + Math.cos(bot.aimAngle) * 40,
      aimY: bot.y + Math.sin(bot.aimAngle) * 40,
      fireHeld: false,
      fireJustPressed: false,
      dashJustPressed: false,
      dashDirX: 0,
      dashDirY: 0,
      switchSpellJustPressed: false,
      emote: brain.pendingEmote,
    };
    brain.pendingEmote = null;

    if (!bot.alive || bot.frozenTimer > 0) return input;

    // 1. Check for incoming dangerous projectile -> Skill Dash / Parry!
    if (bot.dashCooldown <= 0) {
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        if (!p.alive || p.ownerId === bot.id) continue;
        const dx = bot.x - p.x;
        const dy = bot.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 34) {
          const closing = dx * p.vx + dy * p.vy;
          if (closing > 0 && Math.random() < 0.52) {
            // Dash right into it to trigger PARRY, or dodge upward!
            input.dashJustPressed = true;
            input.dashDirX = Math.sign(-p.vx);
            input.dashDirY = -0.35;
            input.aimAngle = Math.atan2(-p.vy, -p.vx);
            return input;
          }
        }
      }
    }

    // 2. Find closest living rival & closest loot crate
    let nearestEnemy: Wizard | null = null;
    let nearestEnemyDist = Infinity;
    for (let i = 0; i < wizards.length; i++) {
      const w = wizards[i];
      if (!w.alive || w.id === bot.id) continue;
      const d = Math.hypot(w.x - bot.x, w.y - bot.y);
      if (d < nearestEnemyDist) {
        nearestEnemyDist = d;
        nearestEnemy = w;
      }
    }

    let nearestCrate: LootCrate | null = null;
    let nearestCrateDist = Infinity;
    if (!bot.secondarySpell || bot.secondaryCharges <= 1) {
      for (let i = 0; i < crates.length; i++) {
        const c = crates[i];
        if (!c.alive) continue;
        const d = Math.hypot(c.x - bot.x, c.y - bot.y);
        if (d < nearestCrateDist && d < 150) {
          nearestCrateDist = d;
          nearestCrate = c;
        }
      }
    }

    // 3. Emergency Pit Rescue! If falling near liquid with no ground below
    const downRay = raycastGrid(bot.x, bot.y + 6, 0, 1, 60, (x, y) => terrain.isSolid(x, y), 2);
    const overPit = !downRay.hit || downRay.y >= terrain.liquidY - 6;

    if (overPit && bot.y > terrain.liquidY - 65) {
      // Try jumping, dashing up-center, or grappling upward!
      const toCenterX = bot.x < WORLD_WIDTH * 0.5 ? 1 : -1;
      input.moveX = toCenterX;
      input.jumpJustPressed = true;
      input.jumpHeld = true;

      if (bot.secondarySpell === 'grapple' && bot.secondaryCharges > 0 && !bot.isGrappling) {
        if (bot.activeSlot !== 1) input.switchSpellJustPressed = true;
        input.aimAngle = Math.atan2(-1, toCenterX * 0.65);
        input.fireJustPressed = true;
        input.fireHeld = true;
        return input;
      }

      if (bot.dashCooldown <= 0 && bot.vy > 25) {
        input.dashJustPressed = true;
        input.dashDirX = toCenterX * 0.6;
        input.dashDirY = -0.85;
      }
      return input;
    }

    // 4. Navigation goal (Hunt crate vs engage enemy by archetype)
    let moveDir = brain.strafeDir;
    if (nearestCrate) {
      moveDir = Math.sign(nearestCrate.x - bot.x) || 1;
      if (nearestCrate.y < bot.y - 18 && bot.grounded) {
        input.jumpJustPressed = true;
        input.jumpHeld = true;
      }
    } else if (nearestEnemy) {
      const dx = nearestEnemy.x - bot.x;
      const desiredRange =
        brain.archetype === 'brawler' ? 58 : brain.archetype === 'sniper' ? 148 : 96;
      if (Math.abs(dx) > desiredRange + 22) {
        moveDir = Math.sign(dx);
      } else if (Math.abs(dx) < desiredRange - 24) {
        moveDir = -Math.sign(dx);
      } else {
        moveDir = brain.strafeDir;
      }
      if (nearestEnemy.y < bot.y - 26 && bot.grounded && Math.random() < 0.08) {
        input.jumpJustPressed = true;
        input.jumpHeld = true;
      }
    }

    // Avoid sizzling TNT barrels right next to us
    for (let i = 0; i < barrels.length; i++) {
      const b = barrels[i];
      if (!b.alive || b.fuse <= 0) continue;
      if (Math.hypot(b.x - bot.x, b.y - bot.y) < 38) {
        moveDir = Math.sign(bot.x - b.x) || 1;
        if (bot.grounded) {
          input.jumpJustPressed = true;
          input.jumpHeld = true;
        }
      }
    }

    // Look-ahead ledge / wall check so bots jump gaps instead of walking into acid!
    const aheadX = clamp(bot.x + moveDir * 14, 10, WORLD_WIDTH - 10);
    const groundAhead = raycastGrid(aheadX, bot.y + 4, 0, 1, 40, (x, y) => terrain.isSolid(x, y), 2);
    const wallAhead = terrain.isSolid(bot.x + moveDir * 9, bot.y - 2);

    if ((!groundAhead.hit || groundAhead.y >= terrain.liquidY - 4) && bot.grounded) {
      // Gap ahead — jump across if moving toward center/enemy, else turn around
      if (Math.random() < 0.72) {
        input.jumpJustPressed = true;
        input.jumpHeld = true;
      } else {
        moveDir = -moveDir;
        brain.strafeDir = moveDir;
      }
    } else if (wallAhead && bot.grounded) {
      input.jumpJustPressed = true;
      input.jumpHeld = true;
    }

    input.moveX = moveDir;

    // 5. Aiming & Spell Selection
    if (nearestEnemy) {
      const lead = clamp(nearestEnemyDist / 260, 0, 0.45);
      const aimTx = nearestEnemy.x + nearestEnemy.vx * lead;
      let aimTy = nearestEnemy.y - 2 + nearestEnemy.vy * lead * 0.4;

      // Switch to special spell when distance suits it
      if (bot.secondarySpell && bot.secondaryCharges > 0) {
        const useSpecial =
          (bot.secondarySpell === 'gale_cannon' && nearestEnemyDist < 85) ||
          (bot.secondarySpell !== 'gale_cannon' && bot.secondarySpell !== 'grapple' && nearestEnemyDist < 220) ||
          (bot.secondarySpell === 'grapple' && nearestEnemyDist < 130 && nearestEnemyDist > 42);
        if (useSpecial && bot.activeSlot !== 1) {
          input.switchSpellJustPressed = true;
        } else if (!useSpecial && bot.activeSlot === 1) {
          input.switchSpellJustPressed = true;
        }
      }

      const activeSpell = bot.getActiveSpell();
      if (activeSpell === 'fireball') {
        aimTy -= clamp(nearestEnemyDist * 0.16, 4, 28); // arc compensation
      }

      const jitter = (Math.random() - 0.5) * 0.14;
      input.aimAngle = Math.atan2(aimTy - bot.y, aimTx - bot.x) + jitter;
      input.aimX = aimTx;
      input.aimY = aimTy;

      // Check line of sight (fireball/meteor/sawblade don't need strict LOS)
      const los = raycastGrid(
        bot.x,
        bot.y - 2,
        aimTx - bot.x,
        aimTy - bot.y,
        Math.min(nearestEnemyDist, 220),
        (x, y) => terrain.isSolid(x, y),
        3
      );

      const clearShot = !los.hit || los.distance > nearestEnemyDist - 14;
      const canBlastThrough = activeSpell === 'fireball' || activeSpell === 'meteor_apocalypse' || activeSpell === 'sawblade';

      if (brain.fireDelay <= 0 && (clearShot || (canBlastThrough && nearestEnemyDist < 165))) {
        input.fireJustPressed = true;
        input.fireHeld = true;
        brain.fireDelay =
          activeSpell === 'arcane_bolt'
            ? 0.34 + Math.random() * 0.32
            : 0.62 + Math.random() * 0.45;
      }
    }

    return input;
  }
}
