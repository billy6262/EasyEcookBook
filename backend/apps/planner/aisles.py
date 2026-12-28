"""Guesses which store aisle an ingredient is in, from its name."""

import re

# In the order they appear on the shopping list.
AISLES = [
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
]

# The first match wins, so specific products come before the food they are made from:
# "tomato sauce" before "tomato", "hot dog buns" before "hot dogs".
_RULES = [
    (aisle, re.compile(rf"\b(?:{words})\b", re.IGNORECASE))
    for aisle, words in [
        (
            "Household",
            r"soap|detergent|paper towels?|toilet paper|foil|parchment|napkins?|trash bags?|"
            r"sponges?|plastic wrap|shampoo|toothpaste|batteries",
        ),
        (
            "Frozen",
            r"frozen|ice cream|sorbet|popsicles?|ice",
        ),
        (
            "Produce",
            r"green beans|garlic cloves?|cloves? (of )?garlic",
        ),
        (
            "Pasta, Rice & Baking",
            r"mac (n|&|and) cheese|macaroni|baking (powder|soda)|cocoa( powder)?|"
            r"vanilla( extract)?|chocolate( chips?)?|\w*flour|yeast|corn ?starch|sugar|"
            r"bread ?crumbs?|panko|oats?|oatmeal|granola|cereal",
        ),
        (
            "Canned & Sauces",
            r"sauces?|paste|broths?|stock|bouillon|canned|can|cans|pickle[ds]?|relish|salsa|"
            r"ketchup|mustard|mayo|mayonnaise|honey|syrup|jam|jelly|peanut butter|"
            r"almond butter|coconut milk|dressing|vinegar|sriracha|crushed tomatoes|"
            r"diced tomatoes|beans|chickpeas|lentils|olives|capers|tuna",
        ),
        (
            "Drinks",
            r"wine|beer|soda|juice|coffee|tea|ginger ale|sparkling water|vodka|rum|whiskey|"
            r"bourbon",
        ),
        (
            "Spices & Oils",
            r"\w*oil|shortening|cooking spray|salts?|"
            r"(garlic|onion|chili|curry|mustard) powder|garlic salt|seasonings?|spices?|"
            r"dried|flakes|(black|white|ground|cayenne) pepper|cayenne|peppercorns?|cumin|"
            r"paprika|cinnamon|nutmeg|cloves|turmeric|coriander seeds?|oregano|"
            r"bay lea(f|ves)|extract",
        ),
        (
            "Bakery",
            r"breads?|buns?|rolls?|bagels?|tortillas?|pitas?|naan|croissants?|baguettes?|"
            r"muffins?|english muffins?|wraps?|pizza dough",
        ),
        (
            "Pasta, Rice & Baking",
            r"pastas?|spag\w*|fettuccin[ei]|linguin[ei]|penne|rigatoni|lasagn[ae]|orzo|"
            r"ramen|noodles?|rice|quinoa|couscous|barley|crackers?|nuts?|almonds?|walnuts?|"
            r"pecans?|cashews?|peanuts?|raisins?",
        ),
        (
            "Produce",
            r"lettuce|tomato(es)?|onions?|shallots?|garlic|potato(es)?|carrots?|celery|"
            r"mushrooms?|(bell|green|red|yellow|hot) peppers?|peppers?|jalape[nñ]os?|"
            r"chiles?|chilis?|spinach|kale|arugula|cabbage|broccoli|cauliflower|zucchini|"
            r"squash|eggplants?|cucumbers?|corn|peas|asparagus|green beans|avocados?|"
            r"lemons?|limes?|oranges?|apples?|bananas?|berries|\w*berries|grapes?|pears?|"
            r"peach(es)?|mangos?|ginger|scallions?|leeks?|chives?|parsley|cilantro|basil|"
            r"thyme|rosemary|sage|mint|dill|herbs?|salad|greens|radish(es)?|beets?|"
            r"sweet potato(es)?",
        ),
        (
            "Dairy & Eggs",
            r"eggs?|milk|buttermilk|butter|cheeses?|cream|yogh?urt|parm\w*|mozzarella|"
            r"cheddar|feta|ricotta|provolone|gruyere|half and half|margarine",
        ),
        (
            "Meat & Seafood",
            r"beef|steaks?|pork|chicken|turkey|lamb|veal|ham|bacon|sausages?|hot ?dogs?|"
            r"pepperoni|salami|prosciutto|ribs?|brisket|roast|chops?|meatballs?|fish|salmon|"
            r"cod|tilapia|shrimp|crab|lobster|scallops|clams|mussels",
        ),
    ]
]


def aisle_for(ingredient: str) -> str:
    return next((aisle for aisle, rule in _RULES if rule.search(ingredient)), "Other")
