import React from 'react';
import type { DisplayFixtureType, FixtureType, ProductDef } from '../game/types';
import { DisplayTypeIcon } from './EditorialIcons';

interface ShelvingBadgeProps {
  product: ProductDef;
  size?: 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

const FIXTURE_DISPLAY_CONFIG: Record<
  DisplayFixtureType,
  { label: string; short: string; tone: string }
> = {
  shelf: {
    label: 'Ambient Shelf',
    short: 'Shelf',
    tone: 'text-[#6A5226]',
  },
  cooler: {
    label: 'Chilled Cooler',
    short: 'Cooler',
    tone: 'text-[#2B5D73]',
  },
  freezer: {
    label: 'Deep Freezer',
    short: 'Freezer',
    tone: 'text-[#2D4F6C]',
  },
  bakery_case: {
    label: 'Bakery Case',
    short: 'Bakery',
    tone: 'text-[#8C4A1E]',
  },
  secure_cabinet: {
    label: 'Secure Cabinet',
    short: 'Secure',
    tone: 'text-[#183C34]',
  },
};

const FIXTURE_COMPAT_META: Partial<
  Record<
    FixtureType,
    {
      displayKey: DisplayFixtureType;
      primaryLabel: string;
      extraCount: number;
      tooltip: string;
    }
  >
> = {
  shelf: {
    displayKey: 'shelf',
    primaryLabel: 'Ambient',
    extraCount: 4,
    tooltip:
      'Primary: Ambient, Pantry, Household, Apparel, Toys, Sports, Homeware · Also fits: Produce, Beverages, Bakery, Electronics',
  },
  cooler: {
    displayKey: 'cooler',
    primaryLabel: 'Chilled',
    extraCount: 2,
    tooltip: 'Primary: Chilled Dairy, Meat & Deli · Also fits: Fresh Produce, Beverages',
  },
  bakery_case: {
    displayKey: 'bakery_case',
    primaryLabel: 'Bakery',
    extraCount: 0,
    tooltip: 'Primary: Breakfast & Bakery',
  },
  freezer: {
    displayKey: 'freezer',
    primaryLabel: 'Frozen',
    extraCount: 0,
    tooltip: 'Strictly holds Frozen Foods & Frozen Shrimp',
  },
  secure_cabinet: {
    displayKey: 'secure_cabinet',
    primaryLabel: 'Secure',
    extraCount: 1,
    tooltip: 'Primary: Electronics & Luxury Goods · Also fits: Appliances',
  },
  storage: {
    displayKey: 'shelf',
    primaryLabel: 'Ambient',
    extraCount: 3,
    tooltip: 'Stores Ambient, Bakery, Beverages & Secure stock for Shelf, Bakery Case & Secure Cabinet',
  },
  chilled_storage: {
    displayKey: 'cooler',
    primaryLabel: 'Chilled',
    extraCount: 2,
    tooltip: 'Stores Chilled & Fresh stock (plus optional Beverages) for Cooler',
  },
  frozen_storage: {
    displayKey: 'freezer',
    primaryLabel: 'Frozen',
    extraCount: 0,
    tooltip: 'Strictly stores Frozen stock for Freezer Display',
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
  const extraCount = Math.max(0, (product.compatibleDisplayTypes?.length ?? 1) - 1);
  const isMulti = extraCount > 0;
  const secondaryList = product.compatibleDisplayTypes
    .filter((t) => t !== primary)
    .map((t) => FIXTURE_DISPLAY_CONFIG[t]?.short ?? t)
    .join(', ');

  return (
    <span
      title={`Intended for ${cfg.label}${isMulti ? ` · Also fits: ${secondaryList}` : ''}`}
      className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${cfg.tone} ${
        size === 'sm' ? 'text-[11px]' : 'text-xs'
      } ${className}`}
    >
      <DisplayTypeIcon type={primary} className={size === 'sm' ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      {showLabel && <span className="leading-none">{cfg.short}</span>}
      {isMulti && (
        <span
          className="font-mono-num text-[10px] text-[#64727D] leading-none"
          title={`Also fits ${secondaryList}`}
        >
          +{extraCount}
        </span>
      )}
    </span>
  );
};

interface FixtureBadgeProps {
  fixtureType: FixtureType;
  className?: string;
}

export const FixtureCompatibilityBadge: React.FC<FixtureBadgeProps> = ({
  fixtureType,
  className = '',
}) => {
  const meta = FIXTURE_COMPAT_META[fixtureType];
  if (!meta) return null;
  const cfg = FIXTURE_DISPLAY_CONFIG[meta.displayKey];

  return (
    <span
      title={meta.tooltip}
      className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${cfg.tone} ${className}`}
    >
      <DisplayTypeIcon type={meta.displayKey} className="w-3 h-3 shrink-0" />
      <span className="leading-none">{meta.primaryLabel}</span>
      {meta.extraCount > 0 && (
        <span className="font-mono-num text-[10px] text-[#64727D] leading-none">
          +{meta.extraCount}
        </span>
      )}
    </span>
  );
};
