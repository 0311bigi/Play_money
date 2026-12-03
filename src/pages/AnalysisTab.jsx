import React, { useState } from 'react';
import { Icon } from '../components/Icon';
import { maskAmt } from '../utils';
import { getBaseAmt } from '../hooks/useLedgerStats';

export const AnalysisTab = ({
    currentLedgerMonth, setCurrentLedgerMonth, changeMonthStep,
    analysisMode, setAnalysisMode,
    analysisType, setAnalysisType,
    analysisData, trendData, assetTrendData = [],
    expandedCategory, setExpandedCategory,
    expandedSubCategory, setExpandedSubCategory,
    openTxModal, accounts, exchangeRates,
    setModal,
    isPrivacyMode
}) => {
    const [selectedTrendIdx, setSelectedTrendIdx] = useState(5);
    const [trendView, setTrendView] = useState('asset'); // 'asset' | 'savings' | 'inout'
    const [assetRange, setAssetRange] = useState(6); // 6 | 12
    const [showInvestLine, setShowInvestLine] = useState(false);
    const [selectedAssetIdx, setSelectedAssetIdx] = useState(null);
    const fmt = (val) => maskAmt(val, isPrivacyMode);

    const visibleAssetData = assetTrendData.slice(-assetRange);
    const activeAssetIdx = (selectedAssetIdx !== null && selectedAssetIdx < visibleAssetData.length)
        ? selectedAssetIdx
        : Math.max(0, visibleAssetData.length - 1);
    const selectedAssetPoint = visibleAssetData[activeAssetIdx] || null;
    const firstAssetPoint = visibleAssetData[0] || null;
    const lastAssetPoint = visibleAssetData[visibleAssetData.length - 1] || null;
    const rangeAssetDelta = (firstAssetPoint && lastAssetPoint) ? (lastAssetPoint.totalAsset - firstAssetPoint.totalAsset) : 0;
    const rangeAssetDeltaPct = (firstAssetPoint && firstAssetPoint.totalAsset > 0) ? (rangeAssetDelta / firstAssetPoint.totalAsset) * 100 : null;

    const summary = analysisData.summary || {
        income: 0, expense: 0, savings: 0, savingRate: null,
        prevSavings: 0, savingsDiff: 0, hasPrevData: false,
        investNet: 0, totalAsset: 0, investUnrealized: 0
    };
    const periodLabel = analysisMode === 'year' ? '本年' : '本月';
    const prevLabel = analysisMode === 'year' ? '去年' : '上月';

    const activeIdx = Math.min(selectedTrendIdx, Math.max(0, trendData.length - 1));
    const selectedTrend = trendData[activeIdx] || { month: '', label: '', income: 0, expense: 0 };
    const selectedNet = selectedTrend.income - selectedTrend.expense;
    const selectedSavingRate = selectedTrend.income > 0 ? Math.round((selectedNet / selectedTrend.income) * 100) : null;

    const sixMonthTotalSavings = trendData.reduce((s, d) => s + (d.income - d.expense), 0);
    const sixMonthAvgSavings = trendData.length > 0 ? sixMonthTotalSavings / trendData.length : 0;

    return (
        <div className="animate-in space-y-4">
            <h2 className="text-xl font-bold text-stone-800 px-1">收支與儲蓄分析</h2>

            {/* 月/年切換 */}
            <div className="bg-white rounded-xl p-3 shadow-sm border border-stone-100 space-y-2.5">
                <div className="flex justify-between items-center bg-stone-50 rounded-lg p-1">
                    <button onClick={()=>changeMonthStep(analysisMode === 'year' ? -12 : -1)} className="p-2 text-stone-400"><Icon name="chevron-left"/></button>
                    <div className="relative">
                        <span className="font-bold text-stone-700">{analysisMode === 'year' ? `${currentLedgerMonth.split('-')[0]}年` : `${currentLedgerMonth.replace('-','年 ')}月`}</span>
                        <input type="month" className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" value={currentLedgerMonth} onChange={e=>setCurrentLedgerMonth(e.target.value)} />
                    </div>
                    <button onClick={()=>changeMonthStep(analysisMode === 'year' ? 12 : 1)} className="p-2 text-stone-400"><Icon name="chevron-right"/></button>
                </div>
                <div className="flex bg-stone-100 p-1 rounded-lg">
                    <button onClick={()=>setAnalysisMode('month')} className={`flex-1 py-1.5 text-sm font-bold rounded-md transition-colors ${analysisMode==='month'?'bg-white text-stone-800 shadow':'text-stone-400'}`}>月報表</button>
                    <button onClick={()=>setAnalysisMode('year')} className={`flex-1 py-1.5 text-sm font-bold rounded-md transition-colors ${analysisMode==='year'?'bg-white text-stone-800 shadow':'text-stone-400'}`}>年報表</button>
                </div>
            </div>

            {/* 核心儲蓄與資產成長摘要卡 */}
            <div className={`rounded-2xl p-5 text-white shadow-lg relative overflow-hidden ${summary.savings >= 0 ? 'bg-gradient-to-br from-stone-800 via-stone-800 to-emerald-950' : 'bg-gradient-to-br from-stone-800 via-stone-800 to-rose-950'}`}>
                <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-white/70">{periodLabel}淨儲蓄（實際存下）</span>
                    {summary.savingRate !== null && (
                        <span className={`text-xs font-black px-2.5 py-0.5 rounded-full tabular-nums ${summary.savingRate >= 30 ? 'bg-emerald-500/25 text-emerald-300' : summary.savingRate >= 0 ? 'bg-amber-500/25 text-amber-300' : 'bg-rose-500/25 text-rose-300'}`}>
                            儲蓄率 {summary.savingRate.toFixed(1)}%
                        </span>
                    )}
                </div>

                <div className="flex items-baseline gap-2.5 flex-wrap">
                    <h2 className={`text-3xl sm:text-4xl font-black tabular-nums ${summary.savings >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {isPrivacyMode ? '$****' : `${summary.savings >= 0 ? '+' : '-'}$${fmt(Math.abs(summary.savings))}`}
                    </h2>
                    {summary.hasPrevData && (
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-md tabular-nums ${summary.savingsDiff >= 0 ? 'bg-emerald-500/20 text-emerald-200' : 'bg-rose-500/20 text-rose-200'}`}>
                            較{prevLabel} {isPrivacyMode ? '****' : `${summary.savingsDiff >= 0 ? '+' : '-'}$${fmt(Math.abs(summary.savingsDiff))}`}
                        </span>
                    )}
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4">
                    <div className="bg-white/10 rounded-xl p-2.5">
                        <p className="text-[10px] text-white/60 font-bold">{periodLabel}收入</p>
                        <p className="text-sm font-black text-emerald-300 tabular-nums mt-0.5">+${fmt(summary.income)}</p>
                    </div>
                    <div className="bg-white/10 rounded-xl p-2.5">
                        <p className="text-[10px] text-white/60 font-bold">{periodLabel}支出</p>
                        <p className="text-sm font-black text-rose-300 tabular-nums mt-0.5">-${fmt(summary.expense)}</p>
                    </div>
                    <div className="bg-white/10 rounded-xl p-2.5">
                        <p className="text-[10px] text-white/60 font-bold">{periodLabel}淨投資</p>
                        <p className="text-sm font-black text-indigo-300 tabular-nums mt-0.5">
                            {isPrivacyMode ? '$****' : `${summary.investNet >= 0 ? '+' : '-'}$${fmt(Math.abs(summary.investNet))}`}
                        </p>
                    </div>
                </div>

                <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-white/70 font-bold tabular-nums">
                        目前總資產 <b className="text-white">${fmt(summary.totalAsset)}</b>
                    </span>
                    <span className={`font-bold tabular-nums ${summary.investUnrealized >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        投資市值損益 {isPrivacyMode ? '$****' : `${summary.investUnrealized >= 0 ? '+' : '-'}$${fmt(Math.abs(summary.investUnrealized))}`}
                    </span>
                </div>
            </div>

            {/* 整合式趨勢分析卡（總資產曲線 | 每月淨存 | 收支對比） */}
            <div className="bg-white rounded-xl p-5 shadow-sm border border-stone-100 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="font-bold text-stone-700 text-sm flex items-center gap-1.5">
                        <Icon name={trendView === 'asset' ? 'trending-up' : 'bar-chart-2'} size={16} className={trendView === 'asset' ? 'text-rose-500' : 'text-stone-400'}/>
                        趨勢分析
                    </h3>
                    <div className="flex bg-stone-100 p-0.5 rounded-lg text-[11px] font-bold">
                        <button
                            type="button"
                            onClick={() => setTrendView('asset')}
                            className={`px-2.5 py-1 rounded-md transition-colors ${trendView === 'asset' ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-400'}`}
                        >
                            總資產
                        </button>
                        <button
                            type="button"
                            onClick={() => setTrendView('savings')}
                            className={`px-2.5 py-1 rounded-md transition-colors ${trendView === 'savings' ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-400'}`}
                        >
                            每月淨存
                        </button>
                        <button
                            type="button"
                            onClick={() => setTrendView('inout')}
                            className={`px-2.5 py-1 rounded-md transition-colors ${trendView === 'inout' ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-400'}`}
                        >
                            收支對比
                        </button>
                    </div>
                </div>

                {trendView === 'asset' ? (
                    visibleAssetData.length > 0 && selectedAssetPoint ? (() => {
                        const hasInvestSeries = visibleAssetData.some(d => d.investValue !== null && d.investValue !== undefined && d.investValue > 0);
                        const selectedInvestVal = (selectedAssetPoint.investValue !== null && selectedAssetPoint.investValue !== undefined)
                            ? selectedAssetPoint.investValue
                            : null;
                        const selectedInvestPct = (selectedInvestVal !== null && selectedAssetPoint.totalAsset > 0)
                            ? Math.max(0, Math.min(100, (selectedInvestVal / selectedAssetPoint.totalAsset) * 100))
                            : null;

                        return (
                        <React.Fragment>
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5">
                                    <div className="flex bg-stone-100 p-0.5 rounded-lg text-[10px] font-bold">
                                        <button
                                            type="button"
                                            onClick={() => { setAssetRange(6); setSelectedAssetIdx(null); }}
                                            className={`px-2.5 py-1 rounded-md transition-colors ${assetRange === 6 ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-400'}`}
                                        >
                                            近 6 月
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => { setAssetRange(12); setSelectedAssetIdx(null); }}
                                            className={`px-2.5 py-1 rounded-md transition-colors ${assetRange === 12 ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-400'}`}
                                        >
                                            近 12 月
                                        </button>
                                    </div>
                                    {hasInvestSeries && (
                                        <button
                                            type="button"
                                            onClick={() => setShowInvestLine(prev => !prev)}
                                            className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition-colors ${showInvestLine ? 'bg-indigo-50 text-indigo-600 border-indigo-200' : 'bg-white text-stone-400 border-stone-200 hover:text-stone-600'}`}
                                        >
                                            {showInvestLine ? '● 投資市值線' : '○ 投資市值線'}
                                        </button>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setModal('assetSnapshot')}
                                    className="text-[11px] font-bold text-rose-500 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg transition-colors"
                                >
                                    編輯快照
                                </button>
                            </div>

                            {/* 選中月份資產明細與成長拆解 */}
                            <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-100 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold text-stone-500 tabular-nums">
                                            {selectedAssetPoint.month.replace('-', '年')}月 總資產
                                        </span>
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${selectedAssetPoint.source === 'live' ? 'bg-rose-100 text-rose-600' : selectedAssetPoint.source === 'estimated' ? 'bg-stone-200/70 text-stone-500' : 'bg-emerald-100 text-emerald-700'}`}>
                                            {selectedAssetPoint.source === 'live' ? '即時' : selectedAssetPoint.source === 'estimated' ? '推估' : '快照'}
                                        </span>
                                    </div>
                                    <span className={`text-xs font-black tabular-nums ${selectedAssetPoint.delta >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                                        單月 {isPrivacyMode ? '****' : `${selectedAssetPoint.delta >= 0 ? '+' : '-'}$${fmt(Math.abs(selectedAssetPoint.delta))}`}
                                        {selectedAssetPoint.deltaPct !== null ? ` (${selectedAssetPoint.deltaPct >= 0 ? '+' : ''}${selectedAssetPoint.deltaPct.toFixed(1)}%)` : ''}
                                    </span>
                                </div>
                                <div className="text-2xl font-black text-stone-800 tabular-nums">
                                    ${fmt(selectedAssetPoint.totalAsset)}
                                </div>
                                {selectedInvestVal !== null && (
                                    <div className="flex items-center justify-between text-[11px] font-bold tabular-nums text-indigo-600 bg-indigo-50/70 border border-indigo-100/80 px-2.5 py-1.5 rounded-lg">
                                        <span>其中投資總市值</span>
                                        <span>
                                            ${fmt(selectedInvestVal)}
                                            {selectedInvestPct !== null ? ` (${selectedInvestPct.toFixed(1)}%)` : ''}
                                        </span>
                                    </div>
                                )}
                                <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-stone-200/60 text-[11px] font-bold tabular-nums">
                                    <div className="flex justify-between">
                                        <span className="text-stone-400">當月淨存</span>
                                        <span className={selectedAssetPoint.savings >= 0 ? 'text-emerald-600' : 'text-rose-500'}>
                                            {isPrivacyMode ? '$****' : `${selectedAssetPoint.savings >= 0 ? '+' : '-'}$${fmt(Math.abs(selectedAssetPoint.savings))}`}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-stone-400">投資／其他</span>
                                        <span className={selectedAssetPoint.investOrOtherDelta >= 0 ? 'text-indigo-600' : 'text-rose-500'}>
                                            {isPrivacyMode ? '$****' : `${selectedAssetPoint.investOrOtherDelta >= 0 ? '+' : '-'}$${fmt(Math.abs(selectedAssetPoint.investOrOtherDelta))}`}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* SVG 折線面積圖（點擊節點切換檢視月份，可選疊加投資總市值線） */}
                            {(() => {
                                const vals = visibleAssetData.map(d => d.totalAsset);
                                const investVals = showInvestLine
                                    ? visibleAssetData.map(d => d.investValue).filter(v => v !== null && v !== undefined && Number.isFinite(v))
                                    : [];
                                const allVals = [...vals, ...investVals];
                                const minVal = Math.min(...allVals);
                                const maxVal = Math.max(...allVals);
                                const span = Math.max(1, maxVal - minVal);
                                const padMin = minVal - span * 0.15;
                                const padMax = maxVal + span * 0.15;
                                const padSpan = Math.max(1, padMax - padMin);
                                const W = 320;
                                const H = 110;
                                const padX = 16;
                                const padTop = 14;
                                const padBottom = 14;
                                const usableW = W - padX * 2;
                                const usableH = H - padTop - padBottom;

                                const pts = visibleAssetData.map((d, i) => {
                                    const x = visibleAssetData.length === 1
                                        ? W / 2
                                        : padX + (i / (visibleAssetData.length - 1)) * usableW;
                                    const y = padTop + (1 - (d.totalAsset - padMin) / padSpan) * usableH;
                                    const hasInv = d.investValue !== null && d.investValue !== undefined && Number.isFinite(d.investValue);
                                    const yInv = hasInv ? padTop + (1 - (d.investValue - padMin) / padSpan) * usableH : null;
                                    return { x, y, yInv, data: d, idx: i };
                                });

                                const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                                const areaPath = pts.length > 1
                                    ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${H} L ${pts[0].x.toFixed(1)} ${H} Z`
                                    : '';
                                const invPts = showInvestLine ? pts.filter(p => p.yInv !== null) : [];
                                const invLinePath = invPts.length > 1
                                    ? invPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yInv.toFixed(1)}`).join(' ')
                                    : '';
                                const isGrowing = rangeAssetDelta >= 0;
                                const strokeColor = isGrowing ? '#10b981' : '#f43f5e';
                                const fillId = isGrowing ? 'assetGradUp' : 'assetGradDown';

                                return (
                                    <div>
                                        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32 overflow-visible">
                                            <defs>
                                                <linearGradient id="assetGradUp" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.28"/>
                                                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.02"/>
                                                </linearGradient>
                                                <linearGradient id="assetGradDown" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.25"/>
                                                    <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.02"/>
                                                </linearGradient>
                                            </defs>
                                            {areaPath && <path d={areaPath} fill={`url(#${fillId})`}/>}
                                            {pts.length > 1 && (
                                                <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                                            )}
                                            {invLinePath && (
                                                <path d={invLinePath} fill="none" stroke="#6366f1" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" strokeLinejoin="round"/>
                                            )}
                                            {invPts.map(p => (
                                                <circle
                                                    key={`inv-${p.data.month}`}
                                                    cx={p.x}
                                                    cy={p.yInv}
                                                    r={p.idx === activeAssetIdx ? '3.5' : '2.2'}
                                                    fill="#6366f1"
                                                />
                                            ))}
                                            {pts.map(p => {
                                                const isSel = p.idx === activeAssetIdx;
                                                return (
                                                    <g key={p.data.month} onClick={() => setSelectedAssetIdx(p.idx)} style={{ cursor: 'pointer' }}>
                                                        <circle cx={p.x} cy={p.y} r="14" fill="transparent"/>
                                                        {isSel && (
                                                            <circle cx={p.x} cy={p.y} r="7" fill={strokeColor} fillOpacity="0.2"/>
                                                        )}
                                                        <circle
                                                            cx={p.x}
                                                            cy={p.y}
                                                            r={isSel ? '4.5' : '3'}
                                                            fill={p.data.source === 'estimated' && !isSel ? '#ffffff' : strokeColor}
                                                            stroke={strokeColor}
                                                            strokeWidth="2"
                                                        />
                                                    </g>
                                                );
                                            })}
                                        </svg>
                                        <div className="flex justify-between px-1 mt-1">
                                            {visibleAssetData.map((d, i) => {
                                                const isSel = i === activeAssetIdx;
                                                const showLabel = assetRange === 6 || i === 0 || i === visibleAssetData.length - 1 || i % 2 === 1 || isSel;
                                                return (
                                                    <button
                                                        key={d.month}
                                                        type="button"
                                                        onClick={() => setSelectedAssetIdx(i)}
                                                        className={`text-[10px] font-bold flex-1 text-center py-0.5 rounded transition-colors ${isSel ? 'text-stone-800 bg-stone-100' : 'text-stone-400'}`}
                                                    >
                                                        {showLabel ? d.label : '·'}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })()}

                            <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-stone-500 tabular-nums">
                                <span>
                                    近 {assetRange} 個月成長：
                                    <b className={rangeAssetDelta >= 0 ? 'text-emerald-600' : 'text-rose-500'}>
                                        {isPrivacyMode ? '$****' : `${rangeAssetDelta >= 0 ? '+' : '-'}$${fmt(Math.abs(rangeAssetDelta))}`}
                                        {rangeAssetDeltaPct !== null ? ` (${rangeAssetDeltaPct >= 0 ? '+' : ''}${rangeAssetDeltaPct.toFixed(1)}%)` : ''}
                                    </b>
                                </span>
                                <span className="text-[10px] text-stone-400">
                                    {showInvestLine ? '虛線=投資市值' : '實心點=已存快照'}
                                </span>
                            </div>
                        </React.Fragment>
                        );
                    })() : (
                        <div className="text-center py-8 text-xs text-stone-400">尚無資產資料</div>
                    )
                ) : (
                    <React.Fragment>
                        {/* 選中月份收支明細列 */}
                        <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-stone-50 border border-stone-100 text-center">
                            <div>
                                <p className="text-[10px] text-stone-400 font-bold">{selectedTrend.month ? selectedTrend.month.replace('-', '/') : ''} 收入</p>
                                <p className="text-sm font-black text-emerald-600 tabular-nums mt-0.5">+${fmt(selectedTrend.income)}</p>
                            </div>
                            <div>
                                <p className="text-[10px] text-stone-400 font-bold">支出</p>
                                <p className="text-sm font-black text-rose-500 tabular-nums mt-0.5">-${fmt(selectedTrend.expense)}</p>
                            </div>
                            <div>
                                <p className="text-[10px] text-stone-400 font-bold">
                                    淨存{selectedSavingRate !== null ? ` (${selectedSavingRate}%)` : ''}
                                </p>
                                <p className={`text-sm font-black tabular-nums mt-0.5 ${selectedNet >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                    {isPrivacyMode ? '$****' : `${selectedNet < 0 ? '-' : '+'}$${fmt(Math.abs(selectedNet))}`}
                                </p>
                            </div>
                        </div>

                        {trendView === 'savings' ? (
                            <React.Fragment>
                                <div className="h-36 flex items-end gap-2 justify-between px-1">
                                    {(() => {
                                        const maxAbsNet = Math.max(...trendData.map(x => Math.abs(x.income - x.expense))) || 1;
                                        return trendData.map((d, i) => {
                                            const net = d.income - d.expense;
                                            const barH = Math.max(6, (Math.abs(net) / maxAbsNet) * 100);
                                            const isSelected = i === activeIdx;
                                            const isPos = net >= 0;
                                            const shortVal = isPrivacyMode
                                                ? '••'
                                                : (Math.abs(net) >= 10000
                                                    ? `${isPos ? '+' : '-'}${(Math.abs(net) / 10000).toFixed(1)}萬`
                                                    : `${isPos ? '+' : '-'}${Math.round(Math.abs(net) / 1000)}k`);
                                            return (
                                                <button
                                                    key={d.month || i}
                                                    type="button"
                                                    onClick={() => setSelectedTrendIdx(i)}
                                                    className={`flex flex-col items-center gap-1.5 flex-1 py-1.5 rounded-xl transition-all cursor-pointer ${isSelected ? 'bg-stone-100 ring-1 ring-stone-200' : 'hover:bg-stone-50'}`}
                                                >
                                                    <span className={`text-[10px] font-black tabular-nums ${isPos ? 'text-emerald-600' : 'text-rose-500'}`}>
                                                        {shortVal}
                                                    </span>
                                                    <div className="w-full flex items-end justify-center h-24">
                                                        <div
                                                            style={{ height: `${barH}%` }}
                                                            className={`w-6 sm:w-8 rounded-t-md transition-opacity ${isPos ? 'bg-emerald-400' : 'bg-rose-400'} ${isSelected ? 'opacity-100' : 'opacity-50'}`}
                                                        ></div>
                                                    </div>
                                                    <span className={`text-[11px] font-bold ${isSelected ? 'text-stone-800' : 'text-stone-400'}`}>{d.label}</span>
                                                </button>
                                            );
                                        });
                                    })()}
                                </div>
                                <div className="pt-2 border-t border-stone-100 flex justify-between text-xs font-bold text-stone-500 tabular-nums">
                                    <span>
                                        6 個月累計淨存：
                                        <b className={sixMonthTotalSavings >= 0 ? 'text-emerald-600' : 'text-rose-500'}>
                                            {isPrivacyMode ? '$****' : `${sixMonthTotalSavings >= 0 ? '+' : '-'}$${fmt(Math.abs(sixMonthTotalSavings))}`}
                                        </b>
                                    </span>
                                    <span>
                                        月均：
                                        <b className="text-stone-700">
                                            {isPrivacyMode ? '$****' : `${sixMonthAvgSavings >= 0 ? '+' : '-'}$${fmt(Math.round(Math.abs(sixMonthAvgSavings)))}`}
                                        </b>
                                    </span>
                                </div>
                            </React.Fragment>
                        ) : (
                            <React.Fragment>
                                <div className="h-36 flex items-end gap-2 justify-between px-1">
                                    {(() => {
                                        const maxVal = Math.max(...trendData.map(x => Math.max(x.income, x.expense))) || 1;
                                        return trendData.map((d, i) => {
                                            const hInc = Math.max(3, (d.income / maxVal) * 100);
                                            const hExp = Math.max(3, (d.expense / maxVal) * 100);
                                            const isSelected = i === activeIdx;
                                            return (
                                                <button
                                                    key={d.month || i}
                                                    type="button"
                                                    onClick={() => setSelectedTrendIdx(i)}
                                                    className={`flex flex-col items-center gap-2 flex-1 py-1.5 rounded-xl transition-all cursor-pointer ${isSelected ? 'bg-stone-100 ring-1 ring-stone-200' : 'hover:bg-stone-50'}`}
                                                >
                                                    <div className="w-full flex items-end justify-center gap-1 h-28">
                                                        <div style={{height:`${hInc}%`}} className={`w-2.5 sm:w-3.5 bg-emerald-400 rounded-t-sm transition-opacity ${isSelected ? 'opacity-100' : 'opacity-45'}`}></div>
                                                        <div style={{height:`${hExp}%`}} className={`w-2.5 sm:w-3.5 bg-rose-400 rounded-t-sm transition-opacity ${isSelected ? 'opacity-100' : 'opacity-45'}`}></div>
                                                    </div>
                                                    <span className={`text-[11px] font-bold ${isSelected ? 'text-stone-800' : 'text-stone-400'}`}>{d.label}</span>
                                                </button>
                                            );
                                        });
                                    })()}
                                </div>
                                <div className="flex justify-center gap-4 pt-2 border-t border-stone-100 text-[10px] text-stone-400">
                                    <div className="flex items-center gap-1"><div className="w-2 h-2 bg-emerald-400 rounded-full"></div>收入</div>
                                    <div className="flex items-center gap-1"><div className="w-2 h-2 bg-rose-400 rounded-full"></div>支出</div>
                                </div>
                            </React.Fragment>
                        )}
                    </React.Fragment>
                )}
            </div>

            {/* 類別佔比圓餅圖與展開明細 */}
            <div className="bg-white rounded-xl p-4 shadow-sm border border-stone-100 space-y-3">
                <div className="flex bg-stone-100 p-1 rounded-lg">
                    <button onClick={()=>setAnalysisType('expense')} className={`flex-1 py-2 text-sm font-bold rounded-md ${analysisType==='expense'?'bg-white text-rose-500 shadow':'text-stone-400'}`}>支出明細佔比</button>
                    <button onClick={()=>setAnalysisType('income')} className={`flex-1 py-2 text-sm font-bold rounded-md ${analysisType==='income'?'bg-white text-emerald-500 shadow':'text-stone-400'}`}>收入明細佔比</button>
                </div>
                <div className="bg-white rounded-xl p-4 flex flex-col items-center">
                    <div className="relative h-48 w-48 mb-4">
                        <svg viewBox="0 0 100 100" className="transform -rotate-90 w-full h-full">
                            {(() => {
                                if (analysisData.chart.length === 1 && analysisData.chart[0].value > 0) { return <circle cx="50" cy="50" r="40" fill={analysisData.chart[0].color} />; }
                                let cumulative = 0;
                                return analysisData.chart.map((d, i) => {
                                    const startA = cumulative * Math.PI * 2; cumulative += d.percent / 100; const endA = cumulative * Math.PI * 2;
                                    const x1 = 50 + 40 * Math.cos(startA), y1 = 50 + 40 * Math.sin(startA), x2 = 50 + 40 * Math.cos(endA), y2 = 50 + 40 * Math.sin(endA);
                                    const largeArc = d.percent > 50 ? 1 : 0;
                                    return <path key={i} d={`M 50 50 L ${x1} ${y1} A 40 40 0 ${largeArc} 1 ${x2} ${y2} Z`} fill={d.color} stroke="#fff" strokeWidth="1" onClick={() => { setExpandedCategory(expandedCategory === d.name ? null : d.name); setExpandedSubCategory(null); }} style={{cursor: 'pointer'}} />;
                                });
                            })()}
                            {analysisData.total === 0 && <circle cx="50" cy="50" r="40" fill="#f5f5f4" />}
                            <circle cx="50" cy="50" r="28" fill="white" />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center"><p className="text-xs text-stone-400 font-bold uppercase">總額</p><p className="text-sm font-black tabular-nums text-stone-800">${fmt(analysisData.total)}</p></div>
                    </div>
                    <div className="w-full space-y-3">
                        <div className="flex justify-between text-xs text-stone-500 px-2 font-bold uppercase tracking-wider"><span>類別</span><span>金額 / 比例</span></div>
                        {analysisData.chart.map((d, index) => (
                            <div key={d.name} className="space-y-1">
                                <div className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${expandedCategory === d.name ? 'bg-stone-100' : 'bg-white hover:bg-stone-50 border border-stone-100'}`} onClick={() => { setExpandedCategory(expandedCategory === d.name ? null : d.name); setExpandedSubCategory(null); }}>
                                    <div className="font-black text-stone-400 w-4 text-center">{index + 1}</div>
                                    <div className="w-3 h-3 rounded-full shrink-0" style={{backgroundColor: d.color}}></div>
                                    <div className="flex-1 font-bold text-stone-700">{d.name}</div>
                                    <div className="text-right"><div className={`font-bold tabular-nums ${analysisType==='income'?'text-emerald-600':'text-rose-600'}`}>{fmt(d.value)}</div><div className="text-xs text-stone-400 font-bold">{Math.round(d.percent)}%</div></div>
                                </div>
                                {expandedCategory === d.name && (
                                    <div className="pl-4 pr-2 mt-3 space-y-3 animate-in slide-in-from-top-2 duration-200">
                                        {d.subs.map((sub, sIdx) => {
                                            const subTxs = d.txs.filter(t => (t.subCategory || '無子類別') === sub.name);
                                            const isSubExpanded = expandedSubCategory === sub.name;
                                            return (
                                                <div key={sub.name} className="bg-stone-50 rounded-xl border border-stone-100 overflow-hidden shadow-sm transition-all">
                                                    <div onClick={(e) => { e.stopPropagation(); setExpandedSubCategory(isSubExpanded ? null : sub.name); }} className={`flex justify-between items-center p-3 cursor-pointer transition-colors ${isSubExpanded ? 'bg-stone-200/50' : 'bg-stone-100/80 hover:bg-stone-200/50'}`}>
                                                        <span className="text-stone-700 font-bold text-sm flex items-center gap-2">
                                                            <Icon name={isSubExpanded ? "chevron-down" : "chevron-right"} size={16} className="text-stone-400" />
                                                            <span className="text-[10px] bg-white border border-stone-200 px-1.5 py-0.5 rounded text-stone-500 font-normal tabular-nums">{index + 1}-{sIdx + 1}</span>
                                                            {sub.name}
                                                        </span>
                                                        <span className="text-stone-800 tabular-nums text-sm font-bold">${fmt(sub.value)} <span className="text-xs text-stone-400 font-normal">({Math.round(sub.percent)}%)</span></span>
                                                    </div>
                                                    {isSubExpanded && (
                                                        <div className="bg-white border-t border-stone-100 animate-in slide-in-from-top-1 duration-200">
                                                            {subTxs.length > 0 ? (
                                                                <React.Fragment>
                                                                    {subTxs.map((t) => {
                                                                        const acc = accounts.find(a => a.id === t.accountId);
                                                                        const isForeign = acc && acc.currency !== 'TWD';
                                                                        return (
                                                                            <div key={t.id} onClick={(e) => { e.stopPropagation(); openTxModal(t.type, t); }} className="flex justify-between items-center py-3 px-4 border-b border-stone-50 last:border-0 hover:bg-stone-50 cursor-pointer group transition-colors">
                                                                                <div className="flex items-center gap-3 overflow-hidden">
                                                                                    <span className="text-[10px] text-stone-400 bg-stone-100 px-1.5 py-0.5 rounded tabular-nums group-hover:bg-white group-hover:shadow-sm transition-all">{t.date.slice(5)}</span>
                                                                                    <span className="text-xs text-stone-600 truncate">{t.note || <span className="text-stone-300 italic">無備註</span>}</span>
                                                                                </div>
                                                                                <div className="text-right">
                                                                                    <div className="tabular-nums font-bold text-xs text-stone-500 group-hover:text-stone-800">
                                                                                        ${fmt(getBaseAmt(t, accounts, exchangeRates))}
                                                                                    </div>
                                                                                    {isForeign && <div className="text-[9px] text-stone-400 mt-0.5">({acc.currency} {fmt(t.amount)})</div>}
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </React.Fragment>
                                                            ) : (
                                                                <div className="text-center py-4 text-[10px] text-stone-300 italic">無近期明細</div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ))}
                        {analysisData.total === 0 && <p className="text-center text-stone-400 text-xs py-4">無紀錄</p>}
                    </div>
                </div>
            </div>
        </div>
    );
};
