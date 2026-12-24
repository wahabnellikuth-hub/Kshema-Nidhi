import type {
  MemberMonthlyStatus,
  MonthlyLoanSummary,
  MonthlySummary,
} from '../types/database';
import {
  compareSerialNumbers,
  formatDate,
  formatExactDateTime,
  formatINR,
  formatWhatsAppNumber,
} from './formatters';

const LEGACY_ENGLISH_REMINDER_TEMPLATE = `Assalamu Alaikum,

Dear {{member_name}},

This is a gentle reminder regarding your monthly Kshemanidhi contribution of Chundamanna Mahallu.

Kindly complete your minimum contribution of ₹{{minimum_amount}} for {{month_label}} within the {{deadline}} of this month.

{{balance_note}}

Thank you for your valuable cooperation.

Chundamanna Mahallu Kshemanidhi Committee.`;

export const DEFAULT_REMINDER_TEMPLATE = `*അറിയിപ്പ്*

പ്രിയ {{serial_number}}. {{member_name}},

ഇന്ന് {{today_date}}. {{month_label}} മാസത്തെ ക്ഷേമനിധി വരിസംഖ്യ (₹{{minimum_amount}}) പെട്ടെന്ന് അടച്ചു തീർക്കുക.

{{balance_note}}

NB: Gpay ചെയ്യുകയാണെങ്കിൽ ഗ്രൂപ്പിൽ വിട്ട QR Code ഉപയോഗിച്ച് മാത്രം Payment ചെയ്യുക.

ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി കമ്മിറ്റി.`;

export function resolveReminderTemplate(template: string | undefined | null): string {
  const trimmed = template?.trim() ?? '';
  if (!trimmed || trimmed === LEGACY_ENGLISH_REMINDER_TEMPLATE.trim()) {
    return DEFAULT_REMINDER_TEMPLATE;
  }
  return trimmed;
}

export interface ReminderTemplateParams {
  serialNumber?: string;
  memberName: string;
  minimumAmount: number;
  monthLabel: string;
  deadline: string;
  paidSoFar: number;
  remainingBalance: number;
  todayDate?: string;
  loanDueAmount?: number;
  loanInstallmentMonth?: number | null;
  loanTotalMonths?: number | null;
}

export function buildReminderMessage(
  template: string | undefined,
  params: ReminderTemplateParams
): string {
  const activeTemplate = resolveReminderTemplate(template);
  const todayStr = params.todayDate ?? formatDate(new Date());
  const loanDue = Math.max(0, Number(params.loanDueAmount ?? 0));
  const loanMonth = params.loanInstallmentMonth ?? null;
  const subRemaining = Math.max(0, Number(params.remainingBalance ?? 0));
  const hasLoanDue = loanDue > 0 && Boolean(loanMonth);

  const loanPhrase = hasLoanDue
    ? `${loanMonth}-ാം മാസത്തെ വായ്പ തിരിച്ചടവ് (${formatINR(loanDue)})`
    : '';

  const paymentItemsPhrase =
    subRemaining > 0 && hasLoanDue
      ? `വരിസംഖ്യ (₹${params.minimumAmount}), ${loanPhrase}`
      : hasLoanDue
        ? loanPhrase
        : `വരിസംഖ്യ (₹${params.minimumAmount})`;

  const subBalancePart =
    params.paidSoFar > 0 && subRemaining > 0
      ? `ഇതുവരെ അടച്ചത്: ${formatINR(params.paidSoFar)} | ബാക്കി അടയ്ക്കാനുള്ളത്: ${formatINR(subRemaining)}.`
      : '';
  const loanNote = hasLoanDue
    ? `${loanMonth}-ാം മാസത്തെ വായ്പ തിരിച്ചടവ് തുക: ${formatINR(loanDue)}.`
    : '';
  const balanceNote = subBalancePart;

  let populated = activeTemplate;

  if (hasLoanDue && populated.includes('വരിസംഖ്യ (₹{{minimum_amount}})')) {
    populated = populated.replaceAll('വരിസംഖ്യ (₹{{minimum_amount}})', paymentItemsPhrase);
  } else if (hasLoanDue && !populated.includes('{{loan_note}}')) {
    const loanAddon = `\n\n${loanMonth}-ാം മാസത്തെ വായ്പ തിരിച്ചടവ് (${formatINR(loanDue)}) കൂടി അടച്ചു തീർക്കുക.`;
    if (populated.includes('NB:')) {
      populated = populated.replace('NB:', `${loanAddon.trim()}\n\nNB:`);
    } else {
      populated = `${populated}${loanAddon}`;
    }
  }

  populated = populated
    .replaceAll('{{serial_number}}', params.serialNumber ?? '')
    .replaceAll('{{member_name}}', params.memberName)
    .replaceAll('{{today_date}}', todayStr)
    .replaceAll('{{minimum_amount}}', String(params.minimumAmount))
    .replaceAll('{{month_label}}', params.monthLabel)
    .replaceAll('{{deadline}}', params.deadline)
    .replaceAll('{{paid_so_far}}', formatINR(params.paidSoFar))
    .replaceAll('{{remaining_balance}}', formatINR(params.remainingBalance))
    .replaceAll('{{loan_due}}', loanDue > 0 ? formatINR(loanDue) : '')
    .replaceAll('{{loan_month}}', loanMonth ? String(loanMonth) : '')
    .replaceAll('{{loan_note}}', loanNote)
    .replaceAll('{{balance_note}}', balanceNote);

  return populated.replace(/\n{3,}/g, '\n\n').trim();
}

export function buildWhatsAppClickToChatUrl(mobileNumber: string, message: string): string {
  const waNumber = formatWhatsAppNumber(mobileNumber);
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}

function formatWhatsAppAmount(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function buildCategoryMembersWhatsAppText(params: {
  category: 'paid' | 'pending' | 'all';
  monthLabel: string;
  statuses: MemberMonthlyStatus[];
  totalActiveMembers: number;
  generatedAt?: Date | null;
  advanceAmountsByMember?: Map<string, number[]>;
}): string {
  const {
    category,
    monthLabel,
    statuses,
    totalActiveMembers,
    generatedAt,
    advanceAmountsByMember,
  } = params;
  const filtered = statuses
    .filter((s) =>
      category === 'all' ? s.classification !== 'inactive' : s.classification === category
    )
    .sort((a, b) => compareSerialNumbers(a.member.serial_number, b.member.serial_number));

  const lines = filtered.map((s) => {
    const isSubPaid = s.verifiedTotal > 0 && s.remainingBalance === 0;
    const advAmounts = (advanceAmountsByMember?.get(s.member.id) ?? []).filter((a) => a > 0);
    const loanPaid = s.loanStatus?.paidInSelectedMonth ?? 0;
    const hasLoanPayment = loanPaid > 0;
    const isFirstLoanRepayment =
      hasLoanPayment &&
      s.loanStatus?.installmentNumberInSelectedMonth === 1 &&
      s.loanStatus.loan.prior_paid_months === 0;

    const amountParts: string[] = [];
    if (s.verifiedTotal > 0) {
      amountParts.push(formatWhatsAppAmount(s.verifiedTotal));
    }
    for (const advAmt of advAmounts) {
      amountParts.push(formatWhatsAppAmount(advAmt));
    }
    if (hasLoanPayment) {
      amountParts.push(formatWhatsAppAmount(loanPaid));
      if (isFirstLoanRepayment) {
        amountParts.push('50');
      }
    }

    const isLoanCleared = s.loanStatus ? s.loanStatus.isMonthLoanPaid : true;
    const showTick =
      amountParts.length > 0 &&
      (hasLoanPayment ? isSubPaid && isLoanCleared : isSubPaid);

    const namePrefix = `${s.member.serial_number}. ${s.member.full_name}${hasLoanPayment ? ' 🆑' : ''}`;
    if (amountParts.length === 0) {
      return namePrefix;
    }

    return `${namePrefix} ${amountParts.join('+')}${showTick ? '✅' : ''}`;
  });

  const body =
    lines.length > 0
      ? lines.join('\n')
      : category === 'paid'
        ? '_No paid members yet_'
        : category === 'pending'
          ? '_No pending members_'
          : '_No active members_';

  const timestampLine = generatedAt ? `As of: ${formatExactDateTime(generatedAt)}` : null;

  if (category === 'all') {
    const paidCount = filtered.filter((s) => s.classification === 'paid').length;
    return [
      'ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി',
      `(${monthLabel})`,
      '',
      body,
      '',
      `Total: ${paidCount}/${totalActiveMembers}`,
      ...(timestampLine ? [timestampLine] : []),
    ].join('\n');
  }

  const heading = category === 'paid' ? '*Paid Members*' : '*Pending Members*';
  return [
    'ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി',
    `(${monthLabel})`,
    '',
    heading,
    body,
    '',
    `Total: ${filtered.length}/${totalActiveMembers}`,
    ...(timestampLine ? [timestampLine] : []),
  ].join('\n');
}

export function buildStatusText(params: {
  organisationName?: string;
  monthLabel: string;
  summary: MonthlySummary;
  loanSummary?: MonthlyLoanSummary | null;
  includeCollectedAmount?: boolean;
  generatedAt?: Date | null;
}): string {
  const {
    monthLabel,
    summary,
    loanSummary,
    includeCollectedAmount = false,
    generatedAt,
  } = params;

  const lines = [
    '*ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി*',
    `📅 *${monthLabel}*`,
    ...(generatedAt ? [`🕒 ${formatExactDateTime(generatedAt)}`] : []),
    '',
    `👥 *Total Members:* ${summary.totalActiveMembers}`,
    `✅ *Paid:* ${summary.paidMembersCount}`,
    `⏳ *Pending:* ${summary.pendingMembersCount}`,
    `📊 *Completion:* ${summary.completionPercentage}%`,
  ];

  if (loanSummary && loanSummary.totalLoanMembers > 0) {
    lines.push(
      '',
      `🪙 *Loan:* ${loanSummary.totalLoanMembers} (✅ ${loanSummary.paidLoanMembersCount} | ⏳ ${loanSummary.pendingLoanMembersCount})`
    );
  }

  if (includeCollectedAmount) {
    lines.push(
      '',
      `💰 *Collected:* ${formatINR(summary.totalCollected)}`,
      `• *UPI:* ${formatINR(summary.upiCollected)} | *Cash:* ${formatINR(summary.cashCollected)}`
    );
    if (loanSummary && loanSummary.totalLoanCollected > 0) {
      lines.push(
        `🪙 *Loan Collected:* ${formatINR(loanSummary.totalLoanCollected)} (UPI: ${formatINR(loanSummary.upiLoanCollected)} | Cash: ${formatINR(loanSummary.cashLoanCollected)})`
      );
    }
  }

  lines.push('', '_ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി കമ്മിറ്റി_');

  return lines.join('\n');
}

export type StatusImageThemeId =
  | 'royal_blue'
  | 'emerald_green'
  | 'teal_ocean'
  | 'indigo_gold'
  | 'crimson_maroon'
  | 'slate_charcoal';

export interface StatusImageTheme {
  id: StatusImageThemeId;
  label: string;
  swatch: string;
  background: string;
  headerStart: string;
  headerEnd: string;
  headerSubtitle: string;
  primaryCardBg: string;
  primaryCardBorder: string;
  primaryCardLabel: string;
  primaryCardValue: string;
  secondaryCardBg: string;
  secondaryCardBorder: string;
  secondaryCardLabel: string;
  secondaryCardValue: string;
  paidBarColor: string;
  progressColor: string;
}

export const STATUS_IMAGE_THEMES: StatusImageTheme[] = [
  {
    id: 'royal_blue',
    label: 'Royal Blue',
    swatch: '#2563eb',
    background: '#f1f5f9',
    headerStart: '#1e3a8a',
    headerEnd: '#2563eb',
    headerSubtitle: '#dbeafe',
    primaryCardBg: '#ecfdf5',
    primaryCardBorder: '#10b981',
    primaryCardLabel: '#065f46',
    primaryCardValue: '#047857',
    secondaryCardBg: '#eff6ff',
    secondaryCardBorder: '#3b82f6',
    secondaryCardLabel: '#1e40af',
    secondaryCardValue: '#1d4ed8',
    paidBarColor: '#2563eb',
    progressColor: '#10b981',
  },
  {
    id: 'emerald_green',
    label: 'Emerald',
    swatch: '#059669',
    background: '#f0fdf4',
    headerStart: '#064e3b',
    headerEnd: '#059669',
    headerSubtitle: '#d1fae5',
    primaryCardBg: '#dcfce7',
    primaryCardBorder: '#16a34a',
    primaryCardLabel: '#166534',
    primaryCardValue: '#15803d',
    secondaryCardBg: '#ecfeff',
    secondaryCardBorder: '#0891b2',
    secondaryCardLabel: '#155e75',
    secondaryCardValue: '#0e7490',
    paidBarColor: '#059669',
    progressColor: '#059669',
  },
  {
    id: 'teal_ocean',
    label: 'Teal Ocean',
    swatch: '#0d9488',
    background: '#f0fdfa',
    headerStart: '#134e4a',
    headerEnd: '#0d9488',
    headerSubtitle: '#ccfbf1',
    primaryCardBg: '#ecfdf5',
    primaryCardBorder: '#14b8a6',
    primaryCardLabel: '#115e59',
    primaryCardValue: '#0f766e',
    secondaryCardBg: '#eff6ff',
    secondaryCardBorder: '#0284c7',
    secondaryCardLabel: '#075985',
    secondaryCardValue: '#0369a1',
    paidBarColor: '#0d9488',
    progressColor: '#0d9488',
  },
  {
    id: 'indigo_gold',
    label: 'Indigo Gold',
    swatch: '#4f46e5',
    background: '#f8fafc',
    headerStart: '#312e81',
    headerEnd: '#4f46e5',
    headerSubtitle: '#e0e7ff',
    primaryCardBg: '#fffbeb',
    primaryCardBorder: '#f59e0b',
    primaryCardLabel: '#92400e',
    primaryCardValue: '#b45309',
    secondaryCardBg: '#eef2ff',
    secondaryCardBorder: '#6366f1',
    secondaryCardLabel: '#3730a3',
    secondaryCardValue: '#4338ca',
    paidBarColor: '#4f46e5',
    progressColor: '#f59e0b',
  },
  {
    id: 'crimson_maroon',
    label: 'Maroon',
    swatch: '#991b1b',
    background: '#fffaf9',
    headerStart: '#7f1d1d',
    headerEnd: '#b91c1c',
    headerSubtitle: '#fee2e2',
    primaryCardBg: '#eff6ff',
    primaryCardBorder: '#3b82f6',
    primaryCardLabel: '#1e40af',
    primaryCardValue: '#1d4ed8',
    secondaryCardBg: '#fffbeb',
    secondaryCardBorder: '#d97706',
    secondaryCardLabel: '#92400e',
    secondaryCardValue: '#b45309',
    paidBarColor: '#16a34a',
    progressColor: '#2563eb',
  },
  {
    id: 'slate_charcoal',
    label: 'Slate Dark',
    swatch: '#1e293b',
    background: '#f8fafc',
    headerStart: '#0f172a',
    headerEnd: '#334155',
    headerSubtitle: '#e2e8f0',
    primaryCardBg: '#ecfdf5',
    primaryCardBorder: '#10b981',
    primaryCardLabel: '#065f46',
    primaryCardValue: '#047857',
    secondaryCardBg: '#eff6ff',
    secondaryCardBorder: '#2563eb',
    secondaryCardLabel: '#1e40af',
    secondaryCardValue: '#1d4ed8',
    paidBarColor: '#0f172a',
    progressColor: '#10b981',
  },
];

export async function downloadStatusReportImage(params: {
  organisationName: string;
  subtitle: string;
  monthLabel: string;
  summary: MonthlySummary;
  loanSummary?: MonthlyLoanSummary | null;
  includeCollectedAmount?: boolean;
  includeSubtitle?: boolean;
  generatedAt?: Date | null;
  themeId?: StatusImageThemeId;
}): Promise<void> {
  const {
    organisationName,
    subtitle,
    monthLabel,
    summary,
    loanSummary,
    includeCollectedAmount = false,
    includeSubtitle = false,
    generatedAt,
    themeId = 'royal_blue',
  } = params;
  const theme = STATUS_IMAGE_THEMES.find((t) => t.id === themeId) ?? STATUS_IMAGE_THEMES[0];

  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await Promise.allSettled([
        document.fonts.load('700 42px "Anek Malayalam"'),
        document.fonts.load('400 21px "Anek Malayalam"'),
        document.fonts.ready,
      ]);
    } catch {
      // Proceed with available fonts if font loading API rejects
    }
  }

  const width = 1080;
  const height = 1220;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const fontStack = '"Anek Malayalam", "Noto Sans Malayalam", Inter, sans-serif';

  // Background
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, width, height);

  // Header gradient banner
  const grad = ctx.createLinearGradient(0, 0, width, 280);
  grad.addColorStop(0, theme.headerStart);
  grad.addColorStop(1, theme.headerEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 270);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 42px ${fontStack}`;
  ctx.fillText('ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി', 64, includeSubtitle ? 74 : 84);

  ctx.fillStyle = theme.headerSubtitle;
  ctx.font = `700 24px ${fontStack}`;
  ctx.fillText(organisationName.toUpperCase(), 64, includeSubtitle ? 114 : 126);

  if (includeSubtitle) {
    ctx.fillStyle = theme.headerSubtitle;
    ctx.font = `400 21px ${fontStack}`;
    ctx.fillText(`നമ്മുടെ നാടിന്റെ നന്മയ്ക്കായുള്ള ഒരു കൂട്ടായ്മ • ${subtitle}`, 64, 152);
  }

  // Month Pill
  const pillY = includeSubtitle ? 182 : 162;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  roundRect(ctx, 64, pillY, 360, 54, 27);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 25px ${fontStack}`;
  ctx.fillText(`Status: ${monthLabel}`, 92, pillY + 36);

  // Completion Rate (Blue) or Total Collected (Green/Theme)
  if (includeCollectedAmount) {
    drawCard(ctx, 64, 306, 460, 240, theme.primaryCardBg, theme.primaryCardBorder);
    ctx.fillStyle = theme.primaryCardLabel;
    ctx.font = '600 24px Inter, sans-serif';
    ctx.fillText('TOTAL COLLECTED', 96, 360);
    ctx.fillStyle = theme.primaryCardValue;
    ctx.font = 'bold 52px Inter, sans-serif';
    ctx.fillText(formatINR(summary.totalCollected), 96, 428);
    ctx.fillStyle = theme.primaryCardLabel;
    ctx.font = '500 22px Inter, sans-serif';
    ctx.fillText(
      `UPI: ${formatINR(summary.upiCollected)}   |   Cash: ${formatINR(summary.cashCollected)}`,
      96,
      loanSummary ? 482 : 498
    );
    if (loanSummary) {
      ctx.fillStyle = '#b45309';
      ctx.font = 'bold 22px Inter, sans-serif';
      ctx.fillText(`Loan Collected: ${formatINR(loanSummary.totalLoanCollected)}`, 96, 520);
    }
  } else {
    drawCard(ctx, 64, 306, 460, 240, '#eff6ff', '#3b82f6');
    ctx.fillStyle = '#1e40af';
    ctx.font = '600 24px Inter, sans-serif';
    ctx.fillText('COMPLETION RATE', 96, 362);
    ctx.fillStyle = '#1d4ed8';
    ctx.font = 'bold 58px Inter, sans-serif';
    ctx.fillText(`${summary.completionPercentage}%`, 96, 438);
    ctx.fillStyle = '#1e40af';
    ctx.font = '500 24px Inter, sans-serif';
    ctx.fillText(
      `${summary.paidMembersCount} of ${summary.totalActiveMembers} members paid`,
      96,
      498
    );
  }

  // Active Members Card (Theme Accent)
  drawCard(ctx, 556, 306, 460, 240, theme.secondaryCardBg, theme.secondaryCardBorder);
  ctx.fillStyle = theme.secondaryCardLabel;
  ctx.font = '600 24px Inter, sans-serif';
  ctx.fillText('ACTIVE MEMBERS', 588, 362);
  ctx.fillStyle = theme.secondaryCardValue;
  ctx.font = 'bold 58px Inter, sans-serif';
  ctx.fillText(String(summary.totalActiveMembers), 588, 438);
  ctx.fillStyle = theme.secondaryCardLabel;
  ctx.font = loanSummary ? 'bold 24px Inter, sans-serif' : '500 24px Inter, sans-serif';
  ctx.fillText(
    loanSummary
      ? `Loan Members: ${loanSummary.totalLoanMembers}`
      : `Min. Contribution: ${formatINR(summary.minimumAmount)}`,
    588,
    498
  );

  // Paid Members Card (Green)
  drawCard(ctx, 64, 578, 460, 200, '#ecfdf5', '#10b981');
  ctx.fillStyle = '#065f46';
  ctx.font = '600 24px Inter, sans-serif';
  ctx.fillText('PAID MEMBERS', 96, 634);
  ctx.fillStyle = '#047857';
  ctx.font = 'bold 60px Inter, sans-serif';
  ctx.fillText(String(summary.paidMembersCount), 96, loanSummary ? 706 : 718);
  if (loanSummary) {
    ctx.fillStyle = '#065f46';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText(`Paid Loan Members: ${loanSummary.paidLoanMembersCount}`, 96, 750);
  }

  // Pending Members Card (Red)
  drawCard(ctx, 556, 578, 460, 200, '#fef2f2', '#ef4444');
  ctx.fillStyle = '#991b1b';
  ctx.font = '600 24px Inter, sans-serif';
  ctx.fillText('PENDING MEMBERS', 588, 634);
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 60px Inter, sans-serif';
  ctx.fillText(String(summary.pendingMembersCount), 588, loanSummary ? 706 : 718);
  if (loanSummary) {
    ctx.fillStyle = '#991b1b';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText(`Pending Loan Members: ${loanSummary.pendingLoanMembersCount}`, 588, 750);
  }

  // Progress & Paid vs Pending Bar Card
  drawCard(ctx, 64, 814, 952, 290, '#ffffff', '#cbd5e1');
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px Inter, sans-serif';
  ctx.fillText('Monthly Completion Progress', 96, 872);

  // Blue for Percentage
  ctx.fillStyle = '#2563eb';
  ctx.font = 'bold 34px Inter, sans-serif';
  ctx.fillText(`${summary.completionPercentage}%`, 870, 872);

  // Progress Bar (Blue)
  ctx.fillStyle = '#e2e8f0';
  roundRect(ctx, 96, 906, 888, 36, 18);
  ctx.fill();

  const fillWidth = Math.max(
    summary.completionPercentage > 0 ? 36 : 0,
    (888 * Math.min(100, summary.completionPercentage)) / 100
  );
  if (fillWidth > 0) {
    ctx.fillStyle = '#2563eb';
    roundRect(ctx, 96, 906, fillWidth, 36, 18);
    ctx.fill();
  }

  // Paid (Green) vs Pending (Red) mini bar comparison
  const maxMembers = Math.max(1, summary.paidMembersCount, summary.pendingMembersCount);
  const paidBarWidth = Math.round((summary.paidMembersCount / maxMembers) * 580);
  const pendingBarWidth = Math.round((summary.pendingMembersCount / maxMembers) * 580);

  ctx.fillStyle = '#334155';
  ctx.font = '600 22px Inter, sans-serif';
  ctx.fillText('Paid', 96, 998);
  ctx.fillStyle = '#16a34a';
  roundRect(ctx, 220, 976, Math.max(12, paidBarWidth), 28, 10);
  ctx.fill();
  ctx.fillStyle = '#15803d';
  ctx.fillText(`${summary.paidMembersCount}`, 220 + Math.max(12, paidBarWidth) + 18, 998);

  ctx.fillStyle = '#334155';
  ctx.fillText('Pending', 96, 1054);
  ctx.fillStyle = '#ef4444';
  roundRect(ctx, 220, 1032, Math.max(12, pendingBarWidth), 28, 10);
  ctx.fill();
  ctx.fillStyle = '#b91c1c';
  ctx.fillText(`${summary.pendingMembersCount}`, 220 + Math.max(12, pendingBarWidth) + 18, 1054);

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '500 22px Inter, sans-serif';
  const footerText = generatedAt
    ? `Generated: ${formatExactDateTime(generatedAt)} • Chundamanna Mahallu Kshemanidhi`
    : 'Established January 2026 • Generated from Verified Kshemanidhi Records';
  ctx.fillText(footerText, 64, 1164);

  const maxBytes = 2 * 1024 * 1024;
  let quality = 0.78;
  let blob = await canvasToJpegBlob(canvas, quality);

  while (blob && blob.size > maxBytes && quality > 0.4) {
    quality = Math.round((quality - 0.1) * 10) / 10;
    blob = await canvasToJpegBlob(canvas, quality);
  }

  const link = document.createElement('a');
  link.download = `kshemanidhi-status-${summary.periodKey}.jpg`;
  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } else {
    link.href = canvas.toDataURL('image/jpeg', 0.75);
    link.click();
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  border: string
) {
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, 24);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
