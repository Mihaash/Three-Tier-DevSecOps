import React, { useCallback, useEffect, useState } from 'react';
import {
    Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField,
} from '@mui/material';
import api from '../axios';
import './Notes.css';

const notesPath = '/api/notes/';
const noteDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export default function Notes() {
    const [notes, setNotes] = useState([]);
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [saveError, setSaveError] = useState(false);
    const [noteToDelete, setNoteToDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState(false);

    const loadNotes = useCallback(async (signal) => {
        setLoading(true);
        setLoadError(false);
        try {
            const { data } = await api.get(notesPath, { signal });
            if (!signal?.aborted) setNotes(data);
        } catch {
            if (!signal?.aborted) setLoadError(true);
        } finally {
            if (!signal?.aborted) setLoading(false);
        }
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        loadNotes(controller.signal);
        return () => controller.abort();
    }, [loadNotes]);

    async function addNote(event) {
        event.preventDefault();
        if (saving || loading || loadError || !title.trim() || !content.trim()) return;

        setSaving(true);
        setSaveError(false);
        try {
            const { data } = await api.post(notesPath, { title: title.trim(), content: content.trim() });
            setNotes((current) => [data, ...current]);
            setTitle('');
            setContent('');
        } catch {
            setSaveError(true);
        } finally {
            setSaving(false);
        }
    }

    function closeDeleteDialog() {
        setNoteToDelete(null);
        setDeleteError(false);
    }

    async function deleteNote() {
        if (!noteToDelete || deleting) return;

        const { id } = noteToDelete;
        setDeleting(true);
        setDeleteError(false);
        try {
            await api.delete(`${notesPath}${id}/`, {
                validateStatus: (status) => status === 204 || status === 404,
            });
            setNotes((current) => current.filter((note) => note.id !== id));
            closeDeleteDialog();
        } catch {
            setDeleteError(true);
        } finally {
            setDeleting(false);
        }
    }

    return (
        <main className="notes-page">
            <div className="notes-workspace">
                <header className="notes-banner">
                    <span className="notes-icon notes-icon-banner" aria-hidden="true" />
                    <h1>Notes</h1>
                </header>

                <div className="notes-columns">
                    <form className="notes-editor" aria-labelledby="new-note" onSubmit={addNote}>
                        <h2 id="new-note">New note</h2>
                        <TextField label="Title" value={title} required disabled={saving} fullWidth
                            inputProps={{ maxLength: 100 }}
                            onChange={(event) => setTitle(event.target.value)} />
                        <TextField label="Content" value={content} required multiline minRows={5} fullWidth
                            disabled={saving} onChange={(event) => setContent(event.target.value)} />
                        {saveError && <Alert severity="error">Couldn’t save your note. Try again.</Alert>}
                        <Button type="submit" variant="contained" size="large" disableElevation
                            disabled={saving || loading || loadError || !title.trim() || !content.trim()}>
                            {saving ? 'Saving…' : 'Add note'}
                        </Button>
                    </form>

                    <section className="notes-library" aria-labelledby="saved-notes" aria-busy={loading}>
                        <div className="notes-library-heading">
                            <h2 id="saved-notes">Saved notes</h2>
                            {!loading && !loadError && (
                                <span className="notes-count">
                                    {notes.length} {notes.length === 1 ? 'note' : 'notes'}
                                </span>
                            )}
                        </div>
                        {loading && (
                            <div className="notes-placeholder" role="status">
                                <CircularProgress size={24} aria-hidden="true" />
                                <p>Loading notes…</p>
                            </div>
                        )}
                        {loadError && (
                            <Alert severity="error" action={
                                <Button color="inherit" size="small" onClick={() => loadNotes()}>Retry</Button>
                            }>
                                Couldn’t load notes. Try again.
                            </Alert>
                        )}
                        {!loading && !loadError && notes.length === 0 && (
                            <div className="notes-placeholder">
                                <span className="notes-icon notes-icon-empty" aria-hidden="true" />
                                <p>No notes yet.</p>
                                <span>Use the editor to add your first note.</span>
                            </div>
                        )}
                        {notes.length > 0 && (
                            <div className="notes-list">
                                {notes.map((note) => (
                                    <article className="notes-card" key={note.id}>
                                        {note.created_at && (
                                            <time dateTime={note.created_at}>
                                                {noteDate.format(new Date(note.created_at))}
                                            </time>
                                        )}
                                        <h3>{note.title}</h3>
                                        <p>{note.content}</p>
                                        <Button className="notes-delete-button" type="button" size="small" color="error"
                                            aria-label={`Delete ${note.title}`}
                                            onClick={() => setNoteToDelete(note)}>
                                            Delete
                                        </Button>
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            </div>
            <Dialog open={noteToDelete !== null} onClose={deleting ? undefined : closeDeleteDialog}
                aria-labelledby="delete-note-title" aria-describedby="delete-note-description">
                <DialogTitle id="delete-note-title">Delete note?</DialogTitle>
                <DialogContent sx={{ overflowWrap: 'anywhere' }}>
                    <span id="delete-note-description">“{noteToDelete?.title}” will be permanently deleted.</span>
                    {deleteError && (
                        <Alert severity="error" sx={{ mt: 2 }}>Couldn’t delete this note. Try again.</Alert>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button autoFocus disabled={deleting} onClick={closeDeleteDialog}>Cancel</Button>
                    <Button variant="contained" color="error" disabled={deleting} onClick={deleteNote}>
                        {deleting ? 'Deleting…' : 'Delete'}
                    </Button>
                </DialogActions>
            </Dialog>
        </main>
    );
}
