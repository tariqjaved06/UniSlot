import { createRoot } from 'react-dom/client';
import App from './App.jsx';

// Older links opened the planning workspace from "/#timetable" or "/?view=…"; send them to /workspace.
const { pathname, search, hash } = window.location;
if (pathname.replace(/\/$/, '') === '' && (hash === '#timetable' || new URLSearchParams(search).has('view'))) {
  window.history.replaceState(null, '', '/workspace' + search);
} else if (pathname.startsWith('/workspace') && hash === '#timetable') {
  window.history.replaceState(null, '', pathname + search);
}

createRoot(document.getElementById('root')).render(<App />);
