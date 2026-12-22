/** Product categories and a best guess for new items, so the list groups sensibly. */

export const CATEGORIES = [
  "Produce", "Meat", "Seafood", "Dairy", "Bakery", "Deli", "Frozen",
  "Pantry", "Beverages", "Snacks", "Household", "Personal Care", "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

const KEYWORDS: Record<Exclude<Category, "Other">, string[]> = {
  Meat: [
    "beef", "chicken", "pork", "turkey", "bacon", "ham", "sausage", "steak", "lamb", "veal", "bison", "ribs",
    "roast", "wing", "drumstick", "thigh", "breast", "loin", "sirloin", "brisket", "chop", "tenderloin",
    "eye of round", "ground beef", "meatball", "hot dog", "wieners",
  ],
  Seafood: ["shrimp", "salmon", "fish", "tuna", "cod", "tilapia", "crab", "lobster", "scallop", "haddock", "mussels"],
  Dairy: [
    "milk", "butter", "cheese", "egg", "yogurt", "yoghurt", "cream", "sour cream", "cottage cheese", "cheddar",
    "mozzarella", "kefir", "margarine",
  ],
  Bakery: ["bread", "muffin", "bagel", "croissant", "bun", "loaf", "tortilla", "pita", "naan", "cake", "cookie", "donut", "wrap"],
  Deli: ["deli", "salami", "pepperoni", "prosciutto", "hummus"],
  Produce: [
    "apple", "banana", "orange", "tomato", "potato", "sweet potato", "onion", "lettuce", "spinach", "broccoli",
    "carrot", "pepper", "mushroom", "avocado", "grape", "strawberry", "strawberries", "blueberry", "blueberries",
    "raspberry", "raspberries", "lemon", "lime", "cucumber", "zucchini", "celery", "kale", "cabbage", "garlic",
    "ginger", "squash", "corn", "pear", "peach", "melon", "cantaloupe", "watermelon", "cauliflower", "asparagus",
  ],
  Frozen: ["frozen", "pizza", "ice cream", "waffles", "fries", "nuggets", "popsicle"],
  Pantry: [
    "pasta", "rice", "cereal", "soup", "beans", "sauce", "oil", "olive oil", "flour", "sugar", "honey", "jam",
    "peanut butter", "crackers", "oats", "oatmeal", "quinoa", "spice", "salt", "vinegar", "ketchup", "mustard",
    "mayo", "mayonnaise", "broth", "stock", "noodles", "canned",
  ],
  Beverages: [
    "juice", "pop", "soda", "water", "sparkling water", "coffee", "tea", "cola", "coca-cola", "pepsi", "coke",
    "sprite", "ginger ale", "beer", "wine", "kombucha", "lemonade", "gatorade", "drink",
  ],
  Snacks: ["chips", "popcorn", "pretzels", "granola", "chocolate", "candy", "nuts", "trail mix", "snack", "bars"],
  Household: [
    "toilet paper", "paper towel", "dish soap", "dishwasher", "laundry", "detergent", "bleach", "cleaner",
    "garbage bag", "trash bag", "foil", "plastic wrap", "napkins", "tissue", "batteries",
  ],
  "Personal Care": [
    "shampoo", "conditioner", "body wash", "deodorant", "toothpaste", "toothbrush", "razor", "lotion",
    "sunscreen", "soap", "floss", "mouthwash",
  ],
};

// Longest phrases first, so "peanut butter" wins over "butter" and "ice cream" over "cream".
const RULES = Object.entries(KEYWORDS)
  .flatMap(([category, words]) => words.map((w) => ({ category: category as Category, word: w })))
  .sort((a, b) => b.word.length - a.word.length)
  .map(({ category, word }) => ({
    category,
    re: new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?([^a-z]|$)`),
  }));

export function guessCategory(name: string): Category {
  const lower = name.toLowerCase();
  for (const r of RULES) if (r.re.test(lower)) return r.category;
  return "Other";
}

/** How a never-bought item is most likely priced: by weight at the meat counter and in produce. */
export function kindForCategory(c: string): "mass" | "count" {
  return ["Meat", "Seafood", "Produce", "Deli"].includes(c) ? "mass" : "count";
}

export function isCategory(s: string): s is Category {
  return (CATEGORIES as readonly string[]).includes(s);
}

/** Sort categories in store-walk order, Other last. */
export function categoryOrder(c: string): number {
  const i = (CATEGORIES as readonly string[]).indexOf(c);
  return i === -1 ? CATEGORIES.length : i;
}
