import { CURRENCIES, EXCHANGE_RATE_PROVIDERS } from './constants.js';

// 取得本地今天的日期字串 (YYYY-MM-DD)
export const getLocalToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

// 取得本地本月的日期字串 (YYYY-MM)
export const getLocalMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; };

// 日期月份加減計算 (保留原日期，若目標月天數較少則取該月最後一天)
export const addMonths = (dStr, m) => {
    const [y, M, d] = dStr.split('-').map(Number);
    const nd = new Date(y, M - 1 + m, 1);
    const maxD = new Date(nd.getFullYear(), nd.getMonth() + 1, 0).getDate();
    return `${nd.getFullYear()}-${String(nd.getMonth() + 1).padStart(2, '0')}-${String(Math.min(d, maxD)).padStart(2, '0')}`;
};

// 取得星期幾
export const getDayOfWeek = (dateStr) => { const days = ['週日', '週一', '週二', '週三', '週四', '週五', '週六']; return days[new Date(dateStr).getDay()]; };

// 安全的數字格式化 (加入千分位逗號)
export const safeNum = (val) => { if (val === null || val === undefined) return "0"; const num = parseFloat(val); if (isNaN(num)) return "0"; return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); };

// 安全計算輸入框內的四則運算式（例如 "120+80*2" -> "280"）
export const evaluateAmountExpression = (raw) => {
    const str = String(raw ?? '').trim();
    if (!str) return '';
    const cleanStr = str.replace(/[+\-*/.]+$/, '');
    if (!cleanStr || !/[+\-*/]/.test(cleanStr)) return str;
    if (!/^[0-9+\-*/.\s]+$/.test(cleanStr)) return str;
    try {
        const result = new Function(`return (${cleanStr})`)();
        if (Number.isFinite(result)) {
            return parseFloat(result.toFixed(2)).toString();
        }
    } catch {
        return str;
    }
    return str;
};

// 解析分期備註，回傳 { baseNote, index, total } 或 null
export const parseInstallmentNote = (note) => {
    const match = String(note || '').match(/^(.*?)\s*\((\d+)\/(\d+)期\)\s*$/);
    if (!match) return null;
    return {
        baseNote: match[1].trim(),
        index: parseInt(match[2], 10),
        total: parseInt(match[3], 10)
    };
};

// 尋找同一組分期的所有交易（支援新版的 installmentGroupId，亦向下相容舊版備註比對）
export const findRelatedInstallmentTxs = (targetTx, allTransactions = []) => {
    if (!targetTx) return [];
    let group;
    if (targetTx.installmentGroupId) {
        group = allTransactions.filter(t => t.installmentGroupId === targetTx.installmentGroupId);
    } else {
        const parsed = parseInstallmentNote(targetTx.note);
        if (!parsed) return [targetTx];
        group = allTransactions.filter(t => {
            if (t.type !== targetTx.type || t.accountId !== targetTx.accountId || t.category !== targetTx.category) return false;
            const p = parseInstallmentNote(t.note);
            return p && p.baseNote === parsed.baseNote && p.total === parsed.total;
        });
    }
    return group.sort(compareTransactionsAsc);
};

// 隱私模式金額遮罩
export const maskAmt = (val, isPrivacyMode) => (isPrivacyMode ? '****' : safeNum(val));

// 統一抓取公開即時匯率 (ExchangeRate-API 為主，jsDelivr / Cloudflare CDN 為備援)
// 回傳格式：{ rates: { TWD: 1, USD: 32.xx, ... }, source: string, updatedAt: string }
export const fetchLiveExchangeRates = async () => {
    let lastError = null;

    for (const provider of EXCHANGE_RATE_PROVIDERS) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch(provider.url, { signal: controller.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();

            const rawMap = provider.type === 'er-api' ? data?.rates : data?.twd;
            if (!rawMap || typeof rawMap !== 'object') {
                throw new Error('匯率資料格式異常');
            }

            const rates = { TWD: 1 };
            CURRENCIES.forEach(c => {
                if (c === 'TWD') return;
                const key = provider.type === 'er-api' ? c : c.toLowerCase();
                const foreignPerTwd = parseFloat(rawMap[key]);
                if (Number.isFinite(foreignPerTwd) && foreignPerTwd > 0) {
                    const twdPerForeign = 1 / foreignPerTwd;
                    const decimals = twdPerForeign < 1 ? 4 : 2;
                    rates[c] = parseFloat(twdPerForeign.toFixed(decimals));
                }
            });

            if (Object.keys(rates).length <= 1) {
                throw new Error('未取得有效幣別匯率');
            }

            let updatedAt = getLocalToday();
            if (provider.type === 'er-api' && data.time_last_update_utc) {
                const parsed = new Date(data.time_last_update_utc);
                if (!isNaN(parsed.getTime())) {
                    updatedAt = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
                }
            } else if (provider.type === 'fawaz' && data.date) {
                updatedAt = String(data.date);
            }

            return { rates, source: provider.name, updatedAt };
        } catch (err) {
            lastError = err;
        } finally {
            clearTimeout(timer);
        }
    }

    throw lastError || new Error('無法取得即時匯率');
};

// 解析股票代號所屬市場與查詢參數（支援台股上市/上櫃/ETF 與美股/美股ETF）
const resolveFinMindStockQuery = (rawSymbol, accountCurrency = 'TWD') => {
    const cleaned = String(rawSymbol || '').trim().toUpperCase();
    if (!cleaned) return null;

    // 明確帶 .TW / .TWO 後綴 -> 台股
    if (/\.TWO?$/.test(cleaned)) {
        return {
            raw: cleaned,
            dataId: cleaned.replace(/\.TWO?$/, ''),
            dataset: 'TaiwanStockPrice',
            market: 'TW',
            quoteCurrency: 'TWD'
        };
    }

    // 常見台股/ETF代號格式：4~6 位數字，尾碼可含 1 位英文字母（如 0050, 2330, 00679B, 2881A）
    if (/^\d{4,6}[A-Z]?$/.test(cleaned)) {
        return {
            raw: cleaned,
            dataId: cleaned,
            dataset: 'TaiwanStockPrice',
            market: 'TW',
            quoteCurrency: 'TWD'
        };
    }

    // 其餘視為美股 / 美股 ETF（如 VOO, VT, QQQ, AAPL, BRK.B -> BRK-B）
    const usId = cleaned.replace(/\./g, '-');
    return {
        raw: cleaned,
        dataId: usId,
        dataset: accountCurrency === 'TWD' && /^\d/.test(cleaned) ? 'TaiwanStockPrice' : 'USStockPrice',
        market: accountCurrency === 'TWD' && /^\d/.test(cleaned) ? 'TW' : 'US',
        quoteCurrency: accountCurrency === 'TWD' && /^\d/.test(cleaned) ? 'TWD' : 'USD'
    };
};

// 抓取單一標的最近 21 天內的最新收盤價（直接連線 FinMind 公開 API，原生支援 HTTPS + CORS，免第三方代理與金鑰）
const fetchSingleFinMindQuote = async (query, startDateStr) => {
    const url = `https://api.finmindtrade.com/api/v4/data?dataset=${encodeURIComponent(query.dataset)}&data_id=${encodeURIComponent(query.dataId)}&start_date=${encodeURIComponent(startDateStr)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : [];
        if (rows.length === 0) return null;
        const last = rows[rows.length - 1];
        const closeVal = parseFloat(last.close ?? last.Close);
        if (!Number.isFinite(closeVal) || closeVal <= 0) return null;
        return {
            price: closeVal,
            date: String(last.date || getLocalToday()),
            market: query.market,
            quoteCurrency: query.quoteCurrency
        };
    } finally {
        clearTimeout(timer);
    }
};

// 批次抓取多檔股票最新收盤價（免費、無須金鑰、直連 FinMind 官方公開 API）
// 回傳：{ quotes: { [SYMBOL]: { price, rawPrice, date, market, quoteCurrency, converted } }, failed: string[], source: string }
export const fetchLatestStockQuotes = async (symbols = [], accountCurrency = 'TWD', exchangeRates = {}) => {
    const uniqueSymbols = Array.from(
        new Set((symbols || []).map(s => String(s || '').trim().toUpperCase()).filter(Boolean))
    );
    if (uniqueSymbols.length === 0) {
        return { quotes: {}, failed: [], source: 'FinMind 公開收盤報價' };
    }

    const startObj = new Date();
    startObj.setDate(startObj.getDate() - 21);
    const startDateStr = `${startObj.getFullYear()}-${String(startObj.getMonth() + 1).padStart(2, '0')}-${String(startObj.getDate()).padStart(2, '0')}`;

    const quotes = {};
    const failed = [];

    const rateOf = (cur) => (cur === 'TWD' ? 1 : (parseFloat(exchangeRates?.[cur]) || 1));

    await Promise.all(uniqueSymbols.map(async (sym) => {
        const q = resolveFinMindStockQuery(sym, accountCurrency);
        if (!q) {
            failed.push(sym);
            return;
        }
        try {
            const result = await fetchSingleFinMindQuote(q, startDateStr);
            if (!result) {
                failed.push(sym);
                return;
            }
            let finalPrice = result.price;
            let converted = false;
            if (accountCurrency && result.quoteCurrency !== accountCurrency) {
                const ratio = rateOf(result.quoteCurrency) / rateOf(accountCurrency);
                if (Number.isFinite(ratio) && ratio > 0) {
                    finalPrice = result.price * ratio;
                    converted = true;
                }
            }
            const decimals = finalPrice < 10 ? 4 : 2;
            quotes[sym] = {
                price: parseFloat(finalPrice.toFixed(decimals)),
                rawPrice: result.price,
                date: result.date,
                market: result.market,
                quoteCurrency: result.quoteCurrency,
                converted
            };
        } catch {
            failed.push(sym);
        }
    }));

    return { quotes, failed, source: 'FinMind 公開收盤報價' };
};

// 依出生年月（YYYY-MM）或靜態年齡解析目前精確年齡
export const resolveCurrentAge = (retirement = {}) => {
    const birth = String(retirement?.birthYearMonth || '').trim();
    if (/^\d{4}-\d{2}$/.test(birth)) {
        const [by, bm] = birth.split('-').map(Number);
        const now = new Date();
        const age = (now.getFullYear() - by) + ((now.getMonth() + 1) - bm) / 12;
        if (Number.isFinite(age) && age >= 0 && age <= 120) {
            return parseFloat(age.toFixed(1));
        }
    }
    const fallback = parseFloat(retirement?.currentAge);
    return Number.isFinite(fallback) && fallback >= 0 ? fallback : 30;
};

// 雙桶月複利模擬：投資資產以 expectedReturn 成長、現金類資產以 cashReturn 成長，每月存投優先投入投資資產
export const simulateYearsToTarget = ({
    totalAsset = 0,
    investAsset = 0,
    monthlyContribution = 0,
    target = 0,
    expectedReturn = 6,
    cashReturn = 1.5,
    maxMonths = 1200
}) => {
    if (target <= 0 || totalAsset >= target) return { status: 'achieved', years: 0, months: 0 };

    const invRateM = Math.max(0, expectedReturn) / 100 / 12;
    const cashRateM = Math.max(0, cashReturn) / 100 / 12;
    let invBal = Math.max(0, investAsset);
    let cashBal = totalAsset - invBal; // 可能為正現金或負債

    const firstGain = (invBal * invRateM) + (cashBal > 0 ? cashBal * cashRateM : 0) + monthlyContribution;
    if (firstGain <= 0) {
        return { status: 'negative', years: null, months: null };
    }

    let months = 0;
    while ((invBal + cashBal) < target && months < maxMonths) {
        invBal = invBal * (1 + invRateM);
        if (cashBal > 0) cashBal = cashBal * (1 + cashRateM);
        if (monthlyContribution >= 0) {
            invBal += monthlyContribution;
        } else {
            cashBal += monthlyContribution;
            if (cashBal < 0 && invBal > 0) {
                const draw = Math.min(invBal, Math.abs(cashBal));
                invBal -= draw;
                cashBal += draw;
            }
        }
        months++;
    }

    if ((invBal + cashBal) < target) {
        return { status: 'over_100', years: 100, months: maxMonths };
    }
    return { status: 'ok', years: parseFloat((months / 12).toFixed(1)), months };
};

// 統一計算退休計畫全套核心指標（供 useLedgerStats 與 RetireModal 即時 What-If 試算共用）
export const calculateRetirementPlan = ({
    retirement = {},
    totalAsset = 0,
    investAsset = 0,
    liquidAssets = 0,
    avgMonthlySavings = 0,
    actualAvgMonthlyExpense = 0
}) => {
    const r = retirement || {};
    const resolvedAge = resolveCurrentAge(r);
    const retireAge = parseFloat(r.retireAge) || 60;
    const monthlyExpense = Math.max(0, parseFloat(r.monthlyExpense) || 30000);
    const otherMonthlyIncome = Math.max(0, parseFloat(r.otherMonthlyIncome) || 0);
    const inflation = (r.inflation !== undefined && r.inflation !== '') ? Math.max(0, parseFloat(r.inflation)) : 2;
    const expectedReturn = (r.expectedReturn !== undefined && r.expectedReturn !== '') ? Math.max(0, parseFloat(r.expectedReturn)) : 6;
    const cashReturn = (r.cashReturn !== undefined && r.cashReturn !== '') ? Math.max(0, parseFloat(r.cashReturn)) : 1.5;
    const swr = (r.safeWithdrawalRate !== undefined && r.safeWithdrawalRate !== '') ? Math.max(1, Math.min(10, parseFloat(r.safeWithdrawalRate))) : 4;

    const years = Math.max(0, parseFloat((retireAge - resolvedAge).toFixed(1)));
    const netMonthlyNeedToday = Math.max(0, monthlyExpense - otherMonthlyIncome);
    const futureMonthlyNeed = netMonthlyNeedToday * Math.pow(1 + inflation / 100, years);
    const target = futureMonthlyNeed * 12 * (100 / swr);
    const pct = target > 0 ? Math.min(100, Math.max(0, (totalAsset / target) * 100)) : 100;

    const safeTotal = Math.max(0, totalAsset);
    const safeInvest = Math.min(safeTotal, Math.max(0, investAsset));
    const investRatio = safeTotal > 0 ? (safeInvest / safeTotal) : 0;
    const effectiveReturn = safeTotal > 0
        ? parseFloat((investRatio * expectedReturn + (1 - investRatio) * cashReturn).toFixed(2))
        : expectedReturn;

    // 海岸自由 Coast FIRE 門檻（現在起不再存錢，以目前加權預期報酬複利滾到退休年齡可達標所需的資產）
    const coastRate = effectiveReturn > 0 ? effectiveReturn : expectedReturn;
    const coastFireTarget = years > 0 ? target / Math.pow(1 + coastRate / 100, years) : target;
    const coastFirePct = coastFireTarget > 0 ? Math.min(100, Math.max(0, (totalAsset / coastFireTarget) * 100)) : 100;
    const isCoastAchieved = target > 0 && totalAsset >= coastFireTarget;

    // 目前資產按 SWR 可產生的每月被動現金流 & 覆蓋實際日常開銷比例
    const currentMonthlyPassive = safeTotal * (swr / 100) / 12;
    const expenseBaseline = actualAvgMonthlyExpense > 0 ? actualAvgMonthlyExpense : monthlyExpense;
    const passiveCoveragePct = expenseBaseline > 0 ? (currentMonthlyPassive / expenseBaseline) * 100 : 0;

    // 緊急預備金可撐月數（流動資產 / 實際月均日常花費）
    const emergencyMonths = expenseBaseline > 0 ? parseFloat((Math.max(0, liquidAssets) / expenseBaseline).toFixed(1)) : null;
    const recommendedEmergencyFund = expenseBaseline * 6;
    const excessCash = Math.max(0, liquidAssets - expenseBaseline * 12);

    // 雙桶複利達標年數 + What-If（每月多存 $5,000 可提早幾年）
    const sim = simulateYearsToTarget({
        totalAsset,
        investAsset: safeInvest,
        monthlyContribution: avgMonthlySavings,
        target,
        expectedReturn,
        cashReturn
    });
    const simPlus5k = simulateYearsToTarget({
        totalAsset,
        investAsset: safeInvest,
        monthlyContribution: Math.max(0, avgMonthlySavings) + 5000,
        target,
        expectedReturn,
        cashReturn
    });

    const yearsSavedWith5k = (sim.status === 'ok' && simPlus5k.status === 'ok')
        ? parseFloat(Math.max(0, sim.years - simPlus5k.years).toFixed(1))
        : null;

    return {
        resolvedAge,
        retireAge,
        years,
        monthlyExpense,
        otherMonthlyIncome,
        netMonthlyNeedToday,
        inflation,
        expectedReturn,
        cashReturn,
        effectiveReturn,
        investRatio,
        swr,
        target,
        pct,
        coastFireTarget,
        coastFirePct,
        isCoastAchieved,
        currentMonthlyPassive,
        passiveCoveragePct,
        expenseBaseline,
        emergencyMonths,
        recommendedEmergencyFund,
        excessCash,
        sim,
        estRetireAge: sim.years !== null ? parseFloat((resolvedAge + sim.years).toFixed(1)) : null,
        yearsSavedWith5k
    };
};

// 正規化持股資料（向下相容舊版僅有 { symbol, qty, price(總市值) } 的格式）
export const normalizeHolding = (h = {}) => {
    const symbol = String(h.symbol || '').trim().toUpperCase();
    const qty = parseFloat(h.qty) || 0;
    const rawPrice = parseFloat(h.price) || 0;
    const hasUnitPrice = h.unitPrice !== undefined && h.unitPrice !== '' && h.unitPrice !== null;
    const rawDerivedUnit = qty > 0 && rawPrice > 0 ? (rawPrice / qty) : 0;
    const unitPrice = hasUnitPrice
        ? (parseFloat(h.unitPrice) || 0)
        : (rawDerivedUnit > 0 ? parseFloat(rawDerivedUnit.toFixed(rawDerivedUnit < 10 ? 4 : 2)) : 0);
    const price = (qty > 0 && unitPrice > 0)
        ? parseFloat((qty * unitPrice).toFixed(2))
        : rawPrice;
    const hasCost = h.cost !== undefined && h.cost !== '' && h.cost !== null && !isNaN(parseFloat(h.cost));
    const cost = hasCost ? parseFloat(h.cost) : null;
    return { symbol, qty, unitPrice, price, cost };
};

export const normalizeHoldings = (holdings = []) => {
    if (!Array.isArray(holdings)) return [];
    return holdings.map(normalizeHolding);
};

export const calcHoldingsMarketValue = (holdings = []) => {
    const sum = normalizeHoldings(holdings).reduce((s, h) => s + (parseFloat(h.price) || 0), 0);
    return parseFloat(sum.toFixed(2));
};

// 股票買賣自動連動持股（買進累加股數與成本、賣出扣除股數與比例成本）
export const applyStockTradeToHoldings = (holdings = [], trade = {}) => {
    const list = normalizeHoldings(holdings).map(h => ({ ...h }));
    const symbol = String(trade.symbol || '').trim().toUpperCase();
    const shares = parseFloat(trade.shares) || 0;
    const totalAmount = parseFloat(trade.totalAmount) || 0;
    const action = trade.action;

    if (!symbol || shares <= 0 || (action !== 'buy' && action !== 'sell')) {
        return { holdings: list, marketValue: calcHoldingsMarketValue(list) };
    }

    const tradeUnitPrice = totalAmount > 0 ? parseFloat((totalAmount / shares).toFixed(4)) : 0;
    const idx = list.findIndex(h => h.symbol === symbol);

    if (action === 'buy') {
        if (idx > -1) {
            const cur = list[idx];
            const newQty = parseFloat((cur.qty + shares).toFixed(6));
            const newUnitPrice = tradeUnitPrice > 0 ? tradeUnitPrice : cur.unitPrice;
            const newPrice = newUnitPrice > 0 ? parseFloat((newQty * newUnitPrice).toFixed(2)) : parseFloat((cur.price + totalAmount).toFixed(2));
            const baseCost = cur.cost !== null ? cur.cost : (cur.price || 0);
            const newCost = parseFloat((baseCost + totalAmount).toFixed(2));
            list[idx] = { ...cur, qty: newQty, unitPrice: newUnitPrice, price: newPrice, cost: newCost };
        } else {
            list.push({
                symbol,
                qty: parseFloat(shares.toFixed(6)),
                unitPrice: tradeUnitPrice,
                price: parseFloat(totalAmount.toFixed(2)),
                cost: parseFloat(totalAmount.toFixed(2))
            });
        }
    } else if (action === 'sell') {
        if (idx > -1) {
            const cur = list[idx];
            const newQty = Math.max(0, parseFloat((cur.qty - shares).toFixed(6)));
            if (newQty <= 0.000001) {
                list.splice(idx, 1);
            } else {
                const newUnitPrice = tradeUnitPrice > 0 ? tradeUnitPrice : cur.unitPrice;
                const newPrice = newUnitPrice > 0 ? parseFloat((newQty * newUnitPrice).toFixed(2)) : parseFloat((cur.price * (newQty / cur.qty)).toFixed(2));
                let newCost = cur.cost;
                if (cur.cost !== null) {
                    const explicitCost = parseFloat(trade.costAmount);
                    const reducedCost = (Number.isFinite(explicitCost) && explicitCost >= 0)
                        ? explicitCost
                        : (cur.qty > 0 ? cur.cost * (Math.min(cur.qty, shares) / cur.qty) : 0);
                    newCost = Math.max(0, parseFloat((cur.cost - reducedCost).toFixed(2)));
                }
                list[idx] = { ...cur, qty: newQty, unitPrice: newUnitPrice, price: newPrice, cost: newCost };
            }
        }
    }

    return { holdings: list, marketValue: calcHoldingsMarketValue(list) };
};

// 刪除交易時還原對應持股變動
export const revertStockTradeFromHoldings = (holdings = [], stockTrade = {}) => {
    const list = normalizeHoldings(holdings).map(h => ({ ...h }));
    const symbol = String(stockTrade.symbol || '').trim().toUpperCase();
    const shares = parseFloat(stockTrade.shares) || 0;
    const totalAmount = parseFloat(stockTrade.totalAmount) || 0;
    const costAmount = parseFloat(stockTrade.costAmount);
    const action = stockTrade.action;

    if (!symbol || shares <= 0) {
        return { holdings: list, marketValue: calcHoldingsMarketValue(list) };
    }

    const idx = list.findIndex(h => h.symbol === symbol);

    if (action === 'buy') {
        // 還原買進 -> 扣除股數與當初買進成本
        if (idx > -1) {
            const cur = list[idx];
            const newQty = Math.max(0, parseFloat((cur.qty - shares).toFixed(6)));
            if (newQty <= 0.000001) {
                list.splice(idx, 1);
            } else {
                const newPrice = cur.unitPrice > 0 ? parseFloat((newQty * cur.unitPrice).toFixed(2)) : Math.max(0, parseFloat((cur.price - totalAmount).toFixed(2)));
                const newCost = cur.cost !== null ? Math.max(0, parseFloat((cur.cost - totalAmount).toFixed(2))) : null;
                list[idx] = { ...cur, qty: newQty, price: newPrice, cost: newCost };
            }
        }
    } else if (action === 'sell') {
        // 還原賣出 -> 加回股數與當初扣除的成本
        const restoredCost = (Number.isFinite(costAmount) && costAmount >= 0) ? costAmount : totalAmount;
        const unitPrice = shares > 0 && totalAmount > 0 ? parseFloat((totalAmount / shares).toFixed(4)) : 0;
        if (idx > -1) {
            const cur = list[idx];
            const newQty = parseFloat((cur.qty + shares).toFixed(6));
            const keepUnit = cur.unitPrice > 0 ? cur.unitPrice : unitPrice;
            const newPrice = keepUnit > 0 ? parseFloat((newQty * keepUnit).toFixed(2)) : parseFloat((cur.price + totalAmount).toFixed(2));
            const newCost = cur.cost !== null ? parseFloat((cur.cost + restoredCost).toFixed(2)) : parseFloat(restoredCost.toFixed(2));
            list[idx] = { ...cur, qty: newQty, unitPrice: keepUnit, price: newPrice, cost: newCost };
        } else {
            list.push({
                symbol,
                qty: parseFloat(shares.toFixed(6)),
                unitPrice,
                price: parseFloat((unitPrice > 0 ? shares * unitPrice : restoredCost).toFixed(2)),
                cost: parseFloat(restoredCost.toFixed(2))
            });
        }
    }

    return { holdings: list, marketValue: calcHoldingsMarketValue(list) };
};

// 多帳戶代收代付自動平帳拆解演算法
// 輸入：legs = [{ direction: 'in' | 'out', accountId, amount }]
// 輸出：{ totalIn, totalOut, net, transfers: [{ fromAccountId, toAccountId, amount }], expenses: [{ accountId, amount }], incomes: [{ accountId, amount }] }
export const decomposeSettlementLegs = (legs = []) => {
    let totalIn = 0;
    let totalOut = 0;
    const order = [];
    const deltaMap = {};

    (legs || []).forEach(leg => {
        const accId = leg.accountId;
        const amt = parseFloat(leg.amount);
        if (!accId || !Number.isFinite(amt) || amt <= 0) return;
        const delta = leg.direction === 'in' ? amt : -amt;
        if (leg.direction === 'in') totalIn += amt;
        else totalOut += amt;
        if (!(accId in deltaMap)) {
            order.push(accId);
            deltaMap[accId] = 0;
        }
        deltaMap[accId] = parseFloat((deltaMap[accId] + delta).toFixed(2));
    });

    const ins = [];
    const outs = [];
    order.forEach(accId => {
        const d = deltaMap[accId];
        if (d > 0.005) ins.push({ accountId: accId, rem: d });
        else if (d < -0.005) outs.push({ accountId: accId, rem: parseFloat((-d).toFixed(2)) });
    });

    const transfers = [];
    let i = 0;
    let j = 0;
    while (i < outs.length && j < ins.length) {
        const matched = parseFloat(Math.min(outs[i].rem, ins[j].rem).toFixed(2));
        if (matched > 0.005) {
            transfers.push({
                fromAccountId: outs[i].accountId,
                toAccountId: ins[j].accountId,
                amount: matched
            });
            outs[i].rem = parseFloat((outs[i].rem - matched).toFixed(2));
            ins[j].rem = parseFloat((ins[j].rem - matched).toFixed(2));
        }
        if (outs[i].rem <= 0.005) i++;
        if (ins[j].rem <= 0.005) j++;
    }

    const expenses = outs
        .filter(o => o.rem > 0.005)
        .map(o => ({ accountId: o.accountId, amount: o.rem }));
    const incomes = ins
        .filter(n => n.rem > 0.005)
        .map(n => ({ accountId: n.accountId, amount: n.rem }));

    const net = parseFloat((totalIn - totalOut).toFixed(2));
    return {
        totalIn: parseFloat(totalIn.toFixed(2)),
        totalOut: parseFloat(totalOut.toFixed(2)),
        net,
        transfers,
        expenses,
        incomes
    };
};

// 嚴格一致的交易排序（由舊到新），解決同日內逐筆餘額與清單順序不一致問題
export const compareTransactionsAsc = (a, b) => {
    const dateA = String(a?.date || '');
    const dateB = String(b?.date || '');
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    const timeA = String(a?.createdAt || '');
    const timeB = String(b?.createdAt || '');
    if (timeA !== timeB) return timeA.localeCompare(timeB);
    return String(a?.id || '').localeCompare(String(b?.id || ''));
};

// 預設分期付款表單狀態
export const createDefaultInstallment = () => ({
    enabled: false,
    periods: 3,
    feeMode: 'none',          // 'none' | 'first' | 'per_period' | 'total_even'
    feeAmount: '',
    feeRecordType: 'merge',   // 'merge' (併入該期金額) | 'separate' (手續費獨立一筆支出)
    remainderOn: 'first',     // 'first' | 'last'
    customRows: null          // null 表示自動計算；編輯後為 [{ principal, fee }, ...]
});

// 依總金額、期數、手續費規則與餘數歸屬，產生預設各期本金與手續費陣列
export const buildInstallmentSchedule = ({
    totalAmount = 0,
    periods = 3,
    feeMode = 'none',
    feeAmount = 0,
    remainderOn = 'first'
} = {}) => {
    const p = Math.min(36, Math.max(2, parseInt(periods, 10) || 3));
    const amt = Math.max(0, parseFloat(totalAmount) || 0);
    const feeVal = Math.max(0, parseFloat(feeAmount) || 0);
    const putRemOnLast = remainderOn === 'last';

    const splitValue = (val) => {
        if (val <= 0) return Array(p).fill(0);
        const isWhole = Math.abs(val - Math.round(val)) < 1e-6;
        if (isWhole) {
            const intVal = Math.round(val);
            const base = Math.floor(intVal / p);
            const rem = intVal - base * p;
            return Array.from({ length: p }, (_, i) => {
                if (putRemOnLast) return i === p - 1 ? base + rem : base;
                return i === 0 ? base + rem : base;
            });
        }
        const base = Math.floor((val / p) * 100) / 100;
        const rem = parseFloat((val - base * p).toFixed(2));
        return Array.from({ length: p }, (_, i) => {
            if (putRemOnLast) return i === p - 1 ? parseFloat((base + rem).toFixed(2)) : base;
            return i === 0 ? parseFloat((base + rem).toFixed(2)) : base;
        });
    };

    const principals = splitValue(amt);
    let fees = Array(p).fill(0);
    if (feeVal > 0) {
        if (feeMode === 'first') {
            fees = Array.from({ length: p }, (_, i) => (i === 0 ? parseFloat(feeVal.toFixed(2)) : 0));
        } else if (feeMode === 'per_period') {
            fees = Array(p).fill(parseFloat(feeVal.toFixed(2)));
        } else if (feeMode === 'total_even') {
            fees = splitValue(feeVal);
        }
    }

    return Array.from({ length: p }, (_, i) => ({
        principal: principals[i],
        fee: fees[i]
    }));
};

// 判斷是否為分期交易（支援新欄位 installmentGroupId 與備註 (x/y期) 格式）
export const isInstallmentTx = (tx) => Boolean(tx?.installmentGroupId) || /\(\d+\/\d+期\)/.test(String(tx?.note || ''));

// 計算單張信用卡的精準帳務拆分（A口徑：以 todayStr 為基準）
// 輸出：{ lastClosingDateStr, billedUnpaid, unbilledCurrent, futureInstallments, scheduledPayments, asOfTodayBalance }
export const calculateCreditCardSummary = (acc, transactions = [], todayStr = getLocalToday()) => {
    const cDay = parseInt(acc?.closingDay || 27);
    const [tY, tM, tD] = todayStr.split('-').map(Number);

    // 算出最近一次「已結帳」的結帳日 (嚴格早於今日，若今日 > 結帳日則為本月，否則為上月)
    let closeYear = tY;
    let closeMonth = tD > cDay ? tM : tM - 1;
    if (closeMonth <= 0) {
        closeMonth = 12;
        closeYear -= 1;
    }
    const maxCloseDay = new Date(closeYear, closeMonth, 0).getDate();
    const lastClosingDateStr = `${closeYear}-${String(closeMonth).padStart(2, '0')}-${String(Math.min(cDay, maxCloseDay)).padStart(2, '0')}`;

    let initBal = parseFloat(acc?.initialBalance) || 0;
    if ((acc?.type === 'credit' || acc?.type === 'payable') && initBal > 0) initBal = -initBal;

    let balanceAtLastClosing = initBal;
    let paymentsAfterClosing = 0;
    let unbilledCurrent = 0;
    let futureInstallments = 0;
    let scheduledPayments = 0;

    transactions.forEach(t => {
        if (!t || (t.accountId !== acc.id && t.toAccountId !== acc.id)) return;
        const txDate = String(t.date || '');
        const amt = parseFloat(t.amount) || 0;

        // 計算對這張卡的餘額變動
        let delta = 0;
        let isPaymentIn = false;
        if (t.accountId === acc.id) {
            if (t.type === 'expense' || t.type === 'advance') delta = -amt;
            else if (t.type === 'income' || t.type === 'repayment') delta = amt;
            else if (t.type === 'transfer') delta = -amt;
        } else if (t.toAccountId === acc.id && t.type === 'transfer') {
            delta = t.toAmount ? (parseFloat(t.toAmount) || 0) : amt;
            isPaymentIn = true;
        }

        if (txDate <= lastClosingDateStr) {
            balanceAtLastClosing += delta;
        } else if (txDate <= todayStr) {
            if (isPaymentIn) {
                paymentsAfterClosing += delta;
            } else {
                // 結帳日後～今日的新增消費（扣掉刷退）
                unbilledCurrent += (-delta);
            }
        } else {
            // 未來日期（未到期分期或預約繳款）
            if (isPaymentIn) {
                scheduledPayments += delta;
            } else if (delta < 0) {
                futureInstallments += Math.abs(delta);
            }
        }
    });

    const billedAtClosing = Math.max(0, -balanceAtLastClosing);
    const billedUnpaid = Math.max(0, parseFloat((billedAtClosing - paymentsAfterClosing).toFixed(2)));
    const asOfTodayBalance = parseFloat((balanceAtLastClosing + paymentsAfterClosing - unbilledCurrent).toFixed(2));

    return {
        lastClosingDateStr,
        billedUnpaid,
        unbilledCurrent: parseFloat(Math.max(0, unbilledCurrent).toFixed(2)),
        futureInstallments: parseFloat(futureInstallments.toFixed(2)),
        scheduledPayments: parseFloat(scheduledPayments.toFixed(2)),
        asOfTodayBalance
    };
};