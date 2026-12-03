import { useState } from 'react';
import { safeNum } from '../utils';

export const SettleModal = ({ settleTargetTx, settleDate, setSettleDate, settleToAccount, setSettleToAccount, accounts, handleSettle, setModal }) => {
    const maxAmt = parseFloat(settleTargetTx?.amount) || 0;
    const [repayInput, setRepayInput] = useState(() => String(maxAmt || ''));

    if (!settleTargetTx) return null;

    const parsedInput = parseFloat(repayInput);
    const isPartial = Number.isFinite(parsedInput) && parsedInput > 0 && parsedInput < maxAmt - 0.01;

    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm p-6 rounded-2xl animate-in fade-in zoom-in-95 duration-200">
                <h3 className="font-bold text-xl mb-1 text-stone-800">收回代墊</h3>
                <p className="text-xs text-stone-500 mb-4 font-bold">
                    對象：{settleTargetTx.debtor}｜剩餘待收 <span className="text-teal-600 tabular-nums">${safeNum(maxAmt)}</span>
                </p>
                <div className="mb-3">
                    <div className="flex justify-between items-center mb-1">
                        <label className="text-xs font-bold text-stone-500 ml-1">本次收款金額（支援部分還款）</label>
                        {isPartial && (
                            <button
                                type="button"
                                onClick={() => setRepayInput(String(maxAmt))}
                                className="text-[11px] font-bold text-emerald-600 hover:underline"
                            >
                                帶入全額
                            </button>
                        )}
                    </div>
                    <input
                        type="number"
                        step="any"
                        min="0"
                        max={maxAmt}
                        className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg font-black text-xl tabular-nums text-stone-800 outline-none focus:border-emerald-400"
                        value={repayInput}
                        onChange={e => setRepayInput(e.target.value)}
                    />
                    {isPartial && (
                        <p className="text-[11px] text-amber-600 font-bold mt-1 ml-1 tabular-nums">
                            部分收款：本次收完後仍餘待收 ${safeNum(Math.max(0, maxAmt - parsedInput))}
                        </p>
                    )}
                </div>
                <div className="mb-3">
                    <label className="text-xs font-bold text-stone-500 ml-1 block mb-1">收款日期</label>
                    <input type="date" className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg font-bold" value={settleDate} onChange={e=>setSettleDate(e.target.value)} />
                </div>
                <div className="mb-4">
                    <label className="text-xs font-bold text-stone-500 ml-1 block mb-1">存入帳戶</label>
                    <select className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg font-bold" value={settleToAccount} onChange={e=>setSettleToAccount(e.target.value)}>
                        <option value="">選擇帳戶...</option>
                        {accounts.filter(a => !a.isArchived).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                </div>
                <button onClick={() => handleSettle(repayInput)} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl font-bold shadow-lg transition-colors">
                    {isPartial ? '確認部分收款' : '確認全額收款'}
                </button>
                <button onClick={()=>setModal(null)} className="w-full mt-3 py-2 text-stone-400 font-bold">取消</button>
            </div>
        </div>
    );
};