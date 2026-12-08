import { render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import axios from 'axios';
import HomePage from '../src/pages/HomePage.jsx';

vi.mock('axios');

describe('HomePage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('displays API health status when VITE_API_URL is set', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000/api');
    axios.get.mockResolvedValue({
      data: { status: 'ok', uptime: 12.34, time: '2026-12-08T00:00:00.000Z' },
    });

    render(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText('ok')).toBeInTheDocument();
    });
    expect(axios.get).toHaveBeenCalledWith('http://localhost:4000/api/health');
  });
});
