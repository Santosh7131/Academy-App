import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from './app/router';
import { queryClient } from './lib/query';
import { session } from './lib/session';
// The light or dark the person chose, before anything is drawn.
import './lib/theme';
import './styles.css';

// The saved login is checked with the server once, as the app opens; the pages wait for it (Root shows the mark meanwhile).
void session.refresh();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
