import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import App from './App.jsx';
import { reportErrors } from './api.js';

reportErrors();

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
