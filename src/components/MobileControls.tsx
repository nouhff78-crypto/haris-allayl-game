import React, { useRef } from 'react';
import { Flashlight, Footprints, Hand } from 'lucide-react';
import type { InteractPrompt } from '../types/game';

interface MobileControlsProps {
  moveVecRef: React.MutableRefObject<{ x: number; y: number }>;
  onLookDelta: (dx: number, dy: number) => void;
  sprinting: boolean;
  stamina: number;
  flashlightOn: boolean;
  battery: number;
  interactPrompt: InteractPrompt | null;
  onToggleSprint: () => void;
  onToggleFlashlight: () => void;
  onInteract: () => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  moveVecRef,
  onLookDelta,
  sprinting,
  stamina,
  flashlightOn,
  battery,
  interactPrompt,
  onToggleSprint,
  onToggleFlashlight,
  onInteract,
}) => {
  const knobRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const lookPointerId = useRef<number | null>(null);
  const lookPrev = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const maxRadius = 42;

  const updateJoystick = (clientX: number, clientY: number) => {
    const dx = clientX - joyCenter.current.x;
    const dy = clientY - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);

    const nx = dist > 2 ? (Math.cos(angle) * clamped) / maxRadius : 0;
    const ny = dist > 2 ? (Math.sin(angle) * clamped) / maxRadius : 0;

    moveVecRef.current.x = nx;
    moveVecRef.current.y = ny;

    if (knobRef.current) {
      const px = Math.cos(angle) * clamped;
      const py = Math.sin(angle) * clamped;
      knobRef.current.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    }
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    moveVecRef.current.x = 0;
    moveVecRef.current.y = 0;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenter.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    resetJoystick();
  };

  // Right-side Touch-Drag Camera Look Surface
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lookPrev.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lookPrev.current.x;
    const dy = e.clientY - lookPrev.current.y;
    lookPrev.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  const interactActive = Boolean(interactPrompt?.highlighted);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Right Half Invisible Touch-Drag Look Pad (never blocks bottom buttons) */}
      <div
        className="pointer-events-auto absolute top-14 right-0 bottom-0 left-[38%] touch-none"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        aria-label="منطقة تحريك الكاميرا"
      />

      {/* LEFT THUMB ZONE: Virtual Joystick + Sprint Toggle & Stamina Bar */}
      <div className="pointer-events-none absolute bottom-4 left-4 flex items-end gap-3 sm:bottom-6 sm:left-6">
        {/* Virtual Joystick */}
        <div
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          className="pointer-events-auto relative flex h-28 w-28 touch-none items-center justify-center rounded-full border-2 border-zinc-600/70 bg-zinc-950/65 shadow-lg"
          aria-label="عصا التحكم في الحركة"
        >
          <div className="pointer-events-none absolute h-12 w-12 rounded-full border border-zinc-700/60" />
          <div
            ref={knobRef}
            className="pointer-events-none h-11 w-11 rounded-full border border-amber-400/80 bg-zinc-800/95 shadow-md"
          />
        </div>

        {/* Sprint Button + Stamina Meter */}
        <div className="pointer-events-auto flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSprint}
            className={`flex min-h-[48px] min-w-[74px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold whitespace-nowrap transition-colors active:scale-95 ${
              sprinting
                ? 'border-amber-400 bg-amber-500 text-zinc-950'
                : 'border-zinc-700 bg-zinc-950/85 text-zinc-200'
            }`}
          >
            <Footprints className="h-4 w-4 shrink-0" />
            <span>ركض</span>
          </button>

          {/* Stamina Bar */}
          <div className="w-full rounded-sm border border-zinc-800 bg-zinc-950/85 px-1.5 py-1">
            <svg className="h-1.5 w-full" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
              <rect x="0" y="0" width="100" height="6" fill="#27272a" />
              <rect
                x="0"
                y="0"
                width={Math.max(0, Math.min(100, stamina))}
                height="6"
                fill={stamina < 25 ? '#ef4444' : '#34d399'}
              />
            </svg>
          </div>
        </div>
      </div>

      {/* RIGHT THUMB ZONE: Interact Button + Flashlight Button with Battery % */}
      <div className="pointer-events-none absolute right-4 bottom-4 flex items-end gap-3 sm:right-6 sm:bottom-6">
        {/* Interact Button ("تفاعل") - Lights up when looking at doors/objects */}
        <button
          type="button"
          onClick={onInteract}
          className={`pointer-events-auto flex min-h-[56px] min-w-[92px] flex-col items-center justify-center gap-0.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold whitespace-nowrap transition-all active:scale-95 ${
            interactActive
              ? 'border-amber-300 bg-amber-500 text-zinc-950 shadow-[0_0_24px_rgba(245,158,11,0.55)]'
              : 'border-zinc-800 bg-zinc-950/70 text-zinc-500'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Hand className="h-4 w-4 shrink-0" />
            <span>تفاعل</span>
          </div>
          {interactActive && interactPrompt && (
            <span className="max-w-[110px] truncate text-[10px] font-bold text-zinc-900">
              {interactPrompt.labelAr}
            </span>
          )}
        </button>

        {/* Flashlight Button ("المصباح") with Battery Percentage */}
        <button
          type="button"
          onClick={onToggleFlashlight}
          className={`pointer-events-auto flex min-h-[56px] min-w-[88px] flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-2 text-xs font-extrabold whitespace-nowrap transition-colors active:scale-95 ${
            flashlightOn
              ? 'border-amber-400 bg-amber-400/20 text-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.28)]'
              : 'border-zinc-700 bg-zinc-950/85 text-zinc-200'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Flashlight className="h-4 w-4 shrink-0" />
            <span>المصباح</span>
          </div>
          <span
            className={`tabular-nums text-[10px] font-bold ${
              battery <= 20 ? 'text-red-400' : 'text-zinc-400'
            }`}
          >
            {Math.round(battery)}%
          </span>
        </button>
      </div>
    </div>
  );
};
