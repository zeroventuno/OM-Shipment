-- ============================================================================
-- Proforma IMP: entrega em outro endereço (2026-12-29)
--
-- A Officine Mattio continua importadora; ship_to é onde a mercadoria é
-- entregue, quando não é na sede: { name, address, postal_code, city, country,
-- tax_id, contact, phone, email }. Vazio = na Officine Mattio.
-- ============================================================================

ALTER TABLE public.import_documents ADD COLUMN IF NOT EXISTS ship_to JSONB;

CREATE OR REPLACE FUNCTION public.issue_import_document(doc jsonb)
 RETURNS import_documents
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    d_id   UUID := NULLIF(doc->>'id', '')::UUID;
    r      public.import_documents;
    total  NUMERIC := 0;
    item   JSONB;
    dest   JSONB := CASE WHEN jsonb_typeof(doc->'ship_to') = 'object' THEN doc->'ship_to' END;
BEGIN
    IF jsonb_typeof(doc->'shipper') <> 'object' OR NULLIF(trim(doc->'shipper'->>'name'), '') IS NULL THEN
        RAISE EXCEPTION 'shipper name is required' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(COALESCE(doc->'items', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(doc->'items', '[]'::jsonb)) = 0 THEN
        RAISE EXCEPTION 'at least one item' USING ERRCODE = '22023';
    END IF;
    IF dest IS NOT NULL AND (NULLIF(trim(dest->>'name'), '') IS NULL OR NULLIF(trim(dest->>'address'), '') IS NULL
                             OR NULLIF(trim(dest->>'city'), '') IS NULL OR NULLIF(trim(dest->>'country'), '') IS NULL) THEN
        RAISE EXCEPTION 'delivery address is incomplete' USING ERRCODE = '22023';
    END IF;
    FOR item IN SELECT * FROM jsonb_array_elements(doc->'items') LOOP
        total := total + COALESCE(NULLIF(item->>'qty', '')::NUMERIC, 0) * COALESCE(NULLIF(item->>'unit_value', '')::NUMERIC, 0);
    END LOOP;

    IF d_id IS NOT NULL THEN
        UPDATE import_documents SET
            issued_on   = COALESCE(NULLIF(doc->>'issued_on', '')::DATE, issued_on),
            shipment_id = NULLIF(doc->>'shipment_id', '')::UUID,
            customer_id = NULLIF(doc->>'customer_id', '')::UUID,
            shipper     = doc->'shipper',
            -- quem não manda o campo (tela antiga) não apaga a entrega gravada
            ship_to     = CASE WHEN doc ? 'ship_to' THEN dest ELSE ship_to END,
            items       = doc->'items',
            parcels     = COALESCE(doc->'parcels', '[]'::jsonb),
            reason      = NULLIF(trim(doc->>'reason'), ''),
            notes       = NULLIF(trim(doc->>'notes'), ''),
            returned    = COALESCE((doc->>'returned')::BOOLEAN, true),
            total_value = round(total, 2),
            updated_at  = now()
        WHERE id = d_id
        RETURNING * INTO r;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'document not found' USING ERRCODE = '22023';
        END IF;
        RETURN r;
    END IF;

    -- Um por vez: dois documentos emitidos ao mesmo tempo não pegam o mesmo número.
    LOCK TABLE import_documents IN SHARE ROW EXCLUSIVE MODE;
    INSERT INTO import_documents (number, issued_on, shipment_id, customer_id, shipper, ship_to, items, parcels, reason, notes, returned, total_value)
    VALUES (
        COALESCE((SELECT max(number) FROM import_documents), 0) + 1,
        COALESCE(NULLIF(doc->>'issued_on', '')::DATE, (now() AT TIME ZONE 'Europe/Rome')::date),
        NULLIF(doc->>'shipment_id', '')::UUID,
        NULLIF(doc->>'customer_id', '')::UUID,
        doc->'shipper',
        dest,
        doc->'items',
        COALESCE(doc->'parcels', '[]'::jsonb),
        NULLIF(trim(doc->>'reason'), ''),
        NULLIF(trim(doc->>'notes'), ''),
        COALESCE((doc->>'returned')::BOOLEAN, true),
        round(total, 2))
    RETURNING * INTO r;
    RETURN r;
END;
$function$;
