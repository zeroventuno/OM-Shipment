-- ============================================================================
-- NFC sai do Gestionale (2026-12-01)
--
-- O piloto NFC (chips /t/<code> e perfil de emergência) virou o VENTUNO ID,
-- produto próprio com repositório e banco separados. Aqui ele saiu do código
-- (telas, rotas, tag.html) e agora sai do banco: tabelas nfc_* (com o único
-- perfil de emergência e os 5 chips, nenhum gravado) e as funções nfc_*.
-- Nada de fora do NFC aponta para estas tabelas.
--
-- Os dados apagados não voltam: o histórico fica só no git (migrations
-- 20261119090000_nfc_tags e 20261121090000_nfc_admins).
-- Pode ser rodado de novo sem estragar nada.
-- ============================================================================

DO $$
DECLARE f RECORD;
BEGIN
    FOR f IN
        SELECT p.oid::regprocedure AS sig
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname LIKE 'nfc\_%'
    LOOP
        EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', f.sig);
    END LOOP;
END $$;

DROP TABLE IF EXISTS public.nfc_scans CASCADE;
DROP TABLE IF EXISTS public.nfc_misses CASCADE;
DROP TABLE IF EXISTS public.nfc_tags CASCADE;
DROP TABLE IF EXISTS public.nfc_owners CASCADE;
DROP TABLE IF EXISTS public.nfc_admins CASCADE;
