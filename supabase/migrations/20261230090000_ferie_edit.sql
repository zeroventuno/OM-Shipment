-- Editar o próprio pedido pelo link pessoal, mesmo já aprovado (enquanto não
-- começou). Qualquer mudança volta o pedido para "pending": a aprovação valia
-- para as datas antigas. edited_from guarda o que estava aprovado antes, para o
-- escritório comparar.
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS edited_from JSONB;

-- Regras de um pedido, iguais para o novo e para a edição. except_id: o próprio
-- pedido editado, que não conta como sobreposição.
CREATE OR REPLACE FUNCTION public.ferie_check_request(e employees, r_start DATE, r_end DATE, r_part TEXT, r_hours NUMERIC, except_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    blk agenda_events;
BEGIN
    IF r_start IS NULL OR r_end IS NULL OR r_end < r_start
       OR r_start < current_date OR r_end > current_date + 400 OR r_end - r_start > 60 THEN
        RAISE EXCEPTION 'invalid dates' USING ERRCODE = '22023';
    END IF;
    IF r_part NOT IN ('full', 'am', 'pm') OR (r_part <> 'full' AND r_start <> r_end) THEN
        RAISE EXCEPTION 'invalid part of day' USING ERRCODE = '22023';
    END IF;
    -- horas de permesso: só com manhã ou tarde, de 0,5 em 0,5, até 8
    IF r_hours IS NOT NULL AND (r_part = 'full' OR r_hours <= 0 OR r_hours > 8 OR r_hours * 2 <> trunc(r_hours * 2)) THEN
        RAISE EXCEPTION 'invalid hours' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM leave_requests r
                WHERE r.employee_id = e.id AND r.status IN ('pending', 'approved', 'proposed')
                  AND r.id IS DISTINCT FROM except_id
                  AND r.start_date <= r_end AND r.end_date >= r_start) THEN
        RAISE EXCEPTION 'overlaps another request' USING ERRCODE = '23P01';
    END IF;
    blk := ferie_blocking_event(e, r_start, r_end);
    IF blk.id IS NOT NULL THEN
        RAISE EXCEPTION 'blocked: % (% - %)', blk.title, to_char(blk.start_date, 'DD/MM/YYYY'), to_char(blk.end_date, 'DD/MM/YYYY')
            USING ERRCODE = 'P0001', HINT = 'blocked';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ferie_check_request(employees, DATE, DATE, TEXT, NUMERIC, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ferie_form_submit(token TEXT, request JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e       employees;
    r_start DATE := NULLIF(trim(coalesce(request->>'start_date', '')), '')::DATE;
    r_end   DATE := NULLIF(trim(coalesce(request->>'end_date', '')), '')::DATE;
    r_part  TEXT := coalesce(NULLIF(request->>'part', ''), 'full');
    r_hours NUMERIC := NULLIF(trim(coalesce(request->>'hours', '')), '')::NUMERIC;
    recent  INTEGER;
    new_id  UUID;
BEGIN
    e := ferie_form_auth(token);

    SELECT count(*) INTO recent FROM leave_requests
     WHERE employee_id = e.id AND created_at > now() - interval '1 hour';
    IF recent >= 10 THEN
        RAISE EXCEPTION 'too many requests, try again later' USING ERRCODE = '53400';
    END IF;
    PERFORM ferie_check_request(e, r_start, r_end, r_part, r_hours, NULL);

    INSERT INTO leave_requests (employee_id, start_date, end_date, part, hours, note)
    VALUES (e.id, r_start, r_end, r_part, r_hours, request_form_clean(request->>'note', 1000))
    RETURNING id INTO new_id;
    RETURN jsonb_build_object('id', new_id);
EXCEPTION
    WHEN invalid_text_representation OR datetime_field_overflow OR invalid_datetime_format THEN
        RAISE EXCEPTION 'invalid data' USING ERRCODE = '22023';
END;
$$;

CREATE OR REPLACE FUNCTION public.ferie_form_update(token TEXT, request_id UUID, request JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e       employees;
    r       leave_requests;
    r_start DATE := NULLIF(trim(coalesce(request->>'start_date', '')), '')::DATE;
    r_end   DATE := NULLIF(trim(coalesce(request->>'end_date', '')), '')::DATE;
    r_part  TEXT := coalesce(NULLIF(request->>'part', ''), 'full');
    r_hours NUMERIC := NULLIF(trim(coalesce(request->>'hours', '')), '')::NUMERIC;
    r_note  TEXT := request_form_clean(request->>'note', 1000);
BEGIN
    e := ferie_form_auth(token);
    -- os mesmos pedidos que a pessoa pode cancelar sozinha
    SELECT * INTO r FROM leave_requests
     WHERE id = request_id AND employee_id = e.id
       AND (status IN ('pending', 'proposed')
            OR (status = 'approved' AND start_date >= (now() AT TIME ZONE 'Europe/Rome')::date))
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'request not found' USING ERRCODE = 'P0002';
    END IF;
    -- salvar sem mudar nada não derruba a aprovação
    IF r.status <> 'proposed' AND (r.start_date, r.end_date, r.part, r.hours, NULLIF(r.note, ''))
         IS NOT DISTINCT FROM (r_start, r_end, r_part, r_hours, NULLIF(r_note, '')) THEN
        RETURN jsonb_build_object('id', r.id, 'status', r.status);
    END IF;
    PERFORM ferie_check_request(e, r_start, r_end, r_part, r_hours, r.id);

    UPDATE leave_requests
       SET start_date = r_start, end_date = r_end, part = r_part, hours = r_hours, note = r_note,
           status = 'pending', decided_by = NULL, decided_at = NULL, response_note = NULL,
           proposed_start = NULL, proposed_end = NULL, edited_at = now(),
           edited_from = CASE WHEN r.status = 'approved'
               THEN jsonb_build_object('start_date', r.start_date, 'end_date', r.end_date, 'part', r.part, 'hours', r.hours)
               -- segunda edição antes da resposta: continua valendo o último aprovado
               WHEN r.status = 'pending' THEN r.edited_from END
     WHERE id = r.id;
    RETURN jsonb_build_object('id', r.id, 'status', 'pending');
EXCEPTION
    WHEN invalid_text_representation OR datetime_field_overflow OR invalid_datetime_format THEN
        RAISE EXCEPTION 'invalid data' USING ERRCODE = '22023';
END;
$$;
REVOKE ALL ON FUNCTION public.ferie_form_update(TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ferie_form_update(TEXT, UUID, JSONB) TO anon, authenticated;
