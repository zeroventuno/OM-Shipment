-- ============================================================================
-- Veículos: as três ammiraglie da empresa (2026-12-23)
--
-- Entram na mesma tabela dos furgões, então a reserva, o choque de datas, o
-- link pessoal e o calendário já funcionam para elas. Pode ser reexecutada.
-- ============================================================================
INSERT INTO public.vans (name, sort_order)
SELECT v.name, v.sort_order
FROM (VALUES ('Ammiraglia Luca', 10), ('Ammiraglia Giovanni', 11), ('Ammiraglia Samuele', 12)) AS v(name, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.vans x WHERE x.name = v.name);
