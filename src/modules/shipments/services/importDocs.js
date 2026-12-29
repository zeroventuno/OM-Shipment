import { COMPANY, itDate, wrap } from './exportDocs';
import { countryLabel } from '../data/countries';

/**
 * Proforma de importação de um ritiro de fora da UE (IMP-NNN).
 *
 * Na volta, a alfândega quer o CLIENTE como remetente/exportador e a Officine
 * Mattio como destinatária/importadora — a proforma do gestionale põe o
 * cliente como destinatário e é recusada. Este documento sai em inglês, com:
 *   pág. 1  Proforma invoice: remetente, destinatário, artigos (HS, origem,
 *           valor), total, declaração e assinatura/carimbo da OM;
 *   pág. 2  Packing list: as caixas com medidas e pesos.
 */

export const IMPORT_REASONS = {
    warranty: 'Return of goods for warranty repair / replacement',
    repair: 'Return of goods for repair',
    return: 'Return of goods (sale returned)',
    sample: 'Return of samples / demo goods',
};

/** 'IMP-' + 3 dígitos */
export const importCode = (n) => `IMP-${String(n).padStart(3, '0')}`;

const num = (v) => {
    const n = Number(String(v ?? '').trim().replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
};

export const itemTotal = (it) => num(it.qty) * num(it.unit_value);
export const itemsTotal = (items) => items.reduce((s, it) => s + itemTotal(it), 0);
export const parcelsWeight = (parcels) => parcels.reduce((s, p) => s + num(p.weight), 0);
/** Volume total em m³ */
export const parcelsVolume = (parcels) => parcels.reduce((s, p) => s + (num(p.width) * num(p.height) * num(p.depth)) / 1e6, 0);

// Formato italiano sem depender do Intl do navegador: 3000 → '3.000,00'
const group = (int) => int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const money = (v) => { const [i, d] = Math.abs(num(v)).toFixed(2).split('.'); return `${num(v) < 0 ? '-' : ''}${group(i)},${d}`; };
// 10 → '10', 50.5 → '50,5', 1200 → '1.200'
export const kg = (v, dec = 2) => { const [i, d] = String(Number(num(v).toFixed(dec))).split('.'); return d ? `${group(i)},${d}` : group(i); };
const m3 = (v) => { const [i, d] = num(v).toFixed(3).split('.'); return `${group(i)},${d}`; };

// Helvetica (WinAnsi) não tem todas as letras: o que não cabe perde o acento.
const NO_DECOMPOSE = { Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', ı: 'i', Ħ: 'H', ħ: 'h' };
const WIN_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'.split(''));
export function pdfSafe(text) {
    return Array.from(String(text ?? '')).map((ch) => {
        const c = ch.codePointAt(0);
        if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_EXTRA.has(ch)) return ch;
        if (ch === '\n') return ch;
        if (NO_DECOMPOSE[ch]) return NO_DECOMPOSE[ch];
        const base = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
        return /^[\x20-\x7e]+$/.test(base) ? base : '?';
    }).join('');
}

/** Linhas de endereço do remetente (cliente). */
export function shipperLines(s, lang = 'en') {
    const country = s.country ? countryLabel(s.country, lang) : '';
    return [
        s.address,
        [s.postal_code, s.city].filter(Boolean).join(' '),
        country && country.toUpperCase(),
        s.tax_id && `VAT / Tax ID: ${s.tax_id}`,
        s.contact && `Contact: ${s.contact}`,
        s.phone && `Phone: ${s.phone}`,
        s.email && `Email: ${s.email}`,
    ].filter((x) => x && String(x).trim());
}

export const A4 = { width: 595.28, height: 841.89 };
export const M = { left: 40, right: 40, top: 36, bottom: 40 };
export const W = A4.width - M.left - M.right;
export const INK = [0.1, 0.1, 0.12];
export const MUTED = [0.42, 0.42, 0.47];
const LINE = [0.78, 0.78, 0.82];
export const FILL = [0.95, 0.95, 0.96];

/** Código livre: quebra os muito longos para não invadir a coluna ao lado. */
export const productIdCell = (code) => String(code || '').trim().replace(/(\S{10})(?=\S)/g, '$1 ');

/** Colunas dos artigos; "Product ID" só aparece se algum artigo tiver código. */
export function importItemColumns(items) {
    const withId = items.some((it) => String(it.code || '').trim());
    return [
        { key: 'qty', label: 'QTY', w: withId ? 0.06 : 0.07, align: 'right' },
        ...(withId ? [{ key: 'code', label: 'PRODUCT ID', w: 0.15 }] : []),
        { key: 'description', label: 'DESCRIPTION OF GOODS', w: withId ? 0.31 : 0.40 },
        { key: 'hs_code', label: 'HS CODE', w: withId ? 0.12 : 0.16 },
        { key: 'origin', label: 'ORIGIN', w: withId ? 0.10 : 0.11 },
        { key: 'unit_value', label: 'UNIT VALUE', w: 0.12, align: 'right' },
        { key: 'total', label: 'TOTAL EUR', w: 0.14, align: 'right' },
    ];
}

/**
 * doc: { number, issued_on, shipper, ship_to, items, parcels, reason, notes, returned }
 * Devolve Uint8Array.
 */
export async function buildImportPdf({ doc: d, logoBytes, signatureBytes }) {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const pdf = await PDFDocument.create();
    const code = importCode(d.number);
    pdf.setTitle(`Proforma invoice ${code}`);
    pdf.setAuthor(COMPANY.name);

    const fonts = { regular: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
    const logo = logoBytes ? await pdf.embedPng(logoBytes) : null;
    const signature = signatureBytes ? await pdf.embedPng(signatureBytes) : null;
    const color = (c) => rgb(c[0], c[1], c[2]);
    const ctx = { pdf, fonts, logo, signature, color };

    // --------------------------------------------------------------- pág. 1
    let page = pdf.addPage([A4.width, A4.height]);
    const f1 = pageFlow(ctx, page, 'PROFORMA INVOICE', code);
    let y = header(ctx, page, 'PROFORMA INVOICE', code, d.issued_on, importHeader(d.ship_to));
    y = importParties(ctx, page, y, d.shipper, d.ship_to);

    // faixa de informações
    const items = d.items || [];
    const origins = [...new Set(items.map((it) => (it.origin || '').trim()).filter(Boolean))];
    const info = [
        ['REASON FOR EXPORT', d.reason || '—'],
        ['COUNTRY OF ORIGIN OF GOODS', origins.length ? origins.join(', ') : 'Italy'],
        ['CURRENCY', 'EUR'],
        ['PACKAGES / GROSS WEIGHT', `${(d.parcels || []).length || '—'} / ${(d.parcels || []).length ? `${kg(parcelsWeight(d.parcels))} kg` : '—'}`],
    ];
    y = infoStrip(ctx, page, y, info, [0.4, 0.24, 0.12, 0.24]);

    // tabela de artigos
    const cols = importItemColumns(items);
    const rows = items.map((it) => ({
        qty: kg(it.qty),
        code: productIdCell(it.code),
        description: it.description || '',
        hs_code: it.hs_code || '',
        origin: it.origin || '',
        unit_value: money(it.unit_value),
        total: money(itemTotal(it)),
    }));
    y = table(ctx, page, y, cols, rows, { minRows: 6, flow: f1 });

    // total
    const total = itemsTotal(items);
    y = f1.room(y, 30);
    page = f1.page;
    page.drawRectangle({ x: M.left + W * 0.62, y: y - 26, width: W * 0.38, height: 26, color: color(FILL), borderColor: color(INK), borderWidth: 0.8 });
    text(ctx, page, 'TOTAL VALUE', M.left + W * 0.62 + 8, y - 16.5, { font: fonts.bold, size: 8.5, ink: MUTED });
    const tv = `EUR ${money(total)}`;
    text(ctx, page, tv, M.left + W - 8 - fonts.bold.widthOfTextAtSize(tv, 12), y - 17.5, { font: fonts.bold, size: 12 });
    y -= 40;

    // declaração
    const paras = [];
    if (d.returned !== false) {
        paras.push('The goods listed above were manufactured in Italy by Officine Mattio S.r.l., previously exported from the European Union and are now being returned to the manufacturer. Returned goods: value declared for customs purposes only.');
    }
    if (d.notes) paras.push(d.notes);
    paras.push('We hereby certify that this invoice shows the actual value of the goods described, that all particulars given are true and correct, and that the goods originate in the country indicated.');
    for (const p of paras) {
        for (const line of wrap(pdfSafe(p), fonts.regular, 8.6, W)) {
            y = f1.room(y, 11.5);
            page = f1.page;
            text(ctx, page, line, M.left, y, { size: 8.6 });
            y -= 11.5;
        }
        y -= 5;
    }
    y = f1.room(y, 100);
    page = f1.page;
    signatureBlock(ctx, page, Math.min(y - 6, 190), d.issued_on);

    // --------------------------------------------------------------- packing list
    page = pdf.addPage([A4.width, A4.height]);
    const f2 = pageFlow(ctx, page, 'PACKING LIST', code);
    y = header(ctx, page, 'PACKING LIST', code, d.issued_on, importHeader(d.ship_to));
    y = importParties(ctx, page, y, d.shipper, d.ship_to);
    y = packingTable(ctx, page, y, d.parcels || [], items, f2);
    y = f2.room(y, 114);
    page = f2.page;
    signatureBlock(ctx, page, Math.min(y - 20, 190), d.issued_on);
    const total2 = f1.pages.length + f2.pages.length;
    f1.finish(code, 0, total2);
    f2.finish(code, f1.pages.length, total2);

    return pdf.save();
}

/**
 * Tabela do packing list (caixas, medidas, volume e peso), os totais e a
 * linha "Contents". Usada pela proforma IMP e pelo packing list dos envios.
 */
export function packingTable(ctx, page, y, parcels, items = [], flow = null) {
    const { fonts } = ctx;
    const pcols = [
        { key: 'n', label: 'PACKAGE', w: 0.14 },
        { key: 'type', label: 'TYPE', w: 0.22 },
        { key: 'dims', label: 'DIMENSIONS L × W × H (CM)', w: 0.32 },
        { key: 'vol', label: 'VOLUME (M³)', w: 0.14, align: 'right' },
        { key: 'weight', label: 'GROSS WEIGHT (KG)', w: 0.18, align: 'right' },
    ];
    const prow = parcels.map((p, i) => ({
        n: `${i + 1} / ${parcels.length}`,
        type: p.name || 'Carton box',
        dims: `${kg(p.width)} × ${kg(p.height)} × ${kg(p.depth)}`,
        vol: m3((num(p.width) * num(p.height) * num(p.depth)) / 1e6),
        weight: kg(p.weight),
    }));
    y = table(ctx, page, y, pcols, prow.length ? prow : [{ n: '—', type: 'To be defined', dims: '', vol: '', weight: '' }], { minRows: 4, flow });
    if (flow) { y = flow.room(y, 42); page = flow.page; }
    const sums = [
        ['TOTAL PACKAGES', String(parcels.length || '—')],
        ['TOTAL GROSS WEIGHT', parcels.length ? `${kg(parcelsWeight(parcels))} kg` : '—'],
        ['TOTAL VOLUME', parcels.length ? `${m3(parcelsVolume(parcels))} m³` : '—'],
    ];
    y = infoStrip(ctx, page, y - 4, sums, [0.34, 0.33, 0.33]);
    y -= 4;
    const contents = items.map((it) => `${kg(it.qty)} × ${it.description}`).join('; ');
    if (contents) {
        for (const line of wrap(pdfSafe(`Contents: ${contents}`), fonts.regular, 8.6, W)) {
            if (flow) { y = flow.room(y, 11.5); page = flow.page; }
            text(ctx, page, line, M.left, y, { size: 8.6 });
            y -= 11.5;
        }
    }
    return y;
}

// ---------------------------------------------------------------------------
// Peças do layout
// ---------------------------------------------------------------------------

export function text({ fonts, color }, page, s, x, y, { font = fonts.regular, size = 9, ink = INK } = {}) {
    page.drawText(pdfSafe(s), { x, y, size, font, color: color(ink) });
}

export function header(ctx, page, title, code, date, {
    numberLine = `No. ${code}   ·   Date ${itDate(date)}`,
    sub = 'Import into the EU · Shipper: customer · Consignee: Officine Mattio',
} = {}) {
    const { fonts, logo, color } = ctx;
    const top = A4.height - M.top;
    if (logo) {
        const w = 170;
        const h = (logo.height / logo.width) * w;
        page.drawImage(logo, { x: M.left, y: top - h, width: w, height: h });
    }
    const tw = fonts.bold.widthOfTextAtSize(title, 20);
    text(ctx, page, title, M.left + W - tw, top - 18, { font: fonts.bold, size: 20 });
    const line = numberLine;
    text(ctx, page, line, M.left + W - fonts.bold.widthOfTextAtSize(line, 10), top - 36, { font: fonts.bold, size: 10 });
    text(ctx, page, sub, M.left + W - fonts.regular.widthOfTextAtSize(sub, 7.5), top - 49, { size: 7.5, ink: MUTED });
    const y = top - 62;
    page.drawLine({ start: { x: M.left, y }, end: { x: M.left + W, y }, thickness: 1.2, color: color(INK) });
    return y - 12;
}

/** Linha pequena do cabeçalho do IMP, que muda quando a entrega é em outro lugar. */
const importHeader = (shipTo) => (shipTo?.name
    ? { sub: 'Import into the EU · Shipper: customer · Importer: Officine Mattio · Delivery: see Ship to' }
    : {});

/**
 * Remetente = cliente, destinatário e importador = Officine Mattio (proforma
 * IMP). Com shipTo, mais um bloco: a mercadoria é entregue em outro endereço.
 */
function importParties(ctx, page, y, shipper, shipTo) {
    const next = parties(ctx, page, y,
        { label: 'SHIPPER / EXPORTER', lines: [shipper.name, ...shipperLines(shipper)] },
        { label: 'CONSIGNEE / IMPORTER', lines: [COMPANY.name, ...COMPANY.lines, 'VAT IT03860450042'] });
    if (!shipTo?.name) return next;
    const country = shipTo.country ? countryLabel(shipTo.country, 'en').toUpperCase() : '—';
    return parties(ctx, page, next,
        { label: 'SHIP TO / DELIVERY ADDRESS', lines: [shipTo.name, ...shipperLines(shipTo)] },
        { label: 'DELIVERY', lines: [country, 'Officine Mattio Srl is the importer of record.', 'Goods to be delivered to the Ship to address, on behalf of the importer.'] });
}

/** Duas caixas lado a lado; a 1ª linha de cada uma sai em negrito. */
export function parties(ctx, page, y, leftBox, rightBox) {
    const { fonts, color } = ctx;
    const gap = 14;
    const bw = (W - gap) / 2;
    const left = leftBox.lines;
    const right = rightBox.lines;
    const inner = bw - 20;
    const linesOf = (arr) => arr.flatMap((s, i) => wrap(pdfSafe(s), i === 0 ? fonts.bold : fonts.regular, i === 0 ? 10 : 8.5, inner).map((l) => [l, i === 0]));
    const L = linesOf(left);
    const R = linesOf(right);
    const h = 26 + Math.max(L.length, R.length) * 11 + 8;
    const box = (x, label, lines) => {
        page.drawRectangle({ x, y: y - h, width: bw, height: h, borderColor: color(INK), borderWidth: 0.8 });
        page.drawRectangle({ x, y: y - 16, width: bw, height: 16, color: color(INK) });
        page.drawText(label, { x: x + 10, y: y - 11.5, size: 7.5, font: fonts.bold, color: color([1, 1, 1]) });
        let ly = y - 30;
        for (const [l, bold] of lines) {
            text(ctx, page, l, x + 10, ly, { font: bold ? fonts.bold : fonts.regular, size: bold ? 10 : 8.5 });
            ly -= 11;
        }
    };
    box(M.left, leftBox.label, L);
    box(M.left + bw + gap, rightBox.label, R);
    return y - h - 12;
}

/**
 * Envio por despachante (forwarder): a mercadoria vai para o consignee (o
 * despachante) e o comprador fica num segundo bloco, com o destino final.
 * Devolve y sem mudar nada quando não há comprador à parte.
 */
/**
 * Rótulos das partes quando quem compra não é quem recebe.
 * role 'billing': mesmo cliente, fatura num endereço e entrega em outro.
 * role 'forwarder' (padrão): a mercadoria vai a um despachante que entrega ao comprador.
 */
export function partyLabels(buyer, role = 'forwarder') {
    if (!buyer?.name) return { consignee: 'CONSIGNEE', buyer: null, note: null, packingSub: 'Shipper: Officine Mattio · Consignee: customer' };
    if (role === 'billing') {
        return {
            consignee: 'SHIP TO / CONSIGNEE',
            buyer: 'SOLD TO / BILL TO',
            note: 'DELIVERY',
            noteLines: ['Invoice addressed to the buyer (Sold to).', 'Goods delivered to the consignee (Ship to).'],
            packingSub: 'Shipper: Officine Mattio · Consignee: delivery address of the buyer',
        };
    }
    return {
        consignee: 'CONSIGNEE / SHIP TO',
        buyer: 'BUYER / SOLD TO (FINAL CONSIGNEE)',
        note: 'FINAL DESTINATION',
        noteLines: null,
        packingSub: 'Shipper: Officine Mattio · Consignee: forwarder on behalf of the buyer',
    };
}

export function buyerParties(ctx, page, y, buyer, consignee, role = 'forwarder') {
    if (!buyer?.name) return y;
    const labels = partyLabels(buyer, role);
    if (role === 'billing') {
        const dest = consignee?.country ? countryLabel(consignee.country, 'en').toUpperCase() : '—';
        return parties(ctx, page, y,
            { label: labels.buyer, lines: [buyer.name, ...shipperLines(buyer)] },
            { label: labels.note, lines: [dest, ...labels.noteLines] });
    }
    const final = buyer.country ? countryLabel(buyer.country, 'en').toUpperCase() : '—';
    return parties(ctx, page, y,
        { label: labels.buyer, lines: [buyer.name, ...shipperLines(buyer)] },
        { label: labels.note, lines: [final, `Goods consigned to ${consignee?.name || 'the consignee'}`, 'for onward delivery to the buyer.'] });
}

/** Broker que só cuida da alfândega: a mercadoria vai direto ao consignee. */
export function brokerParties(ctx, page, y, broker) {
    if (!broker?.name) return y;
    return parties(ctx, page, y,
        { label: 'CUSTOMS BROKER / NOTIFY PARTY', lines: [broker.name, ...shipperLines(broker)] },
        { label: 'CUSTOMS CLEARANCE', lines: ['Handled by the broker', 'Please notify the broker on arrival.', 'Goods delivered to the consignee.'] });
}

export function infoStrip(ctx, page, y, cells, widths) {
    const { fonts, color } = ctx;
    const h = 34;
    let x = M.left;
    cells.forEach(([label, value], i) => {
        const w = W * widths[i];
        page.drawRectangle({ x, y: y - h, width: w, height: h, borderColor: color(INK), borderWidth: 0.6 });
        text(ctx, page, label, x + 7, y - 11, { font: fonts.bold, size: 6.8, ink: MUTED });
        const v = wrap(pdfSafe(value), fonts.bold, 9, w - 14)[0] || '';
        text(ctx, page, v, x + 7, y - 25, { font: fonts.bold, size: 9 });
        x += w;
    });
    return y - h - 12;
}

/** Até onde o conteúdo pode descer (acima do rodapé). */
export const BOTTOM = M.bottom + 12;

/**
 * Documento que continua em outras páginas: guarda a página atual e, quando
 * falta espaço, abre uma nova com um cabeçalho curto ("continued").
 * flow.room(y, h) devolve o y onde cabe um bloco de altura h (na página atual
 * ou na seguinte). flow.finish(label) põe o rodapé "n/total" em todas.
 */
export function pageFlow(ctx, page, title, ref) {
    const f = {
        page,
        pages: [page],
        next() {
            const p = ctx.pdf.addPage([A4.width, A4.height]);
            f.pages.push(p);
            f.page = p;
            const { fonts, color } = ctx;
            const top = A4.height - M.top;
            text(ctx, p, `${title} (continued)`, M.left, top - 14, { font: fonts.bold, size: 12 });
            if (ref) text(ctx, p, ref, M.left + W - fonts.bold.widthOfTextAtSize(ref, 10), top - 14, { font: fonts.bold, size: 10 });
            const y = top - 24;
            p.drawLine({ start: { x: M.left, y }, end: { x: M.left + W, y }, thickness: 1.2, color: color(INK) });
            return y - 14;
        },
        room(y, h) { return y - h < BOTTOM ? f.next() : y; },
        finish(label, offset = 0, total = null) {
            const n = total ?? f.pages.length;
            f.pages.forEach((p, i) => footer(ctx, p, label, offset + i + 1, n));
        },
    };
    return f;
}

/**
 * Tabela com cabeçalho cinza. Com opts.flow, as linhas que não cabem seguem na
 * página seguinte, repetindo o cabeçalho das colunas (a página final fica em
 * flow.page). Linhas vazias de preenchimento (minRows) só entram se couberem.
 */
export function table(ctx, page, y, cols, rows, { minRows = 0, flow = null } = {}) {
    const { fonts, color } = ctx;
    const headH = 18;
    let segTop = y;
    let ry;
    const head = () => {
        page.drawRectangle({ x: M.left, y: segTop - headH, width: W, height: headH, color: color(FILL), borderColor: color(INK), borderWidth: 0.8 });
        let hx = M.left;
        for (const c of cols) {
            const w = W * c.w;
            const tx = c.align === 'right' ? hx + w - 6 - fonts.bold.widthOfTextAtSize(c.label, 6.8) : hx + 6;
            text(ctx, page, c.label, tx, segTop - 12, { font: fonts.bold, size: 6.8, ink: MUTED });
            hx += w;
        }
        ry = segTop - headH;
    };
    // bordas e divisórias das colunas do pedaço da tabela nesta página
    const close = () => {
        const bodyTop = segTop - headH;
        page.drawRectangle({ x: M.left, y: ry, width: W, height: bodyTop - ry, borderColor: color(INK), borderWidth: 0.8 });
        let cx = M.left;
        for (const c of cols.slice(0, -1)) {
            cx += W * c.w;
            page.drawLine({ start: { x: cx, y: segTop }, end: { x: cx, y: ry }, thickness: 0.4, color: color(LINE) });
        }
    };
    head();
    const all = [...rows];
    while (all.length < minRows) all.push(null);
    for (const r of all) {
        const cells = cols.map((c) => (r ? wrap(pdfSafe(r[c.key] ?? ''), fonts.regular, 8.6, W * c.w - 12) : ['']));
        const h = Math.max(18, 7 + Math.max(...cells.map((l) => l.length)) * 11);
        if (flow && ry - h < BOTTOM) {
            if (!r) break; // preenchimento não abre página nova
            close();
            segTop = flow.next();
            page = flow.page;
            head();
        }
        let x = M.left;
        cols.forEach((c, i) => {
            const w = W * c.w;
            cells[i].forEach((line, k) => {
                const tx = c.align === 'right' ? x + w - 6 - fonts.regular.widthOfTextAtSize(line, 8.6) : x + 6;
                text(ctx, page, line, tx, ry - 12.5 - k * 11, { size: 8.6 });
            });
            x += w;
        });
        ry -= h;
        page.drawLine({ start: { x: M.left, y: ry }, end: { x: M.left + W, y: ry }, thickness: 0.4, color: color(LINE) });
    }
    close();
    return ry - 10;
}

export function signatureBlock(ctx, page, y, date) {
    const { fonts, color, signature } = ctx;
    const rx = M.left + W * 0.55;
    const lineY = y - 70;
    text(ctx, page, `Place and date: ${COMPANY.place}, ${itDate(date)}`, M.left, lineY + 4, { size: 9 });
    text(ctx, page, 'Signature and stamp', rx, y - 4, { font: fonts.bold, size: 7.5, ink: MUTED });
    text(ctx, page, `${COMPANY.name} — ${COMPANY.legalRep}`, rx, lineY - 11, { size: 7.5, ink: MUTED });
    page.drawLine({ start: { x: rx, y: lineY }, end: { x: M.left + W, y: lineY }, thickness: 0.6, color: color(INK) });
    if (signature) {
        const w = 110;
        page.drawImage(signature, { x: rx + 30, y: lineY - 16, width: w, height: (w * signature.height) / signature.width });
    }
}

export function footer(ctx, page, code, n, total) {
    const s = `${COMPANY.name} · Via Renzo Gandolfo 6/A · 12100 Cuneo (CN) · Italy · VAT/EORI IT03860450042`;
    text(ctx, page, s, M.left, M.bottom - 18, { size: 7, ink: MUTED });
    const p = `${code} · ${n}/${total}`;
    text(ctx, page, p, M.left + W - ctx.fonts.regular.widthOfTextAtSize(p, 7), M.bottom - 18, { size: 7, ink: MUTED });
}
