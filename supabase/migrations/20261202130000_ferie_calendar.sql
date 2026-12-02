-- Link secreto do mapa de férias para Google e Apple Calendar. Um por pessoa:
-- deixa de valer se ela perde o acesso a Ferie ou troca o link pessoal.
CREATE TABLE IF NOT EXISTS public.ferie_calendars (
    token       TEXT PRIMARY KEY,
    user_id     UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    employee_id UUID UNIQUE REFERENCES public.employees(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(user_id, employee_id) = 1)
);
ALTER TABLE public.ferie_calendars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ferie_calendars FROM PUBLIC, anon, authenticated;

-- Devolve (ou cria) o link de quem chama: pelo link pessoal ou pelo login.
CREATE OR REPLACE FUNCTION public.ferie_calendar_token(form_token TEXT DEFAULT NULL, renew BOOLEAN DEFAULT false)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_emp  UUID;
    v_user UUID;
    v_tok  TEXT;
BEGIN
    IF form_token IS NOT NULL THEN
        v_emp := (ferie_form_auth(form_token)).id;
    ELSE
        v_user := auth.uid();
        IF v_user IS NULL OR ferie_level() NOT IN ('view', 'approve') THEN
            RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
        END IF;
    END IF;
    IF renew THEN
        DELETE FROM ferie_calendars WHERE employee_id = v_emp OR user_id = v_user;
    END IF;
    INSERT INTO ferie_calendars (token, user_id, employee_id)
    VALUES (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_user, v_emp)
    ON CONFLICT DO NOTHING;
    SELECT token INTO v_tok FROM ferie_calendars WHERE employee_id = v_emp OR user_id = v_user;
    RETURN v_tok;
END;
$$;

-- Dados do calendário: quem está fora e a agenda, sem notas.
CREATE OR REPLACE FUNCTION public.ferie_calendar_data(cal_token TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    w_from DATE := current_date - 60;
    w_to   DATE := current_date + 400;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ferie_calendars c
          LEFT JOIN employees e ON e.id = c.employee_id
          LEFT JOIN user_access u ON u.user_id = c.user_id
         WHERE c.token = cal_token
           AND ((e.active AND e.link_token IS NOT NULL) OR u.ferie IN ('view', 'approve'))) THEN
        RAISE EXCEPTION 'invalid or disabled link' USING ERRCODE = '28000';
    END IF;
    RETURN jsonb_build_object(
        'leaves', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', r.id, 'name', e.name, 'start_date', r.start_date, 'end_date', r.end_date,
                   'part', r.part, 'hours', r.hours, 'status', r.status) ORDER BY r.start_date)
              FROM leave_requests r JOIN employees e ON e.id = r.employee_id AND e.active
             WHERE r.status IN ('approved', 'pending', 'proposed') AND r.start_date <= w_to AND r.end_date >= w_from), '[]'::jsonb),
        'events', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'title', a.title, 'start_date', a.start_date, 'end_date', a.end_date,
                   'start_time', a.start_time, 'end_time', a.end_time, 'sector', s.name, 'van', v.name,
                   'people', (SELECT string_agg(e.name, ', ' ORDER BY e.name) FROM employees e WHERE e.id = ANY (a.employee_ids) AND e.active)) ORDER BY a.start_date)
              FROM agenda_events a
              LEFT JOIN sectors s ON s.id = a.sector
              LEFT JOIN vans v ON v.id = a.van_id
             WHERE a.start_date <= w_to AND a.end_date >= w_from), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.ferie_calendar_revoke()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    DELETE FROM ferie_calendars WHERE employee_id = NEW.id;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS employees_calendar_revoke ON public.employees;
CREATE TRIGGER employees_calendar_revoke AFTER UPDATE OF link_token ON public.employees
    FOR EACH ROW WHEN (OLD.link_token IS DISTINCT FROM NEW.link_token) EXECUTE FUNCTION public.ferie_calendar_revoke();

REVOKE ALL ON FUNCTION public.ferie_calendar_revoke() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ferie_calendar_token(TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ferie_calendar_data(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ferie_calendar_token(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ferie_calendar_data(TEXT) TO anon, authenticated;
