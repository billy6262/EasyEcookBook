import { useQuery } from "@tanstack/react-query";
import { plannerApi } from "../../api/planner";

/** The meal's own ingredients and instructions, shown while cooking its recipes. */
export default function MealExtrasPanel({ mealId }: { mealId: number }) {
  const { data: meal } = useQuery({
    queryKey: ["planner-meal", mealId],
    queryFn: () => plannerApi.getMeal(mealId).then((r) => r.data),
  });

  const ingredients = meal?.extra_ingredients ?? [];
  if (ingredients.length === 0 && !meal?.instructions) return null;

  return (
    <details className="mb-4 border rounded-xl overflow-hidden flex-shrink-0 bg-white">
      <summary className="px-4 py-3 text-sm font-medium text-gray-700 cursor-pointer hover:bg-gray-50">
        Extras for this meal
      </summary>
      <div className="px-4 pb-4 pt-1 space-y-3 text-sm">
        {ingredients.length > 0 && (
          <ul className="space-y-1 text-gray-800">
            {ingredients.map((ing) => (
              <li key={ing.id}>
                <span className="text-gray-400">
                  {[ing.quantity && parseFloat(ing.quantity), ing.unit].filter(Boolean).join(" ")}
                </span>{" "}
                {ing.name}
              </li>
            ))}
          </ul>
        )}
        {meal?.instructions && (
          <p className="text-gray-800 whitespace-pre-wrap break-words">{meal.instructions}</p>
        )}
      </div>
    </details>
  );
}
