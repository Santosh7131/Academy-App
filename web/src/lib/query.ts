// The cache of what the pages read from the server (TanStack Query). A call the server refused (4xx) is not tried again; a call
// that never reached it is, twice. Everything is forgotten when the signed-in person changes, so on a shared computer the next
// person never sees the last one's pages.
import { QueryClient } from '@tanstack/react-query';
import { isApiError } from './api';
import { session } from './session';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failures, e) => failures < 2 && !(isApiError(e) && e.status >= 400 && e.status < 500),
      staleTime: 15_000,
      refetchOnWindowFocus: true,
    },
    mutations: { retry: false },
  },
});

let lastUser = session.get().user?.id ?? null;
session.subscribe(() => {
  const id = session.get().user?.id ?? null;
  if (id !== lastUser) {
    lastUser = id;
    queryClient.clear();
  }
});
