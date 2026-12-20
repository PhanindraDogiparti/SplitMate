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
        <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-gradient-to-br from-[#d9f3ea] via-[#f8f7f4] to-[#e6f7f1] px-6 text-[#0f2924] dark:from-zinc-950 dark:via-zinc-900 dark:to-emerald-950/40 dark:text-white">
          <div className="animate-receipt-drop flex flex-col items-center">
            <div className="relative">
              <span className="absolute -inset-2 animate-pulse rounded-3xl bg-emerald-400/25 blur-md" />
              <img
                src="/favicon.svg"
                alt="SplitMate"
                className="relative h-20 w-20 rounded-2xl shadow-xl"
              />
            </div>
            <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-[#0f2924] dark:text-white">
              Split<span className="text-emerald-600 dark:text-emerald-400">Mate</span>
            </h1>
            <div className="mt-3 h-1.5 w-32 overflow-hidden rounded-full bg-slate-200/70 dark:bg-zinc-800">
              <div className="animate-bar-grow h-full w-full rounded-full bg-[#0f2924] dark:bg-emerald-500" />
            </div>
            <p className="mt-2 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
              Preparing your bills &amp; balances...
            </p>
          </div>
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
