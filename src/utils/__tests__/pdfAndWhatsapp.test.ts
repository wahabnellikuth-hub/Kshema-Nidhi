import { describe, expect, it } from 'vitest';
import { parseMemberLines } from '../pdfImport';
import {
  buildCategoryMembersWhatsAppText,
  buildReminderMessage,
  buildStatusText,
  buildWhatsAppClickToChatUrl,
  DEFAULT_REMINDER_TEMPLATE,
} from '../whatsapp';
import type { MemberMonthlyStatus } from '../../types/database';

describe('PDF extraction & WhatsApp helpers', () => {
  it('parses serial numbers, Malayalam/English names, and mobile numbers from PDF text lines', () => {
    const lines = [
      'Sl No   Member Name   Mobile Number',
      '1. അബ്ദുൽ കരീം 9876543210',
      '2 Muhammed Rasheed +91 98470 12345',
      'Invalid header row without phone',
    ];

    const parsed = parseMemberLines(lines);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].serial_number).toBe('1');
    expect(parsed[0].full_name).toBe('അബ്ദുൽ കരീം');
    expect(parsed[0].mobile_number).toBe('9876543210');

    expect(parsed[1].serial_number).toBe('2');
    expect(parsed[1].full_name).toBe('Muhammed Rasheed');
    expect(parsed[1].mobile_number).toBe('9847012345');
  });

  it('builds personalised Malayalam WhatsApp reminder messages and click-to-chat links', () => {
    const msg = buildReminderMessage(DEFAULT_REMINDER_TEMPLATE, {
      serialNumber: '12',
      memberName: 'അബ്ദുൽ റഹ്മാൻ',
      minimumAmount: 200,
      monthLabel: 'April 2026',
      deadline: '1st–10th',
      paidSoFar: 100,
      remainingBalance: 100,
      todayDate: '09 Dec 2026',
    });

    expect(msg).toContain('*അറിയിപ്പ്*');
    expect(msg).toContain('പ്രിയ 12. അബ്ദുൽ റഹ്മാൻ');
    expect(msg).toContain('ഇന്ന് 09 Dec 2026');
    expect(msg).toContain('April 2026');
    expect(msg).toContain('ഇതുവരെ അടച്ചത്: ₹100 | ബാക്കി അടയ്ക്കാനുള്ളത്: ₹100.');
    expect(msg).toContain('NB: Gpay ചെയ്യുകയാണെങ്കിൽ ഗ്രൂപ്പിൽ വിട്ട QR Code ഉപയോഗിച്ച് മാത്രം Payment ചെയ്യുക.');
    expect(msg).toContain('ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി കമ്മിറ്റി.');

    const url = buildWhatsAppClickToChatUrl('9876543210', msg);
    expect(url.startsWith('https://wa.me/919876543210?text=')).toBe(true);
  });

  it('omits total collected amount by default and supports exact generated date/time in status text', () => {
    const sampleSummary = {
      periodKey: '2026-04',
      minimumAmount: 200,
      totalActiveMembers: 120,
      inactiveMembersCount: 4,
      paidMembersCount: 90,
      pendingMembersCount: 30,
      partialMembersCount: 5,
      totalCollected: 19500,
      upiCollected: 12000,
      cashCollected: 7500,
      completionPercentage: 75,
    };

    const defaultText = buildStatusText({
      organisationName: 'CHUNDAMANNA MAHALLU KSHEMANIDHI',
      monthLabel: 'April 2026',
      summary: sampleSummary,
      generatedAt: new Date('2026-12-08T18:09:05.000Z'),
    });

    expect(defaultText).toContain('*ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി*');
    expect(defaultText).toContain('📅 *April 2026*');
    expect(defaultText).toContain('👥 *Total Members:* 120');
    expect(defaultText).toContain('✅ *Paid:* 90');
    expect(defaultText).toContain('⏳ *Pending:* 30');
    expect(defaultText).toContain('📊 *Completion:* 75%');
    expect(defaultText).toContain('🕒 ');
    expect(defaultText).toContain('_ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി കമ്മിറ്റി_');
    expect(defaultText).not.toContain('സഹകരിച്ച എല്ലാവർക്കും ജസാക്കല്ലാഹു ഖൈർ.');
    expect(defaultText).not.toContain('*Collected:*');

    const withAmountText = buildStatusText({
      organisationName: 'CHUNDAMANNA MAHALLU KSHEMANIDHI',
      monthLabel: 'April 2026',
      summary: sampleSummary,
      includeCollectedAmount: true,
    });
    expect(withAmountText).toContain('💰 *Collected:* ₹19,500');
  });

  it('formats Paid and Pending member lists for WhatsApp groups in serial order', () => {
    const baseMember = {
      mobile_number: '9876543210',
      registration_date: '2026-04-01',
      is_active: true,
      inactive_reason: null,
      created_by: null,
      created_at: '2026-04-01T00:00:00Z',
      updated_at: '2026-04-01T00:00:00Z',
    };
    const statuses: MemberMonthlyStatus[] = [
      {
        member: { ...baseMember, id: 'm2', serial_number: '10', full_name: 'Rasheed' },
        verifiedTotal: 500,
        pendingVerificationTotal: 0,
        remainingBalance: 0,
        classification: 'paid',
        isPartial: false,
        instalmentCount: 1,
        payments: [],
      },
      {
        member: { ...baseMember, id: 'm1', serial_number: '1', full_name: 'Shefeeq' },
        verifiedTotal: 200,
        pendingVerificationTotal: 0,
        remainingBalance: 0,
        classification: 'paid',
        isPartial: false,
        instalmentCount: 1,
        payments: [],
      },
      {
        member: { ...baseMember, id: 'm3', serial_number: '2', full_name: 'അബ്ദുൽ കരീം' },
        verifiedTotal: 100,
        pendingVerificationTotal: 0,
        remainingBalance: 100,
        classification: 'pending',
        isPartial: true,
        instalmentCount: 1,
        payments: [],
      },
    ];

    const paidText = buildCategoryMembersWhatsAppText({
      category: 'paid',
      monthLabel: 'January 2027',
      statuses,
      totalActiveMembers: 3,
    });
    expect(paidText).toBe(
      [
        'ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി',
        '(January 2027)',
        '',
        '*Paid Members*',
        '1. Shefeeq 200✅',
        '10. Rasheed 500✅',
        '',
        'Total: 2/3',
      ].join('\n')
    );

    const pendingText = buildCategoryMembersWhatsAppText({
      category: 'pending',
      monthLabel: 'January 2027',
      statuses,
      totalActiveMembers: 3,
    });
    expect(pendingText).toContain('*Pending Members*');
    expect(pendingText).toContain('2. അബ്ദുൽ കരീം 100');
    expect(pendingText).toContain('Total: 1/3');

    const completeText = buildCategoryMembersWhatsAppText({
      category: 'all',
      monthLabel: 'January 2027',
      statuses,
      totalActiveMembers: 3,
    });
    expect(completeText).toBe(
      [
        'ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി',
        '(January 2027)',
        '',
        '1. Shefeeq 200✅',
        '2. അബ്ദുൽ കരീം 100',
        '10. Rasheed 500✅',
        '',
        'Total: 2/3',
      ].join('\n')
    );
    expect(completeText).not.toContain('*Paid Members*');
    expect(completeText).not.toContain('*Pending Members*');

    const shefeeqStatus = statuses.find((s) => s.member.serial_number === '1')!;
    const advanceText = buildCategoryMembersWhatsAppText({
      category: 'paid',
      monthLabel: 'January 2027',
      statuses: [shefeeqStatus],
      totalActiveMembers: 1,
      advanceAmountsByMember: new Map([[shefeeqStatus.member.id, [300, 200]]]),
    });
    expect(advanceText).toContain('1. Shefeeq 200+300+200✅');
  });
});
