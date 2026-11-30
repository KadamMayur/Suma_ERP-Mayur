import { useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useApi } from '@/hooks/useApi';
import { useAuth } from '@/contexts/AuthContext';
import { api, errorMessage } from '@/services/api';
import { CHART, tooltipStyle } from '@/utils/chart';
import { dateTime } from '@/utils/format';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { ErrorState } from '@/components/common';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { TableSkeleton } from '@/components/ui/skeleton';

interface BudgetLine {
  category: string;
  item: string;
  quantity: number;
  unitCost: number;
  amount: number;
}
interface BudgetUpload {
  id: string;
  fileName: string;
  currency: string;
  totalBudget: number;
  itemCount: number;
  uploadedAt: string;
  uploadedByName?: string;
}
interface ProjectBudgetDashboard {
  current?: BudgetUpload;
  categoryTotals: { category: string; amount: number; itemCount: number }[];
  items: BudgetLine[];
  uploads: BudgetUpload[];
}

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY', 'SGD'];
const TEMPLATE = 'category,item,quantity,unit_cost\r\nStaffing,Project manager,1,75000\r\nInfrastructure,Cloud hosting,12,2500\r\n';

function money(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'project-budget-template.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function ProjectBudget({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [currency, setCurrency] = useState('INR');
  const [uploading, setUploading] = useState(false);
  const { data, error, loading, reload } = useApi<ProjectBudgetDashboard>(`/projects/${projectId}/budget`);
  const canWrite = can('PROJECT_WRITE');

  const upload = async () => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    try {
      await api.post(`/projects/${projectId}/budget`, form, { params: { currency } });
      toast.success('Project budget calculated');
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="mt-5 space-y-4" aria-labelledby="project-budget-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="project-budget-heading" className="font-display text-xl font-semibold">Project budget</h2>
          <p className="mt-1 text-sm text-muted-foreground">Cost estimate calculated from the latest uploaded bill of quantities.</p>
        </div>
        <Button size="sm" variant="outline" onClick={downloadTemplate}><Download /> Download CSV template</Button>
      </div>

      {canWrite && (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 pt-5">
            <label className="min-w-[220px] flex-1 text-xs font-medium text-muted-foreground">
              Budget file (.csv or .xlsx)
              <input ref={fileInput} type="file" accept=".csv,.xlsx" className="mt-1.5 block w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-semibold"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <label className="w-32 text-xs font-medium text-muted-foreground">
              Currency
              <NativeSelect className="mt-1.5" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
              </NativeSelect>
            </label>
            <Button disabled={!file || uploading} loading={uploading} onClick={upload}><Upload /> Calculate budget</Button>
            <p className="basis-full text-xs text-muted-foreground">Required columns: item, quantity, unit_cost. Category is optional. Quantities and unit costs are multiplied per line; values are rounded to two decimal places.</p>
          </CardContent>
        </Card>
      )}

      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data ? <Card><TableSkeleton /></Card> : data && !data.current ? (
        <Card><CardContent className="py-12 text-center">
          <FileSpreadsheet className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-semibold">No budget uploaded yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Use the CSV template or upload an .xlsx file with item, quantity, and unit_cost columns.</p>
        </CardContent></Card>
      ) : data?.current ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <BudgetMetric label="Estimated project budget" value={money(data.current.totalBudget, data.current.currency)} />
            <BudgetMetric label="Budget line items" value={data.current.itemCount.toLocaleString()} />
            <BudgetMetric label="Cost categories" value={data.categoryTotals.length.toLocaleString()} />
            <BudgetMetric label="Last calculated" value={dateTime(data.current.uploadedAt)} />
          </div>
          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="xl:col-span-3">
              <CardHeader><div><CardTitle>Budget by category</CardTitle><CardDescription>Largest categories in the latest upload</CardDescription></div></CardHeader>
              <CardContent className="h-[300px]">
                {data.categoryTotals.length === 0 ? <p className="text-sm text-muted-foreground">No category totals available.</p> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.categoryTotals.slice(0, 10)} layout="vertical" margin={{ left: 12, right: 12 }}>
                      <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 10, fill: CHART.axis }} tickLine={false} axisLine={false} tickFormatter={(v: number) => new Intl.NumberFormat(undefined, { notation: 'compact' }).format(v)} />
                      <YAxis type="category" dataKey="category" width={100} tick={{ fontSize: 10, fill: CHART.axis }} tickLine={false} axisLine={false} />
                      <RTooltip {...tooltipStyle} formatter={(value: number) => money(value, data.current!.currency)} />
                      <Bar dataKey="amount" name="Budget" fill={CHART.primary} radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
            <Card className="xl:col-span-2">
              <CardHeader><div><CardTitle>Category totals</CardTitle><CardDescription>Spend share from the current estimate</CardDescription></div></CardHeader>
              <CardContent className="max-h-[300px] space-y-2 overflow-auto">
                {data.categoryTotals.map((c) => (
                  <div key={c.category} className="rounded-xl bg-muted/50 px-3 py-2.5">
                    <div className="flex items-start justify-between gap-3 text-sm"><span className="font-medium">{c.category}</span><span className="num font-semibold">{money(c.amount, data.current!.currency)}</span></div>
                    <p className="mt-1 text-xs text-muted-foreground">{c.itemCount} {c.itemCount === 1 ? 'line item' : 'line items'} · {data.current!.totalBudget ? ((c.amount / data.current!.totalBudget) * 100).toFixed(1) : '0.0'}%</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader><div><CardTitle>Budget breakdown</CardTitle><CardDescription>{data.current.fileName} · Uploaded {dateTime(data.current.uploadedAt)}{data.current.uploadedByName ? ` by ${data.current.uploadedByName}` : ''}</CardDescription></div></CardHeader>
            <CardContent className="overflow-x-auto px-0">
              <Table>
                <THead><TR><TH>Category</TH><TH>Item</TH><TH className="text-right">Quantity</TH><TH className="text-right">Unit cost</TH><TH className="text-right">Line total</TH></TR></THead>
                <TBody>{data.items.map((item, index) => (
                  <TR key={`${item.category}-${item.item}-${index}`}>
                    <TD>{item.category}</TD><TD className="font-medium">{item.item}</TD><TD className="num text-right">{item.quantity}</TD>
                    <TD className="num text-right">{money(item.unitCost, data.current!.currency)}</TD><TD className="num text-right font-semibold">{money(item.amount, data.current!.currency)}</TD>
                  </TR>
                ))}</TBody>
              </Table>
            </CardContent>
          </Card>
          {data.uploads.length > 1 && <Card>
            <CardHeader><div><CardTitle>Upload history</CardTitle><CardDescription>Most recent budget calculations for this project</CardDescription></div></CardHeader>
            <CardContent className="overflow-x-auto px-0">
              <Table>
                <THead><TR><TH>File</TH><TH>Uploaded</TH><TH className="text-right">Items</TH><TH className="text-right">Estimated budget</TH></TR></THead>
                <TBody>{data.uploads.map((upload) => (
                  <TR key={upload.id}><TD className="font-medium">{upload.fileName}</TD>
                    <TD>{dateTime(upload.uploadedAt)}{upload.uploadedByName ? ` · ${upload.uploadedByName}` : ''}</TD>
                    <TD className="num text-right">{upload.itemCount}</TD><TD className="num text-right font-semibold">{money(upload.totalBudget, upload.currency)}</TD></TR>
                ))}</TBody>
              </Table>
            </CardContent>
          </Card>}
        </>
      ) : null}
    </section>
  );
}

function BudgetMetric({ label, value }: { label: string; value: string }) {
  return <Card><CardContent className="px-5 py-4">
    <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
    <p className="display-num mt-2 break-words text-xl font-semibold text-primary">{value}</p>
  </CardContent></Card>;
}
