-- ============================================================================
-- Catálogo de exportação: seis produtos da loja que faltavam (2026-12-23)
--
-- Composição das páginas do produto em officinemattio.com. O que o site não
-- informa (tecido do gilet e da canotta, material e origem do zaino) fica com
-- verified = false. Códigos: SKU da loja (6 primeiros dígitos) e, na Unica
-- manga curta, JE08 (código do artigo no Mexal). Pode ser reexecutada.
-- ============================================================================

INSERT INTO public.export_catalog
    (section, item, description_en, hs_code, cn_code, hs_ref, hs_note, verified, origin, sort_order, composition, shop_url, erp_codes)
SELECT 'shop', v.* FROM (VALUES
    ('OM Unica Jersey (maglia manica corta)',
     'Knitted short-sleeve cycling jersey, 100% polyester, full-length front zip, three rear pockets',
     '6110.30', '6110 30 99', 42, 'Stessa voce delle altre maglie OM. Unisex → voce donna.', true, 'Italy', 525,
     '100% poliestere', '/p/officine-mattio/om-unica-jersey-terracotta-xxs', ARRAY['631283', 'JE08']),
    ('OM Jersey Marmo (maglia manica corta)',
     'Knitted short-sleeve cycling jersey, 70% polyamide, 30% elastane, full-length front zip, three rear pockets',
     '6110.30', '6110 30 99', 42, 'Stessa voce delle altre maglie OM. Unisex → voce donna.', true, 'Italy', 526,
     '70% poliammide, 30% elastomero', '/p/officine-mattio/om-jersey-marmo-avatar-marmo-xxs', ARRAY['128586']),
    ('OM Pantaloncino (salopette)',
     'Knitted cycling bib shorts, 41% polyamide, 38% polyester, 21% elastane, with padded insert',
     '6104.63', '6104 63 00', 45, 'Stessa voce della Bib Team. Unisex → voce donna.', true, 'Italy', 535,
     '41% poliammide, 38% poliestere, 21% elastan', '/p/officine-mattio/om-pantaloncino-grigio-scuro-xxs', ARRAY['796380']),
    ('OM Gilet (antivento leggero)',
     'Sleeveless cycling wind vest, synthetic fibres, lightweight windproof membrane',
     '6102.30', NULL, NULL, 'Voce del Gilet Team, valida solo se il tessuto è a maglia; se è tessuto (non a maglia) passa al capitolo 62. Composizione da verificare.', false, 'Italy', 545,
     'Da verificare: il sito non la indica', '/p/officine-mattio/om-gilet-nero-xs', ARRAY['265468']),
    ('OM Canotta (canottiera intima, baselayer)',
     'Knitted sleeveless cycling base layer (singlet), synthetic fibres',
     '6109.90', '6109 90 20', 49, 'Canottiera a maglia di fibre sintetiche (tessuto Octago). Composizione da verificare: se è cotone la voce è 6109.10.', false, 'Italy', 645,
     'Da verificare: il sito non la indica', '/p/officine-mattio/om-canotta-bianco', ARRAY['228664']),
    ('OM Zaino (backpack)',
     'Roll-top backpack, synthetic material, approx. 15 litres, front zip pocket',
     '4202.92', NULL, NULL, 'Zaino con superficie esterna in plastica o tessile. CN: 4202 92 11 se fogli di plastica, 4202 92 91 se tessile. Materiale e origine da confermare con il fornitore.', false, 'Da confermare con il fornitore', 655,
     'Materiale sintetico con finitura gommata (da precisare)', '/p/officine-mattio/om-zaino', ARRAY['790429'])
) AS v(item, description_en, hs_code, cn_code, hs_ref, hs_note, verified, origin, sort_order, composition, shop_url, erp_codes)
WHERE NOT EXISTS (SELECT 1 FROM public.export_catalog c WHERE c.item = v.item);
