import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createVerletChain,
  raycastGrid,
  solveTwoBoneIK,
  stepVerletChain,
  valueNoise2D,
} from './math';
import { DestructibleTerrain } from './terrain/DestructibleTerrain';
import { Material, PlayerRoundStats, WORLD_HEIGHT, WORLD_WIDTH } from './types';
import { computeComedyAwards, findMatchCrownWinner, sortStandings } from './awards';

test('2-bone IK solver reaches valid target without NaN and respects bone lengths', () => {
  const res = solveTwoBoneIK(10, 10, 14, 15, 4, 4, 1);
  assert.ok(Number.isFinite(res.joint.x) && Number.isFinite(res.joint.y));
  assert.ok(Number.isFinite(res.end.x) && Number.isFinite(res.end.y));
  const len1 = Math.hypot(res.joint.x - 10, res.joint.y - 10);
  const len2 = Math.hypot(res.end.x - res.joint.x, res.end.y - res.joint.y);
  assert.ok(Math.abs(len1 - 4) < 0.05, `expected len1 ~4, got ${len1}`);
  assert.ok(Math.abs(len2 - 4) < 0.05, `expected len2 ~4, got ${len2}`);
});

test('Verlet rope maintains segment constraints under gravity', () => {
  const chain = createVerletChain(7, 50, 50, 3);
  for (let i = 0; i < 30; i++) {
    stepVerletChain(chain, 3, 25, 240, 0.94, 1 / 60, 5, 50, 50);
  }
  assert.equal(chain[0].x, 50);
  assert.equal(chain[0].y, 50);
  for (let i = 0; i < chain.length - 1; i++) {
    const d = Math.hypot(chain[i + 1].x - chain[i].x, chain[i + 1].y - chain[i].y);
    assert.ok(Math.abs(d - 3) < 0.25, `segment ${i} stretched to ${d}`);
  }
});

test('Value noise is deterministic for identical coordinates and seed', () => {
  const a = valueNoise2D(12.34, 56.78, 42);
  const b = valueNoise2D(12.34, 56.78, 42);
  assert.equal(a, b);
  assert.ok(a >= 0 && a <= 1);
});

test('All 3 procedural maps generate solid walkable terrain and safe spawn points above liquid', () => {
  const terrain = new DestructibleTerrain();
  for (const mapId of ['ruined_spire', 'magma_foundry', 'shattered_library'] as const) {
    terrain.generate(mapId, 123);
    assert.ok(terrain.spawnPoints.length >= 6, `${mapId} should provide >= 6 spawn points`);
    for (const sp of terrain.spawnPoints) {
      assert.ok(sp.x > 8 && sp.x < WORLD_WIDTH - 8);
      assert.ok(sp.y < terrain.liquidY - 12);
      // Spawn location itself must not be buried in solid stone
      assert.equal(terrain.isSolid(sp.x, sp.y), false, `${mapId} spawn (${sp.x},${sp.y}) is inside terrain`);
      // Solid floor must exist beneath spawn above liquid
      const ray = raycastGrid(sp.x, sp.y, 0, 1, 90, (x, y) => terrain.isSolid(x, y), 1);
      assert.equal(ray.hit, true, `${mapId} spawn (${sp.x},${sp.y}) has no floor below`);
      assert.ok(ray.y < terrain.liquidY, `${mapId} floor below spawn is underwater`);
    }
  }
});

test('Explosion carving destroys stone/wood, preserves bedrock, chars edges, and ignites wood', () => {
  const terrain = new DestructibleTerrain();
  terrain.generate('ruined_spire', 77);

  // Carve wooden bridge center (around x=160, y=195)
  const woodRes = terrain.carveExplosion(158, 192, 16, { igniteWood: true });
  assert.ok(woodRes.destroyedCount > 0, 'Expected pixels carved on wooden bridge');
  assert.ok(terrain.burningCells.size > 0, 'Expected exposed wood to ignite');

  // Attempt carving bedrock left wall (x=2, y=100) — bedrock must stay intact!
  terrain.carveExplosion(2, 100, 8, { igniteWood: false });
  assert.equal(terrain.getMaterial(2, 100), Material.BEDROCK);

  // Verify Ice Bridge sculpting creates solid ICE pixels
  const placed = terrain.buildIceBridge(180, 130, 210, 130, 5);
  assert.ok(placed > 40, 'Expected ice bridge to place solid ice pixels');
  assert.equal(terrain.getMaterial(195, 130), Material.ICE);
});

test('1D spring-column liquid waves propagate impulse and Sudden Death raises hazard level', () => {
  const terrain = new DestructibleTerrain();
  terrain.generate('magma_foundry', 55);
  const startLiquidY = terrain.liquidY;
  terrain.splashLiquid(240, 45);
  terrain.update(1 / 60, true, []);
  terrain.update(0.5, true, []);
  const anyWave = Array.from(terrain.waveHeights).some((h) => Math.abs(h) > 0.5);
  assert.equal(anyWave, true, 'Expected wave height displacement after splash');
  assert.ok(terrain.liquidY < startLiquidY, 'Expected Sudden Death to raise liquid level');
  assert.ok(terrain.liquidY > 0 && terrain.liquidY < WORLD_HEIGHT);
});

test('Comedy Awards & Match Crown accurately reward tracked stats', () => {
  const stats: PlayerRoundStats[] = [
    {
      id: 'p1',
      name: 'Arcanist',
      paletteId: 'cyan',
      kills: 4,
      deaths: 1,
      selfDamage: 0,
      suicides: 0,
      pitDeaths: 0,
      terrainDestroyed: 1800,
      parries: 3,
      distanceTraveled: 400,
      swapsAndMulti: 2,
      damageDealt: 320,
      roundWins: 3,
    },
    {
      id: 'bot_1',
      name: 'Brimstone',
      paletteId: 'crimson',
      kills: 0,
      deaths: 3,
      selfDamage: 65,
      suicides: 2,
      pitDeaths: 3,
      terrainDestroyed: 200,
      parries: 0,
      distanceTraveled: 950,
      swapsAndMulti: 0,
      damageDealt: 45,
      roundWins: 0,
    },
  ];

  const awards = computeComedyAwards(stats);
  const titles = awards.map((a) => a.title);
  assert.ok(titles.includes('Self-Destruct Champion'));
  assert.ok(titles.includes("Gravity's Favorite"));
  assert.ok(titles.includes('Pyromaniac'));
  assert.ok(titles.includes('Parry God'));

  const sorted = sortStandings(stats);
  assert.equal(sorted[0].id, 'p1');
  const crown = findMatchCrownWinner(stats);
  assert.equal(crown?.id, 'p1');
});
