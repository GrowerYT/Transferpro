import React from 'react';
import type { DisplayFixtureType, FixtureType } from '../game/types';

interface IconProps {
  className?: string;
}

/** Crisp editorial storefront emblem for Title Diorama & Brand header */
export const MarketEmblem: React.FC<IconProps> = ({ className = 'w-9 h-9' }) => (
  <svg
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="2" y="2" width="36" height="36" rx="8" fill="#183C34" />
    <rect x="4.5" y="4.5" width="31" height="31" rx="6" stroke="#C4963D" strokeOpacity="0.65" strokeWidth="1" />
    {/* Striped boutique awning silhouette */}
    <path d="M9 17.5L11.2 12H28.8L31 17.5" stroke="#FDFBF6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M9 17.5C9 19 10.2 20 11.75 20C13.3 20 14.5 19 14.5 17.5C14.5 19 15.7 20 17.25 20C18.8 20 20 19 20 17.5C20 19 21.2 20 22.75 20C24.3 20 25.5 19 25.5 17.5C25.5 19 26.7 20 28.25 20C29.8 20 31 19 31 17.5" stroke="#C4963D" strokeWidth="1.5" strokeLinecap="round" />
    {/* Doorway & flanking window bays */}
    <path d="M11 20.5V29H29V20.5" stroke="#FDFBF6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M17.5 29V23.5H22.5V29" stroke="#C4963D" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="8" y1="29" x2="32" y2="29" stroke="#FDFBF6" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

/** Single-stroke geometric vector icons replacing raw OS emojis for display compatibility */
export const DisplayTypeIcon: React.FC<{ type: DisplayFixtureType; className?: string }> = ({
  type,
  className = 'w-3.5 h-3.5',
}) => {
  switch (type) {
    case 'shelf':
      return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
          <rect x="2" y="2" width="12" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
          <line x1="2" y1="6.2" x2="14" y2="6.2" stroke="currentColor" strokeWidth="1.3" />
          <line x1="2" y1="10.2" x2="14" y2="10.2" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    case 'cooler':
      return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
          <line x1="8" y1="1.8" x2="8" y2="14.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          <line x1="2.4" y1="4.8" x2="13.6" y2="11.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          <line x1="13.6" y1="4.8" x2="2.4" y2="11.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          <circle cx="8" cy="8" r="1.4" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      );
    case 'freezer':
      return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
          <path d="M8 2L13 5V11L8 14L3 11V5L8 2Z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M3 5L8 8L13 5M8 8V14" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
        </svg>
      );
    case 'bakery_case':
      return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
          <path d="M2.5 11.5C2.5 8 4.8 5.2 8 5.2C11.2 5.2 13.5 8 13.5 11.5H2.5Z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
          <line x1="1.8" y1="13.2" x2="14.2" y2="13.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          <circle cx="8" cy="3.6" r="1" fill="currentColor" />
        </svg>
      );
    case 'secure_cabinet':
      return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
          <rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
          <path d="M5.2 7V5.2C5.2 3.65 6.45 2.4 8 2.4C9.55 2.4 10.8 3.65 10.8 5.2V7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          <circle cx="8" cy="10.4" r="1" fill="currentColor" />
        </svg>
      );
  }
};

/** Minimal bespoke architectural fixture mini-blueprint for Build Shop cards */
export const FixtureBlueprintGlyph: React.FC<{ type: FixtureType; className?: string }> = ({
  type,
  className = 'w-9 h-9',
}) => {
  switch (type) {
    case 'shelf':
    case 'storage':
    case 'chilled_storage':
    case 'frozen_storage':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <rect x="4" y="10" width="28" height="16" rx="2" stroke="currentColor" strokeWidth="1.4" />
          <line x1="13" y1="10" x2="13" y2="26" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
          <line x1="23" y1="10" x2="23" y2="26" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
          <line x1="4" y1="18" x2="32" y2="18" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
        </svg>
      );
    case 'cooler':
    case 'freezer':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <rect x="4" y="9" width="28" height="18" rx="2" stroke="currentColor" strokeWidth="1.4" />
          <line x1="4" y1="14" x2="32" y2="14" stroke="#C4963D" strokeWidth="1.2" />
          <line x1="11" y1="14" x2="11" y2="27" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
          <line x1="18" y1="14" x2="18" y2="27" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
          <line x1="25" y1="14" x2="25" y2="27" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
        </svg>
      );
    case 'bakery_case':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <path d="M5 24V15C5 12 8 10 18 10C28 10 31 12 31 15V24H5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          <line x1="5" y1="19" x2="31" y2="19" stroke="#C4963D" strokeWidth="1.15" />
          <circle cx="12" cy="21.5" r="1.4" stroke="currentColor" strokeWidth="1" />
          <circle cx="18" cy="21.5" r="1.4" stroke="currentColor" strokeWidth="1" />
          <circle cx="24" cy="21.5" r="1.4" stroke="currentColor" strokeWidth="1" />
        </svg>
      );
    case 'secure_cabinet':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <rect x="7" y="8" width="22" height="20" rx="2" stroke="currentColor" strokeWidth="1.4" />
          <rect x="10" y="11" width="16" height="14" rx="1" stroke="#C4963D" strokeWidth="1.1" />
          <circle cx="18" cy="18" r="2.2" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      );
    case 'checkout':
    case 'self_checkout':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <rect x="5" y="13" width="26" height="12" rx="2" stroke="currentColor" strokeWidth="1.4" />
          <rect x="9" y="9" width="7" height="4" rx="1" stroke="#C4963D" strokeWidth="1.2" />
          <line x1="20" y1="17" x2="27" y2="17" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="25.5" cy="21.5" r="1.5" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
    case 'stairs':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <rect x="6" y="7" width="24" height="22" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
          <line x1="6" y1="12.5" x2="30" y2="12.5" stroke="currentColor" strokeWidth="1.1" />
          <line x1="6" y1="18" x2="30" y2="18" stroke="currentColor" strokeWidth="1.1" />
          <line x1="6" y1="23.5" x2="30" y2="23.5" stroke="currentColor" strokeWidth="1.1" />
          <path d="M18 26V10M18 10L14.5 13.5M18 10L21.5 13.5" stroke="#C4963D" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'plant':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <circle cx="18" cy="18" r="9" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.45" />
          <path d="M18 18L18 10M18 18L24.5 13.5M18 18L24.5 22.5M18 18L18 26M18 18L11.5 22.5M18 18L11.5 13.5" stroke="#1E6B52" strokeWidth="1.35" strokeLinecap="round" />
          <circle cx="18" cy="18" r="2.8" fill="#C4963D" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      );
  }
};

/** Bespoke minimal SVG empty-state line art */
export const EmptyStateArt: React.FC<{ variant: 'cart' | 'warehouse' | 'reviews'; className?: string }> = ({
  variant,
  className = 'w-14 h-12',
}) => {
  if (variant === 'cart') {
    return (
      <svg viewBox="0 0 56 44" fill="none" className={className} aria-hidden="true">
        <path d="M10 12H16L21 29H42L46 16H18" stroke="#64727D" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="23" cy="35" r="2.5" stroke="#C4963D" strokeWidth="1.4" />
        <circle cx="39" cy="35" r="2.5" stroke="#C4963D" strokeWidth="1.4" />
        <line x1="25" y1="22" x2="38" y2="22" stroke="#64727D" strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="3 3" />
      </svg>
    );
  }
  if (variant === 'warehouse') {
    return (
      <svg viewBox="0 0 56 44" fill="none" className={className} aria-hidden="true">
        <rect x="8" y="8" width="40" height="28" rx="3" stroke="#64727D" strokeWidth="1.4" />
        <line x1="8" y1="18" x2="48" y2="18" stroke="#64727D" strokeOpacity="0.5" strokeWidth="1.2" />
        <line x1="8" y1="27" x2="48" y2="27" stroke="#64727D" strokeOpacity="0.5" strokeWidth="1.2" />
        <rect x="14" y="20.5" width="9" height="4.5" rx="1" stroke="#C4963D" strokeWidth="1.2" strokeDasharray="2 2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 56 44" fill="none" className={className} aria-hidden="true">
      <rect x="9" y="7" width="38" height="24" rx="3" stroke="#64727D" strokeWidth="1.4" />
      <path d="M18 31L14 37L24 31" stroke="#64727D" strokeWidth="1.4" strokeLinejoin="round" />
      <line x1="16" y1="15" x2="34" y2="15" stroke="#C4963D" strokeWidth="1.35" strokeLinecap="round" />
      <line x1="16" y1="22" x2="40" y2="22" stroke="#64727D" strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
};
