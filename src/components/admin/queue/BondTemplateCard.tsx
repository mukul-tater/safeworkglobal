import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import {
  createBondTemplate,
  listBondTemplates,
  setActiveBondTemplate,
} from '@/modules/worker-verification/services/verificationService';
import type { BondTemplate } from '@/modules/worker-verification/types';

/** Bond template upload and activation, shown above the Bond tab. */
export default function BondTemplateCard() {
  const [templates, setTemplates] = useState<BondTemplate[]>([]);
  const [uploading, setUploading] = useState(false);
  const [tplForm, setTplForm] = useState({
    version: '',
    title: '',
    address: '',
    instructions: '',
    workerChequeAmount: '',
    guarantorChequeAmount: '',
  });
  const [tplFile, setTplFile] = useState<File | null>(null);

  useEffect(() => {
    listBondTemplates().then(setTemplates).catch(() => setTemplates([]));
  }, []);

  return (
    <Card className="p-4 mb-4 space-y-3">
      <h2 className="font-semibold">Bond template</h2>
      <div className="grid sm:grid-cols-2 gap-2">
        <Input
          placeholder="Version (e.g. v1.2)"
          value={tplForm.version}
          onChange={(e) => setTplForm((f) => ({ ...f, version: e.target.value }))}
        />
        <Input
          placeholder="Title"
          value={tplForm.title}
          onChange={(e) => setTplForm((f) => ({ ...f, title: e.target.value }))}
        />
      </div>
      <Input
        placeholder="Courier address for the signed original"
        value={tplForm.address}
        onChange={(e) => setTplForm((f) => ({ ...f, address: e.target.value }))}
      />
      <Textarea
        rows={2}
        placeholder="Instructions shown to the worker"
        value={tplForm.instructions}
        onChange={(e) => setTplForm((f) => ({ ...f, instructions: e.target.value }))}
      />
      <div className="grid sm:grid-cols-2 gap-2">
        <Input
          type="number"
          placeholder="Worker cheque amount"
          value={tplForm.workerChequeAmount}
          onChange={(e) => setTplForm((f) => ({ ...f, workerChequeAmount: e.target.value }))}
        />
        <Input
          type="number"
          placeholder="Guarantor cheque amount"
          value={tplForm.guarantorChequeAmount}
          onChange={(e) => setTplForm((f) => ({ ...f, guarantorChequeAmount: e.target.value }))}
        />
      </div>
      <Input
        type="file"
        accept="application/pdf"
        onChange={(e) => setTplFile(e.target.files?.[0] || null)}
      />
      <Button
        size="sm"
        disabled={uploading}
        onClick={async () => {
          if (!tplFile || !tplForm.version || !tplForm.title || !tplForm.address) {
            toast.error('Version, title, courier address and PDF are required');
            return;
          }
          setUploading(true);
          try {
            await createBondTemplate({
              version: tplForm.version,
              title: tplForm.title,
              courierAddress: tplForm.address,
              instructions: tplForm.instructions,
              file: tplFile,
              workerChequeAmount: tplForm.workerChequeAmount ? Number(tplForm.workerChequeAmount) : null,
              guarantorChequeAmount: tplForm.guarantorChequeAmount ? Number(tplForm.guarantorChequeAmount) : null,
            });
            toast.success('Bond template uploaded and set active');
            setTplForm({
              version: '',
              title: '',
              address: '',
              instructions: '',
              workerChequeAmount: '',
              guarantorChequeAmount: '',
            });
            setTplFile(null);
            setTemplates(await listBondTemplates());
          } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Upload failed');
          } finally {
            setUploading(false);
          }
        }}
      >
        {uploading && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
        Upload &amp; set active
      </Button>

      <div className="space-y-2 pt-2 border-t border-border">
        {templates.length === 0 ? (
          <p className="text-xs text-muted-foreground">No templates uploaded yet.</p>
        ) : (
          templates.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2">
                {t.active && <Badge>Active</Badge>}
                {t.version} — {t.title}
                <a
                  href={t.file_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary inline-flex items-center gap-1"
                >
                  PDF <ExternalLink className="h-3 w-3" />
                </a>
              </span>
              {!t.active && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await setActiveBondTemplate(t.id);
                      setTemplates(await listBondTemplates());
                      toast.success('Template activated');
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : 'Failed');
                    }
                  }}
                >
                  Make active
                </Button>
              )}
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
