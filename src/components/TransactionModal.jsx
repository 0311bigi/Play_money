import React, { useState, useMemo } from 'react';
import { Icon } from './Icon';
import {
    safeNum,
    normalizeHoldings,
    decomposeSettlementLegs,
    evaluateAmountExpression,
    addMonths,
    getLocalToday,
    createDefaultInstallment,
    buildInstallmentSchedule
} from '../utils';

export const TransactionModal = ({
    txForm, setTxForm, editingTx,
    categories, accounts, exchangeRates, stats,
    isOffset, setIsOffset, offsetTargetId, setOffsetTargetId,
    installment, setInstallment,
    relatedInstallmentTxs = [], onSaveInstallmentGroup,
    isAdvanceSplit, setIsAdvanceSplit, splitData,
    recentDebtors = [], onPickRecentDebtor,
    stockForm, setStockForm,
    redeemSplit, setRedeemSplit,
    settlementLegs, setSettlementLegs,
    updateAdvanceRow, removeAdvanceRow, addAdvanceRow,
    handleTxSave, onDuplicateTx,
    setModal, setEditingCategory, setEditingCategoryType
}) => {
    const [showScheduleOverride, setShowScheduleOverride] = useState(null);
    const [isBatchEditingGroup, setIsBatchEditingGroup] = useState(false);
    const [batchFeeRecordType, setBatchFeeRecordType] = useState('merge');
    const [batchRows, setBatchRows] = useState(() =>
        (relatedInstallmentTxs || []).map(tx => ({
            id: tx.id,
            date: tx.date || getLocalToday(),
            amount: tx.amount !== undefined && tx.amount !== null ? String(tx.amount) : '',
            extraFee: '',
            note: tx.note || '',
            isReconciled: !!tx.isReconciled,
            isInstallmentFee: !!tx.isInstallmentFee
        }))
    );

    const isEditingInstallmentGroup = Boolean(editingTx && relatedInstallmentTxs.length > 1 && onSaveInstallmentGroup);

    const parsedTopAmt = useMemo(() => {
        const evalStr = evaluateAmountExpression(txForm.amount);
        const n = parseFloat(evalStr);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }, [txForm.amount]);

    const currentPeriods = Math.min(36, Math.max(2, parseInt(installment?.periods, 10) || 3));
    const instFeeMode = installment?.feeMode || 'none';
    const instFeeAmount = installment?.feeAmount || 0;
    const instRemainderOn = installment?.remainderOn || 'first';
    const instCustomRows = installment?.customRows;

    const autoSchedule = useMemo(() => buildInstallmentSchedule({
        totalAmount: parsedTopAmt,
        periods: currentPeriods,
        feeMode: instFeeMode,
        feeAmount: instFeeAmount,
        remainderOn: instRemainderOn
    }), [parsedTopAmt, currentPeriods, instFeeMode, instFeeAmount, instRemainderOn]);

    const activeScheduleRows = useMemo(() => {
        if (Array.isArray(instCustomRows) && instCustomRows.length === currentPeriods) {
            return instCustomRows;
        }
        return autoSchedule.map(r => ({
            principal: r.principal === 0 && parsedTopAmt === 0 ? '' : String(r.principal),
            fee: r.fee > 0 ? String(r.fee) : ''
        }));
    }, [instCustomRows, currentPeriods, autoSchedule, parsedTopAmt]);

    const scheduleTotals = useMemo(() => {
        let principalSum = 0;
        let feeSum = 0;
        activeScheduleRows.forEach(r => {
            principalSum += Math.max(0, parseFloat(r.principal) || 0);
            feeSum += Math.max(0, parseFloat(r.fee) || 0);
        });
        principalSum = parseFloat(principalSum.toFixed(2));
        feeSum = parseFloat(feeSum.toFixed(2));
        return {
            principalSum,
            feeSum,
            grandTotal: parseFloat((principalSum + feeSum).toFixed(2))
        };
    }, [activeScheduleRows]);

    const isScheduleOpen = showScheduleOverride !== null ? showScheduleOverride : (currentPeriods <= 6);

    const updateInstallmentRow = (rowIdx, field, rawVal) => {
        const baseRows = activeScheduleRows.map(r => ({ ...r }));
        baseRows[rowIdx] = { ...baseRows[rowIdx], [field]: rawVal };
        setInstallment(prev => ({
            ...createDefaultInstallment(),
            ...(prev || {}),
            enabled: true,
            periods: currentPeriods,
            customRows: baseRows
        }));
    };

    const batchTotals = useMemo(() => {
        let baseSum = 0;
        let extraFeeSum = 0;
        batchRows.forEach(r => {
            baseSum += Math.max(0, parseFloat(r.amount) || 0);
            extraFeeSum += Math.max(0, parseFloat(r.extraFee) || 0);
        });
        return {
            baseSum: parseFloat(baseSum.toFixed(2)),
            extraFeeSum: parseFloat(extraFeeSum.toFixed(2)),
            grandTotal: parseFloat((baseSum + extraFeeSum).toFixed(2))
        };
    }, [batchRows]);

    const updateBatchRow = (idx, field, val) => {
        setBatchRows(prev => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
    };
    const settlementSummary = txForm.type === 'settlement' ? decomposeSettlementLegs(settlementLegs) : null;
    const settlementCurrencies = txForm.type === 'settlement'
        ? new Set(
            (settlementLegs || [])
                .filter(l => l.accountId && parseFloat(l.amount) > 0)
                .map(l => accounts.find(a => a.id === l.accountId)?.currency || 'TWD')
        )
        : new Set();
    const hasMixedSettlementCurrency = settlementCurrencies.size > 1;
    const updateSettlementLeg = (idx, field, val) => {
        setSettlementLegs(prev => prev.map((leg, i) => (i === idx ? { ...leg, [field]: val } : leg)));
    };
    const addSettlementLeg = () => {
        setSettlementLegs(prev => [...prev, { direction: 'out', accountId: '', amount: '' }]);
    };
    const removeSettlementLeg = (idx) => {
        if (settlementLegs.length <= 2) return;
        setSettlementLegs(prev => prev.filter((_, i) => i !== idx));
    };
    const computeAutoPrincipalInSource = (holding, sellShares) => {
        if (!holding || !sellShares || sellShares <= 0) return '';
        const qty = parseFloat(holding.qty) || 0;
        if (qty <= 0) return '';
        const basisTotal = holding.cost !== null ? holding.cost : (holding.price || 0);
        if (basisTotal <= 0) return '';
        const ratio = Math.min(1, sellShares / qty);
        return String(parseFloat((basisTotal * ratio).toFixed(2)));
    };
    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-end sm:items-center justify-center p-4">
            <div className="bg-white w-full max-w-md rounded-t-2xl sm:rounded-2xl p-6 animate-in slide-in-from-bottom max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-xl text-stone-800">{editingTx ? '編輯交易' : '記一筆'}</h3>
                    <div className="flex items-center gap-1.5">
                        {editingTx && onDuplicateTx && editingTx.type !== 'repayment' && (
                            <button
                                type="button"
                                onClick={() => onDuplicateTx(editingTx)}
                                className="text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-100 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                            >
                                <Icon name="copy" size={12}/> 再記一筆
                            </button>
                        )}
                        <span className="text-[10px] text-stone-400 bg-stone-100 px-2 py-1 rounded-md font-bold tracking-wider">支援計算機功能</span>
                    </div>
                </div>

                {editingTx?.stockTrade && (
                    <div className="mb-3 p-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-700 flex items-start gap-2">
                        <Icon name="trending-up" size={14} className="mt-0.5 shrink-0"/>
                        <span>
                            已連動持倉：<b>{editingTx.stockTrade.symbol}</b> {editingTx.stockTrade.action === 'buy' ? '買進' : '賣出'} {safeNum(editingTx.stockTrade.shares)} 股（編輯不會重複加減股數；如需變更請刪除重記或至「持倉與市值管理」調整）
                        </span>
                    </div>
                )}
                
                {txForm.type === 'settlement' ? (
                    <div className="mb-4 p-4 rounded-xl bg-stone-50 border border-stone-200/80 text-center">
                        <p className="text-xs font-bold text-stone-400 mb-1">
                            {settlementSummary.net < 0 ? '本次實際淨支出' : settlementSummary.net > 0 ? '本次實際淨收入' : '純過水（無個人損益）'}
                        </p>
                        <div className={`text-3xl font-black tabular-nums ${settlementSummary.net < 0 ? 'text-rose-600' : settlementSummary.net > 0 ? 'text-emerald-600' : 'text-stone-700'}`}>
                            {settlementSummary.net > 0 ? '+' : settlementSummary.net < 0 ? '-' : ''}${safeNum(Math.abs(settlementSummary.net))}
                        </div>
                        <div className="mt-1.5 flex justify-center gap-4 text-[11px] font-bold tabular-nums">
                            <span className="text-emerald-600">總收 +${safeNum(settlementSummary.totalIn)}</span>
                            <span className="text-rose-500">總付 -${safeNum(settlementSummary.totalOut)}</span>
                        </div>
                    </div>
                ) : (
                    <React.Fragment>
                        <input 
                            type="text" 
                            inputMode="decimal" 
                            className="w-full text-4xl font-black mb-2 outline-none tabular-nums text-stone-800 placeholder-stone-300 bg-transparent" 
                            placeholder="0" 
                            value={txForm.amount} 
                            onChange={e => {
                                let val = e.target.value.replace(/[．。]/g, '.');
                                val = val.replace(/[^0-9+\-*/.]/g, ''); 
                                val = val.replace(/\.{2,}/g, '.');
                                setTxForm({...txForm, amount: val});
                            }} 
                            onBlur={() => {
                                const evaluated = evaluateAmountExpression(txForm.amount);
                                if (evaluated !== txForm.amount) setTxForm({ ...txForm, amount: evaluated });
                            }}
                            autoFocus 
                        />
                        
                        <div className="flex gap-1.5 mb-4">
                            {['+', '-', '*', '/', '.'].map(op => (
                                <button 
                                    key={op}
                                    onClick={() => {
                                        let newVal = (txForm.amount || '') + op;
                                        newVal = newVal.replace(/([+\-*/.])\1+/g, '$1');
                                        setTxForm({...txForm, amount: newVal});
                                    }}
                                    className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-600 py-1.5 rounded-lg font-black text-lg transition-colors active:scale-95"
                                >
                                    {op === '*' ? '×' : op === '/' ? '÷' : op}
                                </button>
                            ))}
                            <button 
                                onClick={() => {
                                    const evaluated = evaluateAmountExpression(txForm.amount);
                                    if (evaluated !== txForm.amount) setTxForm({ ...txForm, amount: evaluated });
                                }}
                                className="flex-[1.5] bg-emerald-100 hover:bg-emerald-200 text-emerald-600 py-1.5 rounded-lg font-black text-lg transition-colors active:scale-95"
                            >
                                =
                            </button>
                        </div>
                    </React.Fragment>
                )}
                
                <div className={`grid ${editingTx ? 'grid-cols-3' : 'grid-cols-4'} gap-1.5 mb-4`}>
                    <button 
                        onClick={()=>{
                            setTxForm({...txForm, type:'expense', category: categories['expense']?.[0]?.name || '', toAccountId: '', toAmount: ''});
                            setStockForm({ enabled: false, symbol: '', shares: '' });
                            setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
                        }} 
                        className={`p-2.5 rounded-lg font-bold text-sm transition-colors ${txForm.type==='expense'?'bg-rose-100 text-rose-600':'bg-stone-100 text-stone-500'}`}
                    >
                        支出
                    </button>
                    <button 
                        onClick={()=>{
                            setTxForm({...txForm, type:'income', category: categories['income']?.[0]?.name || '', toAccountId: '', toAmount: ''});
                            setInstallment(createDefaultInstallment());
                            setIsAdvanceSplit(false);
                            setStockForm({ enabled: false, symbol: '', shares: '' });
                            setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
                        }} 
                        className={`p-2.5 rounded-lg font-bold text-sm transition-colors ${txForm.type==='income'?'bg-emerald-100 text-emerald-600':'bg-stone-100 text-stone-500'}`}
                    >
                        收入
                    </button>
                    <button 
                        onClick={()=>{
                            setTxForm({...txForm, type:'transfer', category: '轉帳'});
                            setInstallment(createDefaultInstallment());
                            setIsAdvanceSplit(false);
                            setStockForm({ enabled: false, symbol: '', shares: '' });
                            setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
                        }} 
                        className={`p-2.5 rounded-lg font-bold text-sm transition-colors ${txForm.type==='transfer'?'bg-slate-200 text-slate-700':'bg-stone-100 text-stone-500'}`}
                    >
                        轉帳
                    </button>
                    {!editingTx && (
                        <button 
                            onClick={()=>{
                                setTxForm({...txForm, type:'settlement', category: '', subCategory: ''});
                                setInstallment(createDefaultInstallment());
                                setIsOffset(false);
                                setIsAdvanceSplit(false);
                                setStockForm({ enabled: false, symbol: '', shares: '' });
                                setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
                            }} 
                            className={`p-2.5 rounded-lg font-bold text-sm transition-colors ${txForm.type==='settlement'?'bg-amber-100 text-amber-700':'bg-stone-100 text-stone-500'}`}
                        >
                            結算
                        </button>
                    )}
                </div>
                
                <div className="space-y-4">
                    {txForm.type === 'settlement' ? (
                        <div className="space-y-3">
                            <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200/80 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-stone-500">實際發生的各帳戶進出（代收代付）</span>
                                    <span className="text-[10px] text-stone-400">點「收/付」切換</span>
                                </div>
                                {settlementLegs.map((leg, idx) => (
                                    <div key={idx} className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => updateSettlementLeg(idx, 'direction', leg.direction === 'in' ? 'out' : 'in')}
                                            className={`px-2.5 py-2 rounded-lg text-xs font-black shrink-0 border transition-colors ${leg.direction === 'in' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-600 border-rose-200'}`}
                                        >
                                            {leg.direction === 'in' ? '收 +' : '付 -'}
                                        </button>
                                        <select
                                            className="flex-1 min-w-0 bg-white p-2 rounded-lg text-sm font-bold text-stone-700 border border-stone-200 outline-none focus:border-amber-400"
                                            value={leg.accountId}
                                            onChange={e => updateSettlementLeg(idx, 'accountId', e.target.value)}
                                        >
                                            <option value="">選擇帳戶</option>
                                            {accounts.filter(a => !a.isArchived).map(a => (
                                                <option key={a.id} value={a.id}>{a.name}{a.currency !== 'TWD' ? ` (${a.currency})` : ''}</option>
                                            ))}
                                        </select>
                                        <input
                                            type="number"
                                            step="any"
                                            placeholder="金額"
                                            className="w-24 p-2 bg-white rounded-lg text-sm font-bold text-right tabular-nums border border-stone-200 outline-none focus:border-amber-400"
                                            value={leg.amount}
                                            onChange={e => updateSettlementLeg(idx, 'amount', e.target.value)}
                                        />
                                        {settlementLegs.length > 2 && (
                                            <button type="button" onClick={() => removeSettlementLeg(idx)} className="text-stone-300 hover:text-rose-500 p-1 shrink-0">
                                                <Icon name="x" size={16}/>
                                            </button>
                                        )}
                                    </div>
                                ))}
                                <button
                                    type="button"
                                    onClick={addSettlementLeg}
                                    className="w-full py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg border border-dashed border-amber-200 flex items-center justify-center gap-1 transition-colors"
                                >
                                    <Icon name="plus" size={14}/> 新增一筆帳戶進出
                                </button>
                                {hasMixedSettlementCurrency && (
                                    <p className="text-xs text-rose-600 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                                        ⚠️ 結算模式請選擇相同幣別的帳戶
                                    </p>
                                )}
                            </div>

                            {/* 淨損益不為 0 時，顯示對應的支出或收入類別 */}
                            {settlementSummary.net !== 0 && (() => {
                                const netCatType = settlementSummary.net < 0 ? 'expense' : 'income';
                                const catList = categories[netCatType] || [];
                                const activeCatName = catList.some(c => c.name === txForm.category)
                                    ? txForm.category
                                    : (catList[0]?.name || '');
                                const currentCat = catList.find(c => c.name === activeCatName);
                                return (
                                    <div className="space-y-2.5">
                                        <p className="text-xs font-bold text-stone-500 ml-1">
                                            淨{netCatType === 'expense' ? '支出' : '收入'}分類
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {catList.map(c => (
                                                <button
                                                    key={c.name}
                                                    type="button"
                                                    onClick={() => setTxForm({ ...txForm, category: c.name, subCategory: '' })}
                                                    className={`whitespace-nowrap px-3 py-1.5 rounded-full font-bold text-xs transition-all flex items-center gap-1 shadow-sm ${
                                                        activeCatName === c.name
                                                        ? 'bg-stone-800 text-white'
                                                        : 'bg-white border border-stone-200 text-stone-500 hover:bg-stone-50'
                                                    }`}
                                                >
                                                    <Icon name={c.icon} size={14} />
                                                    {c.name}
                                                </button>
                                            ))}
                                        </div>
                                        {currentCat && currentCat.subs && currentCat.subs.length > 0 && (
                                            <div className="grid grid-cols-3 gap-1.5">
                                                {currentCat.subs.map(s => (
                                                    <button
                                                        key={s}
                                                        type="button"
                                                        onClick={() => setTxForm({ ...txForm, category: activeCatName, subCategory: txForm.subCategory === s ? '' : s })}
                                                        className={`p-2 rounded-xl text-xs font-bold border transition-all truncate ${
                                                            txForm.subCategory === s
                                                            ? 'bg-rose-50 text-rose-600 border-rose-200'
                                                            : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                                                        }`}
                                                    >
                                                        {s}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* 自動拆帳預覽 */}
                            {(settlementSummary.transfers.length > 0 || settlementSummary.expenses.length > 0 || settlementSummary.incomes.length > 0) && (
                                <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl space-y-1.5">
                                    <p className="text-[11px] font-bold text-amber-800">系統將自動拆解為（不灌水報表）：</p>
                                    {settlementSummary.transfers.map((tr, i) => {
                                        const fromName = accounts.find(a => a.id === tr.fromAccountId)?.name || '未知';
                                        const toName = accounts.find(a => a.id === tr.toAccountId)?.name || '未知';
                                        return (
                                            <div key={`tr-${i}`} className="text-xs text-stone-600 flex justify-between tabular-nums">
                                                <span>🔁 轉帳：{fromName} ➝ {toName}</span>
                                                <span className="font-bold">${safeNum(tr.amount)}</span>
                                            </div>
                                        );
                                    })}
                                    {settlementSummary.expenses.map((ex, i) => {
                                        const accName = accounts.find(a => a.id === ex.accountId)?.name || '未知';
                                        return (
                                            <div key={`ex-${i}`} className="text-xs text-rose-600 flex justify-between font-bold tabular-nums">
                                                <span>💸 支出：{accName}</span>
                                                <span>-${safeNum(ex.amount)}</span>
                                            </div>
                                        );
                                    })}
                                    {settlementSummary.incomes.map((inc, i) => {
                                        const accName = accounts.find(a => a.id === inc.accountId)?.name || '未知';
                                        return (
                                            <div key={`inc-${i}`} className="text-xs text-emerald-600 flex justify-between font-bold tabular-nums">
                                                <span>💰 收入：{accName}</span>
                                                <span>+${safeNum(inc.amount)}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    ) : txForm.type === 'transfer' ? (
                        <div className="flex flex-col gap-2 bg-stone-50 p-4 rounded-xl border border-stone-100">
                            <div className="w-full">
                                <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">從 轉出</label>
                                <select
                                    className="w-full bg-white p-3 rounded-lg font-bold text-stone-800 border border-stone-200 shadow-sm outline-none focus:border-blue-400"
                                    value={txForm.accountId}
                                    onChange={e => {
                                        setTxForm({ ...txForm, accountId: e.target.value });
                                        setStockForm({ enabled: false, symbol: '', shares: '' });
                                        setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
                                    }}
                                >
                                    <option value="">選擇帳戶</option>
                                    {accounts.filter(a => !a.isArchived || a.id === txForm.accountId).map(a=><option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
                                </select>
                            </div>                                            
                            <div className="flex justify-center -my-1 z-10 relative">
                                <div className="bg-stone-200 rounded-full p-1 border-2 border-white">
                                    <Icon name="arrow-down" size={16} className="text-stone-500"/>
                                </div>
                            </div>
                            <div className="w-full">
                                <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">轉入 至</label>
                                <select
                                    className="w-full bg-white p-3 rounded-lg font-bold text-stone-800 border border-stone-200 shadow-sm outline-none focus:border-blue-400"
                                    value={txForm.toAccountId}
                                    onChange={e => {
                                        setTxForm({ ...txForm, toAccountId: e.target.value });
                                        setStockForm({ enabled: false, symbol: '', shares: '' });
                                        setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
                                    }}
                                >
                                    <option value="">選擇帳戶</option>
                                    {accounts.filter(a => !a.isArchived || a.id === txForm.toAccountId).map(a=><option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
                                </select>
                            </div>                                            
                            {(() => {
                                const sourceAcc = accounts.find(a => a.id === txForm.accountId);
                                const targetAcc = accounts.find(a => a.id === txForm.toAccountId);
                                const isDiffCurrency = sourceAcc && targetAcc && sourceAcc.currency !== targetAcc.currency;
                                const isBuyInvest = !editingTx && targetAcc && targetAcc.type === 'invest';
                                const isSellInvest = !editingTx && !isBuyInvest && sourceAcc && sourceAcc.type === 'invest';
                                const investAcc = isBuyInvest ? targetAcc : (isSellInvest ? sourceAcc : null);
                                const investHoldings = investAcc ? normalizeHoldings(investAcc.holdings || []) : [];
                                const investTradeAmt = isBuyInvest
                                    ? (isDiffCurrency && parseFloat(txForm.toAmount) > 0 ? parseFloat(txForm.toAmount) : (parseFloat(txForm.amount) || 0))
                                    : (parseFloat(txForm.amount) || 0);
                                const sharesNum = parseFloat(stockForm.shares) || 0;
                                const avgTradePrice = (sharesNum > 0 && investTradeAmt > 0) ? (investTradeAmt / sharesNum) : 0;
                                const selectedSellHolding = isSellInvest ? investHoldings.find(h => h.symbol === stockForm.symbol) : null;
                                const sellProfitInSource = (parseFloat(txForm.amount) || 0) - (parseFloat(redeemSplit?.principalAmount) || 0);
                                const activeProfitCat = (categories.income || []).some(c => c.name === redeemSplit?.profitCategory)
                                    ? redeemSplit.profitCategory
                                    : ((categories.income || []).find(c => c.name === '投資')?.name || categories.income?.[0]?.name || '');
                                const activeLossCat = (categories.expense || []).some(c => c.name === redeemSplit?.lossCategory)
                                    ? redeemSplit.lossCategory
                                    : ((categories.expense || []).find(c => c.name === '投資')?.name || categories.expense?.[0]?.name || '');

                                return (
                                    <React.Fragment>
                                        {isDiffCurrency && (() => {
                                            const rate = (parseFloat(txForm.amount) && parseFloat(txForm.toAmount)) ? (parseFloat(txForm.amount) / parseFloat(txForm.toAmount)).toFixed(2) : '-';
                                            return (
                                                <div className="w-full pt-3 mt-1 border-t border-dashed border-stone-300">
                                                    <div className="flex justify-between items-center mb-1 px-1">
                                                        <span className="text-xs font-bold text-blue-600">實際入帳金額 ({targetAcc.currency})</span>
                                                        <span className="text-[10px] text-stone-400 bg-stone-100 px-1.5 py-0.5 rounded">匯率 ≈ {rate}</span>
                                                    </div>
                                                    <input type="number" step="0.01" className="w-full p-3 bg-blue-50 rounded-lg font-bold text-blue-700 border border-blue-200 tabular-nums text-xl outline-none focus:ring-2 focus:ring-blue-200" placeholder="例如: 1000" value={txForm.toAmount || ''} onChange={e=>setTxForm({...txForm, toAmount:e.target.value})} />
                                                </div>
                                            );
                                        })()}

                                        {(isBuyInvest || isSellInvest) && (
                                            <div className="w-full pt-3 mt-1 border-t border-dashed border-indigo-200 space-y-2.5">
                                                <label className="flex items-center justify-between cursor-pointer py-1">
                                                    <span className="text-xs font-bold text-indigo-700 flex items-center gap-1.5">
                                                        <Icon name="trending-up" size={14}/>
                                                        {isBuyInvest ? '連動股票買進（自動累加股數與成本）' : '連動股票賣出（自動扣除持倉股數）'}
                                                    </span>
                                                    <input
                                                        type="checkbox"
                                                        checked={!!stockForm.enabled}
                                                        onChange={e => setStockForm({ ...stockForm, enabled: e.target.checked })}
                                                    />
                                                </label>

                                                {stockForm.enabled && (
                                                    <div className="p-3 bg-white rounded-xl border border-indigo-100 space-y-2.5 animate-in fade-in">
                                                        {isBuyInvest ? (
                                                            <React.Fragment>
                                                                {investHoldings.length > 0 && (
                                                                    <div className="flex flex-wrap gap-1.5">
                                                                        {investHoldings.map(h => (
                                                                            <button
                                                                                key={h.symbol}
                                                                                type="button"
                                                                                onClick={() => setStockForm({ ...stockForm, symbol: h.symbol })}
                                                                                className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${stockForm.symbol === h.symbol ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-indigo-50/60 text-indigo-600 border-indigo-100 hover:bg-indigo-100'}`}
                                                                            >
                                                                                {h.symbol} <span className="opacity-75 font-normal">({safeNum(h.qty)}股)</span>
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                                <div className="flex gap-2">
                                                                    <input
                                                                        placeholder="股票代號 (如 0050)"
                                                                        className="flex-1 p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold uppercase outline-none focus:border-indigo-400"
                                                                        value={stockForm.symbol || ''}
                                                                        onChange={e => setStockForm({ ...stockForm, symbol: e.target.value.toUpperCase() })}
                                                                    />
                                                                    <input
                                                                        type="number"
                                                                        step="any"
                                                                        placeholder="買進股數"
                                                                        className="w-32 p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold tabular-nums outline-none focus:border-indigo-400"
                                                                        value={stockForm.shares || ''}
                                                                        onChange={e => setStockForm({ ...stockForm, shares: e.target.value })}
                                                                    />
                                                                </div>
                                                                {avgTradePrice > 0 && (
                                                                    <div className="text-[11px] text-indigo-600 font-bold text-right tabular-nums">
                                                                        本次成交均價 ≈ {investAcc.currency} ${safeNum(avgTradePrice)} / 股
                                                                    </div>
                                                                )}
                                                            </React.Fragment>
                                                        ) : (
                                                            <React.Fragment>
                                                                {investHoldings.length === 0 ? (
                                                                    <p className="text-xs text-stone-400">此投資帳戶尚無持股紀錄</p>
                                                                ) : (
                                                                    <React.Fragment>
                                                                        <select
                                                                            className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold text-stone-700"
                                                                            value={stockForm.symbol || ''}
                                                                            onChange={e => {
                                                                                const sym = e.target.value;
                                                                                const h = investHoldings.find(item => item.symbol === sym);
                                                                                setStockForm({ ...stockForm, symbol: sym });
                                                                                if (h && sharesNum > 0 && redeemSplit?.enabled) {
                                                                                    const autoP = computeAutoPrincipalInSource(h, sharesNum);
                                                                                    if (autoP !== '') setRedeemSplit(prev => ({ ...prev, principalAmount: autoP }));
                                                                                }
                                                                            }}
                                                                        >
                                                                            <option value="">選擇賣出標的...</option>
                                                                            {investHoldings.map(h => {
                                                                                const avg = h.qty > 0 && h.cost !== null ? (h.cost / h.qty) : (h.unitPrice || 0);
                                                                                return (
                                                                                    <option key={h.symbol} value={h.symbol}>
                                                                                        {h.symbol}（持有 {safeNum(h.qty)} 股{avg > 0 ? `｜均價 $${safeNum(avg)}` : ''}）
                                                                                    </option>
                                                                                );
                                                                            })}
                                                                        </select>
                                                                        <div className="flex gap-2 items-center">
                                                                            <input
                                                                                type="number"
                                                                                step="any"
                                                                                placeholder="賣出股數"
                                                                                className="flex-1 p-2.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold tabular-nums"
                                                                                value={stockForm.shares || ''}
                                                                                onChange={e => {
                                                                                    const val = e.target.value;
                                                                                    setStockForm({ ...stockForm, shares: val });
                                                                                    const num = parseFloat(val);
                                                                                    if (selectedSellHolding && num > 0 && redeemSplit?.enabled) {
                                                                                        const autoP = computeAutoPrincipalInSource(selectedSellHolding, num);
                                                                                        if (autoP !== '') setRedeemSplit(prev => ({ ...prev, principalAmount: autoP }));
                                                                                    }
                                                                                }}
                                                                            />
                                                                            {selectedSellHolding && (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        const allStr = String(selectedSellHolding.qty);
                                                                                        setStockForm({ ...stockForm, shares: allStr });
                                                                                        if (redeemSplit?.enabled) {
                                                                                            const autoP = computeAutoPrincipalInSource(selectedSellHolding, selectedSellHolding.qty);
                                                                                            if (autoP !== '') setRedeemSplit(prev => ({ ...prev, principalAmount: autoP }));
                                                                                        }
                                                                                    }}
                                                                                    className="px-3 py-2.5 bg-indigo-50 text-indigo-600 rounded-lg text-xs font-bold hover:bg-indigo-100 shrink-0"
                                                                                >
                                                                                    全部賣出
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                        {selectedSellHolding && sharesNum > 0 && (
                                                                            <div className="text-[11px] text-stone-500 flex justify-between tabular-nums">
                                                                                <span>賣出後剩餘：{safeNum(Math.max(0, selectedSellHolding.qty - sharesNum))} 股</span>
                                                                                {avgTradePrice > 0 && <span className="text-indigo-600 font-bold">均價 ${safeNum(avgTradePrice)}</span>}
                                                                            </div>
                                                                        )}
                                                                    </React.Fragment>
                                                                )}
                                                            </React.Fragment>
                                                        )}
                                                    </div>
                                                )}

                                                {isSellInvest && (
                                                    <div className="pt-2 border-t border-dashed border-emerald-200">
                                                        <label className="flex items-center justify-between cursor-pointer py-1">
                                                            <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                                                                <Icon name="pie-chart" size={14}/>
                                                                拆算本金與已實現損益（投資贖回）
                                                            </span>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!redeemSplit?.enabled}
                                                                onChange={e => {
                                                                    const checked = e.target.checked;
                                                                    let nextPrincipal = redeemSplit?.principalAmount || '';
                                                                    if (checked && !nextPrincipal && stockForm.enabled && selectedSellHolding && sharesNum > 0) {
                                                                        nextPrincipal = computeAutoPrincipalInSource(selectedSellHolding, sharesNum);
                                                                    }
                                                                    setRedeemSplit({ ...redeemSplit, enabled: checked, principalAmount: nextPrincipal });
                                                                }}
                                                            />
                                                        </label>

                                                        {redeemSplit?.enabled && (
                                                            <div className="mt-2 p-3 bg-white rounded-xl border border-emerald-100 space-y-2.5 animate-in fade-in">
                                                                <div>
                                                                    <div className="flex items-center justify-between mb-1">
                                                                        <label className="text-xs font-bold text-stone-500">其中多少是本金 ({sourceAcc.currency})？</label>
                                                                        {stockForm.enabled && selectedSellHolding && sharesNum > 0 && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    const autoP = computeAutoPrincipalInSource(selectedSellHolding, sharesNum);
                                                                                    if (autoP !== '') setRedeemSplit(prev => ({ ...prev, principalAmount: autoP }));
                                                                                }}
                                                                                className="text-[10px] font-bold text-emerald-600 hover:underline"
                                                                            >
                                                                                依持股均價帶入
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                    <input
                                                                        type="number"
                                                                        step="any"
                                                                        placeholder="輸入原始成本本金"
                                                                        className="w-full p-2.5 bg-stone-50 rounded-lg border border-stone-200 text-sm font-bold text-stone-700 tabular-nums outline-none focus:border-emerald-400"
                                                                        value={redeemSplit.principalAmount || ''}
                                                                        onChange={e => setRedeemSplit({ ...redeemSplit, principalAmount: e.target.value })}
                                                                    />
                                                                </div>

                                                                {sellProfitInSource !== 0 && (
                                                                    <div>
                                                                        <label className="text-[11px] font-bold text-stone-400 mb-1 block">
                                                                            {sellProfitInSource > 0 ? '獲利歸類（收入類別）' : '虧損歸類（支出類別）'}
                                                                        </label>
                                                                        <select
                                                                            className="w-full p-2 bg-stone-50 rounded-lg border border-stone-200 text-xs font-bold text-stone-700"
                                                                            value={sellProfitInSource > 0 ? activeProfitCat : activeLossCat}
                                                                            onChange={e => setRedeemSplit(prev => (
                                                                                sellProfitInSource > 0
                                                                                    ? { ...prev, profitCategory: e.target.value }
                                                                                    : { ...prev, lossCategory: e.target.value }
                                                                            ))}
                                                                        >
                                                                            {(sellProfitInSource > 0 ? (categories.income || []) : (categories.expense || [])).map(c => (
                                                                                <option key={c.name} value={c.name}>{c.name}</option>
                                                                            ))}
                                                                        </select>
                                                                    </div>
                                                                )}

                                                                <div className="pt-1.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold tabular-nums">
                                                                    <span className="text-stone-400">
                                                                        自動拆分{sellProfitInSource >= 0 ? '獲利' : '虧損'}
                                                                    </span>
                                                                    <span className={sellProfitInSource >= 0 ? 'text-emerald-600' : 'text-rose-500'}>
                                                                        {sourceAcc.currency} {sellProfitInSource >= 0 ? '+' : '-'}${safeNum(Math.abs(sellProfitInSource))}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </React.Fragment>
                                );
                            })()}
                        </div>
                    ) : (
                        <React.Fragment>
                            <div className="space-y-3">
                                {(() => {
                                    const displayType = txForm.type === 'advance' ? 'expense' : txForm.type;
                                    const catList = categories[displayType] || [];
                                    
                                    if (catList.length === 0) return null;
                                    
                                    return (
                                        <React.Fragment>
                                            <div className="flex gap-2 items-center">
                                                <div 
                                                 className="flex-1 flex flex-wrap gap-2 pb-1" 
                                                 style={{ scrollSnapType: 'x mandatory' }}
                                                 onWheel={(e) => {
                                                     e.currentTarget.scrollLeft += e.deltaY;
                                                 }}
                                                >
                                                    {catList.map(c => (
                                                        <button 
                                                            key={c.name} 
                                                            onClick={() => setTxForm({ ...txForm, category: c.name, subCategory: '' })} 
                                                            className={`whitespace-nowrap px-4 py-2.5 rounded-full font-bold text-sm transition-all flex items-center gap-1.5 shadow-sm active:scale-95 shrink-0 ${
                                                                txForm.category === c.name 
                                                                ? 'bg-stone-800 text-white shadow-stone-300' 
                                                                : 'bg-white border border-stone-200 text-stone-500 hover:bg-stone-50'
                                                            }`}
                                                            style={{ scrollSnapAlign: 'start' }}
                                                        >
                                                            <Icon name={c.icon} size={16} />
                                                            {c.name}
                                                        </button>
                                                    ))}
                                                </div>
                                                <div className="pl-1 border-l border-stone-200">
                                                    <button 
                                                        onClick={()=>{setEditingCategoryType(displayType); setModal('cat');}} 
                                                        className="w-10 h-10 rounded-full bg-stone-100 text-stone-400 hover:bg-stone-200 hover:text-stone-600 flex items-center justify-center transition-colors shrink-0"
                                                        title="管理類別"
                                                    >
                                                        <Icon name="settings" size={20}/>
                                                    </button>
                                                </div>
                                            </div>
                                            
                                            {(() => {
                                                const currentCat = catList.find(c => c.name === txForm.category);
                                                
                                                if (currentCat && currentCat.subs && currentCat.subs.length > 0) {
                                                    return (
                                                        <div className="grid grid-cols-3 gap-2 animate-in fade-in slide-in-from-top-2 duration-300">
                                                            {currentCat.subs.map(s => (
                                                                <button 
                                                                    key={s} 
                                                                    onClick={() => setTxForm({ ...txForm, subCategory: s })} 
                                                                    className={`p-3 rounded-xl text-sm font-bold border transition-all active:scale-95 shadow-sm truncate ${
                                                                        txForm.subCategory === s 
                                                                        ? 'bg-rose-50 text-rose-600 border-rose-200 ring-2 ring-rose-100' 
                                                                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                                                                    }`}
                                                                >
                                                                    {s}
                                                                </button>
                                                            ))}
                                                            <button 
                                                                onClick={()=>{setEditingCategory(currentCat); setEditingCategoryType(displayType); setModal('editCat');}}
                                                                className="p-3 rounded-xl text-sm font-bold border border-dashed border-stone-300 text-stone-400 hover:bg-stone-50 flex items-center justify-center gap-1"
                                                            >
                                                                <Icon name="plus" size={14}/>
                                                            </button>
                                                        </div>
                                                    );
                                                }
                                                
                                                if (currentCat) {
                                                    return (
                                                        <div className="bg-stone-50 rounded-xl p-3 border border-stone-100 border-dashed flex justify-between items-center animate-in fade-in">
                                                            <span className="text-xs text-stone-400 pl-1">此類別尚無子項目</span>
                                                            <button 
                                                                onClick={()=>{setEditingCategory(currentCat); setEditingCategoryType(displayType); setModal('editCat');}}
                                                                className="text-xs bg-white border border-stone-200 px-3 py-1.5 rounded-lg font-bold text-stone-500 shadow-sm hover:text-rose-500"
                                                            >
                                                                + 新增子項目
                                                            </button>
                                                        </div>
                                                    );
                                                }
                                                return null;
                                            })()}
                                        </React.Fragment>
                                    );
                                })()}
                            </div>
                            {!isOffset ? (
                                <div className="w-full">
                                    <select className="w-full bg-stone-50 p-3 rounded-lg font-bold text-stone-700" value={txForm.accountId} onChange={e=>setTxForm({...txForm, accountId:e.target.value})}>
                                        <option value="">選擇帳戶</option>
                                        {accounts.filter(a => !a.isArchived || a.id === txForm.accountId).map(a=><option key={a.id} value={a.id}>{a.name} {a.currency !== 'TWD' ? `(${a.currency})` : ''}</option>)}
                                    </select>
                                    
                                    {(() => {
                                        const acc = accounts.find(a => a.id === txForm.accountId);
                                        if (acc && acc.currency !== 'TWD') {
                                            const rate = exchangeRates[acc.currency] || 1;
                                            const inputAmt = parseFloat(txForm.amount) || 0;
                                            return (
                                                <div className="flex justify-between items-center text-xs mt-1.5 px-1">
                                                    <span className="text-stone-400 font-bold">目前匯率: 1 {acc.currency} = {rate} TWD</span>
                                                    {inputAmt > 0 && <span className="text-rose-500 font-bold tabular-nums">≈ NT$ {Math.round(inputAmt * rate).toLocaleString()}</span>}
                                                </div>
                                            );
                                        }
                                        return null;
                                    })()}
                                </div>
                            ) : (
                                <select className="w-full bg-rose-50 border-rose-200 p-3 rounded-lg font-bold text-rose-700" value={offsetTargetId} onChange={e=>setOffsetTargetId(e.target.value)}>
                                    <option value="">選擇待收對象...</option>
                                    {Object.values(stats.advanceMap).filter(a => !a.isSettled && a.remaining > 0.1).map(adv => (<option key={adv.id} value={adv.id}>{adv.debtor} (剩餘 ${adv.remaining})</option>))}
                                </select>
                            )}
                        </React.Fragment>
                    )}
                    <div className="flex items-center gap-2">
                        <input type="date" className="bg-stone-50 p-3 rounded-lg flex-1 font-bold text-stone-700" value={txForm.date} onChange={e=>setTxForm({...txForm, date:e.target.value})} />
                        <input className="bg-stone-50 p-3 rounded-lg flex-[2] font-bold text-stone-700" placeholder="備註" value={txForm.note} onChange={e=>setTxForm({...txForm, note:e.target.value})} />
                    </div>
                    
                    {/* 💡 分期付款（支援自訂每期金額與手續費）＋ 既有分期群組批次調整 */}
                    {txForm.type === 'expense' && (
                        <div className="space-y-2 pt-2 border-t border-stone-100">
                            {isEditingInstallmentGroup ? (
                                <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
                                            <Icon name="layers" size={15} className="text-amber-600 shrink-0" />
                                            <span>此筆屬於 {relatedInstallmentTxs.length} 期分期群組</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setIsBatchEditingGroup(prev => !prev)}
                                            className={`text-xs font-bold px-2.5 py-1 rounded-lg transition-colors shrink-0 ${
                                                isBatchEditingGroup
                                                    ? 'bg-stone-800 text-white'
                                                    : 'bg-white text-amber-700 border border-amber-300 hover:bg-amber-100'
                                            }`}
                                        >
                                            {isBatchEditingGroup ? '取消整組調整' : '一次調整各期金額'}
                                        </button>
                                    </div>

                                    {!isBatchEditingGroup ? (
                                        <p className="text-[11px] text-amber-700/90 leading-relaxed">
                                            直接按「儲存」只會修改目前這一期；若各期金額或手續費與帳單不符，可點上方一次核對並修改整組（會保留已對帳勾選狀態）。
                                        </p>
                                    ) : (
                                        <div className="space-y-2.5 animate-in fade-in">
                                            <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                                                {batchRows.map((row, idx) => {
                                                    const rowAmt = Math.max(0, parseFloat(row.amount) || 0);
                                                    const rowFee = Math.max(0, parseFloat(row.extraFee) || 0);
                                                    const isCurrent = row.id === editingTx?.id;
                                                    return (
                                                        <div
                                                            key={row.id}
                                                            className={`p-2.5 rounded-lg border bg-white space-y-2 ${
                                                                isCurrent ? 'border-rose-300 ring-1 ring-rose-100' : 'border-stone-200'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <div className="flex items-center gap-1.5 min-w-0">
                                                                    <span className="text-xs font-black text-stone-700 shrink-0">
                                                                        {row.isInstallmentFee ? '手續費' : `第 ${idx + 1} 期`}
                                                                    </span>
                                                                    {isCurrent && (
                                                                        <span className="text-[10px] bg-rose-50 text-rose-600 px-1.5 py-0.5 rounded font-bold shrink-0">目前這筆</span>
                                                                    )}
                                                                    {row.isReconciled && (
                                                                        <span className="text-[10px] bg-emerald-50 text-emerald-600 px-1.5 py-0.5 rounded font-bold shrink-0">✓ 已對帳</span>
                                                                    )}
                                                                </div>
                                                                <input
                                                                    type="date"
                                                                    value={row.date}
                                                                    onChange={e => updateBatchRow(idx, 'date', e.target.value)}
                                                                    className="text-xs font-bold text-stone-600 bg-stone-50 border border-stone-200 rounded px-2 py-1 tabular-nums"
                                                                />
                                                            </div>
                                                            <div className="grid grid-cols-2 gap-2">
                                                                <div>
                                                                    <label className="text-[10px] font-bold text-stone-400 block mb-0.5">本期金額</label>
                                                                    <input
                                                                        type="number"
                                                                        step="any"
                                                                        min="0"
                                                                        value={row.amount}
                                                                        onChange={e => updateBatchRow(idx, 'amount', e.target.value)}
                                                                        className="w-full p-2 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold text-stone-800 tabular-nums outline-none focus:border-rose-400"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="text-[10px] font-bold text-stone-400 block mb-0.5">追加手續費（選填）</label>
                                                                    <input
                                                                        type="number"
                                                                        step="any"
                                                                        min="0"
                                                                        placeholder="0"
                                                                        value={row.extraFee}
                                                                        onChange={e => updateBatchRow(idx, 'extraFee', e.target.value)}
                                                                        className="w-full p-2 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold text-amber-700 tabular-nums outline-none focus:border-amber-400"
                                                                    />
                                                                </div>
                                                            </div>
                                                            {rowFee > 0 && (
                                                                <div className="text-[11px] text-right font-bold text-stone-500 tabular-nums">
                                                                    含追加手續費小計：${safeNum(rowAmt + rowFee)}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {batchTotals.extraFeeSum > 0 && (
                                                <div className="bg-white p-2.5 rounded-lg border border-amber-200 space-y-1.5">
                                                    <span className="text-[11px] font-bold text-stone-500 block">追加手續費紀錄方式</span>
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setBatchFeeRecordType('merge')}
                                                            className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-colors ${
                                                                batchFeeRecordType === 'merge'
                                                                    ? 'bg-stone-800 text-white border-stone-800'
                                                                    : 'bg-stone-50 text-stone-600 border-stone-200'
                                                            }`}
                                                        >
                                                            併入該期金額
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setBatchFeeRecordType('separate')}
                                                            className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-colors ${
                                                                batchFeeRecordType === 'separate'
                                                                    ? 'bg-stone-800 text-white border-stone-800'
                                                                    : 'bg-stone-50 text-stone-600 border-stone-200'
                                                            }`}
                                                        >
                                                            獨立新增手續費
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="pt-2 border-t border-amber-200/80 flex items-center justify-between text-xs font-bold text-amber-900 tabular-nums">
                                                <span>調整後整組總計</span>
                                                <span className="text-sm font-black">
                                                    ${safeNum(batchTotals.grandTotal)}
                                                    {batchTotals.extraFeeSum > 0 && (
                                                        <span className="text-[11px] font-bold text-amber-700 ml-1">
                                                            (含追加手續費 ${safeNum(batchTotals.extraFeeSum)})
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <React.Fragment>
                                    <label className="flex items-center justify-between p-2 cursor-pointer">
                                        <span className="text-sm font-bold text-stone-500">使用待收抵扣 (互抵)</span>
                                        <input 
                                            type="checkbox" 
                                            checked={isOffset} 
                                            onChange={e=>{ 
                                                const checked = e.target.checked;
                                                setIsOffset(checked); 
                                                if(checked) { 
                                                    setIsAdvanceSplit(false); 
                                                    setInstallment(createDefaultInstallment()); 
                                                } 
                                            }} 
                                        />
                                    </label>
                                    
                                    {!isOffset && (
                                        <React.Fragment>
                                            <label className="flex items-center justify-between p-2 cursor-pointer">
                                                <span className="text-sm font-bold text-stone-500">分期付款（可自訂每期與手續費）</span>
                                                <input 
                                                    type="checkbox" 
                                                    checked={!!(installment && installment.enabled)} 
                                                    onChange={e => {
                                                        const checked = e.target.checked;
                                                        setInstallment(prev => ({
                                                            ...createDefaultInstallment(),
                                                            ...(prev || {}),
                                                            enabled: checked
                                                        }));
                                                        if (checked) {
                                                            setIsAdvanceSplit(false);
                                                        }
                                                    }} 
                                                />
                                            </label>
                                            
                                            {installment && installment.enabled && (
                                                <div className="p-3.5 bg-stone-50 rounded-xl space-y-3 border border-stone-200 animate-in fade-in">
                                                    {/* 期數選擇：快速期數 + 自訂輸入 */}
                                                    <div className="space-y-1.5">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-xs font-bold text-stone-500">分期期數</span>
                                                            <div className="flex items-center gap-1.5">
                                                                <input
                                                                    type="number"
                                                                    min="2"
                                                                    max="36"
                                                                    value={currentPeriods}
                                                                    onChange={e => {
                                                                        const raw = parseInt(e.target.value, 10);
                                                                        const nextP = Number.isFinite(raw) ? Math.min(36, Math.max(2, raw)) : 3;
                                                                        setInstallment(prev => ({
                                                                            ...createDefaultInstallment(),
                                                                            ...(prev || {}),
                                                                            enabled: true,
                                                                            periods: nextP,
                                                                            customRows: null
                                                                        }));
                                                                    }}
                                                                    className="w-16 bg-white border border-stone-300 px-2 py-1 rounded-lg font-bold text-sm text-center text-stone-800 tabular-nums outline-none focus:border-rose-400"
                                                                />
                                                                <span className="text-xs font-bold text-stone-500">期</span>
                                                            </div>
                                                        </div>
                                                        <div className="flex gap-1.5">
                                                            {[3, 6, 12, 18, 24].map(p => (
                                                                <button
                                                                    key={p}
                                                                    type="button"
                                                                    onClick={() => setInstallment(prev => ({
                                                                        ...createDefaultInstallment(),
                                                                        ...(prev || {}),
                                                                        enabled: true,
                                                                        periods: p,
                                                                        customRows: null
                                                                    }))}
                                                                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors tabular-nums ${
                                                                        currentPeriods === p
                                                                            ? 'bg-stone-800 text-white border-stone-800'
                                                                            : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                                                                    }`}
                                                                >
                                                                    {p}期
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>

                                                    {/* 手續費快捷設定 */}
                                                    <div className="space-y-2 pt-2 border-t border-stone-200/80">
                                                        <span className="text-xs font-bold text-stone-500 block">分期手續費／利息設定</span>
                                                        <div className="grid grid-cols-2 gap-1.5">
                                                            {[
                                                                { id: 'none', label: '無手續費' },
                                                                { id: 'first', label: '首期一次收' },
                                                                { id: 'per_period', label: '每期加收' },
                                                                { id: 'total_even', label: '總額均分各期' }
                                                            ].map(opt => (
                                                                <button
                                                                    key={opt.id}
                                                                    type="button"
                                                                    onClick={() => setInstallment(prev => ({
                                                                        ...createDefaultInstallment(),
                                                                        ...(prev || {}),
                                                                        enabled: true,
                                                                        feeMode: opt.id,
                                                                        feeAmount: opt.id === 'none' ? '' : (prev?.feeAmount || ''),
                                                                        customRows: null
                                                                    }))}
                                                                    className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-colors ${
                                                                        (installment.feeMode || 'none') === opt.id
                                                                            ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                                                            : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                                                                    }`}
                                                                >
                                                                    {opt.label}
                                                                </button>
                                                            ))}
                                                        </div>

                                                        {(installment.feeMode || 'none') !== 'none' && (
                                                            <div className="flex items-center gap-2">
                                                                <span className="text-xs font-bold text-stone-500 shrink-0">
                                                                    {installment.feeMode === 'first' ? '首期手續費' : installment.feeMode === 'per_period' ? '每期手續費' : '總手續費'}
                                                                </span>
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    placeholder="輸入金額"
                                                                    value={installment.feeAmount || ''}
                                                                    onChange={e => setInstallment(prev => ({
                                                                        ...createDefaultInstallment(),
                                                                        ...(prev || {}),
                                                                        enabled: true,
                                                                        feeAmount: e.target.value,
                                                                        customRows: null
                                                                    }))}
                                                                    className="flex-1 p-2 bg-white border border-amber-300 rounded-lg text-sm font-bold text-amber-700 tabular-nums outline-none focus:ring-2 focus:ring-amber-100"
                                                                />
                                                            </div>
                                                        )}

                                                        {scheduleTotals.feeSum > 0 && (
                                                            <div className="flex items-center justify-between gap-2 pt-1">
                                                                <span className="text-[11px] font-bold text-stone-500 shrink-0">手續費記法</span>
                                                                <div className="flex gap-1.5">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setInstallment(prev => ({ ...createDefaultInstallment(), ...(prev || {}), enabled: true, feeRecordType: 'merge' }))}
                                                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                                                            (installment.feeRecordType || 'merge') === 'merge'
                                                                                ? 'bg-stone-800 text-white border-stone-800'
                                                                                : 'bg-white text-stone-600 border-stone-200'
                                                                        }`}
                                                                    >
                                                                        併入該期金額
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setInstallment(prev => ({ ...createDefaultInstallment(), ...(prev || {}), enabled: true, feeRecordType: 'separate' }))}
                                                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                                                            installment.feeRecordType === 'separate'
                                                                                ? 'bg-stone-800 text-white border-stone-800'
                                                                                : 'bg-white text-stone-600 border-stone-200'
                                                                        }`}
                                                                    >
                                                                        獨立記一筆
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* 逐期金額明細：可直接修改每一期本金與手續費 */}
                                                    <div className="space-y-2 pt-2 border-t border-stone-200/80">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowScheduleOverride(!isScheduleOpen)}
                                                                className="text-xs font-bold text-stone-700 flex items-center gap-1 hover:text-rose-600"
                                                            >
                                                                <Icon name={isScheduleOpen ? 'chevron-down' : 'chevron-right'} size={14} />
                                                                <span>自訂各期金額 ({currentPeriods} 期)</span>
                                                                {installment.customRows && (
                                                                    <span className="text-[10px] bg-rose-100 text-rose-600 px-1.5 py-0.5 rounded font-bold">已自訂</span>
                                                                )}
                                                            </button>

                                                            {installment.customRows ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setInstallment(prev => ({ ...createDefaultInstallment(), ...(prev || {}), enabled: true, customRows: null }))}
                                                                    className="text-[11px] font-bold text-rose-600 hover:underline shrink-0"
                                                                >
                                                                    重算均分
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setInstallment(prev => ({
                                                                        ...createDefaultInstallment(),
                                                                        ...(prev || {}),
                                                                        enabled: true,
                                                                        remainderOn: prev?.remainderOn === 'last' ? 'first' : 'last',
                                                                        customRows: null
                                                                    }))}
                                                                    className="text-[11px] font-bold text-stone-500 bg-white border border-stone-200 px-2 py-0.5 rounded-md hover:bg-stone-100 shrink-0"
                                                                >
                                                                    {installment.remainderOn === 'last' ? '餘數放末期' : '餘數放首期'}
                                                                </button>
                                                            )}
                                                        </div>

                                                        {isScheduleOpen && (
                                                            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                                                                {activeScheduleRows.map((row, idx) => {
                                                                    const pVal = Math.max(0, parseFloat(row.principal) || 0);
                                                                    const fVal = Math.max(0, parseFloat(row.fee) || 0);
                                                                    const rowDate = addMonths(txForm.date || getLocalToday(), idx);
                                                                    return (
                                                                        <div key={idx} className="bg-white p-2.5 rounded-lg border border-stone-200/80 space-y-1.5">
                                                                            <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                                                                                <span className="text-stone-600">
                                                                                    第 {idx + 1} 期 <span className="text-stone-400 font-normal ml-1">{rowDate}</span>
                                                                                </span>
                                                                                <span className="text-stone-800">
                                                                                    小計 ${safeNum(parseFloat((pVal + fVal).toFixed(2)))}
                                                                                </span>
                                                                            </div>
                                                                            <div className="grid grid-cols-2 gap-2">
                                                                                <div className="relative">
                                                                                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400">本金</span>
                                                                                    <input
                                                                                        type="number"
                                                                                        step="any"
                                                                                        min="0"
                                                                                        placeholder="0"
                                                                                        value={row.principal}
                                                                                        onChange={e => updateInstallmentRow(idx, 'principal', e.target.value)}
                                                                                        className="w-full pl-10 pr-2 py-1.5 bg-stone-50 border border-stone-200 rounded-md text-xs font-bold text-right text-stone-800 tabular-nums outline-none focus:border-rose-400"
                                                                                    />
                                                                                </div>
                                                                                <div className="relative">
                                                                                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-500">手續費</span>
                                                                                    <input
                                                                                        type="number"
                                                                                        step="any"
                                                                                        min="0"
                                                                                        placeholder="0"
                                                                                        value={row.fee}
                                                                                        onChange={e => updateInstallmentRow(idx, 'fee', e.target.value)}
                                                                                        className="w-full pl-12 pr-2 py-1.5 bg-stone-50 border border-stone-200 rounded-md text-xs font-bold text-right text-amber-700 tabular-nums outline-none focus:border-amber-400"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}

                                                        {/* 分期總計與原價差額檢核 */}
                                                        <div className="pt-2 border-t border-stone-200/80 flex flex-col gap-1 text-xs tabular-nums">
                                                            <div className="flex items-center justify-between font-bold text-stone-700">
                                                                <span>
                                                                    本金 ${safeNum(scheduleTotals.principalSum)}
                                                                    {scheduleTotals.feeSum > 0 && (
                                                                        <span className="text-amber-600"> + 手續費 ${safeNum(scheduleTotals.feeSum)}</span>
                                                                    )}
                                                                </span>
                                                                <span className="text-stone-900 font-black">
                                                                    總計 ${safeNum(scheduleTotals.grandTotal)}
                                                                </span>
                                                            </div>
                                                            {parsedTopAmt > 0 && Math.abs(scheduleTotals.principalSum - parsedTopAmt) >= 0.01 && (
                                                                <div className="text-[11px] font-bold text-amber-600 text-right">
                                                                    註：各期本金合計與上方輸入金額相差 {scheduleTotals.principalSum - parsedTopAmt > 0 ? '+' : ''}${safeNum(parseFloat((scheduleTotals.principalSum - parsedTopAmt).toFixed(2)))}（將以各期實際設定存檔）
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            <label className="flex items-center justify-between p-2 cursor-pointer">
                                                <span className="text-sm font-bold text-stone-500">代墊款 (多人)</span>
                                                <input 
                                                    type="checkbox" 
                                                    checked={isAdvanceSplit} 
                                                    onChange={e => {
                                                        const checked = e.target.checked;
                                                        setIsAdvanceSplit(checked);
                                                        if (checked) {
                                                            setInstallment(createDefaultInstallment());
                                                        }
                                                    }} 
                                                />
                                            </label>
                                            
                                            {isAdvanceSplit && (
                                                <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2">
                                                    {recentDebtors.length > 0 && onPickRecentDebtor && (
                                                        <div className="space-y-1">
                                                            <span className="text-[10px] font-bold text-stone-400 block">近期常用對象（點選帶入）</span>
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {recentDebtors.map(name => {
                                                                    const isPicked = splitData.advances.some(a => String(a.debtor || '').trim() === name);
                                                                    return (
                                                                        <button
                                                                            key={name}
                                                                            type="button"
                                                                            onClick={() => onPickRecentDebtor(name)}
                                                                            className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${isPicked ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-stone-600 border-stone-200 hover:border-indigo-300 hover:text-indigo-600'}`}
                                                                        >
                                                                            {name}
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    )}
                                                    {splitData.advances.map((adv, idx) => (
                                                        <div key={idx} className="flex gap-2">
                                                            <input placeholder="對象" className="bg-white border border-stone-200 p-2 rounded-lg w-1/2 text-sm" value={adv.debtor} onChange={e=>updateAdvanceRow(idx, 'debtor', e.target.value)} />
                                                            <input type="number" placeholder="金額" className="bg-white border border-stone-200 p-2 rounded-lg w-1/3 text-sm tabular-nums" value={adv.amount} onChange={e=>updateAdvanceRow(idx, 'amount', e.target.value)} />
                                                            {splitData.advances.length > 1 && <button onClick={()=>removeAdvanceRow(idx)} className="text-red-500"><Icon name="x" size={16}/></button>}
                                                        </div>
                                                    ))}
                                                    <button onClick={addAdvanceRow} className="text-xs text-rose-600 font-bold flex items-center gap-1 p-1">+ 新增對象</button>
                                                    <div className="text-xs text-stone-400 text-right mt-1 tabular-nums border-t border-stone-200 pt-1">
                                                        總代墊: ${splitData.advances.reduce((s,a)=>s+(parseFloat(a.amount)||0),0)} / 自付: ${Math.max(0, (parseFloat(txForm.amount)||0) - splitData.advances.reduce((s,a)=>s+(parseFloat(a.amount)||0),0))}
                                                    </div>
                                                </div>
                                            )}
                                        </React.Fragment>
                                    )}
                                </React.Fragment>
                            )}
                        </div>
                    )}
                    
                </div>
                
                <div className="sticky bottom-0 bg-white pt-3 pb-1 -mx-6 px-6 mt-6 border-t border-stone-100 flex gap-2">
                    <button onClick={()=>setModal(null)} className="flex-1 bg-stone-100 py-3 rounded-xl font-bold text-stone-500">取消</button>
                    {isEditingInstallmentGroup && isBatchEditingGroup ? (
                        <button
                            type="button"
                            onClick={() => onSaveInstallmentGroup(batchRows, batchFeeRecordType)}
                            className="flex-1 bg-amber-500 hover:bg-amber-600 text-white py-3 rounded-xl font-bold shadow-lg shadow-amber-200 transition-colors"
                        >
                            儲存整組分期 ({batchRows.length} 筆)
                        </button>
                    ) : (
                        <button onClick={handleTxSave} className="flex-1 bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg shadow-rose-200">儲存</button>
                    )}
                </div>
            </div>
        </div>
    );
};