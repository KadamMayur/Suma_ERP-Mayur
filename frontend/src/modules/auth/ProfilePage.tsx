import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Avatar, PageHeader } from '@/components/common';
import { IconTile } from '@/components/layout';
import { KeyRound, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { api, errorMessage } from '@/services/api';
import { titleCase } from '@/utils/format';

const schema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(10, 'At least 10 characters').regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, 'Needs upper and lower case letters and a digit'),
  confirm: z.string(),
}).refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type Form = z.infer<typeof schema>;

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [mfaStatus, setMfaStatus] = useState<{ enabled: boolean; pendingSetup: boolean } | null>(null);
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [mfaPassword, setMfaPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) });
  useEffect(() => {
    let active = true;
    api.get('/auth/mfa/status')
      .then((r) => { if (active) setMfaStatus(r.data); })
      .catch((e) => { if (active) toast.error(errorMessage(e)); });
    return () => { active = false; };
  }, []);
  if (!user) return null;
  const submit = async (v: Form) => {
    try { await api.post('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword }); toast.success('Password changed'); reset(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const setDark = async (dark: boolean) => {
    setTheme(dark ? 'DARK' : 'LIGHT');
    try { const r = await api.put('/auth/me/preferences', { themePreference: dark ? 'DARK' : 'LIGHT' }); updateUser(r.data); } catch { /* keep local */ }
  };
  const startMfaSetup = async () => {
    setMfaBusy(true);
    try {
      const r = await api.post('/auth/mfa/setup', { currentPassword: mfaPassword });
      setMfaSetup(r.data);
      setMfaCode('');
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setMfaBusy(false); }
  };
  const confirmMfaSetup = async () => {
    setMfaBusy(true);
    try {
      const r = await api.post('/auth/mfa/confirm', { code: mfaCode.trim() });
      setMfaStatus({ enabled: true, pendingSetup: false });
      setMfaSetup(null);
      setRecoveryCodes(r.data.recoveryCodes);
      setMfaPassword('');
      setMfaCode('');
      toast.success('Authenticator enabled');
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setMfaBusy(false); }
  };
  const regenerateRecoveryCodes = async () => {
    setMfaBusy(true);
    try {
      const r = await api.post('/auth/mfa/recovery-codes', { currentPassword: mfaPassword, code: mfaCode.trim() });
      setRecoveryCodes(r.data.recoveryCodes);
      setMfaCode('');
      toast.success('Recovery codes replaced');
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setMfaBusy(false); }
  };
  const disableMfa = async () => {
    setMfaBusy(true);
    try {
      await api.post('/auth/mfa/disable', { currentPassword: mfaPassword, code: mfaCode.trim() });
      setMfaStatus({ enabled: false, pendingSetup: false });
      setRecoveryCodes(null);
      setMfaPassword('');
      setMfaCode('');
      toast.success('Authenticator disabled');
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setMfaBusy(false); }
  };
  return (
    <>
      <PageHeader title="Profile" />
      <Card tone="brand" className="relative mb-5 overflow-hidden">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
          <Avatar name={user.fullName} className="h-20 w-20 text-2xl ring-4 ring-white/30" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-2xl font-semibold">{user.fullName}</p>
            <p className="text-sm text-white/75">{user.employeeCode} · {user.email}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">{titleCase(user.role)}</span>
              {user.projects.map((p) => <span key={p.id} className="rounded-full bg-white/10 px-3 py-1 text-xs">{p.name}{p.designation !== 'MEMBER' ? ` · ${titleCase(p.designation)}` : ''}</span>)}
            </div>
          </div>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><div className="flex items-center gap-3"><IconTile icon={SlidersHorizontal} tone="soft" /><div><CardTitle>Preferences</CardTitle><CardDescription>How SUMA looks for you</CardDescription></div></div></CardHeader>
          <CardContent className="space-y-4">
            <div><p className="text-sm font-medium">Projects</p>
              <div className="mt-1 flex flex-wrap gap-1">{user.projects.length ? user.projects.map((p) => <Badge key={p.id} tone={p.designation === 'PROJECT_LEAD' ? 'navy' : 'neutral'}>{p.name}{p.designation !== 'MEMBER' ? ` · ${titleCase(p.designation)}` : ''}</Badge>) : <span className="text-sm text-muted-foreground">None</span>}</div></div>
            <label className="flex items-center justify-between rounded-xl bg-muted/60 p-4 text-sm"><span><span className="font-medium">Dark mode</span><span className="block text-xs text-muted-foreground">Light mode is the default. Your choice is saved to your account.</span></span>
              <Switch checked={theme === 'DARK'} onCheckedChange={setDark} aria-label="Dark mode" /></label>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div className="flex items-center gap-3"><IconTile icon={KeyRound} tone="brand" /><div><CardTitle>Change password</CardTitle><CardDescription>At least 10 characters with upper and lower case letters and a digit</CardDescription></div></div></CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={handleSubmit(submit)} noValidate>
              <Field label="Current password" htmlFor="cp" error={errors.currentPassword?.message}><Input id="cp" type="password" autoComplete="current-password" {...register('currentPassword')} /></Field>
              <Field label="New password" htmlFor="np" error={errors.newPassword?.message}><Input id="np" type="password" autoComplete="new-password" {...register('newPassword')} /></Field>
              <Field label="Confirm new password" htmlFor="cf" error={errors.confirm?.message}><Input id="cf" type="password" autoComplete="new-password" {...register('confirm')} /></Field>
              <Button type="submit" loading={isSubmitting}>Change password</Button>
            </form>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><div className="flex items-center gap-3"><IconTile icon={KeyRound} tone="brand" /><div>
            <CardTitle>Authenticator app</CardTitle>
            <CardDescription>Use Google Authenticator or another app that supports time-based one-time passwords.</CardDescription>
          </div></div></CardHeader>
          <CardContent className="space-y-4">
            {mfaStatus === null ? <p className="text-sm text-muted-foreground">Loading authenticator status…</p> : mfaStatus.enabled ? <>
              <p className="text-sm text-foreground">Authenticator sign-in verification is enabled.</p>
              <Field label="Current password" htmlFor="mfa-current-password">
                <Input id="mfa-current-password" type="password" autoComplete="current-password" value={mfaPassword} onChange={(e) => setMfaPassword(e.target.value)} />
              </Field>
              <Field label="Current 6-digit authenticator code" htmlFor="mfa-code">
                <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" loading={mfaBusy} disabled={!mfaPassword || mfaCode.length !== 6} onClick={regenerateRecoveryCodes}>Regenerate recovery codes</Button>
                <Button type="button" variant="destructive" loading={mfaBusy} disabled={!mfaPassword || mfaCode.length !== 6} onClick={disableMfa}>Disable authenticator</Button>
              </div>
            </> : <>
              <p className="text-sm text-muted-foreground">When enabled, sign-in requires your password and an authenticator or one-time recovery code.</p>
              <Field label="Current password" htmlFor="mfa-current-password">
                <Input id="mfa-current-password" type="password" autoComplete="current-password" value={mfaPassword} onChange={(e) => setMfaPassword(e.target.value)} />
              </Field>
              {mfaSetup ? <div className="space-y-3 rounded-xl bg-muted/50 p-4">
                <p className="text-sm">Scan this QR code with your authenticator app, or enter the setup key manually.</p>
                <QRCodeSVG value={mfaSetup.otpauthUri} size={192} aria-label="Authenticator setup QR code" />
                <p className="break-all font-mono text-sm">{mfaSetup.secret}</p>
                <Field label="6-digit code from the app" htmlFor="mfa-code">
                  <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
                </Field>
                <Button type="button" loading={mfaBusy} disabled={mfaCode.length !== 6} onClick={confirmMfaSetup}>Verify and enable</Button>
              </div> : <Button type="button" loading={mfaBusy} disabled={!mfaPassword} onClick={startMfaSetup}>
                {mfaStatus.pendingSetup ? 'Continue authenticator setup' : 'Set up authenticator'}
              </Button>}
            </>}
            {recoveryCodes && <div role="status" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <p className="font-semibold">Save these recovery codes now</p>
              <p className="text-sm text-muted-foreground">Each code works once. They will not be shown again.</p>
              <ul className="grid gap-1 font-mono text-sm sm:grid-cols-2">
                {recoveryCodes.map((code) => <li key={code}>{code}</li>)}
              </ul>
              <Button type="button" variant="outline" onClick={() => setRecoveryCodes(null)}>I’ve saved these codes</Button>
            </div>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
