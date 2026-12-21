// Nguồn API giá vàng & bạc miễn phí, không cần API key, không hết hạn:
// - Vàng VN + lịch sử 1-30 ngày + XAU/USD: https://www.vang.today/api/prices
// - Vàng & Bạc thế giới (real-time): https://api.gold-api.com/price/{XAU|XAG}

export const MARKET_INSTRUMENTS = [
    { code: 'SJL1L10', brand: 'SJC 9999', shortName: 'SJC', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'SJ9999', brand: 'SJC Nhẫn 9999', shortName: 'SJC Nhẫn', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'DOHNL', brand: 'DOJI Hà Nội', shortName: 'DOJI', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'DOHCML', brand: 'DOJI TP.HCM', shortName: 'DOJI HCM', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'PQHNVM', brand: 'PNJ Hà Nội', shortName: 'PNJ', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'PQHN24NTT', brand: 'PNJ 24K', shortName: 'PNJ 24K', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'BTSJC', brand: 'Bảo Tín SJC', shortName: 'BTMC SJC', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'BT9999NTT', brand: 'Bảo Tín Nhẫn 9999', shortName: 'BTMC 9999', metal_type: 'gold', region: 'vietnam', currency: 'VND', hasVangTodayHistory: true },
    { code: 'XAUUSD', brand: 'Vàng Thế Giới (XAU/USD)', shortName: 'XAU/USD', metal_type: 'gold', region: 'global', currency: 'USD', hasVangTodayHistory: true },
    { code: 'XAGUSD', brand: 'Bạc Thế Giới (XAG/USD)', shortName: 'XAG/USD', metal_type: 'silver', region: 'global', currency: 'USD', hasVangTodayHistory: false }
]

export const INSTRUMENT_MAP = Object.fromEntries(
    MARKET_INSTRUMENTS.map((item) => [item.code, item])
)

const VANG_TODAY_BASE = 'https://www.vang.today/api/prices'
const GOLD_API_BASE = 'https://api.gold-api.com/price'
const FX_API_URL = 'https://open.er-api.com/v6/latest/USD'
export const DEFAULT_USD_VND = 25450

export async function fetchUsdVndRate() {
    try {
        const data = await fetchJsonWithTimeout(FX_API_URL, 6000)
        const rate = Number(data?.rates?.VND)
        if (rate > 15000 && rate < 40000) return rate
    } catch {
        // Fallback rate
    }
    return DEFAULT_USD_VND
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        const res = await fetch(url, { signal: controller.signal })
        if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`)
        return await res.json()
    } finally {
        clearTimeout(timer)
    }
}

/**
 * Lấy giá live của toàn bộ vàng VN + vàng/bạc thế giới
 * @returns {Promise<Array>}
 */
export async function fetchLiveMarketPrices() {
    const nowIso = new Date().toISOString()
    const results = []

    const [vnRes, xauRes, xagRes] = await Promise.allSettled([
        fetchJsonWithTimeout(VANG_TODAY_BASE),
        fetchJsonWithTimeout(`${GOLD_API_BASE}/XAU`),
        fetchJsonWithTimeout(`${GOLD_API_BASE}/XAG`)
    ])

    // 1. Vàng Việt Nam từ vang.today
    if (vnRes.status === 'fulfilled' && vnRes.value?.prices) {
        const prices = vnRes.value.prices
        for (const inst of MARKET_INSTRUMENTS) {
            if (inst.region !== 'vietnam') continue
            const raw = prices[inst.code]
            if (!raw) continue
            results.push({
                code: inst.code,
                brand: inst.brand,
                buy_price: Number(raw.buy) || 0,
                sell_price: Number(raw.sell) || 0,
                change_buy: Number(raw.change_buy) || 0,
                change_sell: Number(raw.change_sell) || 0,
                metal_type: inst.metal_type,
                region: inst.region,
                currency: raw.currency || inst.currency,
                updated_at: nowIso
            })
        }
    }

    // 2. Vàng thế giới (XAU/USD): ưu tiên gold-api.com, fallback vang.today
    const xauInst = INSTRUMENT_MAP.XAUUSD
    const vnXau = vnRes.status === 'fulfilled' ? vnRes.value?.prices?.XAUUSD : null
    if (xauRes.status === 'fulfilled' && Number(xauRes.value?.price) > 0) {
        const spot = Number(xauRes.value.price)
        results.push({
            code: xauInst.code,
            brand: xauInst.brand,
            buy_price: Number(spot.toFixed(2)),
            sell_price: Number((spot + 0.6).toFixed(2)),
            change_buy: Number(vnXau?.change_buy) || 0,
            change_sell: Number(vnXau?.change_sell) || 0,
            metal_type: 'gold',
            region: 'global',
            currency: 'USD',
            updated_at: xauRes.value.updatedAt || nowIso
        })
    } else if (vnXau) {
        results.push({
            code: xauInst.code,
            brand: xauInst.brand,
            buy_price: Number(vnXau.buy) || 0,
            sell_price: Number(vnXau.sell) || 0,
            change_buy: Number(vnXau.change_buy) || 0,
            change_sell: Number(vnXau.change_sell) || 0,
            metal_type: 'gold',
            region: 'global',
            currency: 'USD',
            updated_at: nowIso
        })
    }

    // 3. Bạc thế giới (XAG/USD) từ gold-api.com
    if (xagRes.status === 'fulfilled' && Number(xagRes.value?.price) > 0) {
        const xagInst = INSTRUMENT_MAP.XAGUSD
        const spot = Number(xagRes.value.price)
        results.push({
            code: xagInst.code,
            brand: xagInst.brand,
            buy_price: Number(spot.toFixed(3)),
            sell_price: Number((spot + 0.05).toFixed(3)),
            change_buy: 0,
            change_sell: 0,
            metal_type: 'silver',
            region: 'global',
            currency: 'USD',
            updated_at: xagRes.value.updatedAt || nowIso
        })
    }

    if (results.length === 0) {
        throw new Error('Không thể kết nối tới nguồn giá vàng/bạc. Vui lòng kiểm tra mạng.')
    }

    return results
}

/**
 * Lấy lịch sử giá 1-30 ngày cho 1 mã cụ thể từ vang.today
 * Trả về mảng đã sắp xếp tăng dần theo thời gian (cũ -> mới)
 */
export async function fetchInstrumentHistory(code, days = 14) {
    const inst = INSTRUMENT_MAP[code]
    if (!inst || !inst.hasVangTodayHistory) {
        return []
    }

    const safeDays = Math.min(30, Math.max(1, Number(days) || 14))
    const payload = await fetchJsonWithTimeout(`${VANG_TODAY_BASE}?type=${encodeURIComponent(code)}&days=${safeDays}`)

    if (!payload?.success || !Array.isArray(payload.history)) {
        return []
    }

    return payload.history
        .map((entry) => {
            const p = entry.prices?.[code]
            if (!p) return null
            return {
                code,
                brand: inst.brand,
                buy_price: Number(p.buy) || 0,
                sell_price: Number(p.sell) || 0,
                change_buy: Number(p.day_change_buy) || 0,
                change_sell: Number(p.day_change_sell) || 0,
                metal_type: inst.metal_type,
                region: inst.region,
                currency: inst.currency,
                dateLabel: entry.date,
                updated_at: entry.date ? `${entry.date}T12:00:00.000Z` : new Date().toISOString()
            }
        })
        .filter((item) => item && (item.buy_price > 0 || item.sell_price > 0))
        .sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at))
}
