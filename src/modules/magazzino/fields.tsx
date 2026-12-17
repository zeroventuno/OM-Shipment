import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { parseInput } from "./invoice";

/** Campo numérico que aceita "1.987,08" ou "1987.08" e só grava ao sair. */
export function NumField({ value, onChange, className, decimals = 2, ...rest }: { value: number | null; onChange: (n: number | null) => void; className?: string; decimals?: number; "aria-label"?: string; placeholder?: string }) {
  const show = (n: number | null) => (n == null ? "" : n.toLocaleString("it-IT", { minimumFractionDigits: decimals === 3 ? 0 : Math.min(decimals, 2), maximumFractionDigits: decimals, useGrouping: false }));
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Input
      {...rest}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(parseInput(text))}
      className={cn("h-9 text-right tabular-nums", className)}
    />
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
