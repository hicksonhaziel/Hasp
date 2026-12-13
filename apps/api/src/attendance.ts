// One row per assignment, including guests who never completed a lock.
export interface Assignment {
  arm: 'deposit' | 'reminder_only';
  attended: boolean;
  locked: boolean;
  missed: boolean;
  cancelled: boolean;
}

export function compareAttendance(rows: Assignment[]) {
  function summarize(arm: Assignment['arm']) {
    const group = rows.filter(row => row.arm === arm);
    const total = group.length;
    const showedCount = group.filter(row => row.attended).length;
    return {
      arm, total, showedCount,
      lockedCount: group.filter(row => row.locked).length,
      noShowCount: group.filter(row => row.missed && !row.attended && !row.cancelled).length,
      earlyCancellationCount: group.filter(row => row.cancelled).length,
      showUpRatePct: total ? Math.round(100 * showedCount / total) : null,
    };
  }
  const deposit = summarize('deposit');
  const reminderOnly = summarize('reminder_only');
  const upliftPctPoints = deposit.total && reminderOnly.total
    ? Math.round(100 * (deposit.showedCount / deposit.total - reminderOnly.showedCount / reminderOnly.total))
    : null;
  return { deposit, reminderOnly, upliftPctPoints };
}
