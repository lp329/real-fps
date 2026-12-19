// Pure localization dictionary (JP / EN) and match rank calculator.
// Zero DOM, React, or Three.js dependencies.

import type { HudSnapshot, Language } from './types';

export type MatchRank = 'S' | 'A' | 'B' | 'C';

export function getMatchRank(hud: HudSnapshot): MatchRank {
  const accuracy = hud.shotsFired > 0 ? hud.shotsHit / hud.shotsFired : 0;
  const hsRate = hud.shotsHit > 0 ? hud.headshots / hud.shotsHit : 0;
  const cleared = hud.phase === 'stage_clear';

  let pts = 0;
  if (hud.mode === 'battle_royale') {
    if (hud.placement === 1) pts += 60;
    else if (hud.placement <= 10) pts += 40;
    else if (hud.placement <= 30) pts += 25;
    else if (hud.placement <= 60) pts += 12;
    pts += Math.min(35, hud.kills * 5);
  } else {
    if (cleared) pts += 45;
    pts += Math.min(25, Math.round((hud.score / Math.max(1, hud.totalEnemies * 260)) * 25));
  }
  pts += Math.round(accuracy * 20);
  pts += Math.round(hsRate * 15);

  if (pts >= 78) return 'S';
  if (pts >= 56) return 'A';
  if (pts >= 34) return 'B';
  return 'C';
}

export interface UiStrings {
  taskForce: string;
  tagline: string;
  mode: string;
  modeSquad: string;
  modeBr: string;
  area: string;
  stageNames: [string, string, string];
  optic: string;
  redDot: string;
  holo: string;
  scope2x: string;
  fireMode: string;
  auto: string;
  burst: string;
  semi: string;
  suppressor: string;
  on: string;
  off: string;
  armor: string;
  armorLight: string;
  armorTactical: string;
  armorHeavy: string;
  deploy: string;
  deploying: string;
  footerHint: string;
  settings: string;
  sensitivity: string;
  volume: string;
  quality: string;
  qualityLow: string;
  qualityMed: string;
  qualityHigh: string;
  showFps: string;
  close: string;
  paused: string;
  hostilesRemaining: string;
  resume: string;
  restart: string;
  returnTitle: string;
  alive: string;
  kills: string;
  score: string;
  hostiles: string;
  squad: string;
  combo: string;
  reloading: string;
  pressR: string;
  ready: string;
  melee: string;
  cqcBlade: string;
  suppressed: string;
  air: string;
  slide: string;
  crouch: string;
  sprint: string;
  hp: string;
  armorLabel: string;
  frag: string;
  flash: string;
  noRadar: string;
  surface: string;
  b1Tunnel: string;
  outsideZone: string;
  gasClosing: string;
  zone: string;
  hintMove: string;
  hintWeapon: string;
  hintLean: string;
  hintMode: string;
  hintGrenade: string;
  hintPickup: string;
  hintReload: string;
  lockMouse: string;
  victoryRoyale: string;
  eliminated: string;
  sectorSecured: string;
  downInAction: string;
  rank: string;
  placement: string;
  time: string;
  accuracy: string;
  headshots: string;
  nextStage: string;
  retry: string;
  lootArmor: string;
  lootMedkit: string;
  lootAmmo: string;
  feedHeadshot: string;
  feedEliminated: string;
  feedAssist: string;
  stageLabel: string;
  run: string;
  wpn: string;
  jmp: string;
  ads: string;
  fire: string;
  mute: string;
  unmute: string;
  touchToggle: string;
}

const JA: UiStrings = {
  taskForce: '特殊作戦部隊 KILN',
  tagline: '高精細タクティカル3D FPS。遮蔽物を使ったリーン射撃、バースト切替、グレネード戦術を駆使して制圧せよ。',
  mode: 'ゲームモード',
  modeSquad: 'チーム戦',
  modeBr: 'バトロワ 100人',
  area: '作戦エリア',
  stageNames: ['01. 訓練ヤード', '02. 工場回廊', '03. 地下バンカー'],
  optic: 'サイト',
  redDot: 'ドット',
  holo: 'ホロ',
  scope2x: '2倍スコープ',
  fireMode: '射撃モード',
  auto: 'フルオート',
  burst: '3点',
  semi: 'セミ',
  suppressor: 'サプレッサー',
  on: '装着',
  off: 'なし',
  armor: 'アーマー',
  armorLight: '軽量',
  armorTactical: '標準',
  armorHeavy: '重装',
  deploy: '出撃する',
  deploying: '降下展開中',
  footerHint: 'PCキーボード・マウス＆スマホタッチ操作完全対応',
  settings: '設定',
  sensitivity: '視点感度',
  volume: '音量',
  quality: '画質',
  qualityLow: '低',
  qualityMed: '中',
  qualityHigh: '高',
  showFps: 'FPS表示',
  close: '閉じる',
  paused: '一時停止',
  hostilesRemaining: '残り敵兵',
  resume: '再開する',
  restart: 'やり直す',
  returnTitle: 'タイトルへ戻る',
  alive: '生存数',
  kills: '撃破数',
  score: 'スコア',
  hostiles: '敵兵',
  squad: '味方',
  combo: 'コンボ',
  reloading: 'リロード中',
  pressR: 'Rで装填',
  ready: '待機',
  melee: '近接',
  cqcBlade: '近接ブレード',
  suppressed: '消音',
  air: '空中',
  slide: 'スライド',
  crouch: 'しゃがみ',
  sprint: 'ダッシュ',
  hp: '体力',
  armorLabel: 'アーマー',
  frag: 'グレネード',
  flash: 'フラッシュ',
  noRadar: 'レーダー無効',
  surface: '地上デッキ',
  b1Tunnel: '地下B1',
  outsideZone: 'ガス圏外',
  gasClosing: '安全エリア縮小',
  zone: 'エリア',
  hintMove: '移動',
  hintWeapon: '武器',
  hintLean: 'リーン',
  hintMode: '連射切替',
  hintGrenade: '投擲',
  hintPickup: '拾う',
  hintReload: '装填',
  lockMouse: 'マウス固定',
  victoryRoyale: '作戦制圧・1位',
  eliminated: '戦線離脱',
  sectorSecured: 'エリア制圧完了',
  downInAction: '行動不能',
  rank: '評価ランク',
  placement: '順位',
  time: '生存時間',
  accuracy: '命中率',
  headshots: 'ヘッドショット',
  nextStage: '次のステージ',
  retry: 'もう一度',
  lootArmor: 'アーマープレート +50',
  lootMedkit: '救急キット +45',
  lootAmmo: '弾薬ボックス +60',
  feedHeadshot: 'ヘッドショット!',
  feedEliminated: '撃破',
  feedAssist: '味方援護撃破',
  stageLabel: 'ステージ',
  run: '走',
  wpn: '武器',
  jmp: '跳',
  ads: '照準',
  fire: '射撃',
  mute: '消音',
  unmute: '音あり',
  touchToggle: 'タッチ操作切替',
};

const EN: UiStrings = {
  taskForce: 'TASK FORCE KILN',
  tagline: 'High-fidelity tactical 3D FPS. Master corner leaning, fire modes, and tactical grenades to clear the sector.',
  mode: 'MODE',
  modeSquad: 'SQUAD ASSAULT',
  modeBr: 'BATTLE ROYALE 100',
  area: 'OPERATION AREA',
  stageNames: ['01. Killhouse Yard', '02. Foundry Corridor', '03. Subway Bunker'],
  optic: 'OPTIC',
  redDot: 'Red Dot',
  holo: 'Holo',
  scope2x: '2x Scope',
  fireMode: 'FIRE MODE',
  auto: 'AUTO',
  burst: 'BURST',
  semi: 'SEMI',
  suppressor: 'SUPPRESSOR',
  on: 'ON',
  off: 'OFF',
  armor: 'ARMOR RIG',
  armorLight: 'Light',
  armorTactical: 'Tactical',
  armorHeavy: 'Heavy',
  deploy: 'DEPLOY',
  deploying: 'DEPLOYING',
  footerHint: 'PC Keyboard + Mouse & Touch Controls Ready',
  settings: 'SETTINGS',
  sensitivity: 'Sensitivity',
  volume: 'Master Volume',
  quality: 'Graphics',
  qualityLow: 'Low',
  qualityMed: 'Med',
  qualityHigh: 'High',
  showFps: 'Show FPS',
  close: 'Close',
  paused: 'Paused',
  hostilesRemaining: 'hostiles remaining',
  resume: 'Resume',
  restart: 'Restart Stage',
  returnTitle: 'Return to Title',
  alive: 'ALIVE',
  kills: 'KILLS',
  score: 'Score',
  hostiles: 'Hostiles',
  squad: 'Squad',
  combo: 'Combo',
  reloading: 'Reloading',
  pressR: 'Press R',
  ready: 'Ready',
  melee: 'MELEE',
  cqcBlade: 'CQC BLADE',
  suppressed: 'SUPPRESSED',
  air: 'Air',
  slide: 'Slide',
  crouch: 'Crouch',
  sprint: 'Sprint',
  hp: 'HP',
  armorLabel: 'ARMOR',
  frag: 'FRAG',
  flash: 'FLASH',
  noRadar: 'NO RADAR',
  surface: 'SURFACE',
  b1Tunnel: 'B1 TUNNEL',
  outsideZone: 'OUTSIDE ZONE',
  gasClosing: 'GAS CLOSING',
  zone: 'ZONE',
  hintMove: 'Move',
  hintWeapon: 'Weapon',
  hintLean: 'Lean',
  hintMode: 'Mode',
  hintGrenade: 'Nade',
  hintPickup: 'Pickup',
  hintReload: 'Reload',
  lockMouse: 'Lock mouse',
  victoryRoyale: 'Victory Royale',
  eliminated: 'Eliminated',
  sectorSecured: 'Sector Secured',
  downInAction: 'Down In Action',
  rank: 'RANK',
  placement: 'Placement',
  time: 'Time',
  accuracy: 'Accuracy',
  headshots: 'Headshots',
  nextStage: 'Next Stage',
  retry: 'Retry',
  lootArmor: 'ARMOR PLATE +50',
  lootMedkit: 'MEDKIT +45',
  lootAmmo: 'AMMO BOX +60',
  feedHeadshot: 'HEADSHOT',
  feedEliminated: 'ELIMINATED',
  feedAssist: 'SQUAD ASSIST',
  stageLabel: 'Stage',
  run: 'RUN',
  wpn: 'WPN',
  jmp: 'JMP',
  ads: 'ADS',
  fire: 'FIRE',
  mute: 'Mute',
  unmute: 'Unmute',
  touchToggle: 'Toggle touch buttons',
};

export function getStrings(lang: Language): UiStrings {
  return lang === 'ja' ? JA : EN;
}
