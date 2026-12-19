import * as THREE from 'three';
import type { AllyEntity, EnemyEntity, LootItem, PropDef, StageConfig, WallDef } from '../game';
import { buildSoldierRig, type SoldierRig } from './buildSoldier';
import type { MaterialLibrary } from './textures';

export interface TargetVisual {
  id: string;
  isSoldier: boolean;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  armorMeshes: THREE.Mesh[];
  visorMat?: THREE.MeshBasicMaterial;
  telegraphLight: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  baseColor: THREE.Color;
  soldierRig?: SoldierRig;
}

export interface EmergencyBeacon {
  meshMat: THREE.MeshBasicMaterial;
  light?: THREE.PointLight;
  position: THREE.Vector3;
  phase: number;
  baseColor: THREE.Color;
}

export interface FlickerLight {
  tubeMat: THREE.MeshBasicMaterial;
  poolMat: THREE.MeshBasicMaterial;
  light?: THREE.PointLight;
  phase: number;
  broken: boolean;
  baseIntensity: number;
}

export interface RotatingBeacon {
  pivot: THREE.Group;
  light?: THREE.PointLight;
  phase: number;
}

export interface LootMeshEntry {
  id: string;
  group: THREE.Group;
  baseY: number;
  phase: number;
}

export interface SteamWisp {
  sprite: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  origin: THREE.Vector3;
  phase: number;
  speed: number;
  baseScale: number;
}

export interface ArenaBuildResult {
  group: THREE.Group;
  targetMap: Map<string, TargetVisual>;
  allyMap: Map<string, SoldierRig>;
  soldierPool: SoldierRig[];
  fanBlades: THREE.Object3D[];
  emergencyBeacons: EmergencyBeacon[];
  flickerLights: FlickerLight[];
  rotatingBeacons: RotatingBeacon[];
  lootMeshes: Map<string, LootMeshEntry>;
  dustPoints?: THREE.Points;
  steamWisps: SteamWisp[];
  dispose: () => void;
}

export function buildArena(
  stage: StageConfig,
  enemies: EnemyEntity[],
  allies: AllyEntity[],
  mats: MaterialLibrary,
  lootItems: LootItem[] = []
): ArenaBuildResult {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];
  const targetMap = new Map<string, TargetVisual>();
  const allyMap = new Map<string, SoldierRig>();
  const soldierPool: SoldierRig[] = [];
  const fanBlades: THREE.Object3D[] = [];
  const emergencyBeacons: EmergencyBeacon[] = [];
  const flickerLights: FlickerLight[] = [];
  const rotatingBeacons: RotatingBeacon[] = [];
  const lootMeshes = new Map<string, LootMeshEntry>();
  const steamWisps: SteamWisp[] = [];
  let dustPoints: THREE.Points | undefined;
  const soldierDisposers: Array<() => void> = [];
  const isBunker = stage.theme === 'underground_bunker';

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMats.push(m);
    return m;
  };

  const addShadowPlane = (x: number, z: number, w: number, d: number, opacity = 0.5) => {
    const m = trackMat(
      new THREE.MeshBasicMaterial({
        map: mats.contactShadowTex,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const p = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, d)), m);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, 0.015, z);
    group.add(p);
  };

  // --- 1. Expansive Natural Outdoor Terrain & Distant Ridges ---
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(360, 360, 48, 48));
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const distFromCenter = Math.hypot(vx, vy);
    if (distFromCenter > 48) {
      const t = Math.min(1, (distFromCenter - 48) / 110);
      const ridge =
        Math.sin(vx * 0.045) * Math.cos(vy * 0.04) * 14 +
        Math.sin(vx * 0.09 + 1.2) * 5.5 +
        Math.cos(vy * 0.08 - 0.5) * 4.5;
      posAttr.setZ(i, Math.max(0, t * t * (26 + ridge)));
    }
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, mats.desertGround);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.08;
  terrain.receiveShadow = true;
  group.add(terrain);

  const yardW = stage.arenaHalfWidth * 2 + 2;
  const yardD = stage.arenaHalfDepth * 2 + 2;
  const asphaltFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(yardW, 0.14, yardD)),
    isBunker ? mats.wetConcrete : mats.asphalt
  );
  asphaltFloor.position.set(0, -0.07, 0);
  asphaltFloor.receiveShadow = true;
  group.add(asphaltFloor);

  // Build multi-level elevated decks & sloped access ramps / stairs
  if (stage.floorZones && stage.floorZones.length > 0) {
    for (const fz of stage.floorZones) {
      if (fz.slopeAxis === 'z') {
        const dz = fz.yEnd - fz.yStart;
        const len = Math.hypot(fz.d, dz);
        const angle = Math.atan2(dz, fz.d);
        const ramp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fz.w, 0.35, len)), mats.concrete);
        ramp.position.set(fz.x, (fz.yStart + fz.yEnd) * 0.5 - 0.16, fz.z);
        // Positive rotation.x tilts -Z up, negative tilts +Z up
        ramp.rotation.x = -angle;
        ramp.receiveShadow = true;
        ramp.castShadow = true;
        group.add(ramp);

        // Side hazard curbs along ramp edges
        for (const sx of [-1, 1]) {
          const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.45, len)), mats.steelDark);
          curb.position.set(fz.x + sx * (fz.w * 0.5 - 0.14), (fz.yStart + fz.yEnd) * 0.5 + 0.08, fz.z);
          curb.rotation.x = -angle;
          group.add(curb);
        }

        // Visual stair tread markings for stair ramps
        if (fz.kind === 'stairs') {
          const steps = 14;
          for (let s = 0; s < steps; s++) {
            const t = (s + 0.5) / steps;
            const sy = fz.yStart + dz * t + 0.025;
            const sz = fz.z - fz.d * 0.5 + fz.d * t;
            const tread = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fz.w - 0.6, 0.05, 0.24)), mats.steelDark);
            tread.position.set(fz.x, sy, sz);
            group.add(tread);
          }
        }
      } else {
        // Elevated flat concrete surface plaza deck
        const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fz.w, 0.65, fz.d)), mats.asphalt);
        deck.position.set(fz.x, fz.yStart - 0.325, fz.z);
        deck.receiveShadow = true;
        deck.castShadow = true;
        group.add(deck);
        // Supporting fascia concrete wall beneath deck front face
        const face = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fz.w, fz.yStart, fz.d)), mats.bunkerWall);
        face.position.set(fz.x, fz.yStart * 0.5 - 0.3, fz.z);
        face.receiveShadow = true;
        group.add(face);
      }
    }

    // Bunker wing ceiling slabs leaving dramatic central skylight opening
    if (isBunker) {
      const wingW = 18;
      for (const sx of [-1, 1]) {
        const wingRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingW, 0.6, 66)), mats.bunkerWall);
        wingRoof.position.set(sx * 27, 6.2, -1);
        wingRoof.receiveShadow = true;
        group.add(wingRoof);
      }
      // Partial central roof soffits framing the skylight shafts
      for (const zBand of [-25, 11]) {
        const spanRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(38, 0.55, 14)), mats.bunkerWall);
        spanRoof.position.set(0, 6.25, zBand);
        spanRoof.receiveShadow = true;
        group.add(spanRoof);
      }
    }
  }

  // Range floor markings on outdoor training yards only
  if (!isBunker) {
    const stripeMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd9c273,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    for (const laneX of [-10, 0, 10]) {
      const lane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.16, yardD - 8)), stripeMat);
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(laneX, 0.01, 0);
      group.add(lane);
    }

    for (const m of [
      { label: '10M', z: 14 },
      { label: '20M', z: 4 },
      { label: '30M', z: -6 },
      { label: '40M', z: -16 },
    ]) {
      const mat = trackMat(
        new THREE.MeshBasicMaterial({
          map: mats.makeRangeMarkerTex(m.label),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      const decal = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.2, 2.1)), mat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(-5, 0.012, m.z);
      group.add(decal);
    }
  }

  // --- Subway Bunker Atmospheric Fixtures: Fluorescent Strips, Pulsing Emergency Beacons & Sun Shafts ---
  if (isBunker && stage.tunnelLights) {
    let realLightsUsed = 0;
    for (let i = 0; i < stage.tunnelLights.length; i++) {
      const tl = stage.tunnelLights[i];
      if (tl.kind === 'fluorescent') {
        const len = tl.length ?? 5.5;
        const housing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.16, len)), mats.steelDark);
        housing.position.set(tl.x, tl.y, tl.z);
        housing.rotation.y = tl.rotationY ?? 0;
        const tubeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 1 }));
        const tube = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.08, len - 0.25)), tubeMat);
        tube.position.set(tl.x, tl.y - 0.08, tl.z);
        tube.rotation.y = tl.rotationY ?? 0;
        group.add(housing, tube);

        // Ground every fluorescent housing with vertical steel suspension rods up to the ceiling/trusses
        const rodTopY = Math.abs(tl.x) >= 18 || tl.z <= -18 || tl.z >= 4 ? 6.08 : 5.82;
        const rodLen = Math.max(0.25, rodTopY - (tl.y + 0.06));
        const rodGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, rodLen, 6));
        const rotY = tl.rotationY ?? 0;
        for (const sOff of [-len * 0.34, len * 0.34]) {
          const rod = new THREE.Mesh(rodGeo, mats.steelDark);
          rod.position.set(
            tl.x + Math.sin(rotY) * sOff,
            tl.y + 0.06 + rodLen * 0.5,
            tl.z + Math.cos(rotY) * sOff
          );
          group.add(rod);
        }
        // Central open-bay lights mount to steel cross-channels spanning between trusses
        if (Math.abs(tl.x) < 18 && tl.z > -18 && tl.z < 4) {
          const channel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.12, 12.2)), mats.steelDark);
          channel.position.set(tl.x, 5.82, Math.round(tl.z / 6) * 6);
          group.add(channel);
        }

        // Soft glowing reflection pool on wet concrete floor directly below
        const poolMat = trackMat(
          new THREE.MeshBasicMaterial({
            color: 0x99d9f2,
            transparent: true,
            opacity: 0.14,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const pool = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.2, len + 2.4)), poolMat);
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(tl.x, 0.025, tl.z);
        group.add(pool);

        let light: THREE.PointLight | undefined;
        if (realLightsUsed < 3) {
          light = new THREE.PointLight(0xbbeeff, 4.2, 22, 1.6);
          light.position.set(tl.x, tl.y - 0.55, tl.z);
          group.add(light);
          realLightsUsed++;
        }
        flickerLights.push({
          tubeMat,
          poolMat,
          light,
          phase: i * 1.9,
          broken: i === 1 || i === 4 || i === 7,
          baseIntensity: 4.2,
        });
      } else if (tl.kind === 'emergency_red' || tl.kind === 'emergency_amber') {
        const colHex = tl.kind === 'emergency_red' ? 0xff3b2f : 0xff9a26;
        const baseColor = new THREE.Color(colHex);
        const bracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.22, 0.32)), mats.steelDark);
        bracket.position.set(tl.x, tl.y + 0.14, tl.z);
        const globeMat = trackMat(new THREE.MeshBasicMaterial({ color: colHex }));
        const globe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 10, 8)), globeMat);
        globe.position.set(tl.x, tl.y, tl.z);
        group.add(bracket, globe);

        let light: THREE.PointLight | undefined;
        if (realLightsUsed < 6) {
          light = new THREE.PointLight(colHex, 4.6, 18, 1.65);
          light.position.set(tl.x, tl.y - 0.2, tl.z);
          group.add(light);
          realLightsUsed++;
        }
        emergencyBeacons.push({
          meshMat: globeMat,
          light,
          position: new THREE.Vector3(tl.x, tl.y, tl.z),
          phase: i * 1.45,
          baseColor,
        });
      } else if (tl.kind === 'skylight') {
        const shaftH = tl.y + 0.6;
        const rad = (tl.length ?? 4.8) * 0.45;
        // Layered soft volumetric light beam shells using vertical-fade alpha gradient texture
        const beamMatOuter = trackMat(
          new THREE.MeshBasicMaterial({
            map: mats.lightShaftTex,
            color: 0xffd296,
            transparent: true,
            opacity: 0.14,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        const beamOuter = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(rad * 0.62, rad * 1.42, shaftH, 18, 1, true)),
          beamMatOuter
        );
        beamOuter.position.set(tl.x, shaftH * 0.5, tl.z);
        beamOuter.rotation.z = 0.25;
        group.add(beamOuter);

        const beamMatInner = trackMat(
          new THREE.MeshBasicMaterial({
            map: mats.lightShaftTex,
            color: 0xffe8c2,
            transparent: true,
            opacity: 0.19,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        const beamInner = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(rad * 0.34, rad * 0.85, shaftH, 14, 1, true)),
          beamMatInner
        );
        beamInner.position.set(tl.x - 0.05, shaftH * 0.5, tl.z);
        beamInner.rotation.z = 0.25;
        group.add(beamInner);

        // Warm sunlit patch reflecting onto wet concrete puddles below
        const sunPatchMat = trackMat(
          new THREE.MeshBasicMaterial({
            map: mats.dustTex,
            color: 0xffcf88,
            transparent: true,
            opacity: 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const patch = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(rad * 3.1, rad * 2.6)), sunPatchMat);
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(tl.x - 0.9, 0.032, tl.z);
        group.add(patch);
      }
    }

    // --- Industrial Wall Pipes, Flange Collars & Conduit Wiring ---
    for (const sx of [-1, 1]) {
      const wallX = sx * 18.2;
      // Twin stacked heavy coolant pipes along bulkhead inner faces
      for (const [py, pr] of [
        [3.85, 0.16],
        [4.28, 0.11],
      ] as const) {
        const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(pr, pr, 56, 12)), mats.pipeIndustrial);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(wallX, py, -1);
        group.add(pipe);
        for (let z = -25; z <= 25; z += 5.5) {
          const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(pr + 0.06, pr + 0.06, 0.16, 12)), mats.steelDark);
          collar.rotation.x = Math.PI / 2;
          collar.position.set(wallX, py, z);
          group.add(collar);
        }
      }
      // Outer corridor high-pressure vertical feeder pipe
      const vPipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 6.2, 12)), mats.pipeIndustrial);
      vPipe.position.set(sx * 35.1, 3.1, -8);
      group.add(vPipe);
    }

    // Sagging overhead catenary cable bundles spanning across the subway vault arches
    const cableZs = [-18, -9, 0, 9];
    for (let i = 0; i < cableZs.length - 1; i++) {
      const zA = cableZs[i];
      const zB = cableZs[i + 1];
      for (const cx of [-15.2, 15.2]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(cx, 5.15, zA),
          new THREE.Vector3(cx + (cx > 0 ? -0.35 : 0.35), 4.62, (zA + zB) * 0.5),
          new THREE.Vector3(cx, 5.15, zB),
        ]);
        const cable = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 12, 0.045, 6, false)), mats.cableDark);
        group.add(cable);
      }
    }

    // Weathered Military Bunker Warning Signs mounted on bulkheads & door portals
    const signConfigs = [
      { x: -18.36, y: 2.85, z: -9, rotY: Math.PI / 2, title: 'SECTOR 03', sub: 'RESTRICTED ACCESS', accent: '#f59e0b' },
      { x: 18.36, y: 2.85, z: -9, rotY: -Math.PI / 2, title: 'HIGH VOLTAGE', sub: '480V · DANGER', accent: '#ef4444' },
      { x: -18.36, y: 2.85, z: 9, rotY: Math.PI / 2, title: 'SUBWAY · B1', sub: 'VENTILATION ZONE', accent: '#38bdf8' },
      { x: 18.36, y: 2.85, z: 9, rotY: -Math.PI / 2, title: 'CAUTION', sub: 'WET CONCRETE', accent: '#f59e0b' },
      { x: -9.5, y: 2.55, z: 6.73, rotY: 0, title: 'EXIT RAMP', sub: 'SURFACE +4.2M', accent: '#34d399' },
      { x: 9.5, y: 2.55, z: -8.73, rotY: Math.PI, title: 'LOCKDOWN', sub: 'BLAST DOOR 02', accent: '#ef4444' },
    ];
    for (const sc of signConfigs) {
      const signTex = mats.makeWarningSignTex(sc.title, sc.sub, sc.accent);
      const signMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: signTex,
          roughness: 0.56,
          metalness: 0.35,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      const signMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.1, 1.05)), signMat);
      signMesh.position.set(sc.x, sc.y, sc.z);
      signMesh.rotation.y = sc.rotY;
      group.add(signMesh);
    }

    // Floating Atmospheric Dust Motes caught inside skylight shafts & tunnel lights
    const moteCount = 240;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      // Concentrate half near central skylight zone for rich depth read
      const central = i < moteCount * 0.55;
      motePositions[i * 3] = central ? (Math.random() - 0.5) * 26 : (Math.random() - 0.5) * 62;
      motePositions[i * 3 + 1] = 0.4 + Math.random() * 5.6;
      motePositions[i * 3 + 2] = central ? (Math.random() - 0.5) * 32 - 2 : (Math.random() - 0.5) * 58;
    }
    const moteGeo = trackGeo(new THREE.BufferGeometry());
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = trackMat(
      new THREE.PointsMaterial({
        map: mats.dustTex,
        color: 0xc6b9a0,
        size: 0.052,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );
    dustPoints = new THREE.Points(moteGeo, moteMat);
    group.add(dustPoints);

    // Rising Steam Wisps from bunker grates & coolant pipe valves
    const steamOrigins = [
      new THREE.Vector3(-16.8, 0.25, -14),
      new THREE.Vector3(16.8, 0.25, -4),
      new THREE.Vector3(-16.8, 0.25, 11),
      new THREE.Vector3(16.8, 0.25, 14),
      new THREE.Vector3(-6.2, 0.25, -21),
      new THREE.Vector3(7.4, 0.25, -18),
    ];
    const steamGeo = trackGeo(new THREE.PlaneGeometry(1.9, 1.9));
    for (let si = 0; si < steamOrigins.length; si++) {
      for (let layer = 0; layer < 2; layer++) {
        const sMat = trackMat(
          new THREE.MeshBasicMaterial({
            map: mats.smokeTex,
            color: 0x8c9ca6,
            transparent: true,
            opacity: 0.08,
            depthWrite: false,
          })
        );
        const sprite = new THREE.Mesh(steamGeo, sMat);
        sprite.position.copy(steamOrigins[si]);
        group.add(sprite);
        steamWisps.push({
          sprite,
          mat: sMat,
          origin: steamOrigins[si].clone(),
          phase: si * 1.13 + layer * 0.5,
          speed: 0.22 + (si % 3) * 0.05,
          baseScale: 0.85 + layer * 0.45,
        });
      }
    }

    // --- Overhead Industrial Steel Ceiling Trusses ---
    const trussChordGeo = trackGeo(new THREE.BoxGeometry(36.2, 0.16, 0.22));
    const trussBraceGeo = trackGeo(new THREE.BoxGeometry(0.11, 1.05, 0.11));
    for (const tz of [-18, -6, 6, 18]) {
      const topChord = new THREE.Mesh(trussChordGeo, mats.steelDark);
      topChord.position.set(0, 5.82, tz);
      const botChord = new THREE.Mesh(trussChordGeo, mats.steelDark);
      botChord.position.set(0, 5.18, tz);
      group.add(topChord, botChord);
      for (let tx = -16; tx <= 16; tx += 3.2) {
        const brace = new THREE.Mesh(trussBraceGeo, mats.steelDark);
        brace.position.set(tx, 5.5, tz);
        brace.rotation.z = tx % 6.4 === 0 ? 0.58 : -0.58;
        group.add(brace);
      }
    }

    // --- Broken Hanging CCTV Cameras with Sagging Wires ---
    const cctvSpots = [
      { x: -16.8, y: 4.55, z: -12, yaw: 0.9, tilt: 0.48 },
      { x: 16.9, y: 4.42, z: -3, yaw: -2.2, tilt: 0.62 },
      { x: -15.4, y: 4.65, z: 12, yaw: 0.55, tilt: 0.35 },
      { x: 16.2, y: 4.52, z: 15, yaw: -2.6, tilt: 0.54 },
    ];
    const camLedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff2f2f }));
    for (const cs of cctvSpots) {
      const camGroup = new THREE.Group();
      camGroup.position.set(cs.x, cs.y, cs.z);
      camGroup.rotation.y = cs.yaw;
      // Snapped mounting bracket + dangling bent body
      const mount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.18)), mats.steelDark);
      const bodyPivot = new THREE.Group();
      bodyPivot.position.set(0, -0.26, 0.12);
      bodyPivot.rotation.set(cs.tilt, 0, (cs.tilt - 0.45) * 0.4);
      const camBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.36)), mats.gunPolymer);
      const lensRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.08, 10)), mats.steelDark);
      lensRing.rotation.x = Math.PI / 2;
      lensRing.position.set(0, 0, 0.19);
      const led = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.018, 6, 6)), camLedMat);
      led.position.set(0.055, 0.04, 0.18);
      bodyPivot.add(camBody, lensRing, led);
      // Hanging loose wire loop
      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.08, 0),
        new THREE.Vector3(0.08, -0.45, 0.04),
        new THREE.Vector3(-0.04, -0.78, 0.12),
      ]);
      const wire = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(wireCurve, 8, 0.012, 5, false)), mats.cableDark);
      camGroup.add(mount, bodyPivot, wire);
      group.add(camGroup);
    }

    // --- Rotating Red Warning Beacon Housings ---
    const beaconCoords = [
      { x: -17.2, y: 3.9, z: -18 },
      { x: 17.2, y: 3.9, z: 2 },
      { x: -17.2, y: 3.9, z: 16 },
    ];
    const beaconConeMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2c1f,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    for (let bi = 0; bi < beaconCoords.length; bi++) {
      const bc = beaconCoords[bi];
      const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.26, 0.16, 12)), mats.steelDark);
      base.position.set(bc.x, bc.y, bc.z);
      const pivot = new THREE.Group();
      pivot.position.set(bc.x, bc.y + 0.18, bc.z);
      const reflector = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xff4532 }))
      );
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.15, 3.8, 12, 1, true)), beaconConeMat);
      cone.rotation.z = Math.PI / 2;
      cone.position.set(1.9, 0, 0);
      pivot.add(reflector, cone);
      group.add(base, pivot);
      rotatingBeacons.push({ pivot, phase: bi * 2.1 });
    }

    // --- Abandoned Weathered Yellow Industrial Forklift (Central Bay Landmark) ---
    const forklift = new THREE.Group();
    forklift.position.set(-4.6, 0, -14.2);
    forklift.rotation.y = 0.36;
    const forkYellow = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb8891f,
        roughness: 0.64,
        metalness: 0.32,
      })
    );
    const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.92, metalness: 0.06 }));
    // Chassis + rear counterweight
    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.62, 2.35)), forkYellow);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    const counterweight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.46, 0.92, 0.85)), forkYellow);
    counterweight.position.set(0, 0.72, -0.82);
    counterweight.castShadow = true;
    const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.42, 0.54)), mats.gunPolymer);
    seat.position.set(0, 1.06, -0.18);
    // Roll cage pillars & roof guard
    const postGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.38, 0.08));
    for (const px of [-0.62, 0.62]) {
      for (const pz of [-0.72, 0.52]) {
        const post = new THREE.Mesh(postGeo, mats.steelDark);
        post.position.set(px, 1.56, pz);
        post.castShadow = true;
        forklift.add(post);
      }
    }
    const roofGuard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 0.08, 1.38)), mats.steelDark);
    roofGuard.position.set(0, 2.24, -0.1);
    const topBeacon = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 0.18, 10)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xff9f1a }))
    );
    topBeacon.position.set(0, 2.36, -0.4);
    // Vertical steel mast + twin pallet forks
    const mastL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.85, 0.16)), mats.steelDark);
    mastL.position.set(-0.42, 1.48, 1.24);
    mastL.castShadow = true;
    const mastR = mastL.clone();
    mastR.position.x = 0.42;
    const crossBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.98, 0.14, 0.12)), mats.steelDark);
    crossBar.position.set(0, 0.54, 1.28);
    const forkGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.06, 1.28));
    const forkL = new THREE.Mesh(forkGeo, mats.gunMetal);
    forkL.position.set(-0.32, 0.16, 1.9);
    const forkR = forkL.clone();
    forkR.position.x = 0.32;
    // 4 heavy rubber tires
    const wheelGeoF = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 14));
    wheelGeoF.rotateZ(Math.PI / 2);
    const wheelGeoR = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 14));
    wheelGeoR.rotateZ(Math.PI / 2);
    for (const wx of [-0.74, 0.74]) {
      const wf = new THREE.Mesh(wheelGeoF, tireMat);
      wf.position.set(wx, 0.36, 0.74);
      wf.castShadow = true;
      const wr = new THREE.Mesh(wheelGeoR, tireMat);
      wr.position.set(wx, 0.28, -0.82);
      wr.castShadow = true;
      forklift.add(wf, wr);
    }
    forklift.add(chassis, counterweight, seat, roofGuard, topBeacon, mastL, mastR, crossBar, forkL, forkR);
    group.add(forklift);
    addShadowPlane(-4.6, -14.2, 2.8, 4.2, 0.55);

    // --- Hazard Warning Tape Stretched Across Entry Barricades ---
    const tapeCanvas = document.createElement('canvas');
    tapeCanvas.width = 256;
    tapeCanvas.height = 32;
    const tCtx = tapeCanvas.getContext('2d')!;
    tCtx.fillStyle = '#eab308';
    tCtx.fillRect(0, 0, 256, 32);
    tCtx.fillStyle = '#18181b';
    for (let x = -32; x < 288; x += 36) {
      tCtx.beginPath();
      tCtx.moveTo(x, 32);
      tCtx.lineTo(x + 18, 0);
      tCtx.lineTo(x + 34, 0);
      tCtx.lineTo(x + 16, 32);
      tCtx.closePath();
      tCtx.fill();
    }
    const tapeTex = new THREE.CanvasTexture(tapeCanvas);
    tapeTex.wrapS = THREE.RepeatWrapping;
    tapeTex.repeat.set(3, 1);
    tapeTex.colorSpace = THREE.SRGBColorSpace;
    extraTex.push(tapeTex);
    const tapeMat = trackMat(
      new THREE.MeshBasicMaterial({ map: tapeTex, side: THREE.DoubleSide })
    );
    const tapeRuns = [
      { ax: -11.5, az: 7.2, bx: -6.8, bz: 7.2, y: 1.08 },
      { ax: 6.8, az: -7.8, bx: 11.4, bz: -7.8, y: 1.1 },
      { ax: -16.8, az: -2.2, bx: -12.6, bz: -2.2, y: 1.04 },
    ];
    for (const tr of tapeRuns) {
      const len = Math.hypot(tr.bx - tr.ax, tr.bz - tr.az);
      const tape = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(len, 0.11)), tapeMat);
      tape.position.set((tr.ax + tr.bx) * 0.5, tr.y, (tr.az + tr.bz) * 0.5);
      tape.rotation.y = -Math.atan2(tr.bz - tr.az, tr.bx - tr.ax);
      group.add(tape);

      // Ground both ends of hazard tape with steel stanchion posts + heavy bases
      const postH = tr.y + 0.14;
      const stanchionGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.042, postH, 8));
      const baseGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 0.06, 10));
      for (const [px, pz] of [[tr.ax, tr.az], [tr.bx, tr.bz]] as const) {
        const post = new THREE.Mesh(stanchionGeo, mats.steelDark);
        post.position.set(px, postH * 0.5, pz);
        post.castShadow = true;
        const base = new THREE.Mesh(baseGeo, mats.steelDark);
        base.position.set(px, 0.03, pz);
        const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 8)), mats.coneOrange);
        cap.position.set(px, postH + 0.015, pz);
        group.add(post, base, cap);
      }
    }

    // --- Scattered Floor Debris: Spent Brass Casings & Grounded Paper Sheets ---
    const casingGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.01, 0.052, 6));
    const casingInst = new THREE.InstancedMesh(casingGeo, mats.gunBrass, 96);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 96; i++) {
      const ang = i * 2.39996;
      const rad = 2.2 + ((i * 7.3) % 15);
      const cx = Math.max(-15.5, Math.min(15.5, Math.cos(ang) * rad));
      const cz = Math.max(-12.5, Math.min(10.5, Math.sin(ang) * rad * 0.85 - 1));
      dummy.position.set(cx, 0.014, cz);
      dummy.rotation.set(Math.PI / 2, i * 1.1, i * 0.7);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      casingInst.setMatrixAt(i, dummy.matrix);
    }
    casingInst.computeBoundingSphere();
    group.add(casingInst);

    const paperMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f6c64, roughness: 0.98, metalness: 0.0, side: THREE.DoubleSide }));
    const paperGeo = trackGeo(new THREE.PlaneGeometry(0.24, 0.32));
    const isInsideWall = (px: number, pz: number, pad = 0.55) => {
      for (let wi = 0; wi < stage.walls.length; wi++) {
        const w = stage.walls[wi];
        if (!w.collidable || w.y > 0.5) continue;
        if (Math.abs(px - w.x) < w.w * 0.5 + pad && Math.abs(pz - w.z) < w.d * 0.5 + pad) return true;
      }
      return false;
    };
    const paperCoords: Array<[number, number, number]> = [];
    for (let i = 0; i < 160 && paperCoords.length < 30; i++) {
      const px = -14.8 + (((i * 37.13) % 100) / 100) * 29.6;
      const pz = -12.0 + (((i * 53.71) % 100) / 100) * 22.0;
      if (isInsideWall(px, pz)) continue;
      paperCoords.push([px, pz, i * 0.9]);
    }
    const paperInst = new THREE.InstancedMesh(paperGeo, paperMat, paperCoords.length);
    for (let i = 0; i < paperCoords.length; i++) {
      const [px, pz, rot] = paperCoords[i];
      dummy.position.set(px, 0.012, pz);
      dummy.rotation.set(-Math.PI / 2, rot, 0);
      dummy.scale.setScalar(0.76 + (i % 4) * 0.12);
      dummy.updateMatrix();
      paperInst.setMatrixAt(i, dummy.matrix);
    }
    paperInst.computeBoundingSphere();
    group.add(paperInst);
  }

  // --- 2. Build Composite Structural Walls & Barriers ---
  const buildWall = (w: WallDef) => {
    if (w.material === 'crate' || w.material === 'sandbag' || w.material === 'drum') return;

    const wallGroup = new THREE.Group();
    wallGroup.position.set(w.x, w.y, w.z);

    if (w.material === 'container_olive' || w.material === 'container_rust') {
      const mat = w.material === 'container_olive' ? mats.containerOlive : mats.containerRust;
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w, w.h, w.d)), mat);
      body.position.y = w.h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      wallGroup.add(body);

      const castGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.24, 0.24));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          for (const sy of [0.12, w.h - 0.12]) {
            const c = new THREE.Mesh(castGeo, mats.steelDark);
            c.position.set(sx * (w.w * 0.5 - 0.06), sy, sz * (w.d * 0.5 - 0.06));
            wallGroup.add(c);
          }
        }
      }
      const roofTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w + 0.08, 0.12, w.d + 0.08)), mats.steelDark);
      roofTrim.position.y = w.h - 0.04;
      wallGroup.add(roofTrim);

      addShadowPlane(w.x, w.z, w.w + 1.8, w.d + 1.8, 0.45);
    } else if (w.material === 'barrier') {
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w, w.h * 0.42, w.d)), mats.barrier);
      base.position.y = w.h * 0.21;
      base.castShadow = true;
      base.receiveShadow = true;
      const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w - 0.06, w.h * 0.58, w.d * 0.62)), mats.barrier);
      top.position.y = w.h * 0.71;
      top.castShadow = true;
      top.receiveShadow = true;
      const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w + 0.02, 0.08, w.d * 0.68)), mats.concrete);
      cap.position.y = w.h;
      wallGroup.add(base, top, cap);
      addShadowPlane(w.x, w.z, w.w + 1.1, w.d + 1.0, 0.42);
    } else if (w.material === 'blast_door') {
      const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w, w.h, w.d)), mats.blastDoor);
      door.position.y = w.h * 0.5;
      door.castShadow = true;
      door.receiveShadow = true;
      wallGroup.add(door);
    } else if (w.material === 'bunker_wall') {
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w, w.h, w.d)), mats.bunkerWall);
      body.position.y = w.h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      wallGroup.add(body);
      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w + 0.14, 0.22, w.d + 0.14)), mats.steelDark);
      trim.position.y = w.h;
      wallGroup.add(trim);
    } else {
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w, w.h, w.d)), mats.concrete);
      body.position.y = w.h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      wallGroup.add(body);

      const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.w + 0.16, 0.22, w.d + 0.16)), mats.concrete);
      cap.position.y = w.h + 0.08;
      cap.castShadow = true;
      wallGroup.add(cap);

      const maxLen = Math.max(w.w, w.d);
      if (maxLen > 12) {
        const isX = w.w >= w.d;
        const count = Math.floor(maxLen / 9);
        const pilasterGeo = trackGeo(new THREE.BoxGeometry(isX ? 0.55 : w.w + 0.28, w.h + 0.12, isX ? w.d + 0.28 : 0.55));
        for (let i = 1; i < count; i++) {
          const offset = -maxLen * 0.5 + (maxLen / count) * i;
          const p = new THREE.Mesh(pilasterGeo, mats.steelDark);
          p.position.set(isX ? offset : 0, w.h * 0.5, isX ? 0 : offset);
          wallGroup.add(p);
        }
      }
    }

    group.add(wallGroup);
  };

  stage.walls.forEach(buildWall);

  // --- 3. Composite Grounded Military Props ---
  const buildProp = (p: PropDef) => {
    const pg = new THREE.Group();
    pg.position.set(p.x, p.y, p.z);
    pg.rotation.y = p.rotationY;

    if (p.kind === 'sandbag_wall') {
      const bagGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.28, 0.42));
      const rows = 4;
      for (let r = 0; r < rows; r++) {
        const count = r % 2 === 0 ? 4 : 3;
        for (let c = 0; c < count; c++) {
          const bx = (c - (count - 1) * 0.5) * 0.94 + Math.sin(r * 2 + c) * 0.04;
          const bag = new THREE.Mesh(bagGeo, mats.sandbag);
          bag.scale.set(1 + (c % 2) * 0.05, 0.92 + (r % 2) * 0.08, 1.0);
          bag.position.set(bx, 0.14 + r * 0.25, r % 2 === 0 ? 0.18 : -0.02);
          bag.rotation.y = Math.sin(c * 3 + r) * 0.08;
          bag.castShadow = true;
          bag.receiveShadow = true;
          pg.add(bag);

          const bagBack = bag.clone();
          bagBack.position.z -= 0.36;
          pg.add(bagBack);
        }
      }
      addShadowPlane(p.x, p.z, 4.6, 1.7, 0.5);
    } else if (p.kind === 'crate_stack') {
      const v = p.variant ?? 0;
      const c1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.85, 0.95)), mats.woodCrate);
      c1.position.set(-0.45, 0.425, 0);
      c1.castShadow = true;
      c1.receiveShadow = true;
      pg.add(c1);

      const c2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.82, 0.92)), mats.woodCrate);
      c2.position.set(0.62, 0.41, 0.08);
      c2.rotation.y = 0.08;
      c2.castShadow = true;
      c2.receiveShadow = true;
      pg.add(c2);

      if (v >= 1) {
        const c3 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.84, 0.65, 0.8)), mats.woodCrate);
        c3.position.set(-0.22, 1.175, -0.04);
        c3.rotation.y = -0.14;
        c3.castShadow = true;
        pg.add(c3);
      }
      addShadowPlane(p.x, p.z, 2.8, 2.1, 0.5);
    } else if (p.kind === 'oil_drum') {
      const dm = p.variant === 1 ? mats.drumOlive : p.variant === 2 ? mats.drumHazard : mats.drumRed;
      const cyl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.94, 18)), dm);
      cyl.position.y = 0.47;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      pg.add(cyl);

      for (const ry of [0.3, 0.64, 0.93, 0.02]) {
        const hoop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.325, 0.015, 6, 18)), mats.steelDark);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = ry;
        pg.add(hoop);
      }
      const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 8)), mats.steelGalv);
      cap.position.set(0.14, 0.95, 0.08);
      pg.add(cap);
      addShadowPlane(p.x, p.z, 1.0, 1.0, 0.48);
    } else if (p.kind === 'steel_gantry') {
      const span = stage.arenaHalfWidth * 2 - 4;
      const height = 7.4;
      for (const sx of [-1, 1]) {
        const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, height, 0.45)), mats.steelDark);
        col.position.set(sx * (span * 0.5), height * 0.5, 0);
        col.castShadow = true;
        pg.add(col);
      }
      const topBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.5, 0.35, 0.42)), mats.steelDark);
      topBeam.position.set(0, height, 0);
      topBeam.castShadow = true;
      pg.add(topBeam);
      const botBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.5, 0.22, 0.34)), mats.steelGalv);
      botBeam.position.set(0, height - 0.85, 0);
      pg.add(botBeam);
      for (let x = -span * 0.46; x <= span * 0.46; x += 4.2) {
        const strut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.92, 0.16)), mats.steelDark);
        strut.position.set(x, height - 0.42, 0);
        strut.rotation.z = 0.5;
        pg.add(strut);
      }
    } else if (p.kind === 'light_pole') {
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 9.5, 10)), mats.steelGalv);
      pole.position.y = 4.75;
      pole.castShadow = true;
      const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.16, 0.18)), mats.steelDark);
      arm.position.set(0, 9.5, 0.6);
      const fixture = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 0.26, 0.46)), mats.steelDark);
      fixture.position.set(0, 9.35, 1.05);
      const lensMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
      const lens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.0, 0.32)), lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 9.21, 1.05);
      pg.add(pole, arm, fixture, lens);
    } else if (p.kind === 'watchtower') {
      const h = 11.5;
      for (const sx of [-1.4, 1.4]) {
        for (const sz of [-1.4, 1.4]) {
          const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, h, 0.28)), mats.steelDark);
          leg.position.set(sx, h * 0.5, sz);
          pg.add(leg);
        }
      }
      const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.35, 4.2)), mats.concrete);
      deck.position.y = h;
      const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 2.2, 3.4)), mats.containerOlive);
      cabin.position.y = h + 1.25;
      const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 0.24, 4.6)), mats.steelDark);
      roof.position.y = h + 2.55;
      pg.add(deck, cabin, roof);
    } else if (p.kind === 'cone') {
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.05, 0.42)), mats.steelDark);
      base.position.y = 0.025;
      const body = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.16, 0.62, 12)), mats.coneOrange);
      body.position.y = 0.34;
      body.castShadow = true;
      const band = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.085, 0.115, 0.1, 12)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xf2f0eb, roughness: 0.4 }))
      );
      band.position.y = 0.38;
      pg.add(base, body, band);
    } else if (p.kind === 'pallet') {
      for (const zOff of [-0.45, 0, 0.45]) {
        const runner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.1, 0.12)), mats.woodCrate);
        runner.position.set(0, 0.05, zOff);
        pg.add(runner);
      }
      for (let i = -2; i <= 2; i++) {
        const slat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.04, 0.18)), mats.woodCrate);
        slat.position.set(0, 0.12, i * 0.24);
        slat.receiveShadow = true;
        pg.add(slat);
      }
    } else if (p.kind === 'tunnel_arch') {
      // Heavy ribbed concrete subway vault arch spanning the central tunnel corridor
      const colL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 5.8, 0.95)), mats.bunkerWall);
      colL.position.set(-18.0, 2.9, 0);
      const colR = colL.clone();
      colR.position.x = 18.0;
      const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(37.2, 0.72, 1.05)), mats.bunkerWall);
      beam.position.set(0, 5.95, 0);
      const braceL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.55, 0.85)), mats.steelDark);
      braceL.position.set(-16.1, 4.95, 0);
      braceL.rotation.z = 0.65;
      const braceR = braceL.clone();
      braceR.position.x = 16.1;
      braceR.rotation.z = -0.65;
      pg.add(colL, colR, beam, braceL, braceR);
    } else if (p.kind === 'vent_duct') {
      const duct = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 1.0, 44)), mats.steelGalv);
      pg.add(duct);
      for (let z = -18; z <= 18; z += 6) {
        const strap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 1.2, 0.18)), mats.steelDark);
        strap.position.z = z;
        pg.add(strap);
      }
    } else if (p.kind === 'exhaust_fan') {
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.55, 0.18, 8, 18)), mats.steelDark);
      pg.add(ring);
      const bladePivot = new THREE.Group();
      const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.25, 10)), mats.steelGalv);
      hub.rotation.x = Math.PI / 2;
      bladePivot.add(hub);
      for (let b = 0; b < 5; b++) {
        const ang = (b / 5) * Math.PI * 2;
        const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 1.38, 0.06)), mats.steelDark);
        blade.position.set(Math.sin(ang) * 0.72, Math.cos(ang) * 0.72, 0);
        blade.rotation.z = -ang;
        bladePivot.add(blade);
      }
      pg.add(bladePivot);
      if (p.variant === 1) {
        pg.rotation.x = Math.PI / 2;
        // Heavy steel roof-curb mounting cross-beams so ceiling fans never float in open skylight gap
        const beamH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36.2, 0.24, 0.34)), mats.steelDark);
        beamH.position.set(0, p.y + 0.16, p.z);
        const beamV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.24, 12.6)), mats.steelDark);
        beamV.position.set(p.x, p.y + 0.16, Math.round(p.z / 6) * 6);
        group.add(beamH, beamV);
        // Protective square steel shroud housing around the circular ring
        const shroudA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.45, 0.36, 0.24)), mats.steelDark);
        shroudA.position.set(0, 1.68, 0);
        const shroudB = shroudA.clone();
        shroudB.position.set(0, -1.68, 0);
        const shroudC = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 3.45, 0.36)), mats.steelDark);
        shroudC.position.set(1.68, 0, 0);
        const shroudD = shroudC.clone();
        shroudD.position.set(-1.68, 0, 0);
        pg.add(shroudA, shroudB, shroudC, shroudD);
      }
      fanBlades.push(bladePivot);
    } else if (p.kind === 'blast_door_frame') {
      const jambL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 4.4, 1.35)), mats.steelDark);
      jambL.position.set(-2.9, 2.2, 0);
      const jambR = jambL.clone();
      jambR.position.x = 2.9;
      const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.5, 0.85, 1.4)), mats.steelDark);
      lintel.position.set(0, 4.55, 0);
      pg.add(jambL, jambR, lintel);
    }

    group.add(pg);
  };

  stage.props.forEach(buildProp);

  // --- 4. Build Range Silhouette Targets OR Articulated Tactical Soldiers ---
  const buildStaticTarget = (e: EnemyEntity): TargetVisual => {
    const root = new THREE.Group();
    root.position.set(e.position.x, e.position.y, e.position.z);
    root.rotation.y = e.yaw;

    const baseColor = new THREE.Color(0x2d3338);
    const armorMat = trackMat(new THREE.MeshStandardMaterial({ color: baseColor.clone(), roughness: 0.48, metalness: 0.45 }));

    const basePlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.08, 0.68)), mats.steelDark);
    basePlate.position.y = 0.04;
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    root.add(basePlate);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.08;
    root.add(bodyPivot);

    const stemL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.68, 10)), mats.steelGalv);
    stemL.position.set(-0.16, 0.34, 0);
    stemL.castShadow = true;
    const stemR = stemL.clone();
    stemR.position.x = 0.16;
    bodyPivot.add(stemL, stemR);

    const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.18, 0.24)), armorMat);
    pelvis.position.y = 0.68;
    pelvis.castShadow = true;
    bodyPivot.add(pelvis);

    const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.62, 0.28)), armorMat);
    torso.position.y = 1.06;
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyPivot.add(torso);

    const chestPlate = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.54, 0.56)), mats.targetPaper);
    chestPlate.position.set(0, 1.06, 0.145);
    bodyPivot.add(chestPlate);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 14, 12)), mats.targetHead);
    head.position.y = 1.56;
    head.castShadow = true;
    bodyPivot.add(head);

    const visorMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe5b93d }));
    const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.05, 0.06)), visorMat);
    visor.position.set(0, 1.56, 0.155);
    bodyPivot.add(visor);

    const telegraphLight = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.06, 6, 6)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xffaa22, transparent: true, opacity: 0 }))
    );

    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.set(0, 2.0, 0);
    const barBg = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.68, 0.07)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0x0b0e12, transparent: true, opacity: 0.72, side: THREE.DoubleSide }))
    );
    const hpFillGeo = trackGeo(new THREE.PlaneGeometry(0.64, 0.042));
    hpFillGeo.translate(0.32, 0, 0);
    const hpBarFill = new THREE.Mesh(
      hpFillGeo,
      trackMat(new THREE.MeshBasicMaterial({ color: 0xeab308, side: THREE.DoubleSide }))
    );
    hpBarFill.position.set(-0.32, 0, 0.004);
    hpBarGroup.add(barBg, hpBarFill);
    root.add(hpBarGroup);

    group.add(root);

    return {
      id: e.id,
      isSoldier: false,
      root,
      bodyPivot,
      armorMeshes: [pelvis, torso],
      visorMat,
      telegraphLight,
      hpBarFill,
      hpBarGroup,
      baseColor,
    };
  };

  // Use a capped high-detail pool of 26 articulated soldiers for Battle Royale 100 mode!
  if (enemies.length > 26) {
    for (let i = 0; i < 26; i++) {
      const rig = buildSoldierRig(i % 9 === 0 ? 'enemy_heavy' : 'enemy', mats, false);
      rig.root.visible = false;
      group.add(rig.root);
      soldierDisposers.push(rig.dispose);
      soldierPool.push(rig);
    }
  } else {
    enemies.forEach((e) => {
      if (e.isSoldier) {
        const rig = buildSoldierRig(e.type === 'enemy_heavy' ? 'enemy_heavy' : 'enemy', mats, false);
        rig.root.position.set(e.position.x, e.position.y, e.position.z);
        rig.root.rotation.y = e.yaw;
        group.add(rig.root);
        soldierDisposers.push(rig.dispose);
        targetMap.set(e.id, {
          id: e.id,
          isSoldier: true,
          root: rig.root,
          bodyPivot: rig.bodyPivot,
          armorMeshes: rig.armorMeshes,
          telegraphLight: rig.telegraphLight,
          hpBarFill: rig.hpBarFill,
          hpBarGroup: rig.hpBarGroup,
          baseColor: rig.baseColor,
          soldierRig: rig,
        });
      } else {
        targetMap.set(e.id, buildStaticTarget(e));
      }
    });
  }

  // --- 5. Build Allied Tactical Squad Soldiers ---
  allies.forEach((ally) => {
    const rig = buildSoldierRig('ally', mats, true);
    rig.root.position.set(ally.position.x, ally.position.y, ally.position.z);
    rig.root.rotation.y = ally.yaw;
    group.add(rig.root);
    soldierDisposers.push(rig.dispose);
    allyMap.set(ally.id, rig);
  });

  // --- 6. Build 3D Loot Pickups (Armor Plate / Medkit / Ammo Box) ---
  const armorPlateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.35, roughness: 0.38, metalness: 0.45 }));
  const medWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.52, metalness: 0.08 }));
  const medRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35, roughness: 0.42 }));
  const ammoOliveMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4d5b3c, roughness: 0.65, metalness: 0.48 }));
  const ringGeo = trackGeo(new THREE.RingGeometry(0.42, 0.52, 24));
  ringGeo.rotateX(-Math.PI / 2);

  lootItems.forEach((item, idx) => {
    const lGroup = new THREE.Group();
    const baseY = item.y + 0.52;
    lGroup.position.set(item.x, baseY, item.z);

    let ringColor = 0x38bdf8;
    if (item.kind === 'armor_plate') {
      ringColor = 0x38bdf8;
      const plate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.52, 0.12)), armorPlateMat);
      const bevel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.24, 0.145)), mats.steelDark);
      bevel.position.y = 0.04;
      lGroup.add(plate, bevel);
    } else if (item.kind === 'medkit') {
      ringColor = 0x22c55e;
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.36, 0.24)), medWhiteMat);
      const crossH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.075, 0.265)), medRedMat);
      const crossV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.22, 0.265)), medRedMat);
      lGroup.add(box, crossH, crossV);
    } else {
      ringColor = 0xf59e0b;
      const can = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.32, 0.26)), ammoOliveMat);
      const latch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.08, 0.285)), mats.gunBrass);
      latch.position.y = 0.12;
      lGroup.add(can, latch);
    }

    const ring = new THREE.Mesh(
      ringGeo,
      trackMat(new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.42, side: THREE.DoubleSide }))
    );
    ring.position.y = -0.49;
    lGroup.add(ring);

    lGroup.visible = !item.collected;
    group.add(lGroup);
    lootMeshes.set(item.id, { id: item.id, group: lGroup, baseY, phase: idx * 0.9 });
  });

  const dispose = () => {
    soldierDisposers.forEach((d) => d());
    geometries.forEach((g) => g.dispose());
    extraMats.forEach((m) => m.dispose());
    extraTex.forEach((t) => t.dispose());
  };

  return {
    group,
    targetMap,
    allyMap,
    soldierPool,
    fanBlades,
    emergencyBeacons,
    flickerLights,
    rotatingBeacons,
    lootMeshes,
    dustPoints,
    steamWisps,
    dispose,
  };
}
