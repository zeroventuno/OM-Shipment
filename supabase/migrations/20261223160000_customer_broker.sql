-- ============================================================================
-- Broker intermediário e endereço da fatura do cliente (2026-12-23)
--
-- Há clientes que compram num país e recebem por um broker em outro. O broker
-- é um dos endereços da ficha (o nome dele é o nome do endereço):
--   broker_address_id  endereço do broker; vazio = não usamos broker
--   broker_delivery    a mercadoria é entregue no broker (senão ele só cuida
--                      da alfândega e a entrega é no cliente)
--   billing_address_id endereço marcado para a fatura; vazio = o principal da
--                      ficha. Antes a marca só copiava o endereço para o
--                      principal e se perdia quando ele mudava.
-- Os documentos de exportação leem estes campos. A união de cadastros
-- (merge_customers) passa a levar o broker junto.
-- ============================================================================

ALTER TABLE public.customers
    ADD COLUMN IF NOT EXISTS broker_address_id UUID REFERENCES public.customer_addresses(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS broker_delivery BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS billing_address_id UUID REFERENCES public.customer_addresses(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.merge_customers(main_id uuid, other_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    main      customers%ROWTYPE;
    o         customers%ROWTYPE;
    others    UUID[];
    n_addr    INT;
    n_req     INT;
    n_dup     INT;
BEGIN
    others := ARRAY(SELECT DISTINCT x FROM unnest(other_ids) x WHERE x IS NOT NULL AND x <> main_id);
    IF array_length(others, 1) IS NULL THEN
        RAISE EXCEPTION 'Nenhum cadastro para unir';
    END IF;
    SELECT * INTO main FROM customers WHERE id = main_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cliente principal não encontrado'; END IF;
    IF (SELECT count(*) FROM customers WHERE id = ANY (others)) <> array_length(others, 1) THEN
        RAISE EXCEPTION 'Algum cadastro para unir não existe mais';
    END IF;

    FOR o IN SELECT c.* FROM unnest(others) WITH ORDINALITY u(id, pos) JOIN customers c ON c.id = u.id ORDER BY u.pos LOOP
        IF NULLIF(trim(main.address_line1), '') IS NULL AND NULLIF(trim(o.address_line1), '') IS NOT NULL THEN
            main.address_line1 := o.address_line1; main.address_line2 := o.address_line2; main.address_line3 := o.address_line3;
            main.postal_code := o.postal_code; main.city := o.city; main.region := o.region;
            main.country := COALESCE(NULLIF(main.country, ''), o.country);
            main.billing_address_id := COALESCE(main.billing_address_id, o.billing_address_id);
        END IF;
        IF main.broker_address_id IS NULL AND o.broker_address_id IS NOT NULL THEN
            main.broker_address_id := o.broker_address_id;
            main.broker_delivery   := o.broker_delivery;
        END IF;
        main.country      := COALESCE(NULLIF(trim(main.country), ''), o.country);
        main.contact_name := COALESCE(NULLIF(trim(main.contact_name), ''), o.contact_name);
        main.phone        := COALESCE(NULLIF(trim(main.phone), ''), o.phone);
        main.email        := COALESCE(NULLIF(trim(main.email), ''), o.email);
        main.tax_id       := COALESCE(NULLIF(trim(main.tax_id), ''), o.tax_id);
        IF NULLIF(trim(o.notes), '') IS NOT NULL AND position(trim(o.notes) IN COALESCE(main.notes, '')) = 0 THEN
            main.notes := concat_ws(E'\n', NULLIF(trim(main.notes), ''), trim(o.notes));
        END IF;
    END LOOP;

    UPDATE customers SET
        address_line1 = main.address_line1, address_line2 = main.address_line2, address_line3 = main.address_line3,
        postal_code = main.postal_code, city = main.city, region = main.region, country = main.country,
        contact_name = main.contact_name, phone = main.phone, email = main.email, tax_id = main.tax_id, notes = main.notes,
        broker_address_id = main.broker_address_id, broker_delivery = main.broker_delivery,
        billing_address_id = main.billing_address_id
    WHERE id = main_id;

    -- Apelidos: nomes dos outros e os apelidos que eles já tinham.
    INSERT INTO customer_aliases (customer_id, name)
    SELECT DISTINCT ON (name_key(n)) main_id, n FROM (
        SELECT name AS n FROM customers WHERE id = ANY (others)
        UNION ALL
        SELECT name FROM customer_aliases WHERE customer_id = ANY (others)
    ) z
    WHERE name_key(n) <> name_key(main.name)
    ON CONFLICT DO NOTHING;

    -- Endereços de entrega
    UPDATE customer_addresses SET customer_id = main_id, is_default = false WHERE customer_id = ANY (others);
    GET DIAGNOSTICS n_addr = ROW_COUNT;
    WITH ranked AS (
        SELECT id, row_number() OVER (
            PARTITION BY name_key(address_line1), name_key(postal_code), name_key(city), name_key(country)
            -- o endereço do broker e o da fatura nunca são o repetido que sai
            ORDER BY (id IS NOT DISTINCT FROM main.broker_address_id) DESC, (id IS NOT DISTINCT FROM main.billing_address_id) DESC, is_default DESC, created_at
        ) AS rn
        FROM customer_addresses WHERE customer_id = main_id
    )
    DELETE FROM customer_addresses WHERE id IN (SELECT id FROM ranked WHERE rn > 1);
    GET DIAGNOSTICS n_dup = ROW_COUNT;
    IF NOT EXISTS (SELECT 1 FROM customer_addresses WHERE customer_id = main_id AND is_default) THEN
        UPDATE customer_addresses SET is_default = true
        WHERE id = (SELECT id FROM customer_addresses WHERE customer_id = main_id ORDER BY created_at LIMIT 1);
    END IF;

    -- Pedidos de envio
    UPDATE shipment_requests SET customer_id = main_id WHERE customer_id = ANY (others);
    GET DIAGNOSTICS n_req = ROW_COUNT;

    -- Faturas de importação continuam ligadas ao cliente que ficou.
    UPDATE import_documents SET customer_id = main_id WHERE customer_id = ANY (others);

    DELETE FROM customers WHERE id = ANY (others);

    RETURN jsonb_build_object('merged', array_length(others, 1), 'addresses_moved', n_addr - n_dup,
                              'addresses_duplicate', n_dup, 'requests', n_req);
END;
$function$;
