import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plannerApi, type PlannedMeal } from "../../api/planner";

const RECENT = 6;

export default function CookedSection() {
  const queryClient = useQueryClient();
  const [showAll, setShowAll] = useState(false);

  const { data: meals = [] } = useQuery({
    queryKey: ["planner-meals", "cooked"],
    queryFn: () =>
      plannerApi.listMeals({ status: "cooked", template: "false" }).then((r) => r.data),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["planner-meals"] });
  const again = useMutation({
    mutationFn: (meal: PlannedMeal) => plannerApi.duplicate(meal.id),
    onSettled: refresh,
  });
  const undo = useMutation({
    mutationFn: (meal: PlannedMeal) => plannerApi.moveMeal(meal.id, "shopped"),
    onSettled: refresh,
  });

  if (meals.length === 0) return null;

  const cookedTime = (meal: PlannedMeal) =>
    meal.last_cooked_at ? new Date(meal.last_cooked_at).getTime() : 0;
  const sorted = [...meals].sort((a, b) => cookedTime(b) - cookedTime(a));
  const shown = showAll ? sorted : sorted.slice(0, RECENT);

  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="text-base font-semibold text-gray-700">
          Recently Cooked
          <span className="ml-2 text-sm font-normal text-gray-400">({meals.length})</span>
        </h2>
        {meals.length > RECENT && (
          <button
            onClick={() => setShowAll(!showAll)}
            className="text-sm text-green-600 hover:underline"
          >
            {showAll ? "Show fewer" : "Show all"}
          </button>
        )}
      </div>
      {(again.isError || undo.isError) && (
        <p role="alert" className="mb-3 text-sm text-red-500">
          That didn't work. Please try again.
        </p>
      )}
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-x-6">
        {shown.map((meal) => (
          <li key={meal.id} className="min-w-0 bg-white rounded-xl border p-4 flex flex-col gap-3">
            <div>
              <Link
                to={`/planner/${meal.id}`}
                className="font-semibold text-gray-900 text-sm leading-snug line-clamp-2 hover:text-green-600"
              >
                {meal.display_name}
              </Link>
              <p className="text-xs text-gray-400 mt-1">
                {meal.last_cooked_at
                  ? `Cooked ${new Date(meal.last_cooked_at).toLocaleDateString(undefined, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}`
                  : "Cooked"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 mt-auto">
              <button
                onClick={() => again.mutate(meal)}
                disabled={again.isPending}
                className="text-xs font-medium px-3 py-2 border border-green-300 text-green-700 dark:text-green-400 rounded-lg hover:bg-green-50 disabled:opacity-50 transition-colors"
              >
                {again.isSuccess && again.variables.id === meal.id
                  ? "✓ Added to Planned"
                  : "Cook again"}
              </button>
              <button
                onClick={() => undo.mutate(meal)}
                disabled={undo.isPending}
                className="text-xs px-3 py-2 border rounded-lg text-gray-500 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                Move back to Ready
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
