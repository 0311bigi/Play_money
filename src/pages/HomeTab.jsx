import React, { useState, useMemo } from 'react';
import { Icon } from '../components/Icon';
import { safeNum, maskAmt, getDayOfWeek } from '../utils';
import { getBaseAmt } from '../hooks/useLedgerStats';
import { OFFSET_ACCOUNT_ID } from '../constants';

export const HomeTab = ({
    currentLedgerMonth, changeMonthStep,
    homeFilter, setHomeFilter,
    transactions, accounts, exchangeRates,
    stats, homeInsight, groupedTransactions,
    openTxModal, onDuplicateTx, requestDeleteTx, getCategoryIcon, handleUndoRepayment,
    setModal,
    isPrivacyMode
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const trimmedQuery = searchQuery.trim();
    const isSearching = trimmedQuery.length > 0;
    const fmt = (val) => maskAmt(val, isPrivacyMode);

    const searchResult = useMemo(() => {
        if (!isSearching) return null;
        const q = trimmedQuery.toLowerCase();

        const matched = transactions.filter(tx => {
            const fromAcc = accounts.find(a => a.id === tx.accountId);
            const toAcc = accounts.find(a => a.id === tx.toAccountId);

            if (homeFilter === 'inout' && tx.type !== 'expense' && tx.type !== 'income') return false;
            if (homeFilter === 'invest') {
                if (tx.type === 'transfer') {
                    if (!((fromAcc && fromAcc.type === 'invest') || (toAcc && toAcc.type === 'invest'))) return false;
                } else if (!((tx.category && tx.category.includes('投資')) || (fromAcc && fromAcc.type === 'invest'))) {
                    return false;
                }
            }
            if (homeFilter === 'transfer') {
                if (tx.type !== 'transfer') return false;
                const isInvest = (fromAcc && fromAcc.type === 'invest') || (toAcc && toAcc.type === 'invest');
                if (isInvest) return false;
            }

            const haystack = [
                tx.note,
                tx.category,
                tx.subCategory,
                tx.debtor,
                tx.date,
                tx.stockTrade?.symbol,
                fromAcc?.name,
                toAcc?.name
            ].filter(Boolean).join(' ').toLowerCase();

            return haystack.includes(q);
        });

        let totalInc = 0;
        let totalExp = 0;
        const groups = {};
        matched.forEach(tx => {
            const baseAmt = getBaseAmt(tx, accounts, exchangeRates);
            if (tx.type === 'income') totalInc += baseAmt;
            if (tx.type === 'expense') totalExp += baseAmt;
            if (!groups[tx.date]) groups[tx.date] = [];
            groups[tx.date].push(tx);
        });

        return {
            count: matched.length,
            totalInc,
            totalExp,
            grouped: Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]))
        };
    }, [isSearching, trimmedQuery, transactions, accounts, exchangeRates, homeFilter]);

    const displayGroups = isSearching ? searchResult.grouped : groupedTransactions;

    return (
        <div className="animate-in space-y-4">
            {/* 月份切換 + 跨月搜尋列 */}
            {!isSearching && (
                <div className="flex items-center justify-between bg-white rounded-xl p-2 shadow-sm border border-stone-200">
                    <button onClick={()=>changeMonthStep(-1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400"><Icon name="chevron-left"/></button>
                    <div className="text-center font-bold text-stone-800 text-lg">{currentLedgerMonth.replace('-','年 ')}月</div>
                    <button onClick={()=>changeMonthStep(1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400"><Icon name="chevron-right"/></button>
                </div>
            )}

            <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none">
                    <Icon name="search" size={16}/>
                </span>
                <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="跨月搜尋備註、類別、對象或股票代號..."
                    className="w-full pl-10 pr-10 py-2.5 bg-white border border-stone-200 rounded-xl text-sm font-medium text-stone-700 placeholder-stone-400 shadow-sm outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition-all"
                />
                {isSearching && (
                    <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-600 rounded-full hover:bg-stone-100"
                        aria-label="清除搜尋"
                    >
                        <Icon name="x" size={16}/>
                    </button>
                )}
            </div>
            
            {/* 漸層總覽卡片 / 跨月搜尋摘要卡片 */}
            {isSearching ? (
                <div className="rounded-xl p-5 text-white shadow-lg bg-gradient-to-br from-stone-700 to-stone-900 transition-all duration-300">
                    <div className="flex items-center justify-between mb-1">
                        <p className="text-white/75 text-xs font-bold">跨月搜尋結果：「{trimmedQuery}」</p>
                        <span className="text-xs bg-white/15 px-2 py-0.5 rounded-full font-bold tabular-nums">共 {searchResult.count} 筆</span>
                    </div>
                    <h2 className="text-3xl font-black tabular-nums mt-1">
                        {isPrivacyMode ? '$****' : `${searchResult.totalInc - searchResult.totalExp < 0 ? '-' : ''}$${safeNum(Math.abs(searchResult.totalInc - searchResult.totalExp))}`}
                    </h2>
                    <div className="flex gap-3 mt-4">
                        <div className="flex-1 p-2.5 bg-white/10 rounded-lg">
                            <p className="text-[11px] text-white/70">合計收入</p>
                            <p className="font-bold text-emerald-300 tabular-nums">+${fmt(searchResult.totalInc)}</p>
                        </div>
                        <div className="flex-1 p-2.5 bg-white/10 rounded-lg">
                            <p className="text-[11px] text-white/70">合計支出</p>
                            <p className="font-bold text-rose-300 tabular-nums">-${fmt(searchResult.totalExp)}</p>
                        </div>
                    </div>
                </div>
            ) : (() => {
                if (homeFilter === 'all' || homeFilter === 'inout') {
                    const budgetInfo = homeInsight || { budget: 0, spent: stats.exp || 0, remaining: 0, pct: 0, isOver: false, isNear: false, icon: 'thumbs-up' };
                    const barPct = Math.min(100, Math.max(0, budgetInfo.pct));
                    const barColor = budgetInfo.isOver ? 'bg-rose-500' : (budgetInfo.isNear ? 'bg-amber-400' : 'bg-emerald-500');
                    const statusIconColor = budgetInfo.isOver ? 'text-rose-500' : (budgetInfo.isNear ? 'text-amber-500' : 'text-emerald-500');
                    const statusText = budgetInfo.budget > 0
                        ? (budgetInfo.isOver
                            ? `超出月預算 $${fmt(Math.abs(budgetInfo.remaining))}`
                            : `月預算剩餘 $${fmt(budgetInfo.remaining)}`)
                        : '尚未設定月預算（點此設定）';

                    return (
                        <div className="rounded-xl p-6 text-white shadow-lg relative overflow-hidden bg-gradient-to-br from-orange-400 to-rose-600 transition-all duration-300">
                            <p className="text-white/80 text-xs mb-1">本月帳面結餘</p>
                            <h2 className="text-4xl font-black tabular-nums">${fmt(stats.inc - stats.exp)}</h2>
                            <div className="flex gap-4 mt-6">
                                <div className="flex-1 p-3 bg-white/20 rounded-lg backdrop-blur-sm"><p className="text-xs text-white/80">收入</p><p className="font-bold text-white">+${fmt(stats.inc)}</p></div>
                                <div className="flex-1 p-3 bg-white/20 rounded-lg backdrop-blur-sm"><p className="text-xs text-white/80">支出</p><p className="font-bold text-white">-${fmt(stats.exp)}</p></div>
                            </div>
                            <div
                                onClick={() => setModal && setModal('budget')}
                                className="mt-4 bg-white p-2.5 rounded-lg text-xs font-bold text-stone-700 shadow-sm space-y-1.5 cursor-pointer hover:bg-stone-50 transition-colors"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="flex items-center gap-1.5">
                                        <Icon name={budgetInfo.icon} size={14} className={statusIconColor}/>
                                        {statusText}
                                    </span>
                                    {budgetInfo.budget > 0 && (
                                        <span className="text-[11px] text-stone-400 tabular-nums shrink-0">
                                            {Math.round(budgetInfo.pct)}% / ${fmt(budgetInfo.budget)}
                                        </span>
                                    )}
                                </div>
                                {budgetInfo.budget > 0 && (
                                    <div className="h-1.5 w-full bg-stone-100 rounded-full overflow-hidden">
                                        <div className={`h-full rounded-full transition-all duration-300 ${barColor}`} style={{ width: `${barPct}%` }} />
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                } else if (homeFilter === 'invest') {
                    let investIn = 0; let investOut = 0;
                    groupedTransactions.forEach(([, txs]) => {
                        txs.forEach(tx => {
                            const baseAmt = getBaseAmt(tx, accounts, exchangeRates);
                            if (tx.type === 'expense') investIn += baseAmt;
                            else if (tx.type === 'income') investOut += baseAmt;
                            else if (tx.type === 'transfer') {
                                const fromAcc = accounts.find(a => a.id === tx.accountId);
                                const toAcc = accounts.find(a => a.id === tx.toAccountId);
                                const fromIsInv = fromAcc && fromAcc.type === 'invest';
                                const toIsInv = toAcc && toAcc.type === 'invest';
                                if (toIsInv && !fromIsInv) investIn += baseAmt; 
                                if (fromIsInv && !toIsInv) investOut += baseAmt; 
                            }
                        });
                    });
                    return (
                        <div className="rounded-xl p-6 text-white shadow-lg relative overflow-hidden bg-gradient-to-br from-indigo-500 to-purple-600 transition-all duration-300">
                            <p className="text-white/80 text-xs mb-1">本月淨投入</p>
                            <h2 className="text-4xl font-black tabular-nums">${fmt(investIn - investOut)}</h2>
                            <div className="flex gap-4 mt-6">
                                <div className="flex-1 p-3 bg-white/20 rounded-lg backdrop-blur-sm"><p className="text-xs text-white/80">轉入 / 買進</p><p className="font-bold text-white">+${fmt(investIn)}</p></div>
                                <div className="flex-1 p-3 bg-white/20 rounded-lg backdrop-blur-sm"><p className="text-xs text-white/80">轉出 / 收益</p><p className="font-bold text-white">-${fmt(investOut)}</p></div>
                            </div>
                        </div>
                    );
                } else if (homeFilter === 'transfer') {
                    let transferTotal = 0; let count = 0;
                    groupedTransactions.forEach(([, txs]) => {
                        txs.forEach(tx => { transferTotal += getBaseAmt(tx, accounts, exchangeRates); count++; });
                    });
                    return (
                        <div className="rounded-xl p-6 text-white shadow-lg relative overflow-hidden bg-gradient-to-br from-slate-400 to-slate-600 transition-all duration-300">
                            <p className="text-white/80 text-xs mb-1">本月轉帳總額</p>
                            <h2 className="text-4xl font-black tabular-nums">${fmt(transferTotal)}</h2>
                            <div className="mt-6 flex justify-between items-center text-sm bg-white/20 p-3 rounded-lg backdrop-blur-sm">
                                <span className="font-bold text-white">共 {count} 筆純轉帳紀錄</span>
                            </div>
                        </div>
                    );
                }
                return null;
            })()}
            
            {/* 篩選按鈕 */}
            <div className="flex bg-stone-200/60 p-1 rounded-xl mb-4">
                <button onClick={() => setHomeFilter('all')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${homeFilter === 'all' ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}>全部</button>
                <button onClick={() => setHomeFilter('inout')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${homeFilter === 'inout' ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}>收支</button>
                <button onClick={() => setHomeFilter('invest')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${homeFilter === 'invest' ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}>投資</button>
                <button onClick={() => setHomeFilter('transfer')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${homeFilter === 'transfer' ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}>轉帳</button>
            </div>
            
            {/* 每日交易列表 */}
            <div className="space-y-4">
                {displayGroups.length === 0 ? (
                    <div className="text-center py-16 text-stone-400 text-sm border-2 border-dashed border-stone-200 rounded-xl bg-white">
                        {isSearching ? `找不到符合「${trimmedQuery}」的交易紀錄` : '本月尚無紀錄'}
                    </div> 
                ) : (
                    <React.Fragment>
                        {displayGroups.map(([date, txs]) => {
                            let dailyExp = 0; let dailyInc = 0;
                            txs.forEach(t => {
                                const amt = getBaseAmt(t, accounts, exchangeRates);
                                if (t.type === 'expense') dailyExp += amt;
                                if (t.type === 'income') dailyInc += amt;
                            });
                            return (
                                <div key={date} className="animate-in slide-in-from-bottom mb-6">
                                    <div className="flex justify-between items-end mb-2 px-2">
                                        <div className="flex items-baseline gap-2">
                                            <span className="text-xl font-black text-stone-800 tabular-nums">{date.replace(/-/g, '/')}</span>
                                            <span className="text-sm font-bold text-stone-400">{getDayOfWeek(date)}</span>
                                        </div>
                                        <div className="text-xs font-bold flex gap-3">
                                            {dailyInc > 0 && <span className="text-emerald-500">收入: {fmt(dailyInc)}</span>}
                                            {dailyExp > 0 && <span className="text-stone-500">支出: {fmt(dailyExp)}</span>}
                                        </div>
                                    </div>
                                    
                                    <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
                                        {txs.map((tx, idx) => {
                                            const acc = accounts.find(a => a.id === tx.accountId);
                                            let accName = acc ? acc.name : (tx.accountId === OFFSET_ACCOUNT_ID ? '抵扣' : '未知');
                                            if (tx.type === 'transfer' && tx.toAccountId) {
                                                const toAcc = accounts.find(a => a.id === tx.toAccountId);
                                                accName += ` ➝ ${toAcc ? toAcc.name : '未知'}`;
                                            }
                                            
                                            let amountColor = "text-stone-800"; let sign = ""; let iconBg = "bg-stone-100 text-stone-500";
                                            if (tx.type === 'income' || tx.type === 'repayment') { amountColor = "text-emerald-500"; sign = "+"; iconBg = "bg-emerald-50 text-emerald-500"; } 
                                            else if (tx.type === 'expense') { amountColor = "text-stone-800"; sign = ""; iconBg = "bg-stone-100 text-stone-600"; } 
                                            else if (tx.type === 'advance') { amountColor = "text-indigo-500"; sign = ""; iconBg = "bg-indigo-50 text-indigo-500"; } 
                                            else if (tx.type === 'transfer') { amountColor = "text-stone-400"; sign = ""; iconBg = "bg-slate-50 text-slate-400"; }

                                            const isForeign = acc && acc.currency !== 'TWD';
                                            const baseAmt = getBaseAmt(tx, accounts, exchangeRates);

                                            return (
                                                <div key={tx.id} onClick={() => openTxModal(tx.type, tx)} className={`p-4 flex justify-between items-center cursor-pointer hover:bg-stone-50 transition-colors ${idx !== txs.length - 1 ? 'border-b border-stone-100' : ''}`}>
                                                    <div className="flex items-center gap-4 overflow-hidden">
                                                        <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${iconBg}`}>
                                                            <Icon name={getCategoryIcon(tx.category, tx.type)} size={22}/>
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                                                                <p className="font-bold text-lg text-stone-800 truncate">
                                                                    {tx.type === 'advance' ? `代墊: ${tx.debtor}` : (tx.category || '未分類')}
                                                                    {tx.subCategory && <span className="text-sm font-bold text-stone-400 ml-1.5">({tx.subCategory})</span>}
                                                                </p>
                                                                {tx.type === 'advance' && <span className="text-[10px] bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded font-bold shrink-0">代墊</span>}
                                                                {tx.type === 'repayment' && <span className="text-[10px] bg-emerald-100 text-emerald-600 px-1.5 py-0.5 rounded font-bold shrink-0">收回代墊</span>}
                                                                {tx.type === 'transfer' && <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-bold shrink-0">轉帳</span>}
                                                                {tx.stockTrade && (
                                                                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 tabular-nums ${tx.stockTrade.action === 'buy' ? 'bg-indigo-50 text-indigo-600 border border-indigo-100' : 'bg-amber-50 text-amber-700 border border-amber-100'}`}>
                                                                        {tx.stockTrade.symbol} {tx.stockTrade.action === 'buy' ? '+' : '-'}{safeNum(tx.stockTrade.shares)}股
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="text-sm text-stone-500 truncate flex items-center gap-1.5">
                                                                <span className="font-medium text-stone-400">{accName}</span>
                                                                {tx.note && <span className="text-stone-300">|</span>}
                                                                <span>{tx.note}</span>
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="text-right shrink-0 ml-3 flex flex-col items-end justify-center">
                                                        <div className="text-right">
                                                            <p className={`text-xl font-black tabular-nums ${amountColor}`}>
                                                                {sign}{fmt(isForeign ? baseAmt : tx.amount)}
                                                            </p>
                                                            {isForeign && <p className="text-[11px] text-stone-400 mt-0.5 font-bold">({acc.currency} {fmt(tx.amount)})</p>}
                                                        </div>
                                                        
                                                        <div className="mt-1.5 flex items-center justify-end gap-1">
                                                            {tx.type === 'repayment' ? (
                                                                <button onClick={(e)=>{e.stopPropagation(); handleUndoRepayment(tx);}} className="text-stone-300 hover:text-blue-500 p-1 transition-colors" title="還原此筆還款">
                                                                    <Icon name="rotate-ccw" size={15}/>
                                                                </button>
                                                            ) : (
                                                                <React.Fragment>
                                                                    {onDuplicateTx && (
                                                                        <button
                                                                            onClick={(e)=>{e.stopPropagation(); onDuplicateTx(tx);}}
                                                                            className="text-stone-300 hover:text-amber-500 p-1 transition-colors"
                                                                            title="複製再記一筆"
                                                                        >
                                                                            <Icon name="copy" size={14}/>
                                                                        </button>
                                                                    )}
                                                                    <button onClick={(e)=>{e.stopPropagation(); requestDeleteTx(tx);}} className="text-stone-300 hover:text-rose-500 p-1 transition-colors" title="刪除">
                                                                        <Icon name="trash-2" size={15}/>
                                                                    </button>
                                                                </React.Fragment>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </React.Fragment>
                )}
            </div>
        </div>
    );
};
