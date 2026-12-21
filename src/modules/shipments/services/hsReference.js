import { supabase } from '@/lib/supabase';
import { countryCode } from '../data/countries';

/*
 * Tabela HS de referência (hs_reference, planilha de 04/12/2026): código UE de
 * 8 dígitos para a declaração de exportação e códigos de importação de 9
 * países. É guia, não classificação vinculante. O catálogo de exportação
 * continua sendo a base; a tabela completa o que ele não tem.
 */

export const REF_COLS = 'ref_no, category, product, description_en, hs6, cn8, national, national_notes, notes';

export async function loadHsReference() {
    const { data, error } = await supabase.from('hs_reference').select(REF_COLS).order('ref_no');
    if (error) throw error;
    return data || [];
}

/** País do destinatário ("Estados Unidos", "US", "Reino Unido") → chave ISO da tabela. */
export function destIso(country) {
    const c = String(country || '').trim();
    if (!c) return null;
    const iso = c.length === 2 ? c.toUpperCase() : countryCode(c);
    return iso === 'UK' ? 'GB' : iso || null;
}

export const refById = (refs, no) => (no == null ? null : refs.find((r) => r.ref_no === Number(no)) || null);

/** Código de importação do país de destino, com a nota daquele país. */
export function destCode(ref, iso) {
    const code = ref && iso ? ref.national?.[iso] : null;
    return code ? { code, note: ref.national_notes?.[iso] || null } : null;
}

/** Linha da fatura a partir da tabela (produto fora do catálogo da OM). */
export const itemFromReference = (ref) => ({
    catalog_id: '',
    hs_ref: ref.ref_no,
    description: ref.description_en || ref.product,
    hs_code: ref.cn8 || ref.hs6 || '',
    origin: 'Italy',
    from_ref: true,
});

// Palavras que não identificam o produto
const STOP = new Set(['BICYCLE', 'BICYCLES', 'BIKE', 'CYCLING', 'COMPLETE', 'MEN', 'MENS', 'WOMEN', 'WOMENS', 'SHORT', 'LONG', 'SLEEVE', 'WITH', 'FOR', 'AND', 'KIT', 'SET', 'CARBON', 'STEEL', 'ALUMINIUM', 'FIBRE', 'MECHANICAL', 'ELECTRONIC', 'WIRELESS', 'SOFT', 'RECHARGEABLE']);
const words = (s) => String(s || '').toUpperCase().replace(/'S\b/g, 'S').replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/)
    .map((w) => w.replace(/S$/, '')).filter((w) => w.length >= 3 && !STOP.has(w) && !STOP.has(`${w}S`));

/**
 * Linha da tabela mais parecida com o artigo da fatura, pelo nome do produto
 * em inglês. Só um palpite: a linha fica marcada até alguém confirmar.
 */
export function matchReference(description, refs) {
    const inv = new Set(words(description));
    let best = null;
    for (const r of refs) {
        if (!r.cn8 && !r.hs6) continue;
        const w = [...new Set(words(r.product))];
        const hits = w.filter((x) => inv.has(x)).length;
        const score = hits * 10 - (w.length - hits);
        if (hits > 0 && (!best || score > best.score)) best = { ref: r, score };
    }
    return best?.ref || null;
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const digits = (s) => String(s || '').replace(/\D/g, '');

/**
 * Busca na tabela de referência: cada palavra precisa aparecer no produto,
 * na categoria, na descrição ou em algum código (HS, CN ou de um país). Nos
 * códigos os pontos e espaços não contam: "871200" acha "8712.00".
 */
export function filterReference(refs, query) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return refs.filter((r) => {
        if (!r.cn8 && !r.hs6) return false;
        const codes = [r.hs6, r.cn8, ...Object.values(r.national || {})];
        const hay = fold([r.product, r.category, r.description_en, ...codes, ...codes.map(digits)].join(' '));
        return words.every((w) => hay.includes(w));
    });
}
