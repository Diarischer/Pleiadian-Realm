export type Faction = 'pleiadian' | 'orion';

export type TacticalEffect =
  | 'sovereign_light'     // Урон + лечение отряда + Empower (+25% ATK на 2 хода)
  | 'team_shield'         // Щит (+260) на весь отряд
  | 'gravity_punch'       // Сильный удар + бонус от накопленной кинетики
  | 'reality_shift'       // Урон + оглушение цели (Stun на 1 ход) + срез DEF
  | 'stellar_barrier'     // Мощный щит (+320) на самого раненого + контрурон
  | 'temporal_rewind'     // Лечение самого раненого + снятие дебаффов + 1 EN
  | 'holographic_grid'    // Урон + Armor Break (-40% DEF на 2 хода)
  | 'orion_shroud'        // Враг: ослабление атаки героя (Weaken)
  | 'matrix_pulse'        // Враг: удар по всем героям (AoE)
  | 'aether_storm';       // Враг: мощный AoE-удар по всему отряду

export interface Ability {
  name: string;
  description: string;
  effect?: TacticalEffect;
}

export interface Combatant {
  id: string;
  name: string;
  faction: Faction;
  factionLabel: string;
  unitClass: string;
  image: string;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  energyCost: number;
  activeAbility: Ability;
  passiveAbility: Ability;
  lore?: string;
  tags?: string[];
}

export const ARENA_BACKGROUND = '/assets/bg/arena-bg.webp.webp';

export const HEROES: Combatant[] = [
  {
    id: 'prime-sovereign',
    name: 'Pleiadian Prime Sovereign',
    faction: 'pleiadian',
    factionLabel: 'Pleiadian Realm · AMGD',
    unitClass: 'Supreme Emissary / Lightbearer',
    image: '/assets/heroes/prime-sovereign.webp.webp',
    hp: 1650,
    maxHp: 1650,
    atk: 260,
    def: 195,
    energyCost: 4,
    activeAbility: {
      name: 'Stream of Pure Light',
      description:
        'Emanates a perpetual, purifying aura of stellar luminescence that heals allies and illuminates the path of light (+25% Squad ATK for 2 turns).',
      effect: 'sovereign_light',
    },
    passiveAbility: {
      name: 'Transcendent Resonance',
      description:
        'Projects an overarching frequency field that amplifies spiritual and energetic alignment of all allied guardians.',
    },
    lore: 'Highest Architect of Cycles & Unified Vanguard from the Heart of the Pleiades.',
  },
  {
    id: 'galactic-guardian',
    name: 'Galactic Guardian',
    faction: 'pleiadian',
    factionLabel: 'Pleiadian Realm · AMGD',
    unitClass: 'Defender',
    image: '/assets/heroes/galactic-guardian.webp.webp',
    hp: 1800,
    maxHp: 1800,
    atk: 175,
    def: 240,
    energyCost: 3,
    activeAbility: {
      name: 'Nebula Barrier',
      description:
        'Generates a massive, impervious energy shield (+260 Shield), protecting all nearby allies.',
      effect: 'team_shield',
    },
    passiveAbility: {
      name: 'Cosmic Resonance',
      description:
        "Passively increases team's defense based on token holdings.",
    },
  },
  {
    id: 'void-brawler',
    name: 'Void Brawler',
    faction: 'pleiadian',
    factionLabel: 'Pleiadian Realm · $AMGD',
    unitClass: 'Void-Infused Bruiser',
    image: '/assets/heroes/void-brawler.webp.webp',
    hp: 1580,
    maxHp: 1580,
    atk: 245,
    def: 175,
    energyCost: 3,
    activeAbility: {
      name: 'Gravity Punch',
      description:
        'A devastating punch that creates a temporary gravity well, piercing armor and scaling with kinetic charges.',
      effect: 'gravity_punch',
    },
    passiveAbility: {
      name: 'Kinetic Reinforcement',
      description:
        'Passively absorbs kinetic energy, increasing power with each hit taken.',
    },
  },
  {
    id: 'reality-weaver',
    name: 'Reality Weaver',
    faction: 'pleiadian',
    factionLabel: 'Pleiadian Realm · AMGD',
    unitClass: 'Cosmic Loom-Mage',
    image: '/assets/heroes/reality-weaver.webp.webp',
    hp: 1220,
    maxHp: 1220,
    atk: 255,
    def: 135,
    energyCost: 3,
    activeAbility: {
      name: 'Reality Shift',
      description:
        'Re-weaves the local timeline to stun the target for 1 turn and disrupt its defenses.',
      effect: 'reality_shift',
    },
    passiveAbility: {
      name: 'Cosmic Resonance',
      description:
        'Passively grants all allies multi-dimensional connection, increasing energy regeneration.',
    },
  },
  {
    id: 'star-guardian',
    name: 'Star Guardian',
    faction: 'pleiadian',
    factionLabel: 'Pleiadian Realm · AMGD',
    unitClass: 'Cosmic Protector / Vanguard',
    image: '/assets/heroes/star-guardian.webp.webp',
    hp: 1500,
    maxHp: 1500,
    atk: 215,
    def: 185,
    energyCost: 3,
    activeAbility: {
      name: 'Stellar Barrier',
      description:
        'Projects a colossal kinetic shield (+320 Shield) onto the most wounded ally and strikes the target.',
      effect: 'stellar_barrier',
    },
    passiveAbility: {
      name: 'Cosmic Resonance',
      description:
        'Passively increases agility and energy regeneration for all allies, scaling with nearby Pleiadian numbers.',
    },
  },
  {
    id: 'astral-chronicler',
    name: 'Astral Chronicler',
    faction: 'pleiadian',
    factionLabel: 'Pleiadian Realm',
    unitClass: 'Support / Mage',
    image: '/assets/heroes/astral-chronicler.webp.webp',
    hp: 1260,
    maxHp: 1260,
    atk: 210,
    def: 145,
    energyCost: 2,
    activeAbility: {
      name: 'Temporal Rewind',
      description:
        'Rewinds recent damage on the most wounded ally, cleanses debuffs, and restores +1 Energy.',
      effect: 'temporal_rewind',
    },
    passiveAbility: {
      name: 'Chronos Insight',
      description:
        'Boosts tactical efficiency of squad.',
    },
  },
  {
    id: 'stellar-tactician',
    name: 'Stellar Tactician',
    faction: 'pleiadian',
    factionLabel: 'Pleiadian Realm',
    unitClass: 'Tactical Leader / Seer',
    image: '/assets/heroes/stellar-tactician.webp.webp',
    hp: 1340,
    maxHp: 1340,
    atk: 220,
    def: 155,
    energyCost: 3,
    activeAbility: {
      name: 'Holographic Grid',
      description:
        'Analyzes fleet weaknesses, inflicting Armor Break (-40% DEF for 2 turns) and boosting squad precision.',
      effect: 'holographic_grid',
    },
    passiveAbility: {
      name: 'Cosmic Insight',
      description:
        'Enhances team coordination and anticipates enemy maneuvers based on astral patterns.',
    },
  },
];

export const ENEMIES: Combatant[] = [
  {
    id: 'orion-sentinel',
    name: 'Orion Acherontic Sentinel',
    faction: 'orion',
    factionLabel: 'Orion Invader',
    unitClass: 'Bio-Mechanical Scout Drone',
    image: '/assets/enemies/orion-sentinel.webp.webp',
    hp: 1480,
    maxHp: 1480,
    atk: 225,
    def: 165,
    energyCost: 2,
    activeAbility: {
      name: 'Aetheric Shroud',
      description:
        'Dispenses dense acid-green mist to screen Orion forces, weakening target hero attack for 1 turn.',
      effect: 'orion_shroud',
    },
    passiveAbility: {
      name: 'Stalker Protocol',
      description:
        'Passively increases evasion and grants a first-strike advantage in ambush scenarios.',
    },
    lore: 'Constructed from salvaged Acheron-system metals and infused with perverse bio-mimicry.',
    tags: ['ORIONITE FILES', 'VOID-GAZE'],
  },
  {
    id: 'matrix-enforcer',
    name: 'Matrix Enforcer',
    faction: 'orion',
    factionLabel: 'Orion Invader',
    unitClass: 'Heavy Cybernetic Infantry',
    image: '/assets/enemies/matrix-enforcer.webp.webp',
    hp: 1720,
    maxHp: 1720,
    atk: 245,
    def: 215,
    energyCost: 3,
    activeAbility: {
      name: 'Matrix Pulse',
      description:
        'Releases a powerful ion shockwave from its rifle that deals heavy area damage to the squad.',
      effect: 'matrix_pulse',
    },
    passiveAbility: {
      name: 'Reinforced Chassis',
      description:
        'Passively increases armor and structural integrity, reducing all incoming damage by 20%.',
    },
    tags: ['ORIONITE FILES', 'VOID-GAZE'],
  },
  {
    id: 'cyber-inquisitor',
    name: 'Orion Cyber-Inquisitor',
    faction: 'orion',
    factionLabel: 'Orion Invader',
    unitClass: 'Technomancer / High Priest',
    image: '/assets/enemies/cyber-inquisitor.webp.webp',
    hp: 1620,
    maxHp: 1620,
    atk: 260,
    def: 185,
    energyCost: 4,
    activeAbility: {
      name: 'Aether Storm',
      description:
        'Calls down dark energy from the nebula to corrupt and damage all Pleiadian allies.',
      effect: 'aether_storm',
    },
    passiveAbility: {
      name: 'Void Sense',
      description:
        'Increases awareness, detects hidden units, and boosts critical hit chance by 15% against weakened foes.',
    },
    lore: 'Fusion of ancient flesh and dark code commanding energies that consume the nebula.',
    tags: ['ORIONITE FILES', 'VOID-GAZE'],
  },
];
  {
    id: 'matrix-enforcer',
    name: 'Matrix Enforcer',
    faction: 'orion',
    factionLabel: 'Orion Invader',
    unitClass: 'Heavy Cybernetic Infantry',
    image: '/assets/enemies/matrix-enforcer.webp.webp',
    hp: 1620,
    maxHp: 1620,
    atk: 235,
    def: 210,
    energyCost: 3,
    activeAbility: {
      name: 'Matrix Pulse',
      description:
        'Releases a powerful ion shockwave from its rifle that deals heavy area damage to the squad.',
      effect: 'matrix_pulse',
    },
    passiveAbility: {
      name: 'Reinforced Chassis',
      description:
        'Passively increases armor and structural integrity, reducing all incoming damage by 20%.',
    },
    tags: ['ORIONITE FILES', 'VOID-GAZE'],
  },
  {
    id: 'cyber-inquisitor',
    name: 'Orion Cyber-Inquisitor',
    faction: 'orion',
    factionLabel: 'Orion Invader',
    unitClass: 'Technomancer / High Priest',
    image: '/assets/enemies/cyber-inquisitor.webp.webp',
    hp: 1450,
    maxHp: 1450,
    atk: 265,
    def: 165,
    energyCost: 4,
    activeAbility: {
      name: 'Aether Storm',
      description:
        'Calls down dark energy from the nebula to corrupt and damage all Pleiadian allies.',
      effect: 'aether_storm',
    },
    passiveAbility: {
      name: 'Void Sense',
      description:
        'Increases awareness, detects hidden units, and boosts critical hit chance by 15% against weakened foes.',
    },
    lore: 'Fusion of ancient flesh and dark code commanding energies that consume the nebula.',
    tags: ['ORIONITE FILES', 'VOID-GAZE'],
  },
];

export const ALL_COMBATANTS: Combatant[] = [...HEROES, ...ENEMIES];