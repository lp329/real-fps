// Pure TypeScript FPS types (zero DOM, React, or Three.js dependencies).

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GameMode = 'squad_assault' | 'battle_royale';

export type WeaponSlot = 'rifle' | 'pistol' | 'knife';

export type LootKind = 'armor_plate' | 'medkit' | 'ammo_box';

export interface LootItem {
  id: string;
  kind: LootKind;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export type WallMaterialType =
  | 'concrete'
  | 'barrier'
  | 'container_olive'
  | 'container_rust'
  | 'crate'
  | 'sandbag'
  | 'steel'
  | 'drum'
  | 'bunker_wall'
  | 'blast_door'
  | 'wet_slab';

export interface WallDef {
  id: string;
  x: number;
  y: number; // bottom Y (0 = ground / tunnel floor)
  z: number;
  w: number; // X width
  h: number; // Y height
  d: number; // Z depth
  material: WallMaterialType;
  collidable: boolean;
  blocksBullets: boolean;
  rotationY?: number;
}

export interface MinimapWallRect {
  x: number;
  z: number;
  w: number;
  d: number;
  tall: boolean;
}

export interface FloorZone {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  yStart: number;
  yEnd: number;
  slopeAxis?: 'x' | 'z'; // along -half -> +half goes from yStart to yEnd
  kind: 'deck' | 'ramp' | 'stairs';
}

export interface TunnelLightDef {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'fluorescent' | 'emergency_red' | 'emergency_amber' | 'skylight';
  length?: number;
  rotationY?: number;
}

export interface PropDef {
  id: string;
  kind:
    | 'sandbag_wall'
    | 'crate_stack'
    | 'oil_drum'
    | 'steel_gantry'
    | 'light_pole'
    | 'watchtower'
    | 'cone'
    | 'pallet'
    | 'tunnel_arch'
    | 'vent_duct'
    | 'exhaust_fan'
    | 'blast_door_frame';
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale?: number;
  variant?: number;
}

export type TargetType =
  | 'static_silhouette'
  | 'patrol_bot'
  | 'heavy_armored'
  | 'pop_target'
  | 'enemy_soldier'
  | 'enemy_heavy';

export type OpticType = 'red_dot' | 'holo' | 'scope_2x';
export type FireMode = 'AUTO' | 'BURST' | 'SEMI';
export type ArmorTier = 'light' | 'tactical' | 'heavy';
export type GrenadeKind = 'frag' | 'flash';
export type Language = 'ja' | 'en';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GameSettings {
  language: Language;
  sensitivity: number; // 0.4 .. 2.2 multiplier
  volume: number; // 0 .. 1
  quality: GraphicsQuality;
  showFps: boolean;
}

export interface LoadoutConfig {
  optic: OpticType;
  fireMode: FireMode;
  suppressor: boolean;
  armorTier: ArmorTier;
}

export interface ThrownGrenade {
  id: number;
  kind: GrenadeKind;
  position: Vec3;
  velocity: Vec3;
  fuse: number;
  maxFuse: number;
  bounces: number;
}

export type AiCombatState = 'advance' | 'move_to_cover' | 'in_cover' | 'peek_fire' | 'flank' | 'reloading';

export interface EnemySpawnDef {
  id: string;
  type: TargetType;
  position: Vec3;
  facingYaw: number;
  patrolOffset?: Vec3;
  patrolSpeed?: number;
  maxHp: number;
  canShoot: boolean;
  fireCooldown: number;
  damage: number;
  scoreValue: number;
}

export interface AllySpawnDef {
  id: string;
  callsign: string;
  position: Vec3;
  facingYaw: number;
  anchorOffset: Vec3;
}

export interface EnemyEntity {
  id: string;
  callsign: string;
  type: TargetType;
  isSoldier: boolean;
  origin: Vec3;
  position: Vec3;
  velocity: Vec3;
  /** Lower body / feet yaw — always aligns with travel direction while moving */
  yaw: number;
  /** Upper body / weapon aim yaw — turns toward target only when engaging */
  aimYaw: number;
  patrolOffset: Vec3;
  patrolSpeed: number;
  patrolPhase: number;
  strafePhase: number;
  strafeDir: number;
  evadeTimer: number;
  stridePhase: number;
  movingSpeed: number;
  aiState: AiCombatState;
  stateTimer: number;
  moveTarget: Vec3;
  coverPos: Vec3 | null;
  crouchAmount: number; // 0 = standing, 1 = crouched behind cover
  leanDir: -1 | 0 | 1;
  leanAmount: number; // -1 left peek .. +1 right peek
  isAiming: boolean;
  magAmmo: number;
  isReloading: boolean;
  reloadTimer: number;
  spotTimer: number;
  burstLeft: number;
  burstCooldown: number;
  simTimer: number;
  kills: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  canShoot: boolean;
  fireCooldown: number;
  fireTimer: number;
  telegraphTimer: number;
  muzzleFlashTimer: number;
  damage: number;
  scoreValue: number;
  hitFlashTimer: number;
  hitReactionTimer: number;
  fallProgress: number;
  fallDir: number; // -1 backward, +1 forward/sideways ragdoll variety
  fallRoll: number;
  popTimer: number;
  stunTimer: number;
}

export interface AllyEntity {
  id: string;
  callsign: string;
  origin: Vec3;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  aimYaw: number;
  anchorOffset: Vec3;
  stridePhase: number;
  movingSpeed: number;
  aiState: AiCombatState;
  stateTimer: number;
  moveTarget: Vec3;
  coverPos: Vec3 | null;
  crouchAmount: number;
  leanAmount: number;
  isAiming: boolean;
  isReloading: boolean;
  reloadTimer: number;
  magAmmo: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireTimer: number;
  muzzleFlashTimer: number;
  hitFlashTimer: number;
  hitReactionTimer: number;
  strafePhase: number;
  targetEnemyId: string | null;
}

export interface SlotAmmoState {
  magSize: number;
  ammoInMag: number;
  reserveAmmo: number;
}

export interface WeaponState {
  slot: WeaponSlot;
  equipProgress: number; // 0 = lowered, 1 = ready
  pendingSlot: WeaponSlot | null;
  name: string;
  caliber: string;
  optic: OpticType;
  fireMode: FireMode;
  burstRemaining: number;
  burstTimer: number;
  magSize: number;
  ammoInMag: number;
  reserveAmmo: number;
  fireRate: number;
  cooldown: number;
  reloadDuration: number;
  reloading: boolean;
  reloadProgress: number;
  meleeSwingTimer: number;
  meleeSwingDuration: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilKick: number;
  boltBlowback: number;
  muzzleFlashTimer: number;
  spread: number;
  adsProgress: number;
  barrelHeat: number; // 0..1 accumulated from consecutive shots (glow + smoke)
  slotAmmo: Record<WeaponSlot, SlotAmmoState>;
}

export interface PlayerState {
  position: Vec3; // feet position
  velocity: Vec3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  armorBreakFlash: number;
  crouching: boolean;
  sprinting: boolean;
  sliding: boolean;
  slideTimer: number;
  slideCooldown: number;
  slideDirX: number;
  slideDirZ: number;
  grounded: boolean;
  eyeHeight: number;
  targetEyeHeight: number;
  landDip: number;
  bobPhase: number;
  bobAmount: number;
  strafeTilt: number;
  damageRoll: number;
  wallProximity: number; // 0 = open, 1 = pressed closely against wall
  damageFlash: number;
  flashBlindTimer: number;
  leanInput: -1 | 0 | 1;
  leanAmount: number; // smoothed -1 .. +1
  leanOffsetX: number; // world-space safe camera X offset
  leanOffsetZ: number; // world-space safe camera Z offset
  grenadeKind: GrenadeKind;
  fragCount: number;
  flashCount: number;
  grenadeCooldown: number;
  lastDamageDirYaw: number | null;
  regenDelayTimer: number;
  heartbeatTimer: number;
  stepTimer: number;
  weapon: WeaponState;
}

export interface BulletTracer {
  id: number;
  origin: Vec3;
  end: Vec3;
  life: number;
  maxLife: number;
  faction: 'player' | 'ally' | 'enemy' | 'ambient';
  hitMaterial?: 'concrete' | 'metal' | 'wood' | 'target' | 'none';
  hitNormal?: Vec3;
}

export interface SafeZoneState {
  centerX: number;
  centerZ: number;
  currentRadius: number;
  startRadius: number;
  targetCenterX: number;
  targetCenterZ: number;
  targetRadius: number;
  phase: number;
  maxPhases: number;
  phaseTimer: number;
  shrinking: boolean;
  damagePerSec: number;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  victim: string;
  isHeadshot: boolean;
  isPlayerKiller: boolean;
  isZone: boolean;
  age: number;
}

export interface SoundPing {
  id: number;
  x: number;
  z: number;
  life: number;
  maxLife: number;
  faction: 'enemy' | 'ally';
}

export interface DirectionalIndicator {
  id: number;
  angleRad: number; // relative to player forward (0 = ahead, +PI/2 = right, -PI/2 = left, PI = behind)
  kind: 'damage' | 'gunfire';
  alpha: number;
}

export interface MinimapMarker {
  x: number;
  z: number;
  kind: 'ally' | 'enemy_ping' | 'enemy_close';
  alpha: number;
}

export type GameEventType =
  | 'shoot'
  | 'npc_shoot'
  | 'melee_swing'
  | 'hit'
  | 'headshot'
  | 'kill'
  | 'reload'
  | 'reload_complete'
  | 'weapon_switch'
  | 'empty_click'
  | 'damage'
  | 'armor_break'
  | 'pickup'
  | 'footstep'
  | 'jump'
  | 'land'
  | 'slide'
  | 'heartbeat'
  | 'explosion'
  | 'flashbang'
  | 'grenade_throw'
  | 'grenade_bounce'
  | 'fire_mode_switch'
  | 'stage_clear'
  | 'game_over';

export interface GameEvent {
  type: GameEventType;
  position?: Vec3;
  normal?: Vec3;
  material?: 'concrete' | 'metal' | 'wood' | 'target';
  value?: number;
  label?: string;
}

export type GamePhase = 'title' | 'deploying' | 'playing' | 'paused' | 'stage_clear' | 'game_over';

export interface StageConfig {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  theme: 'golden_hour' | 'underground_bunker';
  arenaHalfWidth: number;
  arenaHalfDepth: number;
  playerSpawn: Vec3;
  playerYaw: number;
  walls: WallDef[];
  floorZones?: FloorZone[];
  tunnelLights?: TunnelLightDef[];
  props: PropDef[];
  enemies: EnemySpawnDef[];
  allies: AllySpawnDef[];
  parTimeSec: number;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  /** Optional analog touch joystick X (-1 left .. +1 right) */
  moveX?: number;
  /** Optional analog touch joystick Y (-1 backward .. +1 forward) */
  moveY?: number;
  sprint: boolean;
  crouch: boolean;
  jump: boolean;
  fire: boolean;
  ads: boolean;
  reload: boolean;
  interact?: boolean;
  lean?: -1 | 0 | 1;
}

export interface GameState {
  phase: GamePhase;
  mode: GameMode;
  stageIndex: number;
  stageName: string;
  stageSubtitle: string;
  stageTheme: 'golden_hour' | 'underground_bunker';
  totalStages: number;
  arenaHalfWidth: number;
  arenaHalfDepth: number;
  loadout: LoadoutConfig;
  player: PlayerState;
  enemies: EnemyEntity[];
  allies: AllyEntity[];
  walls: WallDef[];
  floorZones: FloorZone[];
  props: PropDef[];
  lootItems: LootItem[];
  grenades: ThrownGrenade[];
  nextGrenadeId: number;
  tracers: BulletTracer[];
  nextTracerId: number;
  ambientTimer: number;
  explosionTimer: number;
  safeZone: SafeZoneState;
  inZoneGas: boolean;
  zoneGasIntensity: number;
  aliveCount: number;
  totalCombatants: number;
  placement: number;
  killFeed: KillFeedEntry[];
  nextKillFeedId: number;
  soundPings: SoundPing[];
  nextPingId: number;
  damageIndicators: Array<{ id: number; worldX: number; worldZ: number; kind: 'damage' | 'gunfire'; life: number; maxLife: number }>;
  nextIndicatorId: number;
  farSkirmishTimer: number;
  score: number;
  totalScore: number;
  combo: number;
  comboTimer: number;
  kills: number;
  totalEnemies: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  elapsedSec: number;
  parTimeSec: number;
  hitMarkerTimer: number;
  hitMarkerType: 'none' | 'body' | 'headshot' | 'kill';
  events: GameEvent[];
  screenShake: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  stageIndex: number;
  totalStages: number;
  stageName: string;
  stageSubtitle: string;
  stageTheme: 'golden_hour' | 'underground_bunker';
  optic: OpticType;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  armorBreakFlash: number;
  weaponSlot: WeaponSlot;
  weaponName: string;
  caliber: string;
  fireMode: FireMode;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  barrelHeat: number;
  reloading: boolean;
  reloadProgress: number;
  adsProgress: number;
  spreadPx: number;
  score: number;
  totalScore: number;
  combo: number;
  comboTimerRatio: number;
  kills: number;
  enemiesRemaining: number;
  totalEnemies: number;
  alliesAlive: number;
  totalAllies: number;
  aliveCount: number;
  totalCombatants: number;
  placement: number;
  inZoneGas: boolean;
  zoneGasIntensity: number;
  safeZone: SafeZoneState;
  arenaHalfWidth: number;
  arenaHalfDepth: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  minimapWalls: MinimapWallRect[];
  minimapMarkers: MinimapMarker[];
  directionalIndicators: DirectionalIndicator[];
  nearbyLoot: { id: string; kind: LootKind; label: string } | null;
  killFeed: KillFeedEntry[];
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  elapsedSec: number;
  hitMarkerActive: boolean;
  hitMarkerType: 'none' | 'body' | 'headshot' | 'kill';
  hitMarkerAge: number;
  damageFlash: number;
  flashBlindAlpha: number;
  suppressor: boolean;
  armorTier: ArmorTier;
  leanAmount: number;
  grenadeKind: GrenadeKind;
  fragCount: number;
  flashCount: number;
  sprinting: boolean;
  sliding: boolean;
  crouching: boolean;
  grounded: boolean;
  lowHpPulse: number;
}
