import { Fragment, useRef, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { ErrorState, PageHeader } from '@/components/common';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useLookups } from '@/hooks/useLookups';
import { api, errorMessage, isTimeoutError } from '@/services/api';
import type { TicketDetail } from '@/types/api';
import { titleCase } from '@/utils/format';

interface ImportRow {
  id: string;
  ticketNumber: string;
  externalTicketNumber: string;
  title: string;
  status: string;
  priority: string;
  projectCode: string;
  created: boolean;
}

interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
  total: number;
  tickets: ImportRow[];
}

const EXAMPLE = [
  'ticket_number,project_code,title,description,status,priority,reporter_name,reporter_email',
  'LEGACY-1001,PROJECT_CODE,Example support request,Imported description,NEW,MEDIUM,Alex Example,alex@example.com',
].join('\r\n') + '\r\n';

function downloadExample() {
  const url = URL.createObjectURL(new Blob([EXAMPLE], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ticket-log-template.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function TicketLogImportPage() {
  const lookups = useLookups();
  const fileInput = useRef<HTMLInputElement>(null);
  const sheetRequestId = useRef(0);
  const uploadInProgress = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [defaultProjectId, setDefaultProjectId] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [sheetName, setSheetName] = useState('');
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [sheetLoadFailed, setSheetLoadFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [rowDetails, setRowDetails] = useState<Record<string, TicketDetail>>({});
  const [loadingDetails, setLoadingDetails] = useState<Record<string, boolean>>({});
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});
  const detailRequests = useRef(new Set<string>());

  const selectFile = async (selectedFile: File | null) => {
    const requestId = ++sheetRequestId.current;
    setFile(selectedFile);
    setSheetNames([]);
    setSheetName('');
    setSheetLoadFailed(false);
    setLoadingSheets(false);
    setError(null);
    setResult(null);
    setExpandedRows({});
    setRowDetails({});
    setDetailErrors({});
    if (!selectedFile?.name.toLowerCase().endsWith('.xlsx')) return;

    const form = new FormData();
    form.append('file', selectedFile);
    setLoadingSheets(true);
    try {
      const response = await api.post<string[]>('/tickets/import-log-sheet/sheets', form);
      if (requestId !== sheetRequestId.current) return;
      setSheetNames(response.data);
      setSheetName(response.data[0] ?? '');
      if (response.data.length === 0) setError('The workbook contains no worksheets.');
    } catch (e) {
      if (requestId !== sheetRequestId.current) return;
      setSheetLoadFailed(true);
      const message = errorMessage(e);
      setError(message);
      toast.error(message);
    } finally {
      if (requestId === sheetRequestId.current) setLoadingSheets(false);
    }
  };

  const upload = async () => {
    if (!file || uploadInProgress.current) return;
    uploadInProgress.current = true;
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    setError(null);
    try {
      const response = await api.post<ImportResult>('/tickets/import-log-sheet', form, {
        params: {
          defaultProjectId: defaultProjectId || undefined,
          sheetName: file.name.toLowerCase().endsWith('.xlsx') ? sheetName : undefined,
        },
        timeout: 300_000,
      });
      setResult(response.data);
      setFile(null);
      setSheetNames([]);
      setSheetName('');
      setExpandedRows({});
      setRowDetails({});
      setDetailErrors({});
      if (fileInput.current) fileInput.current.value = '';
      toast.success(`${response.data.created} created, ${response.data.updated} updated, ${response.data.skipped} skipped`);
    } catch (e) {
      const message = isTimeoutError(e)
        ? 'The import is taking longer than expected. The server may still be processing it; check for imported tickets before retrying.'
        : errorMessage(e);
      setError(message);
      toast.error(message);
    } finally {
      uploadInProgress.current = false;
      setUploading(false);
    }
  };

  const toggleDetails = async (ticketId: string) => {
    const isExpanded = Boolean(expandedRows[ticketId]);
    setExpandedRows((current) => ({ ...current, [ticketId]: !isExpanded }));
    if (isExpanded || rowDetails[ticketId] || detailRequests.current.has(ticketId)) return;

    detailRequests.current.add(ticketId);
    setLoadingDetails((current) => ({ ...current, [ticketId]: true }));
    setDetailErrors((current) => ({ ...current, [ticketId]: '' }));
    try {
      const response = await api.get<TicketDetail>(`/tickets/${ticketId}`);
      setRowDetails((current) => ({ ...current, [ticketId]: response.data }));
    } catch (e) {
      const message = errorMessage(e);
      setDetailErrors((current) => ({ ...current, [ticketId]: message }));
      toast.error(message);
    } finally {
      detailRequests.current.delete(ticketId);
      setLoadingDetails((current) => ({ ...current, [ticketId]: false }));
    }
  };

  const isExcel = file?.name.toLowerCase().endsWith('.xlsx') ?? false;

  return (
    <>
      <PageHeader title="Import ticket log" description="Create new tickets or update existing tickets from a CSV or selected Excel worksheet." />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div><CardTitle>Upload log sheet</CardTitle><CardDescription>Headers and rows are read directly from the selected file.</CardDescription></div>
            <Button size="sm" variant="outline" onClick={downloadExample}><FileSpreadsheet /> CSV example</Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block text-xs font-medium text-muted-foreground">
              Log file (.csv or .xlsx)
              <input ref={fileInput} type="file" accept=".csv,.xlsx" className="mt-1.5 block w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-semibold"
                onChange={(e) => {
                  const selectedFile = e.currentTarget.files?.[0] ?? null;
                  e.currentTarget.value = '';
                  void selectFile(selectedFile);
                }} />
            </label>
            {isExcel && (
              <label className="block max-w-sm text-xs font-medium text-muted-foreground">
                Worksheet to import
                <NativeSelect className="mt-1.5" value={sheetName} disabled={loadingSheets || sheetNames.length === 0}
                  onChange={(e) => setSheetName(e.target.value)}>
                  {loadingSheets && <option value="">Loading worksheets...</option>}
                  {!loadingSheets && sheetNames.length === 0 && <option value="">No worksheets available</option>}
                  {sheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
                </NativeSelect>
              </label>
            )}
            <label className="block max-w-sm text-xs font-medium text-muted-foreground">
              Default project <span className="font-normal">(used when a row's project is missing or unrecognized)</span>
              <NativeSelect className="mt-1.5" value={defaultProjectId} onChange={(e) => setDefaultProjectId(e.target.value)}>
                <option value="">Use project from each row</option>
                {lookups.projects.map((project) => <option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}
              </NativeSelect>
            </label>
            <Button disabled={!file || uploading || loadingSheets || sheetLoadFailed || (isExcel && !sheetName)}
              loading={uploading} onClick={upload}><Upload /> Import tickets</Button>
            {uploading && <p role="status" className="text-sm text-muted-foreground">Importing tickets. Large workbooks can take a few minutes; please keep this page open and do not retry while it is processing.</p>}
            <div className="rounded-xl bg-muted/60 p-4 text-sm">
              <p className="font-semibold">Flexible columns</p>
              <p className="mt-1 text-muted-foreground">For Excel workbooks, choose the worksheet containing the ticket log. Its first non-empty row is read as headers. Common variants such as Ticket No, Case ID, Subject, Project, State, Severity, and Requester are detected automatically. Other columns are kept as imported ticket details.</p>
              <p className="mt-2 text-xs text-muted-foreground">If ticket number is not found, the first available column is used; if title is not found, a title is generated. Rows with a blank ticket number are skipped when a ticket-number column is present. Choose a default project if project values are missing or unrecognized. Original status and priority values are retained as imported details. Maximum 5,000 rows and 200 columns.</p>
              <p className="mt-2 text-xs text-muted-foreground">Rows with a matching ticket number are updated; repeated numbers in the file update the same ticket in row order. New rows create tickets and preserve their source number as a searchable external reference. The upload is atomic: an invalid row rejects the whole file.</p>
            </div>
            {error && <ErrorState message={error} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Find imported tickets</CardTitle><CardDescription>Search by ticket number in the global search.</CardDescription></div></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">Open the search bar in the top navigation and enter a ticket number. Select a result to view its full details, history, status, priority, project, reporter, and SLA.</p>
          </CardContent>
        </Card>
      </div>
      {result && (
        <Card className="mt-4">
          <CardHeader className="flex-row items-center justify-between gap-4">
            <div><CardTitle>Import complete</CardTitle><CardDescription>{result.total} rows scanned · {result.created} created · {result.updated} updated · {result.skipped} skipped (no ticket number)</CardDescription></div>
            <div className="flex shrink-0 gap-4 text-sm font-semibold">
              <Link to="/tickets?view=open&sort=updated" className="text-primary hover:underline">View open tickets</Link>
              <Link to="/tickets?view=all&sort=updated" className="text-primary hover:underline">View all tickets</Link>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto px-0">
            <Table>
              <THead><TR><TH>Sheet ticket number</TH><TH>SUMA ticket</TH><TH>Project</TH><TH>Title</TH><TH>Status</TH><TH>Priority</TH><TH>Result</TH><TH>Details</TH></TR></THead>
              <TBody>{result.tickets.map((ticket, index) => (
                <Fragment key={`${ticket.id}-${index}`}>
                  <TR>
                    <TD className="num">{ticket.externalTicketNumber}</TD>
                    <TD><Link to={`/tickets/${ticket.id}`} className="font-semibold text-primary hover:underline">{ticket.ticketNumber}</Link></TD>
                    <TD>{ticket.projectCode}</TD><TD>{ticket.title}</TD><TD>{titleCase(ticket.status)}</TD>
                    <TD>{titleCase(ticket.priority)}</TD><TD>{ticket.created ? 'Created' : 'Updated'}</TD>
                    <TD><Button size="sm" variant="outline" onClick={() => { void toggleDetails(ticket.id); }}>
                      {expandedRows[ticket.id] ? 'Hide' : 'Show'}
                    </Button></TD>
                  </TR>
                  {expandedRows[ticket.id] && (
                    <TR>
                      <TD colSpan={8} className="bg-muted/30">
                        {loadingDetails[ticket.id] && <p className="text-sm text-muted-foreground">Loading ticket details...</p>}
                        {detailErrors[ticket.id] && <ErrorState message={detailErrors[ticket.id]} />}
                        {rowDetails[ticket.id] && (
                          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                            {rowDetails[ticket.id].description && (
                              <div className="sm:col-span-2">
                                <p className="text-xs font-medium text-muted-foreground">Description</p>
                                <p className="whitespace-pre-wrap break-words text-sm">{rowDetails[ticket.id].description}</p>
                              </div>
                            )}
                            {rowDetails[ticket.id].reporterName && (
                              <div><p className="text-xs font-medium text-muted-foreground">Reporter</p><p className="break-words text-sm">{rowDetails[ticket.id].reporterName}</p></div>
                            )}
                            {rowDetails[ticket.id].reporterEmail && (
                              <div><p className="text-xs font-medium text-muted-foreground">Reporter email</p><p className="break-words text-sm">{rowDetails[ticket.id].reporterEmail}</p></div>
                            )}
                            {Object.entries(rowDetails[ticket.id].customFields ?? {}).map(([header, value]) => (
                              <div key={header}>
                                <p className="text-xs font-medium text-muted-foreground">{header}</p>
                                <p className="whitespace-pre-wrap break-words text-sm">{value == null ? '—' : String(value)}</p>
                              </div>
                            ))}
                          </div>
                        )}
                        {!loadingDetails[ticket.id] && !detailErrors[ticket.id] && rowDetails[ticket.id]
                          && !rowDetails[ticket.id].description && !rowDetails[ticket.id].reporterName && !rowDetails[ticket.id].reporterEmail
                          && Object.keys(rowDetails[ticket.id].customFields ?? {}).length === 0
                          && <p className="text-sm text-muted-foreground">No additional imported details for this ticket.</p>}
                      </TD>
                    </TR>
                  )}
                </Fragment>
              ))}</TBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
