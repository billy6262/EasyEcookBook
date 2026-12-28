/** Store aisles, in the order they appear on the shopping list. */
export const AISLES = [
  "Produce",
  "Meat & Seafood",
  "Dairy & Eggs",
  "Bakery",
  "Pasta, Rice & Baking",
  "Canned & Sauces",
  "Spices & Oils",
  "Frozen",
  "Drinks",
  "Household",
  "Other",
] as const;

export type Aisle = (typeof AISLES)[number];

const words = (list: string) => new RegExp(`\\b(${list})\\b`, "i");

// The first match wins, so specific products come before the food they are made from:
// "tomato sauce" before "tomato", "hot dog buns" before "hot dogs".
const RULES: [Aisle, RegExp][] = [
  ["Household", words("soap|detergent|paper towels?|toilet paper|foil|parchment|napkins?|trash bags?|sponges?|plastic wrap|shampoo|toothpaste|batteries")],
  ["Frozen", words("frozen|ice cream|sorbet|popsicles?|ice")],
  ["Produce", words("green beans|garlic cloves?|cloves? (of )?garlic")],
  ["Pasta, Rice & Baking", words("mac (n|&|and) cheese|macaroni|baking (powder|soda)|cocoa( powder)?|vanilla( extract)?|chocolate( chips?)?|\\w*flour|yeast|corn ?starch|sugar|bread ?crumbs?|panko|oats?|oatmeal|granola|cereal")],
  ["Canned & Sauces", words("sauces?|paste|broths?|stock|bouillon|canned|can|cans|pickle[ds]?|relish|salsa|ketchup|mustard|mayo|mayonnaise|honey|syrup|jam|jelly|peanut butter|almond butter|coconut milk|dressing|vinegar|sriracha|crushed tomatoes|diced tomatoes|beans|chickpeas|lentils|olives|capers|tuna")],
  ["Drinks", words("wine|beer|soda|juice|coffee|tea|ginger ale|sparkling water|vodka|rum|whiskey|bourbon")],
  ["Spices & Oils", words("\\w*oil|shortening|cooking spray|salts?|(garlic|onion|chili|curry|mustard) powder|garlic salt|seasonings?|spices?|dried|flakes|(black|white|ground|cayenne) pepper|cayenne|peppercorns?|cumin|paprika|cinnamon|nutmeg|cloves|turmeric|coriander seeds?|oregano|bay lea(f|ves)|extract")],
  ["Bakery", words("breads?|buns?|rolls?|bagels?|tortillas?|pitas?|naan|croissants?|baguettes?|muffins?|english muffins?|wraps?|pizza dough")],
  ["Pasta, Rice & Baking", words("pastas?|spag\\w*|fettuccin[ei]|linguin[ei]|penne|rigatoni|lasagn[ae]|orzo|ramen|noodles?|rice|quinoa|couscous|barley|crackers?|nuts?|almonds?|walnuts?|pecans?|cashews?|peanuts?|raisins?")],
  ["Produce", words("lettuce|tomato(es)?|onions?|shallots?|garlic|potato(es)?|carrots?|celery|mushrooms?|(bell|green|red|yellow|hot) peppers?|peppers?|jalape[nñ]os?|chiles?|chilis?|spinach|kale|arugula|cabbage|broccoli|cauliflower|zucchini|squash|eggplants?|cucumbers?|corn|peas|asparagus|green beans|avocados?|lemons?|limes?|oranges?|apples?|bananas?|berries|\\w*berries|grapes?|pears?|peach(es)?|mangos?|ginger|scallions?|leeks?|chives?|parsley|cilantro|basil|thyme|rosemary|sage|mint|dill|herbs?|salad|greens|radish(es)?|beets?|sweet potato(es)?")],
  ["Dairy & Eggs", words("eggs?|milk|buttermilk|butter|cheeses?|cream|yogh?urt|parm\\w*|mozzarella|cheddar|feta|ricotta|provolone|gruyere|half and half|margarine")],
  ["Meat & Seafood", words("beef|steaks?|pork|chicken|turkey|lamb|veal|ham|bacon|sausages?|hot ?dogs?|pepperoni|salami|prosciutto|ribs?|brisket|roast|chops?|meatballs?|fish|salmon|cod|tilapia|shrimp|crab|lobster|scallops|clams|mussels")],
];

export function aisleFor(ingredient: string): Aisle {
  return RULES.find(([, pattern]) => pattern.test(ingredient))?.[0] ?? "Other";
}
