import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import TicketLogImportPage from '@/modules/tickets/TicketLogImportPage';

const { apiGet, apiPost } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
vi.mock('@/services/api', () => ({
  api: { get: apiGet, post: apiPost },
  errorMessage: () => 'Request failed',
  isTimeoutError: (error: { code?: string }) => error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT',
}));
vi.mock('@/hooks/useLookups', () => ({ useLookups: () => ({ projects: [] }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('TicketLogImportPage', () => {
  beforeEach(() => {
    apiPost.mockReset().mockResolvedValue({
      data: {
        created: 1,
        updated: 0,
        skipped: 0,
        total: 1,
        tickets: [{
          id: 'ticket-1',
          ticketNumber: 'SUMA-1001',
          externalTicketNumber: 'LEGACY-1001',
          title: 'Imported issue',
          status: 'NEW',
          priority: 'MEDIUM',
          projectCode: 'OPS',
          created: true,
        }],
      },
    });
    apiGet.mockReset().mockResolvedValue({
      data: {
        description: 'Imported description',
        reporterName: 'Example Reporter',
        reporterEmail: 'reporter@example.test',
        customFields: { 'Imported: Customer Note': 'Full source detail' },
      },
    });
  });

  it('loads and displays full ticket details from the import results table', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketLogImportPage /></MemoryRouter>);

    await user.upload(screen.getByLabelText(/Log file/),
      new File(['ticket_number,title,customer_note\nLEGACY-1001,Imported issue,Full source detail'], 'tickets.csv', { type: 'text/csv' }));
    await user.click(screen.getByRole('button', { name: /Import tickets/ }));
    expect(await screen.findByText('Import complete')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View open tickets' })).toHaveAttribute('href', '/tickets?view=open&sort=updated');
    expect(screen.getByRole('link', { name: 'View all tickets' })).toHaveAttribute('href', '/tickets?view=all&sort=updated');

    await user.click(screen.getByRole('button', { name: 'Show' }));

    expect(await screen.findByText('Imported: Customer Note')).toBeInTheDocument();
    expect(screen.getByText('Full source detail')).toBeInTheDocument();
    expect(screen.getByText('Imported description')).toBeInTheDocument();
  });

  it('warns that a timed-out import may still be running', async () => {
    apiPost.mockRejectedValueOnce({ code: 'ECONNABORTED' });
    const user = userEvent.setup();
    render(<MemoryRouter><TicketLogImportPage /></MemoryRouter>);

    await user.upload(screen.getByLabelText(/Log file/),
      new File(['ticket_number,title\nLEGACY-1001,Imported issue'], 'tickets.csv', { type: 'text/csv' }));
    await user.click(screen.getByRole('button', { name: /Import tickets/ }));

    expect(await screen.findByText(/server may still be processing it/i)).toBeInTheDocument();
  });
});
