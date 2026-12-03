import { Icon } from './Icon';
import { safeNum } from '../utils';

export const InstallmentDeleteModal = ({ deleteTarget, onConfirm, onClose }) => {
    if (!deleteTarget) return null;

    const { tx, thisAndFuture, allInGroup } = deleteTarget;
    const futureSum = thisAndFuture.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
    const allSum = allInGroup.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

    return (
        <div className="fixed inset-0 z-[220] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm p-6 rounded-2xl shadow-xl animate-in fade-in zoom-in-95 duration-200 space-y-4">
                <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-rose-50 text-rose-500 shrink-0">
                        <Icon name="trash-2" size={20}/>
                    </div>
                    <div className="min-w-0">
                        <h3 className="font-bold text-lg text-stone-800">刪除分期交易</h3>
                        <p className="text-xs text-stone-500 mt-0.5 truncate">
                            {tx.category}｜{tx.note || '分期消費'}
                        </p>
                        <p className="text-[11px] text-stone-400 mt-0.5 tabular-nums">
                            此筆：{tx.date}（${safeNum(tx.amount)}）｜同組共 {allInGroup.length} 期
                        </p>
                    </div>
                </div>

                <div className="space-y-2">
                    <button
                        type="button"
                        onClick={() => onConfirm([tx])}
                        className="w-full p-3 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-left transition-colors"
                    >
                        <div className="text-sm font-bold text-stone-800">僅刪除此期</div>
                        <div className="text-[11px] text-stone-400 tabular-nums">刪除 1 筆（${safeNum(tx.amount)}），保留其他期數</div>
                    </button>

                    {thisAndFuture.length > 1 && (
                        <button
                            type="button"
                            onClick={() => onConfirm(thisAndFuture)}
                            className="w-full p-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100/80 text-left transition-colors"
                        >
                            <div className="text-sm font-bold text-amber-800">刪除此期與後續期數</div>
                            <div className="text-[11px] text-amber-700/80 tabular-nums">
                                共刪除 {thisAndFuture.length} 筆（合計 ${safeNum(futureSum)}）
                            </div>
                        </button>
                    )}

                    {allInGroup.length > thisAndFuture.length && (
                        <button
                            type="button"
                            onClick={() => onConfirm(allInGroup)}
                            className="w-full p-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100/80 text-left transition-colors"
                        >
                            <div className="text-sm font-bold text-rose-700">刪除整組分期</div>
                            <div className="text-[11px] text-rose-600/80 tabular-nums">
                                共刪除全部 {allInGroup.length} 筆（合計 ${safeNum(allSum)}）
                            </div>
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-2.5 text-stone-400 hover:text-stone-600 font-bold text-sm"
                >
                    取消
                </button>
            </div>
        </div>
    );
};
