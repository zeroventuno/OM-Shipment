-- ============================================================================
-- Team atleti: gastos de oficina (2026-11-30)
--
-- Os atletas amadores do time Officine Mattio e o que eles custam sem pagar:
-- cada intervenção na oficina (peças com o custo e horas de mão de obra),
-- material entregue e outros gastos. É a primeira parte do controle
-- custo × retorno; resultados e mídia vêm depois.
--
-- team_athletes   o atleta (ligado ao cliente, se existir)
-- team_costs      cada gasto: data, tipo, peças (jsonb), horas × custo/hora;
--                 pode apontar para a pratica di assistenza (tickets.id)
--
-- Área nova "team" no painel Accessi (ligada por padrão, como as outras).
-- Pode ser rodado de novo sem estragar nada.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.team_athletes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    discipline  TEXT,                     -- strada, gravel, mtb, triathlon…
    active      BOOLEAN NOT NULL DEFAULT true,
    joined_on   DATE,
    notes       TEXT,
    created_by  UUID DEFAULT auth.uid(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.team_athletes IS 'Atleti del team Officine Mattio (controllo costi × ritorno).';

CREATE TABLE IF NOT EXISTS public.team_costs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    athlete_id  UUID NOT NULL REFERENCES public.team_athletes(id) ON DELETE CASCADE,
    cost_date   DATE NOT NULL DEFAULT current_date,
    kind        TEXT NOT NULL DEFAULT 'workshop' CHECK (kind IN ('workshop', 'material', 'other')),
    description TEXT NOT NULL,
    parts       JSONB NOT NULL DEFAULT '[]'::jsonb,   -- [{ name, qty, unit_cost }]
    parts_cost  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (parts_cost >= 0),
    labor_hours NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (labor_hours >= 0),
    labor_rate  NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (labor_rate >= 0),
    other_cost  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
    total       NUMERIC(10,2) GENERATED ALWAYS AS (parts_cost + round(labor_hours * labor_rate, 2) + other_cost) STORED,
    ticket_id   VARCHAR REFERENCES public.tickets(id) ON DELETE SET NULL,
    created_by  UUID DEFAULT auth.uid(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.team_costs IS 'Costi non addebitati agli atleti del team: officina (ricambi + manodopera), materiale, altro.';
CREATE INDEX IF NOT EXISTS team_costs_athlete_date ON public.team_costs (athlete_id, cost_date DESC);
CREATE INDEX IF NOT EXISTS team_costs_ticket ON public.team_costs (ticket_id) WHERE ticket_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.team_touch()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS team_athletes_touch ON public.team_athletes;
CREATE TRIGGER team_athletes_touch BEFORE UPDATE ON public.team_athletes FOR EACH ROW EXECUTE FUNCTION public.team_touch();
DROP TRIGGER IF EXISTS team_costs_touch ON public.team_costs;
CREATE TRIGGER team_costs_touch BEFORE UPDATE ON public.team_costs FOR EACH ROW EXECUTE FUNCTION public.team_touch();

ALTER TABLE public.team_athletes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_costs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_athletes FROM anon;
REVOKE ALL ON public.team_costs FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_athletes, public.team_costs TO authenticated;

-- Quem tem login e não teve a área "team" desligada no painel Accessi
CREATE OR REPLACE FUNCTION public.team_area_on()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE((SELECT (areas ->> 'team') IS DISTINCT FROM 'false' FROM user_access WHERE user_id = auth.uid()), true);
$$;
REVOKE ALL ON FUNCTION public.team_area_on() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_area_on() TO authenticated;

DROP POLICY IF EXISTS team_athletes_auth ON public.team_athletes;
CREATE POLICY team_athletes_auth ON public.team_athletes FOR ALL TO authenticated
    USING (public.team_area_on()) WITH CHECK (public.team_area_on());
DROP POLICY IF EXISTS team_costs_auth ON public.team_costs;
CREATE POLICY team_costs_auth ON public.team_costs FOR ALL TO authenticated
    USING (public.team_area_on()) WITH CHECK (public.team_area_on());

-- Área "team" no painel Accessi
CREATE OR REPLACE FUNCTION public.access_admin_set(target UUID, area TEXT, level TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    IF NOT is_app_admin() THEN
        RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = target) THEN
        RAISE EXCEPTION 'user not found' USING ERRCODE = 'P0002';
    END IF;

    IF area = 'ferie' THEN
        IF level NOT IN ('none', 'view', 'approve') THEN
            RAISE EXCEPTION 'invalid access' USING ERRCODE = '22023';
        END IF;
        INSERT INTO user_access (user_id, ferie, updated_at, updated_by)
        VALUES (target, level, now(), auth.uid())
        ON CONFLICT (user_id) DO UPDATE SET ferie = EXCLUDED.ferie, updated_at = now(), updated_by = auth.uid();
    ELSIF area IN ('spedizioni', 'assistenza', 'garanzie', 'richieste', 'clienti', 'referenti', 'report', 'team') AND level IN ('on', 'off') THEN
        INSERT INTO user_access (user_id, areas, updated_at, updated_by)
        VALUES (target, CASE WHEN level = 'off' THEN jsonb_build_object(area, false) ELSE '{}'::jsonb END, now(), auth.uid())
        ON CONFLICT (user_id) DO UPDATE
           SET areas = CASE WHEN level = 'off' THEN user_access.areas || jsonb_build_object(area, false)
                            ELSE user_access.areas - area END,
               updated_at = now(), updated_by = auth.uid();
    ELSE
        RAISE EXCEPTION 'invalid access' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('ok', true);
END;
$$;
