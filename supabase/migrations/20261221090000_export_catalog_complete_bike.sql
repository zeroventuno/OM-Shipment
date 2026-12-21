-- ============================================================================
-- Catálogo de exportação: bicicleta completa (2026-12-21)
--
-- Faltava o artigo principal. HS 8712.00 (bicicletas sem motor), CN
-- 8712 00 30 (com rolamentos de esferas), ligado à linha 1 de hs_reference
-- (bici da corsa completa, telaio in carbonio) para os códigos de cada país.
-- Pode ser reexecutada: não duplica a linha.
-- ============================================================================

INSERT INTO public.export_catalog (section, item, description_en, hs_code, hs_note, verified, origin, sort_order, cn_code, hs_ref)
SELECT 'shipped',
       'Bicicletta completa (complete bike)',
       'Road bicycle, complete, not motorised, carbon fibre frame and fork, 700c wheels with ball bearings, derailleur gears',
       '8712.00',
       'Codici nazionali secondo peso e ruote (es. USA 8712.00.25 sotto 16,3 kg; Cina 8712.0020 sotto 11 kg): vedi riferimento HS.',
       true,
       'Italia, se assemblata da Officine Mattio in Italia; altrimenti paese effettivo',
       5,
       '8712 00 30',
       1
WHERE NOT EXISTS (SELECT 1 FROM public.export_catalog WHERE item = 'Bicicletta completa (complete bike)');
