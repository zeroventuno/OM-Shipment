import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildExportPdf } from './exportDocs';
import { buildImportPdf } from './importDocs';

/*
 * Documentos longos quebram em páginas: nada é desenhado abaixo do rodapé e
 * cada página tem o rodapé "n/total". Lê as posições do texto com o pdf.js.
 */

async function textByPage(bytes) {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true }).promise;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
        const tc = await (await doc.getPage(i)).getTextContent();
        out.push(tc.items.filter((it) => it.str.trim()).map((it) => ({ s: it.str, y: it.transform[5] })));
    }
    return out;
}

const party = { name: 'Bike Shop Ltd', address: 'Main Street 1', postal_code: '0000', city: 'Panama City', country: 'PA', contact: 'Ana', phone: '+507 1234567', email: 'shop@example.com' };
const items = Array.from({ length: 40 }, (_, i) => ({
    qty: 2, description: `Bicycle part number ${i + 1} with a fairly long description to wrap on two lines in the table`,
    hs_code: '8714.99', origin: 'Italy', unit_value: 10 + i,
}));
const parcels = Array.from({ length: 12 }, () => ({ name: 'Carton box', width: 60, height: 40, depth: 30, weight: 8 }));

describe('documentos longos quebram em páginas', () => {
    it('commercial invoice e packing list com 40 artigos e 12 caixas', async () => {
        const bytes = await buildExportPdf({
            invoiceNumber: '269', invoiceDate: '2026-12-17', includeEur1: false,
            commercial: { consignee: party, buyer: null, items, parcels, terms: 'DAP', freight: 650, statement: null },
            packing: { consignee: party, buyer: null, parcels, items, ddt: null, reference: '7870' },
            today: '2026-12-18',
        });
        const pages = await textByPage(bytes);
        const ci = pages.filter((p) => p.some((t) => t.s.includes('Commercial invoice FT 269')));
        const pl = pages.filter((p) => p.some((t) => t.s.includes('Packing list FT 269')));
        expect(ci.length).toBeGreaterThan(1);
        expect(pl.length).toBeGreaterThan(1);
        ci.forEach((p, i) => expect(p.some((t) => t.s.includes(`Commercial invoice FT 269 · ${i + 1}/${ci.length}`))).toBe(true));
        const all = [...ci, ...pl].flat();
        // tudo acima do rodapé (o rodapé fica em y≈22)
        expect(all.filter((t) => t.y < 40 && !t.s.startsWith('OFFICINE MATTIO SRL ·') && !/ · \d+\/\d+$/.test(t.s))).toEqual([]);
        // os 40 artigos, o total, a declaração e a assinatura estão lá
        for (let n = 1; n <= 40; n++) expect(all.some((t) => t.s.includes(`number ${n} `))).toBe(true);
        expect(all.some((t) => t.s === 'EUR 3.010,00')).toBe(true);
        expect(ci.at(-1).some((t) => t.s.startsWith('We hereby certify'))).toBe(true);
        expect(ci.at(-1).some((t) => t.s === 'Signature and stamp')).toBe(true);
        expect(pl.at(-1).some((t) => t.s === 'Signature and stamp')).toBe(true);
        expect(pl[0].some((t) => t.s === '7870')).toBe(true);
        expect(pages.flat().some((t) => t.s.includes('(continued)'))).toBe(true);
    });

    it('documento curto continua numa página só', async () => {
        const bytes = await buildExportPdf({
            invoiceNumber: '1', invoiceDate: '2026-12-17', includeEur1: false,
            commercial: { consignee: party, buyer: null, items: items.slice(0, 2), parcels: parcels.slice(0, 1), terms: 'DAP', statement: null },
            today: '2026-12-18',
        });
        const pages = await textByPage(bytes);
        expect(pages.filter((p) => p.some((t) => t.s.includes('Commercial invoice FT 1 · 1/1')))).toHaveLength(1);
        expect(pages.flat().some((t) => t.s.includes('(continued)'))).toBe(false);
    });

    it('proforma IMP longa numera todas as páginas', async () => {
        const bytes = await buildImportPdf({ doc: { number: 7, issued_on: '2026-12-17', shipper: party, items, parcels, reason: 'Repair' } });
        const n = (await PDFDocument.load(bytes)).getPageCount();
        expect(n).toBeGreaterThan(2);
        const pages = await textByPage(bytes);
        pages.forEach((p, i) => expect(p.some((t) => t.s.includes(`IMP-007 · ${i + 1}/${n}`))).toBe(true));
        expect(pages.flat().filter((t) => t.y < 40 && !t.s.startsWith('OFFICINE MATTIO SRL ·') && !/ · \d+\/\d+$/.test(t.s))).toEqual([]);
    });
});

describe('PDF de exportação carregado de novo como fatura', () => {
    const fakeInvoice = async () => {
        const d = await PDFDocument.create();
        d.addPage([595, 842]).drawText('FATTURA 269', { x: 50, y: 800 });
        return d.save();
    };
    const build = (invoiceBytes) => buildExportPdf({
        invoiceBytes, invoiceNumber: '269', invoiceDate: '2026-12-17', includeEur1: true,
        commercial: { consignee: party, buyer: null, items, parcels, terms: 'DAP', freight: 650, statement: null },
        packing: { consignee: party, buyer: null, parcels, items, ddt: null, reference: '7870' },
        today: '2026-12-18',
    });

    it('fica só a página da fatura, sem repetir os documentos antigos', async () => {
        const first = await build(await fakeInvoice());
        const again = await build(first);
        const a = await PDFDocument.load(first);
        const b = await PDFDocument.load(again);
        expect(b.getPageCount()).toBe(a.getPageCount());
        const pages = await textByPage(again);
        expect(pages.filter((p) => p.some((t) => t.s === 'FATTURA 269'))).toHaveLength(1);
        expect(pages.filter((p) => p.some((t) => t.s === 'COMMERCIAL INVOICE'))).toHaveLength(1);
    });

    it('PDF antigo sem a marca: corta na primeira página desenhada pelo sistema', async () => {
        const first = await PDFDocument.load(await build(await fakeInvoice()));
        first.setSubject('');
        const again = await build(await first.save());
        expect((await PDFDocument.load(again)).getPageCount()).toBe(first.getPageCount());
    });
});
