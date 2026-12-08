import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '@/lib/auth';
import { MotionProvider } from '@/ui/motion';
import MotionToggle from '@/ui/MotionToggle';
import InstallApp from '@/ui/InstallApp';
import { registerServiceWorker } from '@/lib/pwa';
import { ConfirmHost, PromptHost } from '@/ui/enterprise';
import App from './App';
import './index.css';
import { restoreTheme } from '@/lib/theme';

restoreTheme();
registerServiceWorker();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <MotionProvider><App /><MotionToggle /><InstallApp /><ConfirmHost /><PromptHost /></MotionProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
