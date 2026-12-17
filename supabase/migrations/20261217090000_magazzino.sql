-- ============================================================================
-- Magazzino: fatture dei fornitori (carico merce).
--
-- O Cristiano sobe o PDF da fatura (digital ou digitalizada). O Gestionale lê
-- fornecedor, número, data, moeda, total e as linhas; ele confere, informa o
-- câmbio e gera o Excel para importar no Mexal (uma linha por linha da fatura)
-- e o PDF de conferência das caixas (itens somados por família).
--
-- O PDF original fica no bucket privado "invoices" só enquanto a fatura é
-- trabalhada: ao marcar como caricata, o arquivo é apagado (os dados ficam).
--
-- Linhas em JSONB: [{"pos","code","description","family","qty","unit_price","amount","hs","origin"}]
-- Câmbio no padrão italiano: quantas unidades da moeda valem 1 € (USD 1,17);
-- valor em € = valor na moeda / câmbio.
--
-- Pode ser rodado de novo sem estragar nada.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.purchase_invoices (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    supplier       TEXT CHECK (supplier IS NULL OR length(supplier) <= 200),
    invoice_number TEXT CHECK (invoice_number IS NULL OR length(invoice_number) <= 80),
    invoice_date   DATE,
    currency       TEXT NOT NULL DEFAULT 'EUR' CHECK (currency ~ '^[A-Z]{3}$'),
    total          NUMERIC(14, 2),
    exchange_rate  NUMERIC(14, 6) CHECK (exchange_rate IS NULL OR exchange_rate > 0),
    -- pedido, DDT, volumes, pesos, pagamento, resa…
    meta           JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(meta) = 'object'),
    lines          JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) <= 2000),
    status         TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'review', 'done')),
    read_by        TEXT CHECK (read_by IS NULL OR read_by IN ('text', 'ai', 'manual')),
    file_path      TEXT,
    file_name      TEXT,
    notes          TEXT,
    created_by     UUID DEFAULT auth.uid(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    done_at        TIMESTAMPTZ
);
COMMENT ON TABLE public.purchase_invoices IS 'Magazzino: fatture fornitori lette dal PDF, per il carico nel Mexal e il controllo delle scatole.';

-- A mesma fatura não entra duas vezes.
CREATE UNIQUE INDEX IF NOT EXISTS purchase_invoices_unique_number
    ON public.purchase_invoices (lower(btrim(supplier)), lower(btrim(invoice_number)))
    WHERE supplier IS NOT NULL AND invoice_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS purchase_invoices_created_idx ON public.purchase_invoices (created_at DESC);

CREATE OR REPLACE FUNCTION public.purchase_invoices_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := now();
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    IF NEW.status = 'done' AND OLD.status <> 'done' THEN
        NEW.done_at := now();
    ELSIF NEW.status <> 'done' THEN
        NEW.done_at := NULL;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.purchase_invoices_touch() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS purchase_invoices_touch ON public.purchase_invoices;
CREATE TRIGGER purchase_invoices_touch BEFORE UPDATE ON public.purchase_invoices
    FOR EACH ROW EXECUTE FUNCTION public.purchase_invoices_touch();

ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.purchase_invoices FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_invoices TO authenticated;
DROP POLICY IF EXISTS "purchase_invoices_authenticated_full_access" ON public.purchase_invoices;
CREATE POLICY "purchase_invoices_authenticated_full_access" ON public.purchase_invoices
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Nome de cada família pelo começo da descrição (FC → Guarniture, ED → …).
CREATE TABLE IF NOT EXISTS public.item_families (
    prefix     TEXT PRIMARY KEY CHECK (prefix ~ '^[A-Z0-9]{1,12}$'),
    label      TEXT NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 80),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.item_families IS 'Magazzino: nome della famiglia per il prefisso della descrizione (FC, ED…).';
ALTER TABLE public.item_families ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.item_families FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.item_families TO authenticated;
DROP POLICY IF EXISTS "item_families_authenticated_full_access" ON public.item_families;
CREATE POLICY "item_families_authenticated_full_access" ON public.item_families
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Arquivos das faturas: privados, só PDF e imagens, até 20 MB.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('invoices', 'invoices', false, 20971520, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "invoices_auth_select" ON storage.objects;
DROP POLICY IF EXISTS "invoices_auth_insert" ON storage.objects;
DROP POLICY IF EXISTS "invoices_auth_delete" ON storage.objects;
CREATE POLICY "invoices_auth_select" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'invoices');
CREATE POLICY "invoices_auth_insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'invoices');
CREATE POLICY "invoices_auth_delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'invoices');

-- Nova área "magazzino" no painel Accessi (ligada por padrão, como as outras).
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
    ELSIF area IN ('spedizioni', 'assistenza', 'garanzie', 'richieste', 'clienti', 'referenti', 'report', 'magazzino') AND level IN ('on', 'off') THEN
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
