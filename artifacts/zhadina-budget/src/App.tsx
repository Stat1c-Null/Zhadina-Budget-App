import { useEffect, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import LoginPage from '@/app/(auth)/login/page';
import SignUpPage from '@/app/(auth)/sign-up/page';
import DashboardPage from '@/app/dashboard/page';
import AccountsPage from '@/app/accounts/page';
import AssetsPage from '@/app/assets/page';
import TransactionsPage from '@/app/transactions/page';
import SettingsPage from '@/app/settings/page';
import {
  Route,
  Switch,
  useLocation,
  Router as WouterRouter,
} from 'wouter';

const queryClient = new QueryClient();

function Home() {
  return <RouteRedirect />;
}

function RouteRedirect() {
  const [, setLocation] = useLocation();
  useEffect(() => setLocation('/dashboard', { replace: true }), [setLocation]);
  return null;
}

function Router() {
  const [location] = useLocation();
  useEffect(() => {
    const titles: Record<string, string> = {
      '/login': 'Log in · Zhadina Budget',
      '/sign-up': 'Sign up · Zhadina Budget',
      '/dashboard': 'Dashboard · Zhadina Budget',
      '/accounts': 'Accounts · Zhadina Budget',
      '/assets': 'Assets · Zhadina Budget',
      '/transactions': 'Transactions · Zhadina Budget',
      '/settings': 'Settings · Zhadina Budget',
    };
    document.title = titles[location] ?? 'Zhadina Budget';
  }, [location]);
  return (
    // Keep a shared shell (sidebar, navbar) outside the boundary so it
    // survives a page crash.
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/login" component={LoginPage} />
        <Route path="/sign-up" component={SignUpPage} />
        <Route path="/dashboard" component={DashboardPage} />
        <Route path="/accounts" component={AccountsPage} />
        <Route path="/assets" component={AssetsPage} />
        <Route path="/transactions" component={TransactionsPage} />
        <Route path="/settings" component={SettingsPage} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
