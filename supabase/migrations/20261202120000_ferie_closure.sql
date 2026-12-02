-- Férias: empresa fechada (tipo de evento, com ou sem desconto nas férias de
-- todos) e mínimo de pessoas presentes por setor.
ALTER TABLE public.agenda_events DROP CONSTRAINT IF EXISTS agenda_events_kind_check;
ALTER TABLE public.agenda_events ADD CONSTRAINT agenda_events_kind_check
    CHECK (kind IN ('block', 'meeting', 'travel', 'external', 'van', 'closure'));
ALTER TABLE public.agenda_events ADD COLUMN IF NOT EXISTS deducts_leave BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.sectors ADD COLUMN IF NOT EXISTS min_present INTEGER CHECK (min_present > 0);

CREATE OR REPLACE FUNCTION public.ferie_form_data(token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    e      employees;
    w_from DATE := current_date - 31;
    w_to   DATE := current_date + 400;
BEGIN
    e := ferie_form_auth(token);
    RETURN jsonb_build_object(
        'me', jsonb_build_object('id', e.id, 'name', e.name, 'first_name', e.first_name, 'last_name', e.last_name,
            'primary_sector', e.primary_sector, 'secondary_sector', e.secondary_sector),
        'name_order', COALESCE((SELECT value FROM app_settings WHERE key = 'ferie.name_order'), '"first_last"'::jsonb),
        'sectors', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'sort_order', s.sort_order, 'active', s.active, 'min_present', s.min_present)
                   ORDER BY s.sort_order, s.name)
              FROM sectors s), '[]'::jsonb),
        'requests', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', r.id, 'start_date', r.start_date, 'end_date', r.end_date, 'part', r.part, 'hours', r.hours,
                'note', r.note, 'status', r.status, 'proposed_start', r.proposed_start,
                'proposed_end', r.proposed_end, 'response_note', r.response_note,
                'created_at', r.created_at) ORDER BY r.start_date DESC)
              FROM leave_requests r
             WHERE r.employee_id = e.id AND r.end_date >= current_date - 365), '[]'::jsonb),
        'employees', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'first_name', x.first_name, 'last_name', x.last_name,
                'primary_sector', x.primary_sector, 'secondary_sector', x.secondary_sector) ORDER BY x.name)
              FROM employees x WHERE x.active), '[]'::jsonb),
        'leaves', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', r.id, 'employee_id', r.employee_id, 'start_date', r.start_date,
                'end_date', r.end_date, 'part', r.part, 'hours', r.hours, 'status', r.status))
              FROM leave_requests r JOIN employees x ON x.id = r.employee_id AND x.active
             WHERE r.status IN ('pending', 'approved', 'proposed')
               AND r.start_date <= w_to AND r.end_date >= w_from), '[]'::jsonb),
        'events', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', a.id, 'kind', a.kind, 'title', a.title, 'start_date', a.start_date,
                'end_date', a.end_date, 'start_time', a.start_time, 'end_time', a.end_time,
                'sector', a.sector, 'employee_ids', a.employee_ids, 'van_id', a.van_id,
                'booked_by', a.booked_by, 'parent_id', a.parent_id, 'deducts_leave', a.deducts_leave, 'mine', a.booked_by = e.id))
              FROM agenda_events a
             WHERE a.start_date <= w_to
               -- fechamentos antigos: entram na conta de dias dos pedidos do ano
               AND (a.end_date >= w_from OR (a.kind = 'closure' AND a.end_date >= current_date - 400))), '[]'::jsonb),
        'vans', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'plate', v.plate) ORDER BY v.sort_order, v.name)
              FROM vans v WHERE v.active), '[]'::jsonb)
    );
END;
$function$;
