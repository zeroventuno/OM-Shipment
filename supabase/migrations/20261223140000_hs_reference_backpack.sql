-- ============================================================================
-- Tabela HS: linha 69, mochila com exterior têxtil (2026-12-23)
--
-- Conferidos nas tarifas oficiais em 23/12/2026: GB (Trade Tariff), AU (ABF,
-- menos de 30 L) e CA (CBSA 2026, rucksacks). US 4202.92.31.20 (backpacks de
-- fibra sintética) veio de busca, sem acesso ao site da USITC. Os outros
-- países repetem a linha 65 (bolsa têxtil, mesma subposição 4202.92).
-- Liga o OM Zaino a esta linha. Pode ser reexecutada.
-- ============================================================================

INSERT INTO public.hs_reference (ref_no, category, product, description_en, hs6, cn8, taric, national, national_notes, notes)
VALUES (69, 'Accessories', 'Backpack, textile',
    'Backpack, outer surface of synthetic textile fabric, approx. 15 litres, roll-top closure, front zip pocket',
    '4202.92', '4202 92 91', '4202929190',
    '{"AU":"4202.92.90 41","BR":"4202.92.00","CA":"4202.92.20.90","CH":"4202.9200 000","CN":"4202920000","GB":"4202929190","JP":"4202.92-000","KR":"4202.92-2000","US":"4202.92.31.20"}',
    '{"AU":"Rucksack under 30 L; 30 L or more: 40","CA":"Knapsacks and rucksacks","KR":"Textile outer surface","US":"Outer surface of man-made fibres; other textiles: different code"}',
    'Outer surface of plastic sheeting: EU 4202 92 11, not this line.')
ON CONFLICT (ref_no) DO NOTHING;

UPDATE public.export_catalog SET hs_ref = 69, updated_at = now()
WHERE item = 'OM Zaino (backpack)' AND hs_ref IS NULL;
