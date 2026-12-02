import { useState } from 'react';
import { Icon } from './Icon';
import { safeNum, getLocalMonth } from '../utils';

export const AssetSnapshotModal = ({
    assetTrendData,
    assetSnapshots,
    handleSaveAssetSnapshot,
    handleDeleteAssetSnapshot,
    setModal
}) => {
    const currentMonth = getLocalMonth();
    const [editMonth, setEditMonth] = useState('');
    const [editTotal, setEditTotal] = useState('');
    const [editInvest, setEditInvest] = useState('');
    const [saving, setSaving] = useState(false);

    const handlePickRow = (item) => {
        if (item.month === currentMonth) return;
        setEditMonth(item.month);
        setEditTotal(String(Math.round(item.totalAsset || 0)));
        setEditInvest(item.investValue !== null && item.investValue !== undefined ? String(Math.round(item.investValue)) : '');
    };

    const handleSubmit = async () => {
        if (!editMonth) { alert('請選擇月份'); return; }
        if (editMonth === currentMonth) { alert('本月快照由系統自動即時同步，無需手動修改'); return; }
        const totalNum = parseFloat(editTotal);
        if (!Number.isFinite(totalNum)) { alert('請輸入有效的總資產金額'); return; }
        const investNum = editInvest !== '' && Number.isFinite(parseFloat(editInvest)) ? parseFloat(editInvest) : null;
        setSaving(true);
        try {
            await handleSaveAssetSnapshot(editMonth, totalNum, investNum);
            setEditMonth('');
            setEditTotal('');
            setEditInvest('');
        } finally {
            setSaving(false);
        }
    };

    const rows = [...(assetTrendData || [])].reverse();

    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white w-full max-w-md p-5 rounded-2xl max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between mb-1">
                    <h3 className="font-bold text-xl text-stone-800">每月資產快照</h3>
                    <button onClick={() => setModal(null)} className="text-stone-400 hover:text-stone-600 p-1">
                        <Icon name="x" size={20}/>
                    </button>
                </div>
                <p className="text-xs text-stone-400 mb-4">
                    本月自動即時保存；過去月份若因股市波動與帳務推估有落差，可點擊下方任一月份補錄精準月底總資產。
                </p>

                {/* 補錄 / 編輯表單 */}
                <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2.5 mb-4">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-600">
                            {editMonth ? `編輯 ${editMonth.replace('-', '年')}月 快照` : '補錄過去月份快照'}
                        </span>
                        {editMonth && (
                            <button
                                type="button"
                                onClick={() => { setEditMonth(''); setEditTotal(''); setEditInvest(''); }}
                                className="text-[11px] text-stone-400 hover:text-stone-600 font-bold"
                            >
                                清除
                            </button>
                        )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <div>
                            <label className="text-[10px] font-bold text-stone-400 block mb-1">月份</label>
                            <input
                                type="month"
                                value={editMonth}
                                onChange={e => setEditMonth(e.target.value)}
                                className="w-full p-2 bg-white border border-stone-200 rounded-lg text-sm font-bold text-stone-700"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold text-stone-400 block mb-1">月底總資產 (TWD)</label>
                            <input
                                type="number"
                                step="any"
                                placeholder="例如 4200000"
                                value={editTotal}
                                onChange={e => setEditTotal(e.target.value)}
                                className="w-full p-2 bg-white border border-stone-200 rounded-lg text-sm font-bold tabular-nums text-stone-800"
                            />
                        </div>
                    </div>
                    <div className="flex gap-2 items-end">
                        <div className="flex-1">
                            <label className="text-[10px] font-bold text-stone-400 block mb-1">其中投資總市值 (選填)</label>
                            <input
                                type="number"
                                step="any"
                                placeholder="選填"
                                value={editInvest}
                                onChange={e => setEditInvest(e.target.value)}
                                className="w-full p-2 bg-white border border-stone-200 rounded-lg text-sm tabular-nums text-stone-700"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={saving}
                            className="px-4 py-2 bg-rose-500 hover:bg-rose-600 text-white rounded-lg text-sm font-bold shadow-sm disabled:opacity-60 shrink-0"
                        >
                            {saving ? '儲存中...' : '儲存快照'}
                        </button>
                    </div>
                </div>

                {/* 近 12 個月快照清單 */}
                <div className="flex-1 overflow-y-auto min-h-0 space-y-2 no-scrollbar">
                    {rows.map(item => {
                        const isLive = item.month === currentMonth;
                        const hasSaved = !isLive && !!assetSnapshots?.[item.month];
                        return (
                            <div
                                key={item.month}
                                onClick={() => handlePickRow(item)}
                                className={`p-3 rounded-xl border flex items-center justify-between transition-colors ${isLive ? 'bg-rose-50/40 border-rose-200' : editMonth === item.month ? 'bg-amber-50 border-amber-300 cursor-pointer' : 'bg-white border-stone-100 hover:bg-stone-50 cursor-pointer'}`}
                            >
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold text-sm text-stone-800 tabular-nums">{item.month.replace('-', '年')}月</span>
                                        {isLive ? (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-600 font-bold">即時同步</span>
                                        ) : hasSaved ? (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 font-bold border border-emerald-100">已存快照</span>
                                        ) : (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-400 font-bold">帳務推估</span>
                                        )}
                                    </div>
                                    <div className="text-xs text-stone-500 font-bold tabular-nums mt-0.5">
                                        總資產 ${safeNum(item.totalAsset)}
                                    </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {!isLive && (
                                        <span className="text-[11px] font-bold text-stone-400">{hasSaved ? '修改' : '補錄'}</span>
                                    )}
                                    {hasSaved && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (window.confirm(`確定要刪除 ${item.month} 的手動快照，改回系統推估嗎？`)) {
                                                    handleDeleteAssetSnapshot(item.month);
                                                }
                                            }}
                                            className="p-1 text-stone-300 hover:text-rose-500"
                                            title="還原為系統推估"
                                        >
                                            <Icon name="rotate-ccw" size={14}/>
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>

                <button onClick={() => setModal(null)} className="w-full mt-4 py-2.5 bg-stone-100 text-stone-600 rounded-xl font-bold text-sm">
                    完成
                </button>
            </div>
        </div>
    );
};
