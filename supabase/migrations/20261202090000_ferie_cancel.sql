-- Cancelar férias: pelo link pessoal também as já aprovadas, enquanto não
-- começaram (depois disso só o escritório). Guarda quem cancelou e quando.
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS cancelled_by TEXT CHECK (cancelled_by IN ('employee', 'office'));

CREATE OR REPLACE FUNCTION public.ferie_form_cancel(token TEXT, request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e employees;
BEGIN
    e := ferie_form_auth(token);
    UPDATE leave_requests SET status = 'cancelled', cancelled_at = now(), cancelled_by = 'employee'
     WHERE id = request_id AND employee_id = e.id
       AND (status IN ('pending', 'proposed')
            OR (status = 'approved' AND start_date >= (now() AT TIME ZONE 'Europe/Rome')::date));
    IF NOT FOUND THEN
        RAISE EXCEPTION 'request not found' USING ERRCODE = 'P0002';
    END IF;
    RETURN jsonb_build_object('ok', true);
END;
$$;
