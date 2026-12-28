import clsx from "clsx";
import type { PlannedMeal } from "../../api/planner";
import StatusBadge from "./StatusBadge";

interface Props {
  meal: PlannedMeal;
  selected: boolean;
  onToggle: () => void;
}

export default function SelectableMeal({ meal, selected, onToggle }: Props) {
  const alreadyShopping = meal.status !== "planned";

  return (
    <label
      className={clsx(
        "flex items-start gap-3 rounded-xl border p-4 transition-colors",
        selected
          ? "bg-green-50 dark:bg-green-900/30 border-green-500 ring-1 ring-green-500"
          : "bg-white",
        alreadyShopping ? "opacity-60" : "cursor-pointer hover:border-green-400"
      )}
    >
      <input
        type="checkbox"
        checked={selected}
        disabled={alreadyShopping}
        onChange={onToggle}
        className="mt-0.5 w-5 h-5 rounded text-green-600 focus:ring-green-500 flex-shrink-0"
      />
      <span className="flex-1 min-w-0">
        <span className="font-semibold text-gray-900 text-sm leading-snug line-clamp-2">
          {meal.display_name}
        </span>
        <span className="block text-xs text-gray-400 mt-1">
          {alreadyShopping
            ? "Already on your shopping list"
            : `${meal.recipe_count ?? 0} recipe${meal.recipe_count === 1 ? "" : "s"}`}
        </span>
      </span>
      <StatusBadge status={meal.status} className="flex-shrink-0" />
    </label>
  );
}
