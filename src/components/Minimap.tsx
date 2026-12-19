import type { HudSnapshot, UiStrings } from '../game';

interface MinimapProps {
  hud: HudSnapshot;
  strings: UiStrings;
}

export function Minimap({ hud, strings }: MinimapProps) {
  const size = 116;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const scale = (size * 0.44) / Math.max(hud.arenaHalfWidth, hud.arenaHalfDepth);

  const toMapX = (wx: number) => cx + wx * scale;
  const toMapY = (wz: number) => cy + wz * scale;

  const mapW = hud.arenaHalfWidth * 2 * scale;
  const mapH = hud.arenaHalfDepth * 2 * scale;

  const px = toMapX(hud.playerX);
  const py = toMapY(hud.playerZ);
  // Three.js yaw=0 faces -Z (up on minimap); positive yaw rotates left (counter-clockwise)
  const deg = (-hud.playerYaw * 180) / Math.PI;

  const sz = hud.safeZone;

  return (
    <div className="pointer-events-none flex flex-col items-end gap-1">
      <div className="relative overflow-hidden rounded-sm border border-white/16 bg-[rgba(8,12,16,0.72)] p-1 shadow-[0_4px_16px_rgba(0,0,0,0.45)]">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
          {/* Arena bounds */}
          <rect
            x={cx - mapW * 0.5}
            y={cy - mapH * 0.5}
            width={mapW}
            height={mapH}
            fill={hud.stageTheme === 'underground_bunker' ? 'rgba(20,30,38,0.85)' : 'rgba(30,36,30,0.75)'}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1"
          />

          {/* Subtle center grid lines */}
          <line x1={cx} y1={cy - mapH * 0.5} x2={cx} y2={cy + mapH * 0.5} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <line x1={cx - mapW * 0.5} y1={cy} x2={cx + mapW * 0.5} y2={cy} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />

          {/* Underground Bunker corridor hints */}
          {hud.stageTheme === 'underground_bunker' && (
            <>
              <rect
                x={toMapX(-19)}
                y={toMapY(-32)}
                width={38 * scale}
                height={62 * scale}
                fill="rgba(56,189,248,0.08)"
                stroke="rgba(125,211,252,0.22)"
                strokeWidth="0.7"
              />
              <line x1={toMapX(-19)} y1={toMapY(-32)} x2={toMapX(-19)} y2={toMapY(30)} stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />
              <line x1={toMapX(19)} y1={toMapY(-32)} x2={toMapX(19)} y2={toMapY(30)} stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />
            </>
          )}

          {/* Terrain / cover wall silhouettes */}
          {hud.minimapWalls.map((w, idx) => (
            <rect
              key={idx}
              x={toMapX(w.x - w.w * 0.5)}
              y={toMapY(w.z - w.d * 0.5)}
              width={Math.max(1.2, w.w * scale)}
              height={Math.max(1.2, w.d * scale)}
              fill={w.tall ? 'rgba(148,163,184,0.38)' : 'rgba(148,163,184,0.2)'}
            />
          ))}

          {/* Battle Royale Next Safe Zone Ring & Current Shrinking Zone */}
          {hud.mode === 'battle_royale' && (
            <>
              <circle
                cx={toMapX(sz.targetCenterX)}
                cy={toMapY(sz.targetCenterZ)}
                r={sz.targetRadius * scale}
                fill="none"
                stroke="rgba(255,255,255,0.58)"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              <circle
                cx={toMapX(sz.centerX)}
                cy={toMapY(sz.centerZ)}
                r={sz.currentRadius * scale}
                fill="rgba(16,185,129,0.06)"
                stroke={sz.shrinking ? '#f59e0b' : '#34d399'}
                strokeWidth="1.4"
              />
            </>
          )}

          {/* Squad Assault markers only (Battle Royale strictly hides ALL enemy positions & pings!) */}
          {hud.mode !== 'battle_royale' &&
            hud.minimapMarkers.map((m, idx) => {
              const mx = toMapX(m.x);
              const my = toMapY(m.z);
              if (m.kind === 'ally') {
                return <circle key={idx} cx={mx} cy={my} r="2.7" fill="#38bdf8" />;
              }
              if (m.kind === 'enemy_close') {
                return <circle key={idx} cx={mx} cy={my} r="2.6" fill="#ef4444" opacity="0.92" />;
              }
              return (
                <g key={idx} opacity={m.alpha}>
                  <circle cx={mx} cy={my} r="4.5" fill="none" stroke="#f97316" strokeWidth="1" />
                  <circle cx={mx} cy={my} r="1.9" fill="#ef4444" />
                </g>
              );
            })}

          {/* Player Arrow + View Cone */}
          <g transform={`translate(${px}, ${py}) rotate(${deg})`}>
            <polygon points="0,0 -11,-19 11,-19" fill="rgba(255,255,255,0.14)" />
            <polygon points="0,-5 -3.6,3.8 0,1.6 3.6,3.8" fill="#fbbf24" stroke="#0b0e12" strokeWidth="0.6" />
          </g>
        </svg>

        {/* Compact Elevation / Level tag for Subway Bunker */}
        {hud.stageTheme === 'underground_bunker' && (
          <div className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-sm bg-[rgba(6,10,14,0.82)] px-1.5 py-0.5 font-mono-tech text-[9px] text-[#7dd3fc]">
            {hud.playerY > 2.2 ? strings.surface : strings.b1Tunnel}
          </div>
        )}

        {/* Hardcore indicator in Battle Royale */}
        {hud.mode === 'battle_royale' && (
          <div className="pointer-events-none absolute top-1.5 right-1.5 rounded-sm bg-[rgba(6,10,14,0.82)] px-1.5 py-0.5 font-mono-tech text-[8px] tracking-wider text-[#cbd5e1]">
            {strings.noRadar}
          </div>
        )}
      </div>

      {/* Battle Royale Zone Countdown Badge */}
      {hud.mode === 'battle_royale' && (
        <div
          className={`flex items-center gap-2 rounded-sm border px-2 py-0.5 font-mono-tech text-[10px] tracking-wider whitespace-nowrap ${
            hud.inZoneGas
              ? 'border-[#ef4444] bg-[rgba(127,29,29,0.82)] text-[#fecaca]'
              : hud.safeZone.shrinking
                ? 'border-[#f59e0b]/70 bg-[rgba(12,16,22,0.78)] text-[#fbbf24]'
                : 'border-white/14 bg-[rgba(12,16,22,0.76)] text-[#cbd5e1]'
          }`}
        >
          <span>{hud.inZoneGas ? strings.outsideZone : hud.safeZone.shrinking ? `${strings.gasClosing} · Z${hud.safeZone.phase}` : `${strings.zone} ${hud.safeZone.phase}`}</span>
          <span className="font-semibold text-white">{Math.max(0, Math.ceil(hud.safeZone.phaseTimer))}s</span>
        </div>
      )}
    </div>
  );
}
