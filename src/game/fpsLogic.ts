// Pure FPS physics, raycasting, multi-level ramps, tactical cover AI state machine,
// Battle Royale 100 solo simulation, scoring, and event engine.
// Zero DOM, React, or Three.js dependencies so it ports directly to React Native / Expo.

import { STAGES } from './mapData';
import type {
  AllyEntity,
  ArmorTier,
  EnemyEntity,
  FireMode,
  FloorZone,
  GameEvent,
  GameMode,
  GameState,
  GrenadeKind,
  HudSnapshot,
  InputState,
  LoadoutConfig,
  LootItem,
  LootKind,
  MinimapMarker,
  MinimapWallRect,
  Vec3,
  WallDef,
  WallMaterialType,
  WeaponSlot,
} from './types';

interface WeaponSpec {
  name: string;
  caliber: string;
  magSize: number;
  reserveAmmo: number;
  fireRate: number;
  reloadDuration: number;
  bodyDamage: number;
  headDamage: number;
  recoilPitch: number;
  recoilYaw: number;
  baseSpread: number;
}

const WEAPON_SPECS: Record<WeaponSlot, WeaponSpec> = {
  rifle: {
    name: 'M4A1 MOD-K',
    caliber: '5.56 NATO',
    magSize: 30,
    reserveAmmo: 180,
    fireRate: 10.5,
    reloadDuration: 1.45,
    bodyDamage: 30,
    headDamage: 92,
    recoilPitch: 0.017,
    recoilYaw: 0.014,
    baseSpread: 0.008,
  },
  pistol: {
    name: 'USP-S TACTICAL',
    caliber: '.45 ACP · SUP',
    magSize: 12,
    reserveAmmo: 60,
    fireRate: 6.2,
    reloadDuration: 1.15,
    bodyDamage: 26,
    headDamage: 78,
    recoilPitch: 0.013,
    recoilYaw: 0.009,
    baseSpread: 0.005,
  },
  knife: {
    name: 'M9 BAYONET',
    caliber: 'MELEE · CQB',
    magSize: 1,
    reserveAmmo: 0,
    fireRate: 2.35,
    reloadDuration: 0.1,
    bodyDamage: 85,
    headDamage: 140,
    recoilPitch: 0,
    recoilYaw: 0,
    baseSpread: 0,
  },
};

const PLAYER_RADIUS = 0.42;
const NPC_RADIUS = 0.42;
const STAND_EYE_HEIGHT = 1.66;
const CROUCH_EYE_HEIGHT = 1.08;
const WALK_SPEED = 5.7;
const SPRINT_SPEED = 8.9;
const CROUCH_SPEED = 3.1;
const ADS_SPEED = 3.3;
const GRAVITY = 22.0;
const JUMP_VELOCITY = 7.6;
const MAX_PITCH = 1.38;
const COMBO_WINDOW = 4.8;
const DEFAULT_LOADOUT: LoadoutConfig = {
  optic: 'red_dot',
  fireMode: 'AUTO',
  suppressor: false,
  armorTier: 'tactical',
};

function getArmorSpec(tier: ArmorTier): { startArmor: number; speedMult: number } {
  if (tier === 'light') return { startArmor: 35, speedMult: 1.07 };
  if (tier === 'heavy') return { startArmor: 100, speedMult: 0.93 };
  return { startArmor: 65, speedMult: 1.0 };
}

function getFireRateForMode(mode: FireMode): number {
  if (mode === 'BURST') return 13.5;
  if (mode === 'SEMI') return 7.5;
  return WEAPON_SPECS.rifle.fireRate;
}

const ENEMY_RADIUS = 0.42;
const ENEMY_BODY_HEIGHT = 1.46;
const ENEMY_HEAD_CENTER_Y = 1.65;
const ENEMY_HEAD_RADIUS = 0.24;

const CALLSIGN_PREFIXES = [
  'VIPER',
  'GHOST',
  'KESTREL',
  'ROOK',
  'JACKAL',
  'NOMAD',
  'TALON',
  'WARDEN',
  'SPECTRE',
  'REAPER',
  'FALCON',
  'SHADE',
  'RAVEN',
  'WRAITH',
  'COBRA',
  'ATLAS',
  'BISHOP',
  'KRONOS',
  'ONYX',
  'LYNX',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function angleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + angleDiff(target, current) * (1 - Math.exp(-lambda * dt));
}

function mapWallToHitMaterial(mat: WallMaterialType): 'concrete' | 'metal' | 'wood' {
  if (mat === 'container_olive' || mat === 'container_rust' || mat === 'steel' || mat === 'drum' || mat === 'blast_door') {
    return 'metal';
  }
  if (mat === 'crate') {
    return 'wood';
  }
  return 'concrete';
}

export function getForwardVector(yaw: number, pitch: number): Vec3 {
  const cosP = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosP,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosP,
  };
}

/** Deterministic pseudo-random helper for balanced BR spawn scatter */
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Compute walkable ground height at (x, z) supporting upper surface decks & sloped ramps */
export function sampleGroundY(x: number, z: number, currentY: number, floorZones: FloorZone[]): number {
  let ground = 0;
  for (let i = 0; i < floorZones.length; i++) {
    const fz = floorZones[i];
    const hw = fz.w * 0.5;
    const hd = fz.d * 0.5;
    if (x < fz.x - hw || x > fz.x + hw || z < fz.z - hd || z > fz.z + hd) continue;

    let h = fz.yStart;
    if (fz.slopeAxis === 'z') {
      const t = clamp((z - (fz.z - hd)) / fz.d, 0, 1);
      h = fz.yStart + (fz.yEnd - fz.yStart) * t;
    } else if (fz.slopeAxis === 'x') {
      const t = clamp((x - (fz.x - hw)) / fz.w, 0, 1);
      h = fz.yStart + (fz.yEnd - fz.yStart) * t;
    }

    // Only snap onto elevated surface if entity can step onto it from below or is already on/above it
    if (h <= currentY + 1.15 && h > ground) {
      ground = h;
    }
  }
  return ground;
}

function makeEnemyBase(
  id: string,
  callsign: string,
  type: EnemyEntity['type'],
  position: Vec3,
  yaw: number,
  maxHp: number,
  canShoot: boolean,
  fireCooldown: number,
  damage: number,
  scoreValue: number,
  patrolOffset: Vec3,
  patrolSpeed: number,
  i: number
): EnemyEntity {
  return {
    id,
    callsign,
    type,
    isSoldier: type === 'enemy_soldier' || type === 'enemy_heavy',
    origin: { ...position },
    position: { ...position },
    velocity: { x: 0, y: 0, z: 0 },
    yaw,
    aimYaw: yaw,
    patrolOffset: { ...patrolOffset },
    patrolSpeed,
    patrolPhase: i * 1.37,
    strafePhase: i * 2.1,
    strafeDir: i % 2 === 0 ? 1 : -1,
    evadeTimer: 0,
    stridePhase: i * 0.9,
    movingSpeed: 0,
    aiState: i % 3 === 0 ? 'move_to_cover' : 'advance',
    stateTimer: 1.0 + (i % 4) * 0.55,
    moveTarget: { ...position },
    coverPos: null,
    crouchAmount: 0,
    leanDir: i % 2 === 0 ? 1 : -1,
    leanAmount: 0,
    isAiming: false,
    magAmmo: type === 'enemy_heavy' ? 18 : 12,
    isReloading: false,
    reloadTimer: 0,
    spotTimer: 0.35 + (i % 5) * 0.14,
    burstLeft: 0,
    burstCooldown: 0,
    simTimer: (i % 7) * 0.08,
    kills: 0,
    hp: maxHp,
    maxHp,
    alive: true,
    canShoot,
    fireCooldown,
    fireTimer: 0.9 + (i % 5) * 0.45,
    telegraphTimer: 0,
    muzzleFlashTimer: 0,
    damage,
    scoreValue,
    hitFlashTimer: 0,
    hitReactionTimer: 0,
    fallProgress: 0,
    fallDir: i % 3 === 0 ? 1 : -1,
    fallRoll: ((i % 5) - 2) * 0.14,
    popTimer: 0,
    stunTimer: 0,
  };
}

function generateBattleRoyaleEnemies(
  halfW: number,
  halfD: number,
  playerSpawn: Vec3,
  walls: WallDef[],
  floorZones: FloorZone[],
  stageIndex: number
): EnemyEntity[] {
  const rand = seededRand(90210 + stageIndex * 7717);
  const enemies: EnemyEntity[] = [];
  const totalBots = 99;

  for (let i = 0; i < totalBots; i++) {
    let px = 0;
    let pz = 0;
    let py = 0;
    let valid = false;

    for (let attempt = 0; attempt < 28; attempt++) {
      px = (rand() * 2 - 1) * (halfW - 2.6);
      pz = (rand() * 2 - 1) * (halfD - 2.6);
      const distPlayer = Math.hypot(px - playerSpawn.x, pz - playerSpawn.z);
      if (distPlayer < 10.5) continue;
      py = sampleGroundY(px, pz, 8, floorZones);

      let blocked = false;
      for (const w of walls) {
        if (!w.collidable) continue;
        if (py + 1.4 <= w.y || py >= w.y + w.h) continue;
        if (
          px > w.x - w.w * 0.5 - 0.8 &&
          px < w.x + w.w * 0.5 + 0.8 &&
          pz > w.z - w.d * 0.5 - 0.8 &&
          pz < w.z + w.d * 0.5 + 0.8
        ) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        valid = true;
        break;
      }
    }

    if (!valid) {
      const ang = (i / totalBots) * Math.PI * 2;
      const r = Math.min(halfW, halfD) * 0.65;
      px = Math.cos(ang) * r;
      pz = Math.sin(ang) * r;
      py = sampleGroundY(px, pz, 8, floorZones);
    }

    const prefix = CALLSIGN_PREFIXES[i % CALLSIGN_PREFIXES.length];
    const num = String((i * 7 + 13) % 99).padStart(2, '0');
    const isHeavy = i % 9 === 0;
    enemies.push(
      makeEnemyBase(
        `br_${i + 1}`,
        `${prefix}-${num}`,
        isHeavy ? 'enemy_heavy' : 'enemy_soldier',
        { x: px, y: py, z: pz },
        Math.atan2(playerSpawn.x - px, playerSpawn.z - pz),
        isHeavy ? 135 : 92,
        true,
        isHeavy ? 1.85 : 1.75 + rand() * 0.6,
        isHeavy ? 9 : 7,
        isHeavy ? 280 : 180,
        { x: (rand() - 0.5) * 9, y: 0, z: (rand() - 0.5) * 9 },
        1.1 + rand() * 0.6,
        i
      )
    );
  }
  return enemies;
}

function generateLootItems(
  halfW: number,
  halfD: number,
  playerSpawn: Vec3,
  walls: WallDef[],
  floorZones: FloorZone[],
  stageIndex: number,
  isBR: boolean
): LootItem[] {
  const rand = seededRand(44113 + stageIndex * 3191 + (isBR ? 99 : 7));
  const items: LootItem[] = [];
  const count = isBR ? 24 : 7;
  const kinds: LootKind[] = ['armor_plate', 'medkit', 'ammo_box'];

  // Place one immediate tactical plate + ammo near player spawn (validated against walls)
  const starterSpots = [
    { x: playerSpawn.x - 3.6, z: playerSpawn.z - 4.2, kind: 'armor_plate' as LootKind },
    { x: playerSpawn.x + 3.6, z: playerSpawn.z - 4.5, kind: 'ammo_box' as LootKind },
  ];
  for (let s = 0; s < starterSpots.length; s++) {
    const sp = starterSpots[s];
    const sy = sampleGroundY(sp.x, sp.z, playerSpawn.y + 1.5, floorZones);
    let sx = sp.x;
    let sz = sp.z;
    for (const w of walls) {
      if (!w.collidable) continue;
      if (sy + 0.8 <= w.y || sy >= w.y + w.h) continue;
      const minX = w.x - w.w * 0.5 - 1.05;
      const maxX = w.x + w.w * 0.5 + 1.05;
      const minZ = w.z - w.d * 0.5 - 1.05;
      const maxZ = w.z + w.d * 0.5 + 1.05;
      if (sx > minX && sx < maxX && sz > minZ && sz < maxZ) {
        sz = maxZ + 0.35;
      }
    }
    const clampedY = sampleGroundY(sx, sz, playerSpawn.y + 1.5, floorZones);
    items.push({ id: `loot_start_${s}`, kind: sp.kind, x: sx, y: clampedY, z: sz, collected: false });
  }

  for (let i = 0; i < count; i++) {
    let lx = 0;
    let lz = 0;
    let ly = 0;
    let valid = false;
    for (let attempt = 0; attempt < 22; attempt++) {
      lx = (rand() * 2 - 1) * (halfW - 4.0);
      lz = (rand() * 2 - 1) * (halfD - 4.0);
      if (Math.hypot(lx - playerSpawn.x, lz - playerSpawn.z) < 6.5) continue;
      ly = sampleGroundY(lx, lz, 8, floorZones);
      let blocked = false;
      for (const w of walls) {
        if (!w.collidable) continue;
        if (ly + 0.8 <= w.y || ly >= w.y + w.h) continue;
        if (
          lx > w.x - w.w * 0.5 - 0.9 &&
          lx < w.x + w.w * 0.5 + 0.9 &&
          lz > w.z - w.d * 0.5 - 0.9 &&
          lz < w.z + w.d * 0.5 + 0.9
        ) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        valid = true;
        break;
      }
    }
    if (!valid) continue;
    items.push({
      id: `loot_${i}`,
      kind: kinds[i % kinds.length],
      x: lx,
      y: ly,
      z: lz,
      collected: false,
    });
  }
  return items;
}

function createInitialSafeZone(halfW: number, halfD: number) {
  const startRadius = Math.hypot(halfW, halfD) * 1.02;
  const maxPhases = 5;
  return {
    centerX: 0,
    centerZ: 0,
    currentRadius: startRadius,
    startRadius,
    targetCenterX: (Math.random() - 0.5) * halfW * 0.3,
    targetCenterZ: (Math.random() - 0.5) * halfD * 0.3,
    targetRadius: startRadius * 0.62,
    phase: 1,
    maxPhases,
    phaseTimer: 16,
    shrinking: false,
    damagePerSec: 3.5,
  };
}

export function createInitialState(
  stageIndex = 2,
  carryoverTotalScore = 0,
  loadout: LoadoutConfig = DEFAULT_LOADOUT,
  mode: GameMode = 'squad_assault'
): GameState {
  const safeIndex = clamp(stageIndex, 0, STAGES.length - 1);
  const stage = STAGES[safeIndex];
  const floorZones = stage.floorZones ?? [];

  const isBR = mode === 'battle_royale';
  const enemies: EnemyEntity[] = isBR
    ? generateBattleRoyaleEnemies(stage.arenaHalfWidth, stage.arenaHalfDepth, stage.playerSpawn, stage.walls, floorZones, safeIndex)
    : stage.enemies.map((def, i) =>
        makeEnemyBase(
          def.id,
          `HOSTILE-${i + 1}`,
          def.type,
          def.position,
          def.facingYaw,
          def.maxHp,
          def.canShoot,
          def.fireCooldown,
          def.damage,
          def.scoreValue,
          def.patrolOffset ?? { x: 0, y: 0, z: 0 },
          def.patrolSpeed ?? 0,
          i
        )
      );

  const allies: AllyEntity[] = isBR
    ? []
    : stage.allies.map((def, i) => ({
        id: def.id,
        callsign: def.callsign,
        origin: { ...def.position },
        position: { ...def.position },
        velocity: { x: 0, y: 0, z: 0 },
        yaw: def.facingYaw,
        aimYaw: def.facingYaw,
        anchorOffset: { ...def.anchorOffset },
        stridePhase: i * 1.9,
        movingSpeed: 0,
        aiState: 'advance',
        stateTimer: 1.0,
        moveTarget: { ...def.position },
        coverPos: null,
        crouchAmount: 0,
        leanAmount: 0,
        isAiming: false,
        isReloading: false,
        reloadTimer: 0,
        magAmmo: 16,
        hp: 165,
        maxHp: 165,
        alive: true,
        fireTimer: 0.9 + i * 0.5,
        muzzleFlashTimer: 0,
        hitFlashTimer: 0,
        hitReactionTimer: 0,
        strafePhase: i * 2.4,
        targetEnemyId: null,
      }));

  const spawnGround = sampleGroundY(stage.playerSpawn.x, stage.playerSpawn.z, stage.playerSpawn.y + 1, floorZones);
  const rifleReserve = isBR ? 240 : 180;
  const lootItems = generateLootItems(
    stage.arenaHalfWidth,
    stage.arenaHalfDepth,
    stage.playerSpawn,
    stage.walls,
    floorZones,
    safeIndex,
    isBR
  );

  const armorSpec = getArmorSpec(loadout.armorTier);
  return {
    phase: 'title',
    mode,
    stageIndex: safeIndex,
    stageName: stage.name,
    stageSubtitle: stage.subtitle,
    stageTheme: stage.theme,
    totalStages: STAGES.length,
    arenaHalfWidth: stage.arenaHalfWidth,
    arenaHalfDepth: stage.arenaHalfDepth,
    loadout: { ...loadout },
    player: {
      position: { x: stage.playerSpawn.x, y: spawnGround, z: stage.playerSpawn.z },
      velocity: { x: 0, y: 0, z: 0 },
      yaw: stage.playerYaw,
      pitch: -0.03,
      hp: 100,
      maxHp: 100,
      armor: armorSpec.startArmor,
      maxArmor: 100,
      armorBreakFlash: 0,
      crouching: false,
      sprinting: false,
      sliding: false,
      slideTimer: 0,
      slideCooldown: 0,
      slideDirX: 0,
      slideDirZ: 0,
      grounded: true,
      eyeHeight: STAND_EYE_HEIGHT,
      targetEyeHeight: STAND_EYE_HEIGHT,
      landDip: 0,
      bobPhase: 0,
      bobAmount: 0,
      strafeTilt: 0,
      damageRoll: 0,
      wallProximity: 0,
      damageFlash: 0,
      flashBlindTimer: 0,
      leanInput: 0,
      leanAmount: 0,
      leanOffsetX: 0,
      leanOffsetZ: 0,
      grenadeKind: 'frag',
      fragCount: 3,
      flashCount: 2,
      grenadeCooldown: 0,
      lastDamageDirYaw: null,
      regenDelayTimer: 0,
      heartbeatTimer: 0,
      stepTimer: 0,
      weapon: {
        slot: 'rifle',
        equipProgress: 1,
        pendingSlot: null,
        name: WEAPON_SPECS.rifle.name,
        caliber: WEAPON_SPECS.rifle.caliber,
        optic: loadout.optic,
        fireMode: loadout.fireMode,
        burstRemaining: 0,
        burstTimer: 0,
        magSize: WEAPON_SPECS.rifle.magSize,
        ammoInMag: WEAPON_SPECS.rifle.magSize,
        reserveAmmo: rifleReserve,
        fireRate: getFireRateForMode(loadout.fireMode),
        cooldown: 0,
        reloadDuration: WEAPON_SPECS.rifle.reloadDuration,
        reloading: false,
        reloadProgress: 0,
        meleeSwingTimer: 0,
        meleeSwingDuration: 0.34,
        recoilPitch: 0,
        recoilYaw: 0,
        recoilKick: 0,
        boltBlowback: 0,
        muzzleFlashTimer: 0,
        spread: loadout.optic === 'scope_2x' ? 0.0052 : loadout.optic === 'holo' ? 0.0065 : WEAPON_SPECS.rifle.baseSpread,
        adsProgress: 0,
        barrelHeat: 0,
        slotAmmo: {
          rifle: { magSize: WEAPON_SPECS.rifle.magSize, ammoInMag: WEAPON_SPECS.rifle.magSize, reserveAmmo: rifleReserve },
          pistol: { magSize: WEAPON_SPECS.pistol.magSize, ammoInMag: WEAPON_SPECS.pistol.magSize, reserveAmmo: WEAPON_SPECS.pistol.reserveAmmo },
          knife: { magSize: 1, ammoInMag: 1, reserveAmmo: 0 },
        },
      },
    },
    enemies,
    allies,
    walls: stage.walls,
    floorZones,
    props: stage.props,
    lootItems,
    grenades: [],
    nextGrenadeId: 1,
    tracers: [],
    nextTracerId: 1,
    ambientTimer: 1.8,
    explosionTimer: 5.0,
    safeZone: createInitialSafeZone(stage.arenaHalfWidth, stage.arenaHalfDepth),
    inZoneGas: false,
    zoneGasIntensity: 0,
    aliveCount: isBR ? 100 : enemies.length + 1,
    totalCombatants: isBR ? 100 : enemies.length + 1,
    placement: isBR ? 100 : 1,
    killFeed: [],
    nextKillFeedId: 1,
    soundPings: [],
    nextPingId: 1,
    damageIndicators: [],
    nextIndicatorId: 1,
    farSkirmishTimer: 1.4,
    score: 0,
    totalScore: carryoverTotalScore,
    combo: 0,
    comboTimer: 0,
    kills: 0,
    totalEnemies: enemies.length,
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    elapsedSec: 0,
    parTimeSec: stage.parTimeSec,
    hitMarkerTimer: 0,
    hitMarkerType: 'none',
    events: [],
    screenShake: 0,
  };
}

export function applyLoadout(state: GameState, loadout: LoadoutConfig): void {
  state.loadout = { ...loadout };
  state.player.weapon.optic = loadout.optic;
  if (state.phase === 'title') {
    state.player.armor = getArmorSpec(loadout.armorTier).startArmor;
  }
  if (state.player.weapon.slot === 'rifle') {
    state.player.weapon.fireMode = loadout.fireMode;
    state.player.weapon.fireRate = getFireRateForMode(loadout.fireMode);
  }
  state.player.weapon.burstRemaining = 0;
}

export function cycleFireMode(state: GameState): FireMode {
  const order: FireMode[] = ['AUTO', 'BURST', 'SEMI'];
  const w = state.player.weapon;
  if (w.slot !== 'rifle') return w.fireMode;
  const idx = order.indexOf(w.fireMode);
  const next = order[(idx + 1) % order.length];
  w.fireMode = next;
  state.loadout.fireMode = next;
  w.fireRate = getFireRateForMode(next);
  w.burstRemaining = 0;
  state.events.push({ type: 'fire_mode_switch', label: next });
  return next;
}

export function toggleGrenadeKind(state: GameState): GrenadeKind {
  state.player.grenadeKind = state.player.grenadeKind === 'frag' ? 'flash' : 'frag';
  state.events.push({ type: 'fire_mode_switch', label: state.player.grenadeKind });
  return state.player.grenadeKind;
}

export function throwGrenade(state: GameState, forcedKind?: GrenadeKind): boolean {
  const p = state.player;
  if (state.phase !== 'playing' || p.grenadeCooldown > 0) return false;
  const kind = forcedKind ?? p.grenadeKind;
  if (kind === 'frag' && p.fragCount <= 0) return false;
  if (kind === 'flash' && p.flashCount <= 0) return false;

  if (kind === 'frag') p.fragCount -= 1;
  else p.flashCount -= 1;

  p.grenadeCooldown = 0.72;
  const fwd = getForwardVector(p.yaw, p.pitch + 0.14);
  const eye: Vec3 = {
    x: p.position.x + p.leanOffsetX + fwd.x * 0.52,
    y: p.position.y + p.eyeHeight - 0.1 + fwd.y * 0.35,
    z: p.position.z + p.leanOffsetZ + fwd.z * 0.52,
  };
  const throwSpeed = 16.5;
  state.grenades.push({
    id: state.nextGrenadeId++,
    kind,
    position: eye,
    velocity: {
      x: fwd.x * throwSpeed + p.velocity.x * 0.25,
      y: fwd.y * throwSpeed + 3.2,
      z: fwd.z * throwSpeed + p.velocity.z * 0.25,
    },
    fuse: kind === 'frag' ? 1.85 : 1.15,
    maxFuse: kind === 'frag' ? 1.85 : 1.15,
    bounces: 0,
  });
  state.events.push({ type: 'grenade_throw', label: kind });
  return true;
}

export function switchWeapon(state: GameState, slot: WeaponSlot): void {
  const w = state.player.weapon;
  if (w.slot === slot && w.pendingSlot === null) return;
  if (w.pendingSlot === slot) return;
  w.slotAmmo[w.slot] = {
    magSize: w.magSize,
    ammoInMag: w.ammoInMag,
    reserveAmmo: w.reserveAmmo,
  };
  w.reloading = false;
  w.reloadProgress = 0;
  w.burstRemaining = 0;
  w.adsProgress = 0;
  w.pendingSlot = slot;
  state.events.push({ type: 'weapon_switch', label: slot });
}

export function cycleWeapon(state: GameState, dir: 1 | -1 = 1): void {
  const order: WeaponSlot[] = ['rifle', 'pistol', 'knife'];
  const current = state.player.weapon.pendingSlot ?? state.player.weapon.slot;
  const idx = order.indexOf(current);
  const next = order[(idx + dir + order.length) % order.length];
  switchWeapon(state, next);
}

function finalizeWeaponSwap(state: GameState): void {
  const w = state.player.weapon;
  const nextSlot = w.pendingSlot;
  if (!nextSlot) return;
  const spec = WEAPON_SPECS[nextSlot];
  const saved = w.slotAmmo[nextSlot];
  w.slot = nextSlot;
  w.pendingSlot = null;
  w.name = spec.name;
  w.caliber = spec.caliber;
  w.magSize = saved.magSize;
  w.ammoInMag = saved.ammoInMag;
  w.reserveAmmo = saved.reserveAmmo;
  w.reloadDuration = spec.reloadDuration;
  w.fireMode = nextSlot === 'rifle' ? state.loadout.fireMode : nextSlot === 'pistol' ? 'SEMI' : 'AUTO';
  w.fireRate = nextSlot === 'rifle' ? getFireRateForMode(state.loadout.fireMode) : spec.fireRate;
  w.cooldown = 0.08;
  w.spread = spec.baseSpread;
  w.muzzleFlashTimer = 0;
}

function pushDirectionalIndicator(
  state: GameState,
  worldX: number,
  worldZ: number,
  kind: 'damage' | 'gunfire'
): void {
  // Replace existing very-close ping of same kind so screen edge stays crisp and uncluttered
  if (kind === 'gunfire') {
    for (let i = 0; i < state.damageIndicators.length; i++) {
      const ind = state.damageIndicators[i];
      if (ind.kind === 'gunfire' && Math.hypot(ind.worldX - worldX, ind.worldZ - worldZ) < 6.5) {
        ind.worldX = worldX;
        ind.worldZ = worldZ;
        ind.life = 0.72;
        ind.maxLife = 0.72;
        return;
      }
    }
  }
  const maxLife = kind === 'damage' ? 1.15 : 0.78;
  state.damageIndicators.push({
    id: state.nextIndicatorId++,
    worldX,
    worldZ,
    kind,
    life: maxLife,
    maxLife,
  });
  if (state.damageIndicators.length > 7) {
    state.damageIndicators.shift();
  }
}

export function rotateView(state: GameState, deltaYaw: number, deltaPitch: number): void {
  const adsScale = 1 - state.player.weapon.adsProgress * 0.45;
  state.player.yaw += deltaYaw * adsScale;
  state.player.pitch = clamp(state.player.pitch + deltaPitch * adsScale, -MAX_PITCH, MAX_PITCH);
}

function pushKillFeed(
  state: GameState,
  killer: string,
  victim: string,
  isHeadshot: boolean,
  isPlayerKiller: boolean,
  isZone: boolean
): void {
  state.killFeed.unshift({
    id: state.nextKillFeedId++,
    killer,
    victim,
    isHeadshot,
    isPlayerKiller,
    isZone,
    age: 0,
  });
  if (state.killFeed.length > 5) {
    state.killFeed.length = 5;
  }
}

function pushSoundPing(state: GameState, x: number, z: number, faction: 'enemy' | 'ally'): void {
  state.soundPings.push({
    id: state.nextPingId++,
    x,
    z,
    life: 2.2,
    maxLife: 2.2,
    faction,
  });
  if (state.soundPings.length > 18) {
    state.soundPings.shift();
  }
}

function rayIntersectAABB(
  origin: Vec3,
  dir: Vec3,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number
): { dist: number; normal: Vec3 } | null {
  let tmin = -Infinity;
  let tmax = Infinity;
  let hitNormal: Vec3 = { x: 0, y: 1, z: 0 };

  const axes: Array<{ o: number; d: number; min: number; max: number; nx: number; ny: number; nz: number }> = [
    { o: origin.x, d: dir.x, min: minX, max: maxX, nx: 1, ny: 0, nz: 0 },
    { o: origin.y, d: dir.y, min: minY, max: maxY, nx: 0, ny: 1, nz: 0 },
    { o: origin.z, d: dir.z, min: minZ, max: maxZ, nx: 0, ny: 0, nz: 1 },
  ];

  for (const a of axes) {
    if (Math.abs(a.d) < 1e-7) {
      if (a.o < a.min || a.o > a.max) return null;
    } else {
      let t1 = (a.min - a.o) / a.d;
      let t2 = (a.max - a.o) / a.d;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        hitNormal = { x: a.nx * sign, y: a.ny * sign, z: a.nz * sign };
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }

  if (tmin >= 0 && tmin <= maxDist) {
    return { dist: tmin, normal: hitNormal };
  }
  return null;
}

function rayIntersectSphere(origin: Vec3, dir: Vec3, center: Vec3, radius: number, maxDist: number): number | null {
  const ocX = origin.x - center.x;
  const ocY = origin.y - center.y;
  const ocZ = origin.z - center.z;
  const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t >= 0 && t <= maxDist) return t;
  return null;
}

function resolveCircleVsWall(pos: Vec3, radius: number, wall: WallDef, bodyHeight = 1.65): void {
  if (!wall.collidable) return;
  // Respect vertical separation so entities can walk under bridges or above low walls on upper decks
  if (pos.y >= wall.y + wall.h - 0.1 || pos.y + bodyHeight <= wall.y + 0.06) return;

  const minX = wall.x - wall.w * 0.5;
  const maxX = wall.x + wall.w * 0.5;
  const minZ = wall.z - wall.d * 0.5;
  const maxZ = wall.z + wall.d * 0.5;

  const closestX = clamp(pos.x, minX, maxX);
  const closestZ = clamp(pos.z, minZ, maxZ);
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq < radius * radius) {
    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const push = radius - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    } else {
      const leftPen = Math.abs(pos.x - minX);
      const rightPen = Math.abs(maxX - pos.x);
      const backPen = Math.abs(pos.z - minZ);
      const frontPen = Math.abs(maxZ - pos.z);
      const m = Math.min(leftPen, rightPen, backPen, frontPen);
      if (m === leftPen) pos.x = minX - radius;
      else if (m === rightPen) pos.x = maxX + radius;
      else if (m === backPen) pos.z = minZ - radius;
      else pos.z = maxZ + radius;
    }
  }
}

function getBunkerCeilingY(x: number, z: number, currentY: number, isBunker: boolean): number | null {
  if (!isBunker || currentY > 5.8) return null;
  // Side tunnel wings (|x| >= 18) have solid concrete roof slab at y = 5.9 (bottom face)
  if (Math.abs(x) >= 18.0 && z >= -34 && z <= 32) return 5.88;
  // Partial central soffit roofs at zBand = -25 ([-32..-18]) and zBand = +11 ([4..18])
  if ((z >= -32 && z <= -18) || (z >= 4 && z <= 18)) return 5.96;
  return null;
}

function clampEntityToArena(pos: Vec3, radius: number, state: GameState, bodyHeight = 1.65): void {
  const pad = radius + 0.7;
  // Two solver iterations prevent corner squeezing / wall clipping even on fast frames or slides
  for (let iter = 0; iter < 2; iter++) {
    pos.x = clamp(pos.x, -state.arenaHalfWidth + pad, state.arenaHalfWidth - pad);
    pos.z = clamp(pos.z, -state.arenaHalfDepth + pad, state.arenaHalfDepth - pad);
    for (let i = 0; i < state.walls.length; i++) {
      resolveCircleVsWall(pos, radius, state.walls[i], bodyHeight);
    }
  }
  const ceilY = getBunkerCeilingY(pos.x, pos.z, pos.y, state.stageTheme === 'underground_bunker');
  if (ceilY !== null && pos.y + bodyHeight > ceilY) {
    pos.y = Math.max(0, ceilY - bodyHeight);
  }
}

function rayIntersectFloorZones(origin: Vec3, dir: Vec3, floorZones: FloorZone[], maxDist: number): { dist: number; normal: Vec3 } | null {
  let best: { dist: number; normal: Vec3 } | null = null;
  let bestDist = maxDist;
  for (let i = 0; i < floorZones.length; i++) {
    const fz = floorZones[i];
    if (fz.slopeAxis) continue; // elevated flat decks
    const hit = rayIntersectAABB(
      origin,
      dir,
      fz.x - fz.w * 0.5,
      0,
      fz.z - fz.d * 0.5,
      fz.x + fz.w * 0.5,
      fz.yStart,
      fz.z + fz.d * 0.5,
      bestDist
    );
    if (hit && hit.dist < bestDist) {
      bestDist = hit.dist;
      best = hit;
    }
  }
  return best;
}

function clampShotToWalls(origin: Vec3, desiredEnd: Vec3, walls: WallDef[], floorZones: FloorZone[]): { end: Vec3; hitWall: boolean; normal: Vec3; material: 'concrete' | 'metal' | 'wood' } {
  const dx = desiredEnd.x - origin.x;
  const dy = desiredEnd.y - origin.y;
  const dz = desiredEnd.z - origin.z;
  const maxDist = Math.hypot(dx, dy, dz);
  if (maxDist < 0.05) return { end: desiredEnd, hitWall: false, normal: { x: 0, y: 1, z: 0 }, material: 'concrete' };
  const dir: Vec3 = { x: dx / maxDist, y: dy / maxDist, z: dz / maxDist };

  let bestDist = maxDist;
  let hitWall = false;
  let hitNormal: Vec3 = { x: 0, y: 1, z: 0 };
  let mat: 'concrete' | 'metal' | 'wood' = 'concrete';

  const fzHit = rayIntersectFloorZones(origin, dir, floorZones, bestDist);
  if (fzHit && fzHit.dist < bestDist) {
    bestDist = fzHit.dist;
    hitWall = true;
    hitNormal = fzHit.normal;
    mat = 'concrete';
  }
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!w.blocksBullets) continue;
    const h = rayIntersectAABB(
      origin,
      dir,
      w.x - w.w * 0.5,
      w.y,
      w.z - w.d * 0.5,
      w.x + w.w * 0.5,
      w.y + w.h,
      w.z + w.d * 0.5,
      bestDist
    );
    if (h && h.dist < bestDist) {
      bestDist = h.dist;
      hitWall = true;
      hitNormal = h.normal;
      mat = mapWallToHitMaterial(w.material);
    }
  }
  return {
    end: hitWall ? { x: origin.x + dir.x * bestDist, y: origin.y + dir.y * bestDist, z: origin.z + dir.z * bestDist } : desiredEnd,
    hitWall,
    normal: hitNormal,
    material: mat,
  };
}

function lineOfSightClear(origin: Vec3, target: Vec3, walls: WallDef[]): boolean {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.01) return true;
  const dir: Vec3 = { x: dx / dist, y: dy / dist, z: dz / dist };

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!w.blocksBullets) continue;
    const hit = rayIntersectAABB(
      origin,
      dir,
      w.x - w.w * 0.5,
      w.y,
      w.z - w.d * 0.5,
      w.x + w.w * 0.5,
      w.y + w.h,
      w.z + w.d * 0.5,
      dist - 0.1
    );
    if (hit) return false;
  }
  return true;
}

/** Find a distinct tactical cover point avoiding positions already occupied by other NPCs! */
function findNearbyCover(
  pos: Vec3,
  threatPos: Vec3,
  walls: WallDef[],
  halfW: number,
  halfD: number,
  occupiedPositions: Vec3[] = []
): Vec3 | null {
  let bestScore = Infinity;
  let bestPos: Vec3 | null = null;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!w.collidable || w.h < 0.85 || w.w > 22 || w.d > 22) continue;
    if (Math.abs(w.y - pos.y) > 2.2) continue;
    const dist = Math.hypot(w.x - pos.x, w.z - pos.z);
    if (dist < 1.2 || dist > 18) continue;

    const tdx = w.x - threatPos.x;
    const tdz = w.z - threatPos.z;
    const tlen = Math.hypot(tdx, tdz) || 1;
    const nx = tdx / tlen;
    const nz = tdz / tlen;

    // Slight lateral spread per-cover edge so two NPCs behind wide walls take opposite corners
    const perpX = -nz;
    const perpZ = nx;
    const edgeSpan = Math.min(w.w, w.d) < 3 ? 0 : (Math.sin(pos.x * 1.7 + pos.z) > 0 ? 1 : -1) * Math.min(1.6, Math.max(w.w, w.d) * 0.25);

    const coverX = clamp(w.x + nx * (Math.max(w.w, w.d) * 0.5 + 1.05) + perpX * edgeSpan, -halfW + 1.6, halfW - 1.6);
    const coverZ = clamp(w.z + nz * (Math.max(w.w, w.d) * 0.5 + 1.05) + perpZ * edgeSpan, -halfD + 1.6, halfD - 1.6);

    // Penalize cover already claimed by another soldier so squads spread naturally across the map!
    let crowdPenalty = 0;
    for (let k = 0; k < occupiedPositions.length; k++) {
      const op = occupiedPositions[k];
      const od = Math.hypot(coverX - op.x, coverZ - op.z);
      if (od < 3.4) {
        crowdPenalty += (3.4 - od) * 6.5;
      }
    }

    const moveDist = Math.hypot(coverX - pos.x, coverZ - pos.z);
    const score = moveDist + crowdPenalty + (w.h <= 1.45 ? -2.2 : 0.7);
    if (score < bestScore) {
      bestScore = score;
      bestPos = { x: coverX, y: w.y, z: coverZ };
    }
  }
  return bestPos;
}

export function triggerReload(state: GameState): void {
  const w = state.player.weapon;
  if (w.slot === 'knife' || w.pendingSlot !== null) return;
  if (w.reloading || w.ammoInMag >= w.magSize || w.reserveAmmo <= 0) return;
  w.reloading = true;
  w.reloadProgress = 0;
  w.burstRemaining = 0;
  state.events.push({ type: 'reload', label: w.slot });
}

function applyLootPickup(state: GameState, item: LootItem): boolean {
  const p = state.player;
  const w = p.weapon;
  if (item.kind === 'armor_plate') {
    if (p.armor >= p.maxArmor) return false;
    p.armor = Math.min(p.maxArmor, p.armor + 50);
    state.events.push({ type: 'pickup', label: 'ARMOR +50', value: 50 });
  } else if (item.kind === 'medkit') {
    if (p.hp >= p.maxHp) return false;
    p.hp = Math.min(p.maxHp, p.hp + 45);
    state.events.push({ type: 'pickup', label: 'MEDKIT +45', value: 45 });
  } else {
    // ammo_box refills both rifle & pistol reserves
    w.slotAmmo.rifle.reserveAmmo += 60;
    w.slotAmmo.pistol.reserveAmmo += 24;
    if (w.slot === 'rifle') w.reserveAmmo += 60;
    if (w.slot === 'pistol') w.reserveAmmo += 24;
    state.events.push({ type: 'pickup', label: 'AMMO +60', value: 60 });
  }
  item.collected = true;
  return true;
}

function applyPlayerDamage(state: GameState, rawDmg: number, sourceX: number, sourceZ: number, caller: string): void {
  const p = state.player;
  const prevArmor = p.armor;
  let hpDmg = rawDmg;

  if (p.armor > 0) {
    const absorbed = Math.min(p.armor, rawDmg * 0.78);
    p.armor = Math.max(0, p.armor - absorbed);
    hpDmg = rawDmg - absorbed;
    if (prevArmor > 0 && p.armor === 0) {
      p.armorBreakFlash = 1.0;
      state.screenShake = Math.min(1, state.screenShake + 0.45);
      state.events.push({ type: 'armor_break' });
    }
  }

  p.hp = Math.max(0, p.hp - hpDmg);
  p.damageFlash = Math.min(1, p.damageFlash + 0.65);
  p.regenDelayTimer = state.mode === 'battle_royale' ? 5.2 : 3.2;

  const dirYaw = Math.atan2(sourceX - p.position.x, sourceZ - p.position.z);
  p.lastDamageDirYaw = dirYaw;
  pushDirectionalIndicator(state, sourceX, sourceZ, 'damage');

  const sideSign = Math.sin(dirYaw - p.yaw) >= 0 ? -1 : 1;
  p.damageRoll = clamp(p.damageRoll + sideSign * (0.036 + Math.random() * 0.016), -0.078, 0.078);
  state.screenShake = Math.min(1, state.screenShake + 0.36);
  state.events.push({ type: 'damage', value: rawDmg });

  if (p.hp <= 42 && p.heartbeatTimer <= 0.15) {
    p.heartbeatTimer = 0.85;
    state.events.push({ type: 'heartbeat', value: 1 - p.hp / 100 });
  }

  if (p.hp <= 0) {
    state.placement = state.aliveCount;
    pushKillFeed(state, caller, 'YOU', false, false, false);
    state.phase = 'game_over';
    state.events.push({ type: 'game_over' });
  }
}

function updateAliveCount(state: GameState): void {
  let aliveEnemies = 0;
  for (let i = 0; i < state.enemies.length; i++) {
    if (state.enemies[i].alive) aliveEnemies++;
  }
  const playerAlive = state.player.hp > 0 ? 1 : 0;
  state.aliveCount = aliveEnemies + playerAlive;
}

function eliminateEnemy(
  state: GameState,
  victim: EnemyEntity,
  killerName: string,
  endPos: Vec3,
  hitNormal: Vec3,
  isHead: boolean,
  byPlayer: boolean,
  isZone = false
): void {
  if (!victim.alive) return;
  victim.alive = false;
  victim.hp = 0;
  victim.telegraphTimer = 0;
  victim.muzzleFlashTimer = 0;
  victim.movingSpeed = 0;
  state.kills += byPlayer ? 1 : state.mode === 'squad_assault' ? 1 : 0;

  updateAliveCount(state);
  pushKillFeed(state, killerName, victim.callsign, isHead, byPlayer, isZone);

  if (byPlayer) {
    state.combo += 1;
    state.comboTimer = COMBO_WINDOW;
    const mult = Math.min(5, state.combo);
    const pts = Math.round((victim.scoreValue + (isHead ? 75 : 0)) * (1 + (mult - 1) * 0.25));
    state.score += pts;
    state.totalScore += pts;
    state.hitMarkerTimer = 0.28;
    state.hitMarkerType = 'kill';

    // Battle Royale kill siphon keeps fast-paced solo action exciting
    if (state.mode === 'battle_royale') {
      state.player.weapon.reserveAmmo += 30;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 20);
    }

    state.events.push({
      type: 'kill',
      position: endPos,
      normal: hitNormal,
      material: 'target',
      value: pts,
      label: isHead ? 'HEADSHOT' : 'ELIMINATED',
    });
  } else if (state.mode === 'squad_assault') {
    state.events.push({
      type: 'kill',
      position: endPos,
      normal: hitNormal,
      material: 'target',
      value: 0,
      label: 'SQUAD ASSIST',
    });
  }

  // Victory checks
  if (state.phase === 'playing') {
    if (state.mode === 'battle_royale') {
      if (state.aliveCount <= 1 && state.player.hp > 0) {
        state.placement = 1;
        state.score += 1500;
        state.totalScore += 1500;
        state.phase = 'stage_clear';
        state.events.push({ type: 'stage_clear', value: 1500 });
      }
    } else if (state.kills >= state.totalEnemies) {
      const timeBonus = Math.max(0, Math.round((state.parTimeSec - state.elapsedSec) * 15));
      state.score += timeBonus;
      state.totalScore += timeBonus;
      state.phase = 'stage_clear';
      state.events.push({ type: 'stage_clear', value: timeBonus });
    }
  }
}

function fireWeapon(state: GameState): void {
  const p = state.player;
  const w = p.weapon;

  if (w.pendingSlot !== null || w.equipProgress < 0.72 || w.reloading || w.cooldown > 0) return;

  // --- Tactical Knife Melee Slash ---
  if (w.slot === 'knife') {
    w.cooldown = 1 / WEAPON_SPECS.knife.fireRate;
    w.meleeSwingTimer = w.meleeSwingDuration;
    state.events.push({ type: 'melee_swing' });
    state.screenShake = Math.min(1, state.screenShake + 0.14);

    const fwd = getForwardVector(p.yaw, p.pitch);
    const eye: Vec3 = { x: p.position.x, y: p.position.y + p.eyeHeight, z: p.position.z };
    let bestE: EnemyEntity | null = null;
    let bestD = 2.65;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;
      const dx = e.position.x - eye.x;
      const dy = e.position.y + 1.0 - eye.y;
      const dz = e.position.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > bestD) continue;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / Math.max(0.01, dist);
      if (dot > 0.55) {
        bestD = dist;
        bestE = e;
      }
    }
    if (bestE) {
      const isCrit = bestD < 1.85;
      const dmg = isCrit ? WEAPON_SPECS.knife.headDamage : WEAPON_SPECS.knife.bodyDamage;
      bestE.hp -= dmg;
      bestE.hitFlashTimer = 0.14;
      bestE.hitReactionTimer = 0.25;
      const hitPos = { x: bestE.position.x, y: bestE.position.y + 1.15, z: bestE.position.z };
      const hitNorm = { x: -fwd.x, y: 0, z: -fwd.z };
      state.shotsHit += 1;
      state.events.push({ type: isCrit ? 'headshot' : 'hit', position: hitPos, normal: hitNorm, material: 'target', value: dmg });
      if (bestE.hp <= 0) {
        eliminateEnemy(state, bestE, 'YOU', hitPos, hitNorm, isCrit, true);
      } else {
        state.hitMarkerTimer = 0.18;
        state.hitMarkerType = isCrit ? 'headshot' : 'body';
      }
    }
    return;
  }

  const spec = WEAPON_SPECS[w.slot];
  if (w.ammoInMag <= 0) {
    w.cooldown = 0.28;
    w.burstRemaining = 0;
    state.events.push({ type: 'empty_click' });
    triggerReload(state);
    return;
  }

  w.ammoInMag -= 1;
  w.slotAmmo[w.slot].ammoInMag = w.ammoInMag;
  w.cooldown = 1 / w.fireRate;
  w.muzzleFlashTimer = w.slot === 'pistol' ? 0.032 : 0.055;
  w.recoilKick = Math.min(1, w.recoilKick + (w.slot === 'pistol' ? 0.58 : w.fireMode === 'BURST' ? 0.62 : 0.78));
  w.boltBlowback = 1;
  if (w.slot === 'rifle') {
    w.barrelHeat = Math.min(1, w.barrelHeat + 0.15);
  }
  state.shotsFired += 1;
  state.screenShake = Math.min(1, state.screenShake + (w.slot === 'pistol' ? 0.12 : 0.24));

  const isSuppressed = w.slot === 'pistol' || (w.slot === 'rifle' && state.loadout.suppressor);
  const opticBonus =
    w.slot === 'rifle'
      ? w.optic === 'scope_2x'
        ? 0.72
        : w.optic === 'holo'
          ? 0.84
          : 1.0
      : 1.0;
  const supMult = isSuppressed && w.slot === 'rifle' ? 0.82 : 1.0;
  const adsMult = (1 - w.adsProgress * 0.58) * opticBonus * supMult;
  const pitchKick = (spec.recoilPitch + Math.random() * (w.slot === 'pistol' ? 0.005 : 0.008)) * adsMult;
  const yawKick = (Math.random() - 0.5) * spec.recoilYaw * adsMult;
  p.pitch = clamp(p.pitch + pitchKick * 0.62, -MAX_PITCH, MAX_PITCH);
  p.yaw += yawKick * 0.52;
  w.recoilPitch = Math.min(0.095, w.recoilPitch + pitchKick);
  w.recoilYaw = clamp(w.recoilYaw + yawKick, -0.055, 0.055);

  const eyeOrigin: Vec3 = {
    x: p.position.x + p.leanOffsetX,
    y: p.position.y + p.eyeHeight,
    z: p.position.z + p.leanOffsetZ,
  };

  const spreadYaw = (Math.random() - 0.5) * 2 * w.spread;
  const spreadPitch = (Math.random() - 0.5) * 2 * w.spread;
  const dir = getForwardVector(p.yaw + spreadYaw, p.pitch + spreadPitch);

  const MAX_RANGE = 135;
  let closestDist = MAX_RANGE;
  let hitKind: 'none' | 'wall' | 'enemy_body' | 'enemy_head' = 'none';
  let hitWallMat: 'concrete' | 'metal' | 'wood' = 'concrete';
  let hitNormal: Vec3 = { x: 0, y: 1, z: 0 };
  let hitEnemy: EnemyEntity | null = null;

  // Ground ray hit
  if (dir.y < -1e-4) {
    const tGround = -eyeOrigin.y / dir.y;
    if (tGround > 0 && tGround < closestDist) {
      closestDist = tGround;
      hitKind = 'wall';
      hitWallMat = 'concrete';
      hitNormal = { x: 0, y: 1, z: 0 };
    }
  }

  // Elevated concrete decks / slab faces hit check (prevents shooting through surface deck!)
  const deckHit = rayIntersectFloorZones(eyeOrigin, dir, state.floorZones, closestDist);
  if (deckHit && deckHit.dist < closestDist) {
    closestDist = deckHit.dist;
    hitKind = 'wall';
    hitWallMat = 'concrete';
    hitNormal = deckHit.normal;
  }

  for (let i = 0; i < state.walls.length; i++) {
    const wall = state.walls[i];
    if (!wall.blocksBullets) continue;
    const hit = rayIntersectAABB(
      eyeOrigin,
      dir,
      wall.x - wall.w * 0.5,
      wall.y,
      wall.z - wall.d * 0.5,
      wall.x + wall.w * 0.5,
      wall.y + wall.h,
      wall.z + wall.d * 0.5,
      closestDist
    );
    if (hit && hit.dist < closestDist) {
      closestDist = hit.dist;
      hitKind = 'wall';
      hitWallMat = mapWallToHitMaterial(wall.material);
      hitNormal = hit.normal;
    }
  }

  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!e.alive) continue;
    // Lower head/body hitboxes dynamically when enemy crouches behind cover!
    const crouchDrop = e.crouchAmount * 0.38;
    const headCenter: Vec3 = {
      x: e.position.x,
      y: e.position.y + ENEMY_HEAD_CENTER_Y - crouchDrop,
      z: e.position.z,
    };
    const tHead = rayIntersectSphere(eyeOrigin, dir, headCenter, ENEMY_HEAD_RADIUS, closestDist);
    if (tHead !== null && tHead < closestDist) {
      closestDist = tHead;
      hitKind = 'enemy_head';
      hitEnemy = e;
      hitNormal = { x: -dir.x, y: -dir.y, z: -dir.z };
      continue;
    }

    const tBody = rayIntersectAABB(
      eyeOrigin,
      dir,
      e.position.x - ENEMY_RADIUS,
      e.position.y,
      e.position.z - ENEMY_RADIUS,
      e.position.x + ENEMY_RADIUS,
      e.position.y + ENEMY_BODY_HEIGHT - crouchDrop,
      e.position.z + ENEMY_RADIUS,
      closestDist
    );
    if (tBody && tBody.dist < closestDist) {
      closestDist = tBody.dist;
      hitKind = 'enemy_body';
      hitEnemy = e;
      hitNormal = tBody.normal;
    }
  }

  const endPos: Vec3 = {
    x: eyeOrigin.x + dir.x * closestDist,
    y: eyeOrigin.y + dir.y * closestDist,
    z: eyeOrigin.z + dir.z * closestDist,
  };

  const rightX = Math.cos(p.yaw);
  const rightZ = -Math.sin(p.yaw);
  const muzzleOrigin: Vec3 = {
    x: eyeOrigin.x + dir.x * 0.72 + rightX * (w.adsProgress > 0.65 ? 0 : 0.14),
    y: eyeOrigin.y + dir.y * 0.72 - (w.adsProgress > 0.65 ? 0.045 : 0.12),
    z: eyeOrigin.z + dir.z * 0.72 + rightZ * (w.adsProgress > 0.65 ? 0 : 0.14),
  };

  state.tracers.push({
    id: state.nextTracerId++,
    origin: muzzleOrigin,
    end: endPos,
    life: 0.065,
    maxLife: 0.065,
    faction: 'player',
    hitMaterial: hitKind === 'wall' ? hitWallMat : hitKind !== 'none' ? 'target' : 'none',
    hitNormal,
  });

  state.events.push({
    type: 'shoot',
    position: muzzleOrigin,
    label: w.slot === 'rifle' && state.loadout.suppressor ? 'rifle_sup' : w.slot,
    value: w.ammoInMag,
  });

  if (hitKind === 'wall') {
    state.events.push({ type: 'hit', position: endPos, normal: hitNormal, material: hitWallMat });
  } else if (hitEnemy) {
    state.shotsHit += 1;
    const isHead = hitKind === 'enemy_head';
    const dmg = isHead ? spec.headDamage : spec.bodyDamage;
    hitEnemy.hp -= dmg;
    hitEnemy.hitFlashTimer = 0.12;
    hitEnemy.hitReactionTimer = 0.22;
    hitEnemy.evadeTimer = 1.6;
    // Taking fire triggers immediate tactical cover dash!
    if (hitEnemy.aiState === 'peek_fire' || hitEnemy.aiState === 'advance') {
      const c = findNearbyCover(hitEnemy.position, p.position, state.walls, state.arenaHalfWidth, state.arenaHalfDepth);
      if (c) {
        hitEnemy.coverPos = c;
        hitEnemy.moveTarget = c;
        hitEnemy.aiState = 'move_to_cover';
        hitEnemy.stateTimer = 1.8;
      } else {
        hitEnemy.aiState = 'flank';
        hitEnemy.stateTimer = 1.1;
      }
    }

    if (isHead) {
      state.headshots += 1;
      state.events.push({ type: 'headshot', position: endPos, normal: hitNormal, material: 'target', value: dmg });
    } else {
      state.events.push({ type: 'hit', position: endPos, normal: hitNormal, material: 'target', value: dmg });
    }

    if (hitEnemy.hp <= 0) {
      eliminateEnemy(state, hitEnemy, 'YOU', endPos, hitNormal, isHead, true);
    } else {
      state.hitMarkerTimer = isHead ? 0.22 : 0.13;
      state.hitMarkerType = isHead ? 'headshot' : 'body';
    }
  }

  w.spread = Math.min(0.068, w.spread + (w.adsProgress > 0.5 ? 0.0038 : 0.01));

  if (w.ammoInMag === 0 && w.reserveAmmo > 0) {
    triggerReload(state);
  }
}

function updateAmbientBattlefield(state: GameState, dt: number): void {
  if (state.stageTheme === 'underground_bunker') return;

  state.ambientTimer -= dt;
  if (state.ambientTimer <= 0) {
    state.ambientTimer = 1.2 + Math.random() * 2.4;
    const fromLeft = Math.random() > 0.5;
    const zPos = -46 - Math.random() * 48;
    const start: Vec3 = {
      x: fromLeft ? -55 - Math.random() * 15 : 55 + Math.random() * 15,
      y: 2 + Math.random() * 7,
      z: zPos,
    };
    const end: Vec3 = {
      x: fromLeft ? 15 + Math.random() * 35 : -15 - Math.random() * 35,
      y: 6 + Math.random() * 12,
      z: zPos + (Math.random() - 0.5) * 18,
    };
    state.tracers.push({
      id: state.nextTracerId++,
      origin: start,
      end,
      life: 0.24,
      maxLife: 0.24,
      faction: 'ambient',
    });
  }

  state.explosionTimer -= dt;
  if (state.explosionTimer <= 0) {
    state.explosionTimer = 6.5 + Math.random() * 6.5;
    const angle = (Math.random() - 0.5) * Math.PI * 1.1;
    const dist = 54 + Math.random() * 34;
    state.events.push({
      type: 'explosion',
      position: {
        x: Math.sin(angle) * dist,
        y: 0.5,
        z: -Math.cos(angle) * dist,
      },
    });
  }
}

function updateSafeZone(state: GameState, dt: number): void {
  if (state.mode !== 'battle_royale' || state.phase !== 'playing') {
    state.inZoneGas = false;
    state.zoneGasIntensity = damp(state.zoneGasIntensity, 0, 6, dt);
    return;
  }

  const sz = state.safeZone;
  sz.phaseTimer -= dt;

  if (!sz.shrinking) {
    if (sz.phaseTimer <= 0) {
      sz.shrinking = true;
      sz.startRadius = sz.currentRadius;
      sz.phaseTimer = Math.max(12, 22 - sz.phase * 2);
    }
  } else {
    const duration = Math.max(12, 22 - sz.phase * 2);
    const shrinkRate = dt / duration;
    sz.currentRadius = Math.max(sz.targetRadius, sz.currentRadius - (sz.startRadius - sz.targetRadius) * shrinkRate);
    sz.centerX = damp(sz.centerX, sz.targetCenterX, 0.35, dt);
    sz.centerZ = damp(sz.centerZ, sz.targetCenterZ, 0.35, dt);

    if (sz.phaseTimer <= 0 || sz.currentRadius <= sz.targetRadius + 0.15) {
      sz.currentRadius = sz.targetRadius;
      sz.centerX = sz.targetCenterX;
      sz.centerZ = sz.targetCenterZ;
      sz.shrinking = false;
      if (sz.phase < sz.maxPhases) {
        sz.phase += 1;
        sz.phaseTimer = 11;
        sz.damagePerSec = 3.5 + sz.phase * 2.2;
        sz.targetRadius = Math.max(8.5, sz.currentRadius * 0.56);
        const shift = sz.currentRadius * 0.25;
        sz.targetCenterX = clamp(sz.centerX + (Math.random() - 0.5) * shift, -state.arenaHalfWidth * 0.5, state.arenaHalfWidth * 0.5);
        sz.targetCenterZ = clamp(sz.centerZ + (Math.random() - 0.5) * shift, -state.arenaHalfDepth * 0.5, state.arenaHalfDepth * 0.5);
      } else {
        sz.phaseTimer = 99;
      }
    }
  }

  // Player zone gas damage
  const pd = Math.hypot(state.player.position.x - sz.centerX, state.player.position.z - sz.centerZ);
  state.inZoneGas = pd > sz.currentRadius;
  state.zoneGasIntensity = damp(state.zoneGasIntensity, state.inZoneGas ? 1 : 0, 5, dt);
  if (state.inZoneGas) {
    state.player.hp = Math.max(0, state.player.hp - sz.damagePerSec * dt);
    state.player.regenDelayTimer = 2.0;
    if (state.player.hp <= 0) {
      state.placement = state.aliveCount;
      state.phase = 'game_over';
      state.events.push({ type: 'game_over' });
    }
  }
}

function updateNpcSteerTo(
  pos: Vec3,
  vel: Vec3,
  target: Vec3,
  desiredSpeed: number,
  currentYaw: number,
  dt: number,
  state: GameState,
  selfId: string,
  allBodies: Array<{ id: string; position: Vec3 }>
): { speed: number; yaw: number } {
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);
  let targetVx = 0;
  let targetVz = 0;
  if (dist > 0.35) {
    const spd = Math.min(desiredSpeed, dist * 3.0);
    targetVx = (dx / dist) * spd;
    targetVz = (dz / dist) * spd;
  }

  // Personal-space separation force so soldiers NEVER overlap or clump into robotic blobs!
  let sepX = 0;
  let sepZ = 0;
  const sepRadius = 2.65;
  for (let i = 0; i < allBodies.length; i++) {
    const b = allBodies[i];
    if (b.id === selfId) continue;
    if (Math.abs(b.position.y - pos.y) > 2.2) continue;
    const rx = pos.x - b.position.x;
    const rz = pos.z - b.position.z;
    const d = Math.hypot(rx, rz);
    if (d > 0.01 && d < sepRadius) {
      const push = (sepRadius - d) / sepRadius;
      sepX += (rx / d) * push * 4.2;
      sepZ += (rz / d) * push * 4.2;
    }
  }
  targetVx += sepX;
  targetVz += sepZ;

  const capSpeed = Math.max(desiredSpeed, 2.2);
  const tMag = Math.hypot(targetVx, targetVz);
  if (tMag > capSpeed && desiredSpeed > 0.1) {
    targetVx = (targetVx / tMag) * capSpeed;
    targetVz = (targetVz / tMag) * capSpeed;
  }

  vel.x = damp(vel.x, targetVx, 11, dt);
  vel.z = damp(vel.z, targetVz, 11, dt);
  pos.x += vel.x * dt;
  pos.z += vel.z * dt;
  clampEntityToArena(pos, NPC_RADIUS, state);
  pos.y = sampleGroundY(pos.x, pos.z, pos.y, state.floorZones);

  const speed = Math.hypot(vel.x, vel.z);
  let nextYaw = currentYaw;
  if (speed > 0.45) {
    const travelYaw = Math.atan2(vel.x, vel.z);
    nextYaw = dampAngle(currentYaw, travelYaw, 10.5, dt);
  }
  return { speed, yaw: nextYaw };
}

function updateAlliesAndEnemies(state: GameState, dt: number, isTitleDemo: boolean): void {
  const p = state.player;
  const playerChest: Vec3 = {
    x: p.position.x,
    y: p.position.y + p.eyeHeight * 0.78,
    z: p.position.z,
  };
  const isBR = state.mode === 'battle_royale';

  // Build shared separation & cover-claim lists so all soldiers fan out realistically
  const allBodies: Array<{ id: string; position: Vec3 }> = [];
  const claimedCovers: Vec3[] = [];
  for (let i = 0; i < state.allies.length; i++) {
    if (state.allies[i].alive) {
      allBodies.push({ id: state.allies[i].id, position: state.allies[i].position });
      if (state.allies[i].coverPos) claimedCovers.push(state.allies[i].coverPos!);
    }
  }
  for (let i = 0; i < state.enemies.length; i++) {
    if (state.enemies[i].alive && state.enemies[i].isSoldier) {
      allBodies.push({ id: state.enemies[i].id, position: state.enemies[i].position });
      if (state.enemies[i].coverPos) claimedCovers.push(state.enemies[i].coverPos!);
    }
  }

  // --- Update Allied Tactical Squad NPCs (Squad Assault mode) ---
  for (let i = 0; i < state.allies.length; i++) {
    const ally = state.allies[i];
    if (ally.hitFlashTimer > 0) ally.hitFlashTimer = Math.max(0, ally.hitFlashTimer - dt);
    if (ally.hitReactionTimer > 0) ally.hitReactionTimer = Math.max(0, ally.hitReactionTimer - dt);
    if (ally.muzzleFlashTimer > 0) ally.muzzleFlashTimer = Math.max(0, ally.muzzleFlashTimer - dt);
    if (!ally.alive) continue;

    if (ally.hp < ally.maxHp) ally.hp = Math.min(ally.maxHp, ally.hp + 5 * dt);

    if (ally.isReloading) {
      ally.reloadTimer -= dt;
      if (ally.reloadTimer <= 0) {
        ally.isReloading = false;
        ally.magAmmo = 16;
        ally.aiState = 'peek_fire';
        ally.stateTimer = 1.4;
      }
    }

    let bestEnemy: EnemyEntity | null = null;
    let bestDist = 42;
    const allyEye: Vec3 = { x: ally.position.x, y: ally.position.y + 1.48 - ally.crouchAmount * 0.35, z: ally.position.z };

    for (let j = 0; j < state.enemies.length; j++) {
      const e = state.enemies[j];
      if (!e.alive) continue;
      const eDist = Math.hypot(e.position.x - ally.position.x, e.position.z - ally.position.z);
      if (eDist < bestDist) {
        const eChest: Vec3 = { x: e.position.x, y: e.position.y + 1.15 - e.crouchAmount * 0.3, z: e.position.z };
        if (lineOfSightClear(allyEye, eChest, state.walls)) {
          bestDist = eDist;
          bestEnemy = e;
        }
      }
    }
    ally.targetEnemyId = bestEnemy ? bestEnemy.id : null;

    ally.stateTimer -= dt;
    ally.strafePhase += dt * 1.1;

    const anchorX = isTitleDemo
      ? ally.origin.x + Math.sin(ally.strafePhase * 0.4) * 5.0
      : p.position.x + ally.anchorOffset.x;
    const anchorZ = isTitleDemo
      ? ally.origin.z - 6 + Math.cos(ally.strafePhase * 0.3) * 4.0
      : p.position.z + ally.anchorOffset.z;
    const distAnchor = Math.hypot(anchorX - ally.position.x, anchorZ - ally.position.z);

    if (!ally.isReloading && ally.stateTimer <= 0) {
      if (distAnchor > 6.8 || !bestEnemy) {
        ally.aiState = 'advance';
        ally.moveTarget = { x: anchorX, y: p.position.y, z: anchorZ };
        ally.stateTimer = 1.4;
      } else if (ally.aiState === 'peek_fire') {
        const c = findNearbyCover(ally.position, bestEnemy.position, state.walls, state.arenaHalfWidth, state.arenaHalfDepth, claimedCovers);
        if (c) {
          ally.coverPos = c;
          claimedCovers.push(c);
          ally.moveTarget = c;
          ally.aiState = 'move_to_cover';
          ally.stateTimer = 1.6;
        } else {
          ally.aiState = 'in_cover';
          ally.stateTimer = 0.7;
        }
      } else if (ally.aiState === 'in_cover') {
        ally.aiState = 'peek_fire';
        ally.stateTimer = 1.4;
      } else {
        ally.aiState = 'peek_fire';
        ally.stateTimer = 1.5;
      }
    }

    let wantSpeed = 0;
    let targetCrouch = 0;
    let targetLean = 0;
    ally.isAiming = false;

    if (ally.isReloading) {
      wantSpeed = 0;
      targetCrouch = 0.92;
    } else if (ally.aiState === 'advance') {
      ally.moveTarget = { x: anchorX, y: p.position.y, z: anchorZ };
      wantSpeed = distAnchor > 2.2 ? 4.4 : 0;
      if (distAnchor <= 2.2 && bestEnemy) {
        ally.aiState = 'peek_fire';
        ally.stateTimer = 1.4;
      }
    } else if (ally.aiState === 'move_to_cover') {
      wantSpeed = 4.6;
      if (Math.hypot(ally.moveTarget.x - ally.position.x, ally.moveTarget.z - ally.position.z) < 0.85) {
        ally.aiState = 'in_cover';
        ally.stateTimer = 0.75 + Math.random() * 0.55;
      }
    } else if (ally.aiState === 'in_cover') {
      wantSpeed = 0;
      targetCrouch = 0.95;
    } else if (ally.aiState === 'peek_fire') {
      wantSpeed = 0;
      targetCrouch = 0.14;
      targetLean = i % 2 === 0 ? 0.55 : -0.55;
      ally.isAiming = Boolean(bestEnemy);
    }

    const res = updateNpcSteerTo(ally.position, ally.velocity, ally.moveTarget, wantSpeed, ally.yaw, dt, state, ally.id, allBodies);
    ally.movingSpeed = res.speed;
    ally.yaw = res.yaw;
    if (res.speed > 0.35) ally.stridePhase += dt * res.speed * 2.55;
    ally.crouchAmount = damp(ally.crouchAmount, targetCrouch, 9, dt);
    ally.leanAmount = damp(ally.leanAmount, targetLean, 9, dt);

    if (bestEnemy && (ally.isAiming || res.speed < 1.2) && !ally.isReloading) {
      const targetAim = Math.atan2(bestEnemy.position.x - ally.position.x, bestEnemy.position.z - ally.position.z);
      ally.aimYaw = dampAngle(ally.aimYaw, targetAim, 10, dt);
      if (res.speed < 0.5) ally.yaw = dampAngle(ally.yaw, targetAim, 4.5, dt);

      ally.fireTimer -= dt;
      if (ally.fireTimer <= 0 && ally.aiState === 'peek_fire') {
        ally.magAmmo -= 1;
        if (ally.magAmmo <= 0) {
          ally.isReloading = true;
          ally.reloadTimer = 1.6;
        }
        ally.fireTimer = 0.65 + Math.random() * 0.45;
        ally.muzzleFlashTimer = 0.08;
        const muzzle: Vec3 = {
          x: ally.position.x + Math.sin(ally.aimYaw) * 0.56,
          y: ally.position.y + 1.28 - ally.crouchAmount * 0.34,
          z: ally.position.z + Math.cos(ally.aimYaw) * 0.56,
        };
        const rawEndPos: Vec3 = {
          x: bestEnemy.position.x + (Math.random() - 0.5) * 0.65,
          y: bestEnemy.position.y + 1.15 - bestEnemy.crouchAmount * 0.3 + (Math.random() - 0.5) * 0.4,
          z: bestEnemy.position.z + (Math.random() - 0.5) * 0.45,
        };
        const allyShot = clampShotToWalls(muzzle, rawEndPos, state.walls, state.floorZones);
        const endPos = allyShot.end;
        state.tracers.push({
          id: state.nextTracerId++,
          origin: muzzle,
          end: endPos,
          life: 0.11,
          maxLife: 0.11,
          faction: 'ally',
        });
        state.events.push({ type: 'npc_shoot', position: muzzle, value: 0.5 });
        pushSoundPing(state, muzzle.x, muzzle.z, 'ally');

        if (!isTitleDemo && !allyShot.hitWall && Math.random() < 0.44) {
          bestEnemy.hp -= 12;
          bestEnemy.hitFlashTimer = 0.1;
          bestEnemy.hitReactionTimer = 0.16;
          if (bestEnemy.hp <= 0) {
            eliminateEnemy(state, bestEnemy, ally.callsign, endPos, { x: 0, y: 0, z: 1 }, false, false);
          }
        }
      }
    } else {
      ally.aimYaw = dampAngle(ally.aimYaw, ally.yaw, 8, dt);
    }
  }

  // --- Choose top closest active enemies for full high-detail AI (smooth 60fps even with 99 BR bots!) ---
  const nearSet = new Set<number>();
  if (isBR) {
    const dists: Array<{ idx: number; d: number }> = [];
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;
      dists.push({ idx: i, d: Math.hypot(e.position.x - p.position.x, e.position.z - p.position.z) });
    }
    dists.sort((a, b) => a.d - b.d);
    const maxNear = Math.min(24, dists.length);
    for (let k = 0; k < maxNear; k++) {
      if (dists[k].d <= 58) nearSet.add(dists[k].idx);
    }
  }

  // --- Update Enemies (Full Tactical State Machine for Near / Squad Assault; Lightweight for Far BR Bots) ---
  const sz = state.safeZone;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
    if (e.hitReactionTimer > 0) e.hitReactionTimer = Math.max(0, e.hitReactionTimer - dt);
    if (e.muzzleFlashTimer > 0) e.muzzleFlashTimer = Math.max(0, e.muzzleFlashTimer - dt);
    if (e.evadeTimer > 0) e.evadeTimer = Math.max(0, e.evadeTimer - dt);
    if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);

    if (!e.alive) {
      e.fallProgress = damp(e.fallProgress, 1, 9, dt);
      e.movingSpeed = 0;
      continue;
    }

    // Zone gas damages all BR bots outside the shrinking circle
    if (isBR && !isTitleDemo) {
      const zd = Math.hypot(e.position.x - sz.centerX, e.position.z - sz.centerZ);
      if (zd > sz.currentRadius) {
        e.hp -= sz.damagePerSec * 1.15 * dt;
        if (e.hp <= 0) {
          eliminateEnemy(state, e, 'GAS ZONE', { ...e.position }, { x: 0, y: 1, z: 0 }, false, false, true);
          continue;
        }
      }
    }

    // Non-soldier static shooting range targets
    if (!e.isSoldier) {
      e.movingSpeed = 0;
      e.crouchAmount = 0;
      continue;
    }

    const fullSim = !isBR || nearSet.has(i);

    // Lightweight far BR simulation (moves steadily inward toward safe zone, clamped strictly inside walls/ground)
    if (!fullSim) {
      if (e.stunTimer > 0) {
        e.movingSpeed = 0;
        e.isAiming = false;
        e.telegraphTimer = 0;
        continue;
      }
      const zd = Math.hypot(e.position.x - sz.centerX, e.position.z - sz.centerZ);
      if (zd > sz.currentRadius * 0.72) {
        const dx = sz.centerX - e.position.x;
        const dz = sz.centerZ - e.position.z;
        const dlen = Math.hypot(dx, dz) || 1;
        e.position.x += (dx / dlen) * 2.8 * dt;
        e.position.z += (dz / dlen) * 2.8 * dt;
        clampEntityToArena(e.position, NPC_RADIUS, state, 1.65);
        e.position.y = sampleGroundY(e.position.x, e.position.z, e.position.y, state.floorZones);
        e.yaw = Math.atan2(dx, dz);
        e.aimYaw = e.yaw;
        e.movingSpeed = 2.8;
      } else {
        e.movingSpeed = 0;
      }
      continue;
    }

    // Flashbanged enemies are temporarily blinded, stop firing, and stagger slightly
    if (e.stunTimer > 0) {
      e.movingSpeed = 0;
      e.isAiming = false;
      e.telegraphTimer = 0;
      e.velocity.x = damp(e.velocity.x, 0, 8, dt);
      e.velocity.z = damp(e.velocity.z, 0, 8, dt);
      e.crouchAmount = damp(e.crouchAmount, 0.35, 6, dt);
      continue;
    }

    // --- Near-field High-Fidelity Tactical AI ---
    let targetPos: Vec3 | null = null;
    let targetIsPlayer = false;
    let targetAlly: AllyEntity | null = null;
    let targetEnemy: EnemyEntity | null = null;
    const enemyEye: Vec3 = {
      x: e.position.x,
      y: e.position.y + 1.48 - e.crouchAmount * 0.35,
      z: e.position.z,
    };

    let bestDist = isBR ? 38 : 48;
    if (!isTitleDemo) {
      const pd = Math.hypot(p.position.x - e.position.x, p.position.z - e.position.z);
      if (pd < bestDist && lineOfSightClear(enemyEye, playerChest, state.walls)) {
        bestDist = pd;
        targetPos = playerChest;
        targetIsPlayer = true;
      }
    }

    for (let j = 0; j < state.allies.length; j++) {
      const ally = state.allies[j];
      if (!ally.alive) continue;
      const ad = Math.hypot(ally.position.x - e.position.x, ally.position.z - e.position.z);
      if (ad < bestDist - 1.5) {
        const allyChest: Vec3 = { x: ally.position.x, y: ally.position.y + 1.15 - ally.crouchAmount * 0.3, z: ally.position.z };
        if (lineOfSightClear(enemyEye, allyChest, state.walls)) {
          bestDist = ad;
          targetPos = allyChest;
          targetIsPlayer = false;
          targetAlly = ally;
        }
      }
    }

    // In Battle Royale, near bots ALSO engage each other in real visible gunfights!
    if (isBR && !isTitleDemo) {
      for (const otherIdx of nearSet) {
        if (otherIdx === i) continue;
        const other = state.enemies[otherIdx];
        if (!other.alive) continue;
        const od = Math.hypot(other.position.x - e.position.x, other.position.z - e.position.z);
        if (od < bestDist - 1.0) {
          const otherChest: Vec3 = { x: other.position.x, y: other.position.y + 1.15 - other.crouchAmount * 0.3, z: other.position.z };
          if (lineOfSightClear(enemyEye, otherChest, state.walls)) {
            bestDist = od;
            targetPos = otherChest;
            targetIsPlayer = false;
            targetAlly = null;
            targetEnemy = other;
          }
        }
      }
    }

    if (e.isReloading) {
      e.reloadTimer -= dt;
      if (e.reloadTimer <= 0) {
        e.isReloading = false;
        e.magAmmo = e.type === 'enemy_heavy' ? 18 : 12;
        e.aiState = 'peek_fire';
        e.stateTimer = 1.45;
      }
    }

    e.stateTimer -= dt;
    if (!e.isReloading && e.stateTimer <= 0) {
      if (isBR && Math.hypot(e.position.x - sz.centerX, e.position.z - sz.centerZ) > sz.currentRadius * 0.85) {
        e.aiState = 'advance';
        e.moveTarget = {
          x: sz.centerX + (Math.random() - 0.5) * sz.currentRadius * 0.45,
          y: 0,
          z: sz.centerZ + (Math.random() - 0.5) * sz.currentRadius * 0.45,
        };
        e.stateTimer = 2.6;
      } else if (!targetPos) {
        e.aiState = 'advance';
        e.patrolPhase += 1.4;
        const wave = Math.sin(e.patrolPhase);
        e.moveTarget = {
          x: clamp(e.origin.x + e.patrolOffset.x * wave + (Math.random() - 0.5) * 3.8, -state.arenaHalfWidth + 2, state.arenaHalfWidth - 2),
          y: e.origin.y,
          z: clamp(e.origin.z + e.patrolOffset.z * wave + (Math.random() - 0.5) * 3.8, -state.arenaHalfDepth + 2, state.arenaHalfDepth - 2),
        };
        e.stateTimer = 2.1 + Math.random() * 1.4;
      } else {
        if (e.aiState === 'advance' || e.aiState === 'flank') {
          const cov = findNearbyCover(e.position, targetPos, state.walls, state.arenaHalfWidth, state.arenaHalfDepth, claimedCovers);
          if (cov) {
            e.coverPos = cov;
            claimedCovers.push(cov);
            e.moveTarget = cov;
            e.aiState = 'move_to_cover';
            e.stateTimer = 2.1;
          } else {
            e.aiState = 'peek_fire';
            e.leanDir = Math.random() > 0.5 ? 1 : -1;
            e.stateTimer = 1.6;
          }
        } else if (e.aiState === 'move_to_cover') {
          e.aiState = 'in_cover';
          e.stateTimer = 0.7 + Math.random() * 0.8;
        } else if (e.aiState === 'in_cover') {
          e.aiState = 'peek_fire';
          e.leanDir = Math.random() > 0.5 ? 1 : -1;
          e.stateTimer = 1.4 + Math.random() * 0.85;
          e.burstLeft = 2;
        } else {
          if (Math.random() < 0.65 && e.coverPos) {
            e.aiState = 'in_cover';
            e.stateTimer = 0.75 + Math.random() * 0.7;
          } else {
            e.aiState = 'flank';
            const perp = Math.atan2(targetPos.x - e.position.x, targetPos.z - e.position.z) + (Math.random() > 0.5 ? 1 : -1) * Math.PI * 0.5;
            e.moveTarget = {
              x: clamp(e.position.x + Math.sin(perp) * 7.2, -state.arenaHalfWidth + 2, state.arenaHalfWidth - 2),
              y: e.position.y,
              z: clamp(e.position.z + Math.cos(perp) * 7.2, -state.arenaHalfDepth + 2, state.arenaHalfDepth - 2),
            };
            e.stateTimer = 1.5;
          }
        }
      }
    }

    let wantSpeed = 0;
    let targetCrouch = 0;
    let targetLean = 0;
    e.isAiming = false;

    if (e.isReloading) {
      wantSpeed = 0;
      targetCrouch = 0.96;
    } else if (e.aiState === 'advance') {
      wantSpeed = e.type === 'enemy_heavy' ? 2.5 : 3.2;
      if (Math.hypot(e.moveTarget.x - e.position.x, e.moveTarget.z - e.position.z) < 1.1) {
        wantSpeed = 0;
      }
    } else if (e.aiState === 'move_to_cover') {
      wantSpeed = e.type === 'enemy_heavy' ? 3.2 : 4.6;
      if (Math.hypot(e.moveTarget.x - e.position.x, e.moveTarget.z - e.position.z) < 0.95) {
        e.aiState = 'in_cover';
        e.stateTimer = 0.75 + Math.random() * 0.7;
        wantSpeed = 0;
      }
    } else if (e.aiState === 'flank') {
      wantSpeed = e.type === 'enemy_heavy' ? 3.0 : 4.3;
      if (Math.hypot(e.moveTarget.x - e.position.x, e.moveTarget.z - e.position.z) < 1.0) {
        e.aiState = 'peek_fire';
        e.leanDir = Math.random() > 0.5 ? 1 : -1;
        e.stateTimer = 1.5;
      }
    } else if (e.aiState === 'in_cover') {
      wantSpeed = 0;
      targetCrouch = 0.98;
    } else if (e.aiState === 'peek_fire') {
      wantSpeed = 0;
      targetCrouch = 0.14;
      targetLean = e.leanDir * 0.72;
      e.isAiming = Boolean(targetPos);
    }

    const res = updateNpcSteerTo(e.position, e.velocity, e.moveTarget, wantSpeed, e.yaw, dt, state, e.id, allBodies);
    e.movingSpeed = res.speed;
    e.yaw = res.yaw;
    if (res.speed > 0.35) {
      e.stridePhase += dt * res.speed * 2.55;
    }
    e.crouchAmount = damp(e.crouchAmount, targetCrouch, 9.5, dt);
    e.leanAmount = damp(e.leanAmount, targetLean, 9.5, dt);

    // Individualized reaction delay before engaging player (no synchronized robotic snapping!)
    if (targetPos && targetIsPlayer && !isTitleDemo) {
      e.spotTimer = Math.max(0, e.spotTimer - dt);
    } else if (!targetPos) {
      e.spotTimer = Math.min(0.55, e.spotTimer + dt * 0.35);
    }

    if (targetPos && !e.isReloading && (e.isAiming || (res.speed < 0.6 && e.aiState !== 'in_cover'))) {
      const targetAim = Math.atan2(targetPos.x - e.position.x, targetPos.z - e.position.z);
      e.aimYaw = dampAngle(e.aimYaw, targetAim, 9.0, dt);
      if (res.speed < 0.4) {
        e.yaw = dampAngle(e.yaw, targetAim, 4.0, dt);
      }
    } else {
      e.aimYaw = dampAngle(e.aimYaw, e.yaw, 7.5, dt);
    }

    if (e.canShoot && targetPos && e.isAiming && !e.isReloading && (!targetIsPlayer || e.spotTimer <= 0)) {
      e.fireTimer -= dt;
      e.telegraphTimer = e.fireTimer <= 0.34 && e.fireTimer > 0 ? 0.34 : 0;

      if (e.fireTimer <= 0) {
        e.magAmmo -= 1;
        if (e.magAmmo <= 0) {
          e.isReloading = true;
          e.reloadTimer = 1.75;
          e.aiState = 'reloading';
        }
        e.fireTimer = e.fireCooldown + (Math.random() - 0.5) * 0.55;
        e.telegraphTimer = 0;
        e.muzzleFlashTimer = 0.085;

        const muzzle: Vec3 = {
          x: e.position.x + Math.sin(e.aimYaw) * 0.56,
          y: e.position.y + 1.28 - e.crouchAmount * 0.34,
          z: e.position.z + Math.cos(e.aimYaw) * 0.56,
        };

        const hitChance = targetIsPlayer
          ? clamp(0.60 - bestDist * 0.009 - (p.sprinting ? 0.22 : 0) - (p.crouching ? 0.12 : 0) - (p.sliding ? 0.28 : 0), 0.14, 0.64)
          : 0.42;
        const didHit = !isTitleDemo && Math.random() < hitChance;
        const missOffset = didHit ? 0 : (Math.random() > 0.5 ? 1 : -1) * (0.7 + Math.random() * 0.7);
        const rawShotEnd: Vec3 = {
          x: targetPos.x + missOffset,
          y: targetPos.y + (didHit ? -0.1 : (Math.random() - 0.5) * 0.5),
          z: targetPos.z + (didHit ? 0 : missOffset * 0.35),
        };
        const wallCheck = clampShotToWalls(muzzle, rawShotEnd, state.walls, state.floorZones);
        const shotEnd = wallCheck.end;

        state.tracers.push({
          id: state.nextTracerId++,
          origin: muzzle,
          end: shotEnd,
          life: 0.12,
          maxLife: 0.12,
          faction: 'enemy',
        });

        state.events.push({ type: 'npc_shoot', position: muzzle, value: clamp(1 - bestDist / 65, 0.18, 0.78) });
        pushSoundPing(state, muzzle.x, muzzle.z, 'enemy');
        if (bestDist < 36 && !isTitleDemo) {
          pushDirectionalIndicator(state, muzzle.x, muzzle.z, 'gunfire');
        }

        if (wallCheck.hitWall) {
          state.events.push({
            type: 'hit',
            position: shotEnd,
            normal: wallCheck.normal,
            material: wallCheck.material,
          });
        } else if (!didHit && targetIsPlayer && Math.random() < 0.6) {
          state.events.push({
            type: 'hit',
            position: { x: shotEnd.x, y: Math.max(0.05, shotEnd.y - 0.8), z: shotEnd.z },
            normal: { x: 0, y: 1, z: 0 },
            material: 'concrete',
          });
        }

        if (!wallCheck.hitWall && didHit && targetIsPlayer) {
          applyPlayerDamage(state, e.damage, e.position.x, e.position.z, e.callsign);
          if (state.phase !== 'playing') return;
        } else if (!wallCheck.hitWall && didHit && targetAlly) {
          targetAlly.hp = Math.max(20, targetAlly.hp - e.damage * 0.72);
          targetAlly.hitFlashTimer = 0.12;
          targetAlly.hitReactionTimer = 0.18;
        } else if (!wallCheck.hitWall && didHit && targetEnemy && targetEnemy.alive) {
          targetEnemy.hp -= e.damage * 2.2;
          targetEnemy.hitFlashTimer = 0.1;
          targetEnemy.hitReactionTimer = 0.16;
          if (targetEnemy.hp <= 0) {
            e.kills += 1;
            eliminateEnemy(state, targetEnemy, e.callsign, shotEnd, { x: 0, y: 0, z: 1 }, Math.random() < 0.22, false);
          }
        }
      }
    } else {
      e.telegraphTimer = 0;
    }
  }

  // --- Simulated Distant Battle Royale Skirmishes (keeps lobby action alive across all 99 bots!) ---
  if (isBR && !isTitleDemo && state.aliveCount > 4) {
    state.farSkirmishTimer -= dt;
    if (state.farSkirmishTimer <= 0) {
      state.farSkirmishTimer = 1.6 + Math.random() * 1.9;
      const farAlive: EnemyEntity[] = [];
      for (let i = 0; i < state.enemies.length; i++) {
        if (state.enemies[i].alive && !nearSet.has(i)) farAlive.push(state.enemies[i]);
      }
      if (farAlive.length >= 2) {
        const aIdx = Math.floor(Math.random() * farAlive.length);
        let bIdx = Math.floor(Math.random() * farAlive.length);
        if (bIdx === aIdx) bIdx = (bIdx + 1) % farAlive.length;
        const killer = farAlive[aIdx];
        const victim = farAlive[bIdx];
        pushSoundPing(state, victim.position.x, victim.position.z, 'enemy');
        if (Math.random() < 0.78) {
          killer.kills += 1;
          eliminateEnemy(state, victim, killer.callsign, { ...victim.position }, { x: 0, y: 1, z: 0 }, Math.random() < 0.25, false);
        }
      }
    }
  }
}

const semiLatch = new WeakMap<GameState, boolean>();

function stepGrenades(state: GameState, dt: number): void {
  const isBunker = state.stageTheme === 'underground_bunker';
  const p = state.player;
  const gRadius = 0.12;

  for (let i = state.grenades.length - 1; i >= 0; i--) {
    const g = state.grenades[i];
    g.fuse -= dt;
    g.velocity.y -= 20.5 * dt;

    const prevX = g.position.x;
    const prevZ = g.position.z;
    g.position.x += g.velocity.x * dt;
    g.position.y += g.velocity.y * dt;
    g.position.z += g.velocity.z * dt;

    // Arena outer boundary bounce
    const maxW = state.arenaHalfWidth - 0.85;
    const maxD = state.arenaHalfDepth - 0.85;
    if (Math.abs(g.position.x) > maxW) {
      g.position.x = clamp(g.position.x, -maxW, maxW);
      g.velocity.x *= -0.5;
      if (Math.abs(g.velocity.x) > 1.2) state.events.push({ type: 'grenade_bounce', position: { ...g.position }, value: 0.65 });
    }
    if (Math.abs(g.position.z) > maxD) {
      g.position.z = clamp(g.position.z, -maxD, maxD);
      g.velocity.z *= -0.5;
      if (Math.abs(g.velocity.z) > 1.2) state.events.push({ type: 'grenade_bounce', position: { ...g.position }, value: 0.65 });
    }

    // Wall AABB collision & reflection
    for (let wi = 0; wi < state.walls.length; wi++) {
      const wl = state.walls[wi];
      if (!wl.collidable) continue;
      if (g.position.y + gRadius < wl.y || g.position.y - gRadius > wl.y + wl.h) continue;
      const minX = wl.x - wl.w * 0.5;
      const maxX = wl.x + wl.w * 0.5;
      const minZ = wl.z - wl.d * 0.5;
      const maxZ = wl.z + wl.d * 0.5;
      const cx = clamp(g.position.x, minX, maxX);
      const cz = clamp(g.position.z, minZ, maxZ);
      const dx = g.position.x - cx;
      const dz = g.position.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < gRadius * gRadius) {
        const hitSpeed = Math.hypot(g.velocity.x, g.velocity.z);
        if (Math.abs(prevX - wl.x) - wl.w * 0.5 >= Math.abs(prevZ - wl.z) - wl.d * 0.5) {
          g.position.x = prevX < wl.x ? minX - gRadius : maxX + gRadius;
          g.velocity.x *= -0.48;
          g.velocity.z *= 0.82;
        } else {
          g.position.z = prevZ < wl.z ? minZ - gRadius : maxZ + gRadius;
          g.velocity.z *= -0.48;
          g.velocity.x *= 0.82;
        }
        if (hitSpeed > 1.4) {
          g.bounces += 1;
          state.events.push({ type: 'grenade_bounce', position: { ...g.position }, value: clamp(hitSpeed / 10, 0.25, 1) });
        }
      }
    }

    // Floor & elevated deck bounce
    const groundY = sampleGroundY(g.position.x, g.position.z, g.position.y + 0.35, state.floorZones) + gRadius;
    if (g.position.y < groundY) {
      g.position.y = groundY;
      const vy = Math.abs(g.velocity.y);
      if (vy > 1.2) {
        g.bounces += 1;
        state.events.push({ type: 'grenade_bounce', position: { ...g.position }, value: clamp(vy / 8, 0.2, 0.95) });
      }
      g.velocity.y = vy > 0.65 ? vy * 0.42 : 0;
      g.velocity.x *= 0.66;
      g.velocity.z *= 0.66;
    }

    // Underground bunker ceiling bounce
    const ceilY = getBunkerCeilingY(g.position.x, g.position.z, g.position.y, isBunker);
    if (ceilY !== null && g.position.y + gRadius > ceilY) {
      g.position.y = ceilY - gRadius;
      g.velocity.y = -Math.abs(g.velocity.y) * 0.45;
      g.bounces += 1;
      state.events.push({ type: 'grenade_bounce', position: { ...g.position }, value: 0.5 });
    }

    // Detonate!
    if (g.fuse <= 0) {
      const origin = { ...g.position };
      state.grenades.splice(i, 1);

      if (g.kind === 'frag') {
        const blastRadius = 9.5;
        state.events.push({ type: 'explosion', position: origin, value: 1 });
        const playerEye: Vec3 = { x: p.position.x, y: p.position.y + p.eyeHeight, z: p.position.z };
        const pd = Math.hypot(origin.x - playerEye.x, origin.y - playerEye.y, origin.z - playerEye.z);
        state.screenShake = Math.min(1, state.screenShake + clamp(1 - pd / 22, 0.22, 0.95));

        for (let ei = 0; ei < state.enemies.length; ei++) {
          const e = state.enemies[ei];
          if (!e.alive) continue;
          const ePos: Vec3 = { x: e.position.x, y: e.position.y + 1.0, z: e.position.z };
          const d = Math.hypot(ePos.x - origin.x, ePos.y - origin.y, ePos.z - origin.z);
          if (d <= blastRadius && lineOfSightClear(origin, ePos, state.walls)) {
            const falloff = clamp(1 - d / blastRadius, 0.22, 1);
            const dmg = Math.round(135 * falloff);
            e.hp -= dmg;
            e.hitFlashTimer = 0.16;
            e.hitReactionTimer = 0.28;
            if (e.hp <= 0) {
              eliminateEnemy(state, e, 'YOU', ePos, { x: 0, y: 1, z: 0 }, false, true);
            } else {
              state.hitMarkerTimer = 0.16;
              state.hitMarkerType = 'body';
            }
          }
        }
        if (pd <= blastRadius * 0.78 && lineOfSightClear(origin, playerEye, state.walls) && state.phase === 'playing') {
          const selfFalloff = clamp(1 - pd / (blastRadius * 0.8), 0.15, 0.75);
          applyPlayerDamage(state, Math.round(52 * selfFalloff), origin.x, origin.z, 'FRAG');
        }
      } else {
        const flashRadius = 13.5;
        state.events.push({ type: 'flashbang', position: origin, value: 1 });
        const playerEye: Vec3 = { x: p.position.x, y: p.position.y + p.eyeHeight, z: p.position.z };
        const pd = Math.hypot(origin.x - playerEye.x, origin.y - playerEye.y, origin.z - playerEye.z);
        state.screenShake = Math.min(1, state.screenShake + clamp(1 - pd / 18, 0.1, 0.45));

        if (pd <= flashRadius && lineOfSightClear(origin, playerEye, state.walls)) {
          const fwd = getForwardVector(p.yaw, p.pitch);
          const tx = (origin.x - playerEye.x) / Math.max(0.01, pd);
          const ty = (origin.y - playerEye.y) / Math.max(0.01, pd);
          const tz = (origin.z - playerEye.z) / Math.max(0.01, pd);
          const lookDot = fwd.x * tx + fwd.y * ty + fwd.z * tz;
          const distFactor = clamp(1 - pd / flashRadius, 0.2, 1);
          const blindSec = lookDot > 0.2 ? 2.4 * distFactor : lookDot > -0.25 ? 1.15 * distFactor : 0.45 * distFactor;
          p.flashBlindTimer = Math.max(p.flashBlindTimer, blindSec);
        }

        for (let ei = 0; ei < state.enemies.length; ei++) {
          const e = state.enemies[ei];
          if (!e.alive) continue;
          const ePos: Vec3 = { x: e.position.x, y: e.position.y + 1.35, z: e.position.z };
          const d = Math.hypot(ePos.x - origin.x, ePos.y - origin.y, ePos.z - origin.z);
          if (d <= flashRadius && lineOfSightClear(origin, ePos, state.walls)) {
            e.stunTimer = Math.max(e.stunTimer, 3.2 * clamp(1 - d / (flashRadius * 1.35), 0.55, 1));
            e.isAiming = false;
            e.telegraphTimer = 0;
          }
        }
      }
    }
  }
}

export function stepGame(state: GameState, input: InputState, rawDt: number): GameEvent[] {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.events.length = 0;

  for (let i = state.tracers.length - 1; i >= 0; i--) {
    state.tracers[i].life -= dt;
    if (state.tracers[i].life <= 0) state.tracers.splice(i, 1);
  }
  for (let i = state.soundPings.length - 1; i >= 0; i--) {
    state.soundPings[i].life -= dt;
    if (state.soundPings[i].life <= 0) state.soundPings.splice(i, 1);
  }
  for (let i = state.killFeed.length - 1; i >= 0; i--) {
    state.killFeed[i].age += dt;
    if (state.killFeed[i].age > 7.5) state.killFeed.splice(i, 1);
  }
  for (let i = state.damageIndicators.length - 1; i >= 0; i--) {
    state.damageIndicators[i].life -= dt;
    if (state.damageIndicators[i].life <= 0) state.damageIndicators.splice(i, 1);
  }

  if (state.phase === 'title' || state.phase === 'deploying') {
    updateAlliesAndEnemies(state, dt, true);
    updateAmbientBattlefield(state, dt);
    return state.events;
  }

  if (state.phase !== 'playing') {
    state.player.weapon.muzzleFlashTimer = Math.max(0, state.player.weapon.muzzleFlashTimer - dt);
    state.hitMarkerTimer = Math.max(0, state.hitMarkerTimer - dt);
    return state.events;
  }

  state.elapsedSec += dt;
  updateAmbientBattlefield(state, dt);
  updateSafeZone(state, dt);
  stepGrenades(state, dt);
  if (state.phase !== 'playing') return state.events;

  const p = state.player;
  const w = p.weapon;

  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) {
      state.combo = 0;
      state.comboTimer = 0;
    }
  }
  if (state.hitMarkerTimer > 0) {
    state.hitMarkerTimer = Math.max(0, state.hitMarkerTimer - dt);
    if (state.hitMarkerTimer === 0) state.hitMarkerType = 'none';
  }
  state.screenShake = Math.max(0, state.screenShake - dt * 3.8);
  p.damageFlash = Math.max(0, p.damageFlash - dt * 2.1);
  p.armorBreakFlash = Math.max(0, p.armorBreakFlash - dt * 2.4);
  if (p.flashBlindTimer > 0) p.flashBlindTimer = Math.max(0, p.flashBlindTimer - dt);
  if (p.grenadeCooldown > 0) p.grenadeCooldown = Math.max(0, p.grenadeCooldown - dt);
  p.damageRoll = damp(p.damageRoll, 0, 9.5, dt);
  p.landDip = damp(p.landDip, 0, 11.5, dt);
  if (p.slideCooldown > 0) p.slideCooldown = Math.max(0, p.slideCooldown - dt);
  if (w.meleeSwingTimer > 0) w.meleeSwingTimer = Math.max(0, w.meleeSwingTimer - dt);

  // Smooth weapon switch drop & raise transition
  if (w.pendingSlot !== null) {
    w.equipProgress = Math.max(0, w.equipProgress - dt * 5.2);
    if (w.equipProgress <= 0.02) {
      finalizeWeaponSwap(state);
    }
  } else {
    w.equipProgress = Math.min(1, w.equipProgress + dt * 4.8);
  }

  // Heartbeat low-HP pulse feedback
  if (p.hp > 0 && p.hp <= 40) {
    p.heartbeatTimer -= dt;
    if (p.heartbeatTimer <= 0) {
      p.heartbeatTimer = p.hp <= 20 ? 0.68 : 0.96;
      state.events.push({ type: 'heartbeat', value: 1 - p.hp / 45 });
    }
  } else {
    p.heartbeatTimer = Math.max(0, p.heartbeatTimer - dt);
  }

  if (p.regenDelayTimer > 0) {
    p.regenDelayTimer -= dt;
  } else if (p.hp < p.maxHp && !state.inZoneGas) {
    p.hp = Math.min(p.maxHp, p.hp + (state.mode === 'battle_royale' ? 4.5 : 10) * dt);
  }

  // Combine digital keyboard input with analog touch joystick input
  const rawMoveX = (input.right ? 1 : 0) - (input.left ? 1 : 0) + (input.moveX ?? 0);
  const rawMoveY = (input.forward ? 1 : 0) - (input.backward ? 1 : 0) + (input.moveY ?? 0);
  const inputMag = Math.min(1, Math.hypot(rawMoveX, rawMoveY));
  const normMoveX = inputMag > 0.01 ? rawMoveX / Math.max(1, Math.hypot(rawMoveX, rawMoveY)) : 0;
  const normMoveY = inputMag > 0.01 ? rawMoveY / Math.max(1, Math.hypot(rawMoveX, rawMoveY)) : 0;

  const fwdX = -Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);
  const rightX = Math.cos(p.yaw);
  const rightZ = -Math.sin(p.yaw);

  // Trigger tactical slide when crouching out of a sprint!
  const prevSprinting = p.sprinting;
  if (input.crouch && prevSprinting && !p.sliding && p.slideCooldown <= 0 && p.grounded) {
    p.sliding = true;
    p.slideTimer = 0.56;
    p.slideCooldown = 0.85;
    p.slideDirX = fwdX;
    p.slideDirZ = fwdZ;
    p.velocity.x = fwdX * (SPRINT_SPEED * 1.24);
    p.velocity.z = fwdZ * (SPRINT_SPEED * 1.24);
    state.events.push({ type: 'slide' });
  }

  if (p.sliding) {
    p.slideTimer -= dt;
    if (p.slideTimer <= 0 || !p.grounded || !input.crouch) {
      p.sliding = false;
    }
  }

  p.crouching = (input.crouch || p.sliding) && p.grounded;
  p.sprinting = !p.sliding && input.sprint && normMoveY > 0.35 && !p.crouching && !input.ads && !input.fire && !w.reloading;

  p.targetEyeHeight = p.sliding ? CROUCH_EYE_HEIGHT - 0.14 : p.crouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
  p.eyeHeight = damp(p.eyeHeight, p.targetEyeHeight, p.sliding ? 18 : 14, dt);

  const adsTarget = input.ads && !p.sprinting && !w.reloading && w.slot !== 'knife' && w.pendingSlot === null ? 1 : 0;
  w.adsProgress = damp(w.adsProgress, adsTarget, 17, dt);

  const worldMoveX = fwdX * normMoveY + rightX * normMoveX;
  const worldMoveZ = fwdZ * normMoveY + rightZ * normMoveX;

  const speedBonus = w.slot === 'knife' ? 1.16 : w.slot === 'pistol' ? 1.07 : 1.0;
  const armorSpeed = getArmorSpec(state.loadout.armorTier).speedMult;
  const targetSpeed =
    (p.crouching
      ? CROUCH_SPEED
      : w.adsProgress > 0.4
        ? ADS_SPEED
        : p.sprinting
          ? SPRINT_SPEED
          : WALK_SPEED) * speedBonus * armorSpeed;

  // CRISP FPS ground acceleration, fast stop friction, and responsive counter-strafe braking (no ice skating!)
  if (p.sliding) {
    const slideFriction = 3.2;
    p.velocity.x = damp(p.velocity.x, p.slideDirX * 1.5, slideFriction, dt);
    p.velocity.z = damp(p.velocity.z, p.slideDirZ * 1.5, slideFriction, dt);
  } else {
    const desiredVx = worldMoveX * targetSpeed;
    const desiredVz = worldMoveZ * targetSpeed;
    const dot = p.velocity.x * desiredVx + p.velocity.z * desiredVz;
    const accel = !p.grounded
      ? 6.5
      : inputMag < 0.01
        ? 28.0 // crisp instant stop when releasing keys
        : dot < -0.5
          ? 36.0 // snappy counter-strafe reversal
          : 26.0;
    p.velocity.x = damp(p.velocity.x, desiredVx, accel, dt);
    p.velocity.z = damp(p.velocity.z, desiredVz, accel, dt);
  }

  // Jump, gravity, and multi-level deck/ramp ground tracking
  if (input.jump && p.grounded) {
    p.velocity.y = JUMP_VELOCITY;
    p.grounded = false;
    p.crouching = false;
    p.sliding = false;
    state.events.push({ type: 'jump' });
  }

  p.position.x += p.velocity.x * dt;
  p.position.z += p.velocity.z * dt;
  clampEntityToArena(p.position, PLAYER_RADIUS, state, p.crouching ? 1.12 : 1.65);

  // Tactical Lean (Q / E) with wall raycast clamp so camera never clips inside cover or walls!
  p.leanInput = !p.sprinting && !p.sliding ? (input.lean ?? 0) : 0;
  let maxLeanDist = 0.52;
  if (p.leanInput !== 0) {
    const leanOrigin: Vec3 = { x: p.position.x, y: p.position.y + p.eyeHeight, z: p.position.z };
    const leanDir: Vec3 = { x: rightX * p.leanInput, y: 0, z: rightZ * p.leanInput };
    for (let wi = 0; wi < state.walls.length; wi++) {
      const wl = state.walls[wi];
      if (!wl.collidable) continue;
      const hit = rayIntersectAABB(
        leanOrigin,
        leanDir,
        wl.x - wl.w * 0.5,
        wl.y,
        wl.z - wl.d * 0.5,
        wl.x + wl.w * 0.5,
        wl.y + wl.h,
        wl.z + wl.d * 0.5,
        0.74
      );
      if (hit && hit.dist - 0.2 < maxLeanDist) {
        maxLeanDist = Math.max(0, hit.dist - 0.2);
      }
    }
  }
  const leanTarget = p.leanInput * (maxLeanDist / 0.52);
  p.leanAmount = damp(p.leanAmount, leanTarget, 14, dt);
  p.leanOffsetX = rightX * p.leanAmount * 0.52;
  p.leanOffsetZ = rightZ * p.leanAmount * 0.52;

  const groundY = sampleGroundY(p.position.x, p.position.z, p.position.y, state.floorZones);
  if (p.grounded) {
    if (p.position.y - groundY > 0.95) {
      // Stepped off an upper ledge -> start falling smoothly
      p.grounded = false;
    } else {
      p.position.y = damp(p.position.y, groundY, 24, dt);
    }
  }
  if (!p.grounded) {
    p.velocity.y -= GRAVITY * dt;
    p.position.y += p.velocity.y * dt;
    if (p.position.y <= groundY) {
      const fallImpact = clamp(Math.abs(p.velocity.y) / 14, 0.25, 1.0);
      p.position.y = groundY;
      p.velocity.y = 0;
      p.grounded = true;
      p.landDip = Math.max(p.landDip, fallImpact * 0.22);
      state.screenShake = Math.min(1, state.screenShake + fallImpact * 0.14);
      state.events.push({ type: 'land', value: fallImpact });
    }
  }

  // Short forward raycast to compute weapon wall-proximity pullback (tactile physical clearance!)
  const probeOrigin: Vec3 = { x: p.position.x, y: p.position.y + p.eyeHeight - 0.1, z: p.position.z };
  const probeDir = getForwardVector(p.yaw, 0);
  let nearestWallDist = 1.35;
  for (let i = 0; i < state.walls.length; i++) {
    const wl = state.walls[i];
    if (!wl.collidable) continue;
    const hit = rayIntersectAABB(
      probeOrigin,
      probeDir,
      wl.x - wl.w * 0.5,
      wl.y,
      wl.z - wl.d * 0.5,
      wl.x + wl.w * 0.5,
      wl.y + wl.h,
      wl.z + wl.d * 0.5,
      nearestWallDist
    );
    if (hit && hit.dist < nearestWallDist) {
      nearestWallDist = hit.dist;
    }
  }
  const targetWallProx = clamp((1.3 - nearestWallDist) / 0.72, 0, 1);
  p.wallProximity = damp(p.wallProximity, targetWallProx, 15, dt);

  const horizSpeed = Math.hypot(p.velocity.x, p.velocity.z);
  const bobTarget = p.grounded && !p.sliding ? clamp(horizSpeed / WALK_SPEED, 0, 1.45) : 0.05;
  p.bobAmount = damp(p.bobAmount, bobTarget, 12, dt);
  if (p.grounded && !p.sliding && horizSpeed > 0.35) {
    const rate = p.sprinting ? 13.8 : p.crouching ? 6.8 : 9.8;
    p.bobPhase += dt * rate;
    p.stepTimer -= dt;
    if (p.stepTimer <= 0) {
      p.stepTimer = p.sprinting ? 0.28 : p.crouching ? 0.54 : 0.4;
      state.events.push({ type: 'footstep', value: p.sprinting ? 1 : 0.65 });
    }
  } else {
    p.bobPhase += dt * 1.3;
    p.stepTimer = 0.08;
  }

  // Crisp subtle strafe lean + tactical slide banking
  const targetTilt = p.sliding ? -0.055 : -normMoveX * 0.017;
  p.strafeTilt = damp(p.strafeTilt, targetTilt, 13, dt);

  if (w.cooldown > 0) w.cooldown = Math.max(0, w.cooldown - dt);
  if (w.muzzleFlashTimer > 0) w.muzzleFlashTimer = Math.max(0, w.muzzleFlashTimer - dt);
  w.recoilPitch = damp(w.recoilPitch, 0, 12, dt);
  w.recoilYaw = damp(w.recoilYaw, 0, 12, dt);
  w.recoilKick = damp(w.recoilKick, 0, 14, dt);
  w.boltBlowback = damp(w.boltBlowback, 0, 18, dt);
  w.barrelHeat = Math.max(0, w.barrelHeat - dt * 0.26);

  // Check ground loot pickups (auto-pickup when walking right over, or press F nearby!)
  for (let i = 0; i < state.lootItems.length; i++) {
    const item = state.lootItems[i];
    if (item.collected) continue;
    if (Math.abs(item.y - p.position.y) > 2.2) continue;
    const ld = Math.hypot(item.x - p.position.x, item.z - p.position.z);
    if (ld <= 1.85 || (input.interact && ld <= 3.35)) {
      if (applyLootPickup(state, item)) break;
    }
  }

  const specCur = WEAPON_SPECS[w.slot];
  const opticBaseSpread =
    w.slot === 'rifle'
      ? w.optic === 'scope_2x'
        ? 0.0014
        : w.optic === 'holo'
          ? 0.0022
          : 0.003
      : w.slot === 'pistol'
        ? 0.0024
        : 0.003;
  const supSpreadMult = w.slot === 'rifle' && state.loadout.suppressor ? 0.88 : 1.0;
  const baseSpread = (w.adsProgress > 0.5 ? opticBaseSpread : p.crouching ? specCur.baseSpread * 0.9 : specCur.baseSpread * 1.45) * supSpreadMult;
  const moveSpread = (horizSpeed / SPRINT_SPEED) * (w.adsProgress > 0.5 ? 0.006 : 0.02);
  w.spread = damp(w.spread, baseSpread + moveSpread + (p.grounded ? 0 : 0.022), 12, dt);

  if (input.reload) triggerReload(state);
  if (w.reloading) {
    w.reloadProgress += dt / w.reloadDuration;
    if (w.reloadProgress >= 1) {
      const needed = w.magSize - w.ammoInMag;
      const loaded = Math.min(needed, w.reserveAmmo);
      w.ammoInMag += loaded;
      w.reserveAmmo -= loaded;
      w.slotAmmo[w.slot].ammoInMag = w.ammoInMag;
      w.slotAmmo[w.slot].reserveAmmo = w.reserveAmmo;
      w.reloading = false;
      w.reloadProgress = 0;
      state.events.push({ type: 'reload_complete' });
    }
  }

  const prevFireHeld = semiLatch.get(state) ?? false;
  if (w.fireMode === 'AUTO') {
    if (input.fire) fireWeapon(state);
  } else if (w.fireMode === 'SEMI') {
    if (input.fire && !prevFireHeld) fireWeapon(state);
  } else {
    if (input.fire && !prevFireHeld && w.burstRemaining === 0 && w.cooldown <= 0 && !w.reloading) {
      w.burstRemaining = Math.min(3, Math.max(1, w.ammoInMag));
      w.burstTimer = 0;
    }
    if (w.burstRemaining > 0) {
      w.burstTimer -= dt;
      if (w.burstTimer <= 0 && w.cooldown <= 0 && !w.reloading) {
        fireWeapon(state);
        w.burstRemaining -= 1;
        w.burstTimer = w.burstRemaining > 0 ? 0.075 : 0.24;
      }
    }
  }
  semiLatch.set(state, input.fire);

  updateAlliesAndEnemies(state, dt, false);

  return state.events;
}

export function getHudSnapshot(state: GameState): HudSnapshot {
  const p = state.player;
  const w = p.weapon;
  const spreadPx = Math.round(clamp(w.spread * 780, 4, 48));

  // HARDCORE BATTLE ROYALE RULE: NEVER reveal enemy positions OR gunfire dots on minimap in BR!
  const minimapMarkers: MinimapMarker[] = [];
  if (state.mode === 'squad_assault') {
    for (let i = 0; i < state.allies.length; i++) {
      const a = state.allies[i];
      if (a.alive) minimapMarkers.push({ x: a.position.x, z: a.position.z, kind: 'ally', alpha: 1 });
    }
  }

  // Lightweight wall silhouettes for tactical map navigation
  const minimapWalls: MinimapWallRect[] = [];
  for (let i = 0; i < state.walls.length; i++) {
    const wl = state.walls[i];
    if (!wl.collidable) continue;
    // Skip outer arena perimeter boundary walls (already rendered as frame border)
    if (wl.w > state.arenaHalfWidth * 1.8 || wl.d > state.arenaHalfDepth * 1.8) continue;
    minimapWalls.push({ x: wl.x, z: wl.z, w: wl.w, d: wl.d, tall: wl.h >= 2.2 });
  }

  // Convert world gunfire/damage positions into relative screen-edge angles (0 = straight ahead, +PI/2 = right)
  const directionalIndicators = state.damageIndicators.map((ind) => {
    const toTargetYaw = Math.atan2(-(ind.worldX - p.position.x), -(ind.worldZ - p.position.z));
    return {
      id: ind.id,
      angleRad: angleDiff(p.yaw, toTargetYaw),
      kind: ind.kind,
      alpha: clamp(ind.life / ind.maxLife, 0, 1),
    };
  });

  // Nearby loot pickup prompt
  let nearbyLoot: { id: string; kind: LootKind; label: string } | null = null;
  let bestLootD = 3.4;
  for (let i = 0; i < state.lootItems.length; i++) {
    const item = state.lootItems[i];
    if (item.collected || Math.abs(item.y - p.position.y) > 2.2) continue;
    const ld = Math.hypot(item.x - p.position.x, item.z - p.position.z);
    if (ld < bestLootD) {
      bestLootD = ld;
      const label =
        item.kind === 'armor_plate' ? 'ARMOR PLATE +50' : item.kind === 'medkit' ? 'MEDKIT +45' : 'AMMO BOX +60';
      nearbyLoot = { id: item.id, kind: item.kind, label };
    }
  }

  return {
    phase: state.phase,
    mode: state.mode,
    stageIndex: state.stageIndex,
    totalStages: state.totalStages,
    stageName: state.stageName,
    stageSubtitle: state.stageSubtitle,
    stageTheme: state.stageTheme,
    optic: w.optic,
    hp: Math.ceil(p.hp),
    maxHp: p.maxHp,
    armor: Math.ceil(p.armor),
    maxArmor: p.maxArmor,
    armorBreakFlash: p.armorBreakFlash,
    weaponSlot: w.slot,
    weaponName: w.name,
    caliber: w.caliber,
    fireMode: w.fireMode,
    ammoInMag: w.ammoInMag,
    magSize: w.magSize,
    reserveAmmo: w.reserveAmmo,
    barrelHeat: w.barrelHeat,
    reloading: w.reloading,
    reloadProgress: w.reloadProgress,
    adsProgress: w.adsProgress,
    spreadPx,
    score: state.score,
    totalScore: state.totalScore,
    combo: state.combo,
    comboTimerRatio: clamp(state.comboTimer / COMBO_WINDOW, 0, 1),
    kills: state.kills,
    enemiesRemaining: state.mode === 'battle_royale' ? Math.max(0, state.aliveCount - 1) : state.totalEnemies - state.kills,
    totalEnemies: state.totalEnemies,
    alliesAlive: state.allies.filter((a) => a.alive).length,
    totalAllies: state.allies.length,
    aliveCount: state.aliveCount,
    totalCombatants: state.totalCombatants,
    placement: state.placement,
    inZoneGas: state.inZoneGas,
    zoneGasIntensity: state.zoneGasIntensity,
    safeZone: { ...state.safeZone },
    arenaHalfWidth: state.arenaHalfWidth,
    arenaHalfDepth: state.arenaHalfDepth,
    playerX: p.position.x,
    playerY: p.position.y,
    playerZ: p.position.z,
    playerYaw: p.yaw,
    minimapWalls,
    minimapMarkers,
    directionalIndicators,
    nearbyLoot,
    killFeed: state.killFeed.slice(0, 5),
    shotsFired: state.shotsFired,
    shotsHit: state.shotsHit,
    headshots: state.headshots,
    elapsedSec: state.elapsedSec,
    hitMarkerActive: state.hitMarkerTimer > 0,
    hitMarkerType: state.hitMarkerType,
    hitMarkerAge:
      state.hitMarkerType === 'kill'
        ? clamp(1 - state.hitMarkerTimer / 0.28, 0, 1)
        : state.hitMarkerType === 'headshot'
          ? clamp(1 - state.hitMarkerTimer / 0.22, 0, 1)
          : clamp(1 - state.hitMarkerTimer / 0.13, 0, 1),
    damageFlash: p.damageFlash,
    flashBlindAlpha: clamp(p.flashBlindTimer / 1.45, 0, 0.98),
    suppressor: state.loadout.suppressor,
    armorTier: state.loadout.armorTier,
    leanAmount: p.leanAmount,
    grenadeKind: p.grenadeKind,
    fragCount: p.fragCount,
    flashCount: p.flashCount,
    sprinting: p.sprinting,
    sliding: p.sliding,
    crouching: p.crouching,
    grounded: p.grounded,
    lowHpPulse: p.hp > 0 && p.hp <= 40 ? clamp(1 - p.hp / 40, 0, 1) : 0,
  };
}
