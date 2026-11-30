-- ============================================================================
-- OM.CC (Team atleti): acesso por nível, como Ferie (2026-11-30)
--
-- O time sai de Strumenti e vira item do menu, visível só a quem foi
-- autorizado no painel Accessi:
--   none    não vê (padrão para todo login)
--   view    vê atletas, custos, provas e social
--   manage  responsável: vê e altera tudo
-- O administrador do Gestionale começa como responsável.
--
-- Substitui o liga/desliga "team" de user_access.areas, que deixa de valer
-- (a chave antiga, se existir em algum login, é ignorada).
-- Pode ser rodado de novo sem estragar nada.
-- ============================================================================

ALTER TABLE public.user_access ADD COLUMN IF NOT EXISTS team TEXT NOT NULL DEFAULT 'none';
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_access_team_check') THEN
        ALTER TABLE public.user_access ADD CONSTRAINT user_access_team_check CHECK (team IN ('none', 'view', 'manage'));
    END IF;
END $$;

INSERT INTO public.user_access (user_id, team)
SELECT user_id, 'manage' FROM public.app_admins
ON CONFLICT (user_id) DO UPDATE SET team = 'manage' WHERE public.user_access.team = 'none';

CREATE OR REPLACE FUNCTION public.team_level()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE((SELECT team FROM user_access WHERE user_id = auth.uid()), 'none');
$$;
REVOKE ALL ON FUNCTION public.team_level() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_level() TO authenticated;

-- Tabelas do time: ler com view/manage, mudar só com manage
DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['team_athletes', 'team_costs', 'team_races', 'team_social'] LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_auth', t);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_read', t);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_write', t);
        EXECUTE format($p$CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.team_level() IN ('view', 'manage'))$p$, t || '_read', t);
        EXECUTE format($p$CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.team_level() = 'manage') WITH CHECK (public.team_level() = 'manage')$p$, t || '_write', t);
    END LOOP;
END $$;

DROP FUNCTION IF EXISTS public.team_area_on();

CREATE OR REPLACE FUNCTION public.my_access()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'admin', is_app_admin(),
        'ferie', ferie_level(),
        'team', team_level(),
        'areas', COALESCE((SELECT areas FROM user_access WHERE user_id = auth.uid()), '{}'::jsonb));
$$;

CREATE OR REPLACE FUNCTION public.access_admin_list()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    IF NOT is_app_admin() THEN
        RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'user_id', u.id, 'email', u.email, 'last_sign_in_at', u.last_sign_in_at,
            'admin', EXISTS (SELECT 1 FROM app_admins a WHERE a.user_id = u.id),
            'ferie', COALESCE(x.ferie, 'none'),
            'team', COALESCE(x.team, 'none'),
            'areas', COALESCE(x.areas, '{}'::jsonb)) ORDER BY u.email)
          FROM auth.users u LEFT JOIN user_access x ON x.user_id = u.id
    ), '[]'::jsonb);
END;
$$;

-- area = 'ferie' (none/view/approve), 'team' (none/view/manage) ou uma das áreas (on/off).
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
    ELSIF area = 'team' THEN
        IF level NOT IN ('none', 'view', 'manage') THEN
            RAISE EXCEPTION 'invalid access' USING ERRCODE = '22023';
        END IF;
        INSERT INTO user_access (user_id, team, updated_at, updated_by)
        VALUES (target, level, now(), auth.uid())
        ON CONFLICT (user_id) DO UPDATE SET team = EXCLUDED.team, updated_at = now(), updated_by = auth.uid();
    ELSIF area IN ('spedizioni', 'assistenza', 'garanzie', 'richieste', 'clienti', 'referenti', 'report') AND level IN ('on', 'off') THEN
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
