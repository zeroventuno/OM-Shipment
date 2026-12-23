-- OM Zaino: feito na Itália, superfície externa de tecido (confirmado pelo
-- Cristiano em 23/12/2026). CN 4202 92 91: mochilas com exterior têxtil.
UPDATE public.export_catalog SET
    description_en = 'Roll-top backpack, outer surface of synthetic textile fabric, approx. 15 litres, front zip pocket',
    cn_code = '4202 92 91',
    origin = 'Italy',
    hs_note = 'Zaino con superficie esterna in tessuto, prodotto in Italia (confermato 23/12/2026).',
    composition = 'Esterno in tessuto sintetico con finitura gommata',
    verified = true,
    updated_at = now()
WHERE item = 'OM Zaino (backpack)';
