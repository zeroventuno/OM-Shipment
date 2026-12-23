-- ============================================================================
-- Catálogo de exportação: as três OM BOX da loja (2026-12-23)
--
-- Uma caixa promocional é declarada pelas peças que contém: cada tipo de peça
-- vai numa linha, com o seu HS. A coluna components guarda essas peças; a tela
-- abre a caixa em várias linhas quando ela é escolhida.
--   components: [{ description_en, hs_code, cn_code, hs_ref, qty, share }]
--   share = peso da peça na divisão do preço da caixa.
-- Nas caixas com HS diferentes, hs_code fica vazio de propósito: a linha
-- inteira nunca sai com o código de uma peça só.
-- Pode ser reexecutada: não duplica as linhas.
-- ============================================================================

ALTER TABLE public.export_catalog ADD COLUMN IF NOT EXISTS components jsonb;

INSERT INTO public.export_catalog
    (section, item, description_en, hs_code, cn_code, hs_ref, hs_note, verified, origin, sort_order, composition, shop_url, components)
SELECT 'shop', v.item, v.description_en, v.hs_code, v.cn_code, v.hs_ref, v.hs_note, false, 'Italy', v.sort_order, v.composition, v.shop_url, v.components::jsonb
FROM (VALUES
    ('OM BOX 2 BIBS (confezione promozionale, 2 salopette)',
     'Knitted cycling bib shorts, synthetic fibres',
     '6104.63', '6104 63 00', 45,
     '2 pezzi per box. Modello e colore a sorpresa: controllare la composizione dei capi inseriti.',
     670, 'Da verificare: dipende dai capi inseriti',
     '/p/officine-mattio/om-box-2-bibs-2-pantaloni-xs',
     '[{"description_en":"Knitted cycling bib shorts, synthetic fibres","hs_code":"6104.63","cn_code":"6104 63 00","hs_ref":45,"qty":2,"share":1}]'),
    ('OM BOX IRIDE Jersey + Bib (confezione promozionale, maglia e salopette)',
     'Cycling set: short-sleeve jersey and bib shorts (declare each garment on its own line)',
     NULL, NULL, NULL,
     'Una riga per capo: maglia 6110.30, salopette 6104.63. Composizione da verificare.',
     680, 'Da verificare',
     '/p/officine-mattio/om-box-iride-jersey-bib-maglia-pantalone-xxs',
     '[{"description_en":"Knitted short-sleeve cycling jersey, synthetic fibres","hs_code":"6110.30","cn_code":"6110 30 99","hs_ref":42,"qty":1,"share":1},
       {"description_en":"Knitted cycling bib shorts, synthetic fibres","hs_code":"6104.63","cn_code":"6104 63 00","hs_ref":45,"qty":1,"share":1}]'),
    ('OM BOX Divisa Team OM.CC (confezione promozionale, gilet, maglia e salopette)',
     'Cycling set: wind vest, short-sleeve jersey and bib shorts (declare each garment on its own line)',
     NULL, NULL, NULL,
     'Una riga per capo: gilet 6102.30, maglia 6110.30, salopette 6104.63. Valore diviso secondo i prezzi di listino dei singoli capi (120, 130, 190).',
     690, 'Gilet 100% poliestere; maglia 85% poliestere, 15% elastan; salopette 80% poliammide, 20% elastan',
     '/p/officine-mattio/om-box-divisa-team-om-cc-divisa-team-om-cc-xxs',
     '[{"description_en":"Knitted sleeveless cycling wind vest, 100% polyester, windproof membrane","hs_code":"6102.30","cn_code":null,"hs_ref":null,"qty":1,"share":120},
       {"description_en":"Knitted short-sleeve cycling jersey, 85% polyester, 15% elastane","hs_code":"6110.30","cn_code":"6110 30 99","hs_ref":42,"qty":1,"share":130},
       {"description_en":"Knitted cycling bib shorts, 80% polyamide, 20% elastane, with padded insert","hs_code":"6104.63","cn_code":"6104 63 00","hs_ref":45,"qty":1,"share":190}]')
) AS v(item, description_en, hs_code, cn_code, hs_ref, hs_note, sort_order, composition, shop_url, components)
WHERE NOT EXISTS (SELECT 1 FROM public.export_catalog c WHERE c.item = v.item);
