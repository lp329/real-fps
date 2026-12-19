import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  STAGES,
  applyLoadout,
  createInitialState,
  cycleFireMode,
  cycleWeapon,
  getHudSnapshot,
  rotateView,
  sampleGroundY,
  stepGame,
  switchWeapon,
  throwGrenade,
  toggleGrenadeKind,
  triggerReload,
  type EnemyEntity,
  type GameMode,
  type GameSettings,
  type GameState,
  type HudSnapshot,
  type InputState,
  type LoadoutConfig,
  type Vec3,
  type WeaponSlot,
} from '../game';
import { TacticalAudio } from './audio';
import { buildArena, type ArenaBuildResult } from './buildArena';
import { buildBattlefieldAtmosphere, type BattlefieldAtmosphere } from './buildBattlefield';
import { buildAssaultRifle, type RifleRig } from './buildRifle';
import { buildSuppressedPistol, buildTacticalKnife, type KnifeRig, type PistolRig } from './buildWeapons';
import type { SoldierRig } from './buildSoldier';
import { createMaterialLibrary, type MaterialLibrary } from './textures';

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface SmokeParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  growRate: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  bounces: number;
}

interface TracerMesh {
  line: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
}

export interface FpsSceneCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPointerLockChange: (locked: boolean) => void;
  onEventFeed?: (label: string, isHeadshot: boolean) => void;
  onFpsUpdate?: (fps: number) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class FpsSceneController {
  private container: HTMLElement;
  private callbacks: FpsSceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private viewmodelScene: THREE.Scene;
  private viewmodelCamera: THREE.PerspectiveCamera;
  private vmSun: THREE.DirectionalLight;
  private vmRim: THREE.DirectionalLight;
  private vmBeaconLight: THREE.PointLight;
  private worldMuzzleLight: THREE.PointLight;
  private mats: MaterialLibrary;
  private audio: TacticalAudio;
  private rifle: RifleRig;
  private pistol: PistolRig;
  private knife: KnifeRig;
  private battlefield: BattlefieldAtmosphere;
  private arena: ArenaBuildResult | null = null;
  private state: GameState;
  private input: InputState;
  private currentLoadout: LoadoutConfig = { optic: 'red_dot', fireMode: 'AUTO', suppressor: false, armorTier: 'tactical' };
  private settings: GameSettings = { language: 'ja', sensitivity: 1.0, volume: 0.72, quality: 'high', showFps: false };
  private currentMode: GameMode = 'squad_assault';
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private zoneWallMesh: THREE.Mesh;
  private zoneNextRing: THREE.Mesh;
  private elapsedVisual = 0;

  // FX pools
  private fxGroup = new THREE.Group();
  private sparks: SparkParticle[] = [];
  private smokes: SmokeParticle[] = [];
  private casings: ShellCasing[] = [];
  private tracers: TracerMesh[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private grenadeMeshes = new Map<number, THREE.Mesh>();
  private grenadeGeo: THREE.SphereGeometry;
  private fragGrenadeMat: THREE.MeshStandardMaterial;
  private flashGrenadeMat: THREE.MeshStandardMaterial;
  private shockwaveGeo: THREE.RingGeometry;
  private decals: THREE.Mesh[] = [];
  private readonly MAX_DECALS = 45;
  private sparkGeo: THREE.BoxGeometry;
  private sparkMat: THREE.MeshBasicMaterial;
  private metalSparkMat: THREE.MeshBasicMaterial;
  private woodChipGeo: THREE.BoxGeometry;
  private woodChipMat: THREE.MeshBasicMaterial;
  private armorShardGeo: THREE.BoxGeometry;
  private armorShardMat: THREE.MeshBasicMaterial;
  private smokeGeo: THREE.PlaneGeometry;
  private casingGeo: THREE.CylinderGeometry;
  private decalGeo: THREE.PlaneGeometry;
  private tracerGeo: THREE.CylinderGeometry;

  // Pre-allocated math helpers
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _worldSunDir = new THREE.Vector3(44, 18, 12).normalize();
  private readonly _worldRimDir = new THREE.Vector3(-34, 14, -30).normalize();
  private readonly _invCamQuat = new THREE.Quaternion();
  private readonly _hitColor = new THREE.Color(0xffffff);
  private readonly _deployStartPos = new THREE.Vector3();
  private readonly _deployStartQuat = new THREE.Quaternion();
  private readonly _deployEndPos = new THREE.Vector3();
  private readonly _deployEndQuat = new THREE.Quaternion();
  private deployProgress = 0;

  // Input / pointer state
  private isPointerLocked = false;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Resize tracking
  private resizeObserver: ResizeObserver | null = null;
  private lastCssW = 0;
  private lastCssH = 0;

  // Loop management
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudEmitTimer = 0;
  private fpsAccumTime = 0;
  private fpsFrameCount = 0;
  private titleOrbitAngle = 0.2;
  private seenTracerIds = new Set<number>();

  // Weapon smooth visual state
  private smoothReloadDip = 0;
  private smoothSprintPose = 0;
  private smoothSlidePose = 0;
  private smoothWallPullback = 0;
  private muzzleSmokeTimer = 0;

  constructor(container: HTMLElement, callbacks: FpsSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.audio = new TacticalAudio();

    this.state = createInitialState(2, 0, this.currentLoadout);
    this.input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      moveX: 0,
      moveY: 0,
      sprint: false,
      crouch: false,
      jump: false,
      fire: false,
      ads: false,
      reload: false,
      interact: false,
      lean: 0,
    };

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.autoClear = false;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.position = 'fixed';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    // Subtle moody slate-dusk haze (low density so nothing washes out white!)
    this.scene.fog = new THREE.FogExp2(0x52606d, 0.0044);

    const rect = container.getBoundingClientRect();
    const initW = Math.max(1, Math.round(rect.width || window.innerWidth));
    const initH = Math.max(1, Math.round(rect.height || window.innerHeight));
    this.lastCssW = initW;
    this.lastCssH = initH;
    const aspect = initW / initH;
    this.renderer.setSize(initW, initH, false);

    this.camera = new THREE.PerspectiveCamera(68, aspect, 0.05, 340);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Lightweight muzzle flash light attached to world camera to illuminate nearby walls
    this.worldMuzzleLight = new THREE.PointLight(0xffa447, 0, 9, 2);
    this.worldMuzzleLight.position.set(0.16, -0.1, -0.78);
    this.camera.add(this.worldMuzzleLight);

    // Dedicated first-person viewmodel pass (50° FOV eliminates distortion, wall clipping & near-plane cuts)
    this.viewmodelScene = new THREE.Scene();
    this.viewmodelCamera = new THREE.PerspectiveCamera(50, aspect, 0.02, 8);
    this.viewmodelScene.add(this.viewmodelCamera);

    this.mats = createMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.scene.background = this.mats.skyTex;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.viewmodelScene.environment = envTex;
    // Restrain IBL so matte concrete/sandbags keep rich dark shadows while metal still gleams!
    (this.scene as unknown as { environmentIntensity: number }).environmentIntensity = 0.42;
    (this.viewmodelScene as unknown as { environmentIntensity: number }).environmentIntensity = 0.52;
    pmrem.dispose();

    // Teal & Orange Cinematic Golden-Hour Rig: cool sky shadows vs warm low-angle sun
    this.hemiLight = new THREE.HemisphereLight(0x5c8ab5, 0x3b2d20, 0.48);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb66e, 3.05);
    this.sunLight.position.set(44, 18, 12);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 8;
    this.sunLight.shadow.camera.far = 145;
    const d = 52;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.022;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x4b85bd, 0.85);
    this.rimLight.position.set(-34, 14, -30);
    this.scene.add(this.rimLight);

    // 3D Battle Royale closing safe zone gas wall & next ring marker
    const zoneGeo = new THREE.CylinderGeometry(1, 1, 26, 48, 1, true);
    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.zoneWallMesh = new THREE.Mesh(zoneGeo, zoneMat);
    this.zoneWallMesh.position.y = 13;
    this.zoneWallMesh.visible = false;
    this.scene.add(this.zoneWallMesh);

    const nextRingGeo = new THREE.RingGeometry(0.96, 1.0, 48);
    nextRingGeo.rotateX(-Math.PI / 2);
    const nextRingMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.zoneNextRing = new THREE.Mesh(nextRingGeo, nextRingMat);
    this.zoneNextRing.position.y = 0.08;
    this.zoneNextRing.visible = false;
    this.scene.add(this.zoneNextRing);

    // Matching directional lighting rig for the rifle viewmodel (rotated to world sun angle per frame)
    const vmHemi = new THREE.HemisphereLight(0x6b9ac4, 0x3f2e20, 0.62);
    this.viewmodelScene.add(vmHemi);
    this.vmSun = new THREE.DirectionalLight(0xffbc78, 2.75);
    this.vmSun.position.copy(this._worldSunDir).multiplyScalar(4);
    this.viewmodelScene.add(this.vmSun);
    this.vmRim = new THREE.DirectionalLight(0x5894cf, 1.05);
    this.vmRim.position.copy(this._worldRimDir).multiplyScalar(4);
    this.viewmodelScene.add(this.vmRim);
    // Dynamic emergency beacon bounce light reflecting red/amber strobe off receiver & barrel
    this.vmBeaconLight = new THREE.PointLight(0xff3b2f, 0, 5.5, 1.7);
    this.vmBeaconLight.position.set(0.35, 0.32, -0.55);
    this.viewmodelScene.add(this.vmBeaconLight);

    // Distant battlefield helicopter, smoke plumes & explosions
    this.battlefield = buildBattlefieldAtmosphere(this.mats);
    this.scene.add(this.battlefield.group);

    // Shared FX geometries
    this.sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.14);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc65a });
    this.metalSparkMat = new THREE.MeshBasicMaterial({ color: 0xff9b26 });
    this.woodChipGeo = new THREE.BoxGeometry(0.055, 0.016, 0.022);
    this.woodChipMat = new THREE.MeshBasicMaterial({ color: 0x9d7348 });
    this.armorShardGeo = new THREE.BoxGeometry(0.048, 0.036, 0.018);
    this.armorShardMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.smokeGeo = new THREE.PlaneGeometry(0.45, 0.45);
    this.casingGeo = new THREE.CylinderGeometry(0.0055, 0.006, 0.038, 8);
    this.decalGeo = new THREE.PlaneGeometry(0.11, 0.11);
    this.tracerGeo = new THREE.CylinderGeometry(0.011, 0.011, 1, 6);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.grenadeGeo = new THREE.SphereGeometry(0.095, 12, 10);
    this.fragGrenadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4d36, roughness: 0.56, metalness: 0.45 });
    this.flashGrenadeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.36, metalness: 0.72, emissive: 0x1e293b, emissiveIntensity: 0.25 });
    this.shockwaveGeo = new THREE.RingGeometry(0.5, 1.0, 28);
    this.shockwaveGeo.rotateX(-Math.PI / 2);
    this.scene.add(this.fxGroup);

    this.rifle = buildAssaultRifle(this.mats);
    this.rifle.setOptic(this.currentLoadout.optic);
    this.rifle.setSuppressor(this.currentLoadout.suppressor);
    this.viewmodelScene.add(this.rifle.root);

    this.pistol = buildSuppressedPistol(this.mats);
    this.pistol.root.visible = false;
    this.viewmodelScene.add(this.pistol.root);

    this.knife = buildTacticalKnife(this.mats);
    this.knife.root.visible = false;
    this.viewmodelScene.add(this.knife.root);

    this.loadStage(2, false, 0);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private loadStage(stageIndex: number, startPlaying: boolean, carryoverScore: number): void {
    if (this.arena) {
      this.scene.remove(this.arena.group);
      this.arena.dispose();
      this.arena = null;
    }
    this.clearFx();

    this.state = createInitialState(stageIndex, carryoverScore, this.currentLoadout, this.currentMode);
    this.state.phase = startPlaying ? 'playing' : 'title';
    this.seenTracerIds.clear();

    this.arena = buildArena(STAGES[stageIndex], this.state.enemies, this.state.allies, this.mats, this.state.lootItems);
    this.scene.add(this.arena.group);

    // Toggle distant outdoor battlefield atmosphere on/off for underground bunker
    this.battlefield.group.visible = this.state.stageTheme !== 'underground_bunker';
    this.applyThemeLighting(this.state.stageTheme === 'underground_bunker' ? 1 : 0);

    this.rifle.setOptic(this.currentLoadout.optic);
    this.rifle.setSuppressor(this.currentLoadout.suppressor);
    this.setViewmodelVisible(startPlaying);
    if (startPlaying) {
      this.syncCameraToPlayer();
    }
    this.emitHud();
  }

  private applyThemeLighting(undergroundBlend: number): void {
    const isBunker = this.state.stageTheme === 'underground_bunker';
    const fog = this.scene.fog as THREE.FogExp2;
    if (isBunker) {
      // Shift crisply from golden-hour surface deck down into moody wet-concrete tunnel!
      const u = THREE.MathUtils.clamp(undergroundBlend, 0, 1);
      fog.color.setHex(0x52606d).lerp(new THREE.Color(0x162028), u);
      fog.density = THREE.MathUtils.lerp(0.0052, 0.0115, u);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.46, 0.24, u);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.7, 0.95, u);
      this.rimLight.intensity = THREE.MathUtils.lerp(0.82, 0.55, u);
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.95, 1.06, u);
    } else {
      fog.color.setHex(0x52606d);
      fog.density = 0.0044;
      this.hemiLight.intensity = 0.48;
      this.sunLight.intensity = 3.05;
      this.rimLight.intensity = 0.85;
      this.renderer.toneMappingExposure = 0.95;
    }
  }

  private clearFx(): void {
    this.sparks.forEach((p) => this.fxGroup.remove(p.mesh));
    this.sparks = [];
    this.smokes.forEach((p) => {
      this.fxGroup.remove(p.mesh);
      p.mat.dispose();
    });
    this.smokes = [];
    this.casings.forEach((c) => this.fxGroup.remove(c.mesh));
    this.casings = [];
    this.tracers.forEach((t) => {
      this.fxGroup.remove(t.line);
      t.mat.dispose();
    });
    this.tracers = [];
    this.shockwaves.forEach((sw) => {
      this.fxGroup.remove(sw.mesh);
      sw.mat.dispose();
    });
    this.shockwaves = [];
    this.grenadeMeshes.forEach((m) => this.fxGroup.remove(m));
    this.grenadeMeshes.clear();
    this.decals.forEach((d) => {
      this.fxGroup.remove(d);
      (d.material as THREE.Material).dispose();
    });
    this.decals = [];
  }

  // --- Public API for React UI & Touch Controls ---
  public previewStage(stageIndex: number): void {
    if (this.state.phase !== 'title') return;
    this.loadStage(stageIndex, false, 0);
  }

  public setLoadout(loadout: LoadoutConfig): void {
    this.currentLoadout = { ...loadout };
    applyLoadout(this.state, loadout);
    this.rifle.setOptic(loadout.optic);
    this.rifle.setSuppressor(loadout.suppressor);
    this.emitHud();
  }

  public setSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.audio.setVolume(settings.volume);
    if (!this.isSoftwareGl) {
      const pr = settings.quality === 'low' ? 1 : settings.quality === 'medium' ? Math.min(window.devicePixelRatio, 1.35) : Math.min(window.devicePixelRatio, 2);
      this.renderer.setPixelRatio(pr);
      const enableShadows = settings.quality !== 'low';
      this.renderer.shadowMap.enabled = enableShadows;
      this.sunLight.castShadow = enableShadows;
      this.updateViewportSize(true);
    }
    if (this.arena?.dustPoints) {
      this.arena.dustPoints.visible = settings.quality !== 'low';
    }
  }

  public setMode(mode: GameMode): void {
    if (this.currentMode === mode) return;
    this.currentMode = mode;
    if (this.state.phase === 'title') {
      this.loadStage(this.state.stageIndex, false, 0);
    }
  }

  public startGame(stageIndex?: number): void {
    this.audio.unlock();
    this.audio.startHeliAmbience();
    const targetStage = stageIndex !== undefined ? stageIndex : this.state.stageIndex;

    if (this.state.phase === 'title') {
      // Smooth cinematic zoom-in from orbiting battlefield camera to player eyes!
      if (targetStage !== this.state.stageIndex) {
        this.loadStage(targetStage, false, 0);
      }
      this._deployStartPos.copy(this.camera.position);
      this._deployStartQuat.copy(this.camera.quaternion);
      const p = this.state.player;
      this._deployEndPos.set(p.position.x, p.position.y + p.eyeHeight, p.position.z);
      const euler = new THREE.Euler(p.pitch, p.yaw, 0, 'YXZ');
      this._deployEndQuat.setFromEuler(euler);
      this.deployProgress = 0;
      this.state.phase = 'deploying';
      this.emitHud();
      return;
    }

    this.loadStage(targetStage, true, 0);
    this.requestLock();
  }

  public nextStage(): void {
    this.audio.unlock();
    this.audio.startHeliAmbience();
    const nextIdx = (this.state.stageIndex + 1) % this.state.totalStages;
    this.loadStage(nextIdx, true, this.state.totalScore);
    this.requestLock();
  }

  public resumeGame(): void {
    this.audio.unlock();
    this.audio.startHeliAmbience();
    if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
      this.rifle.root.visible = true;
      this.emitHud();
      this.requestLock();
    }
  }

  public pauseGame(): void {
    if (this.state.phase === 'playing') {
      this.state.phase = 'paused';
      this.input.fire = false;
      this.input.ads = false;
      this.audio.stopHeliAmbience();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.emitHud();
    }
  }

  public restartStage(): void {
    this.audio.unlock();
    this.audio.startHeliAmbience();
    this.loadStage(this.state.stageIndex, true, 0);
    this.requestLock();
  }

  public returnToTitle(): void {
    this.audio.stopHeliAmbience();
    this.input.fire = false;
    this.input.ads = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.loadStage(this.state.stageIndex, false, 0);
  }

  public setMuted(muted: boolean): void {
    this.audio.unlock();
    this.audio.setMuted(muted);
  }

  public selectWeapon(slot: WeaponSlot): void {
    this.audio.unlock();
    if (this.state.phase === 'playing') {
      switchWeapon(this.state, slot);
      this.emitHud();
    }
  }

  public cycleActiveWeapon(dir: 1 | -1 = 1): void {
    this.audio.unlock();
    if (this.state.phase === 'playing') {
      cycleWeapon(this.state, dir);
      this.emitHud();
    }
  }

  public triggerInteract(): void {
    this.audio.unlock();
    if (this.state.phase === 'playing') {
      this.input.interact = true;
    }
  }

  public toggleFireMode(): void {
    this.audio.unlock();
    if (this.state.phase === 'playing') {
      cycleFireMode(this.state);
      this.emitHud();
    }
  }

  public throwActiveGrenade(): void {
    this.audio.unlock();
    if (this.state.phase === 'playing') {
      throwGrenade(this.state);
      this.emitHud();
    }
  }

  public switchGrenadeKind(): void {
    this.audio.unlock();
    if (this.state.phase === 'playing') {
      toggleGrenadeKind(this.state);
      this.emitHud();
    }
  }

  public setLean(dir: -1 | 0 | 1): void {
    this.input.lean = dir;
  }

  private setViewmodelVisible(visible: boolean): void {
    const slot = this.state.player.weapon.slot;
    this.rifle.root.visible = visible && slot === 'rifle';
    this.pistol.root.visible = visible && slot === 'pistol';
    this.knife.root.visible = visible && slot === 'knife';
  }

  // Touch control bridges
  public setVirtualStick(x: number, y: number): void {
    this.input.moveX = x;
    this.input.moveY = y;
  }

  public setTouchInput(action: 'sprint' | 'crouch' | 'jump' | 'fire' | 'ads' | 'reload' | 'interact', active: boolean): void {
    this.audio.unlock();
    if (action === 'reload') {
      if (active && this.state.phase === 'playing') triggerReload(this.state);
      return;
    }
    this.input[action] = active;
  }

  public applyTouchLookDelta(dx: number, dy: number): void {
    if (this.state.phase !== 'playing') return;
    const touchSensitivity = 0.0046 * this.settings.sensitivity;
    rotateView(this.state, -dx * touchSensitivity, -dy * touchSensitivity);
  }

  public requestLock(): void {
    try {
      const el = this.renderer.domElement;
      if (el.requestPointerLock) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Fallback drag-look stays active
    }
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(getHudSnapshot(this.state));
  }

  // Keyboard & mouse listeners
  private updateViewportSize(force = false): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    if (!force && w === this.lastCssW && h === this.lastCssH) return;
    this.lastCssW = w;
    this.lastCssH = h;
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.aspect = aspect;
    this.viewmodelCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private handleResize = () => {
    this.updateViewportSize(true);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.repeat && (e.code === 'KeyR' || e.code === 'Escape')) return;
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = true;
        break;
      case 'KeyC':
      case 'ControlLeft':
        this.input.crouch = true;
        break;
      case 'Space':
        if (this.state.phase === 'playing') {
          e.preventDefault();
          this.input.jump = true;
        }
        break;
      case 'KeyR':
        if (this.state.phase === 'playing') triggerReload(this.state);
        break;
      case 'KeyQ':
        if (this.state.phase === 'playing') this.input.lean = -1;
        break;
      case 'KeyE':
        if (this.state.phase === 'playing') this.input.lean = 1;
        break;
      case 'KeyB':
        if (this.state.phase === 'playing' && !e.repeat) this.toggleFireMode();
        break;
      case 'KeyG':
        if (this.state.phase === 'playing' && !e.repeat) this.throwActiveGrenade();
        break;
      case 'Digit4':
        if (this.state.phase === 'playing' && !e.repeat) this.switchGrenadeKind();
        break;
      case 'Tab':
        if (this.state.phase === 'playing') {
          e.preventDefault();
          this.cycleActiveWeapon(1);
        }
        break;
      case 'KeyF':
        this.input.interact = true;
        break;
      case 'Digit1':
        if (this.state.phase === 'playing') this.selectWeapon('rifle');
        break;
      case 'Digit2':
        if (this.state.phase === 'playing') this.selectWeapon('pistol');
        break;
      case 'Digit3':
        if (this.state.phase === 'playing') this.selectWeapon('knife');
        break;
      case 'Escape':
      case 'KeyP':
        if (this.state.phase === 'playing') this.pauseGame();
        else if (this.state.phase === 'paused') this.resumeGame();
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = false;
        break;
      case 'KeyC':
      case 'ControlLeft':
        this.input.crouch = false;
        break;
      case 'Space':
        this.input.jump = false;
        break;
      case 'KeyQ':
        if (this.input.lean === -1) this.input.lean = 0;
        break;
      case 'KeyE':
        if (this.input.lean === 1) this.input.lean = 0;
        break;
      case 'KeyF':
        this.input.interact = false;
        break;
    }
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.state.phase !== 'playing') return;
    if (Math.abs(e.deltaY) < 4) return;
    this.cycleActiveWeapon(e.deltaY > 0 ? 1 : -1);
  };

  private handlePointerLockChange = () => {
    this.isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange(this.isPointerLocked);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.state.phase !== 'playing') return;
    this.audio.unlock();

    if (e.button === 0) {
      this.input.fire = true;
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (!this.isPointerLocked) this.requestLock();
    } else if (e.button === 2) {
      this.input.ads = true;
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.input.fire = false;
      this.isDragging = false;
    } else if (e.button === 2) {
      this.input.ads = false;
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.state.phase !== 'playing') return;
    const sensitivity = 0.0022 * this.settings.sensitivity;

    if (this.isPointerLocked) {
      rotateView(this.state, -e.movementX * sensitivity, -e.movementY * sensitivity);
    } else if (this.isDragging || e.buttons > 0) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      rotateView(this.state, -dx * sensitivity * 1.45, -dy * sensitivity * 1.45);
    } else {
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private touchLookId: number | null = null;
  private touchLookX = 0;
  private touchLookY = 0;

  private handleTouchStart = (e: TouchEvent) => {
    if (this.state.phase !== 'playing') return;
    this.audio.unlock();
    const halfW = window.innerWidth * 0.42;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (this.touchLookId === null && t.clientX >= halfW) {
        this.touchLookId = t.identifier;
        this.touchLookX = t.clientX;
        this.touchLookY = t.clientY;
        break;
      }
    }
  };

  private handleTouchMove = (e: TouchEvent) => {
    if (this.state.phase !== 'playing' || this.touchLookId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.touchLookId) {
        e.preventDefault();
        const dx = t.clientX - this.touchLookX;
        const dy = t.clientY - this.touchLookY;
        this.touchLookX = t.clientX;
        this.touchLookY = t.clientY;
        this.applyTouchLookDelta(dx, dy);
        break;
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent) => {
    if (this.touchLookId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.touchLookId) {
        this.touchLookId = null;
        break;
      }
    }
  };

  private handleContextMenu = (e: MouseEvent) => e.preventDefault();
  private handleContextLost = (e: Event) => e.preventDefault();

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    dom.addEventListener('mousedown', this.handleMouseDown);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    dom.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    dom.addEventListener('touchend', this.handleTouchEnd, { passive: true });
    dom.addEventListener('touchcancel', this.handleTouchEnd, { passive: true });
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    dom.removeEventListener('mousedown', this.handleMouseDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('touchstart', this.handleTouchStart);
    dom.removeEventListener('touchmove', this.handleTouchMove);
    dom.removeEventListener('touchend', this.handleTouchEnd);
    dom.removeEventListener('touchcancel', this.handleTouchEnd);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
  }

  // VFX Spawners
  private spawnImpactFx(pos: Vec3, normal: Vec3, material: 'concrete' | 'metal' | 'wood' | 'target'): void {
    const baseNormal = this._v1.set(normal.x, normal.y, normal.z).normalize();
    if (material !== 'target') {
      this.audio.playImpactSound(material);
    }

    const isMetal = material === 'metal' || material === 'target';
    const sparkCount = material === 'wood' ? 7 : isMetal ? 12 : 5;
    const pGeo = material === 'wood' ? this.woodChipGeo : this.sparkGeo;
    const pMat = material === 'wood' ? this.woodChipMat : isMetal ? this.metalSparkMat : this.sparkMat;
    for (let i = 0; i < sparkCount; i++) {
      const mesh = new THREE.Mesh(pGeo, pMat);
      mesh.position.set(pos.x, pos.y, pos.z);
      const speed = material === 'wood' ? 1.8 + Math.random() * 3.8 : (isMetal ? 3.8 : 2.6) + Math.random() * 5.6;
      const vel = new THREE.Vector3(
        baseNormal.x + (Math.random() - 0.5) * 1.7,
        baseNormal.y + Math.random() * 1.35,
        baseNormal.z + (Math.random() - 0.5) * 1.7
      )
        .normalize()
        .multiplyScalar(speed);
      mesh.lookAt(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z);
      this.fxGroup.add(mesh);
      this.sparks.push({ mesh, vel, life: material === 'wood' ? 0.36 + Math.random() * 0.2 : 0.16 + Math.random() * 0.2, maxLife: 0.5 });
    }

    const puffMat = new THREE.MeshBasicMaterial({
      map: this.mats.smokeTex,
      transparent: true,
      opacity: material === 'metal' ? 0.45 : 0.72,
      depthWrite: false,
      color: material === 'wood' ? 0xcab089 : material === 'metal' ? 0xaab0b5 : 0xd0c6b5,
    });
    const puff = new THREE.Mesh(this.smokeGeo, puffMat);
    puff.position.set(pos.x + baseNormal.x * 0.08, pos.y + baseNormal.y * 0.08, pos.z + baseNormal.z * 0.08);
    puff.scale.setScalar(0.55);
    this.fxGroup.add(puff);
    this.smokes.push({
      mesh: puff,
      mat: puffMat,
      vel: new THREE.Vector3(
        baseNormal.x * 0.8 + (Math.random() - 0.5) * 0.4,
        0.7 + Math.random() * 0.6,
        baseNormal.z * 0.8 + (Math.random() - 0.5) * 0.4
      ),
      life: 0.55 + Math.random() * 0.25,
      maxLife: 0.8,
      growRate: 2.2,
    });

    if (material !== 'target') {
      const decalMat = new THREE.MeshBasicMaterial({
        map: this.mats.bulletHoleTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const decal = new THREE.Mesh(this.decalGeo, decalMat);
      decal.position.set(pos.x + baseNormal.x * 0.012, pos.y + baseNormal.y * 0.012, pos.z + baseNormal.z * 0.012);
      this._v2.set(pos.x + baseNormal.x, pos.y + baseNormal.y, pos.z + baseNormal.z);
      decal.lookAt(this._v2);
      decal.rotateZ(Math.random() * Math.PI * 2);
      this.fxGroup.add(decal);
      this.decals.push(decal);
      if (this.decals.length > this.MAX_DECALS) {
        const old = this.decals.shift();
        if (old) {
          this.fxGroup.remove(old);
          (old.material as THREE.Material).dispose();
        }
      }
    }
  }

  private spawnArmorBreakFx(): void {
    this.camera.updateMatrixWorld(true);
    const origin = this._v1.set(0, -0.1, -0.65).applyMatrix4(this.camera.matrixWorld);
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(this.armorShardGeo, this.armorShardMat);
      mesh.position.copy(origin);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 4.5, 0.8 + Math.random() * 2.8, (Math.random() - 0.5) * 3.5);
      vel.applyQuaternion(this.camera.quaternion);
      this.fxGroup.add(mesh);
      this.sparks.push({ mesh, vel, life: 0.48 + Math.random() * 0.25, maxLife: 0.72 });
    }
  }

  private spawnShellCasing(): void {
    const casing = new THREE.Mesh(this.casingGeo, this.mats.gunBrass);
    const isPistol = this.state.player.weapon.slot === 'pistol';
    const rigRoot = isPistol ? this.pistol.root : this.rifle.root;
    const anchor = isPistol ? this.pistol.ejectionAnchor : this.rifle.ejectionAnchor;
    rigRoot.updateMatrixWorld(true);
    anchor.getWorldPosition(this._v1);
    this.camera.updateMatrixWorld(true);
    this.camera.localToWorld(this._v1);
    casing.position.copy(this._v1);
    this._v2.set(2.4 + Math.random() * 0.9, 1.85 + Math.random() * 0.7, 0.35 + (Math.random() - 0.5) * 0.5);
    this._v2.applyQuaternion(this.camera.quaternion);
    this.fxGroup.add(casing);
    this.casings.push({
      mesh: casing,
      vel: this._v2.clone(),
      rotVel: new THREE.Vector3(14 + Math.random() * 12, 10 + Math.random() * 10, 18 + Math.random() * 12),
      life: 2.2,
      bounces: 0,
    });
    if (this.casings.length > 26) {
      const old = this.casings.shift();
      if (old) this.fxGroup.remove(old.mesh);
    }
  }

  private spawnMuzzleSmoke(heat: number): void {
    if (this.smokes.length > 34) return;
    const isPistol = this.state.player.weapon.slot === 'pistol';
    const rigRoot = isPistol ? this.pistol.root : this.rifle.root;
    const anchor = isPistol ? this.pistol.muzzleWorldAnchor : this.rifle.muzzleWorldAnchor;
    rigRoot.updateMatrixWorld(true);
    anchor.getWorldPosition(this._v1);
    this.camera.updateMatrixWorld(true);
    this.camera.localToWorld(this._v1);
    const puffMat = new THREE.MeshBasicMaterial({
      map: this.mats.smokeTex,
      transparent: true,
      opacity: Math.min(0.36, 0.14 + heat * 0.2),
      depthWrite: false,
      color: this.state.stageTheme === 'underground_bunker' ? 0xb8c4cf : 0xd8d2c6,
    });
    const puff = new THREE.Mesh(this.smokeGeo, puffMat);
    puff.position.copy(this._v1);
    puff.scale.setScalar(0.18 + Math.random() * 0.08);
    this.fxGroup.add(puff);
    this.smokes.push({
      mesh: puff,
      mat: puffMat,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.16, 0.38 + Math.random() * 0.24, (Math.random() - 0.5) * 0.16),
      life: 0.42 + Math.random() * 0.22,
      maxLife: 0.64,
      growRate: 0.95,
    });
  }

  private spawnTracer(origin: Vec3, end: Vec3, faction: 'player' | 'ally' | 'enemy' | 'ambient'): void {
    const s = this._v1.set(origin.x, origin.y, origin.z);
    const e = this._v2.set(end.x, end.y, end.z);
    const len = s.distanceTo(e);
    if (len < 0.2) return;

    const color =
      faction === 'enemy' ? 0xff4636 : faction === 'ally' ? 0x67e8f9 : faction === 'ambient' ? 0xffb347 : 0xffe4a3;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: faction === 'ambient' ? 0.65 : 0.88,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    const thickness = faction === 'ambient' ? 1.8 : faction === 'enemy' ? 1.45 : 0.9;
    mesh.scale.set(thickness, thickness, Math.min(len, faction === 'ambient' ? 22 : 14));
    mesh.position.copy(s).lerp(e, faction === 'ambient' ? 0.5 : 0.35);
    mesh.lookAt(e);
    this.fxGroup.add(mesh);
    const maxLife = faction === 'ambient' ? 0.24 : faction === 'player' ? 0.065 : 0.13;
    this.tracers.push({ line: mesh, mat, life: maxLife, maxLife });
  }

  private spawnShockwave(pos: Vec3, colorHex: number, maxScale: number, duration: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
    mesh.position.set(pos.x, Math.max(0.08, pos.y), pos.z);
    mesh.scale.setScalar(0.2);
    this.fxGroup.add(mesh);
    this.shockwaves.push({ mesh, mat, life: duration, maxLife: duration, maxScale });
  }

  private updateFx(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.fxGroup.remove(s.mesh);
        this.sparks.splice(i, 1);
        continue;
      }
      s.vel.y -= 13.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      this._v3.copy(s.mesh.position).add(s.vel);
      s.mesh.lookAt(this._v3);
      s.mesh.scale.setScalar(s.life / s.maxLife);
    }

    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const sm = this.smokes[i];
      sm.life -= dt;
      if (sm.life <= 0) {
        this.fxGroup.remove(sm.mesh);
        sm.mat.dispose();
        this.smokes.splice(i, 1);
        continue;
      }
      sm.mesh.position.addScaledVector(sm.vel, dt);
      sm.mesh.scale.addScalar(sm.growRate * dt);
      sm.mesh.quaternion.copy(this.camera.quaternion);
      sm.mat.opacity = (sm.life / sm.maxLife) * 0.6;
    }

    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.fxGroup.remove(c.mesh);
        this.casings.splice(i, 1);
        continue;
      }
      c.vel.y -= 15.0 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rotVel.x * dt;
      c.mesh.rotation.y += c.rotVel.y * dt;
      c.mesh.rotation.z += c.rotVel.z * dt;
      const floorY = sampleGroundY(c.mesh.position.x, c.mesh.position.z, c.mesh.position.y + 0.5, this.state.floorZones) + 0.015;
      if (c.mesh.position.y < floorY) {
        c.mesh.position.y = floorY;
        const impactVy = Math.abs(c.vel.y);
        if (c.bounces < 2 && impactVy > 0.65 && (this.state.phase === 'playing' || this.state.phase === 'deploying')) {
          this.audio.playCasingBounce(
            this.state.stageTheme === 'underground_bunker',
            c.bounces === 0 ? Math.min(1, impactVy / 3.2) : 0.45
          );
          c.bounces++;
        }
        c.vel.y = impactVy * 0.42;
        c.vel.x *= 0.62;
        c.vel.z *= 0.62;
        c.rotVel.multiplyScalar(0.55);
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.fxGroup.remove(t.line);
        t.mat.dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      t.mat.opacity = (t.life / t.maxLife) * 0.85;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.fxGroup.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      sw.mesh.scale.setScalar(0.35 + p * sw.maxScale);
      sw.mat.opacity = (1 - p) * 0.78;
    }

    // Sync 3D thrown grenade meshes
    const aliveIds = new Set<number>();
    for (let i = 0; i < this.state.grenades.length; i++) {
      const g = this.state.grenades[i];
      aliveIds.add(g.id);
      let mesh = this.grenadeMeshes.get(g.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.grenadeGeo, g.kind === 'frag' ? this.fragGrenadeMat : this.flashGrenadeMat);
        mesh.castShadow = true;
        this.fxGroup.add(mesh);
        this.grenadeMeshes.set(g.id, mesh);
      }
      mesh.position.set(g.position.x, g.position.y, g.position.z);
      mesh.rotation.x += g.velocity.z * dt * 2.2;
      mesh.rotation.z -= g.velocity.x * dt * 2.2;
    }
    for (const [id, mesh] of this.grenadeMeshes) {
      if (!aliveIds.has(id)) {
        this.fxGroup.remove(mesh);
        this.grenadeMeshes.delete(id);
      }
    }
  }

  private syncCameraToPlayer(): void {
    const p = this.state.player;
    const shakeAmt = this.state.screenShake * 0.014;
    const shakeX = (Math.random() - 0.5) * shakeAmt;
    const shakeY = (Math.random() - 0.5) * shakeAmt;

    const bobScale = (1 - p.weapon.adsProgress * 0.78) * (p.crouching ? 0.65 : 1.0);
    const bobVert = Math.sin(p.bobPhase * 2) * 0.024 * p.bobAmount * bobScale;
    const bobSide = Math.cos(p.bobPhase) * 0.014 * p.bobAmount * bobScale;
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    this.camera.position.set(
      p.position.x + p.leanOffsetX + rightX * bobSide,
      p.position.y + p.eyeHeight + bobVert - p.landDip,
      p.position.z + p.leanOffsetZ + rightZ * bobSide
    );
    this.camera.rotation.set(p.pitch + shakeY, p.yaw + shakeX, p.strafeTilt + p.damageRoll + p.leanAmount * -0.11);

    const adsZoomDrop = p.weapon.optic === 'scope_2x' ? 28 : p.weapon.optic === 'holo' ? 21 : 18;
    const targetFov =
      68 - p.weapon.adsProgress * adsZoomDrop + (p.sliding ? 9.5 : p.sprinting ? 6.5 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 0.22);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateRifleAnimation(dt: number): void {
    const p = this.state.player;
    const w = p.weapon;

    // Aspect-aware responsive placement so M4A1 never clips or distorts on any viewport shape
    const aspect = this.viewmodelCamera.aspect || 16 / 9;
    const aspectFactor = THREE.MathUtils.clamp(aspect / 1.55, 0.52, 1.06);
    const narrowT = 1 - THREE.MathUtils.clamp((aspect - 0.55) / 1.0, 0, 1);

    const hipScale = THREE.MathUtils.lerp(0.92, 0.76, narrowT);
    const adsScale = 0.92;
    const scale = THREE.MathUtils.lerp(hipScale, adsScale, w.adsProgress);
    this.rifle.root.scale.setScalar(scale);

    const hipX = this.rifle.hipPos.x * aspectFactor;
    const hipY = this.rifle.hipPos.y - narrowT * 0.012;
    const hipZ = this.rifle.hipPos.z - narrowT * 0.085;

    // Reticle center in gunPivot local space is y = +0.090, so ADS sits at (0, -0.090 * adsScale, adsZ)
    const adsY = this.rifle.adsPos.y * adsScale;
    const adsZ = this.rifle.adsPos.z;

    const baseX = THREE.MathUtils.lerp(hipX, 0, w.adsProgress);
    const baseY = THREE.MathUtils.lerp(hipY, adsY, w.adsProgress);
    const baseZ = THREE.MathUtils.lerp(hipZ, adsZ, w.adsProgress);

    // Sync viewmodel FOV gently during ADS (kept narrower than world FOV for realistic weapon proportions)
    const targetVmFov = 50 - w.adsProgress * (w.optic === 'scope_2x' ? 12 : w.optic === 'holo' ? 9 : 7);
    if (Math.abs(this.viewmodelCamera.fov - targetVmFov) > 0.05) {
      this.viewmodelCamera.fov = THREE.MathUtils.lerp(this.viewmodelCamera.fov, targetVmFov, 0.22);
      this.viewmodelCamera.updateProjectionMatrix();
    }

    const adsDamp = 1 - w.adsProgress * 0.86;
    const bobX = Math.cos(p.bobPhase) * 0.0085 * p.bobAmount * adsDamp;
    const bobY = Math.abs(Math.sin(p.bobPhase)) * -0.01 * p.bobAmount * adsDamp;
    const breathY = Math.sin(p.bobPhase * 0.7) * 0.002 * adsDamp;

    this.smoothSprintPose = THREE.MathUtils.damp(this.smoothSprintPose, p.sprinting && !p.sliding ? 1 : 0, 10, dt);
    this.smoothSlidePose = THREE.MathUtils.damp(this.smoothSlidePose, p.sliding ? 1 : 0, 12, dt);
    this.smoothReloadDip = THREE.MathUtils.damp(this.smoothReloadDip, w.reloading ? 1 : 0, 11, dt);
    this.smoothWallPullback = THREE.MathUtils.damp(this.smoothWallPullback, p.wallProximity, 14, dt);
    const rp = w.reloadProgress;

    if (w.reloading) {
      let magOffset = 0;
      if (rp < 0.35) magOffset = rp / 0.35;
      else if (rp < 0.65) magOffset = 1 - (rp - 0.35) / 0.3;
      this.rifle.magazine.position.y = -0.066 - magOffset * 0.22;
      this.rifle.magazine.rotation.z = magOffset * 0.18;

      let chPull = 0;
      if (rp > 0.74 && rp < 0.88) chPull = (rp - 0.74) / 0.14;
      else if (rp >= 0.88) chPull = Math.max(0, 1 - (rp - 0.88) / 0.12);
      this.rifle.chargingHandle.position.z = chPull * 0.055;
    } else {
      this.rifle.magazine.position.y = THREE.MathUtils.damp(this.rifle.magazine.position.y, -0.066, 16, dt);
      this.rifle.magazine.rotation.z = THREE.MathUtils.damp(this.rifle.magazine.rotation.z, 0, 16, dt);
      this.rifle.chargingHandle.position.z = THREE.MathUtils.damp(this.rifle.chargingHandle.position.z, 0, 18, dt);
    }

    const kickZ = w.recoilKick * 0.054 * (1 - w.adsProgress * 0.34);
    const kickPitch = w.recoilKick * 0.082 * (1 - w.adsProgress * 0.42);
    const kickRoll = w.recoilYaw * 1.2;
    // Equip drop/raise animation across weapon slots
    const equipDip = (1 - w.equipProgress) * 0.24;
    const equipPitch = -(1 - w.equipProgress) * 0.48;
    const wp = this.smoothWallPullback * (1 - w.adsProgress * 0.6);

    // Align golden-hour sun & cool teal rim light inside viewmodel space to world camera orientation
    this._invCamQuat.copy(this.camera.quaternion).invert();
    this.vmSun.position.copy(this._worldSunDir).applyQuaternion(this._invCamQuat).multiplyScalar(4);
    this.vmRim.position.copy(this._worldRimDir).applyQuaternion(this._invCamQuat).multiplyScalar(4);

    // Toggle active weapon rig visibility
    this.rifle.root.visible = w.slot === 'rifle';
    this.pistol.root.visible = w.slot === 'pistol';
    this.knife.root.visible = w.slot === 'knife';

    // Update barrel heat cherry-orange emissive glow on rifle & suppressor
    const heatGlow = Math.pow(Math.max(0, w.barrelHeat - 0.16) / 0.84, 1.45);
    this.rifle.barrelMat.emissiveIntensity = heatGlow * 2.55;
    this.pistol.barrelMat.emissiveIntensity = heatGlow * 1.4;

    if (w.slot === 'rifle') {
      this.rifle.root.position.set(
        baseX + bobX - this.smoothSprintPose * 0.065 - this.smoothReloadDip * 0.032 - this.smoothSlidePose * 0.045 - wp * 0.035,
        baseY + bobY + breathY - this.smoothSprintPose * 0.038 - this.smoothReloadDip * 0.042 - this.smoothSlidePose * 0.025 + wp * 0.04 - equipDip,
        baseZ + kickZ + wp * 0.14
      );
      const convFade = 1 - w.adsProgress;
      const convYaw = Math.atan2(hipX, 28) * convFade;
      const convPitch = Math.atan2(-hipY, 28) * convFade;
      this.rifle.root.rotation.set(
        convPitch + kickPitch - this.smoothSprintPose * 0.08 + this.smoothReloadDip * 0.18 + wp * 0.24 - this.smoothSlidePose * 0.04 + equipPitch,
        convYaw + this.smoothSprintPose * 0.44 + this.smoothReloadDip * 0.22 + this.smoothSlidePose * 0.14,
        kickRoll + p.strafeTilt * 1.05 + p.damageRoll * 1.6 - this.smoothSprintPose * 0.26 + this.smoothReloadDip * 0.44 + this.smoothSlidePose * 0.26 + wp * 0.28
      );
      this.rifle.boltCarrier.position.z = -0.032 + w.boltBlowback * 0.042;
      const flashOn = w.muzzleFlashTimer > 0;
      this.rifle.muzzleFlash.visible = flashOn;
      this.pistol.muzzleFlash.visible = false;
      this.pistol.muzzleLight.intensity = 0;
      if (flashOn) {
        this.rifle.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        const sup = this.state.loadout.suppressor;
        this.rifle.muzzleFlash.scale.setScalar(sup ? 0.34 + Math.random() * 0.16 : 0.85 + Math.random() * 0.55);
        this.rifle.muzzleLight.intensity = sup ? 3.0 : 12.0;
        this.worldMuzzleLight.intensity = sup ? 2.4 : 12.5;
      } else {
        this.rifle.muzzleLight.intensity = 0;
        this.worldMuzzleLight.intensity = 0;
      }
      this.rifle.reticleMat.opacity = 0.72 + w.adsProgress * 0.28;
    } else if (w.slot === 'pistol') {
      const pHipX = this.pistol.hipPos.x * aspectFactor;
      const pAdsY = this.pistol.adsPos.y;
      const px = THREE.MathUtils.lerp(pHipX, 0, w.adsProgress);
      const py = THREE.MathUtils.lerp(this.pistol.hipPos.y, pAdsY, w.adsProgress);
      const pz = THREE.MathUtils.lerp(this.pistol.hipPos.z, this.pistol.adsPos.z, w.adsProgress);
      this.pistol.root.position.set(
        px + bobX * 0.85 - this.smoothSprintPose * 0.045 - this.smoothReloadDip * 0.025,
        py + bobY + breathY - this.smoothSprintPose * 0.035 - this.smoothReloadDip * 0.04 + wp * 0.025 - equipDip,
        pz + kickZ * 0.75 + wp * 0.08
      );
      this.pistol.root.rotation.set(
        kickPitch * 1.18 - this.smoothSprintPose * 0.1 + this.smoothReloadDip * 0.2 + equipPitch,
        this.smoothSprintPose * 0.28 + this.smoothReloadDip * 0.16,
        kickRoll + p.strafeTilt * 1.05 + p.damageRoll * 1.5 - this.smoothSprintPose * 0.18 + this.smoothReloadDip * 0.35
      );
      this.pistol.slide.position.z = w.boltBlowback * 0.034;
      if (w.reloading) {
        const drop = rp < 0.45 ? rp / 0.45 : Math.max(0, 1 - (rp - 0.45) / 0.4);
        this.pistol.magazine.position.y = -0.068 - drop * 0.16;
      } else {
        this.pistol.magazine.position.y = THREE.MathUtils.damp(this.pistol.magazine.position.y, -0.068, 16, dt);
      }
      const flashOn = w.muzzleFlashTimer > 0;
      this.pistol.muzzleFlash.visible = flashOn;
      this.rifle.muzzleFlash.visible = false;
      this.rifle.muzzleLight.intensity = 0;
      if (flashOn) {
        this.pistol.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        this.pistol.muzzleLight.intensity = 4.2;
        this.worldMuzzleLight.intensity = 3.2;
      } else {
        this.pistol.muzzleLight.intensity = 0;
        this.worldMuzzleLight.intensity = 0;
      }
    } else {
      // Tactical M9 Bayonet knife with crisp diagonal slash arc!
      this.rifle.muzzleFlash.visible = false;
      this.rifle.muzzleLight.intensity = 0;
      this.pistol.muzzleFlash.visible = false;
      this.pistol.muzzleLight.intensity = 0;
      this.worldMuzzleLight.intensity = 0;
      const swingT = w.meleeSwingTimer > 0 ? 1 - w.meleeSwingTimer / w.meleeSwingDuration : 0;
      const swingCurve = w.meleeSwingTimer > 0 ? Math.sin(swingT * Math.PI) : 0;
      this.knife.root.position.set(
        this.knife.hipPos.x * aspectFactor + bobX * 1.1 - swingCurve * 0.28,
        this.knife.hipPos.y + bobY + breathY + swingCurve * 0.08 - equipDip - this.smoothSprintPose * 0.025,
        this.knife.hipPos.z - swingCurve * 0.12
      );
      this.knife.root.rotation.set(
        -swingCurve * 0.45 + equipPitch,
        swingCurve * 1.35 + this.smoothSprintPose * 0.22,
        swingCurve * 0.92 + p.strafeTilt * 1.2
      );
    }

    // Subtle rising barrel smoke wisps after sustained automatic fire
    this.muzzleSmokeTimer -= dt;
    if (w.slot !== 'knife' && w.barrelHeat > 0.24 && this.muzzleSmokeTimer <= 0 && !this.isSoftwareGl) {
      this.spawnMuzzleSmoke(w.barrelHeat);
      this.muzzleSmokeTimer = Math.max(0.06, 0.16 - w.barrelHeat * 0.085);
    }
  }

  private applySoldierPose(
    sr: SoldierRig,
    x: number,
    y: number,
    z: number,
    bodyYaw: number,
    aimYaw: number,
    movingSpeed: number,
    stridePhase: number,
    crouchAmount: number,
    isAiming: boolean,
    muzzleFlashOn: boolean,
    hitReactionTimer: number,
    hitFlashOn: boolean,
    fallProgress: number,
    telegraphOn: boolean,
    hpRatio: number,
    showHpBar: boolean,
    leanAmount = 0,
    isReloading = false,
    reloadTimer = 0,
    fallDir = 1,
    fallRoll = 0,
    stunTimer = 0
  ): void {
    sr.root.position.set(x, y, z);
    sr.root.rotation.y = bodyYaw;

    // Lower body faces travel direction; upper body & weapon twist toward target only when aiming!
    let twist = aimYaw - bodyYaw;
    while (twist > Math.PI) twist -= Math.PI * 2;
    while (twist < -Math.PI) twist += Math.PI * 2;
    twist = THREE.MathUtils.clamp(twist, -1.15, 1.15);

    const hitStagger = hitReactionTimer > 0 ? -Math.sin(hitReactionTimer * 18) * 0.18 : 0;
    sr.bodyPivot.rotation.x = -fallProgress * fallDir * (Math.PI * 0.49) + hitStagger;
    sr.bodyPivot.rotation.z = fallProgress * fallRoll;

    // Authentic crouching height drop + bent athletic knee pose
    const speedNorm = Math.min(1.2, movingSpeed / 4.2);
    const swing = movingSpeed > 0.35 ? Math.sin(stridePhase) * (0.48 + speedNorm * 0.22) : 0;
    const strideBob = movingSpeed > 0.35 ? Math.abs(Math.cos(stridePhase)) * 0.045 * speedNorm : 0;
    const crouchDrop = crouchAmount * 0.34;
    sr.bodyPivot.position.y = sr.baseBodyY - crouchDrop + strideBob - fallProgress * 0.14;

    sr.leftLeg.rotation.x = -0.22 - crouchAmount * 0.58 + swing;
    sr.leftKnee.rotation.x = 0.36 + crouchAmount * 0.72 + Math.max(0, -swing) * 0.58;
    sr.rightLeg.rotation.x = 0.12 - crouchAmount * 0.45 - swing;
    sr.rightKnee.rotation.x = 0.26 + crouchAmount * 0.68 + Math.max(0, swing) * 0.58;

    // Realistic lateral waist peek leaning around cover edges + disoriented flashbang head sway
    const stunSway = stunTimer > 0 ? Math.sin(this.elapsedVisual * 7.5 + x) * 0.24 : 0;
    sr.spineLeanPivot.rotation.z = -leanAmount * 0.34 + stunSway * 0.45;
    sr.headGroup.rotation.z = leanAmount * 0.16 + stunSway;

    // Forward athletic torso lean while running/crouching; slight recoil kick when firing
    const forwardLean = 0.11 + speedNorm * 0.15 + crouchAmount * 0.12 + (muzzleFlashOn ? -0.05 : 0);
    sr.torsoPivot.rotation.set(forwardLean, -0.16 + twist, 0);

    // Tactical weapon carry + cover reload magazine drop animation
    const carryDrop = isAiming ? 0 : Math.min(1, speedNorm * 0.9) * 0.26;
    const armSwing = !isAiming && movingSpeed > 0.4 ? Math.sin(stridePhase + Math.PI) * 0.12 * speedNorm : 0;
    const reloadWave = isReloading ? Math.sin(reloadTimer * 3.8) : 0;
    sr.rightArm.rotation.x = 0.06 + carryDrop + armSwing + (isReloading ? 0.22 : 0);
    sr.rightArm.position.z = muzzleFlashOn ? -0.05 : 0.02;
    sr.rightElbow.rotation.x = isReloading ? 0.18 : 0;
    sr.leftArm.rotation.x = 0.06 + carryDrop * 0.85 - armSwing * 0.6 + (isReloading ? 0.32 + reloadWave * 0.22 : 0);
    sr.leftElbow.rotation.x = isReloading ? -0.35 + reloadWave * 0.18 : 0;
    sr.carbineMag.position.y = isReloading ? -0.11 - Math.abs(reloadWave) * 0.18 : -0.11;

    sr.muzzleFlash.visible = muzzleFlashOn;
    if (muzzleFlashOn) {
      sr.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    }

    const teleMat = sr.telegraphLight.material as THREE.MeshBasicMaterial;
    teleMat.opacity = telegraphOn ? 0.82 : 0;

    sr.armorMeshes.forEach((m) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.color.copy(hitFlashOn ? this._hitColor : sr.baseColor);
    });

    sr.hpBarGroup.visible = showHpBar;
    if (showHpBar) {
      sr.hpBarGroup.quaternion.copy(this.camera.quaternion);
      sr.hpBarFill.scale.x = Math.max(0.02, hpRatio);
    }
  }

  private syncActorsVisuals(): void {
    if (!this.arena) return;

    // Battle Royale 100 pooled high-detail soldier rendering (26 closest alive/recent NPCs!)
    if (this.arena.soldierPool.length > 0) {
      const px = this.state.player.position.x;
      const pz = this.state.player.position.z;
      const candidates: Array<{ e: EnemyEntity; dist: number }> = [];
      for (let i = 0; i < this.state.enemies.length; i++) {
        const e = this.state.enemies[i];
        if (!e.alive && e.fallProgress >= 0.98) continue;
        const d = Math.hypot(e.position.x - px, e.position.z - pz);
        if (d <= 66) candidates.push({ e, dist: d });
      }
      candidates.sort((a, b) => a.dist - b.dist);

      for (let k = 0; k < this.arena.soldierPool.length; k++) {
        const rig = this.arena.soldierPool[k];
        if (k >= candidates.length) {
          rig.root.visible = false;
          continue;
        }
        const e = candidates[k].e;
        rig.root.visible = true;
        this.applySoldierPose(
          rig,
          e.position.x,
          e.position.y,
          e.position.z,
          e.yaw,
          e.aimYaw,
          e.movingSpeed,
          e.stridePhase,
          e.crouchAmount,
          e.isAiming,
          e.muzzleFlashTimer > 0,
          e.hitReactionTimer,
          e.hitFlashTimer > 0,
          e.fallProgress,
          e.telegraphTimer > 0,
          e.hp / e.maxHp,
          e.alive && e.hp < e.maxHp,
          e.leanAmount,
          e.isReloading,
          e.reloadTimer,
          e.fallDir,
          e.fallRoll,
          e.stunTimer
        );
      }
    } else {
      // Standard Squad Assault direct entity mapping
      for (const e of this.state.enemies) {
        const vis = this.arena.targetMap.get(e.id);
        if (!vis) continue;

        if (vis.soldierRig) {
          this.applySoldierPose(
            vis.soldierRig,
            e.position.x,
            e.position.y,
            e.position.z,
            e.yaw,
            e.aimYaw,
            e.movingSpeed,
            e.stridePhase,
            e.crouchAmount,
            e.isAiming,
            e.muzzleFlashTimer > 0,
            e.hitReactionTimer,
            e.hitFlashTimer > 0,
            e.fallProgress,
            e.telegraphTimer > 0,
            e.hp / e.maxHp,
            e.alive && e.hp < e.maxHp,
            e.leanAmount,
            e.isReloading,
            e.reloadTimer,
            e.fallDir,
            e.fallRoll,
            e.stunTimer
          );
        } else {
          vis.root.position.set(e.position.x, e.position.y, e.position.z);
          vis.root.rotation.y = e.yaw;
          const hitStagger = e.hitReactionTimer > 0 ? -Math.sin(e.hitReactionTimer * 18) * 0.2 : 0;
          vis.bodyPivot.rotation.x = -e.fallProgress * (Math.PI * 0.49) + hitStagger;
          const flashing = e.hitFlashTimer > 0;
          vis.armorMeshes.forEach((m) => {
            const mat = m.material as THREE.MeshStandardMaterial;
            mat.color.copy(flashing ? this._hitColor : vis.baseColor);
          });
          vis.hpBarGroup.visible = e.alive && e.hp < e.maxHp;
          if (vis.hpBarGroup.visible) {
            vis.hpBarGroup.quaternion.copy(this.camera.quaternion);
            vis.hpBarFill.scale.x = Math.max(0.01, e.hp / e.maxHp);
          }
        }
      }
    }

    // Allied tactical squad soldiers
    for (const ally of this.state.allies) {
      const rig = this.arena.allyMap.get(ally.id);
      if (!rig) continue;
      this.applySoldierPose(
        rig,
        ally.position.x,
        ally.position.y,
        ally.position.z,
        ally.yaw,
        ally.aimYaw,
        ally.movingSpeed,
        ally.stridePhase,
        ally.crouchAmount,
        ally.isAiming,
        ally.muzzleFlashTimer > 0,
        ally.hitReactionTimer,
        ally.hitFlashTimer > 0,
        0,
        false,
        ally.hp / ally.maxHp,
        this.state.phase === 'playing',
        ally.leanAmount,
        ally.isReloading,
        ally.reloadTimer
      );
    }

    // Safe Zone Gas Wall & Next Ring Marker (Battle Royale mode)
    const showZone = this.state.mode === 'battle_royale' && this.state.phase !== 'title';
    this.zoneWallMesh.visible = showZone;
    this.zoneNextRing.visible = showZone;
    if (showZone) {
      const sz = this.state.safeZone;
      this.zoneWallMesh.position.set(sz.centerX, 13, sz.centerZ);
      this.zoneWallMesh.scale.set(sz.currentRadius, 1, sz.currentRadius);
      this.zoneNextRing.position.set(sz.targetCenterX, this.state.stageTheme === 'underground_bunker' ? 4.25 : 0.1, sz.targetCenterZ);
      this.zoneNextRing.scale.set(sz.targetRadius, 1, sz.targetRadius);
    }
  }

  private handleGameEvents(): void {
    for (const ev of this.state.events) {
      switch (ev.type) {
        case 'shoot':
          if (ev.label === 'pistol' || ev.label === 'rifle_sup') {
            this.audio.playSuppressedShot(this.state.stageTheme === 'underground_bunker');
          } else {
            this.audio.playGunshot(this.state.stageTheme === 'underground_bunker', (ev.value ?? 30) <= 6);
          }
          this.spawnShellCasing();
          break;
        case 'melee_swing':
          this.audio.playKnifeSwing();
          break;
        case 'weapon_switch':
          this.audio.playWeaponSwitch();
          break;
        case 'fire_mode_switch':
          this.audio.playFireModeSwitch();
          break;
        case 'grenade_throw':
          this.audio.playGrenadePin();
          break;
        case 'grenade_bounce':
          this.audio.playGrenadeBounce(ev.value ?? 0.65);
          break;
        case 'flashbang':
          this.audio.playFlashbang();
          if (ev.position) {
            this.spawnShockwave(ev.position, 0xffffff, 8.5, 0.36);
          }
          break;
        case 'armor_break':
          this.audio.playArmorBreak();
          this.spawnArmorBreakFx();
          break;
        case 'pickup':
          this.audio.playPickup();
          break;
        case 'npc_shoot':
          if (this.state.phase === 'playing' || this.state.phase === 'deploying') {
            this.audio.playNpcGunshot(ev.value ?? 0.55);
          }
          break;
        case 'hit':
          if (ev.position && ev.normal && ev.material) {
            this.spawnImpactFx(ev.position, ev.normal, ev.material);
          }
          if (ev.material === 'target') {
            this.audio.playHitMarker(false);
          }
          break;
        case 'headshot':
          if (ev.position && ev.normal) {
            this.spawnImpactFx(ev.position, ev.normal, 'target');
          }
          this.audio.playHitMarker(true);
          break;
        case 'kill':
          this.audio.playKill();
          if (ev.label && this.callbacks.onEventFeed) {
            this.callbacks.onEventFeed(ev.label, ev.label === 'HEADSHOT');
          }
          break;
        case 'reload':
          this.audio.playReloadStart();
          break;
        case 'reload_complete':
          this.audio.playReloadComplete();
          break;
        case 'empty_click':
          this.audio.playEmptyClick();
          break;
        case 'damage':
          this.audio.playDamage();
          break;
        case 'heartbeat':
          if (this.state.phase === 'playing') {
            this.audio.playHeartbeat(ev.value ?? 0.7);
          }
          break;
        case 'footstep':
          this.audio.playFootstep(ev.value ?? 0.65);
          break;
        case 'slide':
          this.audio.playSlide();
          break;
        case 'jump':
          this.audio.playJump();
          break;
        case 'land':
          this.audio.playLand(ev.value ?? 0.7);
          break;
        case 'explosion':
          if (ev.position) {
            this.battlefield.spawnExplosion(ev.position);
            this.spawnShockwave(ev.position, 0xff9a2e, 9.2, 0.45);
            if (this.state.phase === 'playing' || this.state.phase === 'deploying') {
              this.audio.playExplosion();
            }
          }
          break;
        case 'stage_clear':
          this.audio.playStageClear();
          this.audio.stopHeliAmbience();
          this.input.fire = false;
          this.input.ads = false;
          if (document.pointerLockElement === this.renderer.domElement) {
            document.exitPointerLock?.();
          }
          this.emitHud();
          break;
        case 'game_over':
          this.audio.stopHeliAmbience();
          this.input.fire = false;
          this.input.ads = false;
          if (document.pointerLockElement === this.renderer.domElement) {
            document.exitPointerLock?.();
          }
          this.emitHud();
          break;
      }
    }

    for (const tr of this.state.tracers) {
      if (!this.seenTracerIds.has(tr.id)) {
        this.seenTracerIds.add(tr.id);
        this.spawnTracer(tr.origin, tr.end, tr.faction);
      }
    }
    if (this.seenTracerIds.size > 140) {
      this.seenTracerIds.clear();
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.elapsedVisual += dt;

    if (this.state.phase === 'title') {
      // Live cinematic orbiting shot watching squad & enemies skirmish (or bunker tunnel sweep!)
      stepGame(this.state, this.input, dt);
      this.handleGameEvents();
      this.titleOrbitAngle += dt * 0.13;
      if (this.state.stageTheme === 'underground_bunker') {
        // Slow cinematic tracking dolly gliding beneath arches, light shafts, steam & pulsing beacons
        const sweep = Math.sin(this.elapsedVisual * 0.14);
        const cz = 1 + sweep * 17;
        const cx = Math.sin(this.elapsedVisual * 0.27) * 2.2;
        const cy = 2.15 + Math.sin(this.elapsedVisual * 0.36) * 0.24;
        this.camera.position.set(cx, cy, cz);
        this.camera.lookAt(Math.sin(this.elapsedVisual * 0.21) * 1.4, 1.85, cz - 16);
      } else {
        const cx = Math.sin(this.titleOrbitAngle) * 20;
        const cz = 10 + Math.cos(this.titleOrbitAngle) * 14;
        this.camera.position.set(cx, 5.6 + Math.sin(this.titleOrbitAngle * 1.5) * 0.7, cz);
        this.camera.lookAt(0, 1.4, -10);
      }
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.state.stageTheme === 'underground_bunker' ? 56 : 60, 0.08);
      this.camera.updateProjectionMatrix();
      this.setViewmodelVisible(false);
    } else if (this.state.phase === 'deploying') {
      // Seamless CoD-style zoom-in into player's eyes
      stepGame(this.state, this.input, dt);
      this.handleGameEvents();
      this.deployProgress = Math.min(1, this.deployProgress + dt * 1.15);
      const ease = 1 - Math.pow(1 - this.deployProgress, 3);
      this.camera.position.lerpVectors(this._deployStartPos, this._deployEndPos, ease);
      this.camera.quaternion.slerpQuaternions(this._deployStartQuat, this._deployEndQuat, ease);
      this.camera.fov = THREE.MathUtils.lerp(60, 68, ease);
      this.camera.updateProjectionMatrix();
      this.setViewmodelVisible(ease > 0.65);
      if (ease > 0.65) {
        this.updateRifleAnimation(dt);
      }
      if (this.deployProgress >= 1) {
        this.state.phase = 'playing';
        this.setViewmodelVisible(true);
        this.syncCameraToPlayer();
        this.updateRifleAnimation(dt);
        this.emitHud();
        this.requestLock();
      }
    } else {
      this.setViewmodelVisible(true);
      stepGame(this.state, this.input, dt);
      this.input.interact = false;
      this.handleGameEvents();
      this.syncCameraToPlayer();
      this.updateRifleAnimation(dt);
    }

    // Dynamic lighting shift as player descends into Subway Bunker
    if (this.state.stageTheme === 'underground_bunker') {
      const blend = this.state.phase === 'title' ? 0.92 : 1 - THREE.MathUtils.clamp((this.camera.position.y - 1.4) / 3.8, 0, 1);
      this.applyThemeLighting(blend);
    }

    // Spin bunker exhaust fans, animate dust/steam, pulse emergency beacons & gleam on M4A1 barrel
    let nearestBeaconIntensity = 0;
    let nearestBeaconColor: THREE.Color | null = null;
    if (this.arena) {
      for (let i = 0; i < this.arena.fanBlades.length; i++) {
        this.arena.fanBlades[i].rotation.z += dt * (2.6 + (i % 2) * 0.7);
      }
      let bestDistSq = Infinity;
      for (let i = 0; i < this.arena.emergencyBeacons.length; i++) {
        const eb = this.arena.emergencyBeacons[i];
        const pulse = 0.25 + 0.75 * Math.pow(Math.sin(this.elapsedVisual * 2.9 + eb.phase) * 0.5 + 0.5, 2);
        eb.meshMat.color.copy(eb.baseColor).multiplyScalar(0.38 + pulse * 0.98);
        if (eb.light) eb.light.intensity = pulse * 4.6;
        const distSq = this.camera.position.distanceToSquared(eb.position);
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          const falloff = THREE.MathUtils.clamp(1 - Math.sqrt(distSq) / 26, 0, 1);
          nearestBeaconIntensity = pulse * falloff * 2.6;
          nearestBeaconColor = eb.baseColor;
        }
      }
      if (this.arena.dustPoints) {
        this.arena.dustPoints.rotation.y += dt * 0.012;
        this.arena.dustPoints.position.y = Math.sin(this.elapsedVisual * 0.24) * 0.18;
      }
      for (let i = 0; i < this.arena.steamWisps.length; i++) {
        const w = this.arena.steamWisps[i];
        const t = (this.elapsedVisual * w.speed + w.phase) % 1;
        w.sprite.position.set(
          w.origin.x + Math.sin(this.elapsedVisual * 0.7 + w.phase * 6) * 0.35 * t,
          w.origin.y + t * 2.4,
          w.origin.z + Math.cos(this.elapsedVisual * 0.5 + w.phase * 5) * 0.25 * t
        );
        w.sprite.scale.setScalar(w.baseScale * (0.65 + t * 1.45));
        w.sprite.quaternion.copy(this.camera.quaternion);
        w.mat.opacity = Math.sin(t * Math.PI) * 0.085;
      }

      // Realistic flickering broken fluorescent strip tubes
      for (let i = 0; i < this.arena.flickerLights.length; i++) {
        const fl = this.arena.flickerLights[i];
        let mult = 1;
        if (fl.broken) {
          const wave = Math.sin(this.elapsedVisual * 19 + fl.phase) * Math.sin(this.elapsedVisual * 4.3 + fl.phase * 2.1);
          mult = wave > 0.38 ? 0.14 : wave > -0.15 ? 0.85 : 0.42;
        } else {
          mult = 0.94 + Math.sin(this.elapsedVisual * 6.5 + fl.phase) * 0.06;
        }
        fl.tubeMat.opacity = mult;
        fl.poolMat.opacity = 0.16 * mult;
        if (fl.light) fl.light.intensity = fl.baseIntensity * mult;
      }

      // Rotating emergency warning beacons
      for (let i = 0; i < this.arena.rotatingBeacons.length; i++) {
        const rb = this.arena.rotatingBeacons[i];
        rb.pivot.rotation.y += dt * 4.4;
        if (rb.light) {
          rb.light.intensity = 2.8 + Math.sin(this.elapsedVisual * 4.4 + rb.phase) * 1.6;
        }
      }

      // 3D Loot pickup sync (bobbing/spin & hide collected)
      for (let i = 0; i < this.state.lootItems.length; i++) {
        const item = this.state.lootItems[i];
        const entry = this.arena.lootMeshes.get(item.id);
        if (!entry) continue;
        entry.group.visible = !item.collected;
        if (!item.collected) {
          entry.group.rotation.y += dt * 1.5;
          entry.group.position.y = entry.baseY + Math.sin(this.elapsedVisual * 3.1 + entry.phase) * 0.08;
        }
      }
    }
    if (nearestBeaconColor && this.state.stageTheme === 'underground_bunker') {
      this.vmBeaconLight.color.copy(nearestBeaconColor);
      this.vmBeaconLight.intensity = nearestBeaconIntensity;
    } else {
      this.vmBeaconLight.intensity = 0;
    }

    this.battlefield.update(dt, this.camera.quaternion);
    this.syncActorsVisuals();
    this.updateFx(dt);

    this.updateViewportSize(false);

    this.fpsAccumTime += dt;
    this.fpsFrameCount++;
    if (this.fpsAccumTime >= 0.45) {
      if (this.callbacks.onFpsUpdate) {
        this.callbacks.onFpsUpdate(Math.round(this.fpsFrameCount / this.fpsAccumTime));
      }
      this.fpsAccumTime = 0;
      this.fpsFrameCount = 0;
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.032) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.rifle.root.visible || this.pistol.root.visible || this.knife.root.visible) {
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
    }
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unbindEvents();
    this.clearFx();
    this.battlefield.dispose();
    if (this.arena) this.arena.dispose();
    this.rifle.dispose();
    this.pistol.dispose();
    this.knife.dispose();
    this.mats.dispose();
    this.audio.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.metalSparkMat.dispose();
    this.woodChipGeo.dispose();
    this.woodChipMat.dispose();
    this.armorShardGeo.dispose();
    this.armorShardMat.dispose();
    this.smokeGeo.dispose();
    this.casingGeo.dispose();
    this.decalGeo.dispose();
    this.tracerGeo.dispose();
    this.grenadeGeo.dispose();
    this.fragGrenadeMat.dispose();
    this.flashGrenadeMat.dispose();
    this.shockwaveGeo.dispose();
    this.zoneWallMesh.geometry.dispose();
    (this.zoneWallMesh.material as THREE.Material).dispose();
    this.zoneNextRing.geometry.dispose();
    (this.zoneNextRing.material as THREE.Material).dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
