import type { Debt, Transaction } from '../../types/finance';
import { DEBT_TYPE_LABELS } from '../../types/finance';
import {
  estimateDebtPayoffLabel,
  formatMonthYearShort,
  formatRupiah,
} from '../../services/finance';
import { Badge, Button, Card, EmptyState } from '../ui';

interface FinanceDebtsTabProps {
  debts: Debt[];
  transactions?: Transaction[];
  onOpenAddDebt: () => void;
  onEditDebt: (debt: Debt) => void;
  onPayDebt: (debt: Debt) => void;
  onDeleteDebt: (debt: Debt) => void;
}

export function FinanceDebtsTab({
  debts,
  transactions = [],
  onOpenAddDebt,
  onEditDebt,
  onPayDebt,
  onDeleteDebt,
}: FinanceDebtsTabProps) {
  const now = new Date();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Pantau kewajiban utang, progres sisa tenor, dan perkiraan bulan lunas.
        </p>
        <Button onClick={onOpenAddDebt} className="text-xs py-2 bg-rose-600 hover:bg-rose-700 shrink-0">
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
            const isPaidOff =
              d.status === 'paid_off' || d.remaining_tenor <= 0 || d.outstanding_principal <= 0;

            // Cek apakah tagihan bulan ini sudah dibayar
            const currentMonthPayment = transactions.find(
              (t) =>
                t.transaction_type === 'debt_payment' &&
                t.transaction_date?.startsWith(currentMonthPrefix) &&
                t.description?.toLowerCase().includes(d.creditor_name.toLowerCase()),
            );

            const totalTenor = Math.max(d.original_tenor || d.remaining_tenor || 1, d.remaining_tenor);
            const paidTenor = Math.max(0, totalTenor - d.remaining_tenor);
            const tenorPercent =
              totalTenor > 0 ? Math.min(100, Math.max(0, Math.round((paidTenor / totalTenor) * 100))) : 0;

            const payoffLabel = estimateDebtPayoffLabel(
              d.remaining_tenor,
              d.due_day,
              d.status,
              d.updated_at,
            );

            return (
              <Card key={d.id} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                        {d.creditor_name}
                      </h3>
                      <Badge>{DEBT_TYPE_LABELS[d.debt_type] || d.debt_type}</Badge>
                      {isPaidOff ? (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                          {payoffLabel}
                        </span>
                      ) : (
                        currentMonthPayment && (
                          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                            Lunas {formatMonthYearShort(currentMonthPayment.transaction_date)}
                          </span>
                        )
                      )}
                    </div>
                    {!isPaidOff && (
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Jatuh tempo tgl <strong>{d.due_day}</strong> • Sisa tenor{' '}
                        <strong>{d.remaining_tenor} bulan</strong> • Perkiraan lunas{' '}
                        <strong className="text-slate-800">{payoffLabel}</strong>
                      </p>
                    )}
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
                      type="button"
                      onClick={() => onEditDebt(d)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDebt(d)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 transition"
                      title="Hapus data utang"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {/* Jika masih ada sisa tenor, tampilkan line persentase menuju lunas sisa tenor */}
                {!isPaidOff && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600 tabular-nums">
                        Progres Tenor: <strong>{paidTenor}/{totalTenor} bln</strong> · Sisa{' '}
                        <strong>{d.remaining_tenor} bln</strong>
                      </span>
                      <span className="font-bold tabular-nums text-indigo-600">
                        {tenorPercent}% menuju lunas
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${tenorPercent}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Sisa Pokok</span>
                    <span className="font-semibold tabular-nums text-slate-800">
                      {formatRupiah(d.outstanding_principal)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Cicilan / Bulan</span>
                    <span className="font-semibold tabular-nums text-rose-600">
                      {formatRupiah(d.monthly_installment)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">
                      {isPaidOff ? 'Status Pelunasan' : 'Estimasi Lunas'}
                    </span>
                    <span className="font-semibold tabular-nums text-slate-800">{payoffLabel}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Catatan</span>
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
