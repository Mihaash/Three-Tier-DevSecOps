import React from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import Notes from './components/Notes';

const theme = createTheme({
    palette: {
        primary: { main: '#5338aa', dark: '#40268f' },
        text: { primary: '#241b40', secondary: '#655b78' },
        error: { main: '#a62146' },
    },
    typography: {
        fontFamily: '"Inter", system-ui, sans-serif',
        button: { fontWeight: 700, textTransform: 'none' },
    },
    shape: { borderRadius: 12 },
});

function App() {
    return (
        <ThemeProvider theme={theme}>
            <Notes />
        </ThemeProvider>
    );
}

export default App;
