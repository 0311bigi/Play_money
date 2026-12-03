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
    if (!viewingAccount) return null;

    const handlePayCard = () => {
        const cardPrefix = String(viewingAccount.name || '').trim().slice(0, 2);
        const defaultBank = (viewingAccount.autoPaymentAccount && accounts.find(a => a.id === viewingAccount.autoPaymentAccount && !a.isArchived))
            || (cardPrefix.length >= 2 && accounts.find(a => a.type === 'bank' && !a.isArchived && String(a.name || '').includes(cardPrefix)))
            || accounts.find(a => a.type === 'bank' && !a.isArchived)
            || accounts.find(a => a.type === 'cash' && !a.isArchived);
        const billed = accountDetailData?.creditSummary?.billedUnpaid || 0;
        const fallbackAmt = Math.max(0, -(accountDetailData?.currentBalance || 0));
        const billAmount = billed > 0 ? billed : fallbackAmt;
        onQuickPayCreditCard({
            amount: billAmount,
            accountId: defaultBank ? defaultBank.id : '',
            toAccountId: viewingAccount.id,
            date: getLocalToday(),
            note: `信用卡繳款 (${accountDetailMonth})`
        });
    };

    return (
        <div className="animate-in slide-in-from-right">
            <header className="sticky top-0 z-20 bg-white border-b border-stone-100 px-6 py-4 flex justify-between items-center shadow-sm">
                <button onClick={() => { setViewingAccount(null); setIsReconcileMode(false); }} className="p-2 bg-stone-100 rounded-lg hover:bg-stone-200">
                    <Icon name="arrow-left" className="text-stone-600"/>
                </button>
                <h1 className="font-bold text-lg text-stone-800">
                    {viewingAccount.name} <span className="text-xs text-stone-400 opacity-75">{viewingAccount.currency}</span>
                </h1>
                <button
                    onClick={togglePrivacyMode}
                    title={isPrivacyMode ? '顯示金額' : '隱藏金額 (隱私模式)'}
                    className={`p-2 rounded-lg transition-colors ${isPrivacyMode ? 'bg-stone-800 text-white' : 'bg-stone-100 text-stone-500 hover:bg-stone-200'}`}
                >
                    <Icon name={isPrivacyMode ? 'eye-off' : 'eye'} size={18}/>
                </button>
            </header>

            <div className="p-4 space-y-4">
                <div className="flex flex-col bg-white rounded-xl p-2 shadow-sm border border-stone-200">
                    <div className="flex items-center justify-between w-full">
                        <button onClick={() => changeDetailMonthStep(-1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400">
                            <Icon name="chevron-left"/>
                        </button>
                        <div className="text-center">
                            <div className="font-bold text-stone-800 text-lg">{accountDetailMonth.replace('-', '年 ')}月</div>
                            {accountDetailData?.cycleRange && (
                                <div className="text-[10px] text-stone-400 font-bold bg-stone-100 px-2 py-0.5 rounded-full mt-1">
                                    帳單週期: {accountDetailData.cycleRange}
                                </div>
                            )}
                        </div>
                        <button onClick={() => changeDetailMonthStep(1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400">
                            <Icon name="chevron-right"/>
                        </button>
                    </div>
                </div>

                <div className="bg-stone-800 rounded-xl p-6 text-white shadow-lg">
                    <div className="flex justify-between items-start mb-4">
                        <div>
                            <p className="text-xs text-stone-400 mb-1">當前餘額（截至今日）</p>
                            <h2 className="text-3xl font-black tabular-nums">${maskAmt(accountDetailData?.currentBalance, isPrivacyMode)}</h2>
                        </div>

                        {viewingAccount.type === 'credit' && (
                            <button
                                onClick={handlePayCard}
                                className="bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-2 rounded-lg transition-colors flex items-center gap-1.5 border border-white/20"
                            >
                                <Icon name="check-circle" size={16} className="text-emerald-400" /> 一鍵繳款
                            </button>
                        )}
                    </div>

                    {viewingAccount.type === 'credit' && accountDetailData?.creditSummary && (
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

                    <div className="mt-4 pt-4 border-t border-white/10 flex justify-between items-center">
                        <div className="text-xs text-white/60 flex items-center gap-1">
                            <Icon name="calendar-check" size={14}/> 最後對帳: {viewingAccount.lastReconciledDate || '尚未對帳'}
                        </div>
                        {isReconcileMode ? (
                            <div className="flex gap-2">
                                <button onClick={() => setIsReconcileMode(false)} className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors">取消</button>
                                <button onClick={finishReconcile} className="bg-emerald-500 hover:bg-emerald-600 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors">
                                    <Icon name="check" size={14}/>完成對帳
                                </button>
                            </div>
                        ) : (
                            <button onClick={() => setIsReconcileMode(true)} className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors">
                                <Icon name="check-square" size={14}/>開啟對帳
                            </button>
                        )}
                    </div>
                </div>

                <TransactionList
                    accountDetailData={accountDetailData}
                    isReconcileMode={isReconcileMode}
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
