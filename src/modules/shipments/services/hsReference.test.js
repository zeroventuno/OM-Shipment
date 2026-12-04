import { describe, expect, it } from 'vitest';
import { destCode, destIso, itemFromReference, matchReference, refById } from './hsReference';

const refs = [
    { ref_no: 6, product: 'Frame, carbon fibre', description_en: 'Bicycle frame', hs6: '8714.91', cn8: '8714 91 10', national: { US: '8714.91.20.00', GB: '8714911039' }, national_notes: { US: 'value > USD 600' } },
    { ref_no: 23, product: 'Chain', description_en: 'Roller chain', hs6: '7315.11', cn8: '7315 11 10', national: {}, national_notes: {} },
    { ref_no: 28, product: 'Groupset (complete kit)', description_en: 'Do not invoice as one line', hs6: null, cn8: null, national: {}, national_notes: {} },
    { ref_no: 38, product: 'Saddle', description_en: 'Saddle', hs6: '8714.95', cn8: '8714 95 00', national: {}, national_notes: {} },
];

describe('tabela HS de referência', () => {
    it('acha o país pelo nome, pela sigla e troca UK por GB', () => {
        expect(destIso('Estados Unidos')).toBe('US');
        expect(destIso('us')).toBe('US');
        expect(destIso('Reino Unido')).toBe('GB');
        expect(destIso('')).toBeNull();
    });
    it('devolve o código do destino com a nota do país', () => {
        expect(destCode(refById(refs, 6), 'US')).toEqual({ code: '8714.91.20.00', note: 'value > USD 600' });
        expect(destCode(refById(refs, 6), 'GB')).toEqual({ code: '8714911039', note: null });
        expect(destCode(refById(refs, 6), 'JP')).toBeNull();
        expect(destCode(null, 'US')).toBeNull();
    });
    it('monta a linha da fatura com o código de 8 dígitos', () => {
        expect(itemFromReference(refs[0])).toMatchObject({ hs_ref: 6, hs_code: '8714 91 10', description: 'Bicycle frame', from_ref: true });
    });
    it('sugere a linha pelo nome em inglês e ignora o que não tem código', () => {
        expect(matchReference('SADDLE SLR BOOST', refs)?.ref_no).toBe(38);
        expect(matchReference('KMC CHAIN 12V', refs)?.ref_no).toBe(23);
        expect(matchReference('CARBON FRAME XL', refs)?.ref_no).toBe(6);
        expect(matchReference('GROUPSET SRAM', refs)).toBeNull();
        expect(matchReference('MAGLIA', refs)).toBeNull();
    });
});
