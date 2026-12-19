import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import api from './axios';

jest.mock('./axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
  delete: jest.fn(),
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

test('confirms a deletion and keeps the note visible if the request fails', async () => {
  api.get.mockResolvedValue({ data: [{ id: 7, title: 'Old note', content: 'Hello' }] });
  api.delete.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({ status: 204 });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Delete Old note' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(api.delete).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Delete Old note' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Delete' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Couldn’t delete this note');
  expect(screen.getByText('Old note', { selector: 'h3' })).toBeInTheDocument();

  fireEvent.click(dialog.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('No notes yet.')).toBeInTheDocument();
  expect(api.delete).toHaveBeenLastCalledWith('/api/notes/7/', expect.any(Object));
});
