import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, RotateCcw, Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/modules/customers/fields";
import { LIST_OPTIONS_KEY, addOption, checkOption, listOptions, optionLabel, setOptionActive, type ListName, type OptionRow } from "./api";

/** "Modifica lista" ao lado de um campo de escolha. */
export function ListOptionsButton({ list, label = "lo.manage" }: { list: ListName; label?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-primary hover:underline">
        <Settings2 className="h-3.5 w-3.5" />{t(label)}
      </button>
      {open && <ListOptionsDialog list={list} onClose={() => setOpen(false)} />}
    </>
  );
}

function ListOptionsDialog({ list, onClose }: { list: ListName; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: LIST_OPTIONS_KEY, queryFn: listOptions });
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const rows = (query.data ?? []).filter((r) => r.list === list);
  const active = rows.filter((r) => r.active);
  const removed = rows.filter((r) => !r.active);
  const label = (r: OptionRow) => optionLabel(list, r.value, t);

  const refresh = () => qc.invalidateQueries({ queryKey: LIST_OPTIONS_KEY });
  const onError = (e: Error) => setError(e.message);
  const add = useMutation({ mutationFn: (v: string) => addOption(list, v, rows), onSuccess: () => { setValue(""); return refresh(); }, onError });
  const toggle = useMutation({ mutationFn: (r: OptionRow) => setOptionActive(r.id, !r.active), onSuccess: refresh, onError });
  const submit = () => {
    if (!query.data || add.isPending) return;
    const r = checkOption(list, value, rows, t);
    if ("error" in r) return setError(t(r.error));
    setError("");
    add.mutate(r.value);
  };
  const flip = (r: OptionRow) => {
    if (r.active && active.length === 1) return setError(t("lo.last"));
    setError("");
    toggle.mutate(r);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t(`lo.title.${list}`)}</DialogTitle>
          <DialogDescription>{t("lo.hint")}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-5">
          {/* sem <form>: esta janela abre dentro do formulário de envio ou de garantia */}
          <div className="flex flex-col gap-2">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label={t("lo.new")}>
                  <Input value={value} maxLength={60} onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
                </Field>
              </div>
              <Button type="button" onClick={submit} disabled={!query.data || add.isPending}>{add.isPending && <Loader2 className="animate-spin" />}{t("lo.add")}</Button>
            </div>
            {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
          </div>
          {query.isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
          {query.error && <p role="alert" className="text-sm text-destructive">{(query.error as Error).message}</p>}
          <ul className="flex flex-col">
            {active.map((r) => (
              <li key={r.id} className="flex items-center gap-1 border-b border-muted last:border-0">
                <span className="min-w-0 flex-1 break-words text-sm font-semibold">{label(r)}</span>
                <button type="button" disabled={toggle.isPending} title={t("lo.remove")} aria-label={`${t("lo.remove")}: ${label(r)}`} onClick={() => flip(r)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          {removed.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="eyebrow">{t("lo.removed")}</span>
              {removed.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                  <span className="min-w-0 break-words">{label(r)}</span>
                  <Button type="button" size="sm" variant="outline" disabled={toggle.isPending} onClick={() => flip(r)}><RotateCcw /> {t("lo.restore")}</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
