import { useState } from 'react';
import { Icon } from './Icon';
import { CURRENCIES } from '../constants';
import { fetchLiveExchangeRates } from '../utils';

export const ExchangeRateModal = ({ exchangeRates, setExchangeRates, setModal, handleRatesSubmit }) => {
    const [fetching, setFetching] = useState(false);
    const [rateInfo, setRateInfo] = useState(null);

    const handleFetchRates = async () => {
        setFetching(true);
        try {
            const { rates, source, updatedAt } = await fetchLiveExchangeRates();
            setExchangeRates(prev => ({ ...prev, ...rates }));
            setRateInfo({ source, updatedAt });
            alert(`✅ 已更新即時匯率！\n來源：${source}\n基準日：${updatedAt}`);
        } catch (err) {
            console.error("匯率更新失敗:", err);
            alert(`❌ 匯率更新失敗：${err.message || '請稍後再試'}`);
        } finally {
            setFetching(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm p-6 rounded-2xl max-h-[80vh] overflow-y-auto">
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
                {rateInfo && (
                    <p className="text-[11px] text-emerald-600 bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-1.5 mb-3 font-medium">
                        已更新：{rateInfo.source}（{rateInfo.updatedAt}）
                    </p>
                )}
                <div className="space-y-2">
                    {CURRENCIES.filter(c => c !== 'TWD').map(c => (
                        <div key={c} className="flex justify-between items-center">
                            <span className="font-bold w-12 text-stone-600">{c}</span>
                            <input
                                type="number"
                                step="any"
                                className="border p-2 rounded w-32 text-right tabular-nums bg-stone-50"
                                value={exchangeRates[c] ?? ''}
                                onChange={e => {
                                    const raw = e.target.value;
                                    setExchangeRates({ ...exchangeRates, [c]: raw === '' ? '' : parseFloat(raw) });
                                }}
                            />
                        </div>
                    ))}
                </div>
                <div className="flex gap-2 mt-6">
                    <button onClick={() => setModal(null)} className="flex-1 py-3 rounded-xl bg-stone-100 text-stone-500 font-bold">取消</button>
                    <button onClick={handleRatesSubmit} className="flex-1 bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg">儲存設定</button>
                </div>
            </div>
        </div>
    );
};