import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./pages/ProtectedRoute";

// Eagerly load primary mobile-app tabs for instant 0ms navigation
import Groups from "./pages/Groups";
import GroupDetailsPage from "./pages/GroupDetailPage";
import Expenses from "./pages/Expenses";
import FriendsPage from "./pages/FriendPage";
import TransactionPage from "./pages/TransactionPage";
import ProfilePage from "./pages/ProfilePage";

const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const ExpenseDetailPage = lazy(() => import("./pages/ExpenseDetailPage"));
const GroupAnalyticsPage = lazy(() => import("./pages/GroupAnalyticsPage"));
const JoinPage = lazy(() => import("./pages/JoinPage"));
const LogoutConfirmationPage = lazy(() => import("./pages/LogoutConfirmationPage"));

function RootEntry() {
  const isAuthenticated =
    typeof window !== "undefined" &&
    (Boolean(localStorage.getItem("splitmate_token")) ||
      localStorage.getItem("splitmate_authenticated") === "true");

  return <Navigate to={isAuthenticated ? "/group" : "/login"} replace />;
}

export function App() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-gradient-to-br from-purple-700 via-purple-800 to-indigo-900 px-6 text-white">
          <div className="relative flex h-20 w-20 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-3xl bg-white/20" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-xl backdrop-blur-md">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-8 w-8 text-white"
              >
                <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
              </svg>
            </div>
          </div>
          <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight text-white">
            Split<span className="text-purple-200">Mate</span>
          </h1>
          <p className="mt-1.5 animate-pulse text-xs font-medium text-purple-100/85">
            Loading your groups &amp; balances...
          </p>
        </div>
      }
    >
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<RootEntry />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        {/* Protected Routes */}
        <Route
          path="/group"
          element={
            <ProtectedRoute>
              <Groups />
            </ProtectedRoute>
          }
        />
        <Route
          path="/expenses"
          element={
            <ProtectedRoute>
              <Expenses />
            </ProtectedRoute>
          }
        />
        <Route
          path="/friends"
          element={
            <ProtectedRoute>
              <FriendsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/transactions"
          element={
            <ProtectedRoute>
              <TransactionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/join"
          element={
            <ProtectedRoute>
              <JoinPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/logout-confirmation"
          element={
            <ProtectedRoute>
              <LogoutConfirmationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Navigate to="/group" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <ProtectedRoute>
              <Navigate to="/group" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/groups/:groupId/analytics"
          element={
            <ProtectedRoute>
              <GroupAnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/groups/:groupId"
          element={
            <ProtectedRoute>
              <GroupDetailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/expenses/:expenseId"
          element={
            <ProtectedRoute>
              <ExpenseDetailPage />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
