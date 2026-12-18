-- ============================================================================
-- Clientes no link pessoal dos agentes (2026-12-18)
--
-- hub_customers(token, q): pelo link pessoal (/ferie/<token>), quem é do setor
-- "commerciali" (ou está em hub_dashboard_viewers) busca qualquer cliente por
-- nome, cidade, contato, P.IVA ou CAP. Só consulta, até 50 resultados, e só
-- os dados do cartão (sem as notas internas).
-- hub_customers_allowed(token): se a aba "Clienti" aparece para a pessoa.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.hub_customers_can(e public.employees)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT 'commerciali' IN (e.primary_sector, COALESCE(e.secondary_sector, ''))
        OR EXISTS (SELECT 1 FROM hub_dashboard_viewers v WHERE v.employee_id = e.id);
$$;

CREATE OR REPLACE FUNCTION public.hub_customers_allowed(token TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN hub_customers_can(ferie_form_auth(token));
END;
$$;

CREATE OR REPLACE FUNCTION public.hub_customers(token TEXT, q TEXT DEFAULT '')
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e employees;
    term TEXT := left(btrim(COALESCE(q, '')), 100);
BEGIN
    e := ferie_form_auth(token);
    IF NOT hub_customers_can(e) THEN
        RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
    IF length(term) < 2 THEN
        RETURN '[]'::jsonb;
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(to_jsonb(x) ORDER BY x.name)
          FROM (
            SELECT c.id, c.name, c.address_line1, c.address_line2, c.address_line3, c.postal_code, c.city,
                   c.region, c.country, c.contact_name, c.phone, c.email, c.tax_id
              FROM customers c
             WHERE NOT EXISTS (
                     SELECT 1 FROM regexp_split_to_table(lower(term), '\s+') w
                      WHERE w <> ''
                        AND position(w IN lower(concat_ws(' ', c.name, c.city, c.contact_name, c.tax_id, c.postal_code, c.region))) = 0)
             ORDER BY c.name
             LIMIT 50) x
    ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.hub_customers_can(public.employees) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hub_customers_allowed(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hub_customers(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hub_customers_allowed(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hub_customers(TEXT, TEXT) TO anon, authenticated;
