import type { RecipeIngredient } from "../../api/recipes";
import { scaleQuantity } from "../../utils/quantity";

interface Props {
  ingredients: RecipeIngredient[];
  /** Multiplier applied to each ingredient quantity (1 = original recipe). */
  scaleFactor?: number;
}

export default function IngredientListDisplay({ ingredients, scaleFactor = 1 }: Props) {
  if (ingredients.length === 0) {
    return <p className="text-gray-400 text-sm italic">No ingredients listed.</p>;
  }

  return (
    <ul className="space-y-2">
      {ingredients.map((ing) => {
        const qty = scaleQuantity(ing.quantity, scaleFactor);
        const amount = [qty, ing.unit].filter(Boolean).join(" ");
        return (
          <li key={ing.id} className="flex gap-3 text-sm">
            <span className="text-gray-400 w-28 flex-shrink-0 text-right tabular-nums">
              {amount}
            </span>
            <span className="text-gray-900 min-w-0 break-words">
              {ing.ingredient_name}
              {ing.notes && (
                <span className="text-gray-400 italic text-xs ml-1.5">({ing.notes})</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
