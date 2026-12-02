import { Icon } from './Icon';
import { safeNum } from '../utils';

export const MarketValueModal = ({ 
    editTarget, holdingForm, setHoldingForm, newMarketValue, setNewMarketValue, 
    exchangeRates, handleUpdateMarketValue, setModal 
}) => {
    if (!editTarget) return null;

    const getRowTotal = (h) => {
        const qty = parseFloat(h.qty) || 0;
        const unit = parseFloat(h.unitPrice) || 0;
        if (qty > 0 && unit > 0) return parseFloat((qty * unit).toFixed(2));
        return parseFloat(h.price) || 0;
    };

    const currentSum = holdingForm.length > 0
        ? holdingForm.reduce((s, h) => s + getRowTotal(h), 0)
        : (parseFloat(newMarketValue) || 0);

    const totalCost = holdingForm.reduce((s, h) => {
        const c = parseFloat(h.cost);
        return Number.isFinite(c) && c > 0 ? s + c : s;
    }, 0);
    const hasAnyCost = holdingForm.some(h => h.cost !== '' && h.cost !== null && h.cost !== undefined && parseFloat(h.cost) > 0);
    const totalUnrealized = currentSum - totalCost;
    const totalRoiPct = totalCost > 0 ? (totalUnrealized / totalCost) * 100 : 0;
    const rate = exchangeRates[editTarget.currency] || 1;

    const updateHoldingField = (idx, field, rawVal) => {
        const updated = holdingForm.map((item, i) => {
            if (i !== idx) return item;
            const next = { ...item, [field]: field === 'symbol' ? rawVal.toUpperCase() : rawVal };
            const qty = parseFloat(next.qty) || 0;
            const unit = parseFloat(next.unitPrice) || 0;
            if ((field === 'qty' || field === 'unitPrice') && qty > 0 && unit > 0) {
                next.price = parseFloat((qty * unit).toFixed(2));
            } else if (field === 'price' && qty > 0) {
                const totalP = parseFloat(rawVal) || 0;
                next.unitPrice = totalP > 0 ? parseFloat((totalP / qty).toFixed(4)) : '';
            }
            return next;
        });
        setHoldingForm(updated);
    };

    const moveHolding = (idx, direction) => {
        const targetIdx = idx + direction;
        if (targetIdx < 0 || targetIdx >= holdingForm.length) return;
        const updated = [...holdingForm];
        const [movedItem] = updated.splice(idx, 1);
        updated.splice(targetIdx, 0, movedItem);
        setHoldingForm(updated);
    };

    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-md p-6 rounded-2xl max-h-[90vh] flex flex-col">
                <h3 className="font-bold text-xl mb-1 text-stone-800">持倉與市值管理</h3>
                <p className="text-sm text-stone-500 mb-4">{editTarget.name} ({editTarget.currency})</p>

                <div className="mb-4 bg-stone-50 p-4 rounded-xl text-center border border-stone-100">
                    <p className="text-xs text-stone-400 font-bold mb-1">當前總市值 ({editTarget.currency})</p>
                    <div className="text-3xl font-black text-stone-800 tabular-nums mb-1">${safeNum(currentSum)}</div>
                    {editTarget.currency !== 'TWD' && (
                        <div className="text-sm font-bold text-rose-500 tabular-nums">≈ TWD ${safeNum(Math.round(currentSum * rate))}</div>
                    )}
                    {hasAnyCost && (
                        <div className="mt-2 pt-2 border-t border-stone-200/70 flex justify-center gap-4 text-xs font-bold tabular-nums">
                            <span className="text-stone-400">成本 ${safeNum(totalCost)}</span>
                            <span className={totalUnrealized >= 0 ? 'text-emerald-600' : 'text-rose-500'}>
                                損益 {totalUnrealized >= 0 ? '+' : '-'}${safeNum(Math.abs(totalUnrealized))} ({totalUnrealized >= 0 ? '+' : ''}{totalRoiPct.toFixed(1)}%)
                            </span>
                        </div>
                    )}
                </div>

                <div className="flex-1 overflow-y-auto mb-4 min-h-0 pr-0.5">
                    <div className="space-y-3">
                        {holdingForm.map((h, idx) => {
                            const qty = parseFloat(h.qty) || 0;
                            const rowTotal = getRowTotal(h);
                            const rowCost = (h.cost !== '' && h.cost !== null && h.cost !== undefined) ? parseFloat(h.cost) : null;
                            const avgCost = (rowCost !== null && qty > 0) ? (rowCost / qty) : null;
                            const pnl = rowCost !== null ? (rowTotal - rowCost) : null;
                            const pnlPct = (rowCost !== null && rowCost > 0) ? ((pnl / rowCost) * 100) : null;

                            return (
                                <div key={idx} className="p-3 bg-stone-50/80 border border-stone-200/80 rounded-xl space-y-2">
                                    <div className="flex gap-1.5 items-center">
                                        <input
                                            placeholder="代號"
                                            className="w-[26%] p-1.5 bg-white border border-stone-200 rounded-lg text-sm font-bold uppercase"
                                            value={h.symbol || ''}
                                            onChange={e => updateHoldingField(idx, 'symbol', e.target.value)}
                                        />
                                        <input
                                            type="number"
                                            step="any"
                                            placeholder="股數"
                                            className="w-[26%] p-1.5 bg-white border border-stone-200 rounded-lg text-sm tabular-nums"
                                            value={h.qty ?? ''}
                                            onChange={e => updateHoldingField(idx, 'qty', e.target.value)}
                                        />
                                        <input
                                            type="number"
                                            step="any"
                                            placeholder={qty > 0 ? '現價(單價)' : '總市值'}
                                            className="flex-1 p-1.5 bg-white border border-stone-200 rounded-lg text-sm font-bold tabular-nums"
                                            value={qty > 0 ? (h.unitPrice ?? '') : (h.price ?? '')}
                                            onChange={e => updateHoldingField(idx, qty > 0 ? 'unitPrice' : 'price', e.target.value)}
                                        />
                                        <div className="flex flex-col">
                                            <button
                                                onClick={() => moveHolding(idx, -1)}
                                                disabled={idx === 0}
                                                className={`p-0.5 ${idx === 0 ? 'text-stone-200' : 'text-stone-400 hover:text-stone-700'}`}
                                            >
                                                <Icon name="chevron-up" size={12}/>
                                            </button>
                                            <button
                                                onClick={() => moveHolding(idx, 1)}
                                                disabled={idx === holdingForm.length - 1}
                                                className={`p-0.5 ${idx === holdingForm.length - 1 ? 'text-stone-200' : 'text-stone-400 hover:text-stone-700'}`}
                                            >
                                                <Icon name="chevron-down" size={12}/>
                                            </button>
                                        </div>
                                        <button onClick={() => setHoldingForm(holdingForm.filter((_, i) => i !== idx))} className="text-stone-300 hover:text-red-500 p-1">
                                            <Icon name="x" size={16}/>
                                        </button>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 text-xs">
                                        <div className="flex items-center gap-1.5 flex-1">
                                            <span className="text-stone-400 shrink-0">總成本</span>
                                            <input
                                                type="number"
                                                step="any"
                                                placeholder="選填"
                                                className="w-24 px-2 py-1 bg-white border border-stone-200 rounded text-xs tabular-nums text-stone-600"
                                                value={h.cost ?? ''}
                                                onChange={e => updateHoldingField(idx, 'cost', e.target.value)}
                                            />
                                            {avgCost !== null && (
                                                <span className="text-[10px] text-stone-400 tabular-nums whitespace-nowrap">
                                                    均 ${safeNum(avgCost)}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-right tabular-nums shrink-0">
                                            <div className="font-bold text-stone-700">市值 ${safeNum(rowTotal)}</div>
                                            {pnl !== null && (
                                                <div className={`text-[10px] font-bold ${pnl >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                                                    {pnl >= 0 ? '+' : '-'}${safeNum(Math.abs(pnl))}
                                                    {pnlPct !== null ? ` (${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)` : ''}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    <div className="mt-4 flex gap-2">
                        <button
                            onClick={() => setHoldingForm([...holdingForm, { symbol: '', qty: '', unitPrice: '', price: '', cost: '' }])}
                            className="text-xs font-bold text-stone-500 bg-stone-100 px-3 py-2 rounded-lg hover:bg-stone-200 flex items-center gap-1"
                        >
                            <Icon name="plus" size={14}/> 新增持倉
                        </button>
                    </div>
                </div>

                {holdingForm.length === 0 && (
                    <div className="mb-4">
                        <label className="text-xs text-stone-400 font-bold mb-1 block">或直接輸入總市價：</label>
                        <input type="number" step="any" className="w-full p-3 bg-stone-50 rounded-xl font-bold border" value={newMarketValue} onChange={e => setNewMarketValue(e.target.value)}/>
                    </div>
                )}

                <div className="flex gap-3 pt-2 border-t border-stone-100">
                    <button onClick={()=>setModal(null)} className="flex-1 py-3 rounded-xl bg-stone-100 text-stone-500 font-bold">取消</button>
                    <button onClick={handleUpdateMarketValue} className="flex-1 bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg">更新</button>
                </div>
            </div>
        </div>
    );
};
