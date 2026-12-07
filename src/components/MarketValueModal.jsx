import { useState } from 'react';
import { Icon } from './Icon';
import { safeNum, fetchLatestStockQuotes } from '../utils';

export const MarketValueModal = ({ 
    editTarget, holdingForm, setHoldingForm, newMarketValue, setNewMarketValue, 
    exchangeRates, handleUpdateMarketValue, setModal 
}) => {
    const [fetchingQuotes, setFetchingQuotes] = useState(false);
    const [quoteStatus, setQuoteStatus] = useState(null);

    if (!editTarget) return null;

    const validSymbols = holdingForm.map(h => String(h.symbol || '').trim().toUpperCase()).filter(Boolean);

    const handleFetchStockQuotes = async () => {
        if (validSymbols.length === 0) {
            alert('請先新增並輸入股票代號（如 0050、2330、VOO）');
            return;
        }
        setFetchingQuotes(true);
        setQuoteStatus(null);
        try {
            const { quotes, failed, source } = await fetchLatestStockQuotes(
                validSymbols,
                editTarget.currency || 'TWD',
                exchangeRates
            );
            let updatedCount = 0;
            let latestDate = '';
            let anyConverted = false;

            const nextHoldings = holdingForm.map(item => {
                const sym = String(item.symbol || '').trim().toUpperCase();
                const q = quotes[sym];
                if (!q) return item;
                updatedCount++;
                if (q.date && q.date > latestDate) latestDate = q.date;
                if (q.converted) anyConverted = true;
                const qty = parseFloat(item.qty) || 0;
                return {
                    ...item,
                    symbol: sym,
                    unitPrice: q.price,
                    price: qty > 0 ? parseFloat((qty * q.price).toFixed(2)) : (parseFloat(item.price) || 0)
                };
            });

            if (updatedCount > 0) {
                setHoldingForm(nextHoldings);
            }
            setQuoteStatus({ updatedCount, failed, latestDate, source, anyConverted });
        } catch (err) {
            console.error('抓取最新股價失敗:', err);
            alert(`❌ 抓取股價失敗：${err?.message || '請稍後再試'}`);
        } finally {
            setFetchingQuotes(false);
        }
    };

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
                const derived = totalP > 0 ? totalP / qty : 0;
                next.unitPrice = derived > 0 ? parseFloat(derived.toFixed(derived < 10 ? 4 : 2)) : '';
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
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white w-full max-w-lg p-5 rounded-2xl max-h-[92vh] flex flex-col">
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                        <h3 className="font-bold text-xl text-stone-800">持倉與市值管理</h3>
                        <p className="text-xs text-stone-500">{editTarget.name} ({editTarget.currency})｜共 {holdingForm.length} 檔</p>
                    </div>
                    {holdingForm.length > 0 && (
                        <button
                            type="button"
                            onClick={handleFetchStockQuotes}
                            disabled={fetchingQuotes || validSymbols.length === 0}
                            className="text-xs bg-indigo-50 text-indigo-600 border border-indigo-100 font-bold px-3 py-1.5 rounded-lg hover:bg-indigo-100 transition-colors disabled:opacity-50 shrink-0 flex items-center gap-1"
                        >
                            <Icon name="refresh-cw" size={12} className={fetchingQuotes ? 'animate-spin' : ''}/>
                            {fetchingQuotes ? '抓取中...' : '更新最新股價'}
                        </button>
                    )}
                </div>

                {quoteStatus && (
                    <div className={`mb-3 px-3 py-2 rounded-xl text-[11px] font-medium border ${quoteStatus.updatedCount > 0 ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                        {quoteStatus.updatedCount > 0 ? (
                            <span>
                                ✅ 已更新 <b>{quoteStatus.updatedCount}</b> 檔最新收盤價（{quoteStatus.latestDate || '最新交易日'}，來源：FinMind）
                                {quoteStatus.anyConverted && '｜已自動依匯率換算幣別'}
                                ，確認無誤請點下方「更新」儲存。
                            </span>
                        ) : (
                            <span>⚠️ 查無對應報價，請確認股票代號是否正確（台股如 0050、2330；美股如 VOO、AAPL）。</span>
                        )}
                        {quoteStatus.failed?.length > 0 && (
                            <span className="block mt-0.5 text-amber-700 font-bold">
                                未匹配代號：{quoteStatus.failed.join('、')}
                            </span>
                        )}
                    </div>
                )}

                <div className="mb-4 bg-stone-50 p-3.5 rounded-xl text-center border border-stone-100">
                    <p className="text-xs text-stone-400 font-bold mb-0.5">當前總市值 ({editTarget.currency})</p>
                    <div className="text-3xl font-black text-stone-800 tabular-nums">${safeNum(currentSum)}</div>
                    {editTarget.currency !== 'TWD' && (
                        <div className="text-xs font-bold text-rose-500 tabular-nums mt-0.5">≈ TWD ${safeNum(Math.round(currentSum * rate))}</div>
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

                <div className="flex-1 overflow-y-auto mb-4 min-h-0 space-y-3 no-scrollbar">
                    {holdingForm.map((h, idx) => {
                        const qty = parseFloat(h.qty) || 0;
                        const rowTotal = getRowTotal(h);
                        const rowCost = (h.cost !== '' && h.cost !== null && h.cost !== undefined) ? parseFloat(h.cost) : null;
                        const avgCost = (rowCost !== null && qty > 0) ? (rowCost / qty) : null;
                        const pnl = rowCost !== null ? (rowTotal - rowCost) : null;
                        const pnlPct = (rowCost !== null && rowCost > 0) ? ((pnl / rowCost) * 100) : null;

                        return (
                            <div key={idx} className="p-3 bg-stone-50 border border-stone-200/80 rounded-xl space-y-2.5">
                                {/* 第一列：代號 + 市值 + 排序/刪除 */}
                                <div className="flex items-center justify-between gap-2">
                                    <input
                                        placeholder="股票代號"
                                        className="w-28 px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg text-sm font-black uppercase text-stone-800 outline-none focus:border-rose-400"
                                        value={h.symbol || ''}
                                        onChange={e => updateHoldingField(idx, 'symbol', e.target.value)}
                                    />
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <div className="text-right tabular-nums mr-1">
                                            <span className="text-[10px] text-stone-400 font-bold block leading-tight">市值</span>
                                            <span className="text-sm font-black text-stone-800">${safeNum(rowTotal)}</span>
                                        </div>
                                        <div className="flex flex-col border-l border-stone-200 pl-1">
                                            <button
                                                onClick={() => moveHolding(idx, -1)}
                                                disabled={idx === 0}
                                                className={`p-0.5 ${idx === 0 ? 'text-stone-200' : 'text-stone-400 hover:text-stone-700'}`}
                                                aria-label="上移"
                                            >
                                                <Icon name="chevron-up" size={14}/>
                                            </button>
                                            <button
                                                onClick={() => moveHolding(idx, 1)}
                                                disabled={idx === holdingForm.length - 1}
                                                className={`p-0.5 ${idx === holdingForm.length - 1 ? 'text-stone-200' : 'text-stone-400 hover:text-stone-700'}`}
                                                aria-label="下移"
                                            >
                                                <Icon name="chevron-down" size={14}/>
                                            </button>
                                        </div>
                                        <button onClick={() => setHoldingForm(holdingForm.filter((_, i) => i !== idx))} className="text-stone-300 hover:text-red-500 p-1" aria-label="刪除">
                                            <Icon name="x" size={16}/>
                                        </button>
                                    </div>
                                </div>

                                {/* 第二列：股數 / 現價(單價) / 總成本 三等分寬敞輸入 */}
                                <div className="grid grid-cols-3 gap-2">
                                    <div>
                                        <label className="text-[10px] font-bold text-stone-400 block mb-1 ml-0.5">股數</label>
                                        <input
                                            type="number"
                                            step="any"
                                            placeholder="0"
                                            className="w-full px-2 py-1.5 bg-white border border-stone-200 rounded-lg text-sm font-bold text-stone-700 tabular-nums outline-none focus:border-rose-400"
                                            value={h.qty ?? ''}
                                            onChange={e => updateHoldingField(idx, 'qty', e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-stone-400 block mb-1 ml-0.5">{qty > 0 ? '現價 (單價)' : '總市值'}</label>
                                        <input
                                            type="number"
                                            step="any"
                                            placeholder="0"
                                            className="w-full px-2 py-1.5 bg-white border border-stone-200 rounded-lg text-sm font-bold text-stone-800 tabular-nums outline-none focus:border-rose-400"
                                            value={qty > 0 ? (h.unitPrice ?? '') : (h.price ?? '')}
                                            onChange={e => updateHoldingField(idx, qty > 0 ? 'unitPrice' : 'price', e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-stone-400 block mb-1 ml-0.5">總成本 (選填)</label>
                                        <input
                                            type="number"
                                            step="any"
                                            placeholder="選填"
                                            className="w-full px-2 py-1.5 bg-white border border-stone-200 rounded-lg text-sm text-stone-600 tabular-nums outline-none focus:border-rose-400"
                                            value={h.cost ?? ''}
                                            onChange={e => updateHoldingField(idx, 'cost', e.target.value)}
                                        />
                                    </div>
                                </div>

                                {/* 第三列（有填成本才顯示）：平均成本與未實現損益 */}
                                {pnl !== null && (
                                    <div className="pt-1.5 border-t border-stone-200/70 flex items-center justify-between text-xs tabular-nums">
                                        <span className="text-stone-400 font-bold">
                                            {avgCost !== null ? `均價 $${safeNum(avgCost)}` : ''}
                                        </span>
                                        <span className={`font-bold ${pnl >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                                            損益 {pnl >= 0 ? '+' : '-'}${safeNum(Math.abs(pnl))}
                                            {pnlPct !== null ? ` (${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)` : ''}
                                        </span>
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    <div className="pt-1">
                        <button
                            onClick={() => setHoldingForm([...holdingForm, { symbol: '', qty: '', unitPrice: '', price: '', cost: '' }])}
                            className="w-full py-2.5 text-xs font-bold text-stone-500 bg-stone-100 rounded-xl hover:bg-stone-200 flex items-center justify-center gap-1 border border-dashed border-stone-300"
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

                <div className="flex gap-3 pt-3 border-t border-stone-100">
                    <button onClick={()=>setModal(null)} className="flex-1 py-3 rounded-xl bg-stone-100 text-stone-500 font-bold">取消</button>
                    <button onClick={handleUpdateMarketValue} className="flex-1 bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg">更新</button>
                </div>
            </div>
        </div>
    );
};
