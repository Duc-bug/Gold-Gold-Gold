async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        return await fetch(url, { ...options, signal: controller.signal })
    } finally {
        clearTimeout(timer)
    }
}

function buildQuantitativeFallback({ selectedInstrument, tech = {} }) {
    const name = selectedInstrument?.brand || 'SJC 9999'
    const currency = selectedInstrument?.currency || 'VND'
    const fmt = (v) => {
        if (!v) return '—'
        return currency === 'VND'
            ? `${Math.round(v).toLocaleString('vi-VN')}₫`
            : `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: v < 100 ? 3 : 2 })}`
    }

    const forecastDeltaPct = Number.isFinite(Number(tech.forecastDeltaPct)) ? Number(tech.forecastDeltaPct) : 0
    const spreadPct = Number.isFinite(Number(tech.spreadPct)) ? Number(tech.spreadPct) : 0
    const rsi = tech.rsi !== null && Number.isFinite(Number(tech.rsi)) ? Number(tech.rsi) : null
    const rsiPeriod = tech.rsiPeriod || 14

    const directionText =
        forecastDeltaPct > 0.25
            ? `nghiêng về **tăng nhẹ** (+${forecastDeltaPct.toFixed(2)}%)`
            : forecastDeltaPct < -0.25
                ? `nghiêng về **điều chỉnh giảm** (${forecastDeltaPct.toFixed(2)}%)`
                : `**đi ngang tích lũy** (${forecastDeltaPct >= 0 ? '+' : ''}${forecastDeltaPct.toFixed(2)}%)`

    const rsiNote =
        rsi !== null
            ? rsi <= 35
                ? `RSI(${rsiPeriod}) = ${rsi.toFixed(1)} đang gần vùng quá bán, mở ra khả năng hồi kỹ thuật.`
                : rsi >= 70
                    ? `RSI(${rsiPeriod}) = ${rsi.toFixed(1)} đang ở vùng quá mua, cần đề phòng chốt lời.`
                    : `RSI(${rsiPeriod}) = ${rsi.toFixed(1)} ở vùng trung tính.`
            : ''

    const text = `- **Xu hướng hiện tại:** ${name} đang ở trạng thái **${tech.signal || 'Trung tính'}**. ${rsiNote} Chênh lệch mua - bán ở mức **${spreadPct.toFixed(2)}%**.
- **Dự đoán 3–7 ngày tới:** Mô hình hồi quy dự kiến giá ${directionText}, mục tiêu quanh **${fmt(tech.forecastTarget)}** trong biên độ hỗ trợ **${fmt(tech.support)}** – kháng cự **${fmt(tech.resistance)}**.
- **Rủi ro cần lưu ý:** ${spreadPct >= 2.5 ? 'Biên độ mua - bán đang rộng, không thuận lợi cho giao dịch lướt sóng ngắn hạn.' : 'Theo dõi sát biến động giá vàng/bạc thế giới (XAU/XAG).'} *Số liệu chỉ mang tính tham khảo.*`

    return { text, provider: 'Phân tích định lượng tự động' }
}

/**
 * Gọi Vercel Serverless Function (/api/forecast) để chạy chuỗi AI phía server
 * (Gemini -> OpenRouter -> Mistral), không lộ API key ra client bundle.
 * Nếu endpoint lỗi hoặc đang chạy Vite dev cục bộ, fallback về phân tích định lượng.
 */
export async function runAutoForecast({ livePrices, selectedInstrument, historyData, tech }) {
    try {
        const res = await fetchWithTimeout(
            '/api/forecast',
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    livePrices,
                    selectedInstrument,
                    historyData,
                    tech
                })
            },
            20000
        )

        if (res.ok) {
            const data = await res.json()
            if (typeof data?.text === 'string' && data.text.trim()) {
                return {
                    text: data.text.trim(),
                    provider: data.provider || 'AI Forecast'
                }
            }
        }
    } catch (err) {
        console.warn('AI forecast proxy fallback:', err.message)
    }

    return buildQuantitativeFallback({ selectedInstrument, tech })
}
