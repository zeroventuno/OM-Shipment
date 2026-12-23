/**
 * Lê as linhas de texto da fatura do gestionale (layout "INVOICE" da
 * Officine Mattio) e devolve número, data, artigos e frete. Função pura: quem
 * extrai o texto do PDF passa as linhas já montadas (uma por altura na página).
 *
 * Linha de artigo:  C315C1-L  PARENTINI - OM AUTUMN LS JERSEY TEAM - L  PZ 1,00 40,98 40,98 N08,1
 * Linha HS logo abaixo do artigo:  HTS CODE 62031200
 * Frete:  SPEDIZIONE-EXTRAUE SHIPPING COSTS PZ 1,00 25,99 25,99 N08,1
 */

// "1.234,56" → 1234.56
export const itNumber = (s) => Number(String(s || '').replace(/\./g, '').replace(',', '.')) || 0;

const UNITS = 'PZ|PZ\\.|NR|N\\.|PC|PCS|KG|CP|PA|PAIA|SET|KIT|CF|MT';
const ITEM_RE = new RegExp(
    `^(\\S+)\\s+(.+?)\\s+(?:${UNITS})\\s+(\\d+(?:[.,]\\d+)?)\\s+([\\d.]*\\d,\\d{2,4})\\s+(?:(\\d+(?:[.,]\\d+)?%?(?:\\+\\d+(?:[.,]\\d+)?%?)*)\\s+)?([\\d.]*\\d,\\d{2})(?:\\s+\\S+)?$`,
    'i',
);
const HS_RE = /\b(?:HTS|HS)\s*(?:CODE)?\s*[:.]?\s*(\d[\d.\s]{4,13}\d)/i;
const FREIGHT_RE = /SPEDIZ|TRASPORT|SHIPPING|FREIGHT|CARRIAGE/i;

export function parseInvoiceText(lines) {
    const out = { number: '', date: '', items: [], freight: 0, orderRef: '', customer: '', country: '', customerInfo: null };
    let last = null;
    let nextIsCustomer = false;
    out.customerInfo = parseCustomerBlock(lines);
    for (const raw of lines) {
        const line = String(raw).replace(/\s+/g, ' ').trim();
        if (!line) continue;

        // bloco CUSTOMER: a linha seguinte é o nome do cliente
        if (/^CUSTOMER$/i.test(line)) { nextIsCustomer = true; continue; }
        if (nextIsCustomer) { out.customer = line; nextIsCustomer = false; continue; }
        // "Nazione: GB"
        const nat = /\bNazione\s*:\s*([A-Z]{2})\b/i.exec(line);
        if (nat && !out.country) out.country = nat[1].toUpperCase();
        // número da ordem do e-commerce nas notas: "EC_#60019"
        const ec = /\b(EC_#?\d{3,})/i.exec(line);
        if (ec && !out.orderRef) out.orderRef = ec[1].toUpperCase();

        // "1/1356 17/11/2026" → nº 1356, data 2026-11-17
        if (!out.number) {
            const m = /\b\d{1,3}\/(\d{1,6})\s+(\d{2})\/(\d{2})\/(\d{4})\b/.exec(line);
            if (m) {
                out.number = m[1];
                out.date = `${m[4]}-${m[3]}-${m[2]}`;
                continue;
            }
        }

        const it = ITEM_RE.exec(line);
        if (it) {
            const [, code, description, qty, unit, , amount] = it;
            if (FREIGHT_RE.test(code) || FREIGHT_RE.test(description)) {
                out.freight += itNumber(amount);
                last = null;
                continue;
            }
            const q = itNumber(qty) || 1;
            // variante separada por espaço no código: "O330 C1 PARENTINI…" → código "O330 C1"
            const variant = /^([A-Z]\d{1,2})\s+(.+)$/.exec(description.trim());
            last = {
                code: variant ? `${code} ${variant[1]}` : code,
                description: variant ? variant[2] : description.trim(),
                qty: q,
                // valor unitário líquido (com desconto), para o total bater com a fatura
                unit_value: Math.round((itNumber(amount) / q) * 100) / 100,
                list_price: itNumber(unit),
                hs_code: '',
            };
            out.items.push(last);
            continue;
        }

        const hs = HS_RE.exec(line);
        if (hs && last && !last.hs_code) {
            last.hs_code = hs[1].replace(/[\s.]/g, '');
        }
    }
    return out;
}

/**
 * Artigo da fatura → linha do catálogo (descrição em inglês e HS), por
 * palavras-chave em italiano e inglês. null quando nada bate.
 */
const KEYWORDS = [
    [/\b(JERSEY|MAGLI[AE])\b/i, /maglia/i],
    [/\b(BIB|SALOPETT|PANTALONCIN|SHORTS?)\b/i, /pantaloncini|bib/i],
    [/\b(JACKET|GIACC|GILET|VEST|ANTIVENTO|WIND)\b/i, /giacca/i],
    [/\b(GLOVES?|GUANT)/i, /guanti/i],
    [/\b(HELMET|CASCO)\b/i, /casco/i],
    [/\b(BOTTLE|BORRACC)/i, /borraccia/i],
    [/\b(FRAME ?SET|FRAMESET)\b/i, /frameset/i],
    [/\b(FRAME ?KIT|KIT TELAIO)\b/i, /kit telaio/i],
    [/\b(FRAME|TELAIO)\b/i, /^telaio/i],
    [/\b(FORK|FORCELLA)\b/i, /^forcella/i],
    [/\b(STEM|ATTACCO)\b/i, /attacco/i],
    [/\b(HANDLEBAR|MANUBRIO)\b/i, /^manubrio/i],
    [/\b(HANGER|FORCELLINO)\b/i, /forcellino/i],
    [/\b(WHEELS?|RUOT[AE])\b/i, /ruota/i],
    [/\b(SADDLE|SELLA)\b/i, /sella/i],
    [/\b(SEAT ?POST|REGGISELLA)\b/i, /reggisella/i],
    [/\b(TAPE|NASTRO)\b/i, /nastro/i],
    [/\b(CHAIN|CATENA)\b/i, /^catena/i],
    [/\b(BRAKES?|FRENI|FRENO|PINZE)\b/i, /freni/i],
    [/\b(CRANKS?|CRANKSET|GUARNITURA|PEDIVELL[AE])\b/i, /guarnitura/i],
    [/\b(DERAILLEUR|DERAGLIATORE|CAMBIO|RD)\b/i, /^cambio/i],
    [/\b(POWER ?METER|POWERMETER|PWR METER|MISURATORE)\b/i, /misuratore di potenza/i],
    // por último: a fatura não diz que peça é ("SPARE BIKE PARTS") → artigo genérico
    [/\b(BIKE PARTS|SPARE PARTS|PARTS|RICAMBI|PARTI)\b/i, /\(generico\)/i],
];

// Tamanhos no fim do código do artigo: "C315C1-L" → "C315C1".
const SIZE_SUFFIX = /-(?:\d?X{0,3}[SML]|X{1,3}L|\d{1,2}|TU|UNI)$/i;

/** Código da fatura sem o tamanho, para gravar a relação com o produto. */
export const codeBase = (code) => String(code || '').trim().toUpperCase().replace(SIZE_SUFFIX, '').replace(/\s+[A-Z]\d{1,2}$/, '');

/**
 * Códigos genéricos do Mexal para vendas fora da UE (L8PARTS, L22FRAME,
 * L8BICI, L22WHEELS…): o mesmo código serve para artigos diferentes, então
 * nunca vira relação com um produto. Cada linha é escolhida à mão.
 */
export const isGenericCode = (code) => /^L\d{1,2}(?:BIKE|BICI|FRAMES?|WHEELS?|GROUPS?|PARTS?)$/i.test(codeBase(code));

/** Produto do catálogo ligado a este código da fatura (o mais específico). */
export function matchByCode(code, catalog) {
    const c = codeBase(code);
    if (!c || isGenericCode(c)) return null;
    let best = null;
    for (const row of catalog) {
        for (const e of row.erp_codes || []) {
            const k = String(e).toUpperCase();
            if (k && c.startsWith(k) && (!best || k.length > best.len)) best = { row, len: k.length };
        }
    }
    return best?.row || null;
}

// Palavras que identificam o produto ("LS"/"ML" na fatura = "manica lunga" na loja).
const STOP = new Set(['OM', 'OMCC', 'CC', 'TEAM', 'THE', 'CON', 'PER', 'DA', 'DI']);
const words = (s) => String(s || '').toUpperCase()
    .replace(/\b(LS|ML)\b/g, 'MANICA LUNGA').replace(/\b(SS|MC)\b/g, 'MANICA CORTA')
    .replace(/\bMANICHE\b/g, 'MANICA').replace(/[^A-Z0-9 ]+/g, ' ')
    .split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));

// Manga longa ou curta, quando o nome diz.
const sleeve = (w) => (w.includes('LUNGA') ? 'long' : w.includes('CORTA') ? 'short' : null);

/**
 * Artigo da fatura → produto do catálogo: 1º pelo código da fatura já
 * relacionado; 2º pelos nomes dos produtos da loja; 3º por palavras-chave.
 * Só o código é certeza (sure); pelo nome é palpite, que alguém confirma antes
 * de gerar. Nunca troca manga longa por curta.
 */
export function matchCatalogInfo(description, catalog, code) {
    const byCode = matchByCode(code, catalog);
    if (byCode) return { row: byCode, sure: true };

    const invWords = words(description);
    const inv = new Set(invWords);
    const invSleeve = sleeve(invWords);
    const compatible = (item) => {
        const s = sleeve(words(item));
        return !invSleeve || !s || s === invSleeve;
    };
    let best = null;
    // caixa promocional só entra se a fatura disser "OM BOX", e aí só ela serve
    const box = /\bOM[ -]?BOX\b/i.test(description || '');
    const hasBoxes = catalog.some((r) => r.components?.length);
    const sameKind = (r) => !hasBoxes || Boolean(r.components?.length) === box;
    for (const row of catalog.filter((r) => r.section === 'shop' && sameKind(r) && compatible(r.item))) {
        const w = words(row.item);
        const hits = w.filter((x) => inv.has(x)).length;
        // empate: o que tem menos palavras sobrando é o mais exato
        const score = hits * 10 - (w.length - hits);
        if (hits > 0 && (!best || score > best.score)) best = { row, score };
    }
    if (best) return { row: best.row, sure: false };

    for (const [inv2, cat] of KEYWORDS) {
        if (!inv2.test(description)) continue;
        const hit = catalog.find((c) => cat.test(c.item) && compatible(c.item));
        if (hit) return { row: hit, sure: false };
    }
    return null;
}

export const matchCatalog = (description, catalog, code) => matchCatalogInfo(description, catalog, code)?.row || null;

/** HS diferente nos 6 primeiros dígitos (fatura do gestionale × catálogo). */
export const hsDiffers = (a, b) => {
    const d = (h) => String(h || '').replace(/\D/g, '').slice(0, 6);
    return Boolean(d(a) && d(b) && d(a) !== d(b));
};

/** Vestuário (cap. 61/62) sem dizer para quem: a alfândega dos EUA pede o gênero. */
export const missingGender = (item) => /^6[12]/.test(String(item?.hs_code || '').replace(/\D/g, ''))
    && !/\b(men'?s|women'?s|unisex|boys'?|girls'?|ladies'?)\b/i.test(item?.description || '');

/** Primeiro código de um campo como "6110.30 / 6114.30" → "6110.30" */
export const firstHs = (hs) => String(hs || '').split('/')[0].trim();

/** Nome comercial do produto: "Jersey Team OM.CC (maglia manica corta)" → "Jersey Team OM.CC" */
export const commercialName = (item) => String(item || '').replace(/\s*\(.*\)\s*$/, '').trim();

/** Nome do artigo como está na fatura, sem o tamanho no fim: "… VERDE - L" → "… VERDE" */
export const invoiceName = (s) => String(s || '').replace(/\s+-\s+(?:\d?X{0,3}[SML]|X{1,3}L|\d{1,2}|TU|UNI)\s*$/i, '').trim();

/**
 * Campos da linha da Commercial Invoice a partir do produto do catálogo. Com o
 * nome da fatura, é ele que vai entre aspas: os dois documentos precisam bater.
 */
export function itemFromCatalog(row, invoiceDescription = '') {
    const name = invoiceName(invoiceDescription) || (row.section === 'shop' ? commercialName(row.item) : '');
    return {
        catalog_id: row.id,
        hs_ref: row.hs_ref ?? null,
        from_ref: false,
        description: [row.description_en || row.item, name && `"${name}"`].filter(Boolean).join(' — '),
        // o código UE de 8 dígitos, quando o catálogo tem; senão o HS de 6
        hs_code: row.cn_code || firstHs(row.hs_code),
        origin: 'Italy',
    };
}

const cents = (v) => Math.round(Number(String(v ?? '').trim().replace(',', '.')) * 100);

/**
 * Linhas da fatura para um produto do catálogo, a partir da linha atual (base).
 * Produto comum: uma linha. Caixa promocional (components): uma linha por tipo
 * de peça, com o HS de cada uma; a quantidade multiplica e o preço da caixa é
 * dividido pelo peso (share) de cada peça, com o total igual ao da fatura.
 */
export function rowsFromCatalog(row, base = {}, invoiceDescription = '') {
    const parts = row.components || [];
    if (!parts.length) return [{ ...base, ...itemFromCatalog(row, invoiceDescription) }];
    const boxQty = Number(String(base.qty ?? '').trim().replace(',', '.')) || 1;
    const price = String(base.unit_value ?? '').trim() === '' ? NaN : cents(base.unit_value);
    const weights = parts.map((p) => (Number(p.share) || 1) * (Number(p.qty) || 1));
    const sum = weights.reduce((a, b) => a + b, 0);
    let left = price;
    return parts.map((p, i) => {
        const qty = Number(p.qty) || 1;
        // a última peça fica com o que sobrou do arredondamento
        const part = i === parts.length - 1 ? left : Math.round((price * weights[i]) / sum);
        left -= part;
        const unit = part / 100 / qty;
        return {
            ...base,
            ...itemFromCatalog({ ...row, ...p }, invoiceDescription),
            qty: String(boxQty * qty).replace('.', ','),
            unit_value: Number.isFinite(unit) ? unit.toFixed(Number.isInteger(part / qty) ? 2 : 3).replace('.', ',') : '',
        };
    });
}

/**
 * Tipo de ordem do envio a partir dos HS dos artigos lidos:
 * vestuário/acessórios (cap. 61, 62, 65, óculos, garrafas), quadro, bicicleta
 * ou componentes. null quando não há HS ou os artigos são de tipos diferentes.
 */
export function orderTypeFromHs(hsCodes) {
    const kinds = new Set(hsCodes.map((h) => String(h || '').replace(/\D/g, '')).filter(Boolean).map((d) => {
        if (/^(61|62|65)/.test(d) || d.startsWith('9004') || d.startsWith('3924') || d.startsWith('6406')) return 'Clothing/Accessories';
        if (d.startsWith('8712')) return 'Bicycle';
        if (d.startsWith('871491')) return 'Frame Kit';
        if (d.startsWith('8714')) return 'Components';
        return 'Other';
    }));
    return kinds.size === 1 ? [...kinds][0] : null;
}

const LABELS = /\b(?:NUMBER|DATE|INVOICE|DESTINATION|CUSTOMER CODE|PAGE)\b/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE_RE = /(?:^|\s)(\+?\d[\d\s/.-]{6,}\d)(?=\s|$)/;

/**
 * Bloco CUSTOMER da fatura: nome, endereço, CAP e cidade, país, e-mail,
 * telefone e P.IVA, para criar o cliente quando ele ainda não existe.
 *
 *   CUSTOMER
 *   GUN 2 BIKE SHOP
 *   Jl.Mayjend Sungkono No.108,Kutoanyar
 *   66215 Jawa Timur
 *   Nazione: ID
 *   NUMBER DATE order@gun2bikeshop.com
 *   INVOICE +6282320105427
 *   1/1411 25/11/2026 DESTINATION
 *   VAT NUMBER CUSTOMER CODE
 *   99999999999 501.00492          (só noves = sem P.IVA)
 */
export function parseCustomerBlock(lines) {
    const clean = lines.map((l) => String(l).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const start = clean.findIndex((l) => /^CUSTOMER$/i.test(l));
    if (start < 0 || !clean[start + 1]) return null;
    const info = { name: clean[start + 1], address: '', postal_code: '', city: '', country: '', tax_id: '', phone: '', email: '' };
    const plain = [];
    for (let i = start + 2; i < Math.min(clean.length, start + 12); i++) {
        const line = clean[i];
        if (/^VAT NUMBER/i.test(line)) {
            const vat = (clean[i + 1] || '').split(' ')[0];
            if (vat && !/^9+$/.test(vat) && /\d{5,}/.test(vat)) info.tax_id = vat;
            break;
        }
        const nat = /\bNazione\s*:\s*([A-Z]{2})\b/i.exec(line);
        if (nat) { info.country = nat[1].toUpperCase(); continue; }
        let rest = line;
        const em = EMAIL_RE.exec(rest);
        if (em) { if (!info.email) info.email = em[0]; rest = rest.replace(em[0], ' '); }
        // linha do número e data da fatura: não é endereço nem telefone
        if (/\b\d{1,3}\/\d{1,6}\s+\d{2}\/\d{2}\/\d{4}\b/.test(rest)) continue;
        const hadLabel = LABELS.test(rest);
        LABELS.lastIndex = 0;
        rest = rest.replace(LABELS, ' ').replace(/\s+/g, ' ').trim();
        if (!rest) continue;
        const ph = PHONE_RE.exec(rest);
        if (ph && (hadLabel || em || /^\+/.test(ph[1]) || ph[1].replace(/\D/g, '').length >= 9) && ph[1].trim() === rest) {
            if (!info.phone) info.phone = ph[1].trim();
            continue;
        }
        if (!hadLabel && !em) plain.push(rest);
    }
    // primeira linha: rua; a seguinte, se começar com o CAP: "66215 Jawa Timur", "12100 CUNEO CN"
    if (plain[0]) info.address = plain[0];
    const pc = plain[1] && /^(\d{3,6}(?:-\d{3,4})?)\s+(.+)$/.exec(plain[1]);
    if (pc) { info.postal_code = pc[1]; info.city = pc[2]; } else if (plain[1]) info.city = plain[1];
    return info;
}
