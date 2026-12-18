import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { Navbar } from './components/common/Navbar';
import { Footer } from './components/common/Footer';
import { ProtectedRoute } from './components/routing/ProtectedRoute';
import { RoleRoute } from './components/routing/RoleRoute';
import { PublicOnlyRoute } from './components/routing/PublicOnlyRoute';
import { ROLES } from './utils/constants';
import './App.css';

const lazyNamed = (loader, exportName) =>
  lazy(() => loader().then((mod) => ({ default: mod[exportName] })));

const HomePage = lazyNamed(() => import('./pages/public/HomePage'), 'HomePage');
const BusSearchPage = lazyNamed(() => import('./pages/public/BusSearchPage'), 'BusSearchPage');
const UnauthorizedPage = lazyNamed(
  () => import('./pages/public/UnauthorizedPage'),
  'UnauthorizedPage'
);
const NotFoundPage = lazyNamed(() => import('./pages/public/NotFoundPage'), 'NotFoundPage');
const LoginTypeSelectionPage = lazyNamed(
  () => import('./pages/auth/LoginTypeSelectionPage'),
  'LoginTypeSelectionPage'
);
const LoginPage = lazyNamed(() => import('./pages/auth/LoginPage'), 'LoginPage');
const RegisterPage = lazyNamed(() => import('./pages/auth/RegisterPage'), 'RegisterPage');
const RiderDashboardPage = lazyNamed(
  () => import('./pages/dashboard/RiderDashboardPage'),
  'RiderDashboardPage'
);
const DriverApplicationPage = lazyNamed(
  () => import('./pages/dashboard/DriverApplicationPage'),
  'DriverApplicationPage'
);
const DriverDashboardPage = lazyNamed(
  () => import('./pages/dashboard/DriverDashboardPage'),
  'DriverDashboardPage'
);
const OperatorApplicationPage = lazyNamed(
  () => import('./pages/dashboard/OperatorApplicationPage'),
  'OperatorApplicationPage'
);
const OperatorDashboardPage = lazyNamed(
  () => import('./pages/dashboard/OperatorDashboardPage'),
  'OperatorDashboardPage'
);
const AdminDashboardPage = lazyNamed(
  () => import('./pages/dashboard/AdminDashboardPage'),
  'AdminDashboardPage'
);
const AccountSettingsPage = lazyNamed(
  () => import('./pages/dashboard/AccountSettingsPage'),
  'AccountSettingsPage'
);
const SupportPage = lazyNamed(() => import('./pages/dashboard/SupportPage'), 'SupportPage');

function RouteLoadingFallback() {
  return (
    <main className="page-center">
      <div className="panel">
        <p className="muted-text">Loading RideFlow view...</p>
      </div>
    </main>
  );
}

export function AppRoutes() {
  return (
    <>
      <Navbar />
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/buses" element={<BusSearchPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginTypeSelectionPage />} />
            <Route path="/login/user" element={<LoginPage mode="user" />} />
            <Route path="/login/admin" element={<LoginPage mode="admin" />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/settings" element={<AccountSettingsPage />} />
            <Route path="/support" element={<SupportPage />} />

            <Route element={<RoleRoute allowedRoles={[ROLES.RIDER]} />}>
              <Route path="/rider" element={<RiderDashboardPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.RIDER, ROLES.DRIVER]} />}>
              <Route path="/driver/apply" element={<DriverApplicationPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.DRIVER]} />}>
              <Route path="/driver" element={<DriverDashboardPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.RIDER, ROLES.BUS_OPERATOR]} />}>
              <Route path="/operator/apply" element={<OperatorApplicationPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.BUS_OPERATOR]} />}>
              <Route path="/operator" element={<OperatorDashboardPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.ADMIN]} />}>
              <Route path="/admin" element={<AdminDashboardPage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <Footer />
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <AppRoutes />
      </SocketProvider>
    </AuthProvider>
  );
}

export default App;
