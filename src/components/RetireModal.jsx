export const RetireModal = ({
    retireForm, setRetireForm,
    saveData, setModal
}) => {
    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm p-6 rounded-2xl">
                <h3 className="font-bold text-xl mb-4 text-stone-800">退休計畫</h3>
                <div className="mb-3">
                    <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">目前年齡</label>
                    <input type="number" className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg tabular-nums" value={retireForm.currentAge ?? 30} onChange={e=>setRetireForm({...retireForm, currentAge:e.target.value})}/>
                </div>
                <div className="mb-3">
                    <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">預計退休年齡</label>
                    <input type="number" className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg tabular-nums" value={retireForm.retireAge ?? 60} onChange={e=>setRetireForm({...retireForm, retireAge:e.target.value})}/>
                </div>
                <div className="mb-3">
                    <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">退休後預估月花費 (TWD)</label>
                    <input type="number" className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg tabular-nums" value={retireForm.monthlyExpense ?? 30000} onChange={e=>setRetireForm({...retireForm, monthlyExpense:e.target.value})}/>
                </div>
                <div className="mb-3">
                    <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">預估年通膨率 (%)</label>
                    <input type="number" step="0.1" min="0" max="15" className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg tabular-nums" value={retireForm.inflation ?? 2} onChange={e=>setRetireForm({...retireForm, inflation:e.target.value})}/>
                </div>
                <div className="mb-5">
                    <label className="text-xs text-stone-500 font-bold ml-1 mb-1 block">預期投資年化報酬率 (%)（用於複利推估達標年數）</label>
                    <input type="number" step="0.5" min="0" max="20" className="w-full p-3 bg-stone-50 border border-stone-200 rounded-lg tabular-nums" value={retireForm.expectedReturn ?? 6} onChange={e=>setRetireForm({...retireForm, expectedReturn:e.target.value})}/>
                </div>
                <button
                    onClick={()=>{
                        saveData('settings', {
                            currentAge: parseFloat(retireForm.currentAge) || 30,
                            retireAge: parseFloat(retireForm.retireAge) || 60,
                            monthlyExpense: parseFloat(retireForm.monthlyExpense) || 30000,
                            inflation: retireForm.inflation === '' || retireForm.inflation === undefined ? 2 : parseFloat(retireForm.inflation),
                            expectedReturn: retireForm.expectedReturn === '' || retireForm.expectedReturn === undefined ? 6 : parseFloat(retireForm.expectedReturn)
                        }, 'retirement');
                        setModal(null);
                    }}
                    className="w-full bg-rose-500 text-white py-3 rounded-xl font-bold shadow-lg"
                >
                    儲存
                </button>
                <button onClick={()=>setModal(null)} className="w-full mt-2 text-stone-400 py-2">取消</button>
            </div>
        </div>
    );
};