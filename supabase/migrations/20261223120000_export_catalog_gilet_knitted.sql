-- OM Gilet: tecido de malha, confirmado pelo Cristiano em 23/12/2026.
-- O HS 6102.30 fica confirmado; falta só a composição exata.
UPDATE public.export_catalog SET
    description_en = 'Knitted sleeveless cycling wind vest, synthetic fibres, lightweight windproof membrane',
    hs_note = 'Tessuto a maglia (confermato 23/12/2026). Unisex → voce donna (nota 9 cap. 61), fibre sintetiche. Composizione esatta da completare.',
    verified = true,
    updated_at = now()
WHERE item = 'OM Gilet (antivento leggero)';
