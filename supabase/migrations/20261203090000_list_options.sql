-- ============================================================================
-- Liste modificabili dal gestionale (2026-12-03)
--
-- list_options: produttori, soluzioni, corrieri, portali, tipi di ordine.
--   value è il testo salvato in spedizioni e garanzie. Togliere una voce dalla
--   lista (active = false) non cambia i dati già salvati e si può annullare.
--   Le voci non si rinominano né si cancellano: i report contano per testo.
-- Può essere rieseguito senza rompere nulla.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.list_options (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    list       TEXT NOT NULL CHECK (list IN ('producer', 'solution', 'carrier', 'portal', 'order_type')),
    value      TEXT NOT NULL CHECK (btrim(value) <> '' AND length(value) <= 60),
    active     BOOLEAN NOT NULL DEFAULT true,
    sort_order INT NOT NULL DEFAULT 0,
    created_by UUID DEFAULT auth.uid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.list_options IS 'Voci delle liste di scelta: produttori, soluzioni, corrieri, portali, tipi di ordine.';
CREATE UNIQUE INDEX IF NOT EXISTS list_options_unique ON public.list_options (list, lower(btrim(value)));

ALTER TABLE public.list_options ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.list_options FROM anon, authenticated;
GRANT SELECT, INSERT ON public.list_options TO authenticated;
GRANT UPDATE (active) ON public.list_options TO authenticated;
DROP POLICY IF EXISTS list_options_read ON public.list_options;
CREATE POLICY list_options_read ON public.list_options FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS list_options_insert ON public.list_options;
CREATE POLICY list_options_insert ON public.list_options FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS list_options_update ON public.list_options;
CREATE POLICY list_options_update ON public.list_options FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

INSERT INTO public.list_options (list, value, sort_order)
SELECT l, v, (o * 10)::int FROM (VALUES
    ('producer', ARRAY['Barra','Pedemonte','Barra + Pedemonte','Univer','Univer + Barra','Sita','Sita + Barra','Carbon Tech','Carbon Tech + Barra','Barco','Barco + Barra']),
    ('solution', ARRAY['Pintura','Reparação + Pintura','Substituição']),
    ('carrier', ARRAY['TNT','Fedex','DHL','BRT','SDA','UPS']),
    ('portal', ARRAY['MBE','My Parcel','My DHL','BRT','Pallet / Truck','Spot / Last minute']),
    ('order_type', ARRAY['Bicycle','Frame Kit','Components','Warranty','Clothing/Accessories','Gift','Rental','Other'])
) AS s(l, vals), unnest(vals) WITH ORDINALITY AS u(v, o)
ON CONFLICT DO NOTHING;
