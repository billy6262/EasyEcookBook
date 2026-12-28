import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { plannerApi, type PlannedMeal } from "../../api/planner";

export default function TemplateCard({ meal }: { meal: PlannedMeal }) {
  const queryClient = useQueryClient();
  const [added, setAdded] = useState(false);

  const { mutate: plan, isPending, isError } = useMutation({
    mutationFn: () => plannerApi.duplicate(meal.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["planner-meals"] });
      setAdded(true);
    },
  });

  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 2500);
    return () => clearTimeout(t);
  }, [added]);

  return (
    <div className="bg-white rounded-xl border p-4 hover:shadow-md transition-shadow">
      <Link
        to={`/planner/${meal.id}`}
        draggable={false}
        className="font-semibold text-gray-900 hover:text-green-600 text-sm leading-snug line-clamp-2 mb-2"
      >
        {meal.display_name}
      </Link>
      <div className="flex items-center justify-between gap-3 text-xs text-gray-400">
        <span>
          🍽 {meal.recipe_count ?? 0} recipe{meal.recipe_count === 1 ? "" : "s"}
        </span>
        <button
          type="button"
          onClick={() => plan()}
          disabled={isPending || added}
          aria-label={`Plan ${meal.display_name}`}
          className="px-3 py-2 sm:py-1.5 border border-green-300 text-green-700 dark:text-green-400 rounded-lg font-medium hover:bg-green-50 disabled:opacity-60 transition-colors flex-shrink-0"
        >
          {isPending ? "Adding…" : added ? "✓ Added to Planned" : "+ Plan this"}
        </button>
      </div>
      {isError && (
        <p className="text-xs text-red-500 mt-2">Couldn't plan this meal. Please try again.</p>
      )}
    </div>
  );
}
