import { getLocalToday } from '../utils';

export const exportTransactionsToExcel = ({ transactions, accounts, exportYear }) => {
    if (!window.XLSX) {
        throw new Error('報表模組載入中，請稍後再試！');
    }
    const yearTrim = String(exportYear || '').trim();
    const filteredTransactions = yearTrim !== ''
        ? transactions.filter(t => String(t.date || '').startsWith(yearTrim))
        : transactions;

    if (filteredTransactions.length === 0) {
        return { exportedCount: 0 };
    }

    const data = filteredTransactions.map(t => {
        const acc = accounts.find(a => a.id === t.accountId);
        const toAcc = t.toAccountId ? accounts.find(a => a.id === t.toAccountId) : null;
        let typeName = '支出';
        if (t.type === 'income') typeName = '收入';
        else if (t.type === 'transfer') typeName = '轉帳';
        else if (t.type === 'advance') typeName = '代墊';
        else if (t.type === 'repayment') typeName = '還款';

        return {
            '日期': t.date,
            '類型': typeName,
            '金額': parseFloat(t.amount),
            '主類別': t.category,
            '子類別': t.subCategory || '',
            '帳戶': acc ? acc.name : '未知',
            '轉入帳戶': toAcc ? toAcc.name : '',
            '轉入金額': t.toAmount || '',
            '備註': t.note || '',
            '代墊對象': t.debtor || ''
        };
    });

    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [
        { wch: 12 }, { wch: 6 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
        { wch: 15 }, { wch: 15 }, { wch: 10 }, { wch: 20 }, { wch: 10 }
    ];
    window.XLSX.utils.book_append_sheet(wb, ws, '交易紀錄');
    window.XLSX.writeFile(wb, `雲端帳本_${yearTrim !== '' ? `${yearTrim}年` : '全部'}_${getLocalToday()}.xlsx`);
    return { exportedCount: filteredTransactions.length };
};

export const parseImportedExcelRows = ({ binaryStr, accounts, exchangeRates }) => {
    if (!window.XLSX) {
        throw new Error('報表模組載入中，請稍後再試！');
    }
    const wb = window.XLSX.read(binaryStr, { type: 'binary' });
    const wsName = wb.SheetNames.includes('交易紀錄') ? '交易紀錄' : wb.SheetNames[0];
    const jsonData = window.XLSX.utils.sheet_to_json(wb.Sheets[wsName], { raw: false });
    if (!jsonData || jsonData.length === 0) {
        return [];
    }

    const normalize = (str) => String(str || '').replace(/\s+/g, '').toLowerCase();
    const rowsToImport = [];
    const baseTime = Date.now();

    jsonData.forEach((row, idx) => {
        const rawDate = row['日期'];
        if (!rawDate) return;
        let date;
        if (typeof rawDate === 'number') {
            const excelDate = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
            date = `${excelDate.getFullYear()}-${String(excelDate.getMonth() + 1).padStart(2, '0')}-${String(excelDate.getDate()).padStart(2, '0')}`;
        } else {
            let d = new Date(rawDate);
            if (isNaN(d.getTime())) d = new Date();
            date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }

        const amount = parseFloat(row['金額']);
        const parsedToAmount = parseFloat(row['轉入金額']);
        const category = row['主類別'] || '未分類';
        const subCategory = row['子類別'] || '';
        const note = row['備註'] || '';
        if (!date || isNaN(amount)) return;

        let type = 'expense';
        if (row['類型'] === '收入') type = 'income';
        else if (row['類型'] === '轉帳') type = 'transfer';
        else if (row['類型'] === '代墊') type = 'advance';
        else if (row['類型'] === '還款') type = 'repayment';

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
            bookId: 'main',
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

    return rowsToImport;
};
