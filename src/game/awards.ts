import {
  ComedyAward,
  MATCH_WIN_TARGET,
  PlayerRoundStats,
} from './types';

/**
 * Compute hilarious dynamic match awards from tracked round & session statistics.
 */
export function computeComedyAwards(stats: PlayerRoundStats[]): ComedyAward[] {
  if (stats.length === 0) return [];
  const awards: ComedyAward[] = [];

  // 1. Self-Destruct Champion (most self-damage or suicides)
  const selfBest = [...stats].sort(
    (a, b) => (b.suicides * 100 + b.selfDamage) - (a.suicides * 100 + a.selfDamage)
  )[0];
  if (selfBest && (selfBest.suicides > 0 || selfBest.selfDamage >= 12)) {
    awards.push({
      title: 'Self-Destruct Champion',
      subtitle: 'Worst enemy: own spellbook',
      winnerId: selfBest.id,
      winnerName: selfBest.name,
      paletteId: selfBest.paletteId,
      statText: selfBest.suicides > 0
        ? `${selfBest.suicides} self-KO · ${Math.round(selfBest.selfDamage)} self dmg`
        : `${Math.round(selfBest.selfDamage)} self damage`,
    });
  }

  // 2. Gravity's Favorite (most pit deaths)
  const pitBest = [...stats].sort((a, b) => b.pitDeaths - a.pitDeaths)[0];
  if (pitBest && pitBest.pitDeaths > 0) {
    awards.push({
      title: "Gravity's Favorite",
      subtitle: 'Magnetic attraction to hazards',
      winnerId: pitBest.id,
      winnerName: pitBest.name,
      paletteId: pitBest.paletteId,
      statText: `${pitBest.pitDeaths} pit plunge${pitBest.pitDeaths > 1 ? 's' : ''}`,
    });
  }

  // 3. Pyromaniac (most terrain/wood destroyed)
  const pyroBest = [...stats].sort((a, b) => b.terrainDestroyed - a.terrainDestroyed)[0];
  if (pyroBest && pyroBest.terrainDestroyed >= 40) {
    awards.push({
      title: 'Pyromaniac',
      subtitle: 'No floor left unblasted',
      winnerId: pyroBest.id,
      winnerName: pyroBest.name,
      paletteId: pyroBest.paletteId,
      statText: `${Math.round(pyroBest.terrainDestroyed)} px obliterated`,
    });
  }

  // 4. Parry God (most reflected projectiles)
  const parryBest = [...stats].sort((a, b) => b.parries - a.parries)[0];
  if (parryBest && parryBest.parries > 0) {
    awards.push({
      title: 'Parry God',
      subtitle: 'Return to sender specialist',
      winnerId: parryBest.id,
      winnerName: parryBest.name,
      paletteId: parryBest.paletteId,
      statText: `${parryBest.parries} deflect${parryBest.parries > 1 ? 's' : ''}`,
    });
  }

  // 5. Chaos Architect (most swaps / multi-kills)
  const chaosBest = [...stats].sort((a, b) => b.swapsAndMulti - a.swapsAndMulti)[0];
  if (chaosBest && chaosBest.swapsAndMulti > 0) {
    awards.push({
      title: 'Chaos Architect',
      subtitle: 'Master of swaps & mayhem',
      winnerId: chaosBest.id,
      winnerName: chaosBest.name,
      paletteId: chaosBest.paletteId,
      statText: `${chaosBest.swapsAndMulti} chaos play${chaosBest.swapsAndMulti > 1 ? 's' : ''}`,
    });
  }

  // 6. Pacifist Runner (most distance traveled with 0 kills)
  const pacifists = stats.filter((s) => s.kills === 0).sort((a, b) => b.distanceTraveled - a.distanceTraveled);
  if (pacifists.length > 0 && pacifists[0].distanceTraveled > 180) {
    const p = pacifists[0];
    awards.push({
      title: 'Pacifist Runner',
      subtitle: 'Cardio over spellcasting',
      winnerId: p.id,
      winnerName: p.name,
      paletteId: p.paletteId,
      statText: `${Math.round(p.distanceTraveled / 16)}m · 0 kills`,
    });
  }

  // Fallback top damage dealer if fewer than 2 awards triggered in a quick round
  if (awards.length < 2) {
    const dmgBest = [...stats].sort((a, b) => b.damageDealt - a.damageDealt)[0];
    if (dmgBest && dmgBest.damageDealt > 0) {
      awards.push({
        title: 'Arcane Menace',
        subtitle: 'Highest total spell damage',
        winnerId: dmgBest.id,
        winnerName: dmgBest.name,
        paletteId: dmgBest.paletteId,
        statText: `${Math.round(dmgBest.damageDealt)} dmg dealt`,
      });
    }
  }

  return awards.slice(0, 4);
}

export function sortStandings(stats: PlayerRoundStats[]): PlayerRoundStats[] {
  return [...stats].sort((a, b) => {
    if (b.roundWins !== a.roundWins) return b.roundWins - a.roundWins;
    if (b.kills !== a.kills) return b.kills - a.kills;
    return b.damageDealt - a.damageDealt;
  });
}

export function findMatchCrownWinner(stats: PlayerRoundStats[]): PlayerRoundStats | null {
  const sorted = sortStandings(stats);
  if (sorted.length > 0 && sorted[0].roundWins >= MATCH_WIN_TARGET) {
    return sorted[0];
  }
  return null;
}
