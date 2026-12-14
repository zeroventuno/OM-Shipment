import { forwardRef, useId, type ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { requireSupabase } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { FERIE_KEY } from "@/modules/ferie/api";

/** Dentro de "ferie": mexer em Persone já atualiza a lista. */
const AGENT_NAMES_KEY = [...FERIE_KEY, "agent-names"];

async function listAgentNames(): Promise<string[]> {
  const { data, error } = await requireSupabase().rpc("agent_names");
  if (error) throw error;
  return (data ?? []) as string[];
}

/** Todas as pessoas ativas de Persone (Férias), para o campo Agente. */
export function useAgentNames(): string[] {
  return useQuery({ queryKey: AGENT_NAMES_KEY, queryFn: listAgentNames }).data ?? [];
}

/**
 * Campo Agente: sugere todas as pessoas de Persone. Continua aceitando texto
 * livre (registros antigos e gente de fora); o banco liga o nome à pessoa.
 */
export const AgentInput = forwardRef<HTMLInputElement, ComponentProps<typeof Input>>((props, ref) => {
  const listId = useId();
  const names = useAgentNames();
  return (
    <>
      <Input {...props} ref={ref} list={listId} autoComplete="off" />
      <datalist id={listId}>{names.map((n) => <option key={n} value={n} />)}</datalist>
    </>
  );
});
AgentInput.displayName = "AgentInput";
