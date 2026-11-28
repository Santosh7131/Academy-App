// A fee receipt on white paper, the same for the tutor and the student: printed or saved as a PDF to send. The phone app's
// ReceiptCard (app/lib/features/teacher/fees_screens.dart), which shares the same receipt as a picture.
import { Icon } from '@/components/icon';
import { methodName, monthName, type Payment } from '@/lib/fees';
import { className as classLabel, dayOf, inr, LONG_MONTHS } from '@/lib/format';
import type { Level } from '@/lib/session';

const paper = { ink: '#0e0e11', body: '#3a3a42', muted: '#63636e', track: '#e4e4e9', success: '#1f8a5b' };

export function ReceiptSheet({ p, tuition, classLevel, levels }: { p: Payment; tuition: string; classLevel?: number | null; levels?: Level[] }) {
  const cls = classLevel == null ? '' : classLabel(classLevel, levels);
  const paid = dayOf(p.paid_on);
  const paidOn = `${paid.getDate()} ${LONG_MONTHS[paid.getMonth()]} ${paid.getFullYear()}`;
  const by = p.confirmed_by?.trim() ?? '';
  const reference = p.reference?.trim() ?? '';
  const line = (k: string, v: string) => (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-1">
      <span style={{ color: paper.muted }}>{k}</span>
      <span className="font-semibold" style={{ color: paper.ink }}>
        {v}
      </span>
    </div>
  );
  return (
    <article
      aria-label={`Fee receipt ${p.receipt_no ?? ''}`}
      className="mx-auto rounded-lg bg-white px-7 py-8 text-[0.9375rem] leading-[1.45] shadow-lift [color-scheme:light] print:rounded-none print:p-0 print:shadow-none"
      style={{ width: 'min(100%, 30rem)', color: paper.body }}
    >
      <p className="text-[0.8125rem] font-bold uppercase tracking-[0.1em]" style={{ color: paper.ink }}>
        {tuition}
      </p>
      <div className="mt-1 flex items-baseline justify-between gap-3 text-[0.875rem] leading-5">
        <span style={{ color: paper.muted }}>Fee receipt</span>
        <span className="tabular-nums" style={{ color: paper.body }}>
          No. {p.receipt_no}
        </span>
      </div>
      <p className="mt-6 text-[2.5rem] font-semibold leading-none tracking-tight tabular-nums" style={{ color: paper.ink }}>
        {inr(p.amount_paise)}
      </p>
      <p className="mt-2 font-medium">Fee for {monthName(p.month)}</p>
      <hr className="my-4 border-0 border-t" style={{ borderColor: paper.track }} />
      {line('Received from', [p.student_name, cls].filter(Boolean).join(' · '))}
      {line('Paid by', methodName(p.method))}
      {line('Paid on', paidOn)}
      {reference && line(p.method === 'upi' ? 'UPI reference' : 'Note', reference)}
      <hr className="my-4 border-0 border-t" style={{ borderColor: paper.track }} />
      <p className="flex items-center gap-2">
        <span className="inline-flex shrink-0" style={{ color: paper.success }}>
          <Icon name="check-circle-line" className="size-[1.125rem]" />
        </span>
        {by ? `Received with thanks by ${by}` : 'Received with thanks'}
      </p>
    </article>
  );
}
