-- ============================================================================
-- OM BOX: cada peça na sua linha e valor dividido em partes iguais (2026-12-23)
--
-- Regra do Cristiano: a fatura com uma caixa vira a lista das peças, com o
-- preço da caixa dividido igualmente e o total igual ao da fatura. Sai o peso
-- (share) e a 2 BIBS passa a ter duas linhas. Os SKU da loja entram como
-- código (sem o tamanho: 058640001001 → 058640001).
-- Só mexe nas três linhas criadas em 20261223090000.
-- ============================================================================

UPDATE public.export_catalog SET
    item = 'OM BOX 2 BIBS (2 bib / pantaloni, confezione promozionale)',
    hs_note = 'Una riga per capo (2 salopette), valore diviso in parti uguali. Modello e colore a sorpresa: controllare la composizione dei capi inseriti.',
    erp_codes = ARRAY['058640001'],
    components = '[{"description_en":"Knitted cycling bib shorts, synthetic fibres","hs_code":"6104.63","cn_code":"6104 63 00","hs_ref":45},
                   {"description_en":"Knitted cycling bib shorts, synthetic fibres","hs_code":"6104.63","cn_code":"6104 63 00","hs_ref":45}]'::jsonb,
    updated_at = now()
WHERE item = 'OM BOX 2 BIBS (confezione promozionale, 2 salopette)';

UPDATE public.export_catalog SET
    hs_note = 'Una riga per capo: maglia 6110.30, salopette 6104.63, valore diviso in parti uguali. Composizione da verificare.',
    erp_codes = ARRAY['058640002'],
    components = (SELECT jsonb_agg(c - 'share' - 'qty' ORDER BY n) FROM jsonb_array_elements(components) WITH ORDINALITY AS t(c, n)),
    updated_at = now()
WHERE item = 'OM BOX IRIDE Jersey + Bib (confezione promozionale, maglia e salopette)' AND erp_codes = '{}';

UPDATE public.export_catalog SET
    hs_note = 'Una riga per capo: gilet 6102.30, maglia 6110.30, salopette 6104.63, valore diviso in parti uguali.',
    erp_codes = ARRAY['058640003'],
    components = (SELECT jsonb_agg(c - 'share' - 'qty' ORDER BY n) FROM jsonb_array_elements(components) WITH ORDINALITY AS t(c, n)),
    updated_at = now()
WHERE item = 'OM BOX Divisa Team OM.CC (confezione promozionale, gilet, maglia e salopette)' AND erp_codes = '{}';
