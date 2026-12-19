import { useRef, useState } from 'react';
import { ArrowLeftRight, ArrowUp, Bomb, Crosshair, Flame, MoveDown, Package, RotateCw, Zap } from 'lucide-react';
import type { GrenadeKind, UiStrings } from '../game';

interface TouchControlsProps {
  visible: boolean;
  strings: UiStrings;
  sprinting: boolean;
  crouching: boolean;
  sliding?: boolean;
  adsActive: boolean;
  leanAmount: number;
  grenadeKind: GrenadeKind;
  grenadeCount: number;
  nearbyLootLabel?: string | null;
  onStickMove: (x: number, y: number) => void;
  onCycleWeapon: () => void;
  onLean: (dir: -1 | 0 | 1) => void;
  onThrowGrenade: () => void;
  onAction: (action: 'sprint' | 'crouch' | 'jump' | 'fire' | 'ads' | 'reload' | 'interact', active: boolean) => void;
}

const STICK_RADIUS = 38;

export function TouchControls({
  visible,
  strings,
  sprinting,
  crouching,
  sliding = false,
  adsActive,
  leanAmount,
  grenadeKind,
  grenadeCount,
  nearbyLootLabel = null,
  onStickMove,
  onCycleWeapon,
  onLean,
  onThrowGrenade,
  onAction,
}: TouchControlsProps) {
  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [firing, setFiring] = useState(false);

  if (!visible) return null;

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_RADIUS) {
      dx = (dx / dist) * STICK_RADIUS;
      dy = (dy / dist) * STICK_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    onStickMove(dx / STICK_RADIUS, -dy / STICK_RADIUS);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    updateStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    onStickMove(0, 0);
  };

  const tacBtn =
    'tac-press pointer-events-auto flex flex-col items-center justify-center rounded-sm border border-white/18 bg-[rgba(7,10,14,0.44)] text-[#dce3ea] hover:bg-[rgba(18,24,32,0.68)] hover:border-white/30 touch-none select-none cursor-pointer';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* LEFT SAFE MARGIN: Lean Q/E + Sprint Toggle + Virtual Movement Joystick */}
      <div className="pointer-events-none absolute bottom-[clamp(96px,15vh,112px)] left-[max(12px,env(safe-area-inset-left))] flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Lean left"
            onPointerDown={(e) => {
              e.stopPropagation();
              onLean(-1);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onLean(0);
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              onLean(0);
            }}
            className={`${tacBtn} h-8 w-10 font-mono-tech text-[10px] font-semibold ${
              leanAmount < -0.25 ? 'bg-[rgba(56,189,248,0.72)] border-[#7dd3fc] text-[#082f49]' : ''
            }`}
          >
            Q
          </button>
          <button
            type="button"
            aria-label="Lean right"
            onPointerDown={(e) => {
              e.stopPropagation();
              onLean(1);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onLean(0);
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              onLean(0);
            }}
            className={`${tacBtn} h-8 w-10 font-mono-tech text-[10px] font-semibold ${
              leanAmount > 0.25 ? 'bg-[rgba(56,189,248,0.72)] border-[#7dd3fc] text-[#082f49]' : ''
            }`}
          >
            E
          </button>
        </div>

        <button
          type="button"
          aria-label="Toggle sprint"
          onPointerDown={(e) => {
            e.stopPropagation();
            onAction('sprint', !sprinting);
          }}
          className={`${tacBtn} h-8 px-3 flex-row gap-1 ${
            sprinting ? 'bg-[rgba(245,158,11,0.78)] border-[#fbbf24] text-[#0b0e12]' : ''
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span className="font-mono-tech text-[10px] font-semibold tracking-wider">{strings.run}</span>
        </button>

        <div
          ref={stickBaseRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          className="pointer-events-auto relative flex h-24 w-24 items-center justify-center rounded-full border border-white/16 bg-[rgba(8,12,16,0.34)] touch-none cursor-grab active:cursor-grabbing"
        >
          <div className="absolute h-px w-14 bg-white/12" />
          <div className="absolute h-14 w-px bg-white/12" />
          <div
            className="h-10 w-10 rounded-full border border-white/40 bg-[rgba(220,228,236,0.22)] shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
            style={{
              transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
            }}
          />
        </div>
      </div>

      {/* RIGHT SAFE EDGE RAIL: Compact stacked action controls safely inside right edge above ammo panel */}
      <div className="pointer-events-none absolute right-[max(12px,env(safe-area-inset-right))] bottom-[144px] flex flex-col gap-1.5">
        {nearbyLootLabel && (
          <button
            type="button"
            aria-label="Pickup loot"
            onPointerDown={(e) => {
              e.stopPropagation();
              onAction('interact', true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onAction('interact', false);
            }}
            className={`${tacBtn} h-10 w-10 border-[#f59e0b] bg-[rgba(245,158,11,0.34)] text-[#fef3c7]`}
          >
            <Package className="h-4 w-4" />
            <span className="font-mono-tech text-[8px] font-semibold">F</span>
          </button>
        )}

        <button
          type="button"
          aria-label="Throw grenade"
          onPointerDown={(e) => {
            e.stopPropagation();
            onThrowGrenade();
          }}
          className={`${tacBtn} h-10 w-10 ${grenadeCount <= 0 ? 'opacity-40' : grenadeKind === 'flash' ? 'border-white/35 text-[#e2e8f0]' : 'border-[#f59e0b]/40 text-[#fde68a]'}`}
        >
          <Bomb className="h-3.5 w-3.5" />
          <span className="font-mono-tech text-[8px] tracking-wider">G·{grenadeCount}</span>
        </button>

        <button
          type="button"
          aria-label="Cycle weapon"
          onPointerDown={(e) => {
            e.stopPropagation();
            onCycleWeapon();
          }}
          className={`${tacBtn} h-10 w-10`}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          <span className="font-mono-tech text-[8px] tracking-wider">{strings.wpn}</span>
        </button>

        <button
          type="button"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.stopPropagation();
            onAction('jump', true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onAction('jump', false);
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            onAction('jump', false);
          }}
          className={`${tacBtn} h-10 w-10`}
        >
          <ArrowUp className="h-4 w-4" />
          <span className="font-mono-tech text-[8px] tracking-wider">{strings.jmp}</span>
        </button>

        <button
          type="button"
          aria-label="Reload"
          onPointerDown={(e) => {
            e.stopPropagation();
            onAction('reload', true);
          }}
          className={`${tacBtn} h-10 w-10`}
        >
          <RotateCw className="h-3.5 w-3.5" />
          <span className="font-mono-tech text-[8px] tracking-wider">R</span>
        </button>

        <button
          type="button"
          aria-label="Toggle crouch"
          onPointerDown={(e) => {
            e.stopPropagation();
            onAction('crouch', !crouching);
          }}
          className={`${tacBtn} h-10 w-10 ${
            sliding
              ? 'bg-[rgba(56,189,248,0.88)] border-[#bae6fd] text-[#082f49]'
              : crouching
                ? 'bg-[rgba(56,189,248,0.72)] border-[#7dd3fc] text-[#0b0e12]'
                : ''
          }`}
        >
          <MoveDown className="h-3.5 w-3.5" />
          <span className="font-mono-tech text-[8px] font-semibold tracking-wider">
            {sliding ? 'SLD' : 'C'}
          </span>
        </button>
      </div>

      {/* UPPER MID-RIGHT POCKET: ADS + FIRE safely positioned clear of right edge & weapon viewmodel */}
      <div className="pointer-events-none absolute right-[max(60px,calc(env(safe-area-inset-right)+56px))] bottom-[clamp(148px,33vh,264px)] flex items-center gap-2">
        <button
          type="button"
          aria-label="Aim down sights"
          onPointerDown={(e) => {
            e.stopPropagation();
            onAction('ads', !adsActive);
          }}
          className={`${tacBtn} h-11 w-11 ${
            adsActive ? 'bg-[rgba(245,158,11,0.82)] border-[#fde68a] text-[#0b0e12]' : ''
          }`}
        >
          <Crosshair className="h-4 w-4" />
          <span className="font-mono-tech text-[8px] font-semibold tracking-wider">{strings.ads}</span>
        </button>

        <button
          type="button"
          aria-label="Fire weapon"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setFiring(true);
            onAction('fire', true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setFiring(false);
            onAction('fire', false);
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            setFiring(false);
            onAction('fire', false);
          }}
          className={`${tacBtn} h-14 w-14 sm:h-16 sm:w-16 border ${
            firing
              ? 'bg-[rgba(220,38,38,0.82)] border-[#fca5a5] text-white scale-95'
              : 'bg-[rgba(217,119,6,0.28)] border-[rgba(245,158,11,0.72)] text-[#fef3c7]'
          }`}
        >
          <Flame className="h-5 w-5 sm:h-6 sm:w-6" />
          <span className="font-display text-[10px] sm:text-[11px] font-bold tracking-[0.1em]">{strings.fire}</span>
        </button>
      </div>
    </div>
  );
}
