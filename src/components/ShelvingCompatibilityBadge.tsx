import React from 'react';
import type { DisplayFixtureType, ProductDef } from '../game/types';

interface ShelvingBadgeProps {
  product: ProductDef;
  size?: 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

const FIXTURE_DISPLAY_CONFIG: Record<
  DisplayFixtureType,
  { label: string; short: string; bg: string; text: string; border: string; icon: string }
> = {
  shelf: {
    label: 'Ambient Shelf',
    short: 'Shelf',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-300',
    icon: '🗄️',
  },
  cooler: {
    label: 'Chilled Cooler',
    short: 'Cooler',
    bg: 'bg-sky-50',
    text: 'text-sky-800',
    border: 'border-sky-300',
    icon: '❄️',
  },
  freezer: {
    label: 'Deep Freezer',
    short: 'Freezer',
    bg: 'bg-cyan-50',
    text: 'text-cyan-800',
    border: 'border-cyan-300',
    icon: '🧊',
  },
  bakery_case: {
    label: 'Bakery Case',
    short: 'Bakery',
    bg: 'bg-orange-50',
    text: 'text-orange-800',
    border: 'border-orange-300',
    icon: '🥐',
  },
  secure_cabinet: {
    label: 'Secure Cabinet',
    short: 'Secure',
    bg: 'bg-indigo-50',
    text: 'text-indigo-800',
    border: 'border-indigo-300',
    icon: '🔒',
  },
};

export const ShelvingCompatibilityBadge: React.FC<ShelvingBadgeProps> = ({
  product,
  size = 'md',
  showLabel = true,
  className = '',
}) => {
  const primary = product.primaryDisplayType ?? 'shelf';
  const cfg = FIXTURE_DISPLAY_CONFIG[primary] ?? FIXTURE_DISPLAY_CONFIG.shelf;
  const isMulti = (product.compatibleDisplayTypes?.length ?? 1) > 1;

  if (size === 'sm') {
    return (
      <span
        title={`Intended for ${cfg.label}${isMulti ? ` (also fits ${product.compatibleDisplayTypes.filter((t) => t !== primary).join(', ')})` : ''}`}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${cfg.bg} ${cfg.text} ${cfg.border} shadow-2xs ${className}`}
      >
        <span className="text-[10px] leading-none">{cfg.icon}</span>
        {showLabel && <span className="leading-none">{cfg.short}</span>}
        {isMulti && <span className="text-[9px] opacity-75 leading-none" title="Multiple compatible display fixtures">+</span>}
      </span>
    );
  }

  return (
    <span
      title={`Primary display: ${cfg.label}${isMulti ? ` · Also compatible with: ${product.compatibleDisplayTypes.filter((t) => t !== primary).map((t) => FIXTURE_DISPLAY_CONFIG[t]?.short ?? t).join(', ')}` : ''}`}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${cfg.bg} ${cfg.text} ${cfg.border} shadow-2xs ${className}`}
    >
      <span className="text-xs leading-none">{cfg.icon}</span>
      {showLabel && <span className="leading-tight">{cfg.short}</span>}
      {isMulti && (
        <span
          className="text-[10px] px-1 py-0.2 rounded bg-black/5 font-mono text-neutral-600 leading-none"
          title={`Also fits ${product.compatibleDisplayTypes.filter((t) => t !== primary).map((t) => FIXTURE_DISPLAY_CONFIG[t]?.short ?? t).join(', ')}`}
        >
          +{product.compatibleDisplayTypes.length - 1}
        </span>
      )}
    </span>
  );
};
