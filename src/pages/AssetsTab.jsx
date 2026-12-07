import React from 'react';
import { Icon } from '../components/Icon';
import { MilestonePanel } from '../components/MilestonePanel';
import { safeNum, maskAmt, getLocalToday, getLocalMonth, normalizeHoldings } from '../utils';
import { ACCOUNT_TYPES } from '../constants';

export const AssetsTab = ({
    stats, retireProgress, retirementInsight, recurring,
    accounts, exchangeRates, trendData, analysisData,
    assetSnapshots = {}, milestonesConfig = {}, handleSaveMilestoneDate,
    handleRefreshAllStockPrices, isRefreshingStocks = false,
    onOpenRetireModal,
    setEditTarget, setModal, setViewingAccount, setAccountDetailMonth, currentLedgerMonth,
    dragItem, dragOverItem, handleSort, handleMoveAccount, openAccModalCorrect, deleteData,
    setHoldingForm, setNewMarketValue, showArchived, setShowArchived,
    isPrivacyMode
}) => {
    const fmt = (val) => maskAmt(val, isPrivacyMode);
    // === 內部邏輯處理區 ===
    const getRate = (accId) => { const acc = accounts.find(a => a.id === accId); return acc ? (exchangeRates[acc.currency] || 1) : 1; };
    const today = new Date(); const currentMonth = today.getMonth() + 1; 

    const thisMonthRemainingFixedCost = recurring.reduce((sum, r) => {
        if ((r.type !== 'expense' && r.type !== 'transfer') || (r.endDate && r.endDate < getLocalToday())) return sum;
        if (r.lastCreatedMonth === getLocalMonth()) return sum; 
        if (r.frequency === 'yearly' && parseInt(r.month) !== currentMonth) return sum;
        const rate = getRate(r.accountId);
        return sum + (parseFloat(r.amount) * rate);
    }, 0);

    // 改用 useLedgerStats 精準計算的已出帳未繳金額（優先依信用卡設定的指定扣款帳戶比對，無寫死銀行名稱）
    const calculateBilledDebt = (acc) => stats.creditSummaries?.[acc.id]?.billedUnpaid || 0;

    const activeBankAccounts = accounts.filter(a => a.type === 'bank' && !a.isArchived);
    const activeLiquidPayAccounts = accounts.filter(a => (a.type === 'bank' || a.type === 'cash' || a.type === 'electronic') && !a.isArchived);

    const resolvePayingAccount = (card) => {
        if (card.autoPaymentAccount) {
            const explicit = activeLiquidPayAccounts.find(a => a.id === card.autoPaymentAccount);
            if (explicit) return explicit;
        }
        // 未指定扣款帳戶時，優先比對與卡片名稱前 2 字相符的銀行帳戶，其次取第一個活期銀行帳戶
        const cardPrefix = String(card.name || '').trim().slice(0, 2);
        if (cardPrefix.length >= 2) {
            const matchedBank = activeBankAccounts.find(b => String(b.name || '').includes(cardPrefix));
            if (matchedBank) return matchedBank;
        }
        return activeBankAccounts[0] || null;
    };

    const debtByPayAcc = {};
    let totalBilledCardDebt = 0;
    accounts
        .filter(a => a.type === 'credit' && !a.isArchived)
        .forEach(card => {
            const billedTwd = calculateBilledDebt(card) * getRate(card.id);
            if (billedTwd <= 0) return;
            totalBilledCardDebt += billedTwd;
            const payAcc = resolvePayingAccount(card);
            if (payAcc) {
                if (!debtByPayAcc[payAcc.id]) debtByPayAcc[payAcc.id] = { acc: payAcc, debt: 0 };
                debtByPayAcc[payAcc.id].debt += billedTwd;
            }
        });

    const cardWarnings = [];
    Object.values(debtByPayAcc).forEach(({ acc: payAcc, debt }) => {
        const payBalTwd = (stats.bals[payAcc.id] || 0) * getRate(payAcc.id);
        if (payBalTwd < debt) {
            cardWarnings.push(`${payAcc.name} 缺 $${fmt(debt - payBalTwd)}`);
        }
    });

    const lastMonthIncome = trendData[4] ? trendData[4].income : 0;
    const estimatedCurrentIncome = Math.max(stats.inc, lastMonthIncome);
    const installmentExp = stats.installmentExp || 0;
    const regularExp = stats.regularExp ?? stats.exp;
    const isTemporarilyNegative = stats.inc < stats.exp && stats.exp <= estimatedCurrentIncome;
    const isTrulyOverdrawn = stats.exp > estimatedCurrentIncome;
    const isOverdrawnDueToInstallment = isTrulyOverdrawn && installmentExp > 0 && regularExp <= estimatedCurrentIncome;

    const liquidAssets = activeLiquidPayAccounts
        .reduce((sum, a) => {
            const rawBal = stats.bals[a.id] || 0;
            const rate = exchangeRates[a.currency] || 1;
            return sum + (rawBal * rate);
        }, 0);

    let aiMessage, aiIcon, aiColor;

    if (thisMonthRemainingFixedCost > 0 && liquidAssets < thisMonthRemainingFixedCost) {
        aiMessage = `🛑 生存紅線警告：目前流動資產 ($${fmt(liquidAssets)}) 已不夠支付本月剩餘的固定帳單 ($${fmt(thisMonthRemainingFixedCost)})！在月底薪水入帳前，請務必控制非必要花費！`;
        aiIcon = "alert-octagon"; aiColor = "bg-rose-50 text-rose-600 border-rose-200 ring-1 ring-rose-200";
    } else if (cardWarnings.length > 0) {
        aiMessage = `⚠️ 卡費轉帳提醒：以下指定扣款帳戶餘額不足以扣繳「已出帳本期卡費」，請記得於繳款日前安排轉帳 👉 ${cardWarnings.join('、')}。`;
        aiIcon = "bell-ring"; aiColor = "bg-orange-50 text-orange-600 border-orange-200";
    } else if (isOverdrawnDueToInstallment) {
        aiMessage = `💳 本月含既定分期款 ($${fmt(installmentExp)})，總花費 ($${fmt(stats.exp)}) 暫超上月收入水準；日常變動消費為 $${fmt(regularExp)}（仍在安全範圍），請留意預留卡費扣款即可。`;
        aiIcon = "calendar-clock"; aiColor = "bg-amber-50 text-amber-700 border-amber-200";
    } else if (isTrulyOverdrawn) {
        aiMessage = `📉 本月日常消費 ($${fmt(regularExp)}) 加上分期共 $${fmt(stats.exp)}，已超出「上月總收入」水準！建議檢視「${analysisData.chart[0]?.name || '最大'}」類別，控制後續支出。`;
        aiIcon = "alert-triangle"; aiColor = "bg-rose-50 text-rose-600 border-rose-200";
    } else if (isTemporarilyNegative) {
        aiMessage = `目前帳面暫時透支 $${fmt(stats.exp - stats.inc)}${installmentExp > 0 ? `（含本月分期 $${fmt(installmentExp)}）` : ''}，以您平時的薪資水準來看資金仍在安全範圍，請安心生活。`;
        aiIcon = "coffee"; aiColor = "bg-blue-50 text-blue-600 border-blue-200";
    } else {
        aiMessage = `✅ 財務狀態極佳！各扣款帳戶餘額充足，本期卡費防護網正常運作中。保持目前的儲蓄節奏，離退休目標會越來越近！`;
        aiIcon = "check-circle"; aiColor = "bg-emerald-50 text-emerald-600 border-emerald-200";
    }

    // === 帳戶排序模式 ===
    const [isSortingAccounts, setIsSortingAccounts] = React.useState(false);

    const activeAccounts = accounts.filter(a => !a.isArchived);
    const archivedAccounts = accounts.filter(a => a.isArchived);
    
    return (
        <div className="animate-in space-y-4">
            <div className="flex justify-between items-center mb-4">
                <div>
                    <p className="text-sm text-stone-500 font-bold">總資產 (TWD)</p>
                    <h2 className="text-3xl font-black text-stone-800 tabular-nums">${fmt(stats.totalAsset)}</h2>
                    {stats.totalFutureInstallmentsTwd > 0 && (
                        <p className="text-[11px] text-stone-400 font-bold tabular-nums mt-0.5">
                            未到期分期 -${fmt(stats.totalFutureInstallmentsTwd)}（扣除後淨值 ${fmt(stats.totalAsset - stats.totalFutureInstallmentsTwd)}）
                        </p>
                    )}
                </div>
                <button onClick={() => openAccModalCorrect(null)}>
                    <Icon name="plus-circle" className="text-rose-500" size={32}/>
                </button>
            </div>
            
            <div className="bg-stone-800 rounded-2xl p-5 text-white shadow-lg space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-stone-300">FIRE 退休進度</span>
                        {retireProgress.isCoastAchieved && retireProgress.pct < 100 && (
                            <span className="text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/30 px-2 py-0.5 rounded-full">
                                🏖️ 已達 Coast FIRE
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="font-black text-base tabular-nums">{retireProgress.pct.toFixed(1)}%</span>
                        {onOpenRetireModal && (
                            <button
                                type="button"
                                onClick={onOpenRetireModal}
                                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-stone-300 transition-colors"
                                title="調整退休計畫與試算"
                            >
                                <Icon name="sliders-horizontal" size={14}/>
                            </button>
                        )}
                    </div>
                </div>

                {/* FIRE 進度條 + Coast FIRE 門檻刻度 */}
                {(() => {
                    const coastMarkPct = retireProgress.target > 0
                        ? Math.min(98, Math.max(2, (retireProgress.coastFireTarget / retireProgress.target) * 100))
                        : null;
                    return (
                        <div className="relative pt-0.5">
                            <div className="h-2.5 bg-stone-700 rounded-full overflow-hidden">
                                <div className="h-full bg-gradient-to-r from-yellow-400 to-rose-500 transition-all duration-500" style={{ width: `${Math.min(100, retireProgress.pct)}%` }}></div>
                            </div>
                            {coastMarkPct && !retireProgress.isCoastAchieved && coastMarkPct < 96 && (
                                <div
                                    className="absolute top-0 bottom-0 w-0.5 bg-sky-300/90 rounded-full pointer-events-none"
                                    style={{ left: `${coastMarkPct}%` }}
                                    title={`Coast FIRE 門檻：$${safeNum(Math.round(retireProgress.coastFireTarget / 10000))} 萬`}
                                />
                            )}
                        </div>
                    );
                })()}

                <div className="text-xs text-stone-400 flex justify-between items-center tabular-nums">
                    <span>
                        目標 ${isPrivacyMode ? '****' : `${safeNum(Math.round(retireProgress.target / 10000))} 萬`}
                        <span className="text-[10px] opacity-75 ml-1">(SWR {retireProgress.swr}%)</span>
                    </span>
                    <span>剩 {retireProgress.years} 年（{retireProgress.retireAge} 歲）</span>
                </div>

                {/* 三大自由核心指標：每月被動流 / Coast FIRE / 緊急預備金 */}
                <div className="grid grid-cols-3 gap-2 pt-1 text-center tabular-nums">
                    <div className="bg-white/10 rounded-xl p-2">
                        <p className="text-[10px] text-stone-400 font-bold">每月被動流</p>
                        <p className="text-xs font-black text-emerald-300 mt-0.5">${fmt(Math.round(retireProgress.currentMonthlyPassive))}</p>
                        <p className="text-[9px] text-stone-300/80 mt-0.5">
                            覆蓋開銷 {Math.round(retireProgress.passiveCoveragePct)}%
                        </p>
                    </div>
                    <div className="bg-white/10 rounded-xl p-2">
                        <p className="text-[10px] text-stone-400 font-bold">Coast FIRE</p>
                        <p className={`text-xs font-black mt-0.5 ${retireProgress.isCoastAchieved ? 'text-sky-300' : 'text-white'}`}>
                            {retireProgress.isCoastAchieved ? '已達標 ✓' : `${retireProgress.coastFirePct.toFixed(0)}%`}
                        </p>
                        <p className="text-[9px] text-stone-300/80 mt-0.5">
                            門檻 ${isPrivacyMode ? '****' : `${safeNum(Math.round(retireProgress.coastFireTarget / 10000))}萬`}
                        </p>
                    </div>
                    <div className="bg-white/10 rounded-xl p-2">
                        <p className="text-[10px] text-stone-400 font-bold">緊急預備金</p>
                        <p className={`text-xs font-black mt-0.5 ${
                            retireProgress.emergencyMonths === null ? 'text-stone-300'
                                : retireProgress.emergencyMonths < 3 ? 'text-rose-300'
                                    : retireProgress.emergencyMonths < 6 ? 'text-amber-300'
                                        : 'text-emerald-300'
                        }`}>
                            {retireProgress.emergencyMonths !== null ? `${retireProgress.emergencyMonths} 個月` : '--'}
                        </p>
                        <p className="text-[9px] text-stone-300/80 mt-0.5">
                            {retireProgress.emergencyMonths === null ? '待累積消費'
                                : retireProgress.emergencyMonths < 3 ? '建議補至6月'
                                    : retireProgress.emergencyMonths < 6 ? '安全墊累積中'
                                        : retireProgress.emergencyMonths > 12 ? '超額可投資' : '健康充裕'}
                        </p>
                    </div>
                </div>

                {/* 雙桶複利達標推估 */}
                <div className={`p-2.5 rounded-xl bg-white/10 text-xs flex items-start gap-2 ${retirementInsight.color}`}>
                    <Icon name={retirementInsight.icon} size={14} className="mt-0.5 shrink-0"/>
                    <span className="leading-relaxed">
                        {retirementInsight.status === 'achieved' && '🎉 恭喜！總資產已達成設定的 FIRE 目標！'}
                        {retirementInsight.status === 'ahead' && `🚀 近 ${retirementInsight.sampleMonthsCount || 6} 月均存投 $${fmt(Math.round(retirementInsight.avgMonthlySavings))}（加權年化 ${retirementInsight.effectiveReturn}%），預估 ${retirementInsight.estRetireAge} 歲達標（約 ${retirementInsight.estYears} 年，超前原定進度）`}
                        {retirementInsight.status === 'behind' && `🎯 近 ${retirementInsight.sampleMonthsCount || 6} 月均存投 $${fmt(Math.round(retirementInsight.avgMonthlySavings))}（加權年化 ${retirementInsight.effectiveReturn}%），預估 ${retirementInsight.estRetireAge} 歲達標（約需 ${retirementInsight.estYears} 年）`}
                        {retirementInsight.status === 'over_100' && `🎯 以近月均存投 $${fmt(Math.round(retirementInsight.avgMonthlySavings))} 與加權年化 ${retirementInsight.effectiveReturn}% 推估，達標仍需超過 100 年，建議檢視儲蓄率或目標設定`}
                        {retirementInsight.status === 'negative' && `📉 近期完整月份平均淨存為負（-$${fmt(Math.round(Math.abs(retirementInsight.avgMonthlySavings)))}/月），建議至分析頁檢視支出結構`}
                        {retirementInsight.status === 'no_data' && '💡 持續記帳累積收支紀錄後，將自動依投資與現金複利推估 FIRE 達標年齡'}
                    </span>
                </div>
            </div>

            {/* 🏆 百萬里程碑遊戲化追蹤面板 */}
            <MilestonePanel
                totalAsset={stats.totalAsset}
                milestonesConfig={milestonesConfig}
                assetSnapshots={assetSnapshots}
                retirementInsight={retirementInsight}
                handleSaveMilestoneDate={handleSaveMilestoneDate}
                isPrivacyMode={isPrivacyMode}
            />
            
            <div className={`p-4 rounded-xl border shadow-sm flex gap-3 transition-colors ${aiColor}`}>
                <div className="shrink-0 mt-1"><Icon name={aiIcon} size={24} /></div>
                <div>
                    <h4 className="font-bold text-sm mb-1 flex items-center gap-2">AI 專屬財務管家 <span className="text-[10px] bg-white/60 px-1.5 rounded uppercase tracking-wider border border-black/5">智慧監控</span></h4>
                    <p className="text-xs leading-relaxed opacity-90">{aiMessage}</p>
                    <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold opacity-80">
                        <span className="bg-white/60 px-2 py-1 rounded">流動資產: ${fmt(liquidAssets)}</span>
                        {totalBilledCardDebt > 0 && <span className="bg-white/60 px-2 py-1 rounded">已出帳卡費: ${fmt(totalBilledCardDebt)}</span>}
                        <span className="bg-white/60 px-2 py-1 rounded">本月剩餘固定扣款: ${fmt(thisMonthRemainingFixedCost)}</span>
                        {installmentExp > 0 && <span className="bg-white/60 px-2 py-1 rounded">本月分期: ${fmt(installmentExp)}</span>}
                    </div>
                </div>
            </div>
            
            {activeAccounts.length > 0 && (() => {
                const hasAnyHoldings = activeAccounts.some(
                    a => a.type === 'invest' && Array.isArray(a.holdings) && a.holdings.some(h => String(h.symbol || '').trim() !== '')
                );
                return (
                <div className="flex items-center justify-between px-1 pt-1 gap-2">
                    <span className="text-xs font-bold text-stone-400">我的帳戶 ({activeAccounts.length})</span>
                    <div className="flex items-center gap-1.5">
                        {hasAnyHoldings && handleRefreshAllStockPrices && (
                            <button
                                type="button"
                                onClick={handleRefreshAllStockPrices}
                                disabled={isRefreshingStocks}
                                className="text-xs font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors bg-indigo-50 text-indigo-600 hover:bg-indigo-100 disabled:opacity-50"
                            >
                                <Icon name="refresh-cw" size={12} className={isRefreshingStocks ? 'animate-spin' : ''} />
                                {isRefreshingStocks ? '更新股價中...' : '更新股價'}
                            </button>
                        )}
                        {activeAccounts.length > 1 && (
                            <button
                                onClick={() => setIsSortingAccounts(!isSortingAccounts)}
                                className={`text-xs font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors ${isSortingAccounts ? 'bg-rose-500 text-white shadow-sm' : 'bg-stone-100 text-stone-500 hover:bg-stone-200'}`}
                            >
                                <Icon name={isSortingAccounts ? 'check' : 'arrow-up-down'} size={13} />
                                {isSortingAccounts ? '完成排序' : '調整排序'}
                            </button>
                        )}
                    </div>
                </div>
                );
            })()}

            <div className="grid gap-3">
                {activeAccounts.map((acc, activeIdx) => {
                    const index = accounts.findIndex(a => a.id === acc.id);
                    const bal = stats.bals[acc.id] || 0;
                    const isDebt = (acc.type === 'credit' || acc.type === 'payable');
                    return (
                        <div key={acc.id} onClick={() => { if (!isSortingAccounts) { setViewingAccount(acc); setAccountDetailMonth(currentLedgerMonth); } }} className={`bg-white p-4 rounded-xl shadow-sm border relative transition-shadow ${isSortingAccounts ? 'border-rose-200 ring-1 ring-rose-100' : 'border-stone-100 cursor-pointer hover:shadow-md'}`} draggable={!isSortingAccounts} onDragStart={() => (dragItem.current = index)} onDragEnter={() => (dragOverItem.current = index)} onDragEnd={handleSort} onDragOver={(e) => e.preventDefault()}>
                            {!isSortingAccounts && (
                                <div className="absolute top-1/2 right-4 -translate-y-1/2 text-stone-300 pointer-events-none"><Icon name="chevron-right" size={20} /></div>
                            )}
                            {isSortingAccounts ? (
                                <div className="absolute top-1/2 right-3 -translate-y-1/2 flex flex-col gap-1.5" onClick={e => e.stopPropagation()}>
                                    <button
                                        onClick={() => handleMoveAccount(acc.id, -1)}
                                        disabled={activeIdx === 0}
                                        className={`p-2 rounded-lg border transition-colors ${activeIdx === 0 ? 'bg-stone-50 border-stone-100 text-stone-200' : 'bg-white border-stone-200 text-stone-600 active:bg-rose-50 active:text-rose-500 shadow-sm'}`}
                                        aria-label="上移"
                                    >
                                        <Icon name="chevron-up" size={18}/>
                                    </button>
                                    <button
                                        onClick={() => handleMoveAccount(acc.id, 1)}
                                        disabled={activeIdx === activeAccounts.length - 1}
                                        className={`p-2 rounded-lg border transition-colors ${activeIdx === activeAccounts.length - 1 ? 'bg-stone-50 border-stone-100 text-stone-200' : 'bg-white border-stone-200 text-stone-600 active:bg-rose-50 active:text-rose-500 shadow-sm'}`}
                                        aria-label="下移"
                                    >
                                        <Icon name="chevron-down" size={18}/>
                                    </button>
                                </div>
                            ) : (
                                <div className="absolute top-3 right-3 flex gap-2" onClick={e => e.stopPropagation()}>
                                    <button onClick={()=>{setEditTarget(acc); openAccModalCorrect(acc);}} className="text-stone-400 hover:text-rose-500 p-1"><Icon name="edit-2" size={16}/></button>
                                    <button onClick={()=>{if(confirm('⚠️ 警告：確定要刪除此帳戶嗎？\n\n建議改用「停用」功能，以免歷史交易資料失去關聯。')) deleteData('accounts', acc.id)}} className="text-stone-400 hover:text-rose-600 p-1"><Icon name="trash-2" size={16}/></button>                                        
                                </div>
                            )}
                            <div className="flex gap-3 items-center mb-2">
                                <div className="text-stone-300 cursor-move" onClick={e => e.stopPropagation()}><Icon name="grip-vertical" size={16}/></div>
                                <div className={`p-2 rounded-lg ${ACCOUNT_TYPES[acc.type]?.color || 'bg-stone-100 text-stone-600'}`}><Icon name={ACCOUNT_TYPES[acc.type]?.iconName || 'wallet'} size={18}/></div>
                                <div>
                                    <h3 className="font-bold text-stone-700 flex items-center gap-2">
                                        {acc.name}
                                        {isDebt && <span className="text-[10px] bg-rose-50 text-rose-500 border border-rose-100 px-1.5 py-0.5 rounded font-bold">負債</span>}
                                    </h3>
                                    {acc.includeInTotal === false && <span className="text-[10px] bg-stone-100 text-stone-400 px-1.5 py-0.5 rounded mt-0.5 inline-block">不計入</span>}
                                </div>
                            </div>
                            
                            <p className={`text-2xl font-black tabular-nums ml-7 ${isDebt && bal < 0 ? 'text-rose-600' : 'text-stone-800'}`}>
                                {!isPrivacyMode && isDebt && bal < 0 ? '-' : ''}${fmt(Math.abs(bal))} <span className="text-xs text-stone-400 font-normal">{acc.currency}</span>
                            </p>
                            
                            {acc.currency!=='TWD' && <p className="text-xs text-stone-400 font-bold tabular-nums ml-7">≈ TWD ${fmt(Math.round((stats.bals[acc.id]||0) * (exchangeRates[acc.currency]||1)))}</p>}
                            {acc.type === 'credit' && stats.creditSummaries?.[acc.id] && (() => {
                                const cs = stats.creditSummaries[acc.id];
                                if (cs.billedUnpaid <= 0 && cs.unbilledCurrent <= 0 && cs.futureInstallments <= 0) return null;
                                return (
                                    <div className="mt-2 pt-2 border-t border-stone-100 flex flex-wrap gap-1.5 text-[10px] font-bold ml-7 mr-6 tabular-nums">
                                        {cs.billedUnpaid > 0 && <span className="bg-rose-50 text-rose-600 px-2 py-0.5 rounded">已出帳待繳 ${fmt(cs.billedUnpaid)}</span>}
                                        {cs.unbilledCurrent > 0 && <span className="bg-stone-100 text-stone-600 px-2 py-0.5 rounded">本期未出帳 ${fmt(cs.unbilledCurrent)}</span>}
                                        {cs.futureInstallments > 0 && <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded">未到期分期 ${fmt(cs.futureInstallments)}</span>}
                                    </div>
                                );
                            })()}
                            {acc.type === 'invest' && (
                                <div className="mt-2 pt-2 border-t flex justify-between items-center text-xs ml-7 mr-6" onClick={e => e.stopPropagation()}>
                                    <span className="text-stone-400 flex items-center gap-1 font-bold flex-wrap">
                                        市值: ${fmt(acc.marketValue || stats.bals[acc.id])}
                                        {acc.marketValue && acc.marketValue !== stats.bals[acc.id] && (
                                            <span className={acc.marketValue > stats.bals[acc.id] ? 'text-emerald-500' : 'text-rose-500'}>
                                                ({!isPrivacyMode && acc.marketValue > stats.bals[acc.id] ? '+' : ''}{fmt(acc.marketValue - stats.bals[acc.id])})
                                            </span>
                                        )}
                                        {Array.isArray(acc.holdings) && acc.holdings.length > 0 && (
                                            <span className="text-[10px] bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded font-bold">
                                                {acc.holdings.length} 檔持股
                                            </span>
                                        )}
                                    </span>
                                    <button onClick={(e)=>{ e.stopPropagation(); setEditTarget(acc); setHoldingForm(normalizeHoldings(acc.holdings || [])); setNewMarketValue(acc.marketValue || ''); setModal('market'); }} className="text-rose-500 font-bold bg-rose-50 px-2 py-1 rounded hover:bg-rose-100 transition-colors shrink-0">管理持倉</button>
                                </div>
                            )}
                        </div> 
                    );
                })}
            </div> 
            
            {archivedAccounts.length > 0 && (
                <div className="mt-6">
                    <button onClick={() => setShowArchived(!showArchived)} className="flex items-center gap-2 text-stone-500 font-bold text-sm w-full justify-between p-3 bg-stone-200/50 hover:bg-stone-200 rounded-xl transition-colors">
                        <span>停用帳戶 ({archivedAccounts.length})</span>
                        <Icon name={showArchived ? "chevron-up" : "chevron-down"} size={16} />
                    </button>
                    {showArchived && (
                        <div className="grid gap-3 mt-3 opacity-60">
                            {archivedAccounts.map((acc) => {
                                const bal = stats.bals[acc.id] || 0;
                                const isDebt = (acc.type === 'credit' || acc.type === 'payable');
                                return (
                                    <div key={acc.id} onClick={() => { setViewingAccount(acc); setAccountDetailMonth(currentLedgerMonth); }} className="bg-stone-100 p-4 rounded-xl border border-stone-200 relative cursor-pointer">
                                        <div className="absolute top-1/2 right-4 -translate-y-1/2 text-stone-300 pointer-events-none"><Icon name="chevron-right" size={20} /></div>
                                        <div className="absolute top-3 right-3 flex gap-2" onClick={e => e.stopPropagation()}>
                                            <button onClick={()=>{setEditTarget(acc); openAccModalCorrect(acc);}} className="text-stone-400 hover:text-stone-600 p-1"><Icon name="edit-2" size={16}/></button>
                                        </div>
                                        <div className="flex gap-3 items-center mb-2">
                                            <div className="w-4"></div>
                                            <div className={`p-2 rounded-lg ${ACCOUNT_TYPES[acc.type]?.color || 'bg-stone-200 text-stone-500'} grayscale`}><Icon name={ACCOUNT_TYPES[acc.type]?.iconName || 'wallet'} size={18}/></div>
                                            <div>
                                                <h3 className="font-bold text-stone-500 line-through decoration-stone-300 flex items-center gap-2">
                                                    {acc.name}
                                                </h3>
                                            </div>
                                        </div>
                                        <p className={`text-2xl font-black tabular-nums ml-10 ${isDebt && bal < 0 ? 'text-stone-600' : 'text-stone-500'}`}>
                                            {!isPrivacyMode && isDebt && bal < 0 ? '-' : ''}${fmt(Math.abs(bal))} <span className="text-xs text-stone-400 font-normal">{acc.currency}</span>
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};