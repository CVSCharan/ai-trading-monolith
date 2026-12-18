import React from 'react';
import ReactDOM from 'react-dom/client';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { Toaster } from './components/ui/toaster';
import { toast } from './components/ui/use-toast';
import { EffectsPreferenceProvider } from './context/EffectsPreferenceContext';
import { TradingModeProvider } from './context/TradingModeContext';
import './index.css';

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error) => {
      const msg = error instanceof Error ? error.message : 'Request failed';
      if (msg.toLowerCase().includes('unauthorized') || msg.includes('(401)')) return;
      toast({
        title: 'Action failed',
        description: msg,
        variant: 'error',
      });
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <EffectsPreferenceProvider>
          <TradingModeProvider>
            <App />
            <Toaster />
          </TradingModeProvider>
        </EffectsPreferenceProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
