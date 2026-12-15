import { toCents } from './rng';
import type {
  CategoryDef,
  CategoryId,
  DisplayFixtureType,
  PackagingArchetypeId,
  ProductDef,
  ProductId,
  StorageClass,
  StorageRackType,
  SupplierDef,
  SupplierId,
} from './types';

export const SUPPLIERS: Record<SupplierId, SupplierDef> = {
  'SUP-01': {
    id: 'SUP-01',
    name: 'General Wholesale',
    shortName: 'General',
    baseLeadMinutes: 35,
    extraCaseMinutes: 4,
    description: 'Confectionery, beverages, dry pantry, household, personal care, pet and baby essentials.',
  },
  'SUP-02': {
    id: 'SUP-02',
    name: 'Fresh Market',
    shortName: 'Fresh',
    baseLeadMinutes: 25,
    extraCaseMinutes: 4,
    description: 'Daily produce, fresh bakery, chilled meat & seafood, and ready-to-eat deli lines.',
  },
  'SUP-03': {
    id: 'SUP-03',
    name: 'Cold Chain',
    shortName: 'Cold Chain',
    baseLeadMinutes: 30,
    extraCaseMinutes: 4,
    description: 'Frozen foods, chilled dairy, and deep-frozen seafood shipments.',
  },
  'SUP-04': {
    id: 'SUP-04',
    name: 'Specialty Distributor',
    shortName: 'Specialty',
    baseLeadMinutes: 55,
    extraCaseMinutes: 4,
    description: 'Electronics, apparel, toys, sporting gear, homeware, appliances, and luxury goods.',
  },
};

export const SUPPLIER_LIST: SupplierDef[] = Object.values(SUPPLIERS);

export const CATEGORIES: Record<CategoryId, CategoryDef> = {
  'CAT-01': { id: 'CAT-01', name: 'Sweets & Snacks', shortName: 'Snacks', defaultSupplierId: 'SUP-01', accentHex: '#d97706' },
  'CAT-02': { id: 'CAT-02', name: 'Non-alcoholic Beverages', shortName: 'Beverages', defaultSupplierId: 'SUP-01', accentHex: '#0284c7' },
  'CAT-03': { id: 'CAT-03', name: 'Frozen Foods', shortName: 'Frozen', defaultSupplierId: 'SUP-03', accentHex: '#0ea5e9' },
  'CAT-04': { id: 'CAT-04', name: 'Fresh Vegetables & Fruit', shortName: 'Produce', defaultSupplierId: 'SUP-02', accentHex: '#15803d' },
  'CAT-05': { id: 'CAT-05', name: 'Breakfast & Bakery', shortName: 'Bakery', defaultSupplierId: 'SUP-02', accentHex: '#b45309' },
  'CAT-06': { id: 'CAT-06', name: 'Dairy Products', shortName: 'Dairy', defaultSupplierId: 'SUP-03', accentHex: '#2563eb' },
  'CAT-07': { id: 'CAT-07', name: 'Pantry & Dry Goods', shortName: 'Pantry', defaultSupplierId: 'SUP-01', accentHex: '#a16207' },
  'CAT-08': { id: 'CAT-08', name: 'Household & Cleaning Supplies', shortName: 'Household', defaultSupplierId: 'SUP-01', accentHex: '#0f766e' },
  'CAT-09': { id: 'CAT-09', name: 'Electronics & Tech Accessories', shortName: 'Electronics', defaultSupplierId: 'SUP-04', accentHex: '#334155' },
  'CAT-10': { id: 'CAT-10', name: 'Meat & Seafood', shortName: 'Meat & Fish', defaultSupplierId: 'SUP-02', accentHex: '#be123c' },
  'CAT-11': { id: 'CAT-11', name: 'Ready Meals & Deli', shortName: 'Deli', defaultSupplierId: 'SUP-02', accentHex: '#c2410c' },
  'CAT-12': { id: 'CAT-12', name: 'Health & Personal Care', shortName: 'Personal Care', defaultSupplierId: 'SUP-01', accentHex: '#0d9488' },
  'CAT-13': { id: 'CAT-13', name: 'Pet Supplies', shortName: 'Pet', defaultSupplierId: 'SUP-01', accentHex: '#7c2d12' },
  'CAT-14': { id: 'CAT-14', name: 'Baby & Childcare', shortName: 'Baby', defaultSupplierId: 'SUP-01', accentHex: '#db2777' },
  'CAT-15': { id: 'CAT-15', name: 'Clothing & Accessories', shortName: 'Clothing', defaultSupplierId: 'SUP-04', accentHex: '#4f46e5' },
  'CAT-16': { id: 'CAT-16', name: 'Toys & Games', shortName: 'Toys', defaultSupplierId: 'SUP-04', accentHex: '#e11d48' },
  'CAT-17': { id: 'CAT-17', name: 'Sports & Outdoor Equipment', shortName: 'Sports', defaultSupplierId: 'SUP-04', accentHex: '#166534' },
  'CAT-18': { id: 'CAT-18', name: 'Home & Kitchen Goods', shortName: 'Homeware', defaultSupplierId: 'SUP-04', accentHex: '#7c3aed' },
  'CAT-19': { id: 'CAT-19', name: 'Appliances & Smart Home Equipment', shortName: 'Appliances', defaultSupplierId: 'SUP-04', accentHex: '#1e293b' },
  'CAT-20': { id: 'CAT-20', name: 'Premium & Luxury Goods', shortName: 'Luxury', defaultSupplierId: 'SUP-04', accentHex: '#92400e' },
};

export const CATEGORY_LIST: CategoryDef[] = Object.values(CATEGORIES);

type RawSkuTuple = [
  cat: CategoryId,
  id: ProductId,
  name: string,
  wholesale: number,
  retail: number,
  demand: number,
  storageClass: StorageClass,
  caseSize: number,
  archetypeOverride?: PackagingArchetypeId,
  supplierOverride?: SupplierId
];

const RAW_SKUS: RawSkuTuple[] = [
  // CAT-01 Sweets & Snacks (10)
  ['CAT-01', 'PROD-01-01', 'Milk Chocolate Bar', 3.00, 5.70, 1.48, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-02', 'Dark Chocolate Bar', 3.18, 6.04, 1.12, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-03', 'Chocolate Wafer', 3.37, 6.40, 1.02, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-04', 'Gummy Candies', 3.55, 6.74, 0.92, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-05', 'Hard Candy', 3.73, 7.09, 0.82, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-06', 'Potato Crisps', 3.92, 7.45, 1.18, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-07', 'Tortilla Chips', 4.10, 7.79, 0.98, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-08', 'Salted Peanuts', 3.51, 6.67, 0.88, 'ambient', 10, 1],
  ['CAT-01', 'PROD-01-09', 'Biscuits', 4.47, 8.49, 0.76, 'ambient', 10, 4],
  ['CAT-01', 'PROD-01-10', 'Premium Chocolate Assortment', 6.74, 12.00, 0.68, 'ambient', 10, 4],

  // CAT-02 Non-alcoholic Beverages (12)
  ['CAT-02', 'PROD-02-01', 'Bottled Still Water', 3.28, 6.23, 1.10, 'ambient_cool', 10, 2],
  ['CAT-02', 'PROD-02-02', 'Sparkling Water', 3.44, 6.54, 1.00, 'ambient_cool', 10, 2],
  ['CAT-02', 'PROD-02-03', 'Cola', 4.40, 8.36, 1.18, 'ambient_cool', 10, 3],
  ['CAT-02', 'PROD-02-04', 'Lemon-Lime Soda', 4.60, 8.74, 0.98, 'ambient_cool', 10, 3],
  ['CAT-02', 'PROD-02-05', 'Orange Soda', 4.80, 9.12, 0.88, 'ambient_cool', 10, 3],
  ['CAT-02', 'PROD-02-06', 'Apple Juice', 5.00, 9.50, 0.76, 'ambient_cool', 10, 2],
  ['CAT-02', 'PROD-02-07', 'Orange Juice', 5.20, 9.88, 0.68, 'ambient_cool', 10, 2],
  ['CAT-02', 'PROD-02-08', 'Iced Tea', 5.40, 10.26, 1.08, 'ambient_cool', 10, 2],
  ['CAT-02', 'PROD-02-09', 'Energy Drink', 5.60, 10.64, 0.94, 'ambient_cool', 10, 3],
  ['CAT-02', 'PROD-02-10', 'Sports Drink', 5.80, 11.02, 0.86, 'ambient_cool', 10, 2],
  ['CAT-02', 'PROD-02-11', 'Flavoured Mineral Water', 4.92, 9.35, 0.90, 'ambient_cool', 10, 2],
  ['CAT-02', 'PROD-02-12', 'Premium Cold-Pressed Juice', 8.99, 16.00, 1.30, 'ambient_cool', 10, 2],

  // CAT-03 Frozen Foods (7)
  ['CAT-03', 'PROD-03-01', 'Frozen Peas', 5.00, 9.50, 0.98, 'frozen', 10, 10],
  ['CAT-03', 'PROD-03-02', 'Frozen Mixed Vegetables', 5.46, 10.37, 0.88, 'frozen', 10, 10],
  ['CAT-03', 'PROD-03-03', 'Frozen French Fries', 5.92, 11.25, 0.76, 'frozen', 10, 10],
  ['CAT-03', 'PROD-03-04', 'Frozen Chicken Nuggets', 6.38, 12.12, 0.68, 'frozen', 10, 10],
  ['CAT-03', 'PROD-03-05', 'Frozen Pizza', 6.83, 12.98, 1.08, 'frozen', 10, 10],
  ['CAT-03', 'PROD-03-06', 'Ice Cream Tub', 7.29, 13.85, 0.94, 'frozen', 10, 10],
  ['CAT-03', 'PROD-03-07', 'Premium Ice Cream Selection', 11.24, 20.01, 0.86, 'frozen', 10, 10],

  // CAT-04 Fresh Vegetables & Fruit (14)
  ['CAT-04', 'PROD-04-01', 'Apples', 3.28, 6.23, 0.68, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-02', 'Bananas', 3.42, 6.50, 1.08, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-03', 'Oranges', 4.34, 8.25, 0.94, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-04', 'Pears', 4.51, 8.57, 0.86, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-05', 'Strawberries', 4.68, 8.89, 0.72, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-06', 'Grapes', 4.85, 9.21, 1.30, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-07', 'Watermelon', 4.11, 7.81, 1.30, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-08', 'Tomatoes', 5.18, 9.84, 1.02, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-09', 'Cucumbers', 5.35, 10.16, 0.92, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-10', 'Carrots', 4.53, 8.61, 0.82, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-11', 'Potatoes', 4.67, 8.87, 1.36, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-12', 'Onions', 4.81, 9.14, 0.98, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-13', 'Bell Peppers', 6.03, 11.46, 0.88, 'fresh', 10, 6],
  ['CAT-04', 'PROD-04-14', 'Organic Avocados', 8.99, 17.08, 0.76, 'fresh', 10, 6],

  // CAT-05 Breakfast & Bakery (8)
  ['CAT-05', 'PROD-05-01', 'White Bread', 5.00, 9.50, 1.04, 'bakery', 10, 5],
  ['CAT-05', 'PROD-05-02', 'Wholegrain Bread', 5.39, 10.24, 0.90, 'bakery', 10, 5],
  ['CAT-05', 'PROD-05-03', 'Croissants', 5.79, 11.00, 1.30, 'bakery', 10, 5],
  ['CAT-05', 'PROD-05-04', 'Muffins', 6.18, 11.74, 1.12, 'bakery', 10, 5],
  ['CAT-05', 'PROD-05-05', 'Donuts', 6.57, 12.48, 1.02, 'bakery', 10, 5],
  ['CAT-05', 'PROD-05-06', 'Breakfast Cereal', 6.96, 13.22, 0.92, 'bakery', 10, 4],
  ['CAT-05', 'PROD-05-07', 'Oatmeal', 7.36, 13.98, 0.82, 'bakery', 10, 4],
  ['CAT-05', 'PROD-05-08', 'Premium Artisan Pastries', 11.24, 20.01, 1.18, 'bakery', 10, 5],

  // CAT-06 Dairy Products (7)
  ['CAT-06', 'PROD-06-01', 'Whole Milk', 5.00, 9.50, 1.30, 'chilled', 10, 7],
  ['CAT-06', 'PROD-06-02', 'Low-Fat Milk', 5.46, 10.37, 1.20, 'chilled', 10, 7],
  ['CAT-06', 'PROD-06-03', 'Butter', 5.92, 11.25, 0.92, 'chilled', 10, 7],
  ['CAT-06', 'PROD-06-04', 'Cheddar Cheese', 6.38, 12.12, 0.82, 'chilled', 10, 7],
  ['CAT-06', 'PROD-06-05', 'Mozzarella Cheese', 6.83, 12.98, 1.18, 'chilled', 10, 7],
  ['CAT-06', 'PROD-06-06', 'Natural Yoghurt', 7.29, 13.85, 0.98, 'chilled', 10, 7],
  ['CAT-06', 'PROD-06-07', 'Premium Aged Cheese', 11.24, 20.01, 0.88, 'chilled', 10, 7],

  // CAT-07 Pantry & Dry Goods (9)
  ['CAT-07', 'PROD-07-01', 'White Rice', 2.46, 4.67, 1.00, 'ambient', 10, 4],
  ['CAT-07', 'PROD-07-02', 'Pasta', 3.21, 6.10, 1.18, 'ambient', 10, 4],
  ['CAT-07', 'PROD-07-03', 'Wheat Flour', 2.80, 5.32, 0.98, 'ambient', 10, 4],
  ['CAT-07', 'PROD-07-04', 'Granulated Sugar', 2.97, 5.64, 0.88, 'ambient', 10, 4],
  ['CAT-07', 'PROD-07-05', 'Cooking Salt', 3.14, 5.97, 0.76, 'ambient', 10, 4],
  ['CAT-07', 'PROD-07-06', 'Canned Tomatoes', 4.03, 7.66, 0.68, 'ambient', 10, 3],
  ['CAT-07', 'PROD-07-07', 'Canned Beans', 4.24, 8.06, 1.08, 'ambient', 10, 3],
  ['CAT-07', 'PROD-07-08', 'Olive Oil', 4.44, 8.44, 0.94, 'ambient', 10, 2],
  ['CAT-07', 'PROD-07-09', 'Premium Extra Virgin Olive Oil', 6.74, 12.00, 0.86, 'ambient', 10, 2],

  // CAT-08 Household & Cleaning Supplies (9)
  ['CAT-08', 'PROD-08-01', 'Dishwashing Liquid', 5.00, 9.50, 0.88, 'ambient', 10, 11],
  ['CAT-08', 'PROD-08-02', 'Laundry Detergent', 5.34, 10.15, 0.76, 'ambient', 10, 11],
  ['CAT-08', 'PROD-08-03', 'Fabric Softener', 5.69, 10.81, 0.68, 'ambient', 10, 11],
  ['CAT-08', 'PROD-08-04', 'All-Purpose Cleaner', 6.03, 11.46, 1.08, 'ambient', 10, 11],
  ['CAT-08', 'PROD-08-05', 'Glass Cleaner', 6.38, 12.12, 0.94, 'ambient', 10, 11],
  ['CAT-08', 'PROD-08-06', 'Floor Cleaner', 6.72, 12.77, 0.86, 'ambient', 10, 11],
  ['CAT-08', 'PROD-08-07', 'Paper Towels', 7.06, 13.41, 0.72, 'ambient', 10, 4],
  ['CAT-08', 'PROD-08-08', 'Toilet Paper', 6.07, 11.53, 1.48, 'ambient', 10, 4],
  ['CAT-08', 'PROD-08-09', 'Premium Cleaning Kit', 11.24, 20.01, 1.12, 'ambient', 10, 13],

  // CAT-09 Electronics & Tech Accessories (7)
  ['CAT-09', 'PROD-09-01', 'USB Charging Cable', 20.00, 35.60, 1.08, 'secure', 8, 13],
  ['CAT-09', 'PROD-09-02', 'Wall Charger', 21.83, 38.86, 0.94, 'secure', 8, 13],
  ['CAT-09', 'PROD-09-03', 'Wired Earphones', 23.67, 42.13, 0.86, 'secure', 8, 13],
  ['CAT-09', 'PROD-09-04', 'Wireless Earbuds', 25.50, 45.39, 0.72, 'secure', 8, 13],
  ['CAT-09', 'PROD-09-05', 'Bluetooth Speaker', 27.33, 48.65, 1.30, 'secure', 8, 13],
  ['CAT-09', 'PROD-09-06', 'Computer Keyboard', 29.17, 51.92, 1.12, 'secure', 8, 13],
  ['CAT-09', 'PROD-09-07', 'Wireless Gaming Headset', 31.00, 50.22, 1.02, 'secure', 8, 13],

  // CAT-10 Meat & Seafood (12) — PROD-10-10 Frozen Shrimp uses Frozen storage & SUP-03
  ['CAT-10', 'PROD-10-01', 'Chicken Breast', 6.00, 10.92, 0.72, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-02', 'Chicken Drumsticks', 6.30, 11.47, 1.30, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-03', 'Ground Beef', 6.60, 12.01, 1.12, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-04', 'Beef Steak', 10.00, 18.20, 1.02, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-05', 'Pork Chops', 7.20, 13.10, 0.92, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-06', 'Pork Sausages', 7.50, 13.65, 0.82, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-07', 'Smoked Ham', 7.80, 14.20, 1.18, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-08', 'Bacon', 8.10, 14.74, 0.98, 'chilled', 10, 8],
  ['CAT-10', 'PROD-10-09', 'Fresh Salmon Fillet', 12.18, 22.17, 0.88, 'chilled', 8, 8],
  ['CAT-10', 'PROD-10-10', 'Frozen Shrimp', 8.70, 15.83, 0.76, 'frozen', 10, 10, 'SUP-03'],
  ['CAT-10', 'PROD-10-11', 'Fresh Tuna Steak', 13.05, 23.75, 0.68, 'chilled', 8, 8],
  ['CAT-10', 'PROD-10-12', 'Premium Seafood Selection', 13.48, 22.92, 1.08, 'chilled', 8, 8],

  // CAT-11 Ready Meals & Deli (6)
  ['CAT-11', 'PROD-11-01', 'Prepared Pasta Meal', 6.00, 10.92, 1.02, 'chilled', 10, 9],
  ['CAT-11', 'PROD-11-02', 'Chicken Sandwich', 6.66, 12.12, 0.92, 'chilled', 10, 9],
  ['CAT-11', 'PROD-11-03', 'Ham & Cheese Sandwich', 7.32, 13.32, 0.82, 'chilled', 10, 9],
  ['CAT-11', 'PROD-11-04', 'Prepared Caesar Salad', 7.98, 14.52, 1.18, 'chilled', 10, 9],
  ['CAT-11', 'PROD-11-05', 'Rotisserie Chicken', 8.64, 15.72, 0.98, 'chilled', 10, 9],
  ['CAT-11', 'PROD-11-06', 'Premium Deli Platter', 13.48, 22.92, 0.88, 'chilled', 8, 9],

  // CAT-12 Health & Personal Care (7)
  ['CAT-12', 'PROD-12-01', 'Toothpaste', 7.00, 12.74, 1.18, 'ambient', 10, 11],
  ['CAT-12', 'PROD-12-02', 'Toothbrush', 7.64, 13.90, 0.98, 'ambient', 10, 11],
  ['CAT-12', 'PROD-12-03', 'Shampoo', 8.28, 15.07, 0.88, 'ambient', 10, 11],
  ['CAT-12', 'PROD-12-04', 'Conditioner', 8.92, 16.23, 0.76, 'ambient', 10, 11],
  ['CAT-12', 'PROD-12-05', 'Body Wash', 9.57, 17.42, 0.68, 'ambient', 10, 11],
  ['CAT-12', 'PROD-12-06', 'Facial Moisturizer', 10.21, 18.58, 1.08, 'ambient', 10, 11],
  ['CAT-12', 'PROD-12-07', 'Premium Skincare Set', 15.73, 26.74, 0.94, 'ambient', 8, 13],

  // CAT-13 Pet Supplies (7)
  ['CAT-13', 'PROD-13-01', 'Dry Dog Food', 6.00, 10.92, 0.76, 'ambient', 10, 12],
  ['CAT-13', 'PROD-13-02', 'Wet Dog Food', 6.55, 11.92, 0.68, 'ambient', 10, 3],
  ['CAT-13', 'PROD-13-03', 'Dry Cat Food', 7.10, 12.92, 1.08, 'ambient', 10, 12],
  ['CAT-13', 'PROD-13-04', 'Wet Cat Food', 7.65, 13.92, 0.94, 'ambient', 10, 3],
  ['CAT-13', 'PROD-13-05', 'Pet Treats', 8.20, 14.92, 0.86, 'ambient', 10, 12],
  ['CAT-13', 'PROD-13-06', 'Cat Litter', 8.75, 15.93, 0.72, 'ambient', 10, 12],
  ['CAT-13', 'PROD-13-07', 'Premium Pet Bed', 13.48, 22.92, 1.30, 'ambient', 8, 13],

  // CAT-14 Baby & Childcare (6)
  ['CAT-14', 'PROD-14-01', 'Baby Diapers', 5.00, 9.10, 1.12, 'ambient', 10, 4],
  ['CAT-14', 'PROD-14-02', 'Baby Wipes', 4.55, 8.28, 0.86, 'ambient', 10, 11],
  ['CAT-14', 'PROD-14-03', 'Baby Formula', 6.10, 11.10, 0.72, 'ambient', 10, 11],
  ['CAT-14', 'PROD-14-04', 'Baby Food Jars', 6.65, 12.10, 1.30, 'ambient', 10, 11],
  ['CAT-14', 'PROD-14-05', 'Baby Shampoo', 7.20, 13.10, 1.12, 'ambient', 10, 11],
  ['CAT-14', 'PROD-14-06', 'Premium Baby Care Set', 11.24, 19.11, 1.02, 'ambient', 10, 13],

  // CAT-15 Clothing & Accessories (10)
  ['CAT-15', 'PROD-15-01', 'Basic T-Shirt', 8.00, 14.56, 1.30, 'ambient', 10, 13],
  ['CAT-15', 'PROD-15-02', 'Casual Jeans', 8.49, 15.45, 1.12, 'ambient', 10, 13],
  ['CAT-15', 'PROD-15-03', 'Sweatshirt', 8.98, 16.34, 1.02, 'ambient', 10, 13],
  ['CAT-15', 'PROD-15-04', 'Hoodie', 9.47, 17.24, 0.92, 'ambient', 10, 13],
  ['CAT-15', 'PROD-15-05', 'Casual Shorts', 9.96, 18.13, 0.82, 'ambient', 10, 13],
  ['CAT-15', 'PROD-15-06', 'Winter Jacket', 15.14, 27.55, 1.18, 'ambient', 8, 13],
  ['CAT-15', 'PROD-15-07', 'Sneakers', 15.85, 28.85, 0.98, 'ambient', 8, 13],
  ['CAT-15', 'PROD-15-08', 'Leather Belt', 11.42, 20.78, 0.88, 'ambient', 10, 13],
  ['CAT-15', 'PROD-15-09', 'Handbag', 11.91, 21.68, 0.76, 'ambient', 10, 13],
  ['CAT-15', 'PROD-15-10', 'Premium Leather Wallet', 17.98, 30.57, 0.68, 'ambient', 8, 14],

  // CAT-16 Toys & Games (9)
  ['CAT-16', 'PROD-16-01', 'Building Blocks', 7.00, 12.74, 0.92, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-02', 'Toy Car', 7.48, 13.61, 0.82, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-03', 'Plush Teddy Bear', 7.96, 14.49, 1.18, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-04', 'Doll', 8.44, 15.36, 0.98, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-05', 'Puzzle Set', 8.92, 16.23, 0.88, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-06', 'Board Game', 9.41, 17.13, 0.76, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-07', 'Remote-Controlled Car', 9.89, 18.00, 0.68, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-08', 'Collectible Figure', 10.37, 18.87, 1.08, 'ambient', 10, 13],
  ['CAT-16', 'PROD-16-09', 'Premium Construction Set', 15.73, 26.74, 0.94, 'ambient', 8, 13],

  // CAT-17 Sports & Outdoor Equipment (12)
  ['CAT-17', 'PROD-17-01', 'Football', 9.00, 16.02, 0.98, 'ambient', 10, 13],
  ['CAT-17', 'PROD-17-02', 'Basketball', 9.45, 16.82, 0.88, 'ambient', 10, 13],
  ['CAT-17', 'PROD-17-03', 'Tennis Racket', 9.90, 17.62, 0.76, 'ambient', 10, 13],
  ['CAT-17', 'PROD-17-04', 'Yoga Mat', 10.35, 18.42, 0.68, 'ambient', 10, 13],
  ['CAT-17', 'PROD-17-05', 'Dumbbell Set', 10.80, 19.22, 1.08, 'ambient', 10, 13],
  ['CAT-17', 'PROD-17-06', 'Resistance Band Set', 11.25, 20.02, 0.94, 'ambient', 10, 13],
  ['CAT-17', 'PROD-17-07', 'Camping Sleeping Bag', 16.96, 30.19, 0.86, 'ambient', 8, 13],
  ['CAT-17', 'PROD-17-08', 'Hiking Backpack', 17.62, 31.36, 0.72, 'ambient', 8, 13],
  ['CAT-17', 'PROD-17-09', 'Camping Tent', 18.27, 32.52, 1.30, 'ambient', 8, 13],
  ['CAT-17', 'PROD-17-10', 'Mountain Bike Helmet', 18.92, 33.68, 1.12, 'ambient', 8, 13],
  ['CAT-17', 'PROD-17-11', 'Exercise Bench', 19.57, 34.83, 1.02, 'ambient', 8, 13],
  ['CAT-17', 'PROD-17-12', 'Premium Fitness Equipment Set', 20.23, 33.58, 0.92, 'ambient', 8, 13],

  // CAT-18 Home & Kitchen Goods (10)
  ['CAT-18', 'PROD-18-01', 'Ceramic Dinner Plate Set', 11.00, 19.58, 0.68, 'ambient', 10, 13],
  ['CAT-18', 'PROD-18-02', 'Drinking Glass Set', 11.67, 20.77, 1.08, 'ambient', 10, 13],
  ['CAT-18', 'PROD-18-03', 'Stainless Steel Cutlery Set', 12.34, 21.97, 0.94, 'ambient', 8, 13],
  ['CAT-18', 'PROD-18-04', 'Cooking Pan', 13.02, 23.18, 0.86, 'ambient', 8, 13],
  ['CAT-18', 'PROD-18-05', 'Stainless Steel Pot Set', 13.69, 24.37, 0.72, 'ambient', 8, 13],
  ['CAT-18', 'PROD-18-06', 'Kitchen Knife Set', 14.36, 25.56, 1.30, 'ambient', 8, 13],
  ['CAT-18', 'PROD-18-07', 'Electric Kettle', 15.03, 26.75, 1.12, 'ambient', 8, 13],
  ['CAT-18', 'PROD-18-08', 'Coffee Maker', 22.77, 40.53, 1.02, 'ambient', 8, 13],
  ['CAT-18', 'PROD-18-09', 'Decorative Table Lamp', 16.38, 29.16, 0.92, 'ambient', 8, 13],
  ['CAT-18', 'PROD-18-10', 'Premium Dinnerware Collection', 24.72, 41.04, 0.82, 'ambient', 8, 13],

  // CAT-19 Appliances & Smart Home Equipment (9)
  ['CAT-19', 'PROD-19-01', 'Toaster', 22.00, 39.16, 0.86, 'ambient', 8, 13],
  ['CAT-19', 'PROD-19-02', 'Hand Blender', 23.51, 41.85, 0.72, 'ambient', 8, 13],
  ['CAT-19', 'PROD-19-03', 'Food Processor', 25.02, 44.54, 1.30, 'ambient', 8, 13],
  ['CAT-19', 'PROD-19-04', 'Microwave Oven', 38.48, 62.34, 1.12, 'ambient', 6, 13],
  ['CAT-19', 'PROD-19-05', 'Air Fryer', 40.67, 65.89, 1.02, 'ambient', 6, 13],
  ['CAT-19', 'PROD-19-06', 'Vacuum Cleaner', 42.87, 69.45, 0.92, 'ambient', 6, 13],
  ['CAT-19', 'PROD-19-07', 'Robot Vacuum Cleaner', 45.06, 73.00, 0.82, 'ambient', 6, 13],
  ['CAT-19', 'PROD-19-08', 'Smart Home Security Camera', 47.25, 76.55, 1.18, 'ambient', 6, 13],
  ['CAT-19', 'PROD-19-09', 'Premium Espresso Machine', 49.45, 74.18, 0.98, 'ambient', 6, 13],

  // CAT-20 Premium & Luxury Goods (8)
  ['CAT-20', 'PROD-20-01', 'Designer Sunglasses', 50.75, 76.12, 0.90, 'secure', 6, 14],
  ['CAT-20', 'PROD-20-02', 'Luxury Leather Handbag', 54.74, 82.11, 0.80, 'secure', 6, 14],
  ['CAT-20', 'PROD-20-03', 'Premium Mechanical Watch', 123.32, 184.98, 0.70, 'secure', 6, 14],
  ['CAT-20', 'PROD-20-04', 'Fine Jewelry Necklace', 131.70, 213.35, 0.60, 'secure', 6, 14],
  ['CAT-20', 'PROD-20-05', 'Gold Bracelet', 140.07, 226.91, 0.96, 'secure', 6, 14],
  ['CAT-20', 'PROD-20-06', 'Luxury Perfume Collection', 70.69, 106.03, 0.76, 'secure', 6, 14],
  ['CAT-20', 'PROD-20-07', 'Premium Leather Travel Luggage', 74.67, 112.00, 0.88, 'secure', 6, 14],
  ['CAT-20', 'PROD-20-08', 'Luxury Jewelry Gift Set', 165.19, 247.78, 0.54, 'secure', 6, 14],
];

function getCompatibleRacks(storageClass: StorageClass): StorageRackType[] {
  switch (storageClass) {
    case 'ambient':
    case 'bakery':
    case 'secure':
      return ['storage'];
    case 'ambient_cool':
      // Ambient-first priority so chilled racks stay free for strict chilled/fresh lines
      return ['storage', 'chilled_storage'];
    case 'fresh':
    case 'chilled':
      return ['chilled_storage'];
    case 'frozen':
      return ['frozen_storage'];
  }
}

function getCompatibleDisplays(
  cat: CategoryId,
  storageClass: StorageClass
): { list: DisplayFixtureType[]; primary: DisplayFixtureType; label: string } {
  if (storageClass === 'frozen') {
    return { list: ['freezer'], primary: 'freezer', label: 'Freezer Display' };
  }
  if (storageClass === 'chilled') {
    return { list: ['cooler'], primary: 'cooler', label: 'Refrigerated Cooler' };
  }
  if (storageClass === 'fresh') {
    return { list: ['cooler', 'shelf'], primary: 'cooler', label: 'Produce / Chilled Cooler' };
  }
  if (storageClass === 'ambient_cool') {
    return { list: ['cooler', 'shelf'], primary: 'cooler', label: 'Beverage Cooler / Shelf' };
  }
  if (storageClass === 'bakery') {
    return { list: ['bakery_case', 'shelf'], primary: 'bakery_case', label: 'Bakery Display' };
  }
  if (storageClass === 'secure') {
    if (cat === 'CAT-09') {
      // Allow CAT-09 on Gondola Shelf as well for clean v1 save compatibility
      return { list: ['secure_cabinet', 'shelf'], primary: 'secure_cabinet', label: 'Secure Cabinet / Electronics Shelf' };
    }
    return { list: ['secure_cabinet'], primary: 'secure_cabinet', label: 'Locked Secure Cabinet' };
  }
  if (cat === 'CAT-19') {
    return { list: ['shelf', 'secure_cabinet'], primary: 'shelf', label: 'Appliance Shelf / Secure Cabinet' };
  }
  return { list: ['shelf'], primary: 'shelf', label: 'Gondola Shelf' };
}

function getStorageClassLabel(storageClass: StorageClass): string {
  switch (storageClass) {
    case 'ambient':
      return 'Ambient / General';
    case 'ambient_cool':
      return 'Ambient / Cool Optional';
    case 'bakery':
      return 'Bakery / Ambient';
    case 'fresh':
      return 'Fresh';
    case 'chilled':
      return 'Chilled';
    case 'frozen':
      return 'Frozen';
    case 'secure':
      return 'Secure / General';
  }
}

function makeShortName(name: string): string {
  if (name.length <= 18) return name;
  return `${name.slice(0, 17).trimEnd()}…`;
}

function derivePalette(baseHex: string, index: number): { accentHex: string; secondaryHex: string } {
  const swatches = [
    '#fef3c7',
    '#e0f2fe',
    '#dcfce7',
    '#fce7f3',
    '#ede9fe',
    '#ffedd5',
    '#e2e8f0',
    '#ccfbf1',
  ];
  return {
    accentHex: baseHex,
    secondaryHex: swatches[index % swatches.length],
  };
}

export const PRODUCTS: Record<ProductId, ProductDef> = {};
export const PRODUCT_LIST: ProductDef[] = [];

RAW_SKUS.forEach((row, idx) => {
  const [cat, id, name, wholesale, retail, demand, storageClass, caseSize, arch, supOverride] = row;
  const catDef = CATEGORIES[cat];
  const supplierId = supOverride ?? catDef.defaultSupplierId;
  const wholesaleCostCents = toCents(wholesale);
  const defaultRetailPriceCents = toCents(retail);
  const disp = getCompatibleDisplays(cat, storageClass);
  const palette = derivePalette(catDef.accentHex, idx);
  const def: ProductDef = {
    id,
    categoryId: cat,
    name,
    shortName: makeShortName(name),
    supplierId,
    storageClass,
    storageClassLabel: getStorageClassLabel(storageClass),
    displayFamilyLabel: disp.label,
    compatibleRackTypes: getCompatibleRacks(storageClass),
    compatibleDisplayTypes: disp.list,
    primaryDisplayType: disp.primary,
    wholesaleCostCents,
    defaultRetailPriceCents,
    minPriceCents: wholesaleCostCents,
    maxPriceCents: defaultRetailPriceCents * 2,
    caseSize,
    demandMultiplier: demand,
    packagingArchetypeId: arch ?? 13,
    accentHex: palette.accentHex,
    secondaryHex: palette.secondaryHex,
  };
  PRODUCTS[id] = def;
  PRODUCT_LIST.push(def);
});

export function validateCatalogue(): void {
  if (CATEGORY_LIST.length !== 20) {
    throw new Error(`Catalogue integrity error: expected 20 categories, found ${CATEGORY_LIST.length}`);
  }
  if (PRODUCT_LIST.length !== 179) {
    throw new Error(`Catalogue integrity error: expected 179 products, found ${PRODUCT_LIST.length}`);
  }
  const seen = new Set<string>();
  for (const p of PRODUCT_LIST) {
    if (seen.has(p.id)) {
      throw new Error(`Duplicate product ID: ${p.id}`);
    }
    seen.add(p.id);
    if (!CATEGORIES[p.categoryId]) {
      throw new Error(`Unknown category ${p.categoryId} for ${p.id}`);
    }
    if (!SUPPLIERS[p.supplierId]) {
      throw new Error(`Unknown supplier ${p.supplierId} for ${p.id}`);
    }
    if (!(p.wholesaleCostCents > 0 && p.wholesaleCostCents < p.defaultRetailPriceCents)) {
      throw new Error(`Invalid wholesale/retail bounds for ${p.id}`);
    }
    if (p.caseSize < 1 || p.demandMultiplier <= 0) {
      throw new Error(`Invalid case size or demand multiplier for ${p.id}`);
    }
    if (p.packagingArchetypeId < 1 || p.packagingArchetypeId > 14) {
      throw new Error(`Invalid packaging archetype for ${p.id}`);
    }
    if (p.compatibleRackTypes.length < 1 || p.compatibleDisplayTypes.length < 1) {
      throw new Error(`Missing fixture/rack compatibility for ${p.id}`);
    }
    if (!p.compatibleDisplayTypes.includes(p.primaryDisplayType)) {
      throw new Error(`Primary display not in compatible displays for ${p.id}`);
    }
  }
  // Explicit Frozen Shrimp routing assertion
  const shrimp = PRODUCTS['PROD-10-10'];
  if (
    !shrimp ||
    shrimp.storageClass !== 'frozen' ||
    shrimp.supplierId !== 'SUP-03' ||
    shrimp.compatibleRackTypes.length !== 1 ||
    shrimp.compatibleRackTypes[0] !== 'frozen_storage' ||
    shrimp.compatibleDisplayTypes.length !== 1 ||
    shrimp.compatibleDisplayTypes[0] !== 'freezer'
  ) {
    throw new Error('Catalogue integrity error: PROD-10-10 Frozen Shrimp must route strictly to SUP-03 / frozen_storage / freezer');
  }
}

// Fail-fast startup integrity check
validateCatalogue();

export const LEGACY_V1_SKU_MAP: Record<string, ProductId> = {
  snacks: 'PROD-01-01',
  drinks: 'PROD-02-01',
  bakery: 'PROD-05-01',
  produce: 'PROD-04-01',
  homeware: 'PROD-18-01',
  electronics: 'PROD-09-01',
};
