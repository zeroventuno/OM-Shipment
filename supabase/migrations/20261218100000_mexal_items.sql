-- Magazzino: anagrafica articoli del Mexal (dall'Inventario Articoli esportato
-- in Excel/XML) e codici ricordati fattura → Mexal, per preparare l'import.

CREATE TABLE IF NOT EXISTS public.mexal_items (
    code        TEXT PRIMARY KEY CHECK (length(code) BETWEEN 1 AND 40),
    description TEXT NOT NULL DEFAULT '',
    um          TEXT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.mexal_items IS 'Magazzino: articoli del Mexal (codice e descrizione), caricati dall''Inventario Articoli.';
ALTER TABLE public.mexal_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mexal_items FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mexal_items TO authenticated;
DROP POLICY IF EXISTS "mexal_items_authenticated_full_access" ON public.mexal_items;
CREATE POLICY "mexal_items_authenticated_full_access" ON public.mexal_items
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- parts: [{ "code": "00.6118.674.003", "role": "arm" | "ring" | "item" }]
CREATE TABLE IF NOT EXISTS public.mexal_item_map (
    supplier_key  TEXT NOT NULL CHECK (supplier_key = lower(btrim(supplier_key)) AND length(supplier_key) BETWEEN 1 AND 200),
    supplier_code TEXT NOT NULL CHECK (length(btrim(supplier_code)) BETWEEN 1 AND 60),
    parts         JSONB NOT NULL CHECK (jsonb_typeof(parts) = 'array' AND jsonb_array_length(parts) BETWEEN 1 AND 4),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (supplier_key, supplier_code)
);
COMMENT ON TABLE public.mexal_item_map IS 'Magazzino: codice del fornitore → articolo/i del Mexal (es. guarnitura RED = pedivella + corona).';
ALTER TABLE public.mexal_item_map ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mexal_item_map FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mexal_item_map TO authenticated;
DROP POLICY IF EXISTS "mexal_item_map_authenticated_full_access" ON public.mexal_item_map;
CREATE POLICY "mexal_item_map_authenticated_full_access" ON public.mexal_item_map
    FOR ALL TO authenticated USING (true) WITH CHECK (true);
