import React, { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import type { Member } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { isValidIndianMobile, normalizeMobileNumber } from '../../utils/formatters';

interface MemberFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingMember?: Member | null;
  suggestedSerial?: string;
}

export function MemberFormModal({
  isOpen,
  onClose,
  editingMember,
  suggestedSerial = '',
}: MemberFormModalProps) {
  const { addMember, updateMember, members } = useApp();
  const [serialNumber, setSerialNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [registrationDate, setRegistrationDate] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [inactiveReason, setInactiveReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingMember) {
      setSerialNumber(editingMember.serial_number);
      setFullName(editingMember.full_name);
      setMobileNumber(editingMember.mobile_number);
      setRegistrationDate(editingMember.registration_date);
      setIsActive(editingMember.is_active);
      setInactiveReason(editingMember.inactive_reason ?? '');
    } else {
      setSerialNumber(suggestedSerial);
      setFullName('');
      setMobileNumber('');
      setRegistrationDate(new Date().toISOString().slice(0, 10));
      setIsActive(true);
      setInactiveReason('');
    }
  }, [editingMember, isOpen, suggestedSerial]);

  const normalizedMobile = normalizeMobileNumber(mobileNumber);
  const duplicateMobileMember = members.find(
    (m) =>
      m.id !== editingMember?.id &&
      normalizeMobileNumber(m.mobile_number) === normalizedMobile &&
      normalizedMobile.length >= 10
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!serialNumber.trim() || !fullName.trim()) {
      setError('Serial number and full name are required.');
      return;
    }
    if (!isValidIndianMobile(mobileNumber)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!isActive && !inactiveReason.trim()) {
      setError('Please enter a reason when marking a member as inactive/exempt.');
      return;
    }

    setSaving(true);
    try {
      const ok = editingMember
        ? await updateMember(editingMember.id, {
            serial_number: serialNumber,
            full_name: fullName,
            mobile_number: normalizedMobile,
            registration_date: registrationDate,
            is_active: isActive,
            inactive_reason: isActive ? null : inactiveReason,
          })
        : await addMember({
            serial_number: serialNumber,
            full_name: fullName,
            mobile_number: normalizedMobile,
            registration_date: registrationDate,
            is_active: isActive,
            inactive_reason: isActive ? undefined : inactiveReason,
          });

      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingMember ? 'Edit Member Details' : 'Register New Member'}
      subtitle="Supports Malayalam and English member names"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Serial Number *
            </label>
            <input
              type="text"
              required
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="e.g. 101"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Registration Date
            </label>
            <input
              type="date"
              required
              value={registrationDate}
              onChange={(e) => setRegistrationDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Full Name (English / മലയാളം) *
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. അബ്ദുൽ റഹ്മാൻ / Abdul Rahman"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Mobile Number (WhatsApp) *
          </label>
          <input
            type="tel"
            required
            value={mobileNumber}
            onChange={(e) => setMobileNumber(e.target.value)}
            placeholder="10-digit mobile number"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm tabular-nums"
          />
          {duplicateMobileMember && (
            <p className="text-xs text-amber-700 mt-1">
              Note: Mobile number matches existing member #{duplicateMobileMember.serial_number}{' '}
              {duplicateMobileMember.full_name}.
            </p>
          )}
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <span className="text-sm font-semibold text-slate-800 block">
                Active Registered Member
              </span>
              <span className="text-xs text-slate-500">
                Inactive/exempt members are excluded from pending counts.
              </span>
            </div>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-5 h-5 accent-blue-600 rounded"
            />
          </label>

          {!isActive && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Inactive / Exempt Reason *
              </label>
              <input
                type="text"
                required={!isActive}
                value={inactiveReason}
                onChange={(e) => setInactiveReason(e.target.value)}
                placeholder="e.g. Relocated, Exempted by committee, Deceased"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-blue-500"
              />
            </div>
          )}
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm shadow-xs"
          >
            {saving ? 'Saving...' : editingMember ? 'Save Changes' : 'Register Member'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
