import { useState, useMemo } from 'react';
import { Icon } from './Icon';
import { safeNum, maskAmt, getLocalToday } from '../utils';

const BUCKET_SIZE = 1000000;

const getRankInfo = (achievedCount) => {
    if (achievedCount >= 10) return { title: '千萬俱樂部', badge: '👑', style: 'bg-amber-100 text-amber-800 border-amber-200' };
    if (achievedCount >= 8) return { title: '準千萬富翁', badge: '💎', style: 'bg-indigo-100 text-indigo-700 border-indigo-200' };
    if (achievedCount >= 5) return { title: '財務自由先鋒', badge: '🚀', style: 'bg-rose-100 text-rose-700 border-rose-200' };
    if (achievedCount >= 4) return { title: '資產飛輪手', badge: '🔥', style: 'bg-orange-100 text-orange-700 border-orange-200' };
    if (achievedCount >= 3) return { title: '雪球加速中', badge: '⚡', style: 'bg-amber-50 text-amber-700 border-amber-200' };
    if (achievedCount >= 2) return { title: '複利學徒', badge: '✨', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    if (achievedCount >= 1) return { title: '首桶金達人', badge: '🪙', style: 'bg-yellow-50 text-yellow-700 border-yellow-200' };
    return { title: '啟程累積中', badge: '🌱', style: 'bg-stone-100 text-stone-600 border-stone-200' };
};

const addDaysToDateStr = (dateStr, days) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d + Math.round(days));
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

const diffDays = (fromDateStr, toDateStr) => {
    const [y1, m1, d1] = fromDateStr.split('-').map(Number);
    const [y2, m2, d2] = toDateStr.split('-').map(Number);
    const t1 = Date.UTC(y1, m1 - 1, d1);
    const t2 = Date.UTC(y2, m2 - 1, d2);
    return Math.floor((t2 - t1) / 86400000);
};

export const MilestonePanel = ({
    totalAsset,
    milestonesConfig = {},
    assetSnapshots = {},
    retirementInsight,
    handleSaveMilestoneDate,
    isPrivacyMode
}) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [editingLevel, setEditingLevel] = useState(null);
    const [editingDate, setEditingDate] = useState('');

    const fmt = (val) => maskAmt(val, isPrivacyMode);

    const data = useMemo(() => {
        if (!totalAsset || totalAsset <= 0) return null;

        const todayStr = getLocalToday();
        const currentLevel = Math.floor(totalAsset / BUCKET_SIZE);
        const nextLevel = currentLevel + 1;

        const sortedSnaps = Object.entries(assetSnapshots || {})
            .map(([month, entry]) => ({ month, totalAsset: parseFloat(entry?.totalAsset) || 0 }))
            .sort((a, b) => a.month.localeCompare(b.month));

        const resolveDate = (level) => {
            const saved = milestonesConfig?.[level] || milestonesConfig?.[String(level)];
            if (saved) return { date: saved, auto: false };
            const hitSnap = sortedSnaps.find(s => s.totalAsset >= level * BUCKET_SIZE);
            if (hitSnap) return { date: `${hitSnap.month}-01`, auto: true };
            return { date: null, auto: false };
        };

        // 1. 建立已達成里程碑清單（由新到舊）
        const achieved = [];
        for (let i = currentLevel; i >= 1; i--) {
            const cur = resolveDate(i);
            const prev = i > 1 ? resolveDate(i - 1) : { date: null };
            const prevPrev = i > 2 ? resolveDate(i - 2) : { date: null };

            let daysTaken = null;
            let speedDiff = null;
            let speedPct = null;

            if (cur.date && prev.date) {
                const rawDiff = diffDays(prev.date, cur.date);
                if (rawDiff > 0) daysTaken = rawDiff;
            }
            if (daysTaken !== null && prev.date && prevPrev.date) {
                const prevDays = diffDays(prevPrev.date, prev.date);
                if (prevDays > 0) {
                    speedDiff = daysTaken - prevDays;
                    speedPct = Math.round((Math.abs(speedDiff) / prevDays) * 100);
                }
            }

            achieved.push({
                level: i,
                date: cur.date,
                isAutoDate: cur.auto,
                title: `第 ${i} 桶金`,
                target: i * BUCKET_SIZE,
                daysTaken,
                speedDiff,
                speedPct
            });
        }

        // 找出最快紀錄與最長天數（繪製速度條比例）
        const timedBuckets = achieved.filter(m => m.daysTaken !== null && m.daysTaken > 0);
        const fastestBucket = timedBuckets.length > 0
            ? timedBuckets.reduce((best, cur) => (cur.daysTaken < best.daysTaken ? cur : best), timedBuckets[0])
            : null;
        const maxDays = timedBuckets.length > 0
            ? Math.max(...timedBuckets.map(m => m.daysTaken))
            : 1;
        const earliestTimed = timedBuckets.length >= 2 ? timedBuckets[timedBuckets.length - 1] : null;
        const latestTimed = timedBuckets.length >= 1 ? timedBuckets[0] : null;
        const speedupRatio = (earliestTimed && latestTimed && latestTimed.level !== earliestTimed.level && latestTimed.daysTaken > 0)
            ? parseFloat((earliestTimed.daysTaken / latestTimed.daysTaken).toFixed(1))
            : null;

        // 2. 進行中的下一桶金 + 時間對決 + 雙軌預估達標日
        const progressInBucket = Math.max(0, totalAsset - currentLevel * BUCKET_SIZE);
        const remaining = Math.max(0, nextLevel * BUCKET_SIZE - totalAsset);
        const bucketPct = Math.min(100, (progressInBucket / BUCKET_SIZE) * 100);

        const lastAchieved = achieved[0] || null;
        const elapsedDays = (lastAchieved?.date)
            ? Math.max(0, diffDays(lastAchieved.date, todayStr))
            : null;

        // 比較基準：上一桶花費天數（若無則取最近一筆有天數的紀錄）
        const benchmarkDays = lastAchieved?.daysTaken || latestTimed?.daysTaken || null;
        const recordDeadline = (lastAchieved?.date && benchmarkDays)
            ? addDaysToDateStr(lastAchieved.date, benchmarkDays)
            : null;

        // 時間進度對決：按上一桶的速度，今天理論上應該跑了幾 %？
        let paceStatus = null;
        if (elapsedDays !== null && benchmarkDays && benchmarkDays > 0) {
            if (elapsedDays > benchmarkDays) {
                paceStatus = {
                    type: 'overtime',
                    expectedPct: 100,
                    expectedAmt: BUCKET_SIZE,
                    elapsedDays,
                    benchmarkDays,
                    overDays: elapsedDays - benchmarkDays,
                    daysLeftForRecord: benchmarkDays - elapsedDays
                };
            } else {
                const expectedPct = Math.min(100, (elapsedDays / benchmarkDays) * 100);
                const expectedAmt = (expectedPct / 100) * BUCKET_SIZE;
                const deltaPct = bucketPct - expectedPct;
                const aheadDays = Math.round((deltaPct / 100) * benchmarkDays);
                const daysLeftForRecord = benchmarkDays - elapsedDays;

                if (deltaPct >= 2) {
                    paceStatus = {
                        type: 'ahead',
                        expectedPct,
                        expectedAmt,
                        aheadDays,
                        daysLeftForRecord
                    };
                } else if (deltaPct <= -2) {
                    paceStatus = {
                        type: 'behind',
                        expectedPct,
                        expectedAmt,
                        behindDays: Math.abs(aheadDays),
                        daysLeftForRecord
                    };
                } else {
                    paceStatus = {
                        type: 'ontrack',
                        expectedPct,
                        expectedAmt,
                        daysLeftForRecord
                    };
                }
            }
        }

        // 預估達標日：優先以本桶實績速度推估（若本桶已過 >= 14 天且有正成長）；否則以近期月均存投＋複利推估
        let eta = null;
        if (elapsedDays !== null && elapsedDays >= 14 && progressInBucket >= 20000) {
            const dailyPace = progressInBucket / elapsedDays;
            const estDaysLeft = Math.ceil(remaining / dailyPace);
            if (estDaysLeft > 0 && estDaysLeft <= 3650) {
                const estTotalDays = elapsedDays + estDaysLeft;
                const vsBenchmark = benchmarkDays ? (estTotalDays - benchmarkDays) : null;
                eta = {
                    source: 'actual',
                    daysLeft: estDaysLeft,
                    totalDays: estTotalDays,
                    estDate: addDaysToDateStr(todayStr, estDaysLeft),
                    vsBenchmark
                };
            }
        }

        if (!eta && retirementInsight && (retirementInsight.avgMonthlySavings > 0 || (retirementInsight.expectedReturn > 0 && totalAsset > 0))) {
            const monthlyRate = ((retirementInsight.expectedReturn || 0) / 100) / 12;
            const monthlyAdd = retirementInsight.avgMonthlySavings || 0;
            const targetAmt = nextLevel * BUCKET_SIZE;
            if (totalAsset * monthlyRate + monthlyAdd > 0) {
                let sim = totalAsset;
                let months = 0;
                while (sim < targetAmt && months < 240) {
                    sim = sim * (1 + monthlyRate) + monthlyAdd;
                    months++;
                }
                if (sim >= targetAmt && months > 0) {
                    const estDaysLeft = Math.round(months * 30.4);
                    const estTotalDays = elapsedDays !== null ? (elapsedDays + estDaysLeft) : null;
                    const vsBenchmark = (estTotalDays !== null && benchmarkDays) ? (estTotalDays - benchmarkDays) : null;
                    eta = {
                        source: 'projected',
                        daysLeft: estDaysLeft,
                        totalDays: estTotalDays,
                        estDate: addDaysToDateStr(todayStr, estDaysLeft),
                        vsBenchmark
                    };
                }
            }
        }

        return {
            currentLevel,
            nextLevel,
            rank: getRankInfo(currentLevel),
            achieved,
            fastestLevel: fastestBucket?.level || null,
            fastestDays: fastestBucket?.daysTaken || null,
            maxDays,
            speedupRatio,
            inProgress: {
                level: nextLevel,
                title: `第 ${nextLevel} 桶金`,
                target: nextLevel * BUCKET_SIZE,
                progressInBucket,
                remaining,
                bucketPct,
                elapsedDays,
                benchmarkDays,
                recordDeadline,
                paceStatus,
                eta
            }
        };
    }, [totalAsset, milestonesConfig, assetSnapshots, retirementInsight]);

    if (!data) return null;

    const { currentLevel, rank, achieved, fastestLevel, fastestDays, maxDays, speedupRatio, inProgress } = data;
    const achievedAscending = [...achieved].reverse();

    return (
        <div className="bg-white rounded-2xl shadow-sm border border-stone-100 overflow-hidden mb-6">
            {/* 頂部標題 + 稱號 + 展開按鈕 */}
            <div
                className="p-4 flex items-center justify-between cursor-pointer hover:bg-stone-50/80 transition-colors border-b border-stone-100"
                onClick={() => setIsExpanded(prev => !prev)}
            >
                <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-stone-800 flex items-center gap-1.5 text-sm">
                        <span className="text-base leading-none">🏆</span>
                        百萬里程碑
                    </h3>
                    <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${rank.style}`}>
                        {rank.badge} {rank.title}
                    </span>
                </div>
                <button type="button" className="text-stone-500 flex items-center gap-1 text-xs font-bold hover:text-stone-700 transition-colors shrink-0">
                    {isExpanded ? '收起戰績' : `展開戰績 (${currentLevel} 桶)`}
                    <Icon name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} />
                </button>
            </div>

            <div className="p-4 space-y-3.5">
                {/* 金桶收集牆（視覺化成就感） */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    {achievedAscending.map(m => {
                        const isFastest = m.level === fastestLevel && fastestLevel !== null;
                        return (
                            <div
                                key={m.level}
                                className={`shrink-0 px-3 py-1.5 rounded-xl border flex items-center gap-1 text-xs font-black tabular-nums ${isFastest ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white border-amber-400 shadow-sm' : 'bg-gradient-to-br from-amber-50 to-yellow-50 text-amber-700 border-amber-200'}`}
                                title={`${m.title}（${m.date || '已達成'}${m.daysTaken ? `｜${m.daysTaken} 天` : ''}）`}
                            >
                                <span>{isFastest ? '⚡' : '🪙'}</span>
                                <span>{m.level}M</span>
                            </div>
                        );
                    })}
                    <div
                        className="shrink-0 px-3 py-1.5 rounded-xl border border-dashed border-rose-300 bg-rose-50/50 text-rose-500 flex items-center gap-1 text-xs font-black tabular-nums"
                        title={`正在挑戰 ${inProgress.title}`}
                    >
                        <span>🎯</span>
                        <span>{inProgress.level}M</span>
                        <span className="text-xs font-bold opacity-85">{Math.round(inProgress.bucketPct)}%</span>
                    </div>
                </div>

                {/* 進行中的下一桶金：填滿進度條 + 時間進度對決 + 預估達標 */}
                <div className="p-4 rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50/60 via-white to-rose-50/40 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="font-black text-base text-stone-800">{inProgress.title}</span>
                                <span className="text-xs font-bold text-stone-400 tabular-nums">({safeNum(inProgress.target / 10000)}萬)</span>
                            </div>
                            <p className="text-xs text-stone-600 font-bold mt-1 tabular-nums">
                                本桶已累積 <b className="text-amber-600">${fmt(Math.round(inProgress.progressInBucket))}</b>
                                {' '}· 還差 <b className="text-rose-500">${fmt(Math.round(inProgress.remaining))}</b>
                            </p>
                        </div>
                        <div className="text-right shrink-0">
                            <span className="text-xl font-black text-amber-600 tabular-nums">{inProgress.bucketPct.toFixed(1)}%</span>
                        </div>
                    </div>

                    {/* 視覺化金桶進度條（若對決基準存在，同步標記「按上次速度的理論位置」小刻度！） */}
                    <div className="relative pt-1">
                        <div className="h-3 bg-stone-200/70 rounded-full overflow-hidden relative">
                            <div
                                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500 transition-all duration-500"
                                style={{ width: `${Math.max(3, inProgress.bucketPct)}%` }}
                            />
                        </div>
                        {inProgress.paceStatus && inProgress.paceStatus.expectedPct > 2 && inProgress.paceStatus.expectedPct < 98 && (
                            <div
                                className="absolute top-0 bottom-0 flex flex-col items-center pointer-events-none"
                                style={{ left: `${inProgress.paceStatus.expectedPct}%`, transform: 'translateX(-50%)' }}
                                title={`按上次速度，今天應達 ${Math.round(inProgress.paceStatus.expectedPct)}%`}
                            >
                                <div className="w-0.5 h-4 bg-stone-700/70 rounded-full" />
                            </div>
                        )}
                    </div>

                    {/* 時間基準進度對決提示 */}
                    {inProgress.paceStatus && (
                        <div className={`px-3 py-2.5 rounded-lg text-sm font-bold flex items-start gap-2 ${
                            inProgress.paceStatus.type === 'ahead'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                                : inProgress.paceStatus.type === 'behind'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
                                    : inProgress.paceStatus.type === 'overtime'
                                        ? 'bg-stone-50 text-stone-600 border border-stone-200/80'
                                        : 'bg-sky-50 text-sky-700 border border-sky-200/70'
                        }`}>
                            <span className="shrink-0">
                                {inProgress.paceStatus.type === 'ahead'
                                    ? '⚡'
                                    : inProgress.paceStatus.type === 'behind'
                                        ? '🧭'
                                        : inProgress.paceStatus.type === 'overtime'
                                            ? '🏃'
                                            : '✨'}
                            </span>
                            <span className="leading-relaxed">
                                {inProgress.paceStatus.type === 'ahead' && (
                                    <>
                                        進度超前！按上次節奏今天應在 {Math.round(inProgress.paceStatus.expectedPct)}%，你已跑到 {Math.round(inProgress.bucketPct)}%
                                        {inProgress.paceStatus.aheadDays > 0 && `（超前約 ${inProgress.paceStatus.aheadDays} 天）`}
                                    </>
                                )}
                                {inProgress.paceStatus.type === 'behind' && (
                                    <>
                                        按上次節奏今天應在 {Math.round(inProgress.paceStatus.expectedPct)}%（約差 ${fmt(Math.round(Math.max(0, inProgress.paceStatus.expectedAmt - inProgress.progressInBucket)))}），加油追上！
                                    </>
                                )}
                                {inProgress.paceStatus.type === 'overtime' && (
                                    <>
                                        已超過上次 {inProgress.paceStatus.benchmarkDays} 天紀錄（目前第 {inProgress.paceStatus.elapsedDays} 天），穩定推進{inProgress.title}！
                                    </>
                                )}
                                {inProgress.paceStatus.type === 'ontrack' && (
                                    <>與上次達成節奏完美同步（目前 {Math.round(inProgress.bucketPct)}%）！</>
                                )}
                            </span>
                        </div>
                    )}

                    {/* 三欄戰情指標：已進行天數 / 預計達標日 / 破紀錄門檻 */}
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center tabular-nums">
                        <div className="bg-white/90 border border-stone-100 rounded-xl p-2.5">
                            <p className="text-xs text-stone-500 font-bold">本桶已過</p>
                            <p className="text-sm sm:text-base font-black text-stone-800 mt-1">
                                {inProgress.elapsedDays !== null ? `${inProgress.elapsedDays} 天` : '累積中'}
                            </p>
                        </div>
                        <div className="bg-white/90 border border-stone-100 rounded-xl p-2.5">
                            <p className="text-xs text-stone-500 font-bold">
                                {inProgress.eta?.source === 'actual' ? '實績預估' : '複利預估'}
                            </p>
                            <p className="text-sm sm:text-base font-black text-rose-600 mt-1">
                                {inProgress.eta ? inProgress.eta.estDate.slice(0, 7).replace('-', '/') : '計算中'}
                            </p>
                            {inProgress.eta?.vsBenchmark !== null && inProgress.eta?.vsBenchmark !== undefined && (
                                <p className={`text-xs font-bold mt-0.5 ${inProgress.eta.vsBenchmark <= 0 ? 'text-emerald-600' : 'text-stone-500'}`}>
                                    {inProgress.eta.vsBenchmark <= 0 ? `有望快 ${Math.abs(inProgress.eta.vsBenchmark)} 天` : `約再 ${inProgress.eta.daysLeft} 天`}
                                </p>
                            )}
                        </div>
                        <div className="bg-white/90 border border-stone-100 rounded-xl p-2.5">
                            <p className="text-xs text-stone-500 font-bold">破上次紀錄</p>
                            <p className="text-sm sm:text-base font-black text-amber-600 mt-1">
                                {inProgress.benchmarkDays ? `< ${inProgress.benchmarkDays} 天` : '首桶挑戰'}
                            </p>
                            {inProgress.recordDeadline && inProgress.elapsedDays !== null && inProgress.elapsedDays <= inProgress.benchmarkDays && (
                                <p className="text-xs text-stone-500 font-bold mt-0.5">
                                    {inProgress.recordDeadline.slice(0, 7).replace('-', '/')} 前
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {/* 展開後：雪球加速總結 + 各桶耗時對比條 + 可編輯達成日 */}
                {isExpanded && achieved.length > 0 && (
                    <div className="space-y-2.5 pt-1 animate-in fade-in">
                        {(fastestDays || speedupRatio) && (
                            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-800 text-white text-[11px] font-bold">
                                {fastestDays && (
                                    <span className="flex items-center gap-1">
                                        <span>🏆</span>
                                        最快紀錄：第 {fastestLevel} 桶（{fastestDays} 天）
                                    </span>
                                )}
                                {speedupRatio && speedupRatio > 1 && (
                                    <span className="text-amber-300 shrink-0">
                                        ⚡ 雪球快 {speedupRatio}x
                                    </span>
                                )}
                            </div>
                        )}

                        {achieved.map(m => {
                            const isFastest = m.level === fastestLevel && fastestLevel !== null;
                            const barWidth = m.daysTaken ? Math.max(14, Math.round((m.daysTaken / maxDays) * 100)) : 0;
                            return (
                                <div
                                    key={m.level}
                                    className={`p-3.5 rounded-xl border space-y-2 ${isFastest ? 'border-amber-200 bg-amber-50/40' : 'border-stone-100 bg-stone-50/60'}`}
                                >
                                    <div className="flex justify-between items-start gap-2">
                                        <div>
                                            <div className="font-bold text-stone-800 flex items-center gap-1.5 flex-wrap">
                                                <span>{isFastest ? '⚡' : '🪙'} {m.title}</span>
                                                <span className="text-xs text-stone-400 font-normal">({safeNum(m.target / 10000)}萬)</span>
                                                {isFastest && (
                                                    <span className="text-[10px] bg-amber-500 text-white px-1.5 py-0.5 rounded font-bold">最速紀錄</span>
                                                )}
                                            </div>
                                            <div className="text-xs text-stone-400 mt-1 flex items-center gap-1.5">
                                                <span>{m.date || '未設定達成日'}</span>
                                                {m.isAutoDate && <span className="text-[10px] bg-stone-200/70 text-stone-500 px-1.5 py-0.2 rounded">快照推估</span>}
                                                {handleSaveMilestoneDate && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setEditingLevel(m.level);
                                                            setEditingDate(m.date || getLocalToday());
                                                        }}
                                                        className="text-stone-400 hover:text-rose-500 p-0.5 transition-colors"
                                                        title="編輯達成日期"
                                                    >
                                                        <Icon name="edit-2" size={12}/>
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        <div className="text-right shrink-0 tabular-nums">
                                            <div className="text-sm font-black text-stone-800">
                                                {m.daysTaken === null ? (m.level === 1 ? '🌱 破蛋首桶' : '已達成') : `${m.daysTaken} 天`}
                                            </div>
                                            {m.speedDiff !== null && (
                                                <div className={`text-[10px] font-bold flex items-center justify-end gap-0.5 mt-0.5 ${m.speedDiff <= 0 ? 'text-emerald-600' : 'text-rose-400'}`}>
                                                    <Icon name={m.speedDiff <= 0 ? 'trending-down' : 'trending-up'} size={10} />
                                                    {m.speedDiff <= 0
                                                        ? `快了 ${Math.abs(m.speedDiff)} 天${m.speedPct ? ` (-${m.speedPct}%)` : ''}`
                                                        : `多花 ${m.speedDiff} 天`}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* 耗時對比條：條越短代表越快達標，直觀呈現複利加速！ */}
                                    {m.daysTaken !== null && (
                                        <div className="flex items-center gap-2">
                                            <div className="flex-1 h-1.5 bg-stone-200/70 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full ${isFastest ? 'bg-gradient-to-r from-amber-400 to-emerald-500' : m.speedDiff !== null && m.speedDiff <= 0 ? 'bg-emerald-400' : 'bg-stone-400'}`}
                                                    style={{ width: `${barWidth}%` }}
                                                />
                                            </div>
                                            <span className="text-[10px] text-stone-400 font-bold tabular-nums shrink-0">
                                                ≈ {(m.daysTaken / 30.4).toFixed(1)} 月
                                            </span>
                                        </div>
                                    )}

                                    {editingLevel === m.level && (
                                        <div className="flex items-center gap-2 pt-2 border-t border-stone-200/70">
                                            <input
                                                type="date"
                                                value={editingDate}
                                                onChange={e => setEditingDate(e.target.value)}
                                                className="flex-1 p-1.5 bg-white border border-stone-200 rounded-lg text-xs font-bold text-stone-700"
                                            />
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    if (!editingDate) return;
                                                    await handleSaveMilestoneDate(m.level, editingDate);
                                                    setEditingLevel(null);
                                                }}
                                                className="px-3 py-1.5 bg-rose-500 text-white rounded-lg text-xs font-bold"
                                            >
                                                儲存
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setEditingLevel(null)}
                                                className="px-2 py-1.5 bg-stone-100 text-stone-500 rounded-lg text-xs font-bold"
                                            >
                                                取消
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};
