import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import TicketsPage from '@/modules/tickets/TicketsPage';

const { apiGet, apiPost } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
vi.mock('@/services/api', () => ({
  api: { get: apiGet, post: apiPost },
  errorMessage: () => 'Request failed',
}));
vi.mock('@/hooks/useLookups', () => ({ useLookups: () => ({ projects: [] }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, can: () => true, canAny: () => true }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('TicketsPage imported fields', () => {
  beforeEach(() => {
    apiGet.mockReset().mockImplementation((url: string) => {
      if (url === '/tickets') {
        return Promise.resolve({
          data: {
            content: [{
              id: 'ticket-1',
              ticketNumber: 'SUMA-1001',
              externalId: '117397',
              title: 'Printer connection issue',
              status: 'NEW',
              priority: 'MEDIUM',
              projectId: 'project-1',
              projectName: 'OPS',
              clientId: 'client-1',
              clientName: 'Example Client',
              source: 'LOG_SHEET',
              escalationLevel: 0,
              createdAt: '2026-11-27T10:00:00Z',
              updatedAt: '2026-11-27T10:00:00Z',
              ageHours: 0,
              sla: { responseBreached: false, resolutionBreached: false, paused: false, state: 'NO_SLA' },
            }],
            page: 0,
            totalPages: 1,
            totalElements: 1,
          },
        });
      }
      return Promise.resolve({
        data: {
          summary: { source: 'LOG_SHEET', clientName: 'Example Client', projectName: 'OPS', createdAt: '2026-11-27T10:00:00Z', updatedAt: '2026-11-27T10:00:00Z' },
          description: 'Imported description',
          reporterName: 'Example Requester',
          reporterEmail: 'requester@example.test',
          externalSystem: 'LOG_SHEET',
          externalId: '117397',
          reopenedCount: 0,
          customFields: {
            'Imported: Topic': 'Printer connection issue',
            'Imported: Assignee': 'Example Assignee',
          },
        },
      });
    });
    apiPost.mockReset();
  });

  it('expands a ticket to show its imported fields', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketsPage /></MemoryRouter>);

    await user.click(await screen.findByRole('button', { name: 'Show' }));

    expect(await screen.findByText('Imported: Topic')).toBeInTheDocument();
    expect(screen.getByText('Imported: Assignee')).toBeInTheDocument();
    expect(screen.getByText('Example Assignee')).toBeInTheDocument();
    expect(screen.getByText('Imported description')).toBeInTheDocument();
  });
});
