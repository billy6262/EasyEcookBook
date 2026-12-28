import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { plannerApi, type PlannedMeal } from "../../api/planner";

interface Props {
  meal: PlannedMeal;
  onClose: () => void;
}

export default function MealTitleEditor({ meal, onClose }: Props) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(meal.name);
  const [date, setDate] = useState(meal.planned_date ?? "");

  const save = useMutation({
    mutationFn: () =>
      plannerApi.updateMeal(meal.id, {
        name: name.trim(),
        ...(meal.is_template ? {} : { planned_date: date || null }),
      }),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["planner-meals"] });
      await queryClient.invalidateQueries({ queryKey: ["planner-meal", meal.id] });
      onClose();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  const field =
    "w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500";

  return (
    <form onSubmit={submit} className="bg-white border rounded-xl p-4 mb-6 space-y-3">
      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">Name</span>
        <input
          autoFocus
          value={name}
          maxLength={200}
          onChange={(e) => setName(e.target.value)}
          placeholder={meal.name ? "Leave blank to use the recipe titles" : meal.display_name}
          className={field}
        />
      </label>
      {!meal.is_template && (
        <label className="block">
          <span className="block text-sm font-medium text-gray-700 mb-1">Planned date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={field}
          />
        </label>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-red-500">
          Couldn't save. Please try again.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={save.isPending}
          className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50 transition-colors"
        >
          {save.isPending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 border rounded-lg text-sm text-gray-500 hover:bg-gray-50 transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
