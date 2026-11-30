-- ============================================================================
-- Assistenza: categoria da pratica (2026-11-30)
--
-- cliente  assistenza a un cliente (tutte le pratiche esistenti)
-- omcc     bici degli atleti del team OM.CC (lavoro interno, non addebitato)
--
-- Può essere rieseguito senza rompere nulla.
-- ============================================================================

ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'cliente';
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tickets_category_check') THEN
        ALTER TABLE public.tickets ADD CONSTRAINT tickets_category_check CHECK (category IN ('cliente', 'omcc'));
    END IF;
END $$;
COMMENT ON COLUMN public.tickets.category IS 'cliente = assistenza a un cliente; omcc = bici del team OM.CC.';
