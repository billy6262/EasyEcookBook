import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { plannerApi, type PlannedMeal } from "../../api/planner";

const INPUT =
  "border rounded-lg px-3 py-2 sm:py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500";

/** Ingredients and instructions that belong to the meal itself, not to one of its recipes. */
export default function MealExtras({ meal }: { meal: PlannedMeal }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [draft, setDraft] = useState<string | null>(null);

  const ingredients = meal.extra_ingredients ?? [];
  const instructions = meal.instructions ?? "";
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["planner-shopping", meal.id] });
    return queryClient.invalidateQueries({ queryKey: ["planner-meal", meal.id] });
  };

  const add = useMutation({
    mutationFn: () =>
      plannerApi.addExtraIngredient(meal.id, {
        name: name.trim(),
        quantity: quantity.trim() || null,
        unit: unit.trim(),
      }),
    onSuccess: () => {
      setName("");
      setQuantity("");
      setUnit("");
      return refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: number) => plannerApi.removeExtraIngredient(meal.id, id),
    onSuccess: refresh,
  });

  const saveInstructions = useMutation({
    mutationFn: (text: string) => plannerApi.updateMeal(meal.id, { instructions: text.trim() }),
    onSuccess: async () => {
      await refresh();
      setDraft(null);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) add.mutate();
  };

  return (
    <section className="bg-white border rounded-xl p-4 sm:p-6 mb-4">
      <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">
        Extra Ingredients
      </h2>
      {ingredients.length === 0 ? (
        <p className="text-gray-400 text-sm italic">
          Add anything this meal needs that isn't in its recipes.
        </p>
      ) : (
        <ul className="divide-y">
          {ingredients.map((ing) => (
            <li key={ing.id} className="group flex items-center gap-2 py-1.5 text-sm">
              <span className="flex-1 min-w-0 break-words text-gray-800">
                {(ing.quantity || ing.unit) && (
                  <span className="text-gray-400 mr-1.5">
                    {[ing.quantity && parseFloat(ing.quantity), ing.unit].filter(Boolean).join(" ")}
                  </span>
                )}
                {ing.name}
              </span>
              <button
                type="button"
                onClick={() => remove.mutate(ing.id)}
                aria-label={`Remove ${ing.name}`}
                className="w-8 h-8 reveal-on-hover text-gray-400 hover:text-red-400 transition text-lg leading-none flex-shrink-0"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={submit}
        className="flex flex-wrap sm:flex-nowrap items-center gap-2 mt-3 pt-3 border-t"
      >
        <input
          type="number"
          min={0}
          step="any"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          placeholder="Qty"
          aria-label="Quantity"
          className={`${INPUT} w-20 flex-1 sm:flex-none`}
        />
        <input
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          placeholder="Unit"
          aria-label="Unit"
          maxLength={50}
          className={`${INPUT} w-20 flex-1 sm:flex-none`}
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add an ingredient…"
          aria-label="Ingredient"
          maxLength={200}
          className={`${INPUT} order-first sm:order-none basis-full sm:basis-0 flex-1 min-w-0`}
        />
        <button
          type="submit"
          disabled={!name.trim() || add.isPending}
          className="px-4 py-2 sm:px-3 sm:py-1.5 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-40 transition-colors flex-shrink-0"
        >
          {add.isPending ? "…" : "+ Add"}
        </button>
      </form>
      {(add.isError || remove.isError) && (
        <p className="text-sm text-red-500 mt-2">Couldn't save that change. Please try again.</p>
      )}

      <div className="flex items-center justify-between gap-2 mt-8 mb-3">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
          Instructions
        </h2>
        {draft === null && (
          <button
            type="button"
            onClick={() => setDraft(instructions)}
            className="text-xs px-3 py-2 border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-50 transition-colors"
          >
            {instructions ? "Edit" : "+ Add instructions"}
          </button>
        )}
      </div>
      {draft !== null ? (
        <>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={5}
            autoFocus
            aria-label="Instructions"
            placeholder="e.g. Start the ribs at 2 pm, then make the tart while they braise."
            className="w-full border rounded-lg px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-green-500 mb-2"
          />
          {saveInstructions.isError && (
            <p className="text-sm text-red-500 mb-2">Couldn't save. Please try again.</p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => saveInstructions.mutate(draft)}
              disabled={saveInstructions.isPending}
              className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50 transition-colors"
            >
              {saveInstructions.isPending ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="px-4 py-2 border rounded-lg text-sm text-gray-500 hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
          </div>
        </>
      ) : instructions ? (
        <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">{instructions}</p>
      ) : (
        <p className="text-gray-400 text-sm italic">No instructions yet.</p>
      )}
    </section>
  );
}
