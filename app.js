// --- 配置變數 (請填寫你的資訊) ---
const CLIENT_ID = '943969674378-gpd9e2vs81tn8ajsrif37tp4io9pgch6.apps.googleusercontent.com'; 
const SPREADSHEET_ID = '1wJpZfdHteuPw0p_MaSWvSWNsrHvBHmB2g1wVVvNbnPQ';
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets';

let tokenClient;
let gapiInited = false;
let gisInited = false;
let myChart = null;

// 初始化 Google API
function gapiLoaded() {
    gapi.load('client', async () => {
        await gapi.client.init({ discoveryDocs: ['https://sheets.googleapis.com/$discovery/rest?version=v4'] });
        gapiInited = true;
        checkReady();
    });
}

function gisLoaded() {
    tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: '', 
    });
    gisInited = true;
    checkReady();
}

function checkReady() {
    if (gapiInited && gisInited) {
        document.getElementById('auth_btn').style.display = 'block';
    }
}

// 核心修正：加入 select_account 強制顯示帳號選擇器
document.getElementById('auth_btn').onclick = () => {
    tokenClient.callback = async (resp) => {
        if (resp.error) throw resp;
        document.getElementById('auth_btn').innerText = '已連線';
        document.getElementById('main_content').style.display = 'block';
        
        // 設定初始日期
        const now = new Date();
        document.getElementById('month_filter').value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        document.getElementById('input_date').valueAsDate = now;

        await loadConfig();
        await loadReports();
    };
    
    // 使用 select_account 讓使用者可以自由切換不同 Google 帳號
    tokenClient.requestAccessToken({ prompt: 'select_account' });
};

document.getElementById('month_filter').onchange = () => loadReports();

// 讀取「欄位表」
async function loadConfig() {
    try {
        const response = await gapi.client.sheets.spreadsheets.values.batchGet({
            spreadsheetId: SPREADSHEET_ID,
            ranges: ['欄位表!B2:B50', '欄位表!C2:C50'],
        });
        const ranges = response.result.valueRanges;
        const categories = ranges[0].values ? ranges[0].values.flat().filter(Boolean) : [];
        const payments = ranges[1].values ? ranges[1].values.flat().filter(Boolean) : [];

        updateSelect('input_category', categories);
        updateSelect('input_payment', payments);
    } catch (e) { console.error('欄位載入失敗', e); }
}

function updateSelect(id, list) {
    const el = document.getElementById(id);
    el.innerHTML = list.map(item => `<option value="${item}">${item}</option>`).join('');
}

// 寫入試算表
document.getElementById('record_form').onsubmit = async (e) => {
    e.preventDefault();
    const data = [
        Date.now().toString(),
        document.getElementById('input_date').value,
        document.getElementById('input_type').value,
        document.getElementById('input_category').value,
        document.getElementById('input_amount').value,
        document.getElementById('input_desc').value,
        document.getElementById('input_payment').value
    ];

    try {
        await gapi.client.sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ID,
            range: '記帳紀錄!A:G',
            valueInputOption: 'USER_ENTERED',
            resource: { values: [data] },
        });
        alert('儲存成功！🍬');
        document.getElementById('record_form').reset();
        document.getElementById('input_date').valueAsDate = new Date();
        await loadReports();
    } catch (err) { console.error('寫入失敗', err); }
};

// 報表統計與圓餅圖
async function loadReports() {
    const filterYm = document.getElementById('month_filter').value;
    try {
        const response = await gapi.client.sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: '記帳紀錄!A2:G',
        });
        const rows = response.result.values || [];
        let income = 0, expense = 0;
        const catMap = {};

        rows.forEach(row => {
            const [id, date, type, cat, amt] = row;
            if (date && date.includes(filterYm)) {
                const val = parseFloat(String(amt).replace(/,/g, '')) || 0;
                if (type === '收入') income += val;
                else if (type === '支出') {
                    expense += val;
                    catMap[cat] = (catMap[cat] || 0) + val;
                }
            }
        });

        document.getElementById('total_income').innerText = `$${income.toLocaleString()}`;
        document.getElementById('total_expense').innerText = `$${expense.toLocaleString()}`;
        
        renderList(catMap, expense);
        renderChart(catMap);
    } catch (e) { console.error(e); }
}

function renderList(catMap, total) {
    const area = document.getElementById('category_report');
    if (total === 0) {
        area.innerHTML = '<p style="text-align:center; color:#AAA; margin-top:20px;">本月無支出數據</p>';
        return;
    }
    area.innerHTML = Object.entries(catMap)
        .sort((a,b) => b[1]-a[1])
        .map(([cat, val]) => `
            <div class="report-row">
                <span>${cat}</span>
                <span>$${val.toLocaleString()} (${((val/total)*100).toFixed(1)}%)</span>
            </div>
        `).join('');
}

function renderChart(catMap) {
    const ctx = document.getElementById('categoryChart').getContext('2d');
    if (myChart) myChart.destroy();
    
    const labels = Object.keys(catMap);
    if (labels.length === 0) return;

    myChart = new Chart(ctx, {
        type: 'doughnut', // 環形圖更現代感
        data: {
            labels: labels,
            datasets: [{
                data: Object.values(catMap),
                backgroundColor: ['#FF9500', '#333333', '#999999', '#555555', '#FFB347'],
                borderWidth: 0
            }]
        },
        options: {
            cutout: '70%',
            plugins: { legend: { display: false } }
        }
    });
}