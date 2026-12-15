# Retail Tycoon — Canonical Registries

## 1. Product Catalogue (`src/game/products.ts` / `src/game/catalog.ts`)
- **Products (`PRODUCT_LIST` / `PRODUCTS`)**: **179 SKUs** (`PROD-01-01` .. `PROD-20-08`), validated on module load by `validateCatalogue()`.
- **Categories (`CATEGORY_LIST` / `CATEGORIES`)**: **20 categories** (`CAT-01` .. `CAT-20`), each specifying `defaultSupplierId` and `accentHex`.
- **Legacy v1 Map (`LEGACY_V1_SKU_MAP`)**: Maps `snacks`, `drinks`, `bakery`, `produce`, `homeware`, `electronics` -> canonical `PROD-*` SKUs during `v1`->`v2` migration.

## 2. Suppliers (`SUPPLIER_LIST` / `SUPPLIERS`)
| ID | Supplier | Base Lead | Extra Case Lead |
| --- | --- | --- | --- |
| `SUP-01` | General Wholesale | 35m | +4m |
| `SUP-02` | Fresh Harvest | 25m | +4m |
| `SUP-03` | Cold Chain | 30m | +4m |
| `SUP-04` | Specialty Goods | 55m | +4m |

- Order statuses: `ordered` (<15%) -> `processing` (<40%) -> `dispatched` (<100%) -> `delivered`.
- `CAT-02` (Drinks/Beverages) prefers `['storage', 'chilled_storage']` (Ambient first, then Chilled).

## 3. Fixtures (`FIXTURES` / `FIXTURE_LIST`, 10 Types)
| Type | Name | Cost | Sell Refund | Size | Cap / Slots | Zone |
| --- | --- | --- | --- | --- | --- | --- |
| `shelf` | Gondola Shelf | $120 | $75 | 2x1 | 30 / 4 | `retail` |
| `cooler` | Beverage Cooler | $220 | $140 | 2x1 | 30 / 4 | `retail` |
| `bakery_case` | Bakery Display | $180 | $110 | 2x1 | 30 / 4 | `retail` |
| `freezer` | Freezer Display | $260 | $130 | 2x1 | 30 / 4 | `retail` |
| `secure_cabinet` | Secure Display Cabinet | $320 | $160 | 2x1 | 30 / 4 | `retail` |
| `checkout` | Checkout Lane | $260 | $160 | 2x1 | 0 / 0 | `retail` |
| `storage` | Ambient Storage Rack | $90 | $55 | 2x1 | 80 (ambient) | `storage` |
| `chilled_storage` | Chilled Storage Rack | $160 | $80 | 2x1 | 80 (chilled) | `storage` |
| `frozen_storage` | Frozen Storage Rack | $190 | $95 | 2x1 | 80 (frozen) | `storage` |
| `plant` | Potted Ficus | $55 | $35 | 1x1 | 0 / 0 (`+4` decor) | `any` |

- Foundations (`WALL_COST_CENTS = 2000` / `$20`, `DOOR_COST_CENTS = 9000` / `$90`).

## 4. Store Tiers (`STORE_TIERS`)
| Level | Name | Grid | Upgrade Cost | Daily Rent | Max Staff | Max Shoppers | Base Spawn Interval |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `1` | Corner Market | `10x10` | $0 | $45 | 3 | 8 | 22m |
| `2` | Neighborhood Grocer | `12x12` | $1,100 | $85 | 5 | 12 | 17m |
| `3` | Flagship Emporium | `14x14` | $2,400 | $140 | 8 | 16 | 13m |

## 5. Shopper Profiles (`SHOPPER_PROFILES`)
- `quick_stop` (weight 30, $25–$65, 1–2 SKUs, max qty 1, queue patience 35m)
- `regular` (weight 40, $45–$130, 1–3 SKUs, max qty 2, queue patience 55m)
- `budget` (weight 20, $25–$80, 1–3 SKUs, max qty 2, price sensitivity 1.25x, queue patience 65m)
- `premium` (weight 10, $120–$420, 1–3 SKUs, max qty 2, price sensitivity 0.75x, queue patience 40m)

## 6. Staff & Economy Constants
- `EMPLOYEE_ROSTER_NAMES` (8): Maya Lin, Devon Brooks, Sora Patel, Toby Vance, Elena Ruiz, Kofi Mensah, Hana Sato, Liam Byrne
- Roles: `idle | cashier | stocker | auto` | Hire: `$120` (`12000c`) | Daily wage: `$40` (`4000c`)
- Starting Cash: `$850` (`85000c`) | Recovery Grant: `+$350` (`35000c`) when `< $50` (`5000c`), unused today, and `getRefundableInTransitCents === 0`
- Operating Hours: `08:00` (`480m`) – `20:00` (`1200m`), last entry `19:30` (`1170m`)

## 7. Persistence Keys (`src/game/migration.ts`)
- `retail_tycoon_save_v2`
- `retail_tycoon_save_v1`
- `retail_tycoon_save_v1_backup`
- `retail_tycoon_save_v2_corrupt_backup`
- `retail_tycoon_settings_v2`
