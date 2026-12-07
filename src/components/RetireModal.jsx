import { useState, useMemo } from 'react';
import { Icon } from './Icon';
import { safeNum, calculateRetirementPlan, resolveCurrentAge } from '../utils';

export const RetireModal = ({
    retireForm, setRetireForm,
    stats, spendingProfile,
    saveData, setModal
}) => {
    const [showCatBuilder, setShowCatBuilder] = useState(false);
    const catList = useMemo(() => spendingProfile?.categoryMonthlyAvgs || [], [spendingProfile?.categoryMonthlyAvgs]);
    const [excludedCats, setExcludedCats] = useState(() => new Set());

    const livePlan = useMemo(() => {
        return calculateRetirementPlan({
            retirement: retireForm,
            totalAsset: stats?.totalAsset || 0,
            investAsset: stats?.investMarketValueTwd || 0,
            liquidAssets: stats?.liquidAssetsTwd || 0,
            avgMonthlySavings: spendingProfile?.avgMonthlySavings || 0,
            actualAvgMonthlyExpense: spendingProfile?.actualAvgMonthlyExpense || 0
        });
    }, [retireForm, stats, spendingProfile]);

    const selectedCatTotal = useMemo(() => {
        return catList.reduce((sum, c) => (excludedCats.has(c.name) ? sum : sum + c.monthlyAvg), 0);
    }, [catList, excludedCats]);

    const toggleCat = (name) => {
        setExcludedCats(prev => {
            const next = new Set(prev);
            if (next.has(name)) next.delete(name);
            else next.add(name);
            return next;
        });
    };

    const actualExpRounded = Math.round(spendingProfile?.actualAvgMonthlyExpense || 0);
    const hasBirthDate = /^\d{4}-\d{2}$/.test(String(retireForm?.birthYearMonth || '').trim());

    const handleSave = () => {
        const autoAge = resolveCurrentAge(retireForm);
        saveData('settings', {
            birthYearMonth: String(retireForm.birthYearMonth || '').trim(),
            currentAge: Math.floor(autoAge),
            retireAge: parseFloat(retireForm.retireAge) || 60,
            monthlyExpense: parseFloat(retireForm.monthlyExpense) || 30000,
            otherMonthlyIncome: Math.max(0, parseFloat(retireForm.otherMonthlyIncome) || 0),
            inflation: retireForm.inflation === '' || retireForm.inflation === undefined ? 2 : parseFloat(retireForm.inflation),
            expectedReturn: retireForm.expectedReturn === '' || retireForm.expectedReturn === undefined ? 6 : parseFloat(retireForm.expectedReturn),
            cashReturn: retireForm.cashReturn === '' || retireForm.cashReturn === undefined ? 1.5 : parseFloat(retireForm.cashReturn),
            safeWithdrawalRate: retireForm.safeWithdrawalRate === '' || retireForm.safeWithdrawalRate === undefined ? 4 : parseFloat(retireForm.safeWithdrawalRate)
        }, 'retirement');
        setModal(null);
    };

    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-end sm:items-center justify-center p-3 sm:p-4">
            <div className="bg-white w-full max-w-md rounded-t-2xl sm:rounded-2xl max-h-[92vh] flex flex-col">
                <div className="p-5 pb-3 border-b border-stone-100 flex items-center justify-between">
                    <h3 className="font-bold text-xl text-stone-800">退休計畫與試算</h3>
                    <button type="button" onClick={() => setModal(null)} className="text-stone-400 hover:text-stone-600 p-1">
                        <Icon name="x" size={20}/>
                    </button>
                </div>

                <div className="p-5 overflow-y-auto min-h-0 space-y-4 no-scrollbar">
                    {/* 即時 What-If 試算預覽卡 */}
                    <div className="bg-stone-800 text-white rounded-xl p-4 space-y-3 shadow-md">
                        <div className="flex items-baseline justify-between gap-2">
                            <div>
                                <p className="text-xs text-stone-300 font-bold">預估退休目標（含通膨）</p>
                                <p className="text-2xl font-black tabular-nums text-amber-300 mt-0.5">
                                    ${safeNum(Math.round(livePlan.target / 10000))} 萬
                                </p>
                            </div>
                            <div className="text-right tabular-nums">
                                <p className="text-xs text-stone-300 font-bold">目前進度</p>
                                <p className="text-xl font-black text-white mt-0.5">{livePlan.pct.toFixed(1)}%</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10 text-xs tabular-nums">
                            <div className="bg-white/10 rounded-lg p-2.5">
                                <p className="text-stone-300 text-xs">預估達標年齡</p>
                                <p className="font-black text-sm text-emerald-300 mt-1">
                                    {livePlan.sim.status === 'achieved'
                                        ? '🎉 已達標！'
                                        : livePlan.estRetireAge !== null
                                            ? `${livePlan.estRetireAge} 歲（約 ${livePlan.sim.years} 年）`
                                            : '需提高儲蓄力'}
                                </p>
                            </div>
                            <div className="bg-white/10 rounded-lg p-2.5">
                                <p className="text-stone-300 text-xs">Coast FIRE 門檻</p>
                                <p className="font-black text-sm text-sky-300 mt-1">
                                    ${safeNum(Math.round(livePlan.coastFireTarget / 10000))} 萬
                                    {livePlan.isCoastAchieved && ' ✓'}
                                </p>
                            </div>
                        </div>

                        {livePlan.yearsSavedWith5k !== null && livePlan.yearsSavedWith5k > 0 && (
                            <p className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/20 px-3 py-2 rounded-lg font-bold leading-relaxed">
                                💡 What-If：若每月再多存投 $5,000，可再提早 {livePlan.yearsSavedWith5k} 年退休！
                            </p>
                        )}
                    </div>

                    {/* 出生年月（自動計算年齡）+ 預計退休年齡 */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">出生年月（自動算年齡）</label>
                            <input
                                type="month"
                                className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold text-stone-700"
                                value={retireForm.birthYearMonth || ''}
                                onChange={e => setRetireForm({ ...retireForm, birthYearMonth: e.target.value })}
                            />
                            <p className="text-[10px] text-stone-400 mt-1 ml-1 font-bold tabular-nums">
                                {hasBirthDate ? `自動計算：${livePlan.resolvedAge} 歲` : `未填則沿用 ${livePlan.resolvedAge} 歲`}
                            </p>
                        </div>
                        <div>
                            <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">預計退休年齡</label>
                            <input
                                type="number"
                                className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold tabular-nums text-stone-700"
                                value={retireForm.retireAge ?? 60}
                                onChange={e => setRetireForm({ ...retireForm, retireAge: e.target.value })}
                            />
                            <p className="text-[10px] text-stone-400 mt-1 ml-1 font-bold tabular-nums">
                                距離目標還有 {livePlan.years} 年
                            </p>
                        </div>
                    </div>

                    {!hasBirthDate && (
                        <div>
                            <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">或直接輸入目前年齡</label>
                            <input
                                type="number"
                                className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold tabular-nums"
                                value={retireForm.currentAge ?? 30}
                                onChange={e => setRetireForm({ ...retireForm, currentAge: e.target.value })}
                            />
                        </div>
                    )}

                    {/* 退休後預估月花費 + 帳本真實花費校準 */}
                    <div className="space-y-2">
                        <label className="text-xs text-stone-500 font-bold ml-1 block">退休後預估月花費 (今日幣值 TWD)</label>
                        <input
                            type="number"
                            className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg font-black text-lg tabular-nums text-stone-800"
                            value={retireForm.monthlyExpense ?? 30000}
                            onChange={e => setRetireForm({ ...retireForm, monthlyExpense: e.target.value })}
                        />

                        {actualExpRounded > 0 && (
                            <div className="p-2.5 bg-rose-50/70 border border-rose-100 rounded-xl space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="text-stone-600 font-bold tabular-nums">
                                        近 {spendingProfile.sampleMonthsCount} 月實際月均消費：<b className="text-rose-600">${safeNum(actualExpRounded)}</b>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setRetireForm({ ...retireForm, monthlyExpense: actualExpRounded })}
                                        className="text-[11px] font-bold bg-white text-rose-600 border border-rose-200 px-2 py-1 rounded-lg hover:bg-rose-50 shrink-0"
                                    >
                                        帶入實際花費
                                    </button>
                                </div>

                                {catList.length > 0 && (
                                    <div>
                                        <button
                                            type="button"
                                            onClick={() => setShowCatBuilder(prev => !prev)}
                                            className="text-[11px] font-bold text-stone-500 hover:text-stone-700 flex items-center gap-1"
                                        >
                                            <Icon name={showCatBuilder ? 'chevron-up' : 'chevron-down'} size={13}/>
                                            {showCatBuilder ? '收起類別勾選' : '依帳本類別勾選「退休後保留開銷」'}
                                        </button>

                                        {showCatBuilder && (
                                            <div className="mt-2 pt-2 border-t border-rose-200/60 space-y-2">
                                                <div className="flex flex-wrap gap-1.5">
                                                    {catList.map(c => {
                                                        const active = !excludedCats.has(c.name);
                                                        return (
                                                            <button
                                                                key={c.name}
                                                                type="button"
                                                                onClick={() => toggleCat(c.name)}
                                                                className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors tabular-nums ${active ? 'bg-stone-800 text-white border-stone-800' : 'bg-white text-stone-400 border-stone-200 line-through'}`}
                                                            >
                                                                {c.name} ${safeNum(c.monthlyAvg)}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                                <div className="flex items-center justify-between text-xs pt-1">
                                                    <span className="font-bold text-stone-600 tabular-nums">
                                                        已勾選合計：<b className="text-stone-800">${safeNum(selectedCatTotal)}</b> / 月
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setRetireForm({ ...retireForm, monthlyExpense: selectedCatTotal })}
                                                        className="text-[11px] font-bold bg-rose-500 text-white px-2.5 py-1 rounded-lg hover:bg-rose-600"
                                                    >
                                                        套用勾選總額
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* 退休後其他月收入（勞保/勞退/房租） */}
                    <div>
                        <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">退休後預估其他月入（選填：勞保／勞退／房租）</label>
                        <input
                            type="number"
                            min="0"
                            placeholder="例如 20000（將從月花費缺口扣除）"
                            className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold tabular-nums text-stone-700"
                            value={retireForm.otherMonthlyIncome ?? ''}
                            onChange={e => setRetireForm({ ...retireForm, otherMonthlyIncome: e.target.value })}
                        />
                        {livePlan.otherMonthlyIncome > 0 && (
                            <p className="text-[10px] text-emerald-600 font-bold mt-1 ml-1 tabular-nums">
                                扣抵後需由資產提領：${safeNum(livePlan.netMonthlyNeedToday)} / 月（今日幣值）
                            </p>
                        )}
                    </div>

                    {/* 安全提領率 SWR + 通膨率 + 投資報酬率 + 現金利率 */}
                    <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-3">
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs text-stone-500 font-bold">安全提領率 SWR (%)</label>
                                <div className="flex gap-1">
                                    {[3.5, 4, 4.5].map(v => (
                                        <button
                                            key={v}
                                            type="button"
                                            onClick={() => setRetireForm({ ...retireForm, safeWithdrawalRate: v })}
                                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${parseFloat(retireForm.safeWithdrawalRate ?? 4) === v ? 'bg-stone-800 text-white border-stone-800' : 'bg-white text-stone-500 border-stone-200'}`}
                                        >
                                            {v}%
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <input
                                type="number"
                                step="0.1"
                                min="1"
                                max="10"
                                className="w-full p-2 bg-white border border-stone-200 rounded-lg text-sm font-bold tabular-nums"
                                value={retireForm.safeWithdrawalRate ?? 4}
                                onChange={e => setRetireForm({ ...retireForm, safeWithdrawalRate: e.target.value })}
                            />
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                            <div>
                                <label className="text-[10px] text-stone-500 font-bold block mb-1">年通膨 (%)</label>
                                <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    max="15"
                                    className="w-full p-2 bg-white border border-stone-200 rounded-lg text-sm font-bold tabular-nums"
                                    value={retireForm.inflation ?? 2}
                                    onChange={e => setRetireForm({ ...retireForm, inflation: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="text-[10px] text-stone-500 font-bold block mb-1">投資年化 (%)</label>
                                <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max="20"
                                    className="w-full p-2 bg-white border border-stone-200 rounded-lg text-sm font-bold tabular-nums"
                                    value={retireForm.expectedReturn ?? 6}
                                    onChange={e => setRetireForm({ ...retireForm, expectedReturn: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="text-[10px] text-stone-500 font-bold block mb-1">現金利率 (%)</label>
                                <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    max="10"
                                    className="w-full p-2 bg-white border border-stone-200 rounded-lg text-sm font-bold tabular-nums"
                                    value={retireForm.cashReturn ?? 1.5}
                                    onChange={e => setRetireForm({ ...retireForm, cashReturn: e.target.value })}
                                />
                            </div>
                        </div>
                        <p className="text-[10px] text-stone-400 font-medium">
                            目前資產加權預期報酬率 ≈ <b className="text-stone-600">{livePlan.effectiveReturn}%</b>（投資佔比 {Math.round(livePlan.investRatio * 100)}%）
                        </p>
                    </div>
                </div>

                <div className="p-4 border-t border-stone-100 flex gap-2">
                    <button type="button" onClick={() => setModal(null)} className="flex-1 py-3 rounded-xl bg-stone-100 text-stone-500 font-bold">取消</button>
                    <button type="button" onClick={handleSave} className="flex-1 bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg">儲存計畫</button>
                </div>
            </div>
        </div>
    );
};
