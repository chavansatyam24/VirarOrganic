import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ThemeProvider, useTheme } from './context/ThemeContext.jsx';
import './styles.css';
import './auth.css';
import './management.css';
import './storefront.css';
import './readability.css';
import './theme.css';

function AppToaster() {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  return <Toaster position="top-right" toastOptions={{ className: 'app-toast', style: { background: dark ? '#29352b' : '#fff', color: dark ? '#f1f4ed' : '#273126', border: `1px solid ${dark ? '#465546' : '#e4e8df'}` }, success: { iconTheme: { primary: dark ? '#a6c58f' : '#40583a', secondary: dark ? '#202922' : '#fff' } }, error: { iconTheme: { primary: dark ? '#df9588' : '#b84e40', secondary: dark ? '#202922' : '#fff' } } }} />;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><ThemeProvider><BrowserRouter><AuthProvider><App /><AppToaster /></AuthProvider></BrowserRouter></ThemeProvider></React.StrictMode>);
