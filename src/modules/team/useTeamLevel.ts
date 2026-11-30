import { useQuery } from "@tanstack/react-query";
import { myAccessQuery } from "@/modules/access/api";
import { teamLevel } from "@/modules/access/areas";

/** Nível do login em OM.CC: "manage" (responsável) altera; "view" só vê. */
export function useTeamLevel() {
  const { data } = useQuery(myAccessQuery);
  const level = teamLevel(data);
  return { level, canEdit: level === "manage" };
}
