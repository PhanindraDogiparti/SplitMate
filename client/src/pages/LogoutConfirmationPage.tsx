import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, LogOut, ShieldAlert, Wallet } from "lucide-react";
import { clearOfflineApiCache } from "../pwa/pwa";

export default function LogoutConfirmationPage() {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);

  function confirmLogout() {
    setConfirming(true);
    localStorage.removeItem("splitmate_token");
    localStorage.removeItem("splitmate_user");
    localStorage.removeItem("splitmate_authenticated");
    localStorage.removeItem("splitmate_demo");
    localStorage.removeItem("splitmate_mock_user");
    clearOfflineApiCache();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-dvh w-full flex-col bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* MOBILE UNIFIED PURPLE HEADER */}
      <header className="bg-gradient-to-br from-purple-700 via-purple-800 to-indigo-900 px-4 pt-3 pb-10 text-white lg:border-b lg:border-slate-200/80 lg:bg-none lg:bg-white/90 lg:py-0 lg:text-slate-900 lg:backdrop-blur-md lg:dark:border-zinc-800 lg:dark:bg-zinc-950/90 lg:dark:text-white">
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between lg:h-16 lg:px-2">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur-xs lg:bg-purple-700 lg:shadow-sm">
              <Wallet className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-extrabold tracking-tight text-white lg:text-slate-900 lg:dark:text-white">
              Split<span className="text-purple-200 lg:text-purple-700 lg:dark:text-purple-400">Mate</span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/25 lg:rounded-xl lg:border lg:border-slate-200 lg:bg-white lg:text-slate-700 lg:hover:bg-slate-100 lg:dark:border-zinc-800 lg:dark:bg-zinc-900 lg:dark:text-zinc-200 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Go Back</span>
          </button>
        </div>
      </header>

      <main className="animate-page-enter mx-auto -mt-6 flex w-full max-w-md flex-1 flex-col justify-start px-4 pb-10 lg:mt-0 lg:justify-center lg:py-12">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 text-center shadow-lg sm:p-7 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>

          <h1 className="mt-4 font-display text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
            Log out of SplitMate?
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-zinc-400">
            You&apos;ll need to sign back in to access your groups, expenses, and UPI balances.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Stay Signed In
            </button>
            <button
              type="button"
              disabled={confirming}
              onClick={confirmLogout}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white shadow-md shadow-rose-600/20 transition hover:bg-rose-700 disabled:opacity-60 sm:text-sm cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>{confirming ? "Logging out..." : "Yes, Log Out"}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}