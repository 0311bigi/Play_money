import { Icon } from './Icon';

export const NavBtn = ({icon, label, active, onClick, badge = 0}) => (
    <button onClick={onClick} className={`flex flex-col items-center justify-center w-full gap-1 ${active?'text-rose-600 scale-105':'text-stone-400 hover:text-stone-600'}`}>
        <span className="relative inline-flex">
            {icon}
            {badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black leading-[18px] text-center shadow-sm ring-2 ring-white tabular-nums">
                    {badge > 99 ? '99+' : badge}
                </span>
            )}
        </span>
        <span className="text-xs font-bold">{label}</span>
    </button>
);

export const Header = ({ user, handleGoogleLogin, title, isPrivacyMode, togglePrivacyMode }) => (
    <header className="sticky top-0 z-20 bg-white border-b border-stone-100 px-6 py-4 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-3 p-1">
            <div className="bg-rose-500 p-2.5 rounded-xl text-white shadow-md shadow-rose-200">
                <Icon name={title ? 'landmark' : 'book'} size={24}/>
            </div>
            <div>
                <h1 className="font-bold text-lg text-stone-700 tracking-wide">
                    {title || '日常帳本'}
                </h1>
            </div>
        </div>
        <div className="flex items-center gap-2.5">
            {togglePrivacyMode && (
                <button
                    onClick={togglePrivacyMode}
                    title={isPrivacyMode ? '顯示金額' : '隱藏金額 (隱私模式)'}
                    aria-label={isPrivacyMode ? '顯示金額' : '隱藏金額'}
                    className={`p-2 rounded-xl transition-colors ${isPrivacyMode ? 'bg-stone-800 text-white shadow-sm' : 'bg-stone-100 text-stone-500 hover:bg-stone-200'}`}
                >
                    <Icon name={isPrivacyMode ? 'eye-off' : 'eye'} size={18}/>
                </button>
            )}
            {user?.isAnonymous ? (
                <button onClick={handleGoogleLogin} className="text-sm font-bold text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">登入</button>
            ) : (
                <div className="h-9 w-9 rounded-full overflow-hidden border border-stone-200">
                    <img src={user?.photoURL||'https://via.placeholder.com/32'} alt="User"/>
                </div>
            )}
        </div>
    </header>
);