import React from 'react';
import {
  Apple,
  Baby,
  Beef,
  Candy,
  Croissant,
  CupSoda,
  Dumbbell,
  Gamepad2,
  Gem,
  HeartPulse,
  Lamp,
  Laptop,
  Milk,
  PawPrint,
  Shirt,
  Snowflake,
  Sparkles,
  Tv,
  UtensilsCrossed,
  Wheat,
} from 'lucide-react';
import type { CategoryId, PackagingArchetypeId } from '../game/types';

interface CategoryVisualIconProps {
  categoryId: CategoryId;
  accentHex: string;
  className?: string;
}

export const CategoryVisualIcon: React.FC<CategoryVisualIconProps> = ({
  categoryId,
  accentHex,
  className = 'w-7 h-7',
}) => {
  const props = { className, style: { color: accentHex }, strokeWidth: 2 };
  switch (categoryId) {
    case 'CAT-01':
      return <Candy {...props} />;
    case 'CAT-02':
      return <CupSoda {...props} />;
    case 'CAT-03':
      return <Snowflake {...props} />;
    case 'CAT-04':
      return <Apple {...props} />;
    case 'CAT-05':
      return <Croissant {...props} />;
    case 'CAT-06':
      return <Milk {...props} />;
    case 'CAT-07':
      return <Wheat {...props} />;
    case 'CAT-08':
      return <Sparkles {...props} />;
    case 'CAT-09':
      return <Laptop {...props} />;
    case 'CAT-10':
      return <Beef {...props} />;
    case 'CAT-11':
      return <UtensilsCrossed {...props} />;
    case 'CAT-12':
      return <HeartPulse {...props} />;
    case 'CAT-13':
      return <PawPrint {...props} />;
    case 'CAT-14':
      return <Baby {...props} />;
    case 'CAT-15':
      return <Shirt {...props} />;
    case 'CAT-16':
      return <Gamepad2 {...props} />;
    case 'CAT-17':
      return <Dumbbell {...props} />;
    case 'CAT-18':
      return <Lamp {...props} />;
    case 'CAT-19':
      return <Tv {...props} />;
    case 'CAT-20':
      return <Gem {...props} />;
  }
};

interface ProductVisualIconProps {
  archetypeId: PackagingArchetypeId;
  accentHex: string;
  secondaryHex: string;
  size?: number;
}

/**
 * Custom crisp vector illustration for each of the 14 packaging archetypes so
 * players can visually identify products immediately without descriptive paragraphs.
 */
export const ProductVisualIcon: React.FC<ProductVisualIconProps> = ({
  archetypeId,
  accentHex,
  secondaryHex,
  size = 52,
}) => {
  const stroke = '#1e293b';

  const renderShape = () => {
    switch (archetypeId) {
      case 1: // snack_pouch
        return (
          <>
            <path
              d="M16 11 L48 11 L46 53 L18 53 Z"
              fill={secondaryHex}
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <rect x="15" y="9" width="34" height="5" rx="1.5" fill={accentHex} stroke={stroke} strokeWidth="2" />
            <rect x="17" y="48" width="30" height="5" rx="1.5" fill={accentHex} stroke={stroke} strokeWidth="2" />
            <circle cx="32" cy="30" r="8" fill={accentHex} opacity="0.9" />
            <rect x="24" y="39" width="16" height="4" rx="2" fill={stroke} opacity="0.25" />
          </>
        );
      case 2: // tall_bottle
        return (
          <>
            <rect x="27" y="7" width="10" height="6" rx="1.5" fill={accentHex} stroke={stroke} strokeWidth="2" />
            <path
              d="M27 13 L37 13 L42 23 L42 54 L22 54 L22 23 Z"
              fill={secondaryHex}
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <rect x="23" y="29" width="18" height="14" fill={accentHex} stroke={stroke} strokeWidth="1.5" />
            <line x1="26" y1="36" x2="38" y2="36" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
          </>
        );
      case 3: // can_pack
        return (
          <>
            <rect x="14" y="18" width="16" height="34" rx="3" fill={accentHex} stroke={stroke} strokeWidth="2.5" />
            <rect x="34" y="18" width="16" height="34" rx="3" fill={accentHex} stroke={stroke} strokeWidth="2.5" />
            <rect x="15" y="16" width="14" height="4" rx="1" fill="#e2e8f0" stroke={stroke} strokeWidth="1.8" />
            <rect x="35" y="16" width="14" height="4" rx="1" fill="#e2e8f0" stroke={stroke} strokeWidth="1.8" />
            <rect x="16" y="28" width="12" height="10" fill={secondaryHex} />
            <rect x="36" y="28" width="12" height="10" fill={secondaryHex} />
          </>
        );
      case 4: // dry_box
        return (
          <>
            <rect x="17" y="10" width="30" height="44" rx="2.5" fill={secondaryHex} stroke={stroke} strokeWidth="2.5" />
            <rect x="17" y="10" width="30" height="11" rx="1.5" fill={accentHex} stroke={stroke} strokeWidth="2" />
            <rect x="22" y="26" width="20" height="18" rx="2" fill="#ffffff" stroke={stroke} strokeWidth="1.5" />
            <circle cx="32" cy="35" r="5" fill={accentHex} />
          </>
        );
      case 5: // bakery_loaf
        return (
          <>
            <rect x="12" y="42" width="40" height="9" rx="2" fill="#d4a373" stroke={stroke} strokeWidth="2.2" />
            <path
              d="M14 42 C14 22 50 22 50 42 Z"
              fill={accentHex}
              stroke={stroke}
              strokeWidth="2.5"
            />
            <line x1="23" y1="28" x2="27" y2="35" stroke={secondaryHex} strokeWidth="2.5" strokeLinecap="round" />
            <line x1="31" y1="26" x2="35" y2="33" stroke={secondaryHex} strokeWidth="2.5" strokeLinecap="round" />
            <line x1="39" y1="28" x2="43" y2="35" stroke={secondaryHex} strokeWidth="2.5" strokeLinecap="round" />
          </>
        );
      case 6: // produce_crate
        return (
          <>
            <circle cx="24" cy="28" r="9" fill={accentHex} stroke={stroke} strokeWidth="2.2" />
            <circle cx="39" cy="27" r="9" fill={accentHex} stroke={stroke} strokeWidth="2.2" />
            <circle cx="32" cy="22" r="8" fill={secondaryHex} stroke={stroke} strokeWidth="2.2" />
            <rect x="12" y="34" width="40" height="18" rx="2" fill="#c2935b" stroke={stroke} strokeWidth="2.5" />
            <line x1="12" y1="43" x2="52" y2="43" stroke={stroke} strokeWidth="2" />
          </>
        );
      case 7: // dairy_carton
        return (
          <>
            <path
              d="M21 20 L32 10 L43 20 L43 53 L21 53 Z"
              fill={secondaryHex}
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <line x1="21" y1="21" x2="43" y2="21" stroke={stroke} strokeWidth="2" />
            <rect x="22" y="30" width="20" height="14" fill={accentHex} />
            <circle cx="32" cy="37" r="4" fill="#ffffff" />
          </>
        );
      case 8: // meat_tray
        return (
          <>
            <rect x="11" y="25" width="42" height="24" rx="4" fill="#f8fafc" stroke={stroke} strokeWidth="2.5" />
            <rect x="16" y="29" width="32" height="16" rx="5" fill={accentHex} stroke={stroke} strokeWidth="1.8" />
            <path d="M22 36 Q32 32 42 38" stroke="#fecdd3" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </>
        );
      case 9: // deli_clamshell
        return (
          <>
            <path d="M14 29 L19 18 L45 18 L50 29 Z" fill="#e0f2fe" stroke={stroke} strokeWidth="2.2" />
            <rect x="13" y="29" width="38" height="20" rx="3" fill="#1e293b" stroke={stroke} strokeWidth="2.5" />
            <rect x="18" y="32" width="28" height="11" rx="2" fill={accentHex} />
            <rect x="21" y="34" width="22" height="4" rx="1" fill={secondaryHex} />
          </>
        );
      case 10: // frozen_tub
        return (
          <>
            <path d="M17 21 L47 21 L44 52 L20 52 Z" fill={secondaryHex} stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" />
            <rect x="15" y="15" width="34" height="7" rx="2.5" fill="#38bdf8" stroke={stroke} strokeWidth="2.2" />
            <rect x="19" y="30" width="26" height="13" fill={accentHex} />
            <path d="M32 32 L32 41 M28 36.5 L36 36.5" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case 11: // care_bottle
        return (
          <>
            <path d="M28 11 L39 11 L39 15 L33 15 L33 19" stroke={stroke} strokeWidth="2.5" fill="none" strokeLinecap="round" />
            <rect x="20" y="19" width="24" height="34" rx="4" fill={secondaryHex} stroke={stroke} strokeWidth="2.5" />
            <rect x="23" y="27" width="18" height="17" rx="2" fill={accentHex} />
          </>
        );
      case 12: // pet_bag
        return (
          <>
            <path d="M17 14 L47 14 L49 53 L15 53 Z" fill={secondaryHex} stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" />
            <rect x="16" y="10" width="32" height="5" rx="1.5" fill="#c2935b" stroke={stroke} strokeWidth="2" />
            <circle cx="32" cy="34" r="7" fill={accentHex} />
            <circle cx="26" cy="25" r="2.2" fill={accentHex} />
            <circle cx="32" cy="23" r="2.2" fill={accentHex} />
            <circle cx="38" cy="25" r="2.2" fill={accentHex} />
          </>
        );
      case 14: // luxury_case
        return (
          <>
            <rect x="13" y="23" width="38" height="27" rx="3" fill="#1e293b" stroke={stroke} strokeWidth="2.5" />
            <rect x="12" y="18" width="40" height="8" rx="2" fill={accentHex} stroke={stroke} strokeWidth="2.2" />
            <rect x="28" y="24" width="8" height="7" rx="1" fill="#eab308" stroke={stroke} strokeWidth="1.5" />
            <polygon points="32,33 37,39 32,45 27,39" fill={secondaryHex} />
          </>
        );
      case 13:
      default: // retail_box
        return (
          <>
            <rect x="13" y="14" width="38" height="38" rx="3" fill={secondaryHex} stroke={stroke} strokeWidth="2.5" />
            <rect x="13" y="14" width="38" height="10" rx="2" fill={accentHex} stroke={stroke} strokeWidth="2" />
            <rect x="19" y="28" width="26" height="16" rx="2" fill="#334155" stroke={stroke} strokeWidth="1.8" />
            <circle cx="32" cy="36" r="5" fill={accentHex} opacity="0.85" />
          </>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {renderShape()}
    </svg>
  );
};
