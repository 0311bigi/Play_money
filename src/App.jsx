import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Icon } from './components/Icon';
import { DEFAULT_CATS, CURRENCIES, DEFAULT_RATES, OFFSET_ACCOUNT_ID } from './constants';
import { BudgetModal } from './components/BudgetModal';
import { AccountModal } from './components/AccountModal';
import { TransactionModal } from './components/TransactionModal';
import { RecurringModal } from './components/RecurringModal';
import { CategoryListModal, CategoryEditModal } from './components/CategoryModals';
import { RetireModal } from './components/RetireModal';
import { ExchangeRateModal } from './components/ExchangeRateModal';
import { MarketValueModal } from './components/MarketValueModal';
import { AssetSnapshotModal } from './components/AssetSnapshotModal';
import { SettleModal } from './components/SettleModal';
import { InstallmentDeleteModal } from './components/InstallmentDeleteModal';
import { NavBtn, Header } from './components/Layout';
import { useLedgerStats } from './hooks/useLedgerStats';
import { DebtsTab } from './pages/DebtsTab';
import { SettingsTab } from './pages/SettingsTab';
import { AnalysisTab } from './pages/AnalysisTab';
import { AssetsTab } from './pages/AssetsTab';
import { HomeTab } from './pages/HomeTab';
import { AccountDetailPage } from './pages/AccountDetailPage';
import { getLocalToday, getLocalMonth, addMonths, safeNum, fetchLiveExchangeRates, fetchLatestStockQuotes, normalizeHoldings, calcHoldingsMarketValue, applyStockTradeToHoldings, revertStockTradeFromHoldings, decomposeSettlementLegs, evaluateAmountExpression, parseInstallmentNote, findRelatedInstallmentTxs, createDefaultInstallment, buildInstallmentSchedule } from './utils';
import { exportTransactionsToExcel, parseImportedExcelRows } from './utils/excelIO';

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
    const [retirement, setRetirement] = useState({ birthYearMonth:'', currentAge:30, retireAge:60, monthlyExpense:30000, otherMonthlyIncome:0, inflation:2, expectedReturn:6, cashReturn:1.5, safeWithdrawalRate:4 });
    const [exchangeRates, setExchangeRates] = useState(DEFAULT_RATES);
    const [ratePrefs, setRatePrefs] = useState({ autoUpdate: true, locked: [] });
    const [configLoaded, setConfigLoaded] = useState(false);
    const [milestonesConfig, setMilestonesConfig] = useState({
        1: '2022-10-01',
        2: '2024-05-01',
        3: '2025-08-01',
        4: '2026-04-01'
    });
    const [assetSnapshots, setAssetSnapshots] = useState({});
    const [monthlyBudget, setMonthlyBudget] = useState(30000);

    const [currentLedgerMonth, setCurrentLedgerMonth] = useState(getLocalMonth());
    const [analysisMode, setAnalysisMode] = useState('month'); 
    const [analysisType, setAnalysisType] = useState('expense');
    const [expandedCategory, setExpandedCategory] = useState(null); 
    const [expandedSubCategory, setExpandedSubCategory] = useState(null);
    
    const [modal, setModal] = useState(null); 
    const [editTarget, setEditTarget] = useState(null);
    const [installmentDeleteTarget, setInstallmentDeleteTarget] = useState(null); 
    
    const [txForm, setTxForm] = useState({ type:'expense', amount:'', toAmount:'', category:'', subCategory:'', accountId:'', toAccountId:'', debtor:'', date:getLocalToday(), note:'', currency:'TWD' });
    const [editingTx, setEditingTx] = useState(null);
    const [accForm, setAccForm] = useState({ name:'', type:'cash', currency:'TWD', initialBalance:'', includeInTotal: true, isArchived: false });
    const [showArchived, setShowArchived] = useState(false); 
    const [recForm, setRecForm] = useState({ name:'', type:'expense', amount:'', frequency:'monthly', month:1, day:1, accountId:'', toAccountId:'', category:'', subCategory:'', startDate: getLocalToday(), endDate:'' });
    const [retireForm, setRetireForm] = useState({});
    const [newCatForm, setNewCatForm] = useState({ name: '', type: 'expense', icon: 'tag' });
    
    const [isAdvanceSplit, setIsAdvanceSplit] = useState(false);
    const [splitData, setSplitData] = useState({ advances:[{debtor:'',amount:''}] });
    const [stockForm, setStockForm] = useState({ enabled: false, symbol: '', shares: '' });
    const [redeemSplit, setRedeemSplit] = useState({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
    const [settlementLegs, setSettlementLegs] = useState([
        { direction: 'in', accountId: '', amount: '' },
        { direction: 'out', accountId: '', amount: '' }
    ]);
    const [installment, setInstallment] = useState(() => createDefaultInstallment());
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
    const [isRefreshingStocks, setIsRefreshingStocks] = useState(false);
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
    const hasAutoFetchedRates = useRef(false);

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
                            // 優先使用同步的 browserLocalPersistence (localStorage)，避免 iOS Safari / PWA 背景恢復時 IndexedDB 鎖死或遺失登入狀態
                            authRef.current = window.FirebaseSDK.initializeAuth(app, {
                                persistence: [
                                    window.FirebaseSDK.browserLocalPersistence,
                                    window.FirebaseSDK.indexedDBLocalPersistence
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

        // 先註冊監聽，確保不會漏接任何還原或登入事件
        const unsubAuth = fbRef.current.onAuthStateChanged(authRef.current, (u) => {
            if (isCancelled) return;
            if (u) {
                if (!u.isAnonymous) {
                    localStorage.setItem('my_ledger_had_google_login', 'true');
                    if (u.email) localStorage.setItem('my_ledger_last_google_email', u.email);
                }
                setError(null);
                setUser(u);
                setLoading(false);
            }
        });

        const setupAuth = async () => {
            try {
                // 若先前使用 redirect 登入返回，先處理回傳結果
                if (typeof fbRef.current.getRedirectResult === 'function') {
                    try {
                        await fbRef.current.getRedirectResult(authRef.current, fbRef.current.browserPopupRedirectResolver);
                    } catch (redirErr) {
                        console.log('Redirect 登入檢查:', redirErr?.code || redirErr?.message);
                    }
                }
                if (isCancelled) return;

                // 等待 Firebase 先從 localStorage / IndexedDB 完整還原既有的登入狀態
                if (typeof authRef.current.authStateReady === 'function') {
                    await authRef.current.authStateReady();
                }
                if (isCancelled) return;

                if (authRef.current.currentUser) {
                    const cur = authRef.current.currentUser;
                    if (!cur.isAnonymous) {
                        localStorage.setItem('my_ledger_had_google_login', 'true');
                        if (cur.email) localStorage.setItem('my_ledger_last_google_email', cur.email);
                    }
                    setError(null);
                    setUser(cur);
                    setLoading(false);
                } else {
                    const hadGoogleLogin = localStorage.getItem('my_ledger_had_google_login') === 'true';
                    if (hadGoogleLogin) {
                        // 曾經登入過 Google 的裝置絕不自動用匿名帳號覆蓋，避免蓋掉原本登入紀錄
                        setLoading(false);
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
                }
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
            unsubAuth();
        };
    }, [sdkReady]);

    const handleGoogleLogin = async () => { 
        try {
            setError(null);
            if (typeof fbRef.current.setPersistence === 'function' && fbRef.current.browserLocalPersistence) {
                try {
                    await fbRef.current.setPersistence(authRef.current, fbRef.current.browserLocalPersistence);
                } catch {
                    // ignore if already initialized
                }
            }
            const provider = new fbRef.current.GoogleAuthProvider();
            const lastEmail = localStorage.getItem('my_ledger_last_google_email');
            if (lastEmail) {
                provider.setCustomParameters({ login_hint: lastEmail });
            }
            const res = await fbRef.current.signInWithPopup(
                authRef.current,
                provider,
                fbRef.current.browserPopupRedirectResolver
            );
            if (res?.user && !res.user.isAnonymous) {
                localStorage.setItem('my_ledger_had_google_login', 'true');
                if (res.user.email) localStorage.setItem('my_ledger_last_google_email', res.user.email);
                setUser(res.user);
                setLoading(false);
            }
        } catch(e) {
            // 若在手機 PWA 環境彈窗被阻擋，自動改用 redirect 登入
            if ((e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') && typeof fbRef.current.signInWithRedirect === 'function') {
                try {
                    const provider = new fbRef.current.GoogleAuthProvider();
                    const lastEmail = localStorage.getItem('my_ledger_last_google_email');
                    if (lastEmail) provider.setCustomParameters({ login_hint: lastEmail });
                    await fbRef.current.signInWithRedirect(authRef.current, provider, fbRef.current.browserPopupRedirectResolver);
                    return;
                } catch (redirErr) {
                    setError({ title: "登入錯誤", message: redirErr?.message || e?.message });
                    return;
                }
            }
            if (e?.code !== 'auth/popup-closed-by-user' && e?.code !== 'auth/cancelled-popup-request') {
                setError({ title: "登入錯誤", message: e?.message || '登入失敗，請再試一次' });
            }
        }
    };

    useEffect(() => {
        if (!user || !sdkReady) return;
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        let latestAccounts = [];
        let latestRecurring = [];
        let accountsLoaded = false;
        let recurringLoaded = false;
        let isCheckingRecurring = false;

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
                if (recurringLoaded) checkRecurring(latestRecurring, latestAccounts);
            }),
            fbRef.current.onSnapshot(fbRef.current.doc(userRef, 'settings', 'config'), d => { 
                if(d.exists()) { 
                    const data = d.data();
                    if (data.categories) setCategories(data.categories); 
                    if (data.budget) setMonthlyBudget(data.budget); 
                    if (data.ratePrefs) {
                        setRatePrefs({
                            autoUpdate: data.ratePrefs.autoUpdate !== false,
                            locked: Array.isArray(data.ratePrefs.locked) ? data.ratePrefs.locked : []
                        });
                    }
                    if (data.milestones) {
                        setMilestonesConfig(prev => ({ ...prev, ...data.milestones }));
                    }
                }
                setConfigLoaded(true);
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
            })
        ];
        setLoading(false);
        return () => unsubs.forEach(u => u());
    }, [user, sdkReady]);
    
    useEffect(() => {
        if (!user || !sdkReady || !configLoaded || hasAutoFetchedRates.current) return;
        hasAutoFetchedRates.current = true;
        if (ratePrefs?.autoUpdate === false) return;

        let isCancelled = false;
        const lockedSet = new Set(ratePrefs?.locked || []);
        const autoFetchRates = async () => {
            try {
                const { rates } = await fetchLiveExchangeRates();
                if (isCancelled) return;
                const fetchedRates = {};
                CURRENCIES.forEach(c => {
                    if (c === 'TWD' || lockedSet.has(c)) return;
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
    }, [user, sdkReady, configLoaded, ratePrefs]); 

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
                        bookId: 'main',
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
                        bookId: 'main',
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
                        bookId: 'main',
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

        const finalAmtStr = evaluateAmountExpression(txForm.amount);
        let amt = parseFloat(finalAmtStr);

        // 若勾選分期且使用者已於各期明細自行填寫金額，即使上方總額空白亦依各期本金總和計算
        const isInstallmentMode = txForm.type === 'expense' && installment && installment.enabled;
        let resolvedInstallmentRows = null;
        if (isInstallmentMode) {
            const p = Math.min(36, Math.max(2, parseInt(installment.periods, 10) || 3));
            if (Array.isArray(installment.customRows) && installment.customRows.length === p) {
                resolvedInstallmentRows = installment.customRows.map(r => ({
                    principal: parseFloat((Math.max(0, parseFloat(r.principal) || 0)).toFixed(2)),
                    fee: parseFloat((Math.max(0, parseFloat(r.fee) || 0)).toFixed(2))
                }));
                if (!Number.isFinite(amt) || amt <= 0) {
                    amt = parseFloat(resolvedInstallmentRows.reduce((s, r) => s + r.principal + r.fee, 0).toFixed(2));
                }
            } else if (Number.isFinite(amt) && amt > 0) {
                resolvedInstallmentRows = buildInstallmentSchedule({
                    totalAmount: amt,
                    periods: p,
                    feeMode: installment.feeMode || 'none',
                    feeAmount: installment.feeAmount || 0,
                    remainderOn: installment.remainderOn || 'first'
                });
            }

            if (resolvedInstallmentRows) {
                const invalidIdx = resolvedInstallmentRows.findIndex(r => (r.principal + r.fee) <= 0);
                if (invalidIdx !== -1) {
                    alert(`第 ${invalidIdx + 1} 期的本金與手續費合計必須大於 0`);
                    return;
                }
            }
        }

        if (!Number.isFinite(amt) || amt <= 0) { alert('請輸入金額或完成計算'); return; }

        if (txForm.type === 'transfer') {
            if (!txForm.accountId || !txForm.toAccountId) { alert('請選擇轉出與轉入帳戶'); return; }
            if (txForm.accountId === txForm.toAccountId) { alert('轉出與轉入帳戶不能相同'); return; }
            const srcAcc = accounts.find(a => a.id === txForm.accountId);
            const dstAcc = accounts.find(a => a.id === txForm.toAccountId);
            const isSellInvestMode = !editingTx && srcAcc && srcAcc.type === 'invest' && (!dstAcc || dstAcc.type !== 'invest');
            if (!editingTx && stockForm.enabled) {
                const sym = String(stockForm.symbol || '').trim().toUpperCase();
                const sh = parseFloat(stockForm.shares);
                if (!sym) { alert('請輸入或選擇股票代號'); return; }
                if (!Number.isFinite(sh) || sh <= 0) { alert('請輸入大於 0 的股數'); return; }
            }
            if (isSellInvestMode && redeemSplit.enabled) {
                const principalCheck = parseFloat(redeemSplit.principalAmount);
                if (!Number.isFinite(principalCheck) || principalCheck < 0) {
                    alert('請輸入有效的本金金額');
                    return;
                }
            }
        } else {
            if (!txForm.accountId && !isOffset) { alert('請選擇帳戶'); return; }
            if (isOffset && !offsetTargetId) { alert('請選擇要抵扣的待收對象'); return; }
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
        const currentRedeemSplit = { ...redeemSplit };
        const currentEditingTx = editingTx;
        const currentIsOffset = isOffset;
        const currentOffsetTargetId = offsetTargetId;

        setModal(null);
        setEditingTx(null);
        setInstallment(createDefaultInstallment());
        setIsAdvanceSplit(false);
        setStockForm({ enabled: false, symbol: '', shares: '' });
        setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });

        const base = { 
            ...txForm, 
            bookId: 'main', 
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

            // 💡 只要是「支出」且勾選了「分期付款」（支援自訂每期本金、手續費與記法）
            if (isInstallmentMode && resolvedInstallmentRows && resolvedInstallmentRows.length >= 2) {
                const p = resolvedInstallmentRows.length;
                const feeRecordType = currentInstallment.feeRecordType === 'separate' ? 'separate' : 'merge';
                const cleanBaseNote = String(txForm.note || '').trim();
                const batch = fbRef.current.writeBatch(dbRef.current);
                const nowTime = new Date().getTime();
                const installmentGroupId = `inst_${nowTime}_${Math.random().toString(36).slice(2, 7)}`;

                // 如果是編輯舊交易，先把舊的那一筆刪除，再拆分成 N 筆分期
                if (currentEditingTx && currentEditingTx.id) {
                    batch.delete(fbRef.current.doc(userRef, 'transactions', currentEditingTx.id));
                }

                for (let i = 0; i < p; i++) {
                    const { principal, fee } = resolvedInstallmentRows[i];
                    const periodDate = addMonths(txForm.date, i);

                    if (feeRecordType === 'separate' && fee > 0) {
                        if (principal > 0) {
                            const principalDocRef = fbRef.current.doc(txCol);
                            const principalData = JSON.parse(JSON.stringify({
                                ...base,
                                amount: principal,
                                date: periodDate,
                                note: `${cleanBaseNote ? cleanBaseNote + ' ' : ''}(${i + 1}/${p}期)`,
                                installmentGroupId,
                                installmentIndex: i + 1,
                                installmentTotal: p,
                                createdAt: new Date(nowTime + i * 200).toISOString()
                            }));
                            delete principalData.id;
                            batch.set(principalDocRef, principalData);
                        }

                        const feeDocRef = fbRef.current.doc(txCol);
                        const feeData = JSON.parse(JSON.stringify({
                            ...base,
                            amount: fee,
                            date: periodDate,
                            note: `${cleanBaseNote ? cleanBaseNote + ' ' : ''}分期手續費 (${i + 1}/${p}期)`,
                            installmentGroupId,
                            installmentIndex: i + 1,
                            installmentTotal: p,
                            isInstallmentFee: true,
                            createdAt: new Date(nowTime + i * 200 + 50).toISOString()
                        }));
                        delete feeData.id;
                        batch.set(feeDocRef, feeData);
                    } else {
                        const periodTotal = parseFloat((principal + fee).toFixed(2));
                        const feeTag = fee > 0 ? `含手續費$${safeNum(fee)} ` : '';
                        const newDocRef = fbRef.current.doc(txCol);
                        const itemData = JSON.parse(JSON.stringify({
                            ...base,
                            amount: periodTotal,
                            ...(fee > 0 ? { installmentPrincipal: principal, installmentFee: fee } : {}),
                            date: periodDate,
                            note: `${cleanBaseNote ? cleanBaseNote + ' ' : ''}${feeTag}(${i + 1}/${p}期)`,
                            installmentGroupId,
                            installmentIndex: i + 1,
                            installmentTotal: p,
                            createdAt: new Date(nowTime + i * 200).toISOString()
                        }));
                        delete itemData.id;
                        batch.set(newDocRef, itemData);
                    }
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

            // 💡 投資帳戶轉出：統一整合「股票賣出」與「投資贖回（本金／獲利／虧損拆分）」
            if (txForm.type === 'transfer' && currentRedeemSplit.enabled) {
                const sourceAcc = accounts.find(a => a.id === txForm.accountId);
                const targetAcc = accounts.find(a => a.id === txForm.toAccountId);
                const isSellInvest = sourceAcc && sourceAcc.type === 'invest' && (!targetAcc || targetAcc.type !== 'invest');

                if (isSellInvest && targetAcc) {
                    const principal = parseFloat(currentRedeemSplit.principalAmount) || 0;
                    const profitInSource = parseFloat((amt - principal).toFixed(2));
                    const sourceRate = sourceAcc.currency !== 'TWD' ? (exchangeRates[sourceAcc.currency] || 1) : 1;
                    const targetRate = targetAcc.currency !== 'TWD' ? (exchangeRates[targetAcc.currency] || 1) : 1;
                    const isDiffCurrency = sourceAcc.currency !== targetAcc.currency;
                    const targetTotalAmt = isDiffCurrency
                        ? (parseFloat(txForm.toAmount) > 0 ? parseFloat(txForm.toAmount) : parseFloat((amt * (sourceRate / targetRate)).toFixed(2)))
                        : amt;
                    const fxRatio = amt > 0 ? (targetTotalAmt / amt) : (sourceRate / targetRate);

                    const batch = fbRef.current.writeBatch(dbRef.current);
                    const nowTime = Date.now();

                    let stockTradeMeta = null;
                    let autoNoteSuffix = txForm.note;
                    if (currentStockForm.enabled) {
                        const sym = String(currentStockForm.symbol || '').trim().toUpperCase();
                        const sh = parseFloat(currentStockForm.shares) || 0;
                        if (sym && sh > 0) {
                            const { holdings: updatedHoldings, marketValue: updatedMarketValue } = applyStockTradeToHoldings(sourceAcc.holdings || [], {
                                action: 'sell',
                                symbol: sym,
                                shares: sh,
                                totalAmount: amt,
                                costAmount: principal
                            });
                            batch.update(fbRef.current.doc(userRef, 'accounts', sourceAcc.id), {
                                holdings: updatedHoldings,
                                marketValue: updatedMarketValue
                            });
                            stockTradeMeta = {
                                action: 'sell',
                                symbol: sym,
                                shares: sh,
                                totalAmount: amt,
                                costAmount: principal,
                                investAccountId: sourceAcc.id
                            };
                            if (!autoNoteSuffix) autoNoteSuffix = `${sym} (${safeNum(sh)}股)`;
                        }
                    }

                    // 本金轉回入帳帳戶（若虧損則實際轉回金額為 amt，差額記為投資帳戶虧損）
                    const transferPrincipalInSource = profitInSource >= 0 ? principal : amt;
                    const transferToTargetAmt = isDiffCurrency
                        ? (profitInSource >= 0 ? parseFloat((transferPrincipalInSource * fxRatio).toFixed(2)) : targetTotalAmt)
                        : transferPrincipalInSource;

                    let stockTagAssigned = false;
                    if (transferPrincipalInSource > 0) {
                        const transferTx = {
                            type: 'transfer',
                            amount: transferPrincipalInSource,
                            ...(isDiffCurrency ? { toAmount: transferToTargetAmt } : {}),
                            category: '轉帳',
                            subCategory: '',
                            accountId: sourceAcc.id,
                            toAccountId: targetAcc.id,
                            date: txForm.date,
                            bookId: 'main',
                            exchangeRate: sourceRate,
                            note: `投資贖回本金${autoNoteSuffix ? ': ' + autoNoteSuffix : ''}`,
                            ...(stockTradeMeta ? { stockTrade: stockTradeMeta } : {}),
                            createdAt: new Date(nowTime).toISOString()
                        };
                        if (stockTradeMeta) stockTagAssigned = true;
                        batch.set(fbRef.current.doc(txCol), transferTx);
                    }

                    if (profitInSource > 0) {
                        const incCats = categories.income || [];
                        const resolvedIncomeCat = incCats.some(c => c.name === currentRedeemSplit.profitCategory)
                            ? currentRedeemSplit.profitCategory
                            : (incCats.find(c => c.name === '投資')?.name || incCats[0]?.name || '投資');
                        const profitInTarget = isDiffCurrency
                            ? parseFloat(Math.max(0, targetTotalAmt - (transferPrincipalInSource > 0 ? transferToTargetAmt : 0)).toFixed(2))
                            : profitInSource;
                        const profitTx = {
                            type: 'income',
                            amount: profitInTarget,
                            category: resolvedIncomeCat,
                            subCategory: '',
                            accountId: targetAcc.id,
                            date: txForm.date,
                            bookId: 'main',
                            exchangeRate: targetRate,
                            note: `投資贖回獲利${autoNoteSuffix ? ': ' + autoNoteSuffix : ''}`,
                            ...(stockTradeMeta && !stockTagAssigned ? { stockTrade: stockTradeMeta } : {}),
                            createdAt: new Date(nowTime + 200).toISOString()
                        };
                        batch.set(fbRef.current.doc(txCol), profitTx);
                    } else if (profitInSource < 0) {
                        const expCats = categories.expense || [];
                        const resolvedExpenseCat = expCats.some(c => c.name === currentRedeemSplit.lossCategory)
                            ? currentRedeemSplit.lossCategory
                            : (expCats.find(c => c.name === '投資')?.name || expCats[0]?.name || '投資');
                        const lossTx = {
                            type: 'expense',
                            amount: Math.abs(profitInSource),
                            category: resolvedExpenseCat,
                            subCategory: '',
                            accountId: sourceAcc.id,
                            date: txForm.date,
                            bookId: 'main',
                            exchangeRate: sourceRate,
                            note: `投資贖回虧損${autoNoteSuffix ? ': ' + autoNoteSuffix : ''}`,
                            ...(stockTradeMeta && !stockTagAssigned ? { stockTrade: stockTradeMeta } : {}),
                            createdAt: new Date(nowTime + 200).toISOString()
                        };
                        batch.set(fbRef.current.doc(txCol), lossTx);
                    }

                    await batch.commit();
                    return;
                }
            }

            // 💡 轉帳連動股票買進／賣出（不拆損益，自動加減股數與市值）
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
                await saveData('transactions', { type: 'repayment', amount: amt, accountId: OFFSET_ACCOUNT_ID, relatedTxId: currentOffsetTargetId, date: txForm.date, bookId: 'main', note: `抵扣支出 (${finalCategory})`, createdAt: new Date().toISOString() }); 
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

    // 刪除交易統一入口：若屬於多分期群組，改彈出分期選擇視窗（只刪此期／刪後續／刪整組）
    const requestDeleteTx = async (tx) => {
        if (!tx) return;
        const related = findRelatedInstallmentTxs(tx, transactions);
        if (related.length > 1) {
            const targetIdx = related.findIndex(t => t.id === tx.id);
            const thisAndFuture = targetIdx > -1 ? related.slice(targetIdx) : related.filter(t => String(t.date || '') >= String(tx.date || ''));
            setInstallmentDeleteTarget({ tx, thisAndFuture, allInGroup: related });
            return;
        }
        if (window.confirm('確定要刪除這筆交易嗎？')) {
            await deleteData('transactions', tx.id);
        }
    };

    const handleConfirmInstallmentDelete = async (txList) => {
        if (!txList || txList.length === 0) {
            setInstallmentDeleteTarget(null);
            return;
        }
        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            const BATCH_LIMIT = 450;
            for (let i = 0; i < txList.length; i += BATCH_LIMIT) {
                const batch = fbRef.current.writeBatch(dbRef.current);
                txList.slice(i, i + BATCH_LIMIT).forEach(t => {
                    batch.delete(fbRef.current.doc(userRef, 'transactions', t.id));
                });
                await batch.commit();
            }
        } catch (err) {
            console.error('批次刪除分期失敗:', err);
            alert('刪除分期失敗，請稍後再試');
        } finally {
            setInstallmentDeleteTarget(null);
        }
    };

    // 編輯既有分期交易時，找出同組所有分期以便一次核對／修改各期金額與手續費
    const relatedInstallmentTxsForModal = useMemo(() => {
        if (!editingTx || editingTx.type !== 'expense') return [];
        const related = findRelatedInstallmentTxs(editingTx, transactions);
        return related.length > 1 ? related : [];
    }, [editingTx, transactions]);

    // 批次更新整組分期的各期金額、日期與追加手續費（原地更新，保留已對帳勾選狀態）
    const handleSaveInstallmentGroup = async (batchRows, feeRecordType = 'merge') => {
        if (!user || !Array.isArray(batchRows) || batchRows.length === 0) return;

        for (let i = 0; i < batchRows.length; i++) {
            const r = batchRows[i];
            const amtVal = parseFloat(r.amount);
            const feeVal = Math.max(0, parseFloat(r.extraFee) || 0);
            if (!r.date) {
                alert(`請填寫第 ${i + 1} 期的日期`);
                return;
            }
            if (!Number.isFinite(amtVal) || (amtVal + feeVal) <= 0 || amtVal < 0) {
                alert(`第 ${i + 1} 期金額無效，請輸入大於 0 的數字`);
                return;
            }
        }

        const nowTime = Date.now();
        const sharedGroupId =
            editingTx?.installmentGroupId ||
            relatedInstallmentTxsForModal.find(t => t.installmentGroupId)?.installmentGroupId ||
            `inst_${nowTime}_${Math.random().toString(36).slice(2, 7)}`;

        setModal(null);
        setEditingTx(null);
        setInstallment(createDefaultInstallment());

        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            const txCol = fbRef.current.collection(userRef, 'transactions');
            const batch = fbRef.current.writeBatch(dbRef.current);

            batchRows.forEach((row, idx) => {
                const origTx = transactions.find(t => t.id === row.id);
                if (!origTx) return;

                const rowAmt = parseFloat((Math.max(0, parseFloat(row.amount) || 0)).toFixed(2));
                const extraFee = parseFloat((Math.max(0, parseFloat(row.extraFee) || 0)).toFixed(2));
                const parsedNote = parseInstallmentNote(origTx.note);
                const periodIdx = origTx.installmentIndex || parsedNote?.index || (idx + 1);
                const periodTotal = origTx.installmentTotal || parsedNote?.total || batchRows.length;

                if (extraFee > 0 && feeRecordType === 'separate') {
                    batch.update(fbRef.current.doc(userRef, 'transactions', row.id), {
                        amount: rowAmt,
                        date: row.date,
                        installmentGroupId: sharedGroupId
                    });

                    const cleanBase = parsedNote ? parsedNote.baseNote : String(origTx.note || '').trim();
                    const feeDocRef = fbRef.current.doc(txCol);
                    const feePayload = JSON.parse(JSON.stringify({
                        type: 'expense',
                        amount: extraFee,
                        category: origTx.category || '未分類',
                        subCategory: origTx.subCategory || '',
                        accountId: origTx.accountId,
                        date: row.date,
                        bookId: 'main',
                        exchangeRate: origTx.exchangeRate || 1,
                        note: `${cleanBase ? cleanBase + ' ' : ''}分期手續費 (${periodIdx}/${periodTotal}期)`,
                        installmentGroupId: sharedGroupId,
                        installmentIndex: periodIdx,
                        installmentTotal: periodTotal,
                        isInstallmentFee: true,
                        createdAt: new Date(nowTime + idx * 100).toISOString()
                    }));
                    batch.set(feeDocRef, feePayload);
                } else {
                    const finalAmt = parseFloat((rowAmt + extraFee).toFixed(2));
                    const updateData = {
                        amount: finalAmt,
                        date: row.date,
                        installmentGroupId: sharedGroupId
                    };
                    if (extraFee > 0) {
                        const baseClean = (parsedNote ? parsedNote.baseNote : String(origTx.note || '').trim())
                            .replace(/\s*含手續費\$[0-9,.]+/g, '')
                            .trim();
                        updateData.note = `${baseClean ? baseClean + ' ' : ''}含手續費$${safeNum(extraFee)} (${periodIdx}/${periodTotal}期)`;
                        updateData.installmentPrincipal = rowAmt;
                        updateData.installmentFee = extraFee;
                    }
                    batch.update(fbRef.current.doc(userRef, 'transactions', row.id), updateData);
                }
            });

            await batch.commit();
        } catch (err) {
            console.error('批次更新分期失敗:', err);
            alert('更新分期失敗：' + (err?.message || '請稍後再試'));
        }
    };

    // 近期常用代墊對象清單（去重、依最近交易排序，最多取 10 位）
    const recentDebtors = useMemo(() => {
        const seen = new Set();
        const list = [];
        for (const t of transactions) {
            if (t.type !== 'advance') continue;
            const name = String(t.debtor || '').trim();
            if (name && !seen.has(name)) {
                seen.add(name);
                list.push(name);
                if (list.length >= 10) break;
            }
        }
        return list;
    }, [transactions]);

    const handlePickRecentDebtor = (name) => {
        setSplitData(prev => {
            const advances = [...prev.advances];
            if (advances.some(a => String(a.debtor || '').trim() === name)) return prev;
            const emptyIdx = advances.findIndex(a => !String(a.debtor || '').trim());
            if (emptyIdx > -1) {
                advances[emptyIdx] = { ...advances[emptyIdx], debtor: name };
            } else {
                advances.push({ debtor: name, amount: '' });
            }
            return { ...prev, advances };
        });
    };

    // 複製既有交易並帶入今日日期（常用消費快記）
    const duplicateTx = (tx) => {
        if (!tx || tx.type === 'repayment') return;
        const resolvedType = tx.type === 'advance' ? 'expense' : (tx.type || 'expense');
        const parsedInst = parseInstallmentNote(tx.note);
        const cleanNote = parsedInst ? parsedInst.baseNote : (tx.note || '');
        setEditingTx(null);
        setTxForm({
            type: resolvedType,
            amount: tx.amount || '',
            toAmount: resolvedType === 'transfer' ? (tx.toAmount || '') : '',
            category: resolvedType === 'transfer' ? '轉帳' : (tx.category || categories[resolvedType]?.[0]?.name || ''),
            subCategory: resolvedType === 'transfer' ? '' : (tx.subCategory || ''),
            accountId: tx.accountId || viewingAccount?.id || accounts[0]?.id || '',
            toAccountId: resolvedType === 'transfer' ? (tx.toAccountId || '') : '',
            debtor: '',
            date: getLocalToday(),
            note: cleanNote,
            currency: tx.currency || 'TWD'
        });
        setIsAdvanceSplit(false);
        setIsOffset(false);
        setSplitData({ advances: [{ debtor: '', amount: '' }] });
        setStockForm({ enabled: false, symbol: '', shares: '' });
        setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
        setInstallment(createDefaultInstallment());
        setModal('tx');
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

    const handleSettle = async (customAmount) => {
        if (!settleTargetTx) return;
        const remaining = getRemainingDebt(settleTargetTx.id);
        const repayAmount = parseFloat(customAmount !== undefined ? customAmount : settleTargetTx.amount);
        if (!Number.isFinite(repayAmount) || repayAmount <= 0) {
            alert('請輸入大於 0 的收款金額');
            return;
        }
        if (repayAmount > remaining + 0.01) {
            alert(`收款金額不可超過剩餘待收 ($${safeNum(remaining)})`);
            return;
        }

        const batch = fbRef.current.writeBatch(dbRef.current);
        const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
        const isFullSettle = (remaining - repayAmount) < 1;

        batch.set(fbRef.current.doc(fbRef.current.collection(userRef, 'transactions')), {
            type: 'repayment', amount: repayAmount, category: '還款', accountId: settleToAccount || accounts[0]?.id,
            relatedTxId: settleTargetTx.id, bookId: 'main', date: settleDate,
            note: `${isFullSettle ? '收回代墊' : '部分收回代墊'}: ${settleTargetTx.debtor}`, createdAt: new Date().toISOString()
        });

        if (isFullSettle) {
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
        stats, spendingProfile, retireProgress, retirementInsight, homeInsight,
        analysisData, groupedTransactions, trendData, accountDetailData, assetTrendData
    } = useLedgerStats({
        transactions, accounts, exchangeRates,
        currentLedgerMonth,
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
    
    const handleSaveMilestoneDate = async (level, dateStr) => {
        if (!user || !fbRef.current || !dbRef.current || !dateStr) return;
        const nextMilestones = { ...milestonesConfig, [String(level)]: dateStr };
        setMilestonesConfig(nextMilestones);
        await saveData('settings', { milestones: nextMilestones }, 'config');
    };

    const handleSaveCategoryChanges = async (oldName, newName, newSubs) => {
        const type = editingCategoryType;
        const list = [...(categories[type] || [])];
        const catIndex = list.findIndex(c => c.name === oldName);
        if (catIndex === -1) {
            setModal(null);
            return;
        }

        const isRenamed = oldName !== newName;
        if (isRenamed && list.some((c, idx) => idx !== catIndex && c.name === newName)) {
            alert(`已存在同名類別「${newName}」，請使用其他名稱`);
            return;
        }

        const updatedCat = { ...list[catIndex], name: newName, subs: Array.isArray(newSubs) ? newSubs : [] };
        list[catIndex] = updatedCat;
        const nextCategories = { ...categories, [type]: list };
        setCategories(nextCategories);
        setEditingCategory(updatedCat);

        await saveData('settings', { categories: nextCategories }, 'config');

        // 若主類別有改名，批次同步歷史交易與固定收支規則
        if (isRenamed && user && fbRef.current && dbRef.current) {
            try {
                const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
                const matchingTxs = transactions.filter(t =>
                    t.category === oldName &&
                    (t.type === type || (type === 'expense' && t.type === 'advance'))
                );
                const matchingRecs = recurring.filter(r =>
                    r.category === oldName && r.type === type
                );

                const ops = [
                    ...matchingTxs.map(t => ({ col: 'transactions', id: t.id })),
                    ...matchingRecs.map(r => ({ col: 'recurring', id: r.id }))
                ];

                const BATCH_LIMIT = 450;
                for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
                    const batch = fbRef.current.writeBatch(dbRef.current);
                    ops.slice(i, i + BATCH_LIMIT).forEach(op => {
                        batch.update(fbRef.current.doc(userRef, op.col, op.id), { category: newName });
                    });
                    await batch.commit();
                }

                if (txForm.category === oldName) {
                    setTxForm(prev => ({ ...prev, category: newName }));
                }
                if (ops.length > 0) {
                    alert(`✅ 已將類別改名為「${newName}」，並同步更新 ${matchingTxs.length} 筆歷史交易${matchingRecs.length > 0 ? `與 ${matchingRecs.length} 筆固定收支` : ''}！`);
                }
            } catch (err) {
                console.error('同步歷史交易類別失敗:', err);
                alert('類別設定已儲存，但同步部分歷史交易失敗，請稍後再試');
            }
        }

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

    // 一鍵同步全部活躍投資帳戶的持股最新收盤價（直連 FinMind 公開報價）
    const handleRefreshAllStockPrices = async () => {
        if (!user || isRefreshingStocks) return;
        const investAccs = accounts.filter(
            a => a.type === 'invest' && !a.isArchived && Array.isArray(a.holdings) && a.holdings.some(h => String(h.symbol || '').trim() !== '')
        );
        if (investAccs.length === 0) {
            alert('目前沒有已填寫股票代號的投資帳戶');
            return;
        }

        setIsRefreshingStocks(true);
        try {
            const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
            const batch = fbRef.current.writeBatch(dbRef.current);
            let totalUpdatedHoldings = 0;
            let updatedAccCount = 0;
            let latestDate = '';
            const allFailed = new Set();

            for (const acc of investAccs) {
                const normList = normalizeHoldings(acc.holdings || []);
                const symbols = normList.map(h => h.symbol).filter(Boolean);
                if (symbols.length === 0) continue;

                const { quotes, failed } = await fetchLatestStockQuotes(symbols, acc.currency || 'TWD', exchangeRates);
                failed.forEach(s => allFailed.add(s));

                let accChanged = false;
                const nextHoldings = normList.map(h => {
                    const q = quotes[h.symbol];
                    if (!q) return h;
                    accChanged = true;
                    totalUpdatedHoldings++;
                    if (q.date && q.date > latestDate) latestDate = q.date;
                    return {
                        ...h,
                        unitPrice: q.price,
                        price: h.qty > 0 ? parseFloat((h.qty * q.price).toFixed(2)) : h.price
                    };
                });

                if (accChanged) {
                    const nextMarketValue = calcHoldingsMarketValue(nextHoldings);
                    batch.update(fbRef.current.doc(userRef, 'accounts', acc.id), {
                        holdings: nextHoldings,
                        marketValue: nextMarketValue
                    });
                    updatedAccCount++;
                }
            }

            if (updatedAccCount > 0) {
                await batch.commit();
                const failedList = Array.from(allFailed);
                alert(
                    `✅ 已同步 ${updatedAccCount} 個投資帳戶、共 ${totalUpdatedHoldings} 檔持股最新收盤價！\n基準日：${latestDate || getLocalToday()}（來源：FinMind）` +
                    (failedList.length > 0 ? `\n⚠️ 未匹配代號：${failedList.join('、')}` : '')
                );
            } else {
                alert('⚠️ 查無對應收盤報價，請確認持倉的股票代號格式（台股如 0050、2330；美股如 VOO、AAPL）。');
            }
        } catch (err) {
            console.error('一鍵更新股價失敗:', err);
            alert(`❌ 更新股價失敗：${err?.message || '請稍後再試'}`);
        } finally {
            setIsRefreshingStocks(false);
        }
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
        const cleanedPrefs = {
            autoUpdate: ratePrefs?.autoUpdate !== false,
            locked: Array.from(new Set((ratePrefs?.locked || []).filter(c => CURRENCIES.includes(c) && c !== 'TWD')))
        };
        setExchangeRates(cleanedRates);
        setRatePrefs(cleanedPrefs);
        saveData('settings', cleanedRates, 'rates');
        saveData('settings', { ratePrefs: cleanedPrefs }, 'config');
        setModal(null);
    };
    const updateAdvanceRow = (index, field, value) => { const newAdvances = [...splitData.advances]; newAdvances[index][field] = value; setSplitData({...splitData, advances: newAdvances}); };
    const addAdvanceRow = () => { setSplitData({...splitData, advances: [...splitData.advances, { debtor: '', amount: '' }]}); };
    const removeAdvanceRow = (index) => { if (splitData.advances.length <= 1) return; const newAdvances = splitData.advances.filter((_, i) => i !== index); setSplitData({...splitData, advances: newAdvances}); };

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
            setSplitData({ advances:[{debtor:'',amount:''}] });
            setStockForm({ enabled: false, symbol: '', shares: '' });
            setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
            setSettlementLegs([
                { direction: 'in', accountId: '', amount: '' },
                { direction: 'out', accountId: '', amount: '' }
            ]);
            setInstallment(createDefaultInstallment());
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
            setSplitData({ advances:[{debtor:'',amount:''}] });
            setStockForm({ enabled: false, symbol: '', shares: '' });
            setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
            setSettlementLegs([
                { direction: 'in', accountId: '', amount: '' },
                { direction: 'out', accountId: '', amount: '' }
            ]);
            setInstallment(createDefaultInstallment());
        }
        setModal('tx');
    };
    
    const changeMonthStep = (step) => { const [y, m] = currentLedgerMonth.split('-').map(Number); const date = new Date(y, m - 1 + step, 1); setCurrentLedgerMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`); };
    const changeDetailMonthStep = (step) => { const [y, m] = accountDetailMonth.split('-').map(Number); const date = new Date(y, m - 1 + step, 1); setAccountDetailMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`); };
    const openAccModalCorrect = (acc = null) => { if (acc) { setEditTarget(acc); setAccForm({ name: acc.name, type: acc.type, currency: acc.currency || 'TWD', initialBalance: acc.initialBalance || '', includeInTotal: acc.includeInTotal !== false, isArchived: acc.isArchived || false, closingDay: acc.closingDay || '27', paymentDueDay: acc.paymentDueDay || '15', autoPaymentAccount: acc.autoPaymentAccount || '' }); } else { setEditTarget(null); setAccForm({ name: '', type: 'cash', currency: 'TWD', initialBalance: '', includeInTotal: true, isArchived: false, closingDay: '27', paymentDueDay: '15', autoPaymentAccount: '' }); } setModal('acc'); };        
    
    const handleExport = () => {
        if (!window.XLSX) return alert("報表模組載入中，請稍後再試！");
        if (transactions.length === 0) return alert("目前沒有交易紀錄可匯出");
        const currentYear = new Date().getFullYear().toString();
        const exportYear = window.prompt("請輸入要匯出的年份 (例如: 2024)\n若要匯出「全部紀錄」，請清空輸入框並按確定：", currentYear);
        if (exportYear === null) return;
        try {
            const { exportedCount } = exportTransactionsToExcel({ transactions, accounts, exportYear });
            if (exportedCount === 0) alert(`找不到 ${exportYear} 年的交易紀錄`);
        } catch (err) {
            alert(err?.message || '匯出失敗');
        }
    };

    const handleImportClick = () => { if (fileInputRef.current) fileInputRef.current.click(); };
    const handleImportFile = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        if (!window.XLSX) return alert("報表模組載入中，請稍後再試！");
        setIsImporting(true);
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const rowsToImport = parseImportedExcelRows({
                    binaryStr: evt.target.result,
                    accounts,
                    exchangeRates
                });

                if (rowsToImport.length === 0) {
                    alert("找不到可匯入的有效交易資料，請確認檔案內容與欄位名稱（日期、金額等）");
                    return;
                }

                const userRef = fbRef.current.doc(dbRef.current, 'artifacts', appId, 'users', user.uid);
                const txCol = fbRef.current.collection(userRef, 'transactions');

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

    if (!user) {
        const lastEmail = localStorage.getItem('my_ledger_last_google_email');
        return (
            <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
                <div className="bg-white max-w-sm w-full p-8 rounded-3xl shadow-xl text-center space-y-5">
                    <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-200">
                        <Icon name="book" size={32}/>
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-stone-800">歡迎回到日常帳本</h2>
                        <p className="text-xs text-stone-400 mt-1.5 leading-relaxed">
                            {lastEmail ? `請登入您的 Google 帳號（${lastEmail}）以同步雲端帳務資料` : '請登入您的 Google 帳號以同步雲端帳務資料'}
                        </p>
                    </div>
                    <button
                        onClick={handleGoogleLogin}
                        className="w-full bg-rose-500 hover:bg-rose-600 text-white py-3.5 rounded-xl font-bold shadow-lg shadow-rose-200 transition-colors"
                    >
                        使用 Google 帳號登入
                    </button>
                </div>
            </div>
        );
    }

    const unsettledDebtCount = transactions.filter(t => t.type === 'advance' && (stats.advanceMap?.[t.id]?.remaining || 0) > 1).length;

    return (
        <div className={`min-h-screen pb-24 mx-auto bg-stone-50 relative ${viewingAccount ? 'max-w-2xl' : 'max-w-xl'}`}>
            {viewingAccount ? (
                <AccountDetailPage
                    viewingAccount={viewingAccount}
                    setViewingAccount={setViewingAccount}
                    accountDetailMonth={accountDetailMonth}
                    changeDetailMonthStep={changeDetailMonthStep}
                    accountDetailData={accountDetailData}
                    accounts={accounts}
                    isReconcileMode={isReconcileMode}
                    setIsReconcileMode={setIsReconcileMode}
                    finishReconcile={finishReconcile}
                    toggleReconcile={toggleReconcile}
                    isPrivacyMode={isPrivacyMode}
                    togglePrivacyMode={togglePrivacyMode}
                    openTxModal={openTxModal}
                    getCategoryIcon={getCategoryIcon}
                    handleReorder={handleReorder}
                    requestDeleteTx={requestDeleteTx}
                    onQuickPayCreditCard={({ amount, accountId, toAccountId, date, note }) => {
                        setEditingTx(null);
                        setTxForm({
                            type: 'transfer',
                            amount,
                            accountId,
                            toAccountId,
                            category: '轉帳',
                            subCategory: '',
                            date,
                            note,
                            bookId: 'main'
                        });
                        setStockForm({ enabled: false, symbol: '', shares: '' });
                        setRedeemSplit({ enabled: false, principalAmount: '', profitCategory: '', lossCategory: '' });
                        setModal('tx');
                    }}
                />
            ) : (
                <React.Fragment>
                    <Header user={user} handleGoogleLogin={handleGoogleLogin} isPrivacyMode={isPrivacyMode} togglePrivacyMode={togglePrivacyMode} />
                    
                    <main className="p-4 space-y-6">
                        {activeTab === 'home' && (
                            <HomeTab
                                currentLedgerMonth={currentLedgerMonth}
                                changeMonthStep={changeMonthStep}
                                homeFilter={homeFilter}
                                setHomeFilter={setHomeFilter}
                                transactions={transactions}
                                accounts={accounts}
                                exchangeRates={exchangeRates}
                                stats={stats}
                                homeInsight={homeInsight}
                                groupedTransactions={groupedTransactions}
                                openTxModal={openTxModal}
                                onDuplicateTx={duplicateTx}
                                requestDeleteTx={requestDeleteTx}
                                getCategoryIcon={getCategoryIcon}
                                handleUndoRepayment={handleUndoRepayment}
                                setModal={setModal}
                                isPrivacyMode={isPrivacyMode}
                            />
                        )}

                        {activeTab === 'assets' && (
                            <AssetsTab
                                stats={stats} retireProgress={retireProgress} retirementInsight={retirementInsight} 
                                recurring={recurring} accounts={accounts} exchangeRates={exchangeRates} 
                                trendData={trendData} analysisData={analysisData}
                                assetSnapshots={assetSnapshots} milestonesConfig={milestonesConfig} handleSaveMilestoneDate={handleSaveMilestoneDate}
                                handleRefreshAllStockPrices={handleRefreshAllStockPrices} isRefreshingStocks={isRefreshingStocks}
                                onOpenRetireModal={() => {
                                    setRetireForm({
                                        birthYearMonth: '', currentAge: 30, retireAge: 60,
                                        monthlyExpense: 30000, otherMonthlyIncome: 0,
                                        inflation: 2, expectedReturn: 6, cashReturn: 1.5, safeWithdrawalRate: 4,
                                        ...(retirement || {})
                                    });
                                    setModal('retire');
                                }}
                                setEditTarget={setEditTarget} setModal={setModal} 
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
                        <NavBtn icon={<Icon name="credit-card"/>} label="待收" badge={unsettledDebtCount} active={activeTab==='debts'} onClick={()=>setActiveTab('debts')}/>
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
                    key={editingTx?.id || 'new'}
                    txForm={txForm} setTxForm={setTxForm} editingTx={editingTx}
                    categories={categories} accounts={accounts} exchangeRates={exchangeRates} stats={stats}
                    isOffset={isOffset} setIsOffset={setIsOffset} offsetTargetId={offsetTargetId} setOffsetTargetId={setOffsetTargetId}
                    installment={installment} setInstallment={setInstallment}
                    relatedInstallmentTxs={relatedInstallmentTxsForModal}
                    onSaveInstallmentGroup={handleSaveInstallmentGroup}
                    isAdvanceSplit={isAdvanceSplit} setIsAdvanceSplit={setIsAdvanceSplit} splitData={splitData}
                    recentDebtors={recentDebtors} onPickRecentDebtor={handlePickRecentDebtor}
                    stockForm={stockForm} setStockForm={setStockForm}
                    redeemSplit={redeemSplit} setRedeemSplit={setRedeemSplit}
                    settlementLegs={settlementLegs} setSettlementLegs={setSettlementLegs}
                    updateAdvanceRow={updateAdvanceRow} removeAdvanceRow={removeAdvanceRow} addAdvanceRow={addAdvanceRow}
                    handleTxSave={handleTxSave} onDuplicateTx={duplicateTx}
                    setModal={setModal} setEditingCategory={setEditingCategory} setEditingCategoryType={setEditingCategoryType}
                />
            )}
            
            {modal === 'acc' && (
                <AccountModal
                    editTarget={editTarget}
                    accForm={accForm}
                    setAccForm={setAccForm}
                    accounts={accounts}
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
            
            {modal === 'budget' && (
                <BudgetModal 
                    monthlyBudget={monthlyBudget} 
                    setMonthlyBudget={setMonthlyBudget} 
                    handleBudgetSubmit={handleBudgetSubmit} 
                    setModal={setModal} 
                />
            )}            
            {modal === 'retire' && (
                <RetireModal
                    retireForm={retireForm} setRetireForm={setRetireForm}
                    stats={stats} spendingProfile={spendingProfile}
                    saveData={saveData} setModal={setModal}
                />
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
                    key={`${editingCategoryType}-${editingCategory.name}`}
                    editingCategory={editingCategory}
                    handleDeleteCategory={handleDeleteCategory}
                    handleSaveCategoryChanges={handleSaveCategoryChanges}
                    setModal={setModal}
                />
            )}
            {modal === 'rate' && (
                <ExchangeRateModal
                    exchangeRates={exchangeRates} setExchangeRates={setExchangeRates}
                    ratePrefs={ratePrefs} setRatePrefs={setRatePrefs}
                    setModal={setModal} handleRatesSubmit={handleRatesSubmit}
                />
            )}

            {modal === 'market' && (
                <MarketValueModal 
                    key={editTarget?.id || 'market'}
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
                    key={settleTargetTx?.id || 'settle'}
                    settleTargetTx={settleTargetTx} settleDate={settleDate} setSettleDate={setSettleDate} 
                    settleToAccount={settleToAccount} setSettleToAccount={setSettleToAccount} 
                    accounts={accounts} handleSettle={handleSettle} setModal={setModal} 
                />
            )}

            {installmentDeleteTarget && (
                <InstallmentDeleteModal
                    deleteTarget={installmentDeleteTarget}
                    onConfirm={handleConfirmInstallmentDelete}
                    onClose={() => setInstallmentDeleteTarget(null)}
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