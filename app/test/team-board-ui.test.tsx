// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const reads = vi.fn();
vi.mock('../src/lib/cloud', async orig => ({
  ...(await orig<typeof import('../src/lib/cloud')>()),
  readTaskEvents: () => reads(),
  accounts: async () => ({ setupNeeded: false }),
}));

import App from '../src/App';
import { useAuth } from '../src/auth-store';

afterEach(() => {
  cleanup();
  reads.mockReset();
  location.hash = '';
  useAuth.setState({ phase: 'login', ready: true, user: null });
});

describe('team board access', () => {
  it('signed out at #team-board: shows only "Private." and a Sign in link, and reads no rows', async () => {
    location.hash = '#team-board';
    reads.mockResolvedValue([]);
    render(<App />);
    expect(await screen.findByText('Private.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.queryByText('Team board')).toBeNull();
    expect(reads).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Brain' })).toBeTruthy();
  });

  it('admin at #team-board: shows the board, empty state when there are no rows', async () => {
    location.hash = '#team-board';
    reads.mockResolvedValue([]);
    useAuth.setState({ phase: 'app', ready: true, user: { id: 'u1', name: 'Owner', role: 'admin' } });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Team board' })).toBeTruthy();
    expect(screen.getByText('Updates only, not instructions.')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('No fixes moving right now.')).toBeTruthy());
  });

  it('admin at #team-board: shows cards in their columns', async () => {
    location.hash = '#team-board';
    reads.mockResolvedValue([
      {
        id: 1,
        created_at: '2026-12-16T12:00:00Z',
        task_id: 'ios-33',
        step: 'build',
        from_agent: 'claude',
        to_agent: 'cursor',
        status: 'handoff',
      },
    ]);
    render(<App />);
    useAuth.setState({ phase: 'app', ready: true, user: { id: 'u1', name: 'Owner', role: 'admin' } });
    expect(await screen.findByText('#33 · Clearer app wording')).toBeTruthy();
    expect(screen.getByText('Waiting on Cursor')).toBeTruthy();
    const build = screen.getByRole('region', { name: 'Build' });
    expect(build.textContent).toContain('#33');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('admin at #team-board: a failed load shows only "Couldn\'t load updates. Trying again."', async () => {
    location.hash = '#team-board';
    reads.mockRejectedValue(new Error('The team board could not be read: relation "task_events" does not exist'));
    useAuth.setState({ phase: 'app', ready: true, user: { id: 'u1', name: 'Owner', role: 'admin' } });
    render(<App />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe("Couldn't load updates. Trying again.");
    expect(screen.queryByText(/does not exist/)).toBeNull();
  });
});
