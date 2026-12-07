import { useMemo } from 'react';
import { CATEGORY_COLORS, FALLBACK_COLORS, OFFSET_ACCOUNT_ID } from '../constants';
import { getLocalToday, compareTransactionsAsc, isInstallmentTx, calculateCreditCardSummary, calculateRetirementPlan } from '../utils'; 

// 共用工具：計算基礎幣別金額
export const getBaseAmt = (tx, accs, rates) => {
    const amt = parseFloat(tx.amount) || 0;
    const acc = accs.find(a => a.id === tx.accountId);
    if (!acc || !acc.currency || acc.currency === 'TWD') return amt;
    const appliedRate = tx.exchangeRate || rates[acc.currency] || 1;
    return amt * appliedRate;
};

export const useLedgerStats = ({
    transactions, accounts, exchangeRates,
    currentLedgerMonth,
    monthlyBudget, retirement,
    homeFilter, analysisMode, analysisType, categories,
    viewingAccount, accountDetailMonth,
    assetSnapshots = {}
}) => {

    // 1. 核心資產與餘額計算（A口徑：帳戶餘額只計入截至今日 <= today 的已發生交易，未到期分期獨立統計）
    const stats = useMemo(() => {
        const todayStr = getLocalToday();
        const bals = {};
        const futureInstallmentsByAcc = {};
        accounts.forEach(a => {
            let init = parseFloat(a.initialBalance) || 0;
            if ((a.type === 'credit' || a.type === 'payable') && init > 0) init = -init;
            bals[a.id] = init;
            futureInstallmentsByAcc[a.id] = 0;
        });
        const advanceMap = {}; 
        transactions.forEach(t => { if (t.type === 'advance') advanceMap[t.id] = { ...t, repaid: 0, remaining: parseFloat(t.amount) }; });
        transactions.forEach(t => { 
            if (t.type === 'repayment' && t.relatedTxId && advanceMap[t.relatedTxId]) { 
                const repaidAmt = parseFloat(t.amount); 
                advanceMap[t.relatedTxId].repaid += repaidAmt; 
                advanceMap[t.relatedTxId].remaining -= repaidAmt; 
            } 
        });
        let debt = 0;
        Object.values(advanceMap).forEach(a => { if (!a.isSettled && a.remaining > 0.1) debt += a.remaining; });
        
        let totalAsset = 0, inc = 0, exp = 0, installmentExp = 0;
        transactions.forEach(t => {
            const amt = parseFloat(t.amount) || 0;
            const txDate = String(t.date || '');
            const isFuture = txDate > todayStr;

            if (t.accountId !== OFFSET_ACCOUNT_ID && t.toAccountId !== OFFSET_ACCOUNT_ID) {
                if (!isFuture) {
                    if (t.type==='income'||t.type==='repayment') if(bals[t.accountId]!=null) bals[t.accountId]+=amt;
                    if (t.type==='expense'||t.type==='advance') if(bals[t.accountId]!=null) bals[t.accountId]-=amt;
                    if (t.type==='transfer') { if(bals[t.accountId]!=null) bals[t.accountId]-=amt; if(bals[t.toAccountId]!=null) bals[t.toAccountId]+=(t.toAmount?parseFloat(t.toAmount):amt); }
                } else if ((t.type === 'expense' || t.type === 'advance') && futureInstallmentsByAcc[t.accountId] != null) {
                    futureInstallmentsByAcc[t.accountId] += amt;
                }
            }
            if (txDate.startsWith(currentLedgerMonth)) {
                const baseAmt = getBaseAmt(t, accounts, exchangeRates); 
                if (t.type==='income') inc += baseAmt;
                if (t.type==='expense') {
                    exp += baseAmt;
                    if (isInstallmentTx(t)) installmentExp += baseAmt;
                }
            }
        });

        let totalFutureInstallmentsTwd = 0;
        let investMarketValueTwd = 0;
        let liquidAssetsTwd = 0;
        const creditSummaries = {};
        accounts.forEach(a => {
            const rate = a.currency !== 'TWD' ? (exchangeRates[a.currency] || 1) : 1;
            if (a.type === 'credit') {
                creditSummaries[a.id] = calculateCreditCardSummary(a, transactions, todayStr);
            }
            if (!a.isArchived && (a.type === 'cash' || a.type === 'bank' || a.type === 'electronic')) {
                liquidAssetsTwd += (bals[a.id] || 0) * rate;
            }
            if (a.includeInTotal !== false) {
                let v = (a.type==='invest' && a.marketValue) ? parseFloat(a.marketValue) : (bals[a.id]||0);
                totalAsset += v * rate;
                if (a.type === 'invest') investMarketValueTwd += v * rate;
                totalFutureInstallmentsTwd += (futureInstallmentsByAcc[a.id] || 0) * rate;
            }
        });

        const regularExp = Math.max(0, exp - installmentExp);
        return {
            bals,
            advanceMap,
            debt,
            totalAsset,
            investMarketValueTwd,
            liquidAssetsTwd,
            inc,
            exp,
            installmentExp,
            regularExp,
            futureInstallmentsByAcc,
            totalFutureInstallmentsTwd,
            creditSummaries
        };
    }, [accounts, transactions, currentLedgerMonth, exchangeRates]);

    // 2. 近六個月趨勢（供分析頁與 FIRE 達標推估共用）
    const trendData = useMemo(() => {
        const today = new Date();
        const last6Months = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
            const mStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
            last6Months.push({ month: mStr, income: 0, expense: 0, label: `${d.getMonth()+1}月` });
        }
        transactions.forEach(t => {
            const m = String(t.date || '').substring(0, 7);
            const match = last6Months.find(d => d.month === m);
            if (match) {
                const baseAmt = getBaseAmt(t, accounts, exchangeRates); 
                if (t.type === 'income') match.income += baseAmt;
                else if (t.type === 'expense') match.expense += baseAmt;
            }
        });
        return last6Months;
    }, [transactions, accounts, exchangeRates]);
    
    // 3. 過去已完整結束的近 6 個月消費與儲蓄結構（供退休計畫校準與複利模擬共用）
    const spendingProfile = useMemo(() => {
        const today = new Date();
        const completedMonths = [];
        for (let i = 6; i >= 1; i--) {
            const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
            const mStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            completedMonths.push({ month: mStr, income: 0, consumptionExpense: 0, catTotals: {}, hasActivity: false });
        }

        const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
        const currentMonthBucket = { month: currentMonthStr, income: 0, consumptionExpense: 0, catTotals: {}, hasActivity: false };

        transactions.forEach(t => {
            if (t.type !== 'income' && t.type !== 'expense') return;
            const m = String(t.date || '').substring(0, 7);
            const targetBucket = m === currentMonthStr
                ? currentMonthBucket
                : completedMonths.find(b => b.month === m);
            if (!targetBucket) return;

            const baseAmt = getBaseAmt(t, accounts, exchangeRates);
            targetBucket.hasActivity = true;
            if (t.type === 'income') {
                targetBucket.income += baseAmt;
            } else if (t.type === 'expense') {
                // 若支出類別包含「投資」且非投資虧損，視為資產累積而非日常消費
                const isInvestAllocation = String(t.category || '').includes('投資') && !String(t.note || '').includes('虧損');
                if (!isInvestAllocation) {
                    targetBucket.consumptionExpense += baseAmt;
                    const catName = t.category || '其他';
                    targetBucket.catTotals[catName] = (targetBucket.catTotals[catName] || 0) + baseAmt;
                }
            }
        });

        const activeCompleted = completedMonths.filter(b => b.hasActivity);
        const sampleBuckets = activeCompleted.length > 0
            ? activeCompleted
            : (currentMonthBucket.hasActivity ? [currentMonthBucket] : []);

        const sampleMonthsCount = sampleBuckets.length;
        if (sampleMonthsCount === 0) {
            return {
                sampleMonthsCount: 0,
                actualAvgMonthlyIncome: 0,
                actualAvgMonthlyExpense: 0,
                avgMonthlySavings: 0,
                categoryMonthlyAvgs: []
            };
        }

        const totalInc = sampleBuckets.reduce((s, b) => s + b.income, 0);
        const totalExp = sampleBuckets.reduce((s, b) => s + b.consumptionExpense, 0);
        const mergedCats = {};
        sampleBuckets.forEach(b => {
            Object.entries(b.catTotals).forEach(([cat, val]) => {
                mergedCats[cat] = (mergedCats[cat] || 0) + val;
            });
        });

        const categoryMonthlyAvgs = Object.entries(mergedCats)
            .map(([name, sum]) => ({ name, monthlyAvg: Math.round(sum / sampleMonthsCount) }))
            .filter(item => item.monthlyAvg > 0)
            .sort((a, b) => b.monthlyAvg - a.monthlyAvg);

        return {
            sampleMonthsCount,
            actualAvgMonthlyIncome: totalInc / sampleMonthsCount,
            actualAvgMonthlyExpense: totalExp / sampleMonthsCount,
            avgMonthlySavings: (totalInc - totalExp) / sampleMonthsCount,
            categoryMonthlyAvgs
        };
    }, [transactions, accounts, exchangeRates]);

    // 4. 完整退休計畫與自由度模擬（結合出生年月、SWR、勞保扣抵、雙桶複利、Coast FIRE、緊急預備金）
    const retireProgress = useMemo(() => {
        return calculateRetirementPlan({
            retirement,
            totalAsset: stats.totalAsset,
            investAsset: stats.investMarketValueTwd,
            liquidAssets: stats.liquidAssetsTwd,
            avgMonthlySavings: spendingProfile.avgMonthlySavings,
            actualAvgMonthlyExpense: spendingProfile.actualAvgMonthlyExpense
        });
    }, [retirement, stats.totalAsset, stats.investMarketValueTwd, stats.liquidAssetsTwd, spendingProfile.avgMonthlySavings, spendingProfile.actualAvgMonthlyExpense]);

    // 5. 退休洞察狀態物件（供 AssetsTab 與 MilestonePanel 共用）
    const retirementInsight = useMemo(() => {
        const { sim, years, expectedReturn, cashReturn, effectiveReturn, estRetireAge, otherMonthlyIncome, yearsSavedWith5k } = retireProgress;
        const avgMonthlySavings = spendingProfile.avgMonthlySavings;
        const sampleMonthsCount = spendingProfile.sampleMonthsCount;

        if (sim.status === 'achieved') {
            return {
                status: 'achieved',
                icon: 'party-popper',
                color: 'text-emerald-300',
                bg: 'bg-emerald-500/20',
                avgMonthlySavings,
                expectedReturn,
                cashReturn,
                effectiveReturn,
                estYears: 0,
                estRetireAge: retireProgress.resolvedAge,
                targetYears: years,
                sampleMonthsCount,
                otherMonthlyIncome,
                yearsSavedWith5k
            };
        }

        if (sampleMonthsCount === 0) {
            return {
                status: 'no_data',
                icon: 'sparkles',
                color: 'text-stone-300',
                bg: 'bg-white/10',
                avgMonthlySavings: 0,
                expectedReturn,
                cashReturn,
                effectiveReturn,
                estYears: null,
                estRetireAge: null,
                targetYears: years,
                sampleMonthsCount: 0,
                otherMonthlyIncome,
                yearsSavedWith5k: null
            };
        }

        if (sim.status === 'negative') {
            return {
                status: 'negative',
                icon: 'alert-triangle',
                color: 'text-rose-300',
                bg: 'bg-rose-500/20',
                avgMonthlySavings,
                expectedReturn,
                cashReturn,
                effectiveReturn,
                estYears: null,
                estRetireAge: null,
                targetYears: years,
                sampleMonthsCount,
                otherMonthlyIncome,
                yearsSavedWith5k
            };
        }

        if (sim.status === 'over_100') {
            return {
                status: 'over_100',
                icon: 'target',
                color: 'text-amber-300',
                bg: 'bg-amber-500/20',
                avgMonthlySavings,
                expectedReturn,
                cashReturn,
                effectiveReturn,
                estYears: 100,
                estRetireAge: null,
                targetYears: years,
                sampleMonthsCount,
                otherMonthlyIncome,
                yearsSavedWith5k
            };
        }

        const isAhead = years > 0 && sim.years <= years;
        return {
            status: isAhead ? 'ahead' : 'behind',
            icon: isAhead ? 'party-popper' : 'target',
            color: isAhead ? 'text-emerald-300' : 'text-amber-300',
            bg: isAhead ? 'bg-emerald-500/20' : 'bg-amber-500/20',
            avgMonthlySavings,
            expectedReturn,
            cashReturn,
            effectiveReturn,
            estYears: sim.years,
            estRetireAge,
            targetYears: years,
            sampleMonthsCount,
            otherMonthlyIncome,
            yearsSavedWith5k
        };
    }, [retireProgress, spendingProfile]);
    
    // 5. 首頁月預算進度（統一作為首頁預算狀態來源）
    const homeInsight = useMemo(() => {
        const budget = parseFloat(monthlyBudget) || 0;
        const spent = stats.exp || 0;
        const remaining = budget - spent;
        const pct = budget > 0 ? (spent / budget) * 100 : 0;
        const isOver = budget > 0 && remaining < 0;
        const isNear = budget > 0 && !isOver && pct >= 80;
        return {
            budget,
            spent,
            remaining,
            pct,
            isOver,
            isNear,
            type: isOver ? 'danger' : (isNear ? 'warning' : 'success'),
            icon: isOver ? 'alert-triangle' : (isNear ? 'alert-circle' : 'thumbs-up')
        };
    }, [stats.exp, monthlyBudget]);
    
    // 6. 報表分析資料（含本期儲蓄、投資淨投入、較上期變化與資產成長摘要）
    const analysisData = useMemo(() => {
        const [curY, curM] = currentLedgerMonth.split('-').map(Number);

        let filteredTx = [];
        let prevFilteredTx = [];
        if (analysisMode === 'month') { 
            filteredTx = transactions.filter(t => String(t.date || '').substring(0, 7) === currentLedgerMonth);
            const prevDate = new Date(curY, curM - 2, 1);
            const prevMonthStr = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
            prevFilteredTx = transactions.filter(t => String(t.date || '').substring(0, 7) === prevMonthStr);
        } else if (analysisMode === 'year') { 
            const year = String(curY);
            const prevYear = String(curY - 1);
            filteredTx = transactions.filter(t => String(t.date || '').substring(0, 4) === year);
            prevFilteredTx = transactions.filter(t => String(t.date || '').substring(0, 4) === prevYear);
        }

        let periodIncome = 0;
        let periodExpense = 0;
        let periodInvestNet = 0;
        filteredTx.forEach(t => {
            const baseAmt = getBaseAmt(t, accounts, exchangeRates);
            if (t.type === 'income') periodIncome += baseAmt;
            else if (t.type === 'expense') periodExpense += baseAmt;
            else if (t.type === 'transfer') {
                const fromAcc = accounts.find(a => a.id === t.accountId);
                const toAcc = accounts.find(a => a.id === t.toAccountId);
                const fromIsInv = fromAcc && fromAcc.type === 'invest';
                const toIsInv = toAcc && toAcc.type === 'invest';
                if (toIsInv && !fromIsInv) periodInvestNet += baseAmt;
                if (fromIsInv && !toIsInv) periodInvestNet -= baseAmt;
            }
        });

        let prevIncome = 0;
        let prevExpense = 0;
        prevFilteredTx.forEach(t => {
            const baseAmt = getBaseAmt(t, accounts, exchangeRates);
            if (t.type === 'income') prevIncome += baseAmt;
            else if (t.type === 'expense') prevExpense += baseAmt;
        });

        const periodSavings = periodIncome - periodExpense;
        const prevSavings = prevIncome - prevExpense;
        const hasPrevData = prevFilteredTx.length > 0;
        const savingRate = periodIncome > 0 ? (periodSavings / periodIncome) * 100 : null;

        let investUnrealized = 0;
        accounts.forEach(a => {
            if (a.type === 'invest' && a.includeInTotal !== false) {
                const rate = a.currency !== 'TWD' ? (exchangeRates[a.currency] || 1) : 1;
                const ledgerBal = stats.bals[a.id] || 0;
                const mv = a.marketValue ? parseFloat(a.marketValue) : ledgerBal;
                investUnrealized += (mv - ledgerBal) * rate;
            }
        });

        const targetTx = filteredTx.filter(t => t.type === analysisType);
        const total = targetTx.reduce((sum, t) => sum + getBaseAmt(t, accounts, exchangeRates), 0);
        
        const breakdown = {};
        targetTx.forEach(t => {
            const cat = t.category;
            const sub = t.subCategory || '無子類別';
            const baseAmt = getBaseAmt(t, accounts, exchangeRates); 
            if (!breakdown[cat]) breakdown[cat] = { total: 0, subs: {}, txs: [] };
            breakdown[cat].total += baseAmt;
            breakdown[cat].txs.push(t);
            if (!breakdown[cat].subs[sub]) breakdown[cat].subs[sub] = 0;
            breakdown[cat].subs[sub] += baseAmt;
        });

        const chartData = Object.entries(breakdown).map(([name, data], index) => {
            let color = CATEGORY_COLORS[name] || FALLBACK_COLORS[index % FALLBACK_COLORS.length];
            const percent = total ? (data.total / total) * 100 : 0;
            const subList = Object.entries(data.subs)
                .map(([subName, subVal]) => ({ name: subName, value: subVal, percent: (subVal / data.total) * 100 }))
                .sort((a,b) => b.value - a.value);
            return { name, value: data.total, percent, color, subs: subList, txs: data.txs.sort((a, b) => a.date < b.date ? 1 : (a.date > b.date ? -1 : 0)) };
        }).sort((a,b) => b.value - a.value);

        return {
            total,
            chart: chartData,
            summary: {
                income: periodIncome,
                expense: periodExpense,
                savings: periodSavings,
                savingRate,
                prevSavings,
                savingsDiff: periodSavings - prevSavings,
                hasPrevData,
                investNet: periodInvestNet,
                totalAsset: stats.totalAsset,
                investUnrealized
            }
        };
    }, [transactions, analysisMode, currentLedgerMonth, analysisType, categories, accounts, exchangeRates, stats]);

    // 7. 首頁分群交易列表
    const groupedTransactions = useMemo(() => {
        const targetTxs = transactions.filter(t => String(t.date || '').startsWith(currentLedgerMonth));
        const filteredTxs = targetTxs.filter(tx => {
            if (homeFilter === 'all') return true;
            const fromAcc = accounts.find(a => a.id === tx.accountId);
            const toAcc = accounts.find(a => a.id === tx.toAccountId);
            if (homeFilter === 'inout') return tx.type === 'expense' || tx.type === 'income';
            if (homeFilter === 'invest') {
                if (tx.type === 'transfer') return (fromAcc && fromAcc.type === 'invest') || (toAcc && toAcc.type === 'invest');
                return (tx.category && tx.category.includes('投資')) || (fromAcc && fromAcc.type === 'invest');
            }
            if (homeFilter === 'transfer') {
                if (tx.type === 'transfer') {
                    const isInvest = (fromAcc && fromAcc.type === 'invest') || (toAcc && toAcc.type === 'invest');
                    return !isInvest;
                }
                return false;
            }
            return false;
        });
        const groups = {};
        filteredTxs.forEach(tx => {
            if (!groups[tx.date]) groups[tx.date] = [];
            groups[tx.date].push(tx);
        });
        return Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]));
    }, [transactions, currentLedgerMonth, homeFilter, accounts]);
    
    // 8. 帳戶明細與對帳資料（嚴格一致排序 + 截至今日餘額 + 信用卡帳單拆分）
    const accountDetailData = useMemo(() => {
        if (!viewingAccount) return null;
        const todayStr = getLocalToday();
        const related = transactions
            .filter(t => t.accountId === viewingAccount.id || t.toAccountId === viewingAccount.id)
            .sort(compareTransactionsAsc);

        let balance = parseFloat(viewingAccount.initialBalance) || 0;
        if ((viewingAccount.type === 'credit' || viewingAccount.type === 'payable') && balance > 0) balance = -balance;
        let asOfTodayBalance = balance;
        
        const withBalance = related.map(t => {
            const amt = parseFloat(t.amount) || 0;
            const isFuture = String(t.date || '') > todayStr;
            let change = 0; let type = 'neutral';
            if (t.accountId === viewingAccount.id) {
                if (t.type === 'expense' || t.type === 'advance') { balance -= amt; change = -amt; type = 'expense'; } 
                else if (t.type === 'income' || t.type === 'repayment') { balance += amt; change = amt; type = 'income'; } 
                else if (t.type === 'transfer') { balance -= amt; change = -amt; type = 'transfer_out'; }
            } else if (t.toAccountId === viewingAccount.id && t.type === 'transfer') {
                const inAmt = t.toAmount ? parseFloat(t.toAmount) : amt; balance += inAmt; change = inAmt; type = 'transfer_in';
            }
            if (!isFuture) asOfTodayBalance = balance;
            return { ...t, balanceSnapshot: balance, change, displayType: type, isFuture };
        });

        let monthTxs = [];
        let cycleRange = null;

        if (viewingAccount.type === 'credit' && viewingAccount.closingDay) {
            const cDay = parseInt(viewingAccount.closingDay);
            const [y, m] = accountDetailMonth.split('-').map(Number);
            const endDate = new Date(y, m - 1, cDay);
            const startDate = new Date(y, m - 2, cDay + 1);
            const toStr = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
            cycleRange = `${String(startDate.getMonth()+1)}/${startDate.getDate()} ~ ${String(endDate.getMonth()+1)}/${endDate.getDate()}`;
            monthTxs = withBalance.filter(t => t.date >= toStr(startDate) && t.date <= toStr(endDate));
        } else {
            monthTxs = withBalance.filter(t => String(t.date || '').startsWith(accountDetailMonth));
        }

        // 嚴格反轉 withBalance 順序，確保同日內逐筆餘額由下往上精準對應
        const displayList = [...monthTxs].reverse();

        let mIncome = 0, mExpense = 0, mTrans = 0;
        monthTxs.forEach(t => {
            if (t.displayType === 'income' || t.displayType === 'repayment') mIncome += t.change;
            else if (t.displayType === 'expense' || t.displayType === 'advance') mExpense += Math.abs(t.change);
            else if (t.displayType === 'transfer_in' || t.displayType === 'transfer_out') mTrans += t.change;
        });

        const groupedList = [];
        displayList.forEach(tx => {
            const lastGroup = groupedList[groupedList.length - 1];
            if (lastGroup && lastGroup.date === tx.date) lastGroup.txs.push(tx);
            else groupedList.push({ date: tx.date, txs: [tx] });
        });

        const creditSummary = viewingAccount.type === 'credit'
            ? calculateCreditCardSummary(viewingAccount, transactions, todayStr)
            : null;

        return {
            displayList,
            groupedList,
            stats: { mIncome, mExpense, mTrans },
            currentBalance: asOfTodayBalance,
            projectedBalance: balance,
            creditSummary,
            cycleRange
        };
    }, [viewingAccount, transactions, accountDetailMonth]);

    // 9. 近 12 個月總資產成長曲線（優先採用已存月度快照，無快照的歷史月由實際帳務自動推估）
    const assetTrendData = useMemo(() => {
        const today = new Date();
        const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
        const months = [];
        // 多取 1 個月（共 13 個月）以計算第 1 個顯示月的月增額
        for (let i = 12; i >= 0; i--) {
            const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
            const y = d.getFullYear();
            const m = d.getMonth() + 1;
            const mStr = `${y}-${String(m).padStart(2, '0')}`;
            const endDay = new Date(y, m, 0).getDate();
            const endDateStr = `${mStr}-${String(endDay).padStart(2, '0')}`;
            months.push({ month: mStr, label: `${m}月`, endDateStr });
        }

        // 先算每個月的帳面收支淨儲蓄（用於歸因：資產成長 = 本月淨存 + 投資漲跌/其他）
        const monthlySavingsMap = {};
        transactions.forEach(t => {
            const m = String(t.date || '').substring(0, 7);
            if (!monthlySavingsMap[m]) monthlySavingsMap[m] = 0;
            const baseAmt = getBaseAmt(t, accounts, exchangeRates);
            if (t.type === 'income') monthlySavingsMap[m] += baseAmt;
            else if (t.type === 'expense') monthlySavingsMap[m] -= baseAmt;
        });

        // 依各月底日期推估未存快照月份的帳面總資產
        const estimateAssetAt = (endDateStr) => {
            const bals = {};
            accounts.forEach(a => {
                let init = parseFloat(a.initialBalance) || 0;
                if ((a.type === 'credit' || a.type === 'payable') && init > 0) init = -init;
                bals[a.id] = init;
            });
            transactions.forEach(t => {
                if (t.accountId === OFFSET_ACCOUNT_ID || t.toAccountId === OFFSET_ACCOUNT_ID) return;
                const txDate = String(t.date || '');
                if (!txDate || txDate > endDateStr) return;
                const amt = parseFloat(t.amount) || 0;
                if (t.type === 'income' || t.type === 'repayment') { if (bals[t.accountId] != null) bals[t.accountId] += amt; }
                else if (t.type === 'expense' || t.type === 'advance') { if (bals[t.accountId] != null) bals[t.accountId] -= amt; }
                else if (t.type === 'transfer') {
                    if (bals[t.accountId] != null) bals[t.accountId] -= amt;
                    if (bals[t.toAccountId] != null) bals[t.toAccountId] += (t.toAmount ? parseFloat(t.toAmount) : amt);
                }
            });
            let total = 0;
            let investVal = 0;
            accounts.forEach(a => {
                if (a.includeInTotal === false) return;
                const rate = a.currency !== 'TWD' ? (exchangeRates[a.currency] || 1) : 1;
                const val = (bals[a.id] || 0) * rate;
                total += val;
                if (a.type === 'invest') investVal += val;
            });
            return { totalAsset: Math.round(total), investValue: Math.round(investVal) };
        };

        const rawSeries = months.map(item => {
            const snap = assetSnapshots?.[item.month];
            if (item.month === currentMonthStr) {
                return {
                    ...item,
                    totalAsset: Math.round(stats.totalAsset),
                    investValue: Math.round(stats.investMarketValueTwd || 0),
                    source: 'live',
                    savings: Math.round(monthlySavingsMap[item.month] || 0)
                };
            }
            if (snap && Number.isFinite(parseFloat(snap.totalAsset))) {
                return {
                    ...item,
                    totalAsset: Math.round(parseFloat(snap.totalAsset)),
                    investValue: Number.isFinite(parseFloat(snap.investValue)) ? Math.round(parseFloat(snap.investValue)) : null,
                    source: snap.manual ? 'manual' : 'snapshot',
                    savings: Math.round(monthlySavingsMap[item.month] || 0)
                };
            }
            const est = estimateAssetAt(item.endDateStr);
            return {
                ...item,
                totalAsset: est.totalAsset,
                investValue: est.investValue,
                source: 'estimated',
                savings: Math.round(monthlySavingsMap[item.month] || 0)
            };
        });

        // 計算逐月資產成長與拆解（淨存 vs 投資漲跌／調整），最後回傳近 12 個月
        return rawSeries.slice(1).map((cur, idx) => {
            const prev = rawSeries[idx];
            const delta = cur.totalAsset - prev.totalAsset;
            const deltaPct = prev.totalAsset > 0 ? (delta / prev.totalAsset) * 100 : null;
            const investOrOtherDelta = delta - cur.savings;
            return {
                ...cur,
                prevAsset: prev.totalAsset,
                delta,
                deltaPct,
                investOrOtherDelta
            };
        });
    }, [accounts, transactions, exchangeRates, assetSnapshots, stats.totalAsset, stats.investMarketValueTwd]);

    return {
        stats, spendingProfile, retireProgress, retirementInsight, homeInsight,
        analysisData, groupedTransactions, trendData, accountDetailData, assetTrendData
    };
};