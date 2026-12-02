-- ============================================================================
-- OM.CC: biciclette date in prestito agli atleti (2026-12-02)
--
-- team_bikes: modello, telaio, taglia, consegna e rientro.
--   bike_value  valore della bici, solo informativo
--   team_cost   quanto il prestito costa al team: entra nel costo dell'atleta
--               nell'anno della consegna. Zero finché non è indicato.
-- Stesso accesso delle altre tabelle OM.CC: view legge, manage modifica.
-- Può essere rieseguito senza rompere nulla.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.team_bikes (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    athlete_id   UUID NOT NULL REFERENCES public.team_athletes(id) ON DELETE CASCADE,
    model        TEXT NOT NULL CHECK (btrim(model) <> ''),
    serial       TEXT,
    size         TEXT,
    delivered_on DATE NOT NULL DEFAULT current_date,
    returned_on  DATE,
    bike_value   NUMERIC(10,2) CHECK (bike_value >= 0),
    team_cost    NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (team_cost >= 0),
    notes        TEXT,
    created_by   UUID DEFAULT auth.uid(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT team_bikes_dates CHECK (returned_on IS NULL OR returned_on >= delivered_on)
);
COMMENT ON TABLE public.team_bikes IS 'Biciclette date in prestito agli atleti OM.CC, con il costo per il team.';
CREATE INDEX IF NOT EXISTS team_bikes_athlete ON public.team_bikes (athlete_id, delivered_on);

DROP TRIGGER IF EXISTS team_bikes_touch ON public.team_bikes;
CREATE TRIGGER team_bikes_touch BEFORE UPDATE ON public.team_bikes FOR EACH ROW EXECUTE FUNCTION public.team_touch();

ALTER TABLE public.team_bikes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_bikes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_bikes TO authenticated;
DROP POLICY IF EXISTS team_bikes_read ON public.team_bikes;
CREATE POLICY team_bikes_read ON public.team_bikes FOR SELECT TO authenticated USING (public.team_level() IN ('view', 'manage'));
DROP POLICY IF EXISTS team_bikes_write ON public.team_bikes;
CREATE POLICY team_bikes_write ON public.team_bikes FOR ALL TO authenticated USING (public.team_level() = 'manage') WITH CHECK (public.team_level() = 'manage');
