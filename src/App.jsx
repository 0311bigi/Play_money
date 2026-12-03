import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Icon } from './components/Icon';
import { DEFAULT_CATS, ACCOUNT_TYPES, CURRENCIES, DEFAULT_RATES, CATEGORY_COLORS, FALLBACK_COLORS, AVAILABLE_ICONS, OFFSET_ACCOUNT_ID } from './constants';
import { BudgetModal } from './components/BudgetModal';
import { AccountModal } from './components/AccountModal';
import { TransactionModal } from './components/TransactionModal';
import { TransactionList } from './components/TransactionList';
import { RecurringModal } from './components/RecurringModal';
import { CategoryListModal, CategoryEditModal } from './components/CategoryModals';
import { RetireModal } from './components/RetireModal';
import { ExchangeRateModal } from './components/ExchangeRateModal';
import { MarketValueModal } from './components/MarketValueModal';
import { AssetSnapshotModal } from './components/AssetSnapshotModal';
import { SettleModal } from './components/SettleModal';
import { NavBtn, Header } from './components/Layout';
import { useLedgerStats, getBaseAmt } from './hooks/useLedgerStats';
import { DebtsTab } from './pages/DebtsTab';
import { SettingsTab } from './pages/SettingsTab';
import { AnalysisTab } from './pages/AnalysisTab';
import { AssetsTab } from './pages/AssetsTab';
import { HomeTab } from './pages/HomeTab';
import { getLocalToday, getLocalMonth, addMonths, getDayOfWeek, safeNum, maskAmt, fetchLiveExchangeRates, normalizeHoldings, applyStockTradeToHoldings, revertStockTradeFromHoldings, decomposeSettlementLegs } from './utils';

function App() {
    const [sdkReady, setSdkReady] = useState(false);
    const [needConfig, setNeedConfig] = useState(false);
    const [configInput, setConfigInput] = useState('');
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeTab, setActiveTab] = useState('home');
    const [homeFilter, setHomeFilter] = useState('all');
    
    const [transactions, setTransactions] = useState([]);
    const [accounts, setAccounts] = useState([]);
    const [categories, setCategories] = useState(DEFAULT_CATS);
    const [recurring, setRecurring] = useState([]);
    const [retirement, setRetirement] = useState({ currentAge:30, retireAge:60, monthlyExpense:30000, inflation:2 });
    const [exchangeRates, setExchangeRates] = useState(DEFAULT_RATES);
    const [assetSnapshots, setAssetSnapshots] = useState({});
    const [monthlyBudget, setMonthlyBudget] = useState(30000);
    const [books, setBooks] = useState([]);
    const [currentBook, setCurrentBook] = useState({ id:'main', name:'日常帳本', currency:'TWD' });

    const [currentLedgerMonth, setCurrentLedgerMonth] = useState(getLocalMonth());
    const [analysisMode, setAnalysisMode] = useState('month'); 
    const [analysisType, setAnalysisType] = useState('expense');
    const [expandedCategory, setExpandedCategory] = useState(null); 
    const [expandedSubCategory, setExpandedSubCategory] = useState(null);
    
    const [modal, setModal] = useState(null); 
    const [editTarget, setEditTarget] = useState(null);
    const [selectedCategory, setSelectedCategory] = useState(null); 
    
    const [txForm, setTxForm] = useState({ type:'expense', amount:'', toAmount:'', category:'', subCategory:'', accountId:'', toAccountId:'', debtor:'', date:getLocalToday(), note:'', currency:'TWD' });
    const [editingTx, setEditingTx] = useState(null);
    const [accForm, setAccForm] = useState({ name:'', type:'cash', currency:'TWD', initialBalance:'', includeInTotal: true, isArchived: false });
    const [showArchived, setShowArchived] = useState(false); 
    const [recForm, setRecForm] = useState({ name:'', type:'expense', amount:'', frequency:'monthly', month:1, day:1, accountId:'', toAccountId:'', category:'', subCategory:'', startDate: getLocalToday(), endDate:'' });
    const [retireForm, setRetireForm] = useState({});
    const [newCatForm, setNewCatForm] = useState({ name: '', type: 'expense', icon: 'tag' });
    
    const [isAdvanceSplit, setIsAdvanceSplit] = useState(false);
    const [splitData, setSplitData] = useState({ advances:[{debtor:'',amount:''}], principalAmount:'', sourceAccountId:'' });
    const [stockForm, setStockForm] = useState({ enabled: false, symbol: '', shares: '' });
    const [settlementLegs, setSettlementLegs] = useState([
        { direction: 'in', accountId: '', amount: '' },
        { direction: 'out', accountId: '', amount: '' }
    ]);
    const [installment, setInstallment] = useState({ enabled:false, periods:3 });
    const [settleToAccount, setSettleToAccount] = useState('');
    const [settleDate, setSettleDate] = useState(getLocalToday());
    const [newMarketValue, setNewMarketValue] = useState('');
    const [holdingForm, setHoldingForm] = useState([]);
    const [editingCategoryType, setEditingCategoryType] = useState('expense');
    const [editingCategory, setEditingCategory] = useState(null);
    const [settleTargetTx, setSettleTargetTx] = useState(null);
    const [isOffset, setIsOffset] = useState(false);
    const [offsetTargetId, setOffsetTargetId] = useState('');
    const [viewingAccount, setViewingAccount] = useState(null);
    const [accountDetailMonth, setAccountDetailMonth] = useState(getLocalMonth());
    const [isReconcileMode, setIsReconcileMode] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [isPrivacyMode, setIsPrivacyMode] = useState(() => localStorage.getItem('my_ledger_privacy_mode') === 'true');

    const togglePrivacyMode = () => {
        setIsPrivacyMode(prev => {
            const next = !prev;
            localStorage.setItem('my_ledger_privacy_mode', String(next));
            return next;
        });
    };

    const fileInputRef = useRef(null);
    const fbRef = useRef(null);
    const authRef = useRef(null);
    const dbRef = useRef(null);
    const appId = 'my-cloud-ledger-pro';
    const dragItem = useRef(null);
    const dragOverItem = useRef(null);
    const lastSavedSnapshotKey = useRef('');

    const saveData = async (col, data, id=null) => {
        if (!user || !fbRef.current || !dbRef.current) return;
        const ref = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        const cleanData = JSON.parse(JSON.stringify(data));
        
        if (id) {
            await fbRef.current.setDoc(fbRef.current.doc(ref, col, id), cleanData, { merge: true });
        } else {
            await fbRef.current.addDoc(fbRef.current.collection(ref, col), { 
                ...cleanData, 
                createdAt: cleanData.createdAt || new Date().toISOString() 
            });
        }
    };

    const toggleReconcile = async (txId, currentStatus, e) => {
        e.stopPropagation();
        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            await fbRef.current.updateDoc(fbRef.current.doc(userRef, 'transactions', txId), { isReconciled: !currentStatus });
        } catch (err) {
            console.error(err);
            alert('更新對帳狀態失敗');
        }
    };

    const finishReconcile = async () => {
        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            const todayStr = getLocalToday(); 
            await fbRef.current.updateDoc(fbRef.current.doc(userRef, 'accounts', viewingAccount.id), { lastReconciledDate: todayStr });
            setViewingAccount(prev => ({ ...prev, lastReconciledDate: todayStr }));
            setIsReconcileMode(false);
            alert('✅ 對帳完成！已更新最後對帳日。');
        } catch (err) {
            console.error(err);
        }
    };

    useEffect(() => {
        const init = () => {
            if (window.isFirebaseSDKReady) {
                try {
                    let cfg = window.EMBEDDED_CONFIG;
                    if (!cfg) {
                        cfg = window.__firebase_config ? JSON.parse(window.__firebase_config) : JSON.parse(localStorage.getItem('my_ledger_firebase_config'));
                    }

                    if (cfg) {
                        const existingApps = window.FirebaseSDK.getApps ? window.FirebaseSDK.getApps() : [];
                        const app = existingApps.length > 0 ? window.FirebaseSDK.getApp() : window.FirebaseSDK.initializeApp(cfg);
                        fbRef.current = window.FirebaseSDK;
                        try {
                            authRef.current = window.FirebaseSDK.initializeAuth(app, {
                                persistence: [
                                    window.FirebaseSDK.indexedDBLocalPersistence,
                                    window.FirebaseSDK.browserLocalPersistence
                                ],
                                popupRedirectResolver: window.FirebaseSDK.browserPopupRedirectResolver
                            });
                        } catch {
                            authRef.current = window.FirebaseSDK.getAuth(app);
                        }
                        try {
                            const db = window.FirebaseSDK.initializeFirestore(app, {
                                localCache: window.FirebaseSDK.persistentLocalCache({
                                    tabManager: window.FirebaseSDK.persistentMultipleTabManager()
                                })
                            });
                            dbRef.current = db;
                        } catch (err) {
                            dbRef.current = window.FirebaseSDK.getFirestore(app);
                            console.log('離線快取啟動失敗:', err.message);
                        }
                        setSdkReady(true);
                    } else { setNeedConfig(true); setLoading(false); }
                } catch (e) { setNeedConfig(true); setLoading(false); }
            } else setTimeout(init, 100);
        };
        init();
    }, []);

    const handleSaveConfig = () => {
        try {
            let v = configInput.trim().replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":').replace(/,\s*\}/g, '}').replace(/,\s*\]/g, ']');
            if(v.includes("const")) v = v.substring(v.indexOf('{'), v.lastIndexOf('}')+1);
            const c = JSON.parse(v);
            if(!c.apiKey) throw new Error("缺少 apiKey");
            localStorage.setItem('my_ledger_firebase_config', JSON.stringify(c));
            window.location.reload();
        } catch(e) { setError({ title:"設定無效", message:e.message }); }
    };

    useEffect(() => {
        const timer = setTimeout(() => { 
            if (loading && !needConfig) { 
                setLoading(false); 
                setError({ title: "連線逾時", message: "系統連線過久，請檢查網路狀態。" }); 
            } 
        }, 15000); 
        return () => clearTimeout(timer);
    }, [loading, needConfig]);

    useEffect(() => {
        if (!sdkReady || !authRef.current) return;
        let isCancelled = false;
        let unsubAuth = null;

        const setupAuth = async () => {
            try {
                // 等待 Firebase 先從 IndexedDB / localStorage 完整還原既有的 Google 登入狀態
                if (typeof authRef.current.authStateReady === 'function') {
                    await authRef.current.authStateReady();
                }
                if (isCancelled) return;

                if (authRef.current.currentUser) {
                    setError(null);
                    setUser(authRef.current.currentUser);
                } else {
                    try {
                        await fbRef.current.signInAnonymously(authRef.current);
                    } catch (e) {
                        if (!isCancelled) {
                            setError({ title: "登入失敗", message: e?.message || "請檢查網域授權" });
                            setLoading(false);
                        }
                    }
                }

                unsubAuth = fbRef.current.onAuthStateChanged(authRef.current, (u) => {
                    if (isCancelled) return;
                    if (u) {
                        setError(null);
                        setUser(u);
                    }
                });
            } catch (err) {
                console.error('Auth 初始化失敗:', err);
                if (!isCancelled) {
                    setError({ title: "登入初始化失敗", message: err?.message || "請重新整理網頁" });
                    setLoading(false);
                }
            }
        };

        setupAuth();
        return () => {
            isCancelled = true;
            if (unsubAuth) unsubAuth();
        };
    }, [sdkReady]);

    const handleGoogleLogin = async () => { 
        try {
            setError(null);
            const provider = new fbRef.current.GoogleAuthProvider();
            await fbRef.current.signInWithPopup(
                authRef.current,
                provider,
                fbRef.current.browserPopupRedirectResolver
            );
        } 
        catch(e) { setError({title:"登入錯誤", message:e.message}); } 
    };

    useEffect(() => {
        if (!user || !sdkReady) return;
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        let latestAccounts = [];
        let latestRecurring = [];
        let accountsLoaded = false;
        let recurringLoaded = false;
        let isCheckingRecurring = false;
        
        const checkAutoPay = async (accs) => {
            const m = getLocalMonth();
            const cards = accs.filter(a => a.type==='credit' && a.autoPayment && a.autoPaymentAccount);
            if (cards.length === 0) return;
            const batch = fbRef.current.writeBatch(dbRef.current);
            let hasUpd = false;
            cards.forEach(c => {
                if (c.lastAutoPaymentMonth !== m && new Date().getDate() >= parseInt(c.paymentDueDay||15)) {
                    const customAutoRef = fbRef.current.doc(fbRef.current.collection(userRef, 'transactions'), `auto_${c.id}_${m}`);
                    batch.set(customAutoRef, {
                        type: 'transfer', amount: 0, category: '自動繳款', accountId: c.autoPaymentAccount, toAccountId: c.id, date: getLocalToday(), bookId: 'main', note: `[系統] 卡費 (${c.name})`, createdAt: new Date().toISOString()
                    });
                    batch.update(fbRef.current.doc(userRef, 'accounts', c.id), { lastAutoPaymentMonth: m });
                    hasUpd = true;
                }
            });
            if (hasUpd) await batch.commit();
        };

        const checkRecurring = async (recs, accs) => {
            if (isCheckingRecurring) return;
            isCheckingRecurring = true;
            try {
                const m = getLocalMonth();
                const todayStr = getLocalToday();
                const todayDateObj = new Date();
                const currentDay = todayDateObj.getDate();
                const currentMonth = todayDateObj.getMonth() + 1;
                const fallbackAccountId = accs.find(a => !a.isArchived)?.id || accs[0]?.id || '';
                
                const batch = fbRef.current.writeBatch(dbRef.current);
                let hasUpd = false;
                
                recs.forEach(r => {
                    if (r.startDate && todayStr < r.startDate) return;
                    if (r.endDate && todayStr > r.endDate) return;

                    let shouldRun = false;
                    const freq = r.frequency || 'monthly'; 

                    if (freq === 'monthly') {
                        if (currentDay >= parseInt(r.day)) shouldRun = true;
                    } else if (freq === 'yearly') {
                        if (currentMonth === parseInt(r.month) && currentDay >= parseInt(r.day)) shouldRun = true;
                    }

                    if (shouldRun && r.lastCreatedMonth !== m) {
                        const targetAccId = r.accountId || fallbackAccountId;
                        if (!targetAccId) return;
                        const newTx = {
                            type: r.type,
                            amount: r.amount,
                            accountId: targetAccId, 
                            toAccountId: r.toAccountId || '', 
                            category: r.type === 'transfer' ? '轉帳' : (r.category || '固定收支'),
                            subCategory: r.subCategory || '',
                            date: getLocalToday(),
                            note: `[固定] ${r.name}`,
                            bookId: 'main',
                            createdAt: new Date().toISOString()
                        };
                        
                        const customTxRef = fbRef.current.doc(fbRef.current.collection(userRef, 'transactions'), `rec_${r.id}_${m}`);
                        batch.set(customTxRef, newTx);
                        batch.update(fbRef.current.doc(userRef, 'recurring', r.id), { lastCreatedMonth: m });
                        hasUpd = true;
                    }
                });
                if(hasUpd) await batch.commit();
            } finally {
                isCheckingRecurring = false;
            }
        };

        const unsubs = [
            fbRef.current.onSnapshot(fbRef.current.collection(userRef, 'transactions'), s => {
                const docs = s.docs.map(d => ({ ...d.data(), id: d.id }));
                docs.sort((a, b) => {
                    const dateA = String(a.date || '');
                    const dateB = String(b.date || '');
                    if (dateA !== dateB) return dateB.localeCompare(dateA);
                    const timeA = String(a.createdAt || '');
                    const timeB = String(b.createdAt || '');
                    return timeB.localeCompare(timeA);
                });
                setTransactions(docs);
            }),
            fbRef.current.onSnapshot(fbRef.current.collection(userRef, 'accounts'), s => { 
                const a = s.docs.map(d=>({id:d.id,...d.data()})).sort((a, b) => (a.order || 0) - (b.order || 0)); 
                latestAccounts = a;
                accountsLoaded = true;
                setAccounts(a); 
                checkAutoPay(a); 
                if (recurringLoaded) checkRecurring(latestRecurring, latestAccounts);
            }),
            fbRef.current.onSnapshot(fbRef.current.doc(userRef, 'settings', 'config'), d => { 
                if(d.exists()) { 
                    const data = d.data();
                    if (data.categories) setCategories(data.categories); 
                    if (data.budget) setMonthlyBudget(data.budget); 
                } 
            }),
            fbRef.current.onSnapshot(fbRef.current.doc(userRef, 'settings', 'rates'), d => { 
                if(d.exists()) setExchangeRates(prev => ({ ...prev, ...d.data() })); 
            }),
            fbRef.current.onSnapshot(fbRef.current.doc(userRef, 'settings', 'retirement'), d => { 
                if(d.exists()) setRetirement(d.data()); 
            }),
            fbRef.current.onSnapshot(fbRef.current.doc(userRef, 'settings', 'assetHistory'), d => {
                if (d.exists()) setAssetSnapshots(d.data().snapshots || {});
                else setAssetSnapshots({});
            }),
            fbRef.current.onSnapshot(fbRef.current.collection(userRef, 'recurring'), s => {
                const r = s.docs.map(d=>({id:d.id,...d.data()}));
                latestRecurring = r;
                recurringLoaded = true;
                setRecurring(r);
                if (accountsLoaded) checkRecurring(latestRecurring, latestAccounts);
            }),
            fbRef.current.onSnapshot(fbRef.current.collection(userRef, 'books'), s => {
                setBooks([{id:'main',name:'日常帳本',currency:'TWD'},...s.docs.map(d=>({id:d.id,...d.data()}))]);
            })
        ];
        setLoading(false);
        return () => unsubs.forEach(u => u());
    }, [user, sdkReady]);
    
    useEffect(() => {
        if (!user || !sdkReady) return;
        let isCancelled = false;
        const autoFetchRates = async () => {
            try {
                const { rates } = await fetchLiveExchangeRates();
                if (isCancelled) return;
                const fetchedRates = {};
                CURRENCIES.forEach(c => {
                    if (c === 'TWD') return;
                    const val = parseFloat(rates[c]);
                    if (Number.isFinite(val) && val > 0) {
                        fetchedRates[c] = val;
                    }
                });
                if (Object.keys(fetchedRates).length > 0) {
                    setExchangeRates(prev => ({ ...prev, ...fetchedRates }));
                    await fbRef.current.setDoc(
                        fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid, 'settings', 'rates'),
                        fetchedRates,
                        { merge: true }
                    );
                }
            } catch(e) { console.log("自動更新匯率失敗", e); }
        };
        autoFetchRates();
        return () => { isCancelled = true; };
    }, [user, sdkReady]); 

    // 💡 關鍵修復：優先處理分期付款（包含新增與將舊交易修改為分期）
    const handleTxSave = async () => {
        if (!user) { alert('連線狀態異常，請重新整理網頁確保已登入！'); return; }

        // 💡 多帳戶結算（代收代付自動平帳）
        if (txForm.type === 'settlement') {
            const validLegs = settlementLegs.filter(l => l.accountId && parseFloat(l.amount) > 0);
            if (validLegs.length === 0) { alert('請至少輸入一筆有效的帳戶與金額'); return; }

            const legCurrencies = new Set(validLegs.map(l => accounts.find(a => a.id === l.accountId)?.currency || 'TWD'));
            if (legCurrencies.size > 1) { alert('結算模式目前僅支援相同幣別的帳戶'); return; }

            const { transfers, expenses, incomes, net } = decomposeSettlementLegs(validLegs);
            if (transfers.length === 0 && expenses.length === 0 && incomes.length === 0) {
                alert('所有帳戶淨變動為 0，無需寫入紀錄');
                return;
            }

            const netType = net < 0 ? 'expense' : 'income';
            const catList = categories[netType] || [];
            const resolvedCategory = catList.some(c => c.name === txForm.category)
                ? txForm.category
                : (catList[0]?.name || '未分類');
            const resolvedSubCategory = catList.some(c => c.name === txForm.category) ? (txForm.subCategory || '') : '';
            const notePrefix = txForm.note ? `${txForm.note} ` : '';
            const getAccRate = (accId) => {
                const a = accounts.find(x => x.id === accId);
                return (a && a.currency !== 'TWD') ? (exchangeRates[a.currency] || 1) : 1;
            };

            setModal(null);
            setEditingTx(null);
            setSettlementLegs([
                { direction: 'in', accountId: '', amount: '' },
                { direction: 'out', accountId: '', amount: '' }
            ]);

            try {
                const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
                const txCol = fbRef.current.collection(userRef, 'transactions');
                const batch = fbRef.current.writeBatch(dbRef.current);
                const nowTime = Date.now();
                let seq = 0;

                transfers.forEach(tr => {
                    batch.set(fbRef.current.doc(txCol), {
                        type: 'transfer',
                        amount: tr.amount,
                        category: '轉帳',
                        subCategory: '',
                        accountId: tr.fromAccountId,
                        toAccountId: tr.toAccountId,
                        date: txForm.date,
                        bookId: currentBook.id,
                        exchangeRate: getAccRate(tr.fromAccountId),
                        note: `${notePrefix}(代收轉付過水)`,
                        createdAt: new Date(nowTime + seq * 200).toISOString()
                    });
                    seq++;
                });

                expenses.forEach(ex => {
                    batch.set(fbRef.current.doc(txCol), {
                        type: 'expense',
                        amount: ex.amount,
                        category: resolvedCategory,
                        subCategory: resolvedSubCategory,
                        accountId: ex.accountId,
                        date: txForm.date,
                        bookId: currentBook.id,
                        exchangeRate: getAccRate(ex.accountId),
                        note: txForm.note || '結算淨支出',
                        createdAt: new Date(nowTime + seq * 200).toISOString()
                    });
                    seq++;
                });

                incomes.forEach(inc => {
                    batch.set(fbRef.current.doc(txCol), {
                        type: 'income',
                        amount: inc.amount,
                        category: resolvedCategory,
                        subCategory: resolvedSubCategory,
                        accountId: inc.accountId,
                        date: txForm.date,
                        bookId: currentBook.id,
                        exchangeRate: getAccRate(inc.accountId),
                        note: txForm.note || '結算淨收入',
                        createdAt: new Date(nowTime + seq * 200).toISOString()
                    });
                    seq++;
                });

                await batch.commit();
            } catch (e) {
                console.error("結算儲存失敗詳情", e);
                alert("結算儲存失敗: " + e.message);
            }
            return;
        }

        let finalAmtStr = String(txForm.amount || '');
        try {
            const cleanStr = finalAmtStr.replace(/[+\-*/.]+$/, ''); 
            if (/[+\-*/]/.test(cleanStr)) {
                const result = new Function('return ' + cleanStr)();
                if (Number.isFinite(result)) finalAmtStr = result;
            }
        } catch(e) {}
        
        const amt = parseFloat(finalAmtStr);
        if (!amt) { alert('請輸入金額或完成計算'); return; }

        if (txForm.type === 'transfer') {
            if (!txForm.accountId || !txForm.toAccountId) { alert('請選擇轉出與轉入帳戶'); return; }
            if (!editingTx && stockForm.enabled) {
                const sym = String(stockForm.symbol || '').trim().toUpperCase();
                const sh = parseFloat(stockForm.shares);
                if (!sym) { alert('請輸入或選擇股票代號'); return; }
                if (!Number.isFinite(sh) || sh <= 0) { alert('請輸入大於 0 的股數'); return; }
            }
        } else {
            if (!txForm.accountId && !isOffset) { alert('請選擇帳戶'); return; }
            if (isOffset && !offsetTargetId) { alert('請選擇要抵扣的待收對象'); return; }
        }

        if (txForm.type === 'income' && isAdvanceSplit) {
            const principalCheck = parseFloat(splitData.principalAmount);
            if (!splitData.sourceAccountId) { alert('請選擇本金轉出的投資帳戶'); return; }
            if (splitData.sourceAccountId === txForm.accountId) { alert('本金轉出的投資帳戶與入帳帳戶不能相同'); return; }
            if (isNaN(principalCheck) || principalCheck < 0) { alert('請輸入有效的本金金額'); return; }
            if (!editingTx && stockForm.enabled) {
                const sym = String(stockForm.symbol || '').trim().toUpperCase();
                const sh = parseFloat(stockForm.shares);
                if (!sym) { alert('請選擇賣出的股票標的'); return; }
                if (!Number.isFinite(sh) || sh <= 0) { alert('請輸入大於 0 的賣出股數'); return; }
            }
        }

        let finalCategory = txForm.category;
        if (!finalCategory && txForm.type !== 'transfer') {
            if (categories[txForm.type] && categories[txForm.type].length > 0) finalCategory = categories[txForm.type][0].name;
            else finalCategory = '未分類';
        } else if (txForm.type === 'transfer') finalCategory = '轉帳';
        
        const selectedAcc = accounts.find(a => a.id === txForm.accountId);
        const currentRate = (selectedAcc && selectedAcc.currency !== 'TWD') ? (exchangeRates[selectedAcc.currency] || 1) : 1;

        const currentInstallment = { ...installment };
        const currentIsAdvanceSplit = isAdvanceSplit;
        const currentSplitData = { ...splitData };
        const currentStockForm = { ...stockForm };
        const currentEditingTx = editingTx;
        const currentIsOffset = isOffset;
        const currentOffsetTargetId = offsetTargetId;

        setModal(null);
        setEditingTx(null);
        setInstallment({ enabled: false, periods: 3 });
        setIsAdvanceSplit(false);
        setStockForm({ enabled: false, symbol: '', shares: '' });

        const base = { 
            ...txForm, 
            bookId: currentBook.id, 
            amount: amt, 
            category: finalCategory, 
            exchangeRate: currentRate
        };

        if (base.type !== 'transfer') {
            delete base.toAccountId;
            delete base.toAmount;
        }

        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            const txCol = fbRef.current.collection(userRef, 'transactions');

            // 💡 修正處：只要是「支出」且勾選了「分期付款」（不管是全新新增或是修改既有交易）
            if (txForm.type === 'expense' && currentInstallment && currentInstallment.enabled) {
                const p = parseInt(currentInstallment.periods) || 3;
                const per = Math.floor(amt / p);
                const firstPer = amt - (per * (p - 1));
                const batch = fbRef.current.writeBatch(dbRef.current);
                const nowTime = new Date().getTime();

                // 如果是編輯舊交易，先把舊的那一筆刪除，再拆分成 N 筆分期
                if (currentEditingTx && currentEditingTx.id) {
                    batch.delete(fbRef.current.doc(userRef, 'transactions', currentEditingTx.id));
                }

                for (let i = 0; i < p; i++) {
                    const newDocRef = fbRef.current.doc(txCol);
                    const itemData = JSON.parse(JSON.stringify({
                        ...base,
                        amount: (i === 0 ? firstPer : per),
                        date: addMonths(txForm.date, i),
                        note: `${txForm.note ? txForm.note + ' ' : ''}(${i + 1}/${p}期)`,
                        createdAt: new Date(nowTime + i * 200).toISOString()
                    }));
                    delete itemData.id;
                    batch.set(newDocRef, itemData);
                }

                await batch.commit();
                return;
            }

            // 💡 投資贖回（本金轉回 + 獲利/虧損自動拆分 + 選填連動扣除股數）
            if (txForm.type === 'income' && currentIsAdvanceSplit) {
                const principal = parseFloat(currentSplitData.principalAmount) || 0;
                const profit = parseFloat((amt - principal).toFixed(2));
                const sourceAcc = accounts.find(a => a.id === currentSplitData.sourceAccountId);
                const targetAcc = accounts.find(a => a.id === txForm.accountId);
                const sourceRate = (sourceAcc && sourceAcc.currency !== 'TWD') ? (exchangeRates[sourceAcc.currency] || 1) : 1;
                const targetRate = (targetAcc && targetAcc.currency !== 'TWD') ? (exchangeRates[targetAcc.currency] || 1) : 1;
                const isDiffCurrency = sourceAcc && targetAcc && sourceAcc.currency !== targetAcc.currency;

                const batch = fbRef.current.writeBatch(dbRef.current);
                const nowTime = Date.now();

                if (currentEditingTx && currentEditingTx.id) {
                    batch.delete(fbRef.current.doc(userRef, 'transactions', currentEditingTx.id));
                }

                let stockTradeMeta = null;
                let autoNoteSuffix = txForm.note;
                if (!currentEditingTx && currentStockForm.enabled && sourceAcc) {
                    const sym = String(currentStockForm.symbol || '').trim().toUpperCase();
                    const sh = parseFloat(currentStockForm.shares) || 0;
                    if (sym && sh > 0) {
                        const saleInSource = isDiffCurrency ? parseFloat((amt * (targetRate / sourceRate)).toFixed(2)) : amt;
                        const costInSource = isDiffCurrency ? parseFloat((principal * (targetRate / sourceRate)).toFixed(2)) : principal;
                        const { holdings: updatedHoldings, marketValue: updatedMarketValue } = applyStockTradeToHoldings(sourceAcc.holdings || [], {
                            action: 'sell',
                            symbol: sym,
                            shares: sh,
                            totalAmount: saleInSource,
                            costAmount: costInSource
                        });
                        batch.update(fbRef.current.doc(userRef, 'accounts', sourceAcc.id), {
                            holdings: updatedHoldings,
                            marketValue: updatedMarketValue
                        });
                        stockTradeMeta = {
                            action: 'sell',
                            symbol: sym,
                            shares: sh,
                            totalAmount: saleInSource,
                            costAmount: costInSource,
                            investAccountId: sourceAcc.id
                        };
                        if (!autoNoteSuffix) autoNoteSuffix = `${sym} (${safeNum(sh)}股)`;
                    }
                }

                // 本金轉回入帳帳戶（若虧損則實際轉回入帳金額為 amt，差額記為投資帳戶虧損）
                const transferToTargetAmt = profit >= 0 ? principal : amt;
                let stockTagAssigned = false;
                if (transferToTargetAmt > 0) {
                    const transferOutAmt = isDiffCurrency
                        ? parseFloat((transferToTargetAmt * (targetRate / sourceRate)).toFixed(2))
                        : transferToTargetAmt;
                    const transferTx = {
                        type: 'transfer',
                        amount: transferOutAmt,
                        ...(isDiffCurrency ? { toAmount: transferToTargetAmt } : {}),
                        category: '轉帳',
                        subCategory: '',
                        accountId: currentSplitData.sourceAccountId,
                        toAccountId: txForm.accountId,
                        date: txForm.date,
                        bookId: currentBook.id,
                        exchangeRate: sourceRate,
                        note: `投資贖回本金${autoNoteSuffix ? ': ' + autoNoteSuffix : ''}`,
                        ...(stockTradeMeta ? { stockTrade: stockTradeMeta } : {}),
                        createdAt: new Date(nowTime).toISOString()
                    };
                    if (stockTradeMeta) stockTagAssigned = true;
                    batch.set(fbRef.current.doc(txCol), transferTx);
                }

                if (profit > 0) {
                    const profitTx = JSON.parse(JSON.stringify({
                        ...base,
                        type: 'income',
                        amount: profit,
                        note: `投資贖回獲利${autoNoteSuffix ? ': ' + autoNoteSuffix : ''}`,
                        ...(stockTradeMeta && !stockTagAssigned ? { stockTrade: stockTradeMeta } : {}),
                        createdAt: new Date(nowTime + 200).toISOString()
                    }));
                    delete profitTx.id;
                    batch.set(fbRef.current.doc(txCol), profitTx);
                } else if (profit < 0) {
                    const lossInSource = isDiffCurrency
                        ? parseFloat((Math.abs(profit) * (targetRate / sourceRate)).toFixed(2))
                        : Math.abs(profit);
                    const lossTx = JSON.parse(JSON.stringify({
                        ...base,
                        type: 'expense',
                        accountId: currentSplitData.sourceAccountId,
                        amount: lossInSource,
                        exchangeRate: sourceRate,
                        note: `投資贖回虧損${autoNoteSuffix ? ': ' + autoNoteSuffix : ''}`,
                        ...(stockTradeMeta && !stockTagAssigned ? { stockTrade: stockTradeMeta } : {}),
                        createdAt: new Date(nowTime + 200).toISOString()
                    }));
                    delete lossTx.id;
                    batch.set(fbRef.current.doc(txCol), lossTx);
                }

                await batch.commit();
                return;
            }

            // 💡 一般「編輯」非分期交易
            if (currentEditingTx) {
                const cleanBase = { ...base }; 
                delete cleanBase.id;
                await saveData('transactions', cleanBase, currentEditingTx.id);
                return;
            }

            // 💡 轉帳連動股票買進／賣出（自動加減股數與市值）
            if (txForm.type === 'transfer' && currentStockForm.enabled) {
                const sourceAcc = accounts.find(a => a.id === txForm.accountId);
                const targetAcc = accounts.find(a => a.id === txForm.toAccountId);
                const isBuyInvest = targetAcc && targetAcc.type === 'invest';
                const isSellInvest = !isBuyInvest && sourceAcc && sourceAcc.type === 'invest';
                const investAcc = isBuyInvest ? targetAcc : (isSellInvest ? sourceAcc : null);

                if (investAcc) {
                    const sym = String(currentStockForm.symbol || '').trim().toUpperCase();
                    const sh = parseFloat(currentStockForm.shares) || 0;
                    const action = isBuyInvest ? 'buy' : 'sell';
                    const isDiffCurrency = sourceAcc && targetAcc && sourceAcc.currency !== targetAcc.currency;
                    const investAmt = isBuyInvest
                        ? (isDiffCurrency && parseFloat(txForm.toAmount) > 0 ? parseFloat(txForm.toAmount) : amt)
                        : amt;

                    const prevHolding = normalizeHoldings(investAcc.holdings || []).find(h => h.symbol === sym);
                    const { holdings: updatedHoldings, marketValue: updatedMarketValue } = applyStockTradeToHoldings(investAcc.holdings || [], {
                        action,
                        symbol: sym,
                        shares: sh,
                        totalAmount: investAmt
                    });
                    const nextHolding = updatedHoldings.find(h => h.symbol === sym);
                    const costDelta = action === 'buy'
                        ? investAmt
                        : (prevHolding && prevHolding.cost !== null
                            ? Math.max(0, parseFloat((prevHolding.cost - (nextHolding?.cost || 0)).toFixed(2)))
                            : investAmt);

                    const batch = fbRef.current.writeBatch(dbRef.current);
                    const txPayload = JSON.parse(JSON.stringify({
                        ...base,
                        note: txForm.note || `${action === 'buy' ? '買進' : '賣出'} ${sym} (${safeNum(sh)}股)`,
                        stockTrade: {
                            action,
                            symbol: sym,
                            shares: sh,
                            totalAmount: investAmt,
                            costAmount: costDelta,
                            investAccountId: investAcc.id
                        },
                        createdAt: new Date().toISOString()
                    }));
                    delete txPayload.id;
                    batch.set(fbRef.current.doc(txCol), txPayload);
                    batch.update(fbRef.current.doc(userRef, 'accounts', investAcc.id), {
                        holdings: updatedHoldings,
                        marketValue: updatedMarketValue
                    });
                    await batch.commit();
                    return;
                }
            }

            // 💡 抵扣處理
            if (currentIsOffset && currentOffsetTargetId) {
                await saveData('transactions', { ...base, accountId: OFFSET_ACCOUNT_ID, note: `抵扣: ${txForm.note}` }); 
                await saveData('transactions', { type: 'repayment', amount: amt, accountId: OFFSET_ACCOUNT_ID, relatedTxId: currentOffsetTargetId, date: txForm.date, bookId: currentBook.id, note: `抵扣支出 (${finalCategory})`, createdAt: new Date().toISOString() }); 
                return;
            }

            // 💡 代墊拆帳或一般新增
            if (txForm.type === 'expense' && currentIsAdvanceSplit) {
                let advTotal = 0; const promises = []; 
                currentSplitData.advances.forEach(a => {
                    if (a.debtor && a.amount) {
                        promises.push(saveData('transactions', { ...base, type:'advance', amount: parseFloat(a.amount), debtor: a.debtor, isSettled: false, note: `代墊: ${txForm.note}`, createdAt: new Date().toISOString() }));
                        advTotal += parseFloat(a.amount);
                    }
                });
                if (amt - advTotal > 0) promises.push(saveData('transactions', { ...base, amount: amt - advTotal, createdAt: new Date().toISOString() }));
                await Promise.all(promises); 
            } else {
                await saveData('transactions', base);
            }
        } catch (e) { 
            console.error("儲存失敗詳情", e); 
            alert("背景儲存發生異常: " + e.message);
        }
    };

    const deleteData = async (col, id) => {
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        if (col === 'transactions') {
            const targetTx = transactions.find(t => t.id === id);
            if (targetTx?.stockTrade?.investAccountId) {
                const st = targetTx.stockTrade;
                const investAcc = accounts.find(a => a.id === st.investAccountId);
                if (investAcc && window.confirm(`此筆交易有連動持倉（${st.symbol} ${st.action === 'buy' ? '買進' : '賣出'} ${safeNum(st.shares)} 股），是否同步還原帳戶股數？`)) {
                    const { holdings: revertedHoldings, marketValue: revertedMarketValue } = revertStockTradeFromHoldings(investAcc.holdings || [], st);
                    const batch = fbRef.current.writeBatch(dbRef.current);
                    batch.delete(fbRef.current.doc(userRef, col, id));
                    batch.update(fbRef.current.doc(userRef, 'accounts', investAcc.id), {
                        holdings: revertedHoldings,
                        marketValue: revertedMarketValue
                    });
                    await batch.commit();
                    return;
                }
            }
        }
        await fbRef.current.deleteDoc(fbRef.current.doc(userRef, col, id));
    };

    const getCategoryIcon = (catName, type) => {
        if(type === 'transfer') return 'arrow-right-left';
        if(type === 'advance') return 'hand-coins';
        if(type === 'repayment') return 'check-circle';
        if(type === 'transfer_in') return 'arrow-left-right'; 
        if(type === 'transfer_out') return 'arrow-right-left';
        if (!categories[type] && type!=='expense' && type!=='income') return 'tag';
        if (!categories[type]) return 'tag';
        const cat = categories[type].find(c => c.name === catName);
        return cat ? cat.icon : 'tag';
    };
    
    const getRemainingDebt = (txId) => {
        const adv = stats.advanceMap[txId];
        return adv ? adv.remaining : 0;
    };

    const handleSettle = async () => {
        if (!settleTargetTx) return;
        const batch = fbRef.current.writeBatch(dbRef.current);
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        const repayAmount = parseFloat(settleTargetTx.amount); 

        batch.set(fbRef.current.doc(fbRef.current.collection(userRef, 'transactions')), {
            type: 'repayment', amount: repayAmount, category: '還款', accountId: settleToAccount || accounts[0]?.id,
            relatedTxId: settleTargetTx.id, bookId: currentBook.id, date: settleDate,
            note: `收回代墊: ${settleTargetTx.debtor}`, createdAt: new Date().toISOString()
        });

        if (Math.abs(getRemainingDebt(settleTargetTx.id) - repayAmount) < 1) {
            batch.update(fbRef.current.doc(userRef, 'transactions', settleTargetTx.id), { isSettled: true });
        }
        await batch.commit();
        setModal(null);
        setSettleTargetTx(null);
    };
    
    const handleUndoRepayment = async (tx) => {
        if (!confirm(`確定要作廢這筆還款紀錄嗎？`)) return;
        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            await fbRef.current.deleteDoc(fbRef.current.doc(userRef, 'transactions', tx.id));
            if (tx.relatedTxId) {
                const relatedRef = fbRef.current.doc(userRef, 'transactions', tx.relatedTxId);
                const snap = await fbRef.current.getDoc(relatedRef);
                if (snap.exists()) await fbRef.current.updateDoc(relatedRef, { isSettled: false });
            }
            alert("已作廢刪除！");
        } catch (e) { alert("操作失敗"); }
    };
    
    const handleVoidAdvance = async (tx) => {
        if (!confirm(`確定要作廢這筆對「${tx.debtor}」的待收嗎？`)) return;
        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            await fbRef.current.deleteDoc(fbRef.current.doc(userRef, 'transactions', tx.id));
            alert('作廢成功！');
        } catch (e) { alert('作廢失敗'); }
    };
    
    const handleReorder = async (tx, direction) => {
        try {
            if (!accountDetailData || !accountDetailData.displayList) return;
            const list = accountDetailData.displayList;
            const idx = list.findIndex(t => t.id === tx.id);
            if (idx === -1) return;

            const targetIdx = idx + direction;
            if (targetIdx < 0 || targetIdx >= list.length) return;

            const targetTx = list[targetIdx];
            if (targetTx.date !== tx.date) { alert("只能調整同一天內的順序"); return; }

            let txTime = tx.createdAt || new Date(tx.date + 'T12:00:00.000Z').toISOString();
            let targetTime = targetTx.createdAt || new Date(targetTx.date + 'T12:00:00.000Z').toISOString();

            if (txTime === targetTime) {
                const baseTime = new Date(txTime).getTime();
                txTime = new Date(baseTime + (direction === -1 ? 1000 : -1000)).toISOString();
            } else {
                const temp = txTime; txTime = targetTime; targetTime = temp;
            }

            const batch = fbRef.current.writeBatch(dbRef.current);
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            batch.update(fbRef.current.doc(userRef, 'transactions', tx.id), { createdAt: txTime });
            batch.update(fbRef.current.doc(userRef, 'transactions', targetTx.id), { createdAt: targetTime });
            await batch.commit();
        } catch(e) { alert("排序發生錯誤"); }
    };
    
    const {
        stats, retireProgress, retirementInsight, homeInsight,
        analysisData, groupedTransactions, trendData, accountDetailData, assetTrendData
    } = useLedgerStats({
        transactions, accounts, exchangeRates,
        currentBook, currentLedgerMonth,
        monthlyBudget, retirement,
        homeFilter, analysisMode, analysisType, categories,
        viewingAccount, accountDetailMonth,
        assetSnapshots
    });

    // 自動背景保存「當月」總資產快照（數值變動時防抖 1.5 秒寫入，避免重複寫入）
    useEffect(() => {
        if (!user || !sdkReady || accounts.length === 0) return;
        const curMonth = getLocalMonth();
        const roundedTotal = Math.round(stats.totalAsset || 0);
        const roundedInvest = Math.round(stats.investMarketValueTwd || 0);
        const snapKey = `${curMonth}:${roundedTotal}:${roundedInvest}`;
        const existing = assetSnapshots?.[curMonth];

        if (
            lastSavedSnapshotKey.current === snapKey ||
            (existing && Math.round(parseFloat(existing.totalAsset) || 0) === roundedTotal && Math.round(parseFloat(existing.investValue) || 0) === roundedInvest)
        ) {
            lastSavedSnapshotKey.current = snapKey;
            return;
        }

        const timer = setTimeout(async () => {
            try {
                const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
                await fbRef.current.setDoc(
                    fbRef.current.doc(userRef, 'settings', 'assetHistory'),
                    {
                        snapshots: {
                            [curMonth]: {
                                totalAsset: roundedTotal,
                                investValue: roundedInvest,
                                updatedAt: getLocalToday(),
                                manual: false
                            }
                        }
                    },
                    { merge: true }
                );
                lastSavedSnapshotKey.current = snapKey;
            } catch (err) {
                console.log('自動儲存月度資產快照失敗:', err);
            }
        }, 1500);

        return () => clearTimeout(timer);
    }, [user, sdkReady, accounts.length, stats.totalAsset, stats.investMarketValueTwd, assetSnapshots]);

    const handleSaveAssetSnapshot = async (monthStr, totalAssetVal, investValueVal = null) => {
        if (!user || !fbRef.current || !dbRef.current) return;
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        const entry = {
            totalAsset: Math.round(totalAssetVal),
            updatedAt: getLocalToday(),
            manual: true
        };
        if (investValueVal !== null) entry.investValue = Math.round(investValueVal);
        await fbRef.current.setDoc(
            fbRef.current.doc(userRef, 'settings', 'assetHistory'),
            { snapshots: { [monthStr]: entry } },
            { merge: true }
        );
    };

    const handleDeleteAssetSnapshot = async (monthStr) => {
        if (!user || !fbRef.current || !dbRef.current) return;
        const nextSnapshots = { ...assetSnapshots };
        delete nextSnapshots[monthStr];
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        await fbRef.current.setDoc(
            fbRef.current.doc(userRef, 'settings', 'assetHistory'),
            { snapshots: nextSnapshots }
        );
    };

    const handleRecurringSave = async () => {
        if(!recForm.name || !recForm.amount) { alert("請輸入名稱與金額"); return; }
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        const { id, ...data } = recForm;
        if (recForm.id) await fbRef.current.updateDoc(fbRef.current.doc(userRef, 'recurring', recForm.id), data);
        else await fbRef.current.addDoc(fbRef.current.collection(userRef, 'recurring'), { ...data, createdAt: new Date().toISOString() });
        setRecForm({ name:'', type:'expense', amount:'', frequency:'monthly', month:1, day:1, accountId:'', toAccountId:'', category:'', subCategory:'', startDate: getLocalToday(), endDate:'' });
    };
    
    const handleAddSubCategory = (mainCat, sub) => {
        if (!sub) return;
        const newCats = { ...categories };
        const catIndex = newCats[editingCategoryType].findIndex(c => c.name === mainCat);
        if (catIndex > -1) {
            const targetCat = { ...newCats[editingCategoryType][catIndex] };
            if (!targetCat.subs.includes(sub)) {
                targetCat.subs = [...targetCat.subs, sub]; 
                newCats[editingCategoryType][catIndex] = targetCat;
                setCategories(newCats);
                setEditingCategory(targetCat); 
            }
        }
    };

    const handleDeleteSubCategory = (mainCat, sub) => {
        const newCats = { ...categories };
        const catIndex = newCats[editingCategoryType].findIndex(c => c.name === mainCat);
        if (catIndex > -1) {
            const targetCat = { ...newCats[editingCategoryType][catIndex] };
            targetCat.subs = targetCat.subs.filter(s => s !== sub);
            newCats[editingCategoryType][catIndex] = targetCat;
            setCategories(newCats);
            setEditingCategory(targetCat); 
        }
    };

    const handleSaveCategoryChanges = async () => {
        await saveData('settings', { categories: categories }, 'config');
        setModal(null); 
    };

    const handleAccSubmit = async (e) => { 
        e.preventDefault(); if (!accForm.name) return; 
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid); 
        const accountData = { ...accForm, order: editTarget ? editTarget.order : accounts.length }; 
        if (editTarget) await fbRef.current.updateDoc(fbRef.current.doc(userRef, 'accounts', editTarget.id), accountData); 
        else await fbRef.current.addDoc(fbRef.current.collection(userRef, 'accounts'), { ...accountData, createdAt: new Date().toISOString() }); 
        setModal(null); 
    };

    const handleSort = async () => { 
        if (dragItem.current === null || dragOverItem.current === null) return; 
        const _accounts = [...accounts]; 
        const draggedItemContent = _accounts[dragItem.current]; 
        _accounts.splice(dragItem.current, 1); 
        _accounts.splice(dragOverItem.current, 0, draggedItemContent); 
        dragItem.current = null; dragOverItem.current = null; setAccounts(_accounts); 
        const batch = fbRef.current.writeBatch(dbRef.current); 
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid); 
        _accounts.forEach((acc, index) => batch.update(fbRef.current.doc(userRef, 'accounts', acc.id), { order: index })); 
        await batch.commit(); 
    };

    const handleMoveAccount = async (accId, direction) => {
        const activeList = accounts.filter(a => !a.isArchived);
        const archivedList = accounts.filter(a => a.isArchived);
        const curIdx = activeList.findIndex(a => a.id === accId);
        const targetIdx = curIdx + direction;
        if (curIdx === -1 || targetIdx < 0 || targetIdx >= activeList.length) return;

        const reorderedActive = [...activeList];
        const [moved] = reorderedActive.splice(curIdx, 1);
        reorderedActive.splice(targetIdx, 0, moved);

        const merged = [...reorderedActive, ...archivedList];
        setAccounts(merged);

        try {
            const batch = fbRef.current.writeBatch(dbRef.current);
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            merged.forEach((acc, index) => batch.update(fbRef.current.doc(userRef, 'accounts', acc.id), { order: index }));
            await batch.commit();
        } catch (err) {
            console.error('更新帳戶排序失敗:', err);
            alert('更新排序失敗，請稍後再試');
        }
    };
    
    const handleUpdateMarketValue = async () => { 
        if (!editTarget) return; 
        const cleanedHoldings = normalizeHoldings(
            holdingForm.filter(h => String(h.symbol || '').trim() !== '' || parseFloat(h.qty) > 0 || parseFloat(h.price) > 0 || parseFloat(h.unitPrice) > 0)
        );
        let finalMarketValue = parseFloat(newMarketValue) || 0;
        if (cleanedHoldings.length > 0) {
            finalMarketValue = parseFloat(cleanedHoldings.reduce((sum, h) => sum + (parseFloat(h.price) || 0), 0).toFixed(2));
        }
        await fbRef.current.updateDoc(fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid, 'accounts', editTarget.id), { marketValue: finalMarketValue, holdings: cleanedHoldings, customRate: null }); 
        setModal(null); 
    };

    const handleBudgetSubmit = (val) => { setMonthlyBudget(val); saveData('settings', { budget: parseFloat(val) }, 'config'); };
    const handleAddCategory = () => { if(!newCatForm.name) return; const newCats = {...categories}; newCats[newCatForm.type].push({ name: newCatForm.name, icon: newCatForm.icon, subs: [] }); setCategories(newCats); saveData('settings', {categories: newCats}, 'config'); };
    const handleDeleteCategory = (catName) => { const newCats = {...categories}; newCats[editingCategoryType] = newCats[editingCategoryType].filter(c => c.name !== catName); setCategories(newCats); saveData('settings', {categories: newCats}, 'config'); };
    const handleRatesSubmit = () => {
        const cleanedRates = { TWD: 1 };
        CURRENCIES.forEach(c => {
            if (c === 'TWD') return;
            const val = parseFloat(exchangeRates[c]);
            cleanedRates[c] = (Number.isFinite(val) && val > 0) ? val : (DEFAULT_RATES[c] || 1);
        });
        setExchangeRates(cleanedRates);
        saveData('settings', cleanedRates, 'rates');
        setModal(null);
    };
    const updateAdvanceRow = (index, field, value) => { const newAdvances = [...splitData.advances]; newAdvances[index][field] = value; setSplitData({...splitData, advances: newAdvances}); };
    const addAdvanceRow = () => { setSplitData({...splitData, advances: [...splitData.advances, { debtor: '', amount: '' }]}); };
    const removeAdvanceRow = (index) => { if (splitData.advances.length <= 1) return; const newAdvances = splitData.advances.filter((_, i) => i !== index); setSplitData({...splitData, advances: newAdvances}); };
    const handleRetireSubmit = (e) => { e.preventDefault(); saveData('settings', retireForm, 'retirement'); setModal(null); };

    const openTxModal = (type = 'expense', existingTx = null) => {
        if (existingTx) {
            setEditingTx(existingTx);
            setTxForm({
                type: existingTx.type || type,
                amount: existingTx.amount || '',
                toAmount: existingTx.toAmount || '',
                category: existingTx.category || '',
                subCategory: existingTx.subCategory || '',
                accountId: existingTx.accountId || '',
                toAccountId: existingTx.toAccountId || '',
                debtor: existingTx.debtor || '',
                date: existingTx.date || getLocalToday(),
                note: existingTx.note || '',
                currency: existingTx.currency || 'TWD'
            });
            setIsAdvanceSplit(false); 
            setIsOffset(false); 
            setSplitData({ advances:[{debtor:'',amount:''}], principalAmount:'', sourceAccountId:'' });
            setStockForm({ enabled: false, symbol: '', shares: '' });
            setSettlementLegs([
                { direction: 'in', accountId: '', amount: '' },
                { direction: 'out', accountId: '', amount: '' }
            ]);
            setInstallment({ enabled: false, periods: 3 });
        } else {
            setEditingTx(null);
            setTxForm({
                type,
                category: categories[type]?.[0]?.name || '',
                subCategory: '',
                accountId: viewingAccount?.id || accounts[0]?.id || '',
                toAccountId: '', 
                toAmount: '',     
                amount: '',
                note: '',
                date: getLocalToday(),
                currency: 'TWD',
                debtor: ''
            });
            setIsAdvanceSplit(false); 
            setIsOffset(false); 
            setSplitData({ advances:[{debtor:'',amount:''}], principalAmount:'', sourceAccountId:'' });
            setStockForm({ enabled: false, symbol: '', shares: '' });
            setSettlementLegs([
                { direction: 'in', accountId: '', amount: '' },
                { direction: 'out', accountId: '', amount: '' }
            ]);
            setInstallment({ enabled: false, periods: 3 });
        }
        setModal('tx');
    };
    
    const changeMonthStep = (step) => { const [y, m] = currentLedgerMonth.split('-').map(Number); const date = new Date(y, m - 1 + step, 1); setCurrentLedgerMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`); };
    const changeDetailMonthStep = (step) => { const [y, m] = accountDetailMonth.split('-').map(Number); const date = new Date(y, m - 1 + step, 1); setAccountDetailMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`); };
    const handleEditMainCategoryName = async (newName) => { if (!newName || !editingCategory) return; const newCats = { ...categories }; const catIdx = newCats[editingCategoryType].findIndex(c => c.name === editingCategory.name); if (catIdx > -1) { newCats[editingCategoryType][catIdx].name = newName; setCategories(newCats); setEditingCategory(newCats[editingCategoryType][catIdx]); } };
    const handleEditMainCategoryIcon = async (newIcon) => { if (!editingCategory) return; const newCats = { ...categories }; const catIdx = newCats[editingCategoryType].findIndex(c => c.name === editingCategory.name); if (catIdx > -1) { newCats[editingCategoryType][catIdx].icon = newIcon; setCategories(newCats); setEditingCategory(newCats[editingCategoryType][catIdx]); } }; 
    const openAccModalCorrect = (acc = null) => { if (acc) { setEditTarget(acc); setAccForm({ name: acc.name, type: acc.type, currency: acc.currency || 'TWD', initialBalance: acc.initialBalance || '', includeInTotal: acc.includeInTotal !== false, isArchived: acc.isArchived || false, closingDay: acc.closingDay || '27', paymentDueDay: acc.paymentDueDay || '15', autoPaymentAccount: acc.autoPaymentAccount || '', holidayAdjustment: acc.holidayAdjustment || 'defer', autoPayment: acc.autoPayment || false }); } else { setEditTarget(null); setAccForm({ name: '', type: 'cash', currency: 'TWD', initialBalance: '', includeInTotal: true, isArchived: false, closingDay: '27', paymentDueDay: '15', autoPaymentAccount: '', holidayAdjustment: 'defer', autoPayment: false }); } setModal('acc'); };        
    
    const handleExport = () => {
        if (!window.XLSX) return alert("報表模組載入中，請稍後再試！");
        if (transactions.length === 0) return alert("目前沒有交易紀錄可匯出");
        const currentYear = new Date().getFullYear().toString();
        const exportYear = window.prompt("請輸入要匯出的年份 (例如: 2024)\n若要匯出「全部紀錄」，請清空輸入框並按確定：", currentYear);
        if (exportYear === null) return;
        const filteredTransactions = exportYear.trim() !== "" ? transactions.filter(t => String(t.date).startsWith(exportYear.trim())) : transactions;
        if (filteredTransactions.length === 0) return alert(`找不到 ${exportYear} 年的交易紀錄`);

        const data = filteredTransactions.map(t => {
            const acc = accounts.find(a => a.id === t.accountId);
            const toAcc = t.toAccountId ? accounts.find(a => a.id === t.toAccountId) : null;
            let typeName = '支出';
            if (t.type === 'income') typeName = '收入';
            else if (t.type === 'transfer') typeName = '轉帳';
            else if (t.type === 'advance') typeName = '代墊';
            else if (t.type === 'repayment') typeName = '還款';

            return {
                '日期': t.date, '類型': typeName, '金額': parseFloat(t.amount), '主類別': t.category, '子類別': t.subCategory || '',
                '帳戶': acc ? acc.name : '未知', '轉入帳戶': toAcc ? toAcc.name : '', '轉入金額': t.toAmount || '',
                '備註': t.note || '', '代墊對象': t.debtor || ''
            };
        });

        const wb = window.XLSX.utils.book_new(); const ws = window.XLSX.utils.json_to_sheet(data);
        ws['!cols'] = [{wch: 12}, {wch: 6}, {wch: 10}, {wch: 10}, {wch: 10}, {wch: 15}, {wch: 15}, {wch: 10}, {wch: 20}, {wch: 10}];
        window.XLSX.utils.book_append_sheet(wb, ws, "交易紀錄");
        window.XLSX.writeFile(wb, `雲端帳本_${exportYear.trim() !== "" ? `${exportYear}年` : '全部'}_${getLocalToday()}.xlsx`);
    }; 

    const handleImportClick = () => { if (fileInputRef.current) fileInputRef.current.click(); };
    const handleImportFile = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        if (!window.XLSX) return alert("報表模組載入中，請稍後再試！");
        setIsImporting(true);
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const bstr = evt.target.result; const wb = window.XLSX.read(bstr, { type: 'binary' });
                const wsName = wb.SheetNames.includes("交易紀錄") ? "交易紀錄" : wb.SheetNames[0];
                const jsonData = window.XLSX.utils.sheet_to_json(wb.Sheets[wsName], { raw: false });
                if (!jsonData || jsonData.length === 0) { alert("檔案內容為空"); setIsImporting(false); return; }

                const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
                const txCol = fbRef.current.collection(userRef, 'transactions');
                const normalize = (str) => String(str || '').replace(/\s+/g, '').toLowerCase();
                const rowsToImport = [];
                const baseTime = Date.now();

                jsonData.forEach((row, idx) => {
                    let rawDate = row['日期']; let date = ''; if (!rawDate) return; 
                    if (typeof rawDate === 'number') {
                        const excelDate = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
                        date = `${excelDate.getFullYear()}-${String(excelDate.getMonth() + 1).padStart(2, '0')}-${String(excelDate.getDate()).padStart(2, '0')}`;
                    } else {
                        try { let d = new Date(rawDate); if (isNaN(d.getTime())) d = new Date(); date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; } catch (e) { return; }
                    }
                    const amount = parseFloat(row['金額']);
                    const parsedToAmount = parseFloat(row['轉入金額']);
                    const category = row['主類別'] || '未分類'; const subCategory = row['子類別'] || ''; const note = row['備註'] || '';
                    if (!date || isNaN(amount)) return;

                    let type = 'expense';
                    if (row['類型'] === '收入') type = 'income'; else if (row['類型'] === '轉帳') type = 'transfer'; else if (row['類型'] === '代墊') type = 'advance'; else if (row['類型'] === '還款') type = 'repayment';
                    
                    const acc = accounts.find(a => normalize(a.name) === normalize(String(row['帳戶'] || '')));
                    const accountId = acc ? acc.id : (accounts[0]?.id || ''); 
                    const appliedRate = (acc && acc.currency !== 'TWD') ? (exchangeRates[acc.currency] || 1) : 1;
                    let toAccountId = '';
                    if (type === 'transfer' && row['轉入帳戶']) {
                        const toAcc = accounts.find(a => normalize(a.name) === normalize(String(row['轉入帳戶'] || '')));
                        if (toAcc) toAccountId = toAcc.id;
                    }
                    const txDoc = {
                        date,
                        amount,
                        type,
                        category,
                        subCategory,
                        accountId,
                        bookId: currentBook.id,
                        exchangeRate: appliedRate,
                        note: note + (acc ? '' : ' (匯入:未知帳戶)'),
                        debtor: row['代墊對象'] || '',
                        createdAt: new Date(baseTime + idx).toISOString()
                    };
                    if (type === 'transfer') {
                        txDoc.toAccountId = toAccountId;
                        if (Number.isFinite(parsedToAmount)) txDoc.toAmount = parsedToAmount;
                    }
                    if (type === 'advance') {
                        txDoc.isSettled = false;
                    }
                    rowsToImport.push(txDoc);
                });

                if (rowsToImport.length === 0) {
                    alert("找不到可匯入的有效交易資料，請確認欄位名稱（日期、金額等）");
                    return;
                }

                // Firestore 單次 writeBatch 上限為 500 筆，以每批 450 筆分段寫入
                const BATCH_LIMIT = 450;
                for (let i = 0; i < rowsToImport.length; i += BATCH_LIMIT) {
                    const batch = fbRef.current.writeBatch(dbRef.current);
                    const chunk = rowsToImport.slice(i, i + BATCH_LIMIT);
                    chunk.forEach(item => {
                        batch.set(fbRef.current.doc(txCol), item);
                    });
                    await batch.commit();
                }

                alert(`成功匯入 ${rowsToImport.length} 筆交易！`);
            } catch (err) {
                console.error("匯入失敗詳情:", err);
                alert(`匯入失敗：${err?.message || '請確認檔案格式'}`);
            } finally { setIsImporting(false); if (fileInputRef.current) fileInputRef.current.value = ''; }
        };
        reader.readAsBinaryString(file);
    };

    if (needConfig) {
        return (
            <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
                <div className="bg-white max-w-md w-full p-8 rounded-3xl shadow-xl">
                    <div className="flex justify-center mb-6 text-stone-800"><Icon name="settings" size={48}/></div>
                    <h2 className="text-xl font-bold text-center mb-4">輸入 Firebase 設定</h2>
                    {error && (
                        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                            <div className="font-bold mb-0.5">{error.title}</div>
                            <div>{error.message}</div>
                        </div>
                    )}
                    <textarea className="w-full h-48 p-4 bg-stone-50 rounded-xl text-xs font-mono mb-4 border" placeholder='{ "apiKey": "..." }' value={configInput} onChange={e=>setConfigInput(e.target.value)}/>
                    <button onClick={handleSaveConfig} className="w-full bg-rose-500 text-white py-3 rounded-xl font-bold">儲存</button>
                </div>
            </div>
        );
    }

    if (error && !user) {
        return (
            <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
                <div className="bg-white max-w-sm w-full p-8 rounded-3xl shadow-xl text-center space-y-4">
                    <div className="mx-auto w-14 h-14 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center">
                        <Icon name="alert-triangle" size={30}/>
                    </div>
                    <h2 className="text-xl font-bold text-stone-800">{error.title || '發生錯誤'}</h2>
                    <p className="text-sm text-stone-500 break-words">{error.message}</p>
                    <div className="flex flex-col gap-2 pt-2">
                        <button onClick={() => window.location.reload()} className="w-full bg-rose-500 text-white py-3 rounded-xl font-bold shadow">重新連線</button>
                        <button onClick={() => { localStorage.removeItem('my_ledger_firebase_config'); window.location.reload(); }} className="w-full bg-stone-100 text-stone-600 py-2.5 rounded-xl text-sm font-bold">重設 Firebase 設定</button>
                    </div>
                </div>
            </div>
        );
    }
    
    if (!sdkReady || loading) {
        return (
            <div className="h-screen flex items-center justify-center bg-stone-50">
                <Icon name="loader-2" className="animate-spin text-stone-500" size={40}/>
            </div>
        );
    }

    return (
        <div className="min-h-screen pb-24 max-w-xl mx-auto bg-stone-50 relative">
            {viewingAccount ? (
                <div className="animate-in slide-in-from-right">
                    <header className="sticky top-0 z-20 bg-white border-b border-stone-100 px-6 py-4 flex justify-between items-center shadow-sm">
                        <button onClick={()=>{setViewingAccount(null); setIsReconcileMode(false);}} className="p-2 bg-stone-100 rounded-lg hover:bg-stone-200"><Icon name="arrow-left" className="text-stone-600"/></button>
                        <h1 className="font-bold text-lg text-stone-800">{viewingAccount.name} <span className="text-xs text-stone-400 opacity-75">{viewingAccount.currency}</span></h1>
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
                                <button onClick={()=>changeDetailMonthStep(-1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400"><Icon name="chevron-left"/></button>
                                <div className="text-center">
                                    <div className="font-bold text-stone-800 text-lg">{accountDetailMonth.replace('-','年 ')}月</div>
                                    {accountDetailData && accountDetailData.cycleRange && (
                                        <div className="text-[10px] text-stone-400 font-bold bg-stone-100 px-2 py-0.5 rounded-full mt-1">
                                            帳單週期: {accountDetailData.cycleRange}
                                        </div>
                                    )}
                                </div>
                                <button onClick={()=>changeDetailMonthStep(1)} className="p-2 hover:bg-stone-50 rounded-lg text-stone-400"><Icon name="chevron-right"/></button>
                            </div>
                        </div>
                        
                        <div className="bg-stone-800 rounded-xl p-6 text-white shadow-lg">
                            <div className="flex justify-between items-start mb-4">
                                <div>
                                    <p className="text-xs text-stone-400 mb-1">當前餘額（截至今日）</p>
                                    <h2 className="text-3xl font-black tabular-nums">${maskAmt(accountDetailData && accountDetailData.currentBalance, isPrivacyMode)}</h2>
                                </div>
                                
                                {viewingAccount.type === 'credit' && (
                                    <button
                                        onClick={() => {
                                            const defaultBank = accounts.find(a => a.name.includes('永豐') && !a.isArchived) 
                                                                || accounts.find(a => a.type === 'bank' && !a.isArchived)
                                                                || accounts.find(a => a.type === 'cash' && !a.isArchived);
                                            const billed = accountDetailData?.creditSummary?.billedUnpaid || 0;
                                            const fallbackAmt = Math.max(0, -(accountDetailData?.currentBalance || 0));
                                            const billAmount = billed > 0 ? billed : fallbackAmt;
                                            setTxForm({
                                                type: 'transfer', amount: billAmount, accountId: defaultBank ? defaultBank.id : '', toAccountId: viewingAccount.id, 
                                                category: '轉帳', subCategory: '', date: getLocalToday(), note: `信用卡繳款 (${accountDetailMonth})`, bookId: currentBook.id
                                            });
                                            setModal('tx');
                                        }}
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
                                <div className="bg-white/10 p-2 rounded"><p className="text-stone-400 mb-1">收入</p><p className="font-bold text-emerald-400">+${maskAmt(accountDetailData && accountDetailData.stats.mIncome, isPrivacyMode)}</p></div>
                                <div className="bg-white/10 p-2 rounded"><p className="text-stone-400 mb-1">支出</p><p className="font-bold text-rose-400">-${maskAmt(accountDetailData && accountDetailData.stats.mExpense, isPrivacyMode)}</p></div>
                                <div className="bg-white/10 p-2 rounded"><p className="text-stone-400 mb-1">轉帳</p><p className={`font-bold ${accountDetailData && accountDetailData.stats.mTrans >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{!isPrivacyMode && accountDetailData && accountDetailData.stats.mTrans > 0 ? '+' : ''}{maskAmt(accountDetailData && accountDetailData.stats.mTrans, isPrivacyMode)}</p></div>
                            </div>
                            
                            <div className="mt-4 pt-4 border-t border-white/10 flex justify-between items-center">
                                <div className="text-xs text-white/60 flex items-center gap-1">
                                    <Icon name="calendar-check" size={14}/> 最後對帳: {viewingAccount.lastReconciledDate || '尚未對帳'}
                                </div>
                                {isReconcileMode ? (
                                    <div className="flex gap-2">
                                        <button onClick={() => setIsReconcileMode(false)} className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors">取消</button>
                                        <button onClick={finishReconcile} className="bg-emerald-500 hover:bg-emerald-600 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"><Icon name="check" size={14}/>完成對帳</button>
                                    </div>
                                ) : (
                                    <button onClick={() => setIsReconcileMode(true)} className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"><Icon name="check-square" size={14}/>開啟對帳</button>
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
                            deleteData={deleteData}
                            isPrivacyMode={isPrivacyMode}
                        />
                        <button onClick={() => openTxModal('expense')} className="fixed bottom-8 right-6 bg-rose-500 text-white p-4 rounded-full shadow-xl z-30 transition-transform active:scale-95 border-4 border-stone-50"><Icon name="plus" size={32} /></button>
                    </div>
                </div>
            ) : (
                <React.Fragment>
                    <Header currentBook={currentBook} setIsBookSelectOpen={()=>setModal('bookSelect')} user={user} handleGoogleLogin={handleGoogleLogin} isPrivacyMode={isPrivacyMode} togglePrivacyMode={togglePrivacyMode} />
                    
                    <main className="p-4 space-y-6">
                        {activeTab === 'home' && (
                            <HomeTab
                                currentLedgerMonth={currentLedgerMonth}
                                changeMonthStep={changeMonthStep}
                                homeFilter={homeFilter}
                                setHomeFilter={setHomeFilter}
                                transactions={transactions}
                                currentBook={currentBook}
                                accounts={accounts}
                                exchangeRates={exchangeRates}
                                stats={stats}
                                monthlyBudget={monthlyBudget}
                                groupedTransactions={groupedTransactions}
                                openTxModal={openTxModal}
                                deleteData={deleteData}
                                getCategoryIcon={getCategoryIcon}
                                handleUndoRepayment={handleUndoRepayment}
                                isPrivacyMode={isPrivacyMode}
                            />
                        )}

                        {activeTab === 'assets' && (
                            <AssetsTab
                                stats={stats} retireProgress={retireProgress} retirementInsight={retirementInsight} 
                                retirement={retirement} recurring={recurring} accounts={accounts} exchangeRates={exchangeRates} 
                                transactions={transactions} trendData={trendData} analysisData={analysisData}
                                setEditTarget={setEditTarget} setAccForm={setAccForm} setModal={setModal} 
                                setViewingAccount={setViewingAccount} setAccountDetailMonth={setAccountDetailMonth} 
                                currentLedgerMonth={currentLedgerMonth} dragItem={dragItem} dragOverItem={dragOverItem} 
                                handleSort={handleSort} handleMoveAccount={handleMoveAccount} openAccModalCorrect={openAccModalCorrect} deleteData={deleteData}
                                setHoldingForm={setHoldingForm} setNewMarketValue={setNewMarketValue} 
                                showArchived={showArchived} setShowArchived={setShowArchived}
                                isPrivacyMode={isPrivacyMode}
                            />
                        )}

                        {activeTab === 'settings' && (
                            <SettingsTab 
                                monthlyBudget={monthlyBudget}
                                retirement={retirement}
                                setModal={setModal}
                                setRetireForm={setRetireForm}
                                setRecForm={setRecForm}
                                handleExport={handleExport}
                                handleImportClick={handleImportClick}
                                handleImportFile={handleImportFile}
                                fileInputRef={fileInputRef}
                                isImporting={isImporting}
                                isPrivacyMode={isPrivacyMode}
                            />
                        )}

                        {activeTab === 'analysis' && (
                            <AnalysisTab
                                currentLedgerMonth={currentLedgerMonth} setCurrentLedgerMonth={setCurrentLedgerMonth}
                                changeMonthStep={changeMonthStep} analysisMode={analysisMode} setAnalysisMode={setAnalysisMode}
                                analysisType={analysisType} setAnalysisType={setAnalysisType}
                                analysisData={analysisData} trendData={trendData} assetTrendData={assetTrendData}
                                expandedCategory={expandedCategory} setExpandedCategory={setExpandedCategory}
                                expandedSubCategory={expandedSubCategory} setExpandedSubCategory={setExpandedSubCategory}
                                openTxModal={openTxModal} accounts={accounts} exchangeRates={exchangeRates}
                                setModal={setModal}
                                isPrivacyMode={isPrivacyMode}
                            />
                        )}

                        {activeTab === 'debts' && (
                            <DebtsTab 
                                stats={stats}
                                transactions={transactions}
                                getRemainingDebt={getRemainingDebt}
                                setSettleTargetTx={setSettleTargetTx}
                                setSettleDate={setSettleDate}
                                setModal={setModal}
                                handleVoidAdvance={handleVoidAdvance}
                                isPrivacyMode={isPrivacyMode}
                            />
                        )}
                    </main>
                    
                    <nav className="fixed bottom-0 w-full bg-white border-t border-stone-200 px-6 py-3 flex justify-between z-[100] pb-safe max-w-xl mx-auto left-0 right-0 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                        <NavBtn icon={<Icon name="home"/>} label="帳本" active={activeTab==='home'} onClick={()=>setActiveTab('home')}/>
                        <NavBtn icon={<Icon name="pie-chart"/>} label="分析" active={activeTab==='analysis'} onClick={()=>setActiveTab('analysis')}/>
                        <NavBtn icon={<Icon name="credit-card"/>} label="待收" active={activeTab==='debts'} onClick={()=>setActiveTab('debts')}/>
                        <NavBtn icon={<Icon name="landmark"/>} label="帳戶" active={activeTab==='assets'} onClick={()=>setActiveTab('assets')}/>
                        <NavBtn icon={<Icon name="settings"/>} label="設定" active={activeTab==='settings'} onClick={()=>setActiveTab('settings')}/>
                    </nav>
                    
                    {activeTab === 'home' && (
                        <button onClick={()=>openTxModal('expense')} className="fixed bottom-24 right-6 bg-gradient-to-r from-orange-500 to-rose-500 text-white p-4 rounded-full shadow-lg z-[100] transition-transform active:scale-95 border-2 border-white">
                            <Icon name="plus" size={32}/>
                        </button>
                    )}
                </React.Fragment>
            )}

            {modal === 'tx' && (
                <TransactionModal
                    txForm={txForm} setTxForm={setTxForm} editingTx={editingTx}
                    categories={categories} accounts={accounts} exchangeRates={exchangeRates} stats={stats}
                    isOffset={isOffset} setIsOffset={setIsOffset} offsetTargetId={offsetTargetId} setOffsetTargetId={setOffsetTargetId}
                    installment={installment} setInstallment={setInstallment}
                    isAdvanceSplit={isAdvanceSplit} setIsAdvanceSplit={setIsAdvanceSplit} splitData={splitData} setSplitData={setSplitData}
                    stockForm={stockForm} setStockForm={setStockForm}
                    settlementLegs={settlementLegs} setSettlementLegs={setSettlementLegs}
                    updateAdvanceRow={updateAdvanceRow} removeAdvanceRow={removeAdvanceRow} addAdvanceRow={addAdvanceRow}
                    handleTxSave={handleTxSave}
                    setModal={setModal} setEditingCategory={setEditingCategory} setEditingCategoryType={setEditingCategoryType}
                />
            )}
            
            {modal === 'acc' && (
                <AccountModal
                    editTarget={editTarget}
                    accForm={accForm}
                    setAccForm={setAccForm}
                    handleAccSubmit={handleAccSubmit}
                    setModal={setModal}
                />
            )}                    
            
            {modal === 'recurring' && (
                <RecurringModal
                    recForm={recForm}
                    setRecForm={setRecForm}
                    accounts={accounts}
                    categories={categories}
                    recurring={recurring}
                    setModal={setModal}
                    handleRecurringSave={handleRecurringSave}
                    deleteData={deleteData}
                />
            )}
            
            {modal === 'bookSelect' && (
                <div className="fixed inset-0 z-[200] bg-black/50 flex items-end justify-center p-4">
                    <div className="bg-white w-full max-w-sm p-6 rounded-t-2xl">
                        <h3 className="font-bold text-xl mb-4 text-stone-800">切換帳本</h3>
                        <button onClick={()=>setModal('addBook')} className="w-full py-3 bg-stone-100 rounded-xl font-bold mb-2 text-stone-600">+ 新增帳本</button>
                        {books.map(b=><button key={b.id} onClick={()=>{setCurrentBook(b);setModal(null)}} className={`w-full py-3 text-left border-b font-bold ${currentBook.id===b.id?'text-rose-500':'text-stone-600'}`}>{b.name}</button>)}
                        <button onClick={()=>setModal(null)} className="w-full py-3 mt-4 text-stone-400">取消</button>
                    </div>
                </div>
            )}
            
            {modal === 'addBook' && (
                <div className="fixed inset-0 z-[210] bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white w-full max-w-sm p-6 rounded-2xl">
                        <h3 className="font-bold text-xl mb-4 text-stone-800">新增旅遊帳本</h3>
                        <input className="w-full p-3 bg-stone-50 rounded-lg mb-4 border border-stone-200" placeholder="名稱" id="newBookName"/>
                        <button onClick={()=>{saveData('books', {name: document.getElementById('newBookName').value, currency:'TWD'});setModal(null);}} className="w-full bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg">建立</button>
                        <button onClick={()=>setModal(null)} className="w-full mt-2 text-stone-400">取消</button>
                    </div>
                </div>
            )}
            
            {modal === 'budget' && (
                <BudgetModal 
                    monthlyBudget={monthlyBudget} 
                    setMonthlyBudget={setMonthlyBudget} 
                    handleBudgetSubmit={handleBudgetSubmit} 
                    setModal={setModal} 
                />
            )}            
            {modal === 'retire' && (
                <RetireModal retireForm={retireForm} setRetireForm={setRetireForm} saveData={saveData} setModal={setModal} />
            )}                    
            
            {modal === 'cat' && (
                <CategoryListModal 
                    categories={categories} editingCategoryType={editingCategoryType} setEditingCategoryType={setEditingCategoryType}
                    setEditingCategory={setEditingCategory} setModal={setModal} newCatForm={newCatForm} 
                    setNewCatForm={setNewCatForm} handleAddCategory={handleAddCategory}
                />
            )}
            
            {modal === 'editCat' && editingCategory && (
                <CategoryEditModal 
                    editingCategory={editingCategory} handleEditMainCategoryName={handleEditMainCategoryName} 
                    handleEditMainCategoryIcon={handleEditMainCategoryIcon} handleDeleteSubCategory={handleDeleteSubCategory} 
                    handleAddSubCategory={handleAddSubCategory} handleDeleteCategory={handleDeleteCategory}
                    handleSaveCategoryChanges={handleSaveCategoryChanges} setModal={setModal}
                />
            )}
            {modal === 'rate' && (
                <ExchangeRateModal exchangeRates={exchangeRates} setExchangeRates={setExchangeRates} setModal={setModal} handleRatesSubmit={handleRatesSubmit} />
            )}

            {modal === 'market' && (
                <MarketValueModal 
                    editTarget={editTarget} holdingForm={holdingForm} setHoldingForm={setHoldingForm} 
                    newMarketValue={newMarketValue} setNewMarketValue={setNewMarketValue} 
                    exchangeRates={exchangeRates} handleUpdateMarketValue={handleUpdateMarketValue} setModal={setModal} 
                />
            )}

            {modal === 'assetSnapshot' && (
                <AssetSnapshotModal
                    assetTrendData={assetTrendData}
                    assetSnapshots={assetSnapshots}
                    handleSaveAssetSnapshot={handleSaveAssetSnapshot}
                    handleDeleteAssetSnapshot={handleDeleteAssetSnapshot}
                    setModal={setModal}
                />
            )}

            {modal === 'settle' && (
                <SettleModal 
                    settleTargetTx={settleTargetTx} settleDate={settleDate} setSettleDate={setSettleDate} 
                    settleToAccount={settleToAccount} setSettleToAccount={setSettleToAccount} 
                    accounts={accounts} handleSettle={handleSettle} setModal={setModal} 
                />
            )}

            {error && (
                <div className="fixed inset-0 z-[300] bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white w-full max-w-sm p-6 rounded-2xl shadow-xl space-y-3">
                        <div className="flex items-center gap-2 text-rose-600 font-bold text-lg">
                            <Icon name="alert-triangle" size={20}/>
                            <span>{error.title || '發生錯誤'}</span>
                        </div>
                        <p className="text-sm text-stone-600 break-words">{error.message}</p>
                        <button onClick={() => setError(null)} className="w-full bg-stone-800 text-white py-2.5 rounded-xl font-bold">我知道了</button>
                    </div>
                </div>
            )}
        </div> 
    );
} 

export default App;