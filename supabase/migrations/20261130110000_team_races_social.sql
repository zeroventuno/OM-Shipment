-- ============================================================================
-- Team atleti: gare e social (2026-11-30)
--
-- Seconda parte del controllo costo × ritorno degli atleti del team.
--
-- team_athletes.social_profile  il profilo social dell'atleta (@nome o link)
-- team_social     una rilevazione al mese (il giorno 1): follower, post totali
--                 (facoltativo) e data dell'ultimo post. La crescita è la
--                 differenza tra una rilevazione e la precedente.
-- team_races      il calendario gare dell'atleta: data, gara, luogo, categoria,
--                 i costi della gara (iscrizione, viaggio, alloggio, vitto,
--                 altro) e, dopo la gara, la posizione (o il ritiro).
--
-- Stesse regole di accesso del resto del Team (area "team" del pannello
-- Accessi). Può essere rieseguito senza rompere nulla.
-- ============================================================================

ALTER TABLE public.team_athletes ADD COLUMN IF NOT EXISTS social_profile TEXT;

CREATE TABLE IF NOT EXISTS public.team_social (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    athlete_id   UUID NOT NULL REFERENCES public.team_athletes(id) ON DELETE CASCADE,
    taken_on     DATE NOT NULL DEFAULT current_date,
    followers    INTEGER NOT NULL CHECK (followers >= 0),
    posts        INTEGER CHECK (posts >= 0),
    last_post_on DATE,
    notes        TEXT,
    created_by   UUID DEFAULT auth.uid(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (athlete_id, taken_on)
);
COMMENT ON TABLE public.team_social IS 'Rilevazioni mensili del profilo social degli atleti del team (follower, post, ultimo post).';

CREATE TABLE IF NOT EXISTS public.team_races (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    athlete_id   UUID NOT NULL REFERENCES public.team_athletes(id) ON DELETE CASCADE,
    race_date    DATE NOT NULL,
    name         TEXT NOT NULL,
    location     TEXT,
    category     TEXT,
    position     INTEGER CHECK (position > 0),
    participants INTEGER CHECK (participants > 0),
    dnf          BOOLEAN NOT NULL DEFAULT false,
    entry_cost   NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (entry_cost >= 0),
    travel_cost  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (travel_cost >= 0),
    lodging_cost NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (lodging_cost >= 0),
    food_cost    NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (food_cost >= 0),
    other_cost   NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
    other_note   TEXT,
    total        NUMERIC(10,2) GENERATED ALWAYS AS (entry_cost + travel_cost + lodging_cost + food_cost + other_cost) STORED,
    notes        TEXT,
    created_by   UUID DEFAULT auth.uid(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.team_races IS 'Calendario gare degli atleti del team, con i costi della trasferta e il risultato.';
CREATE INDEX IF NOT EXISTS team_races_athlete_date ON public.team_races (athlete_id, race_date);

DROP TRIGGER IF EXISTS team_social_touch ON public.team_social;
CREATE TRIGGER team_social_touch BEFORE UPDATE ON public.team_social FOR EACH ROW EXECUTE FUNCTION public.team_touch();
DROP TRIGGER IF EXISTS team_races_touch ON public.team_races;
CREATE TRIGGER team_races_touch BEFORE UPDATE ON public.team_races FOR EACH ROW EXECUTE FUNCTION public.team_touch();

ALTER TABLE public.team_social ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_races ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_social FROM anon;
REVOKE ALL ON public.team_races FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_social, public.team_races TO authenticated;

DROP POLICY IF EXISTS team_social_auth ON public.team_social;
CREATE POLICY team_social_auth ON public.team_social FOR ALL TO authenticated
    USING (public.team_area_on()) WITH CHECK (public.team_area_on());
DROP POLICY IF EXISTS team_races_auth ON public.team_races;
CREATE POLICY team_races_auth ON public.team_races FOR ALL TO authenticated
    USING (public.team_area_on()) WITH CHECK (public.team_area_on());
