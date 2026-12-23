// Skill and enemy tables. Balance numbers live here so they are easy to tune.

export const SKILLS = {
  bounce: { name: 'Bounce', cd: 0.6, role: 'Starter', desc: 'Hop forward and slam down. Hop over shockwaves' },
  spore: { name: 'Spore Puff', cd: 3.2, role: 'Area', desc: 'A poison cloud around you. Poisoned enemies take 25% more damage' },
  horn: { name: 'Horn Charge', cd: 2.2, role: 'Burst', desc: 'Charge and gore everything in the way. Breaks beetle shells' },
  wings: { name: 'Bat Wings', cd: 3.5, role: 'Control', desc: 'Fly over deep water and lava. Screech stuns everything nearby, and screeched enemies, bosses too, take 30% more damage for 4 seconds' },
  water: { name: 'Water Bullet', cd: 0.55, role: 'Ranged', desc: 'A fast water bullet. Puts out burning and hits hardest on fire creatures' },
  web: { name: 'Web Shot', cd: 1.1, role: 'Control', desc: 'Sticky web that holds an enemy in place for 2 seconds' },
  tail: { name: 'Tail Whip', cd: 1.6, role: 'Defense', desc: 'Spin and knock everything away, dizzy for a moment. Stops charges' },
  pounce: { name: 'Pounce', cd: 1.6, role: 'Mobility', desc: 'Leap onto the nearest enemy and bite' },
  frost: { name: 'Frost Breath', cd: 1.2, role: 'Control', desc: 'A cone of ice shards that freezes enemies. Hits fire creatures twice as hard' },
  fireball: { name: 'Fireball', cd: 1.3, role: 'Area', desc: 'A fireball that bursts and sets enemies burning. Hits ice and plant creatures twice as hard' },
  shell: { name: 'Shell Guard', cd: 6, role: 'Defense', desc: 'A rock shell for 3 seconds: half damage, and spikes hurt anything touching you' },
  phase: { name: 'Phase', cd: 2.2, role: 'Mobility', desc: 'Blink through enemies, hurting and stunning them. Nothing can hit you mid-blink' },
  roots: { name: 'Roots', cd: 2.6, role: 'Control', desc: 'Roots burst up in a line ahead and hold enemies in place' },
  hex: { name: 'Hex', cd: 2.5, role: 'Ranged', desc: 'Three cursed bolts that chase the nearest enemies. Ghosts can\'t dodge them' },
  inferno: { name: 'Inferno', cd: 8, role: 'Ultimate', desc: 'Three rings of fire burst out around you' },
  blizzard: { name: 'Blizzard', cd: 7, role: 'Ultimate', desc: 'A storm that follows you and hits everything near' },
  crystal: { name: 'Crystal Shards', cd: 2.4, role: 'Ultimate', desc: 'Burst of crystal shards all around' },
  // fusions: made in the skill book from two skills at level 5
  icelance: { name: 'Ice Lance', cd: 0.9, role: 'Fusion', desc: 'A spear of ice that flies far, goes through every enemy in a line and freezes them' },
  burnnet: { name: 'Burning Net', cd: 1.6, role: 'Fusion', desc: 'A burning net that bursts on the first hit, holding and burning everything around it' },
  rhino: { name: 'Rhino Rush', cd: 2.2, role: 'Fusion', desc: 'A long armored charge. Nothing can hurt you while you rush, and it knocks enemies away' },
  thorns: { name: 'Thorn Bloom', cd: 3.6, role: 'Fusion', desc: 'Thorny roots burst up all around you in a poison cloud, holding everything close' },
  shadow: { name: 'Shadow Hex', cd: 2.6, role: 'Fusion', desc: 'Slip through enemies as a shadow, then five curses fly out and chase them' }
};
// Two skills at level 5 can fuse into one stronger skill. The two parts stay in the book.
export const FUSIONS = { icelance: ['water', 'frost'], burnnet: ['web', 'fireball'], rhino: ['horn', 'shell'], thorns: ['spore', 'roots'], shadow: ['phase', 'hex'] };
export const FUSION_ORDER = Object.keys(FUSIONS);
export const MAX_LV = 5;
export const SKILL_ORDER = ['bounce', 'spore', 'horn', 'wings', 'water', 'web', 'tail', 'pounce', 'frost', 'fireball', 'shell', 'phase', 'roots', 'crystal', 'blizzard', 'inferno', 'hex'];

// What each enemy is like, and which skill you steal by eating it.
export const ENEMIES = {
  mushroom: { hp: 6, r: 5, speed: 18, dmg: 1, essence: 10, skill: 'spore', name: 'Spore mushroom' },
  boar: { hp: 11, r: 7, speed: 26, dmg: 2, essence: 18, skill: 'horn', name: 'Tusk boar' },
  bat: { hp: 5, r: 5, speed: 46, dmg: 1, essence: 12, skill: 'wings', name: 'Ruin bat', flies: true },
  frog: { hp: 7, r: 5, speed: 30, dmg: 1, essence: 12, skill: 'water', name: 'Spit frog', swims: true },
  spider: { hp: 8, r: 5, speed: 40, dmg: 1, essence: 14, skill: 'web', name: 'Web spider' },
  lizard: { hp: 10, r: 6, speed: 32, dmg: 2, essence: 16, skill: 'tail', name: 'Sand lizard' },
  pebble: { hp: 4, r: 4, speed: 34, dmg: 1, essence: 4, skill: null, name: 'Pebble' },
  golem: { hp: 240, r: 18, speed: 22, dmg: 2, essence: 0, skill: 'crystal', name: 'Stone golem', boss: true, tip: 'Jump over its shockwaves. Hit it hard while it rests' },
  wolf: { hp: 16, r: 6, speed: 46, dmg: 2, essence: 18, skill: 'pounce', name: 'Snow wolf' },
  wisp: { hp: 9, r: 5, speed: 34, dmg: 1, essence: 14, skill: 'frost', name: 'Frost wisp', flies: true },
  imp: { hp: 12, r: 5, speed: 38, dmg: 1, essence: 16, skill: 'fireball', name: 'Fire imp', flies: true },
  beetle: { hp: 26, r: 7, speed: 22, dmg: 2, essence: 20, skill: 'shell', name: 'Magma beetle', armor: 0.5 },
  drake: { hp: 1100, r: 18, speed: 30, dmg: 3, essence: 0, skill: 'inferno', name: 'Ember drake', boss: true, tip: 'Stay out of its breath. It lands tired after a dive', flies: true },
  ghost: { hp: 14, r: 5, speed: 40, dmg: 1, essence: 18, skill: 'phase', name: 'Bog ghost', flies: true },
  treant: { hp: 34, r: 8, speed: 18, dmg: 2, essence: 22, skill: 'roots', name: 'Treant' },
  witch: { hp: 1000, r: 16, speed: 30, dmg: 3, essence: 0, skill: 'hex', name: 'Bog witch', boss: true, flies: true, tip: 'Dodge her curse orbs. She rests after each teleport' },
  yeti: { hp: 900, r: 18, speed: 26, dmg: 3, essence: 0, skill: 'blizzard', name: 'Yeti', boss: true, tip: 'Dodge its charge into a wall, then hit it while it is dizzy' }
};

export const SPAWNS = {
  1: {
    meadow: [['mushroom', 3], ['boar', 2]],
    forest: [['mushroom', 4], ['spider', 3]],
    pond: [['frog', 5]],
    ruins: [['bat', 4], ['lizard', 3]],
    field: [['boar', 4], ['mushroom', 2]]
  },
  2: {
    meadow: [['wolf', 3]],
    forest: [['wisp', 2], ['spider', 2]],
    pond: [['wisp', 4]],
    ruins: [['bat', 3], ['wisp', 1]],
    field: [['wolf', 5]]
  },
  3: {
    meadow: [['imp', 3], ['beetle', 1]],
    forest: [['imp', 2], ['spider', 2]],
    pond: [['imp', 3]],
    ruins: [['bat', 2], ['beetle', 2]],
    field: [['beetle', 4]]
  },
  4: {
    meadow: [['ghost', 3], ['treant', 1]],
    forest: [['treant', 2], ['ghost', 2]],
    pond: [['ghost', 2], ['frog', 2]],
    ruins: [['treant', 2], ['bat', 2]],
    field: [['treant', 3]]
  }
};
export const BOSS_OF_ZONE = { 1: 'golem', 2: 'yeti', 3: 'drake', 4: 'witch' };
export const LAST_ZONE = 4;
export const isBoss = e => !!(ENEMIES[e.type] && ENEMIES[e.type].boss);

export const STAGE_NAMES = { 1: 'Slime', 2: 'Big slime', 3: 'Crystal slime' };

// Stage 2 form follows what you ate most. Each branch makes its own skill stronger.
export const BRANCHES = {
  mushroom: { name: 'Spore slime', skill: 'spore', perk: 'Bigger, longer poison clouds' },
  boar: { name: 'Horned slime', skill: 'horn', perk: 'Harder charges and an extra heart' },
  bat: { name: 'Winged slime', skill: 'wings', perk: 'Faster, and the screech stuns longer' },
  frog: { name: 'Tide slime', skill: 'water', perk: 'Water bullets pierce and hit harder' },
  spider: { name: 'Silk slime', skill: 'web', perk: 'Web Shot fires three webs' },
  lizard: { name: 'Scale slime', skill: 'tail', perk: 'Wider Tail Whip and an extra heart' },
  wolf: { name: 'Fang slime', skill: 'pounce', perk: 'Pounce reaches farther and bites harder' },
  wisp: { name: 'Frost slime', skill: 'frost', perk: 'Frost Breath fires twice the shards' },
  imp: { name: 'Ember slime', skill: 'fireball', perk: 'Fireballs burst wider and burn longer' },
  beetle: { name: 'Shell slime', skill: 'shell', perk: 'Shell Guard lasts twice as long, plus an extra heart' },
  ghost: { name: 'Phantom slime', skill: 'phase', perk: 'Phase blinks twice as far' },
  treant: { name: 'Grove slime', skill: 'roots', perk: 'Roots reach farther, plus an extra heart' }
};
export const BRANCH_KEYS = Object.keys(BRANCHES);
export function stageName(p) {
  if (p.stage === 2 && p.branch && BRANCHES[p.branch]) return BRANCHES[p.branch].name;
  return STAGE_NAMES[p.stage];
}
// How many skills fit on the action bar; the rest wait in the skill book.
export const BAR_SIZE = 3; // three quick-cast slots (Q, E, R); the rest wait in the skill book
// Combos: enemies held still (web, roots, frost, screech, Phase) take extra damage.
export const HELD_BONUS = 1.5, POISON_BONUS = 1.25;
// Elements: some skills hit some creatures twice as hard.
export const WEAK_TO = { imp: ['water', 'frost', 'icelance'], beetle: ['water', 'frost', 'horn', 'icelance', 'rhino'], drake: ['water', 'frost', 'icelance'], wolf: ['fireball', 'inferno', 'burnnet'], wisp: ['fireball', 'inferno', 'burnnet'], yeti: ['fireball', 'inferno', 'burnnet'], treant: ['fireball', 'inferno', 'burnnet'], witch: ['fireball', 'hex', 'burnnet', 'shadow'], ghost: ['hex', 'wings', 'shadow'] };
// Each boss leaves its core behind. Up to two can be worn; each gives a lasting bonus.
export const CORES = {
  stone: { name: 'Stone core', boss: 'golem', desc: 'One extra heart' },
  frost: { name: 'Frost core', boss: 'yeti', desc: 'Skills recharge 20% faster' },
  ember: { name: 'Ember core', boss: 'drake', desc: 'Skills hit 25% harder' },
  bog: { name: 'Bog core', boss: 'witch', desc: 'Heal half a heart every 8 seconds' }
};
export const CORE_ORDER = ['stone', 'frost', 'ember', 'bog'];
export const CORE_OF = Object.fromEntries(Object.entries(CORES).map(([k, c]) => [c.boss, k]));
export const CORE_SLOTS = 2;
export const STAGE_HP = { 1: 8, 2: 12, 3: 16 }; // in half hearts
export const EVOLVE_AT = 320; // essence needed for stage 2 (a test bot needs about 90 s; people take 2 to 4 minutes)
export const DAZE_AT = 0.35; // enemies can be eaten at or below this share of their health
