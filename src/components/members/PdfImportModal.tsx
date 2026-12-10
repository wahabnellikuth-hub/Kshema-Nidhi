import React, { useMemo, useState } from 'react';
import { FileUp, Trash2, AlertTriangle, CheckCircle2, Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useApp } from '../../context/AppContext';
import { extractMembersFromPdf, type ParsedMemberRow } from '../../utils/pdfImport';
import { isValidIndianMobile, normalizeMobileNumber } from '../../utils/formatters';

interface PdfImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PdfImportModal({ isOpen, onClose }: PdfImportModalProps) {
  const { members, bulkImportMembers, showToast } = useApp();
  const [rows, setRows] = useState<ParsedMemberRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);

  const membersByMobile = useMemo(() => {
    const map = new Map<string, typeof members>();
    for (const m of members) {
      const mob = normalizeMobileNumber(m.mobile_number);
      if (!mob) continue;
      const list = map.get(mob);
      if (list) list.push(m);
      else map.set(mob, [m]);
    }
    return map;
  }, [members]);
  const existingSerials = useMemo(
    () => new Set(members.map((m) => m.serial_number.trim().toLowerCase())),
    [members]
  );

  const duplicateCheck = useMemo(() => {
    const mobileCounts = new Map<string, number>();
    const serialCounts = new Map<string, number>();

    for (const r of rows) {
      const mob = normalizeMobileNumber(r.mobile_number);
      const ser = r.serial_number.trim().toLowerCase();
      if (mob) mobileCounts.set(mob, (mobileCounts.get(mob) ?? 0) + 1);
      if (ser) serialCounts.set(ser, (serialCounts.get(ser) ?? 0) + 1);
    }

    return rows.map((r) => {
      const mob = normalizeMobileNumber(r.mobile_number);
      const ser = r.serial_number.trim().toLowerCase();
      const dupMobileInPdf = (mobileCounts.get(mob) ?? 0) > 1;
      const matchingDbMembers = membersByMobile.get(mob) ?? [];
      const dupMobileInDb = matchingDbMembers.length > 0;
      const dupSerialInPdf = (serialCounts.get(ser) ?? 0) > 1;
      const dupSerialInDb = existingSerials.has(ser);
      const invalidMobile = !isValidIndianMobile(mob);
      const missingFields = !r.serial_number.trim() || !r.full_name.trim();

      return {
        dupMobileInPdf,
        dupMobileInDb,
        matchingDbMembers,
        dupSerialInPdf,
        dupSerialInDb,
        invalidMobile,
        missingFields,
        hasBlockingIssue: dupSerialInPdf || dupSerialInDb || invalidMobile || missingFields,
      };
    });
  }, [existingSerials, membersByMobile, rows]);

  const blockingCount = duplicateCheck.filter((c) => c.hasBlockingIssue).length;
  const duplicateMobileCount = duplicateCheck.filter(
    (c) => c.dupMobileInPdf || c.dupMobileInDb
  ).length;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParseError(null);
    setParsing(true);
    try {
      const extracted = await extractMembersFromPdf(file);
      setRows(extracted);
      if (extracted.length === 0) {
        setParseError(
          'No rows with Serial Number, Name, and 10-digit Mobile Number were detected. You can add rows manually below or try a text-based PDF.'
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to read PDF file.');
    } finally {
      setParsing(false);
    }
  };

  const updateRow = (tempId: string, field: keyof ParsedMemberRow, value: string) => {
    setRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, [field]: value } : row))
    );
  };

  const removeRow = (tempId: string) => {
    setRows((prev) => prev.filter((row) => row.tempId !== tempId));
  };

  const addBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        tempId: `manual-${Date.now()}`,
        serial_number: String(prev.length + 1),
        full_name: '',
        mobile_number: '',
        rawLine: '',
      },
    ]);
  };

  const handleConfirmImport = async () => {
    if (rows.length === 0) return;
    if (blockingCount > 0) {
      showToast(
        'error',
        'Please fix or remove rows with duplicate serial numbers, missing fields, or invalid mobile numbers.'
      );
      return;
    }

    setImporting(true);
    try {
      const result = await bulkImportMembers(
        rows.map((r) => ({
          serial_number: r.serial_number,
          full_name: r.full_name,
          mobile_number: normalizeMobileNumber(r.mobile_number),
        }))
      );
      if (result.imported > 0) {
        setRows([]);
        setFileName('');
        onClose();
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import Members from PDF"
      subtitle="Extract, verify, edit, and check duplicate mobile numbers before confirming"
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-blue-300 bg-blue-50/50 hover:bg-blue-50 rounded-2xl p-6 cursor-pointer transition-colors text-center">
          <FileUp className="w-8 h-8 text-blue-600 mb-2" />
          <span className="text-sm font-bold text-slate-800">
            {fileName ? `Selected: ${fileName}` : 'Tap to upload PDF member list'}
          </span>
          <span className="text-xs text-slate-500 mt-1">
            Nothing is imported automatically until you verify and click Confirm Import.
          </span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {parsing && (
          <div className="p-4 rounded-xl bg-blue-50 text-blue-800 text-sm font-medium text-center">
            Extracting member records from PDF...
          </div>
        )}

        {parseError && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
            {parseError}
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-slate-800">
                  Preview Rows: {rows.length}
                </span>
                {duplicateMobileCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {duplicateMobileCount} Duplicate Mobile(s)
                  </span>
                )}
                {blockingCount > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 text-red-700 font-semibold">
                    {blockingCount} Row(s) Need Fix
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Ready to Import
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={addBlankRow}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-2xl max-h-80">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold w-24">Serial No</th>
                    <th className="px-3 py-2.5 font-semibold">Member Name</th>
                    <th className="px-3 py-2.5 font-semibold w-36">Mobile</th>
                    <th className="px-3 py-2.5 font-semibold">Flags</th>
                    <th className="px-3 py-2.5 font-semibold w-12"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {rows.map((row, idx) => {
                    const check = duplicateCheck[idx];
                    return (
                      <tr
                        key={row.tempId}
                        className={check?.hasBlockingIssue ? 'bg-red-50/40' : ''}
                      >
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.serial_number}
                            onChange={(e) => updateRow(row.tempId, 'serial_number', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.full_name}
                            onChange={(e) => updateRow(row.tempId, 'full_name', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.mobile_number}
                            onChange={(e) => updateRow(row.tempId, 'mobile_number', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm tabular-nums"
                          />
                        </td>
                        <td className="p-2 space-y-1">
                          {check?.dupSerialInDb && (
                            <span className="inline-block mr-1 px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                              Serial exists in DB
                            </span>
                          )}
                          {check?.dupSerialInPdf && (
                            <span className="inline-block mr-1 px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                              Dup Serial in PDF
                            </span>
                          )}
                          {check?.invalidMobile && (
                            <span className="inline-block mr-1 px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                              Invalid Mobile
                            </span>
                          )}
                          {(check?.dupMobileInDb || check?.dupMobileInPdf) && (
                            <span className="inline-block mr-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              Shared Mobile
                              {check.matchingDbMembers.length > 0
                                ? ` (${check.matchingDbMembers.map((m) => `#${m.serial_number} ${m.full_name}`).join(', ')})`
                                : ''}
                            </span>
                          )}
                          {!check?.hasBlockingIssue &&
                            !check?.dupMobileInDb &&
                            !check?.dupMobileInPdf && (
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                                OK
                              </span>
                            )}
                        </td>
                        <td className="p-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeRow(row.tempId)}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                            aria-label="Remove row"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={rows.length === 0 || blockingCount > 0 || importing}
            onClick={() => void handleConfirmImport()}
            className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm"
          >
            {importing ? 'Importing...' : `Confirm Import (${rows.length})`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
