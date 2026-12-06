import type { Debt } from '../../types/finance';
import { DEBT_TYPE_LABELS } from '../../types/finance';
import { formatRupiah } from '../../services/finance';
import { formatEstimatedPayoffMonthYear } from '../../lib/time';
import { Badge, Button, Card, EmptyState } from '../ui';

interface FinanceDebtsTabProps {
  debts: Debt[];
  onOpenAddDebt: () => void;
  onPayDebt: (debt: Debt) => void;
  onDeleteDebt: (debt: Debt) => void;
}

export function FinanceDebtsTab({
  debts,
  onOpenAddDebt,
  onPayDebt,
  onDeleteDebt,
}: FinanceDebtsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Pantau seluruh kewajiban utang, sisa pokok, sisa tenor, dan target bulan lunas.
        </p>
        <Button onClick={onOpenAddDebt} className="text-xs py-2 bg-rose-600 hover:bg-rose-700 self-start sm:self-auto">
          + Catat Utang Baru
        </Button>
      </div>

      {debts.length === 0 ? (
        <EmptyState
          title="Tidak ada utang tercatat"
          desc="Bagus! Tidak ada kewajiban cicilan utang. Jika ada pinjaman atau cicilan barang, catat di sini."
        />
      ) : (
        <div className="space-y-3">
          {debts.map((d) => {
            const isPaidOff = d.status === 'paid_off' || d.outstanding_principal <= 0;
            const effectiveMonths = isPaidOff
              ? 0
              : d.remaining_tenor > 0
                ? d.remaining_tenor
                : d.monthly_installment > 0
                  ? Math.ceil(d.outstanding_principal / d.monthly_installment)
                  : 0;

            const paidOffPercent = isPaidOff
              ? 100
              : d.principal_amount > 0
                ? Math.min(
                    99,
                    Math.max(
                      0,
                      Math.floor(
                        ((d.principal_amount - d.outstanding_principal) / d.principal_amount) * 100,
                      ),
                    ),
                  )
                : 0;
            const remainingPercent = Math.max(0, 100 - paidOffPercent);
            const payoffMonthYear = formatEstimatedPayoffMonthYear(
              d.remaining_tenor,
              d.status,
              d.outstanding_principal,
              d.monthly_installment,
            );

            return (
              <Card key={d.id} className="space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                        {d.creditor_name}
                      </h3>
                      <Badge>{DEBT_TYPE_LABELS[d.debt_type] || d.debt_type}</Badge>
                      {isPaidOff && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          LUNAS
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Jatuh tempo setiap tanggal <strong>{d.due_day}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isPaidOff && (
                      <Button
                        onClick={() => onPayDebt(d)}
                        className="text-xs py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700"
                      >
                        Bayar Cicilan
                      </Button>
                    )}
                    <button
                      onClick={() => onDeleteDebt(d)}
                      className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 transition"
                      title="Hapus data utang"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {/* Progress Bar Pelunasan */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500">
                      Sisa Pokok:{' '}
                      <strong className="tabular-nums text-slate-900">
                        {formatRupiah(d.outstanding_principal)}
                      </strong>
                    </span>
                    <span className="tabular-nums text-slate-600">
                      <strong className={isPaidOff ? 'text-emerald-600' : 'text-indigo-600'}>
                        {paidOffPercent}% Lunas
                      </strong>
                      {!isPaidOff && (
                        <span className="text-slate-500">
                          {' '}
                          • <strong className="text-slate-800">{remainingPercent}%</strong> lagi menuju lunas
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all duration-300 ${
                        isPaidOff ? 'bg-emerald-600' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${paidOffPercent}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2.5 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Pinjaman Awal</span>
                    <span className="font-semibold tabular-nums text-slate-700">
                      {formatRupiah(d.principal_amount)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Cicilan / Bulan</span>
                    <span className="font-semibold tabular-nums text-rose-600">
                      {formatRupiah(d.monthly_installment)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Sisa Tenor</span>
                    <span className="font-semibold tabular-nums text-slate-800">
                      {effectiveMonths} Bulan
                      {!isPaidOff && (
                        <span className="font-medium text-indigo-700">
                          {' '}
                          · Lunas {payoffMonthYear}
                        </span>
                      )}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Catatan</span>
                    <span className="font-medium text-slate-600 truncate block">{d.notes || '-'}</span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
