import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { controlGroups, mexalCsv, mexalRows, type MexalOptions, type ReadInvoice } from "./invoice";
import type { MexalRow } from "./mexalMatch";

/*
 * Saídas da fatura: o Excel para importar no Mexal (uma linha por linha da
 * fatura, como veio) e o PDF de conferência das caixas (itens somados,
 * separados por família, fáceis de achar).
 */

type Inv = ReadInvoice & { exchange_rate: number | null };
const itDate = (d: string | null | undefined) => (d ? d.split("-").reverse().join("/") : "—");
const fileBase = (inv: Inv) => [inv.supplier?.split(/\s+/)[0], inv.invoice_number].filter(Boolean).join("-").replace(/[^\w.-]+/g, "_") || "fattura";

export async function downloadMexalExcel(inv: Inv, familyLabel: (p: string) => string) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(mexalRows(inv, familyLabel));
  ws["!cols"] = [18, 14, 12, 6, 20, 44, 16, 9, 14, 14, 7, 12, 16, 14, 14, 8].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Righe");
  XLSX.writeFile(wb, `mexal-${fileBase(inv)}.xlsx`);
}

// Helvetica do pdf-lib só escreve WinAnsi: troca o que não couber.
const ansi = (s: string) => s.normalize("NFC").replace(/[^\x20-\x7E -ÿ€]/g, "?");

function fit(text: string, font: PDFFont, size: number, max: number) {
  let s = ansi(text);
  if (font.widthOfTextAtSize(s, size) <= max) return s;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}…`, size) > max) s = s.slice(0, -1);
  return `${s}…`;
}

const nCodes = (n: number, l: Record<string, string>) => `${n} ${n === 1 ? l.codeOne : l.codes}`;
const fmtQty = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString("it-IT", { maximumFractionDigits: 3 }));
const fmtMoney = (n: number | null, cur: string) => (n == null ? "—" : `${n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`);

export async function buildControlPdf(inv: Inv, familyLabel: (p: string) => string, labels: Record<string, string>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${labels.title} ${inv.supplier ?? ""} ${inv.invoice_number ?? ""}`.trim());
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 36;
  const ink = rgb(0.1, 0.1, 0.1), mute = rgb(0.45, 0.45, 0.45), line = rgb(0.82, 0.82, 0.82), band = rgb(0.93, 0.93, 0.93);
  const groups = controlGroups(inv.lines, familyLabel);
  const allFamilies = groups.flatMap((g) => g.families);
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  const header = (first: boolean) => {
    page = doc.addPage([W, H]);
    pages.push(page);
    y = H - M;
    page.drawText(ansi(labels.title.toUpperCase()), { x: M, y: y - 10, size: 9, font: bold, color: mute });
    page.drawText(fit(inv.supplier ?? "—", bold, 18, W - 2 * M - 160), { x: M, y: y - 32, size: 18, font: bold, color: ink });
    const right = `${labels.invoice} ${inv.invoice_number ?? "—"} · ${itDate(inv.invoice_date)}`;
    page.drawText(ansi(right), { x: W - M - bold.widthOfTextAtSize(ansi(right), 11), y: y - 30, size: 11, font: bold, color: ink });
    y -= 46;
    if (first) {
      const m = inv.meta ?? {};
      const pieces = allFamilies.reduce((s, g) => s + g.rows.reduce((t, r) => t + r.qty, 0), 0);
      const items = allFamilies.reduce((s, g) => s + g.rows.length, 0);
      const facts: [string, string][] = [
        [labels.order, [m.order_ref, m.order_date && itDate(m.order_date)].filter(Boolean).join(" · ") || "—"],
        [labels.deliveryNote, [m.delivery_note, m.delivery_date && itDate(m.delivery_date)].filter(Boolean).join(" · ") || "—"],
        [labels.supplierOrder, m.supplier_order || "—"],
        [labels.packages, m.packages != null ? String(m.packages) : "—"],
        [labels.weight, [m.gross_weight != null && `${fmtQty(m.gross_weight)} kg`, m.net_weight != null && `${labels.net} ${fmtQty(m.net_weight)} kg`].filter(Boolean).join(" · ") || "—"],
        [labels.total, fmtMoney(inv.total, inv.currency)],
        [labels.items, `${nCodes(items, labels)} · ${fmtQty(pieces)} ${labels.pieces}`],
        [labels.delivery, m.incoterm || "—"],
      ];
      const colW = (W - 2 * M) / 4;
      facts.forEach(([k, v], i) => {
        const x = M + (i % 4) * colW;
        const yy = y - Math.floor(i / 4) * 30;
        page.drawText(ansi(k.toUpperCase()), { x, y: yy - 8, size: 6.5, font: bold, color: mute });
        page.drawText(fit(v, font, 9.5, colW - 8), { x, y: yy - 20, size: 9.5, font, color: ink });
      });
      y -= 66;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: ink });
      y -= 8;
    }
  };

  const colBox = M, colCode = M + 22, colDesc = M + 150, colQty = W - M;
  const rowH = 17;
  const tableHead = () => {
    page.drawText(ansi(labels.code.toUpperCase()), { x: colCode, y: y - 10, size: 6.5, font: bold, color: mute });
    page.drawText(ansi(labels.description.toUpperCase()), { x: colDesc, y: y - 10, size: 6.5, font: bold, color: mute });
    const q = ansi(labels.qty.toUpperCase());
    page.drawText(q, { x: colQty - bold.widthOfTextAtSize(q, 6.5), y: y - 10, size: 6.5, font: bold, color: mute });
    y -= 16;
  };
  const need = (h: number) => {
    if (y - h < M + 24) {
      header(false);
      tableHead();
    }
  };

  header(true);
  const dark = rgb(0.12, 0.12, 0.12), white = rgb(1, 1, 1);
  for (const grp of groups) {
    const gRows = grp.families.flatMap((f) => f.rows);
    need(26 + 22 + 16 + rowH * 2);
    page.drawRectangle({ x: M, y: y - 22, width: W - 2 * M, height: 22, color: dark });
    page.drawText(fit(grp.group || labels.otherGroup, bold, 13, W - 2 * M - 160), { x: M + 8, y: y - 16, size: 13, font: bold, color: white });
    const gsub = ansi(`${nCodes(gRows.length, labels)} · ${fmtQty(gRows.reduce((t, r) => t + r.qty, 0))} ${labels.pieces}`);
    page.drawText(gsub, { x: W - M - 8 - font.widthOfTextAtSize(gsub, 9), y: y - 15, size: 9, font, color: white });
    y -= 28;
    for (const g of grp.families) {
      need(20 + 16 + rowH * 2);
      const total = g.rows.reduce((s, r) => s + r.qty, 0);
      page.drawRectangle({ x: M, y: y - 17, width: W - 2 * M, height: 17, color: band });
      page.drawText(fit(g.family, bold, 10, W - 2 * M - 140), { x: M + 6, y: y - 12.5, size: 10, font: bold, color: ink });
      const sub = ansi(`${nCodes(g.rows.length, labels)} · ${fmtQty(total)} ${labels.pieces}`);
      page.drawText(sub, { x: W - M - 6 - font.widthOfTextAtSize(sub, 8.5), y: y - 12, size: 8.5, font, color: mute });
      y -= 20;
      tableHead();
      for (const r of g.rows) {
        need(rowH);
        page.drawRectangle({ x: colBox, y: y - 12, width: 10, height: 10, borderColor: ink, borderWidth: 0.8 });
        page.drawText(fit(r.code, bold, 9.5, colDesc - colCode - 8), { x: colCode, y: y - 10.5, size: 9.5, font: bold, color: ink });
        page.drawText(fit(r.description, font, 9, colQty - colDesc - 50), { x: colDesc, y: y - 10.5, size: 9, font, color: ink });
        const q = fmtQty(r.qty);
        page.drawText(q, { x: colQty - bold.widthOfTextAtSize(q, 11), y: y - 11, size: 11, font: bold, color: ink });
        page.drawLine({ start: { x: M, y: y - rowH + 2 }, end: { x: W - M, y: y - rowH + 2 }, thickness: 0.4, color: line });
        y -= rowH;
      }
      y -= 8;
    }
    y -= 8;
  }

  need(40);
  y -= 14;
  page.drawText(ansi(`${labels.checkedBy} ____________________________      ${labels.date} ______________`), { x: M, y, size: 9, font, color: ink });

  pages.forEach((p, i) => {
    const s = ansi(`${inv.supplier ?? ""} · ${labels.invoice} ${inv.invoice_number ?? ""} · ${i + 1}/${pages.length}`);
    p.drawText(s, { x: W - M - font.widthOfTextAtSize(s, 7.5), y: M - 14, size: 7.5, font, color: mute });
  });
  return doc.save();
}

export async function downloadControlPdf(inv: Inv, familyLabel: (p: string) => string, labels: Record<string, string>) {
  const bytes = await buildControlPdf(inv, familyLabel, labels);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `controllo-${fileBase(inv)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=windows-1252" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Baixa os 2 CSV do Import CSV > Movimenti di magazzino: testate e righe. */
export async function downloadMexalCsv(inv: Inv, opts: MexalOptions, rows?: MexalRow[]) {
  const { MEXAL_TESTATE, MEXAL_RIGHE } = await import("./mexalHeaders");
  const { testate, righe } = mexalCsv(inv, opts, { testate: MEXAL_TESTATE, righe: MEXAL_RIGHE }, rows);
  const base = `${opts.sigla ?? "BF"}${opts.number}`;
  downloadText(`${base}-testate.csv`, testate);
  // segundo download um instante depois, para o navegador não juntar os dois
  await new Promise((r) => setTimeout(r, 400));
  downloadText(`${base}-righe.csv`, righe);
}
