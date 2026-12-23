const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '')
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim()

if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error(`Missing env: SUPABASE_URL=${SUPABASE_URL ? 'OK' : 'EMPTY'}, SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_KEY ? 'OK' : 'EMPTY'}`)
    process.exit(1)
}

const INSTRUMENTS = [
    { code: 'SJL1L10', brand: 'SJC 9999', metal_type: 'gold', region: 'vietnam', currency: 'VND' },
    { code: 'SJ9999', brand: 'SJC Nhẫn 9999', metal_type: 'gold', region: 'vietnam', currency: 'VND' },
    { code: 'DOHNL', brand: 'DOJI Hà Nội', metal_type: 'gold', region: 'vietnam', currency: 'VND' },
    { code: 'DOHCML', brand: 'DOJI TP.HCM', metal_type: 'gold', region: 'vietnam', currency: 'VND' },
    { code: 'PQHNVM', brand: 'PNJ Hà Nội', metal_type: 'gold', region: 'vietnam', currency: 'VND' },
    { code: 'PQHN24NTT', brand: 'PNJ 24K', metal_type: 'gold', region: 'vietnam', currency: 'VND' },
    { code: 'BTSJC', brand: 'Bảo Tín SJC', metal_type: 'gold', region: 'vietnam', currency: 'VND' },
    { code: 'BT9999NTT', brand: 'Bảo Tín Nhẫn 9999', metal_type: 'gold', region: 'vietnam', currency: 'VND' }
]

async function insertWithSchemaFallback(initialRows) {
    let rows = initialRows

    for (let attempt = 0; attempt < 8; attempt++) {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/gold_prices`, {
            method: 'POST',
            headers: {
                apikey: SUPABASE_KEY,
                Authorization: `Bearer ${SUPABASE_KEY}`,
                'Content-Type': 'application/json',
                Prefer: 'return=minimal'
            },
            body: JSON.stringify(rows)
        })

        if (res.ok) {
            return rows.length
        }

        const errText = await res.text()
        // Nếu Supabase báo PGRST204 (thiếu cột nào đó), tự bỏ cột đó rồi thử lại
        const missingColMatch = errText.match(/Could not find the '([^']+)' column/i)
        if (res.status === 400 && missingColMatch) {
            const missingCol = missingColMatch[1]
            console.warn(`Column '${missingCol}' not in Supabase table — omitting and retrying...`)
            rows = rows.map((row) => {
                const copy = { ...row }
                delete copy[missingCol]
                return copy
            })
            continue
        }

        throw new Error(`Supabase REST HTTP ${res.status}: ${errText}`)
    }

    throw new Error('Exceeded schema fallback retries')
}

async function main() {
    const nowIso = new Date().toISOString()
    const rows = []

    const [vnRes, xauRes, xagRes] = await Promise.allSettled([
        fetch('https://www.vang.today/api/prices').then((r) => r.json()),
        fetch('https://api.gold-api.com/price/XAU').then((r) => r.json()),
        fetch('https://api.gold-api.com/price/XAG').then((r) => r.json())
    ])

    if (vnRes.status === 'fulfilled' && vnRes.value?.prices) {
        for (const inst of INSTRUMENTS) {
            const p = vnRes.value.prices[inst.code]
            if (!p) continue
            rows.push({
                brand: inst.brand,
                buy_price: Number(p.buy) || 0,
                sell_price: Number(p.sell) || 0,
                metal_type: inst.metal_type,
                region: inst.region,
                currency: p.currency || inst.currency,
                updated_at: nowIso
            })
        }
    }

    if (xauRes.status === 'fulfilled' && Number(xauRes.value?.price) > 0) {
        const spot = Number(xauRes.value.price)
        rows.push({
            brand: 'Vàng Thế Giới (XAU/USD)',
            buy_price: Number(spot.toFixed(2)),
            sell_price: Number((spot + 0.6).toFixed(2)),
            metal_type: 'gold',
            region: 'global',
            currency: 'USD',
            updated_at: xauRes.value.updatedAt || nowIso
        })
    }

    if (xagRes.status === 'fulfilled' && Number(xagRes.value?.price) > 0) {
        const spot = Number(xagRes.value.price)
        rows.push({
            brand: 'Bạc Thế Giới (XAG/USD)',
            buy_price: Number(spot.toFixed(3)),
            sell_price: Number((spot + 0.05).toFixed(3)),
            metal_type: 'silver',
            region: 'global',
            currency: 'USD',
            updated_at: xagRes.value.updatedAt || nowIso
        })
    }

    if (rows.length === 0) {
        throw new Error('No market prices fetched from upstream APIs')
    }

    const count = await insertWithSchemaFallback(rows)
    console.log(`Synced ${count} gold & silver price records to Supabase at ${nowIso}`)
}

main().catch((err) => {
    console.error('Sync failed:', err.message)
    process.exit(1)
})
