import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "../api/client";

/** Reloads meals and shopping lists on screen when something changed elsewhere, such as in Home Assistant. */
export function useLiveUpdates(enabled: boolean) {
  const queryClient = useQueryClient();
  const seen = useRef<number | null>(null);

  const { data: revision } = useQuery({
    queryKey: ["changes"],
    queryFn: () => apiClient.get<{ revision: number }>("/changes/").then((r) => r.data.revision),
    refetchInterval: 3000,
    enabled,
  });

  useEffect(() => {
    if (revision === undefined) return;
    if (seen.current !== null && seen.current !== revision) {
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) => String(queryKey[0]).startsWith("planner"),
      });
    }
    seen.current = revision;
  }, [revision, queryClient]);
}
