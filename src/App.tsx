import { useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import {
  AccessPendingScreen,
  LoginScreen,
  SetupRequiredScreen,
} from './components/auth/LoginScreen';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { PublicOnlyRoute } from './components/auth/PublicOnlyRoute';
import { ResetPasswordScreen } from './components/auth/ResetPasswordScreen';
import { AppShell } from './components/layout/AppShell';
import { DashboardView } from './components/dashboard/DashboardView';
import { MembersView } from './components/members/MembersView';
import { PaymentsView } from './components/payments/PaymentsView';
import { SettingsView } from './components/settings/SettingsView';
import { MembersPortalAdminPage } from './components/settings/MembersPortalAdminPage';
import { MemberPortalPage } from './components/member/MemberPortalPage';
import { RecordPaymentModal } from './components/payments/RecordPaymentModal';
import { MemberHistoryModal } from './components/payments/MemberHistoryModal';
import { RemindersModal } from './components/whatsapp/RemindersModal';
import { StatusGeneratorModal } from './components/whatsapp/StatusGeneratorModal';
import type { Member, Payment } from './types/database';

function ProtectedShellLayout({
  onOpenRecordPayment,
  paymentModalMember,
  editingPayment,
  closePaymentModal,
  historyMember,
  closeHistoryModal,
  remindersOpen,
  closeReminders,
  statusGenOpen,
  closeStatusGen,
}: {
  onOpenRecordPayment: (member: Member, payment?: Payment) => void;
  paymentModalMember: Member | null;
  editingPayment: Payment | null;
  closePaymentModal: () => void;
  historyMember: Member | null;
  closeHistoryModal: () => void;
  remindersOpen: boolean;
  closeReminders: () => void;
  statusGenOpen: boolean;
  closeStatusGen: () => void;
}) {
  const { dataLoading, dataError, refreshAllData } = useApp();

  return (
    <AppShell>
      {dataError && (
        <div className="mb-4 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center justify-between gap-2">
          <span>Database error: {dataError}</span>
          <button
            type="button"
            onClick={() => void refreshAllData()}
            className="px-3 py-1 rounded-lg bg-red-600 text-white font-semibold text-xs shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {dataLoading && (
        <div className="mb-3 text-xs text-blue-600 font-semibold">
          Syncing latest records from Supabase...
        </div>
      )}

      <Outlet />

      <RecordPaymentModal
        isOpen={Boolean(paymentModalMember)}
        onClose={closePaymentModal}
        member={paymentModalMember}
        editingPayment={editingPayment}
      />

      <MemberHistoryModal
        isOpen={Boolean(historyMember)}
        onClose={closeHistoryModal}
        member={historyMember}
        onRecordNew={(member) => onOpenRecordPayment(member)}
        onEditPayment={(member, payment) => onOpenRecordPayment(member, payment)}
      />

      <RemindersModal isOpen={remindersOpen} onClose={closeReminders} />
      <StatusGeneratorModal isOpen={statusGenOpen} onClose={closeStatusGen} />
    </AppShell>
  );
}

function AppRoutes() {
  const { isConfigured, session, user, currentOrganiser, dataLoading } = useApp();
  const navigate = useNavigate();

  const [paymentModalMember, setPaymentModalMember] = useState<Member | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [historyMember, setHistoryMember] = useState<Member | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [statusGenOpen, setStatusGenOpen] = useState(false);

  const openRecordPayment = (member: Member, payment?: Payment) => {
    setPaymentModalMember(member);
    setEditingPayment(payment ?? null);
  };

  return (
    <Routes>
      {/* Standalone Member-Only Portal on Root URL (zero admin links or info) */}
      <Route path="/" element={<MemberPortalPage />} />
      <Route path="/member" element={<Navigate to="/" replace />} />
      <Route path="/member/*" element={<Navigate to="/" replace />} />

      {/* Setup route when .env is missing */}
      <Route
        path="/admin/setup"
        element={isConfigured ? <Navigate to="/admin" replace /> : <SetupRequiredScreen />}
      />

      {/* Public auth routes (redirect away if already signed in) */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/admin/login" element={<LoginScreen />} />
      </Route>

      <Route path="/admin/reset-password" element={<ResetPasswordScreen />} />
      <Route path="/reset-password" element={<ResetPasswordScreen />} />

      <Route
        path="/admin/access-pending"
        element={
          !isConfigured ? (
            <Navigate to="/admin/setup" replace />
          ) : !session || !user ? (
            <Navigate to="/admin/login" replace />
          ) : dataLoading && !currentOrganiser ? (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
              <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : currentOrganiser?.is_active ? (
            <Navigate to="/admin" replace />
          ) : (
            <AccessPendingScreen />
          )
        }
      />

      {/* Protected Admin application routes */}
      <Route element={<ProtectedRoute />}>
        <Route
          element={
            <ProtectedShellLayout
              onOpenRecordPayment={openRecordPayment}
              paymentModalMember={paymentModalMember}
              editingPayment={editingPayment}
              closePaymentModal={() => {
                setPaymentModalMember(null);
                setEditingPayment(null);
              }}
              historyMember={historyMember}
              closeHistoryModal={() => setHistoryMember(null)}
              remindersOpen={remindersOpen}
              closeReminders={() => setRemindersOpen(false)}
              statusGenOpen={statusGenOpen}
              closeStatusGen={() => setStatusGenOpen(false)}
            />
          }
        >
          <Route
            path="/admin"
            element={
              <DashboardView
                onOpenReminders={() => setRemindersOpen(true)}
                onOpenStatusGenerator={() => setStatusGenOpen(true)}
                onGoToPayments={(filter) =>
                  navigate(filter ? `/admin/payments?filter=${filter}` : '/admin/payments')
                }
                onGoToMembers={() => navigate('/admin/members')}
              />
            }
          />
          <Route
            path="/admin/members"
            element={
              <MembersView
                onViewMemberHistory={(member) => setHistoryMember(member)}
              />
            }
          />
          <Route
            path="/admin/payments"
            element={
              <PaymentsView
                onRecordPayment={(member) => openRecordPayment(member)}
                onEditPayment={(member, payment) => openRecordPayment(member, payment)}
                onViewHistory={(member) => setHistoryMember(member)}
              />
            }
          />
          <Route path="/admin/settings" element={<SettingsView />} />
          <Route path="/admin/members-portal" element={<MembersPortalAdminPage />} />
        </Route>
      </Route>

      {/* Legacy / fallback routes */}
      <Route path="/login" element={<Navigate to="/admin/login" replace />} />
      <Route path="/members" element={<Navigate to="/admin/members" replace />} />
      <Route path="/payments" element={<Navigate to="/admin/payments" replace />} />
      <Route path="/settings" element={<Navigate to="/admin/settings" replace />} />
      <Route path="/members-portal" element={<Navigate to="/admin/members-portal" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
