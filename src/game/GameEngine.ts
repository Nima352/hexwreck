import {
  DroppedHat,
  EmoteType,
  FIXED_DT,
  GameMode,
  GameScreen,
  HatStyle,
  HudSnapshot,
  LootCrate,
  MapId,
  PICKUP_SPELLS,
  PlayerConfig,
  PlayerRoundStats,
  ROUND_DURATION,
  RoundSummaryData,
  SPELL_DEFS,
  SUDDEN_DEATH_TIME,
  SpellId,
  TntBarrel,
  WIZARD_PALETTES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WizardInput,
} from './types';
import { clamp, normalize } from './math';
import { DestructibleTerrain } from './terrain/DestructibleTerrain';
import { DynamicLight, LightingAndParticles } from './vfx/LightingAndParticles';
import { SoundEngine } from './audio/SoundEngine';
import { Wizard, renderDroppedHat } from './entities/Wizard';
import { SpellManager } from './weapons/Spells';
import { ChaosBotController } from './ai/ChaosBot';
import { NetworkManager } from './net/NetworkManager';
import { computeComedyAwards, findMatchCrownWinner, sortStandings } from './awards';

export interface MatchOptions {
  mode: GameMode;
  mapId: MapId;
  botCount: number;
  p1Profile: {
    name: string;
    paletteId: string;
    hatStyle: HatStyle;
  };
  p2Profile?: {
    name: string;
    paletteId: string;
    hatStyle: HatStyle;
  };
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRoundSummary: (summary: RoundSummaryData) => void;
  onScreenChange: (screen: GameScreen) => void;
}

const BOT_NAMES = [
  'Brimstone',
  'Zappy',
  'Mildew',
  'Hexsworth',
  'Fizzlepop',
  'Cinder',
  'Gloop',
  'Vortex',
];

const HAT_STYLES: HatStyle[] = ['pointy', 'crown', 'mushroom', 'cyber'];

export class GameEngine {
  private displayCanvas: HTMLCanvasElement;
  private displayCtx: CanvasRenderingContext2D;
  private bufferCanvas: HTMLCanvasElement;
  private bufferCtx: CanvasRenderingContext2D;
  private resizeObserver: ResizeObserver | null = null;

  public readonly terrain = new DestructibleTerrain();
  public readonly vfx = new LightingAndParticles();
  public readonly sound = new SoundEngine();
  public readonly spells = new SpellManager();
  public readonly bots = new ChaosBotController();
  public readonly net = new NetworkManager();

  private callbacks: EngineCallbacks;

  // Game state
  public screen: GameScreen = 'title';
  public mode: GameMode = 'solo';
  public mapId: MapId = 'ruined_spire';
  public botCount = 3;
  public roundNumber = 1;
  public timeRemaining = ROUND_DURATION;
  public suddenDeath = false;
  private suddenDeathMeteorTimer = 2.5;
  private elapsedMatchTime = 0;
  private roundEndingDelay = -1;
  private crateSpawnTimer = 4.5;
  private nextPropId = 1;

  // Entities
  public wizards: Wizard[] = [];
  public barrels: TntBarrel[] = [];
  public crates: LootCrate[] = [];
  public droppedHats: DroppedHat[] = [];
  private activeConfigs: PlayerConfig[] = [];
  private statsMap: Map<string, PlayerRoundStats> = new Map();
  private killFeed: Array<{ id: number; text: string; color: string; ttl: number }> = [];
  private feedCounter = 1;
  private bannerText: string | null = null;
  private bannerColor = '#ffd54f';
  private bannerTimer = 0;

  // Match options remembered across rounds
  private currentOptions: MatchOptions = {
    mode: 'solo',
    mapId: 'ruined_spire',
    botCount: 3,
    p1Profile: { name: 'Arcanist', paletteId: 'cyan', hatStyle: 'pointy' },
    p2Profile: { name: 'Pyromancer', paletteId: 'crimson', hatStyle: 'crown' },
  };

  // Fixed-timestep loop
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private accumulator = 0;
  private hudEmitAccum = 0;
  private running = false;

  // Unified Input State
  private keysHeld = new Set<string>();
  private keysJustPressed = new Set<string>();
  private mouseClientX = 0;
  private mouseClientY = 0;
  private mouseLeftHeld = false;
  private mouseLeftJustPressed = false;
  private mouseRightJustPressed = false;
  private wheelSwitched = false;
  private p1EmoteQueue: EmoteType | null = null;
  private p2AimAngle = Math.PI;
  private p1AimAngle = 0;

  // Render mapping metrics for screen-to-world mouse projection
  private drawRect = { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT, scale: 1 };

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.displayCanvas = canvas;
    this.displayCanvas.width = WORLD_WIDTH;
    this.displayCanvas.height = WORLD_HEIGHT;
    const dctx = canvas.getContext('2d', { alpha: false });
    if (!dctx) throw new Error('Failed to create 2D display context');
    this.displayCtx = dctx;
    this.displayCtx.imageSmoothingEnabled = false;
    this.callbacks = callbacks;

    // Render directly into the native 480 x 270 pixel buffer
    this.bufferCanvas = canvas;
    this.bufferCtx = dctx;

    this.attachEvents();
    this.resizeDisplay();
    this.startTitleDemo();
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = Math.min((now - this.lastFrameTs) / 1000, 0.05);
      this.lastFrameTs = now;
      this.frameStep(rawDt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.detachEvents();
    this.sound.destroy();
    this.net.disconnect();
  }

  public setScreen(screen: GameScreen): void {
    this.screen = screen;
    if (typeof document !== 'undefined') {
      document.body.dataset.state =
        screen === 'round_summary' || screen === 'match_over'
          ? 'gameover'
          : screen === 'lobby'
            ? 'lobby'
            : screen;
    }
    if (screen === 'paused') {
      this.sound.pauseMusic();
    } else if (screen === 'playing') {
      this.sound.resumeMusic();
      this.clearInputs();
    }
    this.callbacks.onScreenChange(screen);
    this.emitHud();
  }

  /**
   * Animated live bot-vs-bot pixel battle behind the Title Screen!
   */
  public startTitleDemo(mapId?: MapId): void {
    if (mapId) this.mapId = mapId;
    this.screen = 'title';
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'title';
    }
    const demoPlayers: PlayerConfig[] = [
      { id: 'demo_1', name: 'Brimstone', paletteId: 'crimson', hatStyle: 'pointy', controlType: 'bot' },
      { id: 'demo_2', name: 'Zappy', paletteId: 'cyan', hatStyle: 'cyber', controlType: 'bot' },
      { id: 'demo_3', name: 'Vortex', paletteId: 'violet', hatStyle: 'crown', controlType: 'bot' },
      { id: 'demo_4', name: 'Mildew', paletteId: 'emerald', hatStyle: 'mushroom', controlType: 'bot' },
    ];
    this.activeConfigs = demoPlayers;
    this.setupRoundEntities(this.mapId, Date.now() & 0xffff);
    // Give title demo bots fun spells immediately for instant visual fireworks!
    const demoSpells: SpellId[] = ['fireball', 'grapple', 'sawblade', 'chain_lightning'];
    this.wizards.forEach((w, idx) => w.grantPickupSpell(demoSpells[idx % demoSpells.length]));
    this.callbacks.onScreenChange('title');
    this.emitHud();
  }

  public startNewMatch(options: MatchOptions): void {
    this.currentOptions = { ...options };
    this.mode = options.mode;
    this.mapId = options.mapId;
    this.botCount = clamp(options.botCount, options.mode === 'local2p' ? 0 : 1, 7);
    this.roundNumber = 1;

    // Build roster
    const roster: PlayerConfig[] = [];
    const usedPalettes = new Set<string>();

    roster.push({
      id: 'p1',
      name: options.p1Profile.name.trim() || 'Arcanist',
      paletteId: options.p1Profile.paletteId,
      hatStyle: options.p1Profile.hatStyle,
      controlType: 'p1',
    });
    usedPalettes.add(options.p1Profile.paletteId);

    if (options.mode === 'local2p') {
      const p2Pal =
        options.p2Profile && !usedPalettes.has(options.p2Profile.paletteId)
          ? options.p2Profile.paletteId
          : WIZARD_PALETTES.find((p) => !usedPalettes.has(p.id))?.id || 'crimson';
      roster.push({
        id: 'p2',
        name: options.p2Profile?.name.trim() || 'Pyromancer',
        paletteId: p2Pal,
        hatStyle: options.p2Profile?.hatStyle || 'crown',
        controlType: 'p2',
      });
      usedPalettes.add(p2Pal);
    }

    const totalBots = this.botCount;
    for (let i = 0; i < totalBots; i++) {
      const pal =
        WIZARD_PALETTES.find((p) => !usedPalettes.has(p.id)) ||
        WIZARD_PALETTES[(i + 2) % WIZARD_PALETTES.length];
      usedPalettes.add(pal.id);
      roster.push({
        id: `bot_${i + 1}`,
        name: BOT_NAMES[i % BOT_NAMES.length],
        paletteId: pal.id,
        hatStyle: HAT_STYLES[(i + 1) % HAT_STYLES.length],
        controlType: 'bot',
      });
    }

    this.activeConfigs = roster;
    this.statsMap.clear();
    for (const cfg of roster) {
      this.statsMap.set(cfg.id, {
        id: cfg.id,
        name: cfg.name,
        paletteId: cfg.paletteId,
        kills: 0,
        deaths: 0,
        selfDamage: 0,
        suicides: 0,
        pitDeaths: 0,
        terrainDestroyed: 0,
        parries: 0,
        distanceTraveled: 0,
        swapsAndMulti: 0,
        damageDealt: 0,
        roundWins: 0,
      });
    }

    this.startRound(this.mapId);
  }

  public startNextRound(rotateMap = false): void {
    this.roundNumber++;
    if (rotateMap) {
      const maps: MapId[] = ['ruined_spire', 'magma_foundry', 'shattered_library'];
      const idx = maps.indexOf(this.mapId);
      this.mapId = maps[(idx + 1) % maps.length];
    }
    this.startRound(this.mapId);
  }

  public restartCurrentRound(): void {
    this.startRound(this.mapId);
  }

  private startRound(mapId: MapId): void {
    this.mapId = mapId;
    this.setupRoundEntities(mapId, (Date.now() + this.roundNumber * 97) & 0xffff);
    this.setScreen('playing');
    this.showBanner(`ROUND ${this.roundNumber} · FIGHT!`, '#ffd54f', 1.7);
  }

  private setupRoundEntities(mapId: MapId, seed: number): void {
    this.terrain.generate(mapId, seed);
    this.vfx.clear();
    this.spells.clear();
    this.bots.reset();
    this.barrels = [];
    this.crates = [];
    this.droppedHats = [];
    this.killFeed = [];
    this.timeRemaining = ROUND_DURATION;
    this.suddenDeath = false;
    this.suddenDeathMeteorTimer = 2.0;
    this.roundEndingDelay = -1;
    this.crateSpawnTimer = 3.2;
    this.elapsedMatchTime = 0;

    // Spawn TNT barrels
    for (let i = 0; i < this.terrain.tntSpawns.length; i++) {
      const sp = this.terrain.tntSpawns[i];
      this.barrels.push({
        id: this.nextPropId++,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        angle: 0,
        angVel: 0,
        radius: 5.5,
        hp: 25,
        fuse: 0,
        alive: true,
        lastTouchedBy: null,
      });
    }

    // Spawn Wizards on guaranteed clear solid platforms
    this.wizards = [];
    const spawns = this.terrain.spawnPoints;
    for (let i = 0; i < this.activeConfigs.length; i++) {
      const cfg = this.activeConfigs[i];
      const sp = spawns[i % spawns.length];
      const jitterX = i >= spawns.length ? (i % 2 === 0 ? -10 : 10) : 0;
      const w = new Wizard(cfg, clamp(sp.x + jitterX, 18, WORLD_WIDTH - 18), sp.y);
      w.aimAngle = sp.x > WORLD_WIDTH * 0.5 ? Math.PI : 0;
      this.wizards.push(w);
    }

    // Spawn 1 initial Arcane Spell Crate right away so action kicks off fast
    this.spawnLootCrate();
  }

  public showBanner(text: string, color: string, duration = 2.0): void {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTimer = duration;
  }

  public togglePause(): void {
    if (this.screen === 'playing') {
      this.setScreen('paused');
    } else if (this.screen === 'paused') {
      this.setScreen('playing');
    }
  }

  public triggerEmote(emote: EmoteType): void {
    this.p1EmoteQueue = emote;
  }

  private clearInputs(): void {
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.mouseLeftHeld = false;
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.wheelSwitched = false;
    this.p1EmoteQueue = null;
  }

  private frameStep(rawDt: number): void {
    // Hit-stop freezes simulation physics while camera shake & render continue smoothly!
    if (this.vfx.hitStopTimer > 0) {
      this.vfx.hitStopTimer = Math.max(0, this.vfx.hitStopTimer - rawDt);
      this.vfx.updateCamera(
        rawDt,
        this.wizards.filter((w) => w.alive),
        this.screen === 'playing'
      );
      this.render();
      return;
    }

    const shouldSimulate = this.screen === 'playing' || this.screen === 'title' || this.screen === 'lobby';
    if (shouldSimulate) {
      this.accumulator += rawDt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 4) {
        this.fixedUpdate(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }
    }

    this.render();

    if (this.screen === 'playing') {
      this.hudEmitAccum += rawDt;
      if (this.hudEmitAccum >= 0.16) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    }
  }

  private fixedUpdate(dt: number): void {
    this.elapsedMatchTime += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }

    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].ttl -= dt;
      if (this.killFeed[i].ttl <= 0) this.killFeed.splice(i, 1);
    }

    // Round timer & Sudden Death escalation
    if (this.screen === 'playing') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      if (!this.suddenDeath && this.timeRemaining <= SUDDEN_DEATH_TIME) {
        this.suddenDeath = true;
        this.showBanner('SUDDEN DEATH! RISING HAZARD!', '#ff5252', 2.6);
        this.sound.playSuddenDeath();
        this.vfx.addShake(0.45, 0, 1);
      }

      if (this.suddenDeath) {
        this.suddenDeathMeteorTimer -= dt;
        if (this.suddenDeathMeteorTimer <= 0) {
          this.suddenDeathMeteorTimer = 2.6 + Math.random() * 1.4;
          const tx = 44 + Math.random() * (WORLD_WIDTH - 88);
          this.spells.meteors.push({
            ownerId: 'sudden_death',
            targetX: tx,
            delay: 0.45,
            x: clamp(tx + (Math.random() - 0.5) * 80, 16, WORLD_WIDTH - 16),
            y: -18,
            vx: (Math.random() - 0.5) * 40,
            vy: 235,
            launched: false,
            alive: true,
          });
        }
      }
    } else {
      // Keep title demo refreshing continuously if <= 1 bot survives
      const demoAlive = this.wizards.filter((w) => w.alive).length;
      if (demoAlive <= 1 || this.elapsedMatchTime > 38) {
        this.startTitleDemo(this.mapId);
        return;
      }
    }

    // Parachuting Arcane Loot Crates
    this.crateSpawnTimer -= dt;
    if (this.crateSpawnTimer <= 0 && this.crates.length < 3) {
      this.spawnLootCrate();
      this.crateSpawnTimer = this.suddenDeath ? 4.0 : 6.2;
    }

    const spellCb = {
      nowTime: this.elapsedMatchTime,
      onExplosion: (
        cx: number,
        cy: number,
        radius: number,
        damage: number,
        knockback: number,
        ownerId: string | null,
        igniteWood: boolean,
        colorHex: string
      ) => this.handleExplosion(cx, cy, radius, damage, knockback, ownerId, igniteWood, colorHex),
      onWizardDamaged: (
        victim: Wizard,
        attackerId: string | null,
        damage: number,
        kx: number,
        ky: number
      ) => this.damageWizard(victim, attackerId, damage, kx, ky),
      onParrySuccess: (parrier: Wizard) => {
        const st = this.statsMap.get(parrier.id);
        if (st) st.parries++;
      },
      onSwapSuccess: (caster: Wizard, victim: Wizard) => {
        const st = this.statsMap.get(caster.id);
        if (st) st.swapsAndMulti++;
        if (victim.controlType === 'bot') {
          this.bots.queueEmote(victim.id, 'confused');
        }
      },
      onTntHit: (barrel: TntBarrel, attackerId: string | null, kx: number, ky: number, ignite: boolean) => {
        barrel.vx += kx;
        barrel.vy += ky;
        barrel.angVel += (Math.random() - 0.5) * 14;
        if (attackerId) barrel.lastTouchedBy = attackerId;
        if (ignite && barrel.fuse <= 0) {
          barrel.fuse = 0.55;
        }
      },
    };

    // Update every Wizard
    for (let i = 0; i < this.wizards.length; i++) {
      const w = this.wizards[i];
      let input: WizardInput;
      if (w.controlType === 'p1' && this.screen === 'playing') {
        input = this.readPlayer1Input(w);
        if (this.net.status === 'connected') {
          this.net.sendInput(w.id, input);
        }
      } else if (w.controlType === 'p2' && this.screen === 'playing') {
        input = this.readPlayer2Input(w);
      } else {
        input = this.bots.computeInput(
          w,
          dt,
          this.wizards,
          this.crates,
          this.spells.projectiles,
          this.barrels,
          this.terrain
        );
      }

      w.update(dt, input, this.terrain, this.vfx, this.sound);

      if (w.alive && (input.fireJustPressed || (input.fireHeld && w.getActiveSpell() === 'arcane_bolt'))) {
        this.spells.castSpell(w, this.wizards, this.barrels, this.terrain, this.vfx, this.sound, spellCb);
      }

      // Check hazard pit plunge (Acid / Lava)
      if (w.alive && w.y + 4 >= this.terrain.getSurfaceLiquidY(w.x)) {
        this.terrain.splashLiquid(w.x, clamp(Math.abs(w.vy) * 0.28 + 18, 18, 52));
        this.sound.playAcidSplash();
        const splashCol = this.terrain.hazardType === 'acid' ? '#76ff03' : '#ff6d00';
        this.vfx.spawnBurst(w.x, w.y, 18, [splashCol, '#ffffff', w.palette.primary], 35, 130, 0.2, 0.55, 160, 2, true);
        const killerId =
          w.lastDamagedBy && this.elapsedMatchTime - w.lastDamagedTime < 5.5
            ? w.lastDamagedBy
            : null;
        this.killWizard(w, killerId, true);
      }
    }

    // Clear single-frame edge inputs after processing human players
    this.keysJustPressed.clear();
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.wheelSwitched = false;
    this.p1EmoteQueue = null;

    // Update spells
    this.spells.update(dt, this.wizards, this.barrels, this.terrain, this.vfx, this.sound, spellCb);

    // Update TNT Barrels
    this.updateBarrels(dt);

    // Update Parachuting Spell Loot Crates
    this.updateLootCrates(dt);

    // Update Dropped Hats physics
    this.updateDroppedHats(dt);

    // Update Terrain (liquid waves, wood fire propagation, swaying grass)
    const fireEvents = this.terrain.update(
      dt,
      this.suddenDeath,
      this.wizards.filter((w) => w.alive).map((w) => ({ x: w.x, y: w.y, vx: w.vx }))
    );
    for (let i = 0; i < fireEvents.length; i++) {
      const fe = fireEvents[i];
      if (fe.kind === 'fire') {
        this.vfx.spawnParticle(fe.x, fe.y - 1, (Math.random() - 0.5) * 14, -22 - Math.random() * 20, Math.random() < 0.5 ? '#ff6d00' : '#ffea00', 0.25, 1.5, -20, 0.95, true);
      } else if (fe.kind === 'smoke') {
        this.vfx.spawnParticle(fe.x, fe.y - 2, (Math.random() - 0.5) * 10, -18 - Math.random() * 14, '#475569', 0.48, 2, -10, 0.97, false);
      } else {
        this.vfx.spawnParticle(fe.x, fe.y, (Math.random() - 0.5) * 28, -32 - Math.random() * 20, '#ffab00', 0.4, 1, 90, 0.96, true);
      }
    }

    // Update VFX particles & camera
    this.vfx.updateParticles(dt, this.terrain);
    this.vfx.updateCamera(
      dt,
      this.wizards.filter((w) => w.alive),
      this.screen === 'playing'
    );

    // Check round end condition (<= 1 alive or timer expired)
    if (this.screen === 'playing') {
      const alive = this.wizards.filter((w) => w.alive);
      if (this.roundEndingDelay < 0 && (alive.length <= 1 || this.timeRemaining <= 0)) {
        this.roundEndingDelay = 1.25;
        if (alive.length === 1) {
          this.showBanner(`${alive[0].name.toUpperCase()} WINS!`, alive[0].palette.highlight, 1.8);
          this.sound.playRoundWin();
          if (alive[0].controlType === 'bot') {
            alive[0].triggerEmote('coffee', this.sound);
          }
        } else {
          this.showBanner('DRAW · CHAOS PREVAILS!', '#cbd5e1', 1.8);
        }
      } else if (this.roundEndingDelay >= 0) {
        this.roundEndingDelay -= dt;
        if (this.roundEndingDelay <= 0) {
          this.finishRound();
        }
      }
    }
  }

  private damageWizard(
    victim: Wizard,
    attackerId: string | null,
    damage: number,
    kx: number,
    ky: number
  ): void {
    const res = victim.takeDamage(
      damage,
      attackerId,
      kx,
      ky,
      this.elapsedMatchTime,
      this.terrain,
      this.vfx,
      this.sound
    );

    const vStat = this.statsMap.get(victim.id);
    if (attackerId === victim.id && vStat) {
      vStat.selfDamage += damage;
    } else if (attackerId) {
      const aStat = this.statsMap.get(attackerId);
      if (aStat) aStat.damageDealt += damage;
    }

    if (res.killed) {
      if (res.droppedHat) this.droppedHats.push(res.droppedHat);
      this.recordKill(victim, attackerId, false);
    }
  }

  private killWizard(victim: Wizard, attackerId: string | null, isPitDeath: boolean): void {
    const hat = victim.kill(this.vfx, this.sound, this.terrain);
    if (hat) this.droppedHats.push(hat);
    this.spells.releaseGrapple(victim.id);
    this.recordKill(victim, attackerId, isPitDeath);
  }

  private recordKill(victim: Wizard, attackerId: string | null, isPitDeath: boolean): void {
    const vStat = this.statsMap.get(victim.id);
    if (vStat) {
      vStat.deaths++;
      if (isPitDeath) vStat.pitDeaths++;
      if (!attackerId || attackerId === victim.id) {
        vStat.suicides++;
      }
    }

    const attacker = attackerId ? this.wizards.find((w) => w.id === attackerId) : null;
    if (attacker && attacker.id !== victim.id) {
      const aStat = this.statsMap.get(attacker.id);
      if (aStat) aStat.kills++;
      if (attacker.controlType === 'bot' && attacker.alive) {
        this.bots.queueEmote(attacker.id, isPitDeath ? 'laugh' : 'skull');
      }
      this.pushKillFeed(
        `${attacker.name} ${isPitDeath ? 'dunked' : 'hexed'} ${victim.name}`,
        attacker.palette.highlight
      );
    } else {
      this.pushKillFeed(
        `${victim.name} ${isPitDeath ? 'melted in the pit' : 'self-destructed'}`,
        '#ff8a80'
      );
    }
  }

  private pushKillFeed(text: string, color: string): void {
    this.killFeed.unshift({ id: this.feedCounter++, text, color, ttl: 4.2 });
    if (this.killFeed.length > 4) this.killFeed.pop();
  }

  private handleExplosion(
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    knockback: number,
    ownerId: string | null,
    igniteWood: boolean,
    colorHex: string
  ): void {
    const carve = this.terrain.carveExplosion(cx, cy, radius, {
      igniteWood,
      meltIce: igniteWood,
      charRingWidth: 4,
      maxDebris: 24,
    });

    if (ownerId) {
      const st = this.statsMap.get(ownerId);
      if (st) st.terrainDestroyed += carve.destroyedCount;
    }

    // Spawn bouncing pixel debris chunks!
    for (let i = 0; i < carve.debris.length; i++) {
      const d = carve.debris[i];
      const ang = Math.atan2(d.y - cy, d.x - cx) + (Math.random() - 0.5) * 0.7;
      const spd = 65 + Math.random() * 145;
      this.vfx.spawnDebris(
        d.x,
        d.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 45,
        d.r,
        d.g,
        d.b,
        Math.random() < 0.4 ? 3 : 2
      );
    }

    // Visual blast particles, ring, shake, sound
    this.vfx.spawnBurst(cx, cy, 22, [colorHex, '#ffea00', '#ffffff', '#ff3d00'], 35, 165, 0.16, 0.48, 95, 2.2, true);
    this.vfx.spawnBurst(cx, cy, 10, ['#475569', '#334155'], 15, 65, 0.35, 0.72, -18, 2.6, false);
    this.vfx.spawnRing(cx, cy, radius + 12, colorHex, 0.28);
    this.vfx.addShake(clamp(radius / 55, 0.22, 0.68), 0, -0.35);
    this.sound.playExplosion(clamp(radius / 24, 0.7, 1.5));

    // Radial damage + knockback on Wizards (track multi-kills for Chaos Architect!)
    let killsFromBlast = 0;
    const blastRadius = radius + 22;
    for (let i = 0; i < this.wizards.length; i++) {
      const w = this.wizards[i];
      if (!w.alive) continue;
      const dx = w.x - cx;
      const dy = w.y - cy;
      const d = Math.hypot(dx, dy);
      w.applyCapeBlast(cx, cy, radius * 8);
      if (d < blastRadius) {
        const falloff = clamp(1 - d / blastRadius, 0.2, 1);
        const dir = normalize(dx, dy - 6);
        const dmg = Math.round(damage * falloff);
        const wasAlive = w.alive;
        this.damageWizard(
          w,
          ownerId === 'sudden_death' ? null : ownerId,
          dmg,
          dir.x * knockback * falloff,
          dir.y * knockback * falloff - 75 * falloff
        );
        if (wasAlive && !w.alive && w.id !== ownerId) killsFromBlast++;
      }
    }
    if (killsFromBlast >= 2 && ownerId) {
      const st = this.statsMap.get(ownerId);
      if (st) st.swapsAndMulti += killsFromBlast;
      this.vfx.spawnCallout(cx, cy - 16, 'MULTI-HEX!', '#ffd54f');
    }

    // Chain-detonate nearby TNT barrels!
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      if (!b.alive) continue;
      const dx = b.x - cx;
      const dy = b.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < blastRadius + 8 && d > 0.5) {
        const dir = normalize(dx, dy);
        b.vx += dir.x * 160;
        b.vy += dir.y * 130 - 65;
        if (ownerId && ownerId !== 'sudden_death') b.lastTouchedBy = ownerId;
        if (b.fuse <= 0) b.fuse = 0.22 + Math.random() * 0.16;
      }
    }
  }

  private updateBarrels(dt: number): void {
    for (let i = this.barrels.length - 1; i >= 0; i--) {
      const b = this.barrels[i];
      if (!b.alive) {
        this.barrels.splice(i, 1);
        continue;
      }

      b.vy += 380 * dt;
      const nx = b.x + b.vx * dt;
      const ny = b.y + b.vy * dt;

      if (this.terrain.isSolid(nx + Math.sign(b.vx || 1) * b.radius, b.y)) {
        b.vx *= -0.5;
      } else {
        b.x = clamp(nx, 12, WORLD_WIDTH - 12);
      }

      if (this.terrain.isSolid(b.x, ny + b.radius)) {
        if (Math.abs(b.vy) > 65) {
          b.vy *= -0.35;
          b.vx *= 0.72;
        } else {
          b.vy = 0;
          b.vx *= Math.pow(0.08, dt);
          b.angVel *= Math.pow(0.05, dt);
        }
      } else {
        b.y = ny;
      }

      b.angle += b.angVel * dt;

      // Sizzling fuse sparks!
      if (b.fuse > 0) {
        b.fuse -= dt;
        if (Math.random() < 0.7) {
          this.vfx.spawnParticle(b.x, b.y - 6, (Math.random() - 0.5) * 40, -45, '#ffea00', 0.18, 1.5, 90, 0.95, true);
        }
        if (b.fuse <= 0) {
          b.alive = false;
          this.vfx.triggerHitStop(0.045);
          this.handleExplosion(b.x, b.y, 34, 48, 260, b.lastTouchedBy, true, '#ff3d00');
          continue;
        }
      }

      // Liquid pit detonates TNT dramatically!
      if (b.y >= this.terrain.getSurfaceLiquidY(b.x)) {
        b.alive = false;
        this.terrain.splashLiquid(b.x, 38);
        this.handleExplosion(b.x, b.y - 4, 30, 38, 220, b.lastTouchedBy, true, '#ff6d00');
      }
    }
  }

  private spawnLootCrate(): void {
    // 10% chance for Rare Gold Meteor Strike, otherwise uniform among other 8 spells
    let spellId: SpellId;
    if (Math.random() < 0.1) {
      spellId = 'meteor_apocalypse';
    } else {
      const regular = PICKUP_SPELLS.filter((s) => s !== 'meteor_apocalypse');
      spellId = regular[Math.floor(Math.random() * regular.length)];
    }
    const x = 48 + Math.random() * (WORLD_WIDTH - 96);
    this.crates.push({
      id: this.nextPropId++,
      x,
      y: -8,
      vy: 26,
      spellId,
      parachuteOpen: true,
      grounded: false,
      bobPhase: Math.random() * Math.PI * 2,
      life: 24,
      alive: true,
    });
  }

  private updateLootCrates(dt: number): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (!c.alive) {
        this.crates.splice(i, 1);
        continue;
      }
      c.life -= dt;
      c.bobPhase += dt * 4;
      if (c.life <= 0) {
        this.crates.splice(i, 1);
        continue;
      }

      if (!this.terrain.isSolid(c.x, c.y + 5)) {
        c.grounded = false;
        c.vy = c.parachuteOpen ? 26 : Math.min(200, c.vy + 260 * dt);
        c.y += c.vy * dt;
        if (c.parachuteOpen) {
          c.x = clamp(c.x + Math.sin(c.bobPhase * 0.7) * 14 * dt, 18, WORLD_WIDTH - 18);
        }
      } else {
        c.grounded = true;
        c.parachuteOpen = false;
        c.vy = 0;
      }

      if (c.y >= this.terrain.getSurfaceLiquidY(c.x)) {
        this.terrain.splashLiquid(c.x, 12);
        this.crates.splice(i, 1);
        continue;
      }

      // Wizard pickup check
      for (let wIdx = 0; wIdx < this.wizards.length; wIdx++) {
        const w = this.wizards[wIdx];
        if (!w.alive) continue;
        if (Math.hypot(w.x - c.x, w.y - c.y) < 13) {
          const def = SPELL_DEFS[c.spellId];
          w.grantPickupSpell(c.spellId);
          this.sound.playPickup(Boolean(def.rare));
          this.vfx.spawnBurst(c.x, c.y, 14, [def.color, '#ffffff', '#ffd54f'], 30, 100, 0.18, 0.42, 40, 1.8, true);
          this.vfx.spawnCallout(w.x, w.y - 16, def.name.toUpperCase() + '!', def.color);
          c.alive = false;
          this.crates.splice(i, 1);
          break;
        }
      }
    }
  }

  private updateDroppedHats(dt: number): void {
    for (let i = 0; i < this.droppedHats.length; i++) {
      const h = this.droppedHats[i];
      if (h.grounded) continue;
      h.vy += 380 * dt;
      const nx = h.x + h.vx * dt;
      const ny = h.y + h.vy * dt;
      if (this.terrain.isSolid(nx, h.y)) {
        h.vx *= -0.5;
      } else {
        h.x = clamp(nx, 10, WORLD_WIDTH - 10);
      }
      if (this.terrain.isSolid(h.x, ny + 2)) {
        if (Math.abs(h.vy) > 40) {
          h.vy *= -0.45;
          h.vx *= 0.65;
          h.angVel *= 0.7;
        } else {
          h.vy = 0;
          h.vx = 0;
          h.angVel = 0;
          h.grounded = true;
        }
      } else {
        h.y = ny;
      }
      h.angle += h.angVel * dt;
    }
  }

  private finishRound(): void {
    // Sync distance traveled into stats
    for (const w of this.wizards) {
      const st = this.statsMap.get(w.id);
      if (st) st.distanceTraveled += w.distanceTraveled;
    }

    const alive = this.wizards.filter((w) => w.alive);
    let winner: Wizard | null = null;
    if (alive.length === 1) {
      winner = alive[0];
    } else if (alive.length > 1) {
      winner = [...alive].sort((a, b) => b.hp - a.hp)[0];
    }

    if (winner) {
      const st = this.statsMap.get(winner.id);
      if (st) st.roundWins++;
    }

    const allStats = Array.from(this.statsMap.values());
    const standings = sortStandings(allStats);
    const awards = computeComedyAwards(allStats);
    const crownWinner = findMatchCrownWinner(allStats);

    const summary: RoundSummaryData = {
      roundNumber: this.roundNumber,
      winnerId: winner?.id ?? null,
      winnerName: winner?.name ?? 'No Survivor',
      winnerPaletteId: winner?.palette.id ?? 'cyan',
      isMatchOver: Boolean(crownWinner),
      matchWinnerName: crownWinner?.name ?? null,
      standings,
      awards,
    };

    if (this.net.status === 'connected') {
      this.net.send({ type: 'ROUND_END', winnerId: summary.winnerId, roundNumber: this.roundNumber });
    }

    this.setScreen(crownWinner ? 'match_over' : 'round_summary');
    this.callbacks.onRoundSummary(summary);
  }

  private readPlayer1Input(w: Wizard): WizardInput {
    const left = this.keysHeld.has('KeyA') || (this.mode !== 'local2p' && this.keysHeld.has('ArrowLeft'));
    const right = this.keysHeld.has('KeyD') || (this.mode !== 'local2p' && this.keysHeld.has('ArrowRight'));
    const up = this.keysHeld.has('KeyW') || (this.mode !== 'local2p' && this.keysHeld.has('ArrowUp'));
    const down = this.keysHeld.has('KeyS') || (this.mode !== 'local2p' && this.keysHeld.has('ArrowDown'));

    const moveX = (right ? 1 : 0) - (left ? 1 : 0);
    const jumpHeld =
      up || this.keysHeld.has('Space');
    const jumpJustPressed =
      this.keysJustPressed.has('KeyW') ||
      this.keysJustPressed.has('Space') ||
      (this.mode !== 'local2p' && this.keysJustPressed.has('ArrowUp'));

    let aimAngle = this.p1AimAngle;
    let aimX = w.x + Math.cos(aimAngle) * 40;
    let aimY = w.y + Math.sin(aimAngle) * 40;

    if (this.mode === 'local2p') {
      // Keyboard 8-way aim for shared-keyboard 2P mode!
      const ay = (down ? 1 : 0) - (up ? 1 : 0);
      if (moveX !== 0 || ay !== 0) {
        aimAngle = Math.atan2(ay * 0.75, moveX !== 0 ? moveX : w.facing);
        this.p1AimAngle = aimAngle;
      }
      aimX = w.x + Math.cos(aimAngle) * 45;
      aimY = w.y + Math.sin(aimAngle) * 45;
    } else {
      const worldPt = this.screenToWorld(this.mouseClientX, this.mouseClientY);
      aimX = worldPt.x;
      aimY = worldPt.y;
      aimAngle = Math.atan2(worldPt.y - (w.y - 2), worldPt.x - w.x);
      this.p1AimAngle = aimAngle;
    }

    const fireHeld =
      this.mode === 'local2p'
        ? this.keysHeld.has('KeyF')
        : this.mouseLeftHeld || this.keysHeld.has('KeyF');
    const fireJustPressed =
      this.mode === 'local2p'
        ? this.keysJustPressed.has('KeyF')
        : this.mouseLeftJustPressed || this.keysJustPressed.has('KeyF');

    const switchSpellJustPressed =
      this.keysJustPressed.has('KeyQ') ||
      this.keysJustPressed.has('KeyG') ||
      this.wheelSwitched;

    const dashJustPressed =
      this.keysJustPressed.has('ShiftLeft') ||
      (this.mode !== 'local2p' && (this.keysJustPressed.has('ShiftRight') || this.mouseRightJustPressed));

    const dashDirY = (down ? 1 : 0) - (up ? 1 : 0);
    const dashDirX = moveX !== 0 || dashDirY !== 0 ? moveX : Math.cos(aimAngle);

    let emote = this.p1EmoteQueue;
    if (!emote) {
      if (this.keysJustPressed.has('Digit1')) emote = 'coffee';
      else if (this.keysJustPressed.has('Digit2')) emote = 'skull';
      else if (this.keysJustPressed.has('Digit3')) emote = 'confused';
      else if (this.keysJustPressed.has('Digit4')) emote = 'laugh';
    }

    return {
      moveX,
      jumpHeld,
      jumpJustPressed,
      aimAngle,
      aimX,
      aimY,
      fireHeld,
      fireJustPressed,
      dashJustPressed,
      dashDirX,
      dashDirY: moveX !== 0 || dashDirY !== 0 ? dashDirY : Math.sin(aimAngle),
      switchSpellJustPressed,
      emote,
    };
  }

  private readPlayer2Input(w: Wizard): WizardInput {
    const left = this.keysHeld.has('ArrowLeft');
    const right = this.keysHeld.has('ArrowRight');
    const up = this.keysHeld.has('ArrowUp');
    const down = this.keysHeld.has('ArrowDown');

    const moveX = (right ? 1 : 0) - (left ? 1 : 0);
    const ay = (down ? 1 : 0) - (up ? 1 : 0);
    if (moveX !== 0 || ay !== 0) {
      this.p2AimAngle = Math.atan2(ay * 0.75, moveX !== 0 ? moveX : w.facing);
    }

    return {
      moveX,
      jumpHeld: up,
      jumpJustPressed: this.keysJustPressed.has('ArrowUp'),
      aimAngle: this.p2AimAngle,
      aimX: w.x + Math.cos(this.p2AimAngle) * 45,
      aimY: w.y + Math.sin(this.p2AimAngle) * 45,
      fireHeld: this.keysHeld.has('KeyK'),
      fireJustPressed: this.keysJustPressed.has('KeyK'),
      dashJustPressed: this.keysJustPressed.has('ShiftRight') || this.keysJustPressed.has('Slash'),
      dashDirX: moveX !== 0 || ay !== 0 ? moveX : Math.cos(this.p2AimAngle),
      dashDirY: moveX !== 0 || ay !== 0 ? ay : Math.sin(this.p2AimAngle),
      switchSpellJustPressed: this.keysJustPressed.has('KeyL'),
      emote: null,
    };
  }

  private render(): void {
    const ctx = this.bufferCtx;
    ctx.imageSmoothingEnabled = false;

    // 1. Background parallax cavern
    this.vfx.renderBackground(ctx, this.mapId);

    // 2. Apply smart auto-zoom camera + directional trauma shake
    ctx.save();
    ctx.translate(WORLD_WIDTH * 0.5 + this.vfx.shakeOffsetX, WORLD_HEIGHT * 0.5 + this.vfx.shakeOffsetY);
    ctx.scale(this.vfx.camZoom, this.vfx.camZoom);
    ctx.translate(-this.vfx.camX, -this.vfx.camY);

    // 3. Destructible terrain, torches, burning wood, swaying grass
    this.terrain.renderTerrain(ctx);

    // 4. Dropped hats (persistent battle props)
    for (let i = 0; i < this.droppedHats.length; i++) {
      renderDroppedHat(ctx, this.droppedHats[i]);
    }

    // 5. TNT Barrels
    this.renderBarrels(ctx);

    // 6. Parachuting Arcane Loot Crates
    this.renderLootCrates(ctx);

    // 7. Procedural Wizards (cape, 2-bone IK feet, squash/stretch, spring hat, 360° staff)
    for (let i = 0; i < this.wizards.length; i++) {
      const w = this.wizards[i];
      w.render(ctx, this.screen === 'playing' && (w.controlType === 'p1' || w.controlType === 'p2'));
    }

    // 8. Active Spells (Grapple Verlet ropes, Black holes, Projectiles, Chain Lightning, Meteors)
    this.spells.render(ctx);

    // 9. Particles, Bouncing Debris Chunks, Shockwave Rings
    this.vfx.renderParticlesAndDebris(ctx);

    // 10. Bubbling 1D Spring-Wave Acid / Lava Liquid Pit
    this.terrain.renderLiquid(ctx);

    // 11. Real-Time 2D Dynamic Lighting & Raymarched Shadow Pass!
    const lights: DynamicLight[] = [];
    // Wall torches with flicker
    for (let i = 0; i < this.terrain.torches.length; i++) {
      const t = this.terrain.torches[i];
      const flick = 0.8 + Math.sin(this.vfx.bgTime * 15 + t.phase) * 0.14;
      lights.push({ x: t.x, y: t.y - 2, radius: 54 * flick, r: 255, g: 155, b: 65, intensity: 0.78, castShadows: true });
    }
    // Wizard staff lights
    for (let i = 0; i < this.wizards.length; i++) {
      const w = this.wizards[i];
      if (!w.alive) continue;
      const tip = w.getStaffTip();
      const rgb = hexToRgb(SPELL_DEFS[w.getActiveSpell()].color);
      lights.push({
        x: tip.x,
        y: tip.y,
        radius: 42,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
        intensity: 0.72,
        castShadows: w.controlType === 'p1' || w.controlType === 'p2',
      });
    }
    // Burning wood orange lights (capped for speed)
    let fireLightCount = 0;
    for (const idx of this.terrain.burningCells.keys()) {
      if (fireLightCount >= 5) break;
      if ((idx % 17) === 0) {
        const x = idx % WORLD_WIDTH;
        const y = (idx / WORLD_WIDTH) | 0;
        lights.push({ x, y, radius: 34, r: 255, g: 115, b: 30, intensity: 0.75 });
        fireLightCount++;
      }
    }
    // Crate beacon glows
    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      const rgb = hexToRgb(SPELL_DEFS[c.spellId].color);
      lights.push({ x: c.x, y: c.y, radius: 36, r: rgb[0], g: rgb[1], b: rgb[2], intensity: 0.78 });
    }
    this.spells.collectLights(lights);

    this.vfx.renderLighting(ctx, this.terrain, lights, this.suddenDeath);

    // 12. Crisp Floating Combat Callouts (above lighting so always readable!)
    this.vfx.renderCallouts(ctx);

    // 13. Pixel Aim Crosshair for 1P mouse aiming
    if (this.screen === 'playing' && this.mode !== 'local2p') {
      const p1 = this.wizards.find((w) => w.controlType === 'p1' && w.alive);
      if (p1) {
        const mp = this.screenToWorld(this.mouseClientX, this.mouseClientY);
        const cx = Math.round(mp.x);
        const cy = Math.round(mp.y);
        const col = SPELL_DEFS[p1.getActiveSpell()].color;
        ctx.fillStyle = '#090b14';
        ctx.fillRect(cx - 4, cy - 1, 9, 3);
        ctx.fillRect(cx - 1, cy - 4, 3, 9);
        ctx.fillStyle = col;
        ctx.fillRect(cx - 3, cy, 2, 1);
        ctx.fillRect(cx + 2, cy, 2, 1);
        ctx.fillRect(cx, cy - 3, 1, 2);
        ctx.fillRect(cx, cy + 2, 1, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx, cy, 1, 1);
      }
    }

    ctx.restore();

    // Sudden Death subtle red edge warning pulse
    if (this.suddenDeath && this.screen === 'playing') {
      const pulse = 0.08 + Math.sin(this.vfx.bgTime * 7) * 0.06;
      ctx.fillStyle = `rgba(255, 30, 30, ${pulse})`;
      ctx.fillRect(0, 0, WORLD_WIDTH, 4);
      ctx.fillRect(0, WORLD_HEIGHT - 4, WORLD_WIDTH, 4);
      ctx.fillRect(0, 0, 4, WORLD_HEIGHT);
      ctx.fillRect(WORLD_WIDTH - 4, 0, 4, WORLD_HEIGHT);
    }

    // Native 480x270 canvas is upscaled crisply by CSS image-rendering: pixelated
  }

  private renderBarrels(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      if (!b.alive) continue;
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(b.angle);
      const flash = b.fuse > 0 && Math.floor(b.fuse * 20) % 2 === 0;
      ctx.fillStyle = flash ? '#ffffff' : '#b71c1c';
      ctx.fillRect(-5, -5, 10, 10);
      ctx.fillStyle = flash ? '#ffea00' : '#ef5350';
      ctx.fillRect(-4, -4, 8, 8);
      // Dark metal bands
      ctx.fillStyle = '#263238';
      ctx.fillRect(-5, -3, 10, 1);
      ctx.fillRect(-5, 2, 10, 1);
      // Yellow TNT stripe
      ctx.fillStyle = '#ffd54f';
      ctx.fillRect(-3, -1, 6, 2);
      ctx.restore();
    }
  }

  private renderLootCrates(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      if (!c.alive) continue;
      const def = SPELL_DEFS[c.spellId];
      const cx = Math.round(c.x);
      const cy = Math.round(c.y + (c.grounded ? Math.sin(c.bobPhase) * 1.2 : 0));

      // Parachute canopy while drifting down
      if (c.parachuteOpen) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - 3, cy - 4);
        ctx.lineTo(cx - 7, cy - 11);
        ctx.moveTo(cx + 3, cy - 4);
        ctx.lineTo(cx + 7, cy - 11);
        ctx.stroke();

        ctx.fillStyle = def.rare ? '#ffd54f' : '#e2e8f0';
        ctx.fillRect(cx - 8, cy - 14, 16, 4);
        ctx.fillStyle = def.color;
        ctx.fillRect(cx - 6, cy - 15, 12, 2);
      }

      // Glowing Arcane Crate / Orb
      ctx.fillStyle = '#0c1020';
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
      ctx.fillStyle = def.rare ? '#f59e0b' : '#475569';
      ctx.fillRect(cx - 4, cy - 4, 8, 8);
      ctx.fillStyle = def.color;
      ctx.fillRect(cx - 3, cy - 3, 6, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 1, cy - 1, 2, 2);
    }
  }

  public emitHud(): void {
    const aliveCount = this.wizards.filter((w) => w.alive).length;
    const snapshot: HudSnapshot = {
      screen: this.screen,
      mode: this.mode,
      mapId: this.mapId,
      roundNumber: this.roundNumber,
      timeRemaining: this.timeRemaining,
      suddenDeath: this.suddenDeath,
      aliveCount,
      totalCount: this.wizards.length,
      players: this.wizards.map((w) => {
        const st = this.statsMap.get(w.id);
        return {
          id: w.id,
          name: w.name,
          controlType: w.controlType,
          palette: w.palette,
          hp: Math.round(w.hp),
          maxHp: w.maxHp,
          alive: w.alive,
          frozen: w.frozenTimer > 0,
          activeSlot: w.activeSlot,
          secondarySpell: w.secondarySpell,
          secondaryCharges: w.secondaryCharges,
          dashCooldownRatio: clamp(w.dashCooldown / w.dashCooldownMax, 0, 1),
          roundWins: st?.roundWins ?? 0,
          kills: st?.kills ?? 0,
        };
      }),
      killFeed: this.killFeed.map((k) => ({ id: k.id, text: k.text, color: k.color })),
      bannerText: this.bannerText,
      bannerColor: this.bannerColor,
    };
    this.callbacks.onHudUpdate(snapshot);
  }

  public screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.displayCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.5 };
    const bufX = ((clientX - rect.left) / rect.width) * WORLD_WIDTH;
    const bufY = ((clientY - rect.top) / rect.height) * WORLD_HEIGHT;

    // Invert camera transform
    const worldX = (bufX - WORLD_WIDTH * 0.5) / this.vfx.camZoom + this.vfx.camX;
    const worldY = (bufY - WORLD_HEIGHT * 0.5) / this.vfx.camZoom + this.vfx.camY;
    return { x: clamp(worldX, 0, WORLD_WIDTH), y: clamp(worldY, 0, WORLD_HEIGHT) };
  }

  private resizeDisplay = (): void => {
    this.drawRect = { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT, scale: 1 };
    this.displayCtx.imageSmoothingEnabled = false;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    if (!this.keysHeld.has(e.code)) {
      this.keysJustPressed.add(e.code);
    }
    this.keysHeld.add(e.code);
    this.sound.unlock();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.screen !== 'playing') return;
    if (e.target !== this.displayCanvas) return;
    this.sound.unlock();
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    if (e.button === 0) {
      this.mouseLeftHeld = true;
      this.mouseLeftJustPressed = true;
    } else if (e.button === 2) {
      this.mouseRightJustPressed = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
    }
  };

  private onWheel = (): void => {
    if (this.screen === 'playing') {
      this.wheelSwitched = true;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onBlurOrHide = (): void => {
    this.clearInputs();
  };

  private attachEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('blur', this.onBlurOrHide);
    document.addEventListener('visibilitychange', this.onBlurOrHide);
    this.displayCanvas.addEventListener('contextmenu', this.onContextMenu);

    if (typeof ResizeObserver !== 'undefined' && this.displayCanvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.resizeDisplay());
      this.resizeObserver.observe(this.displayCanvas.parentElement);
    } else {
      window.addEventListener('resize', this.resizeDisplay);
    }
  }

  private detachEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('blur', this.onBlurOrHide);
    document.removeEventListener('visibilitychange', this.onBlurOrHide);
    this.displayCanvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('resize', this.resizeDisplay);
    this.resizeObserver?.disconnect();
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
