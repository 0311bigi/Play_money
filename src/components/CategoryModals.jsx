import { useState } from 'react';
import { Icon } from './Icon';

export const CategoryListModal = ({
    categories, editingCategoryType, setEditingCategoryType,
    setEditingCategory, setModal, newCatForm, setNewCatForm, handleAddCategory
}) => {
    return (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm p-6 rounded-2xl max-h-[80vh] overflow-y-auto">
                <h3 className="font-bold text-xl mb-4 text-stone-800">類別管理</h3>
                <div className="flex gap-2 mb-4">
                    <button onClick={()=>setEditingCategoryType('expense')} className={`flex-1 py-2 rounded ${editingCategoryType==='expense'?'bg-rose-500 text-white':'bg-stone-100 text-stone-500'}`}>支出</button>
                    <button onClick={()=>setEditingCategoryType('income')} className={`flex-1 py-2 rounded ${editingCategoryType==='income'?'bg-rose-500 text-white':'bg-stone-100 text-stone-500'}`}>收入</button>
                </div>
                <div className="space-y-2">
                    {categories[editingCategoryType].map(c=>(
                        <div key={c.name} className="flex justify-between p-3 bg-stone-50 rounded-lg cursor-pointer hover:bg-stone-100" onClick={()=>{setEditingCategory(c); setModal('editCat')}}>
                            <span><Icon name={c.icon} size={14} className="inline mr-2"/>{c.name}</span>
                            <span className="text-xs text-stone-400">{c.subs.length} 子類別 &gt;</span>
                        </div>
                    ))}
                </div>
                <div className="mt-4 pt-4 border-t flex gap-2">
                    <input id="newCatName" placeholder="新類別名稱" className="flex-1 p-2 border rounded" value={newCatForm.name} onChange={e=>setNewCatForm({...newCatForm, name:e.target.value, type:editingCategoryType})}/>
                    <button onClick={handleAddCategory} className="bg-blue-600 text-white px-4 rounded">新增</button>
                </div>
                <button onClick={()=>setModal(null)} className="w-full mt-4 text-stone-400">關閉</button>
            </div>
        </div>
    );
};

export const CategoryEditModal = ({
    editingCategory,
    handleDeleteCategory,
    handleSaveCategoryChanges, setModal
}) => {
    const [draftName, setDraftName] = useState(editingCategory?.name || '');
    const [draftSubs, setDraftSubs] = useState(() => Array.isArray(editingCategory?.subs) ? [...editingCategory.subs] : []);
    const [newSubInput, setNewSubInput] = useState('');
    const [saving, setSaving] = useState(false);

    if (!editingCategory) return null;

    const handleAddSub = () => {
        const trimmed = newSubInput.trim();
        if (!trimmed) return;
        if (!draftSubs.includes(trimmed)) {
            setDraftSubs(prev => [...prev, trimmed]);
        }
        setNewSubInput('');
    };

    const handleSave = async () => {
        const trimmed = draftName.trim();
        if (!trimmed) {
            alert('類別名稱不能為空');
            return;
        }
        setSaving(true);
        try {
            await handleSaveCategoryChanges(editingCategory.name, trimmed, draftSubs);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[210] bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm p-6 rounded-2xl">
                <div className="flex items-center gap-2 mb-1">
                    <Icon name={editingCategory.icon} size={24} className="text-rose-500 shrink-0"/>
                    <input
                        className="font-bold text-xl bg-transparent border-b border-stone-300 focus:border-rose-500 outline-none w-full py-1"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                    />
                </div>
                {draftName.trim() && draftName.trim() !== editingCategory.name && (
                    <p className="text-[11px] text-amber-600 mb-3 ml-8 font-medium">
                        儲存時將自動同步更新歷史交易與固定收支中的類別名稱
                    </p>
                )}

                <div className="flex flex-wrap gap-2 my-4 max-h-32 overflow-y-auto">
                    {draftSubs.map(s => (
                        <span key={s} className="bg-stone-100 px-3 py-1 rounded-full text-sm flex items-center gap-1 text-stone-600 border border-stone-200">
                            {s}
                            <button
                                type="button"
                                onClick={() => setDraftSubs(prev => prev.filter(item => item !== s))}
                                className="text-stone-400 hover:text-red-500 w-4 h-4 flex items-center justify-center rounded-full hover:bg-red-50"
                            >
                                <Icon name="x" size={12}/>
                            </button>
                        </span>
                    ))}
                </div>
                <div className="flex gap-2 mb-6">
                    <input
                        value={newSubInput}
                        onChange={e => setNewSubInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddSub(); } }}
                        className="flex-1 border border-stone-200 p-2 rounded-lg text-sm outline-none focus:border-rose-500 transition-colors"
                        placeholder="新增子類別"
                    />
                    <button
                        type="button"
                        onClick={handleAddSub}
                        className="bg-rose-500 text-white px-4 py-2 rounded-lg text-sm font-bold shadow-sm hover:bg-rose-600 active:scale-95 transition-all"
                    >
                        新增
                    </button>
                </div>
                <div className="pt-4 border-t border-stone-100 flex flex-col gap-3">
                    <button
                        type="button"
                        onClick={() => { handleDeleteCategory(editingCategory.name); setModal('cat'); }}
                        className="w-full text-red-400 text-xs py-2 hover:bg-red-50 rounded-lg flex items-center justify-center gap-1 transition-colors"
                    >
                        <Icon name="trash-2" size={14} /> 刪除此主類別
                    </button>
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setModal('cat')} disabled={saving} className="flex-1 py-3 rounded-xl bg-stone-100 text-stone-500 font-bold hover:bg-stone-200 transition-colors">取消</button>
                        <button type="button" onClick={handleSave} disabled={saving} className="flex-1 py-3 rounded-xl bg-stone-800 text-white font-bold shadow-lg hover:bg-stone-900 transition-transform active:scale-95 disabled:opacity-60">
                            {saving ? '同步中...' : '確定儲存'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};