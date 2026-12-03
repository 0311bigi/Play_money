import { useState } from 'react';
import { Icon } from './Icon';
import { CURRENCIES } from '../constants';
import { fetchLiveExchangeRates } from '../utils';

export const ExchangeRateModal = ({
    exchangeRates, setExchangeRates,
    ratePrefs = { autoUpdate: true, locked: [] }, setRatePrefs,
    setModal, handleRatesSubmit
}) => {
    const [fetching, setFetching] = useState(false);
    const [rateInfo, setRateInfo] = useState(null);
    const lockedSet = new Set(ratePrefs?.locked || []);

    const toggleCurrencyLock = (currency) => {
        const nextLocked = lockedSet.has(currency)
            ? (ratePrefs?.locked || []).filter(c => c !== currency)
            : [...(ratePrefs?.locked || []), currency];
        setRatePrefs(prev => ({ ...prev, locked: nextLocked }));
    };

    const handleFetchRates = async () => {
        setFetching(true);
        try {
            const { rates, source, updatedAt } = await fetchLiveExchangeRates();
            const skipped = [];
            const updates = { TWD: 1 };
            CURRENCIES.forEach(c => {
                if (c === 'TWD') return;
                if (lockedSet.has(c)) {
                    skipped.push(c);
                    return;
                }
                if (rates[c]) updates[c] = rates[c];
            });
            setExchangeRates(prev => ({ ...prev, ...updates }));
            setRateInfo({ source, updatedAt, skipped });
            alert(
                `✅ 已更新即時匯率！\n來源：${source}\n基準日：${updatedAt}` +
                (skipped.length > 0 ? `\n（已保留手動鎖定幣別：${skipped.join(', ')}）` : '')
            );
        } catch (err) {
            console.error("匯率更新失敗:", err);
            alert(`❌ 匯率更新失敗：${err.message || '請稍後再試'}`);
        } finally {
            setFetching(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm p-6 rounded-2xl max-h-[85vh] flex flex-col">
                <div className="flex justify-between items-center mb-3">
                    <h3 className="font-bold text-xl text-stone-800">匯率設定</h3>
                    <button onClick={handleFetchRates} disabled={fetching} className="text-xs bg-stone-100 text-stone-600 font-bold px-3 py-1.5 rounded-lg hover:bg-rose-50 hover:text-rose-600 transition-colors disabled:opacity-60">
                        {fetching ? (
                            <span className="animate-pulse">抓取中...</span>
                        ) : (
                            <><Icon name="refresh-cw" size={12} className="inline mr-1"/>更新即時匯率</>
                        )}
                    </button>
                </div>

                {/* 自動更新開關 */}
                <label className="flex items-center justify-between p-3 mb-3 bg-stone-50 rounded-xl border border-stone-200/80 cursor-pointer">
                    <div>
                        <span className="text-xs font-bold text-stone-700 block">開啟時自動同步即時匯率</span>
                        <span className="text-[10px] text-stone-400">關閉或單獨鎖定幣別後，手動匯率不會被覆蓋</span>
                    </div>
                    <input
                        type="checkbox"
                        checked={ratePrefs?.autoUpdate !== false}
                        onChange={e => setRatePrefs(prev => ({ ...prev, autoUpdate: e.target.checked }))}
                    />
                </label>

                {rateInfo && (
                    <p className="text-[11px] text-emerald-600 bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-1.5 mb-3 font-medium">
                        已更新：{rateInfo.source}（{rateInfo.updatedAt}）
                        {rateInfo.skipped?.length > 0 && `｜略過鎖定：${rateInfo.skipped.join(', ')}`}
                    </p>
                )}

                <div className="space-y-2 flex-1 overflow-y-auto min-h-0 pr-0.5">
                    {CURRENCIES.filter(c => c !== 'TWD').map(c => {
                        const isLocked = lockedSet.has(c);
                        return (
                            <div key={c} className="flex justify-between items-center gap-2">
                                <div className="flex items-center gap-1.5">
                                    <span className="font-bold w-11 text-stone-600">{c}</span>
                                    <button
                                        type="button"
                                        onClick={() => toggleCurrencyLock(c)}
                                        title={isLocked ? '已鎖定手動匯率（點擊解鎖）' : '未鎖定（會隨自動更新變動）'}
                                        className={`p-1.5 rounded-lg border transition-colors ${isLocked ? 'bg-amber-50 border-amber-200 text-amber-600' : 'bg-stone-50 border-stone-200 text-stone-300 hover:text-stone-500'}`}
                                    >
                                        <Icon name={isLocked ? 'lock' : 'unlock'} size={13}/>
                                    </button>
                                </div>
                                <input
                                    type="number"
                                    step="any"
                                    className={`border p-2 rounded-lg w-32 text-right tabular-nums font-bold outline-none ${isLocked ? 'bg-amber-50/40 border-amber-200 text-stone-800' : 'bg-stone-50 border-stone-200 text-stone-700'}`}
                                    value={exchangeRates[c] ?? ''}
                                    onChange={e => {
                                        const raw = e.target.value;
                                        setExchangeRates({ ...exchangeRates, [c]: raw === '' ? '' : parseFloat(raw) });
                                        if (!isLocked) {
                                            setRatePrefs(prev => ({
                                                ...prev,
                                                locked: [...(prev?.locked || []), c]
                                            }));
                                        }
                                    }}
                                />
                            </div>
                        );
                    })}
                </div>
                <div className="flex gap-2 mt-5 pt-3 border-t border-stone-100">
                    <button onClick={() => setModal(null)} className="flex-1 py-3 rounded-xl bg-stone-100 text-stone-500 font-bold">取消</button>
                    <button onClick={handleRatesSubmit} className="flex-1 bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg">儲存設定</button>
                </div>
            </div>
        </div>
    );
};