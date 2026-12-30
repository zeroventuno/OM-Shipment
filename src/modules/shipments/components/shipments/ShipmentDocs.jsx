import { FileText, Loader2, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { storageService } from '../../services/storage';

/**
 * Fatura e PDF de exportação guardados com o envio, para o e-mail ao cliente
 * ou ao distribuidor. Quem carrega e grava é o formulário do envio.
 */
export function ShipmentDocs({ documents, busy, error, onAdd, onRemove }) {
    const { t } = useTranslation();
    const open = async (path) => {
        // a aba abre no clique; depois de um await o navegador a bloquearia
        const tab = window.open('', '_blank');
        try {
            const url = await storageService.getPodUrl(path);
            if (tab) { tab.opener = null; tab.location.href = url; }
        } catch {
            tab?.close();
        }
    };
    return (
        <div className="space-y-3">
            {documents.map((d) => (
                <div key={d.path} className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                    <FileText className="h-5 w-5 shrink-0 text-destructive" />
                    <button type="button" onClick={() => open(d.path)} className="min-w-0 flex-1 text-left text-sm">
                        <span className="block truncate text-primary hover:underline">{d.name}</span>
                        <span className="block text-xs text-muted-foreground">{t(`sd.kind.${d.kind}`)}</span>
                    </button>
                    <button type="button" onClick={() => onRemove(d.path)} aria-label={t('sd.remove')} title={t('sd.remove')} className="shrink-0 p-1 text-gray-400 hover:text-error">
                        <X className="h-4 w-4" />
                    </button>
                </div>
            ))}
            <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-300 text-sm text-gray-500 hover:border-primary hover:bg-primary/5">
                {busy ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <Upload className="h-4 w-4" />}
                {busy ? t('Uploading...') : t('sd.attach')}
                <input type="file" className="hidden" accept="application/pdf,.pdf" disabled={busy}
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onAdd(f, 'invoice'); }} />
            </label>
            {error && <p role="alert" className="text-xs text-error">{error}</p>}
            <p className="text-xs italic text-gray-500">{t('sd.hint')}</p>
        </div>
    );
}
