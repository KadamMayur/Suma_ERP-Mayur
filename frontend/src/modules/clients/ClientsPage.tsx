import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { CardGrid, FilterBar, GridCard, SearchField, SegmentedControl } from '@/components/layout';
import { useEffect, useState } from 'react';
import { useUrlNumber, useUrlState } from '@/hooks/useUrlState';
import { useFieldArray, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { TableSkeleton } from '@/components/ui/skeleton';
import { Avatar, Can, EmptyState, ErrorState, PageHeader, Pagination } from '@/components/common';
import { useApi } from '@/hooks/useApi';
import { invalidateLookups, useLookups } from '@/hooks/useLookups';
import { api, errorMessage } from '@/services/api';
import type { Client, Page } from '@/types/api';

const MONO = ['bg-gradient-to-br from-[#5B4CF0] to-[#8B5CF6]', 'bg-gradient-to-br from-[#12B886] to-[#2E9BF0]', 'bg-gradient-to-br from-[#F5A524] to-[#F0506E]', 'bg-gradient-to-br from-[#2E9BF0] to-[#5B4CF0]'];

export default function ClientsPage() {
  const [q, setQ] = useUrlState('q');
  const [page, setPage] = useUrlNumber('page');
  const [status, setStatus] = useUrlState('status');
  const { data, error, loading, reload } = useApi<Page<Client>>('/clients', { q: q || undefined, status: status || undefined, page, size: 20 });
  const [editing, setEditing] = useState<Client | null | undefined>(undefined);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [layout, setLayout] = useState<'cards' | 'table'>('cards');
  const deactivate = async (client: Client) => {
    if (!window.confirm(`Deactivate ${client.name}? Its projects and history will remain.`)) return;
    setDeactivatingId(client.id);
    try {
      await api.patch(`/clients/${client.id}/status`, { status: 'INACTIVE' });
      toast.success(`${client.name} deactivated`);
      invalidateLookups();
      reload();
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setDeactivatingId(null); }
  };
  const deleteClient = async (client: Client) => {
    if (!window.confirm(`Permanently delete ${client.name}, its projects, tickets, and related attendance/history? This cannot be undone.`)) return;
    setDeletingId(client.id);
    try {
      await api.delete(`/clients/${client.id}`);
      toast.success(`${client.name} deleted`);
      invalidateLookups();
      reload();
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setDeletingId(null); }
  };
  return (
    <>
      <PageHeader title="Clients" description="Organisations you support, their contacts, account managers and projects."
        actions={<Can permission="CLIENT_WRITE"><Button onClick={() => setEditing(null)}><Plus /> Add client</Button></Can>} />
      <FilterBar right={<SegmentedControl label="Layout" value={layout} onChange={setLayout} options={[{ value: 'cards', label: 'Cards' }, { value: 'table', label: 'Table' }]} />}>
        <SearchField label="Search clients" placeholder="Search name or code…" value={q} onChange={(v) => { setPage(0); setQ(v); }} />
        <NativeSelect aria-label="Status" className="w-36 rounded-full" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></NativeSelect>
      </FilterBar>
      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data ? <Card><TableSkeleton /></Card> : data && (data.content.length === 0 ? <Card><EmptyState title="No clients found" /></Card> : layout === 'cards' ? (
        <>
          <CardGrid>
            {data.content.map((c) => {
              const primary = c.contacts.find((x) => x.primary) ?? c.contacts[0];
              return (
                <GridCard key={c.id}>
                  <div className="flex items-start gap-3">
                    <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl font-display text-sm font-bold text-white ${MONO[c.code.charCodeAt(0) % MONO.length]}`}>{c.code.slice(0, 2)}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-display text-[16px] font-semibold">{c.name}</p><p className="text-xs text-muted-foreground">{c.code} · {c.industry ?? 'No industry'}</p></div>
                    <Badge tone={c.status === 'ACTIVE' ? 'green' : 'neutral'}>{c.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <Link to={`/projects?clientId=${c.id}`} className="rounded-xl bg-muted/70 py-2 hover:bg-accent"><p className="display-num text-lg">{c.projectCount}</p><p className="text-[11px] text-muted-foreground">projects</p></Link>
                    <div className="rounded-xl bg-muted/70 py-2"><p className={`display-num text-lg ${c.openTickets ? 'text-warn' : ''}`}>{c.openTickets}</p><p className="text-[11px] text-muted-foreground">open</p></div>
                    <div className="rounded-xl bg-muted/70 py-2"><p className="display-num text-lg">{c.totalTickets}</p><p className="text-[11px] text-muted-foreground">tickets</p></div>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/60 pt-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">{c.accountManagerName ? <><Avatar name={c.accountManagerName} className="h-7 w-7 text-[9px]" /><span className="truncate">{c.accountManagerName}</span></> : <span className="text-muted-foreground">No account manager</span>}</span>
                    <Can permission="CLIENT_WRITE">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(c)}>Edit</Button>
                      {c.status === 'ACTIVE' && <Button variant="ghost" size="sm" loading={deactivatingId === c.id} onClick={() => deactivate(c)}>Deactivate</Button>}
                      <Button variant="destructive" size="sm" loading={deletingId === c.id} onClick={() => deleteClient(c)}><Trash2 /> Delete</Button>
                    </Can>
                  </div>
                  {primary && <p className="mt-2 truncate text-xs text-muted-foreground">Contact: {primary.name}{primary.email ? ` · ${primary.email}` : ''}</p>}
                </GridCard>
              );
            })}
          </CardGrid>
          <Pagination page={data.page} totalPages={data.totalPages} total={data.totalElements} onPage={setPage} />
        </>
      ) : (
        <Card className="pt-2">
          <Table>
            <THead><TR><TH>Client</TH><TH>Industry</TH><TH>Account manager</TH><TH className="text-right">Projects</TH><TH className="text-right">Open / total tickets</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {data.content.map((c) => (
                <TR key={c.id}>
                  <TD><p className="font-semibold">{c.name}</p><p className="text-xs text-muted-foreground">{c.code}</p></TD>
                  <TD>{c.industry ?? '—'}</TD><TD>{c.accountManagerName ?? '—'}</TD>
                  <TD className="num text-right"><Link className="text-primary hover:underline" to={`/projects?clientId=${c.id}`}>{c.projectCount}</Link></TD>
                  <TD className="num text-right">{c.openTickets} / {c.totalTickets}</TD>
                  <TD><Badge tone={c.status === 'ACTIVE' ? 'green' : 'neutral'}>{c.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge></TD>
                  <TD className="text-right"><Can permission="CLIENT_WRITE"><div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(c)}>Edit</Button>
                    {c.status === 'ACTIVE' && <Button variant="ghost" size="sm" loading={deactivatingId === c.id} onClick={() => deactivate(c)}>Deactivate</Button>}
                    <Button variant="destructive" size="sm" loading={deletingId === c.id} onClick={() => deleteClient(c)}><Trash2 /> Delete</Button>
                  </div></Can></TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination page={data.page} totalPages={data.totalPages} total={data.totalElements} onPage={setPage} />
        </Card>
      ))}
      {editing !== undefined && <ClientDialog client={editing} onClose={(changed) => { setEditing(undefined); if (changed) { invalidateLookups(); reload(); } }} />}
    </>
  );
}

const schema = z.object({
  code: z.string().trim().min(2).max(30).regex(/^[A-Za-z0-9_-]+$/, 'Letters, numbers, - and _ only'),
  name: z.string().trim().min(2, 'Name is required').max(200),
  industry: z.string().max(100).optional(),
  email: z.union([z.literal(''), z.string().email('Enter a valid email')]).optional(),
  phone: z.string().max(40).optional(),
  website: z.string().max(200).optional(),
  address: z.string().max(500).optional(),
  accountManagerId: z.string().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  configuration: z.string().max(4000).optional(),
  contacts: z.array(z.object({ name: z.string().min(1, 'Name required'), email: z.union([z.literal(''), z.string().email('Invalid email')]).optional(), phone: z.string().optional(), roleTitle: z.string().optional(), primary: z.boolean() })),
});
type Form = z.infer<typeof schema>;

function ClientDialog({ client, onClose }: { client: Client | null; onClose: (changed: boolean) => void }) {
  const lk = useLookups();
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { status: 'ACTIVE', contacts: [] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'contacts' });
  useEffect(() => {
    if (client) reset({ code: client.code, name: client.name, industry: client.industry ?? '', email: client.email ?? '', phone: client.phone ?? '', website: client.website ?? '',
      address: client.address ?? '', accountManagerId: client.accountManagerId ?? '', status: client.status, configuration: client.configuration ?? '',
      contacts: client.contacts.map((c) => ({ name: c.name, email: c.email ?? '', phone: c.phone ?? '', roleTitle: c.roleTitle ?? '', primary: c.primary })) });
  }, [client, reset]);
  const submit = async (v: Form) => {
    const body = { ...v, email: v.email || undefined, accountManagerId: v.accountManagerId || undefined, contacts: v.contacts.map((c) => ({ ...c, email: c.email || undefined })) };
    try {
      if (client) await api.put(`/clients/${client.id}`, body); else await api.post('/clients', body);
      toast.success(client ? 'Client updated' : 'Client added');
      onClose(true);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={() => onClose(false)} title={client ? `Edit ${client.name}` : 'Add client'} className="max-w-2xl"
      footer={<><Button variant="outline" onClick={() => onClose(false)}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(submit)}>{client ? 'Save changes' : 'Add client'}</Button></>}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSubmit(submit)} noValidate>
        <Field label="Code" htmlFor="c-code" error={errors.code?.message}><Input id="c-code" {...register('code')} /></Field>
        <Field label="Name" htmlFor="c-name" error={errors.name?.message}><Input id="c-name" {...register('name')} /></Field>
        <Field label="Industry" htmlFor="c-ind"><Input id="c-ind" {...register('industry')} /></Field>
        <Field label="Account manager" htmlFor="c-am"><NativeSelect id="c-am" {...register('accountManagerId')}><option value="">None</option>{lk.users.filter((u) => ['ADMIN', 'MANAGER'].includes(u.role)).map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</NativeSelect></Field>
        <Field label="Email" htmlFor="c-email" error={errors.email?.message}><Input id="c-email" type="email" {...register('email')} /></Field>
        <Field label="Phone" htmlFor="c-phone"><Input id="c-phone" {...register('phone')} /></Field>
        <Field label="Website" htmlFor="c-web"><Input id="c-web" {...register('website')} /></Field>
        <Field label="Status" htmlFor="c-status"><NativeSelect id="c-status" {...register('status')}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></NativeSelect></Field>
        <Field label="Address" htmlFor="c-addr" className="sm:col-span-2"><Input id="c-addr" {...register('address')} /></Field>
        <Field label="Client-specific configuration" htmlFor="c-conf" className="sm:col-span-2" hint="Free-form notes or JSON: escalation contacts, maintenance windows, special handling"><Textarea id="c-conf" rows={3} {...register('configuration')} /></Field>
        <div className="sm:col-span-2">
          <div className="mb-2 flex items-center justify-between"><p className="text-sm font-medium">Contacts</p><Button type="button" variant="outline" size="sm" onClick={() => append({ name: '', email: '', phone: '', roleTitle: '', primary: fields.length === 0 })}><Plus /> Add contact</Button></div>
          {fields.length === 0 && <p className="text-xs text-muted-foreground">No contacts yet.</p>}
          <div className="space-y-2">
            {fields.map((f, i) => (
              <div key={f.id} className="grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-center">
                <Input aria-label="Contact name" placeholder="Name" {...register(`contacts.${i}.name`)} />
                <Input aria-label="Contact email" placeholder="Email" {...register(`contacts.${i}.email`)} />
                <Input aria-label="Contact role" placeholder="Role" {...register(`contacts.${i}.roleTitle`)} />
                <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" {...register(`contacts.${i}.primary`)} /> Primary</label>
                <Button type="button" variant="ghost" size="icon" aria-label="Remove contact" onClick={() => remove(i)}><Trash2 /></Button>
              </div>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}
