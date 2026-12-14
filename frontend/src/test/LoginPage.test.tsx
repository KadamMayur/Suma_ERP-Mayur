import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { LoginPage } from '@/modules/auth/LoginPage';
import { ThemeProvider } from '@/contexts/ThemeContext';

const calls: string[][] = [];
let impl: (u: string, p: string, code?: string) => Promise<unknown> = async () => ({ themePreference: 'LIGHT' });
const login = (u: string, p: string, code?: string) => { calls.push(code ? [u, p, code] : [u, p]); return impl(u, p, code); };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ login, user: null, ready: true }) }));

function renderPage() {
  return render(<ThemeProvider><MemoryRouter><LoginPage /></MemoryRouter></ThemeProvider>);
}

describe('LoginPage', () => {
  beforeEach(() => { calls.length = 0; });

  it('validates required fields before calling the API', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Enter your username or email')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('shows the server error message on failure', async () => {
    impl = () => Promise.reject(Object.assign(new Error('401'), { response: { data: { message: 'Invalid username or password' } } }));
    renderPage();
    await userEvent.type(screen.getByLabelText('Username or email'), 'neha');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Invalid username or password'));
    expect(calls[0]).toEqual(['neha', 'wrong']);
  });

  it('asks for an authenticator code after the password is accepted', async () => {
    impl = (_u, _p, code) => code
      ? Promise.resolve({ themePreference: 'LIGHT' })
      : Promise.reject(Object.assign(new Error('401'), { response: { data: { code: 'MFA_REQUIRED' } } }));
    renderPage();
    await userEvent.type(screen.getByLabelText('Username or email'), 'neha');
    await userEvent.type(screen.getByLabelText('Password'), 'Correct-pass12');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    const code = await screen.findByLabelText('Authenticator code or recovery code');
    await userEvent.type(code, '123456');
    await userEvent.click(screen.getByRole('button', { name: /verify and sign in/i }));
    await waitFor(() => expect(calls).toEqual([['neha', 'Correct-pass12'], ['neha', 'Correct-pass12', '123456']]));
  });

  it('explains what attendance data is recorded', () => {
    renderPage();
    expect(screen.getByText(/records your sign-in and sign-out times/i)).toBeInTheDocument();
  });
});
