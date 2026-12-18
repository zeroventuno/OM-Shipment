-- Magazzino: novo passo "checked" (controllata, falta subir no Mexal)
-- entre "review" (da controllare) e "done" (caricata nel Mexal).
DO $$
DECLARE c TEXT;
BEGIN
    SELECT conname INTO c FROM pg_constraint
     WHERE conrelid = 'public.purchase_invoices'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%status%' AND pg_get_constraintdef(oid) LIKE '%review%';
    IF c IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.purchase_invoices DROP CONSTRAINT %I', c);
    END IF;
END $$;
ALTER TABLE public.purchase_invoices
    ADD CONSTRAINT purchase_invoices_status_check CHECK (status IN ('new', 'review', 'checked', 'done'));
