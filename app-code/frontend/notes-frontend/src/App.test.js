import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import api from './axios';

jest.mock('./axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}));

beforeEach(() => jest.resetAllMocks());

test('retries loading notes and saves a new note', async () => {
  api.get.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({ data: [] });
  api.post.mockResolvedValueOnce({ data: { id: 1, title: 'First note', content: 'Hello' } });

  render(<App />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load notes');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No notes yet.')).toBeInTheDocument();

  fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'First note' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Content' }), { target: { value: 'Hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }));

  expect(await screen.findByRole('heading', { name: 'First note' })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/api/notes/', { title: 'First note', content: 'Hello' });
  expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('');
});
