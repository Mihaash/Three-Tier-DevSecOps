import React, { useCallback, useEffect, useState } from 'react';
import {
    Alert, Button, CircularProgress, TextField,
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
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </main>
    );
}
