import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { MexalItem } from "./mexalMatch";

/** Artigos cujo código + descrição contêm todas as palavras digitadas. */
export function searchItems(items: MexalItem[], query: string, limit = 30): MexalItem[] {
  const words = query.toUpperCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: MexalItem[] = [];
  for (const it of items) {
    const hay = `${it.code} ${it.description}`.toUpperCase();
    if (words.every((w) => hay.includes(w))) {
      out.push(it);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/**
 * Campo do artigo do Mexal: digita o código ou palavras da descrição
 * ("red 170 w/o") e escolhe na lista.
 */
const LIMIT = 30;

export default function ItemPicker({ value, onChange, items, invalid, label, placeholder }: {
  value: string;
  onChange: (code: string) => void;
  items: MexalItem[];
  invalid?: boolean;
  label: string;
  placeholder?: string;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Busca um a mais que o limite só para saber se há mais resultados.
  const found = useMemo(() => (query ? searchItems(items, query, LIMIT + 1) : []), [items, query]);
  const results = found.slice(0, LIMIT);
  const more = found.length > LIMIT;
  const open = query != null && pos != null && results.length > 0;

  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 460) });
  };
  useEffect(() => {
    if (query == null) return;
    // Rolar a própria lista não fecha nada; rolar a página acompanha o campo.
    const follow = (e: Event) => {
      if (listRef.current && e.target instanceof Node && listRef.current.contains(e.target)) return;
      const r = ref.current?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > window.innerHeight) setPos(null);
      else setPos({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 460) });
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => { window.removeEventListener("scroll", follow, true); window.removeEventListener("resize", follow); };
  }, [query]);

  const pick = (code: string) => { onChange(code); setQuery(null); setPos(null); };
  const finish = () => {
    if (query == null) return;
    const q = query.trim();
    const exact = items.find((i) => i.code.toUpperCase() === q.toUpperCase());
    if (exact) onChange(exact.code);
    else if (!q) onChange("");
    setQuery(null);
    setPos(null);
  };

  return (
    <>
      <Input
        ref={ref}
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        autoComplete="off"
        placeholder={placeholder}
        value={query ?? value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => { setQuery(e.target.value); setActive(0); place(); }}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && open) { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
          else if (e.key === "ArrowUp" && open) { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && open) { e.preventDefault(); pick(results[active].code); }
          else if (e.key === "Escape") { setQuery(null); setPos(null); }
        }}
        className={cn("h-8 w-44 font-mono text-xs", invalid && "border-destructive")}
      />
      {open && createPortal(
        <ul
          ref={listRef}
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
          style={{ left: pos.left, top: pos.top, width: pos.width }}
          className="fixed z-50 max-h-72 overflow-auto rounded-xl border border-border bg-popover p-1 text-xs shadow-lg"
        >
          {results.map((it, k) => (
            <li
              key={it.code}
              role="option"
              aria-selected={k === active}
              onMouseDown={(e) => { e.preventDefault(); pick(it.code); }}
              onMouseEnter={() => setActive(k)}
              className={cn("flex cursor-pointer gap-3 rounded-lg px-2 py-1.5", k === active && "bg-muted")}
            >
              <span className="w-32 shrink-0 font-mono">{it.code}</span>
              <span className="text-muted-foreground">{it.description}</span>
            </li>
          ))}
          {more && <li className="px-2 py-1.5 text-muted-foreground italic">{t("mg.pickMore", { n: LIMIT })}</li>}
        </ul>,
        document.body,
      )}
    </>
  );
}
