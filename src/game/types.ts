export const WORLD_WIDTH = 480;
export const WORLD_HEIGHT = 270;
export const LIGHT_SCALE = 2; // 240 x 135 lighting buffer
export const LIGHT_WIDTH = WORLD_WIDTH / LIGHT_SCALE;
export const LIGHT_HEIGHT = WORLD_HEIGHT / LIGHT_SCALE;
export const FIXED_DT = 1 / 60;
export const ROUND_DURATION = 75;
export const SUDDEN_DEATH_TIME = 20;
export const MATCH_WIN_TARGET = 3;

export enum Material {
  EMPTY = 0,
  BEDROCK = 1,
  STONE = 2,
  DIRT_MOSS = 3,
  WOOD = 4,
  ICE = 5,
}

export type MapId = 'ruined_spire' | 'magma_foundry' | 'shattered_library';
export type HazardType = 'acid' | 'lava';
export type GameMode = 'solo' | 'local2p' | 'lan';
export type GameScreen = 'title' | 'lobby' | 'playing' | 'paused' | 'round_summary' | 'match_over';
export type HatStyle = 'pointy' | 'crown' | 'mushroom' | 'cyber';
export type EmoteType = 'coffee' | 'skull' | 'confused' | 'laugh';

export type SpellId =
  | 'arcane_bolt'
  | 'fireball'
  | 'grapple'
  | 'black_hole'
  | 'gale_cannon'
  | 'chain_lightning'
  | 'frost_ray'
  | 'sawblade'
  | 'blink_swap'
  | 'meteor_apocalypse';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PaletteColor {
  id: string;
  name: string;
  primary: string;
  shadow: string;
  highlight: string;
  trim: string;
  eye: string;
}

export const WIZARD_PALETTES: PaletteColor[] = [
  {
    id: 'crimson',
    name: 'Crimson',
    primary: '#e53935',
    shadow: '#8e1518',
    highlight: '#ff7961',
    trim: '#ffd54f',
    eye: '#fff59d',
  },
  {
    id: 'cyan',
    name: 'Electric Cyan',
    primary: '#00d4ff',
    shadow: '#00678a',
    highlight: '#8cf2ff',
    trim: '#ffffff',
    eye: '#ffffff',
  },
  {
    id: 'gold',
    name: 'Royal Gold',
    primary: '#f5b014',
    shadow: '#8f5800',
    highlight: '#ffe066',
    trim: '#ff5252',
    eye: '#ffffff',
  },
  {
    id: 'violet',
    name: 'Arcane Violet',
    primary: '#9c4dff',
    shadow: '#4a148c',
    highlight: '#d1a3ff',
    trim: '#69f0ae',
    eye: '#b9f6ca',
  },
  {
    id: 'emerald',
    name: 'Neon Emerald',
    primary: '#16d66d',
    shadow: '#086b35',
    highlight: '#82ffb8',
    trim: '#ffeb3b',
    eye: '#ffff8d',
  },
  {
    id: 'magenta',
    name: 'Hot Magenta',
    primary: '#ff2a9d',
    shadow: '#8c0a51',
    highlight: '#ff8cc9',
    trim: '#40e0ff',
    eye: '#e0f7fa',
  },
  {
    id: 'amber',
    name: 'Ember Orange',
    primary: '#ff6d1f',
    shadow: '#942e00',
    highlight: '#ffb07c',
    trim: '#fff176',
    eye: '#ffffff',
  },
  {
    id: 'frost',
    name: 'Glacier White',
    primary: '#d8e8ff',
    shadow: '#5d7499',
    highlight: '#ffffff',
    trim: '#38bdf8',
    eye: '#38bdf8',
  },
];

export interface SpellDefinition {
  id: SpellId;
  name: string;
  shortName: string;
  role: string;
  description: string;
  charges: number; // -1 for infinite
  cooldown: number; // seconds
  color: string;
  glowColor: string;
  rare?: boolean;
  recoil: number;
}

export const SPELL_DEFS: Record<SpellId, SpellDefinition> = {
  arcane_bolt: {
    id: 'arcane_bolt',
    name: 'Arcane Bolt',
    shortName: 'BOLT',
    role: 'Rapid Starter',
    description: 'Infinite crisp magic dart with quick fire rate and light knockback.',
    charges: -1,
    cooldown: 0.24,
    color: '#63e6ff',
    glowColor: '#00b8ff',
    recoil: 26,
  },
  fireball: {
    id: 'fireball',
    name: 'Fireball Mortar',
    shortName: 'FIRE',
    role: 'Crater & Burn',
    description: 'Heavy arcing fireball that blasts huge craters, ignites wood bridges, and sends rivals flying.',
    charges: 4,
    cooldown: 0.55,
    color: '#ff6d1f',
    glowColor: '#ff3d00',
    recoil: 78,
  },
  grapple: {
    id: 'grapple',
    name: 'Spider-Hook',
    shortName: 'HOOK',
    role: 'Swing & Yank',
    description: 'Fires a physics Verlet rope to swing off stone or yank rival wizards straight into hazard pits.',
    charges: 5,
    cooldown: 0.35,
    color: '#e2e8f0',
    glowColor: '#38bdf8',
    recoil: 22,
  },
  black_hole: {
    id: 'black_hole',
    name: 'Black Hole',
    shortName: 'VOID',
    role: 'Gravity Well',
    description: 'Floating void orb pulls wizards, TNT barrels, debris, and projectiles inward before detonating.',
    charges: 2,
    cooldown: 0.9,
    color: '#b366ff',
    glowColor: '#7c00ff',
    recoil: 50,
  },
  gale_cannon: {
    id: 'gale_cannon',
    name: 'Gale Cannon',
    shortName: 'GALE',
    role: 'Blast & Reflect',
    description: 'Massive wind cone that reflects incoming spells and launches wizards & TNT across the arena.',
    charges: 4,
    cooldown: 0.48,
    color: '#b2f5ea',
    glowColor: '#2dd4bf',
    recoil: 110,
  },
  chain_lightning: {
    id: 'chain_lightning',
    name: 'Chain Lightning',
    shortName: 'ZAP',
    role: 'Instant Chain',
    description: 'Instant jagged electric bolt that snaps and chains across up to 3 nearby foes with brief stun.',
    charges: 3,
    cooldown: 0.62,
    color: '#e0f7ff',
    glowColor: '#38bdf8',
    recoil: 45,
  },
  frost_ray: {
    id: 'frost_ray',
    name: 'Frost Ray',
    shortName: 'FROST',
    role: 'Freeze & Bridge',
    description: 'Freezes wizards into sliding ice blocks for 2.2s, or sculpts solid ice bridges in open air.',
    charges: 4,
    cooldown: 0.5,
    color: '#9ee8ff',
    glowColor: '#38bdf8',
    recoil: 35,
  },
  sawblade: {
    id: 'sawblade',
    name: 'Ricochet Saw',
    shortName: 'SAW',
    role: 'Slicing Bounce',
    description: 'Spinning disc slices through wood, bounces 5x off stone, and can hit its own caster after bounce 1.',
    charges: 3,
    cooldown: 0.52,
    color: '#fde047',
    glowColor: '#f59e0b',
    recoil: 52,
  },
  blink_swap: {
    id: 'blink_swap',
    name: 'Blink-Swap',
    shortName: 'SWAP',
    role: 'Teleport / Swap',
    description: 'Teleports to impact on terrain, or instantly swaps positions with any rival wizard it hits!',
    charges: 3,
    cooldown: 0.58,
    color: '#ff66cc',
    glowColor: '#ec4899',
    recoil: 30,
  },
  meteor_apocalypse: {
    id: 'meteor_apocalypse',
    name: 'Meteor Strike',
    shortName: 'METEOR',
    role: 'Rare Cataclysm',
    description: 'Rare golden spell! Calls down 3 screaming sky meteors that obliterate everything below.',
    charges: 1,
    cooldown: 1.0,
    color: '#ffd54f',
    glowColor: '#ff9100',
    rare: true,
    recoil: 65,
  },
};

export const PICKUP_SPELLS: SpellId[] = [
  'fireball',
  'grapple',
  'black_hole',
  'gale_cannon',
  'chain_lightning',
  'frost_ray',
  'sawblade',
  'blink_swap',
  'meteor_apocalypse',
];

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  hazard: HazardType;
  ambientLight: string;
  bgSkyTop: string;
  bgSkyBottom: string;
  accentColor: string;
}

export const MAP_DEFS: Record<MapId, MapDefinition> = {
  ruined_spire: {
    id: 'ruined_spire',
    name: 'The Ruined Spire',
    subtitle: 'Mossy towers, wooden bridges, bubbling acid pit',
    hazard: 'acid',
    ambientLight: 'rgba(8, 12, 24, 0.62)',
    bgSkyTop: '#080b16',
    bgSkyBottom: '#151c33',
    accentColor: '#39ff14',
  },
  magma_foundry: {
    id: 'magma_foundry',
    name: 'Magma Foundry',
    subtitle: 'Basalt cliffs, ice walkways, TNT crates, molten lava',
    hazard: 'lava',
    ambientLight: 'rgba(18, 9, 12, 0.58)',
    bgSkyTop: '#14080e',
    bgSkyBottom: '#2b1318',
    accentColor: '#ff5722',
  },
  shattered_library: {
    id: 'shattered_library',
    name: 'The Shattered Library',
    subtitle: '4 stacked destructible floors over an arcane acid abyss',
    hazard: 'acid',
    ambientLight: 'rgba(11, 10, 24, 0.64)',
    bgSkyTop: '#0c0a1a',
    bgSkyBottom: '#1b1736',
    accentColor: '#a855f7',
  },
};

export interface PlayerConfig {
  id: string;
  name: string;
  paletteId: string;
  hatStyle: HatStyle;
  controlType: 'p1' | 'p2' | 'bot' | 'remote';
}

export interface PlayerRoundStats {
  id: string;
  name: string;
  paletteId: string;
  kills: number;
  deaths: number;
  selfDamage: number;
  suicides: number;
  pitDeaths: number;
  terrainDestroyed: number;
  parries: number;
  distanceTraveled: number;
  swapsAndMulti: number;
  damageDealt: number;
  roundWins: number;
}

export interface ComedyAward {
  title: string;
  subtitle: string;
  winnerId: string;
  winnerName: string;
  paletteId: string;
  statText: string;
}

export interface HudWizardState {
  id: string;
  name: string;
  controlType: 'p1' | 'p2' | 'bot' | 'remote';
  palette: PaletteColor;
  hp: number;
  maxHp: number;
  alive: boolean;
  frozen: boolean;
  activeSlot: 0 | 1;
  secondarySpell: SpellId | null;
  secondaryCharges: number;
  dashCooldownRatio: number; // 0 = ready, 1 = full cd
  roundWins: number;
  kills: number;
}

export interface HudSnapshot {
  screen: GameScreen;
  mode: GameMode;
  mapId: MapId;
  roundNumber: number;
  timeRemaining: number;
  suddenDeath: boolean;
  aliveCount: number;
  totalCount: number;
  players: HudWizardState[];
  killFeed: Array<{ id: number; text: string; color: string }>;
  bannerText: string | null;
  bannerColor: string;
}

export interface RoundSummaryData {
  roundNumber: number;
  winnerId: string | null;
  winnerName: string;
  winnerPaletteId: string;
  isMatchOver: boolean;
  matchWinnerName: string | null;
  standings: PlayerRoundStats[];
  awards: ComedyAward[];
}

export interface AudioSettings {
  muted: boolean;
  sfxVolume: number;
  musicEnabled: boolean;
  crtEnabled: boolean;
}

// Network Protocol Types for LAN WebSocket Multiplayer
export type NetPacket =
  | { type: 'JOIN'; player: PlayerConfig; roomCode?: string }
  | { type: 'LOBBY_UPDATE'; players: PlayerConfig[]; mapId: MapId; hostId: string }
  | { type: 'INPUT'; playerId: string; tick: number; input: WizardInput }
  | { type: 'STATE_SNAPSHOT'; tick: number; timeRemaining: number; wizards: Array<{ id: string; x: number; y: number; vx: number; vy: number; hp: number; alive: boolean; aimAngle: number }> }
  | { type: 'EMOTE'; playerId: string; emote: EmoteType }
  | { type: 'ROUND_END'; winnerId: string | null; roundNumber: number };

export interface WizardInput {
  moveX: number; // -1, 0, 1
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  aimAngle: number;
  aimX: number;
  aimY: number;
  fireHeld: boolean;
  fireJustPressed: boolean;
  dashJustPressed: boolean;
  dashDirX: number;
  dashDirY: number;
  switchSpellJustPressed: boolean;
  emote: EmoteType | null;
}

export interface TntBarrel {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angVel: number;
  radius: number;
  hp: number;
  fuse: number; // >0 means sizzling about to blow
  alive: boolean;
  lastTouchedBy: string | null;
}

export interface LootCrate {
  id: number;
  x: number;
  y: number;
  vy: number;
  spellId: SpellId;
  parachuteOpen: boolean;
  grounded: boolean;
  bobPhase: number;
  life: number;
  alive: boolean;
}

export interface DroppedHat {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angVel: number;
  palette: PaletteColor;
  hatStyle: HatStyle;
  grounded: boolean;
}
