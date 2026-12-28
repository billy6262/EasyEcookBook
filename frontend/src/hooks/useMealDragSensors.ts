import { MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";

/** A short press-and-hold starts a drag on touch, so the page still scrolls. */
export function useMealDragSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );
}
