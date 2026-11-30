-- ============================================================================
-- OM.CC: link pessoal do atleta (2026-11-30)
--
-- Como em Ferie, cada atleta recebe um link (/omcc/<token>), sem login, para:
--   - ver o próprio calendário de provas;
--   - propor provas que quer fazer (ficam "requested" até o responsável
--     aprovar ou recusar no Gestionale);
--   - cancelar uma proposta ainda não decidida;
--   - informar a colocação depois de uma prova aprovada.
-- O link só fala com as funções omcc_form_*; as tabelas continuam fechadas
-- a quem não tem nível OM.CC no painel Accessi.
--
-- team_races.status: requested | approved | rejected. As provas que já
-- existem (cadastradas pelo responsável) ficam approved.
-- Pode ser rodado de novo sem estragar nada.
-- ============================================================================

ALTER TABLE public.team_athletes ADD COLUMN IF NOT EXISTS link_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS team_athletes_link_token ON public.team_athletes (link_token) WHERE link_token IS NOT NULL;

ALTER TABLE public.team_races ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE public.team_races ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;
ALTER TABLE public.team_races ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'team_races_status_check') THEN
        ALTER TABLE public.team_races ADD CONSTRAINT team_races_status_check CHECK (status IN ('requested', 'approved', 'rejected'));
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Funções do link
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.omcc_form_auth(token TEXT)
RETURNS public.team_athletes
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    a public.team_athletes;
BEGIN
    SELECT * INTO a FROM public.team_athletes
     WHERE link_token = token AND length(coalesce(token, '')) >= 20 AND active;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid or disabled link' USING ERRCODE = '28000';
    END IF;
    RETURN a;
END;
$$;

-- O atleta e as provas dele (do começo do ano passado em diante).
CREATE OR REPLACE FUNCTION public.omcc_form_data(token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    a public.team_athletes;
BEGIN
    a := omcc_form_auth(token);
    RETURN jsonb_build_object(
        'athlete', jsonb_build_object('name', a.name, 'discipline', a.discipline),
        'races', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', r.id, 'race_date', r.race_date, 'name', r.name, 'location', r.location, 'category', r.category,
                'status', r.status, 'position', r.position, 'participants', r.participants, 'dnf', r.dnf,
                'entry_cost', r.entry_cost, 'notes', r.notes) ORDER BY r.race_date)
              FROM team_races r
             WHERE r.athlete_id = a.id AND r.race_date >= make_date(extract(year FROM current_date)::int - 1, 1, 1)
        ), '[]'::jsonb));
END;
$$;

-- Proposta de prova: { race_date, name, location?, category?, entry_cost?, notes? }
CREATE OR REPLACE FUNCTION public.omcc_form_submit(token TEXT, race JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    a public.team_athletes;
    d DATE;
    nm TEXT := left(btrim(coalesce(race->>'name', '')), 200);
    fee NUMERIC := 0;
    new_id UUID;
BEGIN
    a := omcc_form_auth(token);
    BEGIN
        d := (race->>'race_date')::date;
        fee := round(greatest(coalesce(nullif(race->>'entry_cost', '')::numeric, 0), 0), 2);
    EXCEPTION WHEN others THEN
        RAISE EXCEPTION 'invalid race' USING ERRCODE = '22023';
    END;
    IF d IS NULL OR nm = '' OR d < current_date OR d > current_date + 730 OR fee > 99999 THEN
        RAISE EXCEPTION 'invalid race' USING ERRCODE = '22023';
    END IF;
    IF (SELECT count(*) FROM team_races WHERE athlete_id = a.id AND status = 'requested') >= 40 THEN
        RAISE EXCEPTION 'too many requests' USING ERRCODE = '54000';
    END IF;
    INSERT INTO team_races (athlete_id, race_date, name, location, category, entry_cost, notes, status, requested_at, created_by)
    VALUES (a.id, d, nm, nullif(left(btrim(coalesce(race->>'location', '')), 200), ''),
            nullif(left(btrim(coalesce(race->>'category', '')), 100), ''), fee,
            nullif(left(btrim(coalesce(race->>'notes', '')), 1000), ''), 'requested', now(), NULL)
    RETURNING id INTO new_id;
    RETURN jsonb_build_object('id', new_id);
END;
$$;

-- Cancela uma proposta ainda não decidida.
CREATE OR REPLACE FUNCTION public.omcc_form_cancel(token TEXT, race_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    a public.team_athletes;
BEGIN
    a := omcc_form_auth(token);
    DELETE FROM team_races WHERE team_races.id = race_id AND team_races.athlete_id = a.id AND team_races.status = 'requested';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not found' USING ERRCODE = 'P0002';
    END IF;
    RETURN jsonb_build_object('ok', true);
END;
$$;

-- Resultado de uma prova aprovada que já aconteceu.
CREATE OR REPLACE FUNCTION public.omcc_form_result(token TEXT, race_id UUID, p_position INTEGER, p_participants INTEGER, p_dnf BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    a public.team_athletes;
BEGIN
    a := omcc_form_auth(token);
    IF (NOT coalesce(p_dnf, false) AND (p_position IS NULL OR p_position < 1 OR p_position > 100000))
       OR (p_participants IS NOT NULL AND (p_participants < 1 OR p_participants > 100000
           OR (NOT coalesce(p_dnf, false) AND p_participants < p_position))) THEN
        RAISE EXCEPTION 'invalid result' USING ERRCODE = '22023';
    END IF;
    UPDATE team_races
       SET position = CASE WHEN coalesce(p_dnf, false) THEN NULL ELSE p_position END,
           participants = p_participants, dnf = coalesce(p_dnf, false)
     WHERE team_races.id = race_id AND team_races.athlete_id = a.id AND status = 'approved' AND race_date <= current_date;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not found' USING ERRCODE = 'P0002';
    END IF;
    RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.omcc_form_auth(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.omcc_form_data(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.omcc_form_submit(TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.omcc_form_cancel(TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.omcc_form_result(TEXT, UUID, INTEGER, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.omcc_form_data(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.omcc_form_submit(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.omcc_form_cancel(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.omcc_form_result(TEXT, UUID, INTEGER, INTEGER, BOOLEAN) TO anon, authenticated;
