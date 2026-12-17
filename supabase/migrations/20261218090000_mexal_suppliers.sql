-- Magazzino: conto del fornitore nel Mexal, per generare i CSV di import
-- (Servizi > Trasferimento archivi > Import CSV > Movimenti di magazzino).
-- La chiave è il nome del fornitore come lo legge il Gestionale, in minuscolo.

CREATE TABLE IF NOT EXISTS public.mexal_suppliers (
    supplier_key TEXT PRIMARY KEY CHECK (supplier_key = lower(btrim(supplier_key)) AND length(supplier_key) BETWEEN 1 AND 200),
    account      TEXT NOT NULL CHECK (account ~ '^[0-9]{1,12}$'),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.mexal_suppliers IS 'Magazzino: codice conto del fornitore nel Mexal (es. SRAM = 60100358).';
ALTER TABLE public.mexal_suppliers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mexal_suppliers FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mexal_suppliers TO authenticated;
DROP POLICY IF EXISTS "mexal_suppliers_authenticated_full_access" ON public.mexal_suppliers;
CREATE POLICY "mexal_suppliers_authenticated_full_access" ON public.mexal_suppliers
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- SRAM, dal BF 238857 esportato dal Mexal.
INSERT INTO public.mexal_suppliers (supplier_key, account)
VALUES ('sram corporation europe', '60100358')
ON CONFLICT (supplier_key) DO NOTHING;
