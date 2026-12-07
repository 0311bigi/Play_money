import { useState, useMemo } from 'react';
import { Icon } from '../components/Icon';
import { TransactionList } from '../components/TransactionList';
import { maskAmt, getLocalToday } from '../utils';

export const AccountDetailPage = ({
    viewingAccount,
    setViewingAccount,
    accountDetailMonth,
    changeDetailMonthStep,
    accountDetailData,
    accounts,
    isReconcileMode,
    setIsReconcileMode,
    finishReconcile,
    toggleReconcile,
    isPrivacyMode,
    togglePrivacyMode,
    openTxModal,
    getCategoryIcon,
    handleReorder,
    requestDeleteTx,
    onQuickPayCreditCard
}) => {
    const [onlyUnreconciled, setOnlyUnreconciled] = useState(false);

    const activeAccounts = useMemo(() => accounts.filter(a => !a.isArchived), [accounts]);
    const archivedAccounts = useMemo(() => accounts.filter(a => a.isArchived), [accounts]);

    if (!viewingAccount) return null;

    // 永遠以最新的 accounts 資料為準（確保完成對帳後「最後對帳日」立即刷新）
    const liveAccount = accounts.find(a => a.id === viewingAccount.id) || viewingAccount;

    const displayList = accountDetailData?.displayList || [];
    const totalTxCount = displayList.length;
    const reconciledTxCount = displayList.filter(t => t.isReconciled).length;
    const unreconciledTxCount = totalTxCount - reconciledTxCount;
    const isFilterActive = isReconcileMode && onlyUnreconciled;

    const handlePayCard = () => {
        const cardPrefix = String(liveAccount.name || '').trim().slice(0, 2);
        const defaultBank = (liveAccount.autoPaymentAccount && accounts.find(a => a.id === liveAccount.autoPaymentAccount && !a.isArchived))
            || (cardPrefix.length >= 2 && accounts.find(a => a.type === 'bank' && !a.isArchived && String(a.name || '').includes(cardPrefix)))
            || accounts.find(a => a.type === 'bank' && !a.isArchived)
            || accounts.find(a => a.type === 'cash' && !a.isArchived);
        const billed = accountDetailData?.creditSummary?.billedUnpaid || 0;
        const fallbackAmt = Math.max(0, -(accountDetailData?.currentBalance || 0));
        const billAmount = billed > 0 ? billed : fallbackAmt;
        onQuickPayCreditCard({
            amount: billAmount,
            accountId: defaultBank ? defaultBank.id : '',
            toAccountId: liveAccount.id,
            date: getLocalToday(),
            note: `信用卡繳款 (${accountDetailMonth})`
        });
    };

    const handleSwitchAccount = (nextAccId) => {
        const nextAcc = accounts.find(a => a.id === nextAccId);
        if (nextAcc) {
            setViewingAccount(nextAcc);
        }
    };

    return (
        <div className="animate-in slide-in-from-right">
            <header className="sticky top-0 z-20 bg-white border-b border-stone-100 px-4 sm:px-6 py-3.5 flex justify-between items-center gap-2 shadow-sm">
                <button
                    onClick={() => { setViewingAccount(null); setIsReconcileMode(false); setOnlyUnreconciled(false); }}
                    className="p-2 bg-stone-100 rounded-lg hover:bg-stone-200 shrink-0"
                    title="返回帳戶列表"
                >
                    <Icon name="arrow-left" className="text-stone-600" />
                </button>

                {/* 頂部帳戶快速切換下拉選單（方便電腦版逐戶對帳免退回重選） */}
                <div className="relative flex-1 max-w-xs mx-auto">
                    <select
                        aria-label="切換對帳帳戶"
                        value={liveAccount.id}
                        onChange={(e) => handleSwitchAccount(e.target.value)}
                        className="w-full appearance-none bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-xl pl-3.5 pr-9 py-2 font-bold text-base text-stone-800 text-center cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-rose-200 truncate"
                    >
                        <optgroup label={`使用中帳戶 (${activeAccounts.length})`}>
                            {activeAccounts.map(acc => (
                                <option key={acc.id} value={acc.id}>
                                    {acc.name} ({acc.currency}){acc.lastReconciledDate ? ` · 對帳 ${String(acc.lastReconciledDate).slice(5).replace('-', '/')}` : ''}
                                </option>
                            ))}
                        </optgroup>
                        {archivedAccounts.length > 0 && (
                            <optgroup label={`已停用帳戶 (${archivedAccounts.length})`}>
                                {archivedAccounts.map(acc => (
                                    <option key={acc.id} value={acc.id}>
                                        [停用] {acc.name} ({acc.currency})
                                    </option>
                                ))}
                            </optgroup>
                        )}
                    </select>
                    <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400">
                        <Icon name="chevron-down" size={16} />
                    </div>
                </div>

                <button
                    onClick={togglePrivacyMode}
                    title={isPrivacyMode ? '顯示金額' : '隱藏金額 (隱私模式)'}
                    className={`p-2 rounded-lg transition-colors shrink-0 ${isPrivacyMode ? 'bg-stone-800 text-white' : 'bg-stone-100 text-stone-500 hover:bg-stone-200'}`}
                >
                    <Icon name={isPrivacyMode ? 'eye-off' : 'eye'} size={18} />
                </button>
            </header>

            <div className="p-4 space-y-4">
                <div className="flex flex-col bg-white rounded-xl p-2 shadow-sm border border-stone-200">
                    <div className="flex items-center justify-between w-full">
                        <button onClick={() => changeDetailMonthStep(-1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400">
                            <Icon name="chevron-left" />
                        </button>
                        <div className="text-center">
                            <div className="font-bold text-stone-800 text-lg">{accountDetailMonth.replace('-', '年 ')}月</div>
                            {accountDetailData?.cycleRange && (
                                <div className="text-[11px] text-stone-500 font-bold bg-stone-100 px-2.5 py-0.5 rounded-full mt-1">
                                    帳單週期: {accountDetailData.cycleRange}
                                </div>
                            )}
                        </div>
                        <button onClick={() => changeDetailMonthStep(1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400">
                            <Icon name="chevron-right" />
                        </button>
                    </div>
                </div>

                <div className="bg-stone-800 rounded-xl p-6 text-white shadow-lg">
                    <div className="flex justify-between items-start mb-4">
                        <div>
                            <p className="text-xs text-stone-400 mb-1">當前餘額（截至今日）</p>
                            <h2 className="text-3xl font-black tabular-nums">
                                ${maskAmt(accountDetailData?.currentBalance, isPrivacyMode)}
                                <span className="text-xs text-stone-400 font-normal ml-1.5">{liveAccount.currency}</span>
                            </h2>
                        </div>

                        {liveAccount.type === 'credit' && (
                            <button
                                onClick={handlePayCard}
                                className="bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-2 rounded-lg transition-colors flex items-center gap-1.5 border border-white/20"
                            >
                                <Icon name="check-circle" size={16} className="text-emerald-400" /> 一鍵繳款
                            </button>
                        )}
                    </div>

                    {liveAccount.type === 'credit' && accountDetailData?.creditSummary && (
                        <div className="grid grid-cols-3 gap-2 text-center text-xs mb-3 pb-3 border-b border-white/10">
                            <div className="bg-rose-500/20 border border-rose-400/20 p-2 rounded-lg">
                                <p className="text-rose-200/80 mb-0.5 text-[10px]">已出帳待繳</p>
                                <p className="font-black text-rose-300 tabular-nums">${maskAmt(accountDetailData.creditSummary.billedUnpaid, isPrivacyMode)}</p>
                            </div>
                            <div className="bg-white/10 p-2 rounded-lg">
                                <p className="text-stone-400 mb-0.5 text-[10px]">本期未出帳</p>
                                <p className="font-black text-white tabular-nums">${maskAmt(accountDetailData.creditSummary.unbilledCurrent, isPrivacyMode)}</p>
                            </div>
                            <div className="bg-amber-500/15 border border-amber-400/20 p-2 rounded-lg">
                                <p className="text-amber-200/80 mb-0.5 text-[10px]">未到期分期</p>
                                <p className="font-black text-amber-300 tabular-nums">${maskAmt(accountDetailData.creditSummary.futureInstallments, isPrivacyMode)}</p>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="bg-white/10 p-2 rounded">
                            <p className="text-stone-400 mb-1">收入</p>
                            <p className="font-bold text-emerald-400">+${maskAmt(accountDetailData?.stats?.mIncome, isPrivacyMode)}</p>
                        </div>
                        <div className="bg-white/10 p-2 rounded">
                            <p className="text-stone-400 mb-1">支出</p>
                            <p className="font-bold text-rose-400">-${maskAmt(accountDetailData?.stats?.mExpense, isPrivacyMode)}</p>
                        </div>
                        <div className="bg-white/10 p-2 rounded">
                            <p className="text-stone-400 mb-1">轉帳</p>
                            <p className={`font-bold ${(accountDetailData?.stats?.mTrans || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {!isPrivacyMode && (accountDetailData?.stats?.mTrans || 0) > 0 ? '+' : ''}{maskAmt(accountDetailData?.stats?.mTrans, isPrivacyMode)}
                            </p>
                        </div>
                    </div>

                    <div className="mt-4 pt-4 border-t border-white/10 flex justify-between items-center gap-2 flex-wrap">
                        <div className="text-xs text-white/70 flex items-center gap-1.5">
                            <Icon name="calendar-check" size={14} /> 最後對帳: {liveAccount.lastReconciledDate || '尚未對帳'}
                        </div>
                        {isReconcileMode ? (
                            <div className="flex gap-2">
                                <button
                                    onClick={() => { setIsReconcileMode(false); setOnlyUnreconciled(false); }}
                                    className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
                                >
                                    結束模式
                                </button>
                                <button
                                    onClick={finishReconcile}
                                    className="bg-emerald-500 hover:bg-emerald-600 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                                >
                                    <Icon name="check" size={14} />記錄今日完成對帳
                                </button>
                            </div>
                        ) : (
                            <button
                                onClick={() => setIsReconcileMode(true)}
                                className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                            >
                                <Icon name="check-square" size={14} />開啟對帳
                            </button>
                        )}
                    </div>
                </div>

                {/* 對帳模式進度列與「只看未對帳」快速篩選 */}
                {isReconcileMode && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-2 flex-wrap shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 tabular-nums">
                            <Icon name="check-square" size={16} className="text-emerald-600 shrink-0" />
                            <span>
                                本期已核對 <b className="text-emerald-700 text-sm">{reconciledTxCount} / {totalTxCount}</b> 筆
                            </span>
                            {totalTxCount > 0 && unreconciledTxCount === 0 ? (
                                <span className="bg-emerald-600 text-white text-[11px] px-2 py-0.5 rounded-full">全部核對完成 ✓</span>
                            ) : (
                                <span className="text-emerald-700/80">（尚餘 {unreconciledTxCount} 筆）</span>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => setOnlyUnreconciled(prev => !prev)}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5 shrink-0 ${
                                onlyUnreconciled
                                    ? 'bg-stone-800 text-white border-stone-800 shadow-sm'
                                    : 'bg-white text-stone-700 border-emerald-200 hover:bg-emerald-100/60'
                            }`}
                        >
                            <Icon name="filter" size={13} />
                            <span>只看未對帳 ({unreconciledTxCount})</span>
                        </button>
                    </div>
                )}

                <TransactionList
                    accountDetailData={accountDetailData}
                    isReconcileMode={isReconcileMode}
                    onlyUnreconciled={isFilterActive}
                    openTxModal={openTxModal}
                    toggleReconcile={toggleReconcile}
                    getCategoryIcon={getCategoryIcon}
                    handleReorder={handleReorder}
                    requestDeleteTx={requestDeleteTx}
                    isPrivacyMode={isPrivacyMode}
                />
                <button
                    onClick={() => openTxModal('expense')}
                    className="fixed bottom-8 right-6 bg-rose-500 text-white p-4 rounded-full shadow-xl z-30 transition-transform active:scale-95 border-4 border-stone-50"
                >
                    <Icon name="plus" size={32} />
                </button>
            </div>
        </div>
    );
};
