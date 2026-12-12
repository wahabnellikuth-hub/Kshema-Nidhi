import React, { useState } from 'react';
import {
  ShieldCheck,
  Database,
  Lock,
  Mail,
  User,
  LogIn,
  UserPlus,
  AlertTriangle,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { InstallAppButton } from '../common/InstallAppButton';

export function SetupRequiredScreen() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-xl border border-slate-200 p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              CHUNDAMANNA MAHALLU KSHEMANIDHI
            </h1>
            <p className="text-sm text-slate-500">
              A Collective Initiative for the Well-being of Our Village.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-amber-950 text-sm space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            Supabase Connection Required
          </div>
          <p>
            All financial and member data must be stored in Supabase PostgreSQL. Add your project
            credentials to <code className="px-1.5 py-0.5 bg-amber-100 rounded">.env</code> before
            signing in:
          </p>
          <pre className="bg-slate-900 text-slate-100 rounded-xl p-3 text-xs overflow-x-auto">
{`VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key`}
          </pre>
          <p className="text-xs text-amber-900">
            Then run <code className="px-1 py-0.5 bg-amber-100 rounded">supabase/schema.sql</code>{' '}
            in your Supabase SQL Editor to create all tables, indexes, and Row Level Security
            policies.
          </p>
        </div>
      </div>
    </div>
  );
}

export function AccessPendingScreen() {
  const { session, currentOrganiser, dataError, dataLoading, refreshAllData, signOut } = useApp();
  const isRejected = currentOrganiser?.approval_status === 'rejected';
  const isDisabled = Boolean(
    currentOrganiser && !currentOrganiser.is_active && currentOrganiser.approval_status === 'approved'
  );

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 p-6 sm:p-8 text-center space-y-4">
        <div
          className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${
            isRejected ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
          }`}
        >
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          {dataError
            ? 'Database Access Issue'
            : isRejected
              ? 'Registration Rejected'
              : isDisabled
                ? 'Organiser Account Disabled'
                : 'Organiser Approval Needed'}
        </h2>
        {dataError ? (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs text-left break-words">
            <strong>Supabase error:</strong> {dataError}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-slate-600 leading-relaxed">
              Signed in as <span className="font-semibold text-slate-900">{session?.user.email}</span>,{' '}
              {isRejected
                ? 'your registration request was declined by an Organiser or Super Admin. Contact your committee if you believe this is a mistake.'
                : isDisabled
                  ? 'your organiser account is currently marked inactive. Contact your Super Admin to reactivate access.'
                  : 'your registration is waiting for approval from an active Organiser or Super Admin. You cannot log in to the app until approved.'}
            </p>
            <div className="p-2.5 rounded-xl bg-slate-100 text-[11px] text-slate-600 font-mono break-all">
              Auth User ID: {session?.user.id}
            </div>
          </div>
        )}
        <div className="flex gap-2">
          {!isRejected && (
            <button
              type="button"
              disabled={dataLoading}
              onClick={() => void refreshAllData()}
              className="flex-1 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold transition-colors text-sm"
            >
              {dataLoading ? 'Checking...' : 'Check Status'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex-1 py-3 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors text-sm"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

export function LoginScreen() {
  const { signIn, signUp, requestPasswordReset } = useApp();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'signin') {
        const res = await signIn(email, password);
        if (res.error) setErrorMsg(res.error);
      } else if (mode === 'signup') {
        if (!fullName.trim()) {
          setErrorMsg('Please enter your full name.');
          return;
        }
        const res = await signUp(fullName, email, password);
        if (res.error) {
          setErrorMsg(res.error);
        } else if (res.needsConfirmation) {
          setInfoMsg(
            'Registration submitted! Confirm your email if requested, then wait for an Organiser or Super Admin to approve your account before logging in.'
          );
          setMode('signin');
        }
      } else {
        const res = await requestPasswordReset(email);
        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setInfoMsg('Password reset link sent. Check your email inbox.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-slate-50 to-emerald-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
        <div className="bg-gradient-to-r from-blue-800 to-blue-600 px-6 py-7 text-white font-banner-malayalam">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4" />
              Established January 2026
            </div>
            <InstallAppButton compact />
          </div>
          <p className="text-lg font-bold leading-snug text-white">
            ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
          </p>
          <h1 className="text-sm font-extrabold tracking-tight leading-snug text-blue-100 mt-0.5">
            CHUNDAMANNA MAHALLU KSHEMANIDHI
          </h1>
          <p className="text-xs font-normal text-blue-100/90 mt-1.5">
            നമ്മുടെ നാടിന്റെ നന്മയ്ക്കായുള്ള ഒരു കൂട്ടായ്മ • A Collective Initiative for the Well-being of Our Village.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {mode !== 'forgot' && (
            <div className="flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${
                  mode === 'signin' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Organiser Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${
                  mode === 'signup' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Register Account
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
              {infoMsg}
            </div>
          )}

          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter organiser full name"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="organiser@mahallu.org"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-600">Password</label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            {mode === 'signin' ? (
              <LogIn className="w-4 h-4" />
            ) : mode === 'signup' ? (
              <UserPlus className="w-4 h-4" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            {submitting
              ? 'Please wait...'
              : mode === 'signin'
                ? 'Sign In to Kshemanidhi'
                : mode === 'signup'
                  ? 'Create Organiser Account'
                  : 'Send Reset Link'}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              Back to Sign In
            </button>
          )}

          <p className="text-[11px] text-center text-slate-400 leading-relaxed">
            Restricted to authorised Chundamanna Mahallu committee organisers.
          </p>
        </form>
      </div>
    </div>
  );
}
