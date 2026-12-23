// Skill and enemy tables. Balance numbers live here so they are easy to tune.

export const SKILLS = {
  bounce: { name: 'Bounce', cd: 0.5, desc: 'Hop forward and slam down' },
  spore: { name: 'Spore Puff', cd: 3.2, desc: 'A poison cloud around you' },
  horn: { name: 'Horn Charge', cd: 2.2, desc: 'Charge and gore everything in the way' },
  wings: { name: 'Bat Wings', cd: 5, desc: 'Fly over deep water. Screech stuns enemies' },
  water: { name: 'Water Bullet', cd: 0.55, desc: 'Shoot a fast water bullet' },
  web: { name: 'Web Shot', cd: 1.1, desc: 'Sticky web that roots an enemy in place' },
  tail: { name: 'Tail Whip', cd: 1.2, desc: 'Spin and knock back everything around you' },
  crystal: { name: 'Crystal Shards', cd: 2.4, desc: 'Burst of crystal shards all around' }
};
export const SKILL_ORDER = ['bounce', 'spore', 'horn', 'wings', 'water', 'web', 'tail', 'crystal'];

// What each enemy is like, and which skill you steal by eating it.
export const ENEMIES = {
  mushroom: { hp: 6, r: 5, speed: 18, dmg: 1, essence: 10, skill: 'spore', name: 'Spore mushroom' },
  boar: { hp: 11, r: 7, speed: 26, dmg: 2, essence: 18, skill: 'horn', name: 'Tusk boar' },
  bat: { hp: 5, r: 5, speed: 46, dmg: 1, essence: 12, skill: 'wings', name: 'Ruin bat', flies: true },
  frog: { hp: 7, r: 5, speed: 30, dmg: 1, essence: 12, skill: 'water', name: 'Spit frog', swims: true },
  spider: { hp: 8, r: 5, speed: 40, dmg: 1, essence: 14, skill: 'web', name: 'Web spider' },
  lizard: { hp: 10, r: 6, speed: 32, dmg: 2, essence: 16, skill: 'tail', name: 'Sand lizard' },
  pebble: { hp: 4, r: 4, speed: 34, dmg: 1, essence: 4, skill: null, name: 'Pebble' },
  golem: { hp: 240, r: 18, speed: 22, dmg: 2, essence: 0, skill: 'crystal', name: 'Stone golem' }
};

export const SPAWNS = {
  meadow: [['mushroom', 3], ['boar', 2]],
  forest: [['mushroom', 4], ['spider', 3]],
  pond: [['frog', 5]],
  ruins: [['bat', 4], ['lizard', 3]],
  field: [['boar', 4], ['mushroom', 2]]
};

export const STAGE_NAMES = { 1: 'Slime', 2: 'Big slime', 3: 'Crystal slime' };

// Stage 2 form follows what you ate most. Each branch makes its own skill stronger.
export const BRANCHES = {
  mushroom: { name: 'Spore slime', skill: 'spore', perk: 'Bigger, longer poison clouds' },
  boar: { name: 'Horned slime', skill: 'horn', perk: 'Harder charges and an extra heart' },
  bat: { name: 'Winged slime', skill: 'wings', perk: 'Faster, and the screech stuns longer' },
  frog: { name: 'Tide slime', skill: 'water', perk: 'Water bullets pierce and hit harder' },
  spider: { name: 'Silk slime', skill: 'web', perk: 'Web Shot fires three webs' },
  lizard: { name: 'Scale slime', skill: 'tail', perk: 'Wider Tail Whip and an extra heart' }
};
export const BRANCH_KEYS = Object.keys(BRANCHES);
export function stageName(p) {
  if (p.stage === 2 && p.branch && BRANCHES[p.branch]) return BRANCHES[p.branch].name;
  return STAGE_NAMES[p.stage];
}
export const STAGE_HP = { 1: 8, 2: 12, 3: 16 }; // in half hearts
export const EVOLVE_AT = 100; // essence needed for stage 2
export const DAZE_AT = 0.35; // enemies can be eaten at or below this share of their health
