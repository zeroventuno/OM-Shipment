-- ============================================================================
-- Lista de agentes = todas as pessoas ativas de Persone (2026-12-14)
--
-- A tabela employees só abre para quem tem acesso às férias. Esta função dá a
-- qualquer usuário com login só o nome das pessoas ativas, para escolher o
-- agente em envios, assistências, garantias e entradas. Nada de e-mail,
-- telefone, setor ou link pessoal.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.agent_names()
RETURNS SETOF TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT DISTINCT employee_display_name(e) AS n FROM employees e WHERE e.active ORDER BY n;
$$;

REVOKE ALL ON FUNCTION public.agent_names() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agent_names() TO authenticated;
