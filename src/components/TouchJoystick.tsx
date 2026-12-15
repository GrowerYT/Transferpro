import React, { useRef, useState } from 'react';

interface TouchJoystickProps {
  onChange: (x: number, z: number) => void;
}

const MAX_RADIUS = 34;

export const TouchJoystick: React.FC<TouchJoystickProps> = ({ onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    onChange(dx / MAX_RADIUS, dy / MAX_RADIUS);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="group"
      aria-label="Move player joystick"
      data-testid="touch-joystick"
      onPointerDown={(e) => {
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        resetStick();
      }}
      style={{ touchAction: 'none' }}
      className={`pointer-events-auto relative w-[96px] h-[96px] rounded-full border-2 flex items-center justify-center shadow-lg transition-colors duration-150 ${
        active
          ? 'bg-[#fbf8f1] border-[#183a34] ring-4 ring-[#183a34]/15'
          : 'bg-[#fbf8f1]/90 border-[#cfc5b4]'
      }`}
    >
      {/* Subtle directional cross ticks */}
      <span className="absolute top-2 text-[9px] font-bold text-[#7c8a99] pointer-events-none" aria-hidden="true">▲</span>
      <span className="absolute bottom-2 text-[9px] font-bold text-[#7c8a99] pointer-events-none" aria-hidden="true">▼</span>
      <span className="absolute left-2.5 text-[9px] font-bold text-[#7c8a99] pointer-events-none" aria-hidden="true">◀</span>
      <span className="absolute right-2.5 text-[9px] font-bold text-[#7c8a99] pointer-events-none" aria-hidden="true">▶</span>

      {/* Movable thumbstick */}
      <div
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0) scale(${active ? 1.06 : 1})`,
        }}
        className={`w-10 h-10 rounded-full bg-[#183a34] border-2 border-[#e6be67] shadow-md pointer-events-none ${
          active ? 'transition-none' : 'transition-transform duration-150 ease-out'
        }`}
      />
    </div>
  );
};
