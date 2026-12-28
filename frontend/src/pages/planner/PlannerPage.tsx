import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  type DragEndEvent,
} from "@dnd-kit/core";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isMealStale, plannerApi, type PlannedMeal } from "../../api/planner";
import CookedSection from "../../components/planner/CookedSection";
import DraggableMeal from "../../components/planner/DraggableMeal";
import MealCard from "../../components/planner/MealCard";
import PlannerHeader from "../../components/planner/PlannerHeader";
import PlannerSection, { type SectionId } from "../../components/planner/PlannerSection";
import SelectableMeal from "../../components/planner/SelectableMeal";
import SelectionBar from "../../components/planner/SelectionBar";
import TemplateCard from "../../components/planner/TemplateCard";
import { useMealDragSensors } from "../../hooks/useMealDragSensors";

const STALENESS_KEY = "easyecookbook_staleness_days";

function loadStaleDays(): number {
  try {
    const v = localStorage.getItem(STALENESS_KEY);
    return v ? Math.max(1, parseInt(v)) : 3;
  } catch {
    return 3;
  }
}

type Selection = { section: "ready" | "planned"; ids: Set<number> };

const BULK_ACTIONS = {
  shop: {
    run: plannerApi.shopMeals,
    done: (meals: string) => `Added ${meals} to your shopping list.`,
    error: "Couldn't add these to your shopping list. Please try again.",
  },
  markShopped: {
    run: plannerApi.markShopped,
    done: (meals: string) => `Moved ${meals} to Ready to Cook.`,
    error: "Couldn't mark these as shopped. Please try again.",
  },
  stopShopping: {
    run: plannerApi.stopShopping,
    done: (meals: string) => `Took ${meals} off your shopping list.`,
    error: "Couldn't move these back to planned. Please try again.",
  },
  cook: {
    run: plannerApi.cookMeals,
    done: (meals: string) => `Marked ${meals} as cooked.`,
    error: "Couldn't mark these as cooked. Please try again.",
  },
  remove: {
    run: plannerApi.removeMeals,
    done: (meals: string) => `Removed ${meals}.`,
    error: "Couldn't remove these meals. Please try again.",
  },
};
type BulkAction = keyof typeof BULK_ACTIONS;

const countMeals = (n: number) => `${n} meal${n === 1 ? "" : "s"}`;

type Drop = { hint: string; run: (meal: PlannedMeal) => Promise<unknown> };

/** What dropping a meal on each section does. A missing entry can't be dropped there. */
function dropsFor(meal: PlannedMeal): Partial<Record<SectionId, Drop>> {
  if (meal.is_template) {
    return { planned: { hint: "Drop to plan a copy", run: (m) => plannerApi.duplicate(m.id) } };
  }
  const templates: Drop = {
    hint: "Drop to save a copy",
    run: (m) => plannerApi.saveAsTemplate(m.id),
  };
  return meal.status === "shopped"
    ? {
        planned: { hint: "Drop to plan again", run: (m) => plannerApi.moveMeal(m.id, "planned") },
        templates,
      }
    : {
        ready: { hint: "Drop to mark shopped", run: (m) => plannerApi.moveMeal(m.id, "shopped") },
        templates,
      };
}

export default function PlannerPage() {
  const [staleDays, setStaleDays] = useState(loadStaleDays);
  const [shopSort, setShopSort] = useState<"chrono" | "alpha">("chrono");

  const { data: plannedMeals = [], isLoading: loadingPlanned } = useQuery({
    queryKey: ["planner-meals", "planned"],
    queryFn: () =>
      plannerApi.listMeals({ status: "planned,shopping", template: "false" }).then((r) => r.data),
  });

  const { data: shoppedMeals = [], isLoading: loadingShopped } = useQuery({
    queryKey: ["planner-meals", "shopped"],
    queryFn: () =>
      plannerApi.listMeals({ status: "shopped", template: "false" }).then((r) => r.data),
  });

  const { data: templates = [], isLoading: loadingTemplates } = useQuery({
    queryKey: ["planner-meals", "templates"],
    queryFn: () => plannerApi.listMeals({ template: "true" }).then((r) => r.data),
  });

  const sortedShopped = [...shoppedMeals].sort((a, b) =>
    shopSort === "alpha"
      ? a.display_name.localeCompare(b.display_name)
      : new Date(a.shopped_at ?? a.created_at).getTime() -
        new Date(b.shopped_at ?? b.created_at).getTime()
  );

  const queryClient = useQueryClient();
  const [dragged, setDragged] = useState<PlannedMeal | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [notice, setNotice] = useState<{ text: string; action: BulkAction; ids: number[] } | null>(null);

  const sensors = useMealDragSensors();
  const drops = dragged ? dropsFor(dragged) : {};

  const drop = useMutation({
    mutationFn: ({ meal, run }: { meal: PlannedMeal; run: Drop["run"] }) => run(meal),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["planner-meals"] }),
  });

  const handleDragEnd = ({ active, over, delta, activatorEvent }: DragEndEvent) => {
    setDragged(null);
    const meal = active.data.current?.meal as PlannedMeal;

    // Press, hold and let go without moving selects the meal.
    if (activatorEvent.type === "touchstart" && Math.hypot(delta.x, delta.y) < 10) {
      if (!meal.is_template) startSelecting(meal.status === "shopped" ? "ready" : "planned", meal);
      return;
    }

    const action = over && dropsFor(meal)[over.id as SectionId];
    if (action) drop.mutate({ meal, run: action.run });
  };

  const bulk = useMutation({
    mutationFn: ({ action, ids }: { action: BulkAction; ids: number[] }) =>
      BULK_ACTIONS[action].run(ids).then((res) => res.data.ids),
    onSuccess: (ids, { action }) => {
      setSelection(null);
      setNotice({
        text: BULK_ACTIONS[action].done(countMeals(ids.length)),
        action,
        ids,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["planner-meals"] }),
  });

  const undoCooked = useMutation({
    mutationFn: (ids: number[]) =>
      Promise.all(ids.map((id) => plannerApi.moveMeal(id, "shopped"))),
    onSuccess: () => setNotice(null),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["planner-meals"] }),
  });

  const selectable = {
    ready: sortedShopped,
    planned: plannedMeals,
  };
  const selectedMeals = selection
    ? selectable[selection.section].filter((m) => selection.ids.has(m.id))
    : [];
  const selectedIds = selectedMeals.map((m) => m.id);
  const toShop = selectedMeals.filter((m) => m.status === "planned").map((m) => m.id);
  const shopping = selectedMeals.filter((m) => m.status === "shopping").map((m) => m.id);
  const allSelected =
    selection !== null && selectedIds.length === selectable[selection.section].length;

  const startSelecting = (section: Selection["section"], meal?: PlannedMeal) => {
    setNotice(null);
    bulk.reset();
    setSelection({ section, ids: new Set(meal ? [meal.id] : []) });
  };

  const toggle = (id: number) =>
    setSelection((prev) => {
      if (!prev) return prev;
      const ids = new Set(prev.ids);
      if (!ids.delete(id)) ids.add(id);
      return { ...prev, ids };
    });

  const toggleAll = () =>
    setSelection(
      (prev) =>
        prev && {
          ...prev,
          ids: new Set(allSelected ? [] : selectable[prev.section].map((m) => m.id)),
        }
    );

  const runBulk = (action: BulkAction, ids = selectedIds) => bulk.mutate({ action, ids });
  const confirmRemove = () =>
    window.confirm(`Remove ${countMeals(selectedIds.length)}? This cannot be undone.`) &&
    runBulk("remove");
  const bulkDisabled = selectedIds.length === 0 || bulk.isPending;
  const selectionBar = {
    allSelected,
    onToggleAll: toggleAll,
    onCancel: () => setSelection(null),
    error: bulk.isError ? BULK_ACTIONS[bulk.variables.action].error : null,
  };

  const renderMeal = (section: Selection["section"], meal: PlannedMeal) =>
    selection?.section === section ? (
      <SelectableMeal
        key={meal.id}
        meal={meal}
        selected={selection.ids.has(meal.id)}
        onToggle={() => toggle(meal.id)}
      />
    ) : (
      <DraggableMeal key={meal.id} meal={meal} onSelect={() => startSelecting(section, meal)}>
        <MealCard meal={meal} staleDays={staleDays} />
      </DraggableMeal>
    );

  const staleCount = shoppedMeals.filter((m) => isMealStale(m, staleDays)).length;

  return (
    <div>
      <PlannerHeader />

      {notice && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-2 mb-4 px-4 py-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg"
        >
          {notice.text}
          {notice.action === "shop" && (
            <Link to="/planner/shopping" className="font-medium underline">
              View shopping list
            </Link>
          )}
          {notice.action === "cook" && (
            <button
              onClick={() => undoCooked.mutate(notice.ids)}
              disabled={undoCooked.isPending}
              className="font-medium underline disabled:opacity-50"
            >
              Undo
            </button>
          )}
        </p>
      )}
      {(drop.isError || undoCooked.isError) && (
        <p role="alert" className="mb-4 text-sm text-red-500">
          Couldn't move that meal. Please try again.
        </p>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={({ active }) => {
          setNotice(null);
          setDragged(active.data.current?.meal as PlannedMeal);
        }}
        onDragCancel={() => setDragged(null)}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-6">
          <PlannerSection
            id="ready"
            title="Ready to Cook"
            dropHint={drops.ready?.hint ?? null}
            count={sortedShopped.length}
            isLoading={loadingShopped}
            empty="Nothing ready yet. Meals move here once you mark them as shopped."
            controls={
              selection?.section === "ready" ? (
                <SelectionBar {...selectionBar}>
                  <button
                    onClick={() => runBulk("cook")}
                    disabled={bulkDisabled}
                    className="flex-1 px-3 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    ✓ Cooked
                  </button>
                  <button
                    onClick={confirmRemove}
                    disabled={bulkDisabled}
                    className="px-3 py-2 border border-red-300 text-red-500 rounded-lg text-sm hover:bg-red-50 disabled:opacity-40 transition-colors"
                  >
                    Remove
                  </button>
                </SelectionBar>
              ) : (
                <>
                  <button
                    onClick={() => startSelecting("ready")}
                    className="block text-sm text-green-600 hover:underline mb-3"
                  >
                    Select meals
                  </button>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex rounded-lg border text-xs overflow-hidden">
                      {(["chrono", "alpha"] as const).map((sort) => (
                        <button
                          key={sort}
                          onClick={() => setShopSort(sort)}
                          aria-pressed={shopSort === sort}
                          className={`px-3 py-2 sm:px-2 sm:py-1 ${
                            shopSort === sort
                              ? "bg-green-600 text-white"
                              : "text-gray-500 hover:bg-gray-50"
                          }`}
                        >
                          {sort === "chrono" ? "Date" : "A–Z"}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-1 text-xs text-gray-400">
                      {staleCount > 0 && (
                        <span className="text-amber-600 mr-1">{staleCount} stale</span>
                      )}
                      ⚠ after
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={staleDays}
                        onChange={(e) => {
                          const v = Math.max(1, parseInt(e.target.value) || 3);
                          setStaleDays(v);
                          localStorage.setItem(STALENESS_KEY, String(v));
                        }}
                        className="w-12 border rounded px-1 py-1.5 sm:py-0.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-green-500"
                      />
                      days
                    </label>
                  </div>
                </>
              )
            }
          >
            {sortedShopped.map((meal) => renderMeal("ready", meal))}
          </PlannerSection>

          <PlannerSection
            id="planned"
            title="Planned"
            dropHint={drops.planned?.hint ?? null}
            count={plannedMeals.length}
            isLoading={loadingPlanned}
            empty={
              <>
                <p className="mb-3">No meals planned.</p>
                <Link to="/planner/new" className="text-green-600 hover:underline">
                  Plan a meal →
                </Link>
              </>
            }
            controls={
              selection?.section === "planned" ? (
                <SelectionBar {...selectionBar}>
                  {selectedIds.length === 0 && (
                    <span className="flex-1 px-2 text-sm text-gray-500">Pick some meals</span>
                  )}
                  {toShop.length > 0 && (
                    <button
                      onClick={() => runBulk("shop", toShop)}
                      disabled={bulkDisabled}
                      className="flex-1 px-3 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      🛒 Shop for {toShop.length}
                    </button>
                  )}
                  {selectedIds.length > 0 && (
                    <button
                      onClick={() => runBulk("markShopped")}
                      disabled={bulkDisabled}
                      className="flex-1 px-3 py-2 border border-green-300 text-green-700 dark:text-green-400 rounded-lg text-sm font-medium hover:bg-green-50 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      ✓ Mark {selectedIds.length} shopped
                    </button>
                  )}
                  {shopping.length > 0 && (
                    <button
                      onClick={() => runBulk("stopShopping", shopping)}
                      disabled={bulkDisabled}
                      className="px-3 py-2 border rounded-lg text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      Move {shopping.length} back to planned
                    </button>
                  )}
                  {selectedIds.length > 0 && (
                    <button
                      onClick={confirmRemove}
                      disabled={bulkDisabled}
                      className="px-3 py-2 border border-red-300 text-red-500 rounded-lg text-sm hover:bg-red-50 disabled:opacity-40 transition-colors"
                    >
                      Remove
                    </button>
                  )}
                </SelectionBar>
              ) : (
                <button
                  onClick={() => startSelecting("planned")}
                  className="text-sm text-green-600 hover:underline mb-3"
                >
                  Select meals
                </button>
              )
            }
          >
            {plannedMeals.map((meal) => renderMeal("planned", meal))}
          </PlannerSection>

          <PlannerSection
            id="templates"
            title="Templates"
            dropHint={drops.templates?.hint ?? null}
            count={templates.length}
            isLoading={loadingTemplates}
            empty={
              <>
                <p className="mb-3">No templates yet. Save a meal as a template, or start one.</p>
                <Link to="/planner/new?template=1" className="text-green-600 hover:underline">
                  New template →
                </Link>
              </>
            }
            controls={
              <Link
                to="/planner/new?template=1"
                className="inline-block text-sm text-green-600 hover:underline mb-3"
              >
                + New template
              </Link>
            }
          >
            {templates.map((meal) => (
              <DraggableMeal key={meal.id} meal={meal}>
                <TemplateCard meal={meal} />
              </DraggableMeal>
            ))}
          </PlannerSection>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="rotate-1 shadow-lg rounded-xl cursor-grabbing">
              <MealCard meal={dragged} staleDays={staleDays} />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <CookedSection />
    </div>
  );
}
