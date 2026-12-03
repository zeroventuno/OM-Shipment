import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, Pencil, RotateCcw, Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/modules/customers/fields";
import { BOX_PRESETS_KEY, checkBox, emptyBoxDraft, listBoxPresets, saveBoxPreset, setBoxActive, toBoxDraft, type BoxPresetRow, type BoxValues } from "./api";

const ICON = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground";

/** Botão "Modifica lista" ao lado da escolha da caixa; abre a lista para editar. */
export function BoxPresetsButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}><Settings2 /> {t("bx.manage")}</Button>
      {open && <BoxPresetsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export function BoxPresetsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: [...BOX_PRESETS_KEY, "all"], queryFn: listBoxPresets });
  const [draft, setDraft] = useState(emptyBoxDraft);
  const [editing, setEditing] = useState<string>();
  const [error, setError] = useState("");
  const rows = list.data ?? [];

  const reset = () => { setDraft(emptyBoxDraft); setEditing(undefined); setError(""); };
  const refresh = () => qc.invalidateQueries({ queryKey: BOX_PRESETS_KEY });
  const onError = (e: Error) => setError(e.message);
  const save = useMutation({ mutationFn: (v: BoxValues) => saveBoxPreset(v, rows, editing), onSuccess: () => { reset(); return refresh(); }, onError });
  const toggle = useMutation({ mutationFn: (p: BoxPresetRow) => setBoxActive(p.id, !p.active), onSuccess: refresh, onError });
  const submit = () => {
    if (!list.data || save.isPending) return;
    const r = checkBox(draft, rows, editing);
    if ("error" in r) return setError(t(r.error));
    setError("");
    save.mutate(r.values);
  };
  const size = (p: BoxPresetRow) => `${[p.width, p.height, p.depth].map((v) => String(v).replace(".", ",")).join(" × ")} cm${p.avg_weight ? ` · ${String(p.avg_weight).replace(".", ",")} kg` : ""}`;
  const removed = rows.filter((p) => !p.active);
  const fields = [["width", t("imp.box.width")], ["height", t("imp.box.height")], ["depth", t("imp.box.depth")], ["avg_weight", t("bx.weight")]] as const;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("bx.title")}</DialogTitle>
          <DialogDescription>{t("bx.hint")}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-5">
          {/* sem <form>: esta janela pode abrir dentro do formulário de envio */}
          <div className="flex flex-col gap-3 rounded-lg border border-border p-4"
            onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); submit(); } }}>
            <span className="text-sm font-bold">{editing ? t("bx.edit") : t("bx.new")}</span>
            <Field label={t("bx.name")}><Input value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {fields.map(([k, label]) => (
                <Field key={k} label={label}><Input inputMode="decimal" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></Field>
              ))}
            </div>
            {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              {editing && <Button type="button" variant="outline" onClick={reset}>{t("Cancel")}</Button>}
              <Button type="button" onClick={submit} disabled={!list.data || save.isPending}>
                {save.isPending && <Loader2 className="animate-spin" />}{editing ? t("Save") : t("bx.add")}
              </Button>
            </div>
          </div>

          {list.isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
          {list.error && <p role="alert" className="text-sm text-destructive">{(list.error as Error).message}</p>}
          {list.data && rows.length === removed.length && <p className="text-sm text-muted-foreground">{t("bx.empty")}</p>}
          <ul className="flex flex-col">
            {rows.filter((p) => p.active).map((p) => (
              <li key={p.id} className="flex items-center gap-1 border-b border-muted py-1.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">{p.name}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">{size(p)}</p>
                </div>
                <button type="button" className={ICON} title={t("Edit")} aria-label={`${t("Edit")} ${p.name}`}
                  onClick={() => { setDraft(toBoxDraft(p)); setEditing(p.id); setError(""); }}><Pencil className="h-4 w-4" /></button>
                <button type="button" className={ICON} title={t("bx.remove")} aria-label={`${t("bx.remove")} ${p.name}`} disabled={toggle.isPending}
                  onClick={() => { if (editing === p.id) reset(); toggle.mutate(p); }}><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>

          {removed.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="eyebrow">{t("bx.removed")}</span>
              {removed.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                  <span className="min-w-0 break-words">{p.name} · {size(p)}</span>
                  <Button type="button" size="sm" variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate(p)}><RotateCcw /> {t("bx.restore")}</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
