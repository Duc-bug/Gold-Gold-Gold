import { calculateTrend, calculateVolatility } from './forecast'

/**
 * Bộ phân tích kỹ thuật chạy 100% local trên trình duyệt (không cần API key).
 * Tính SMA5, SMA10, RSI(14), Hỗ trợ/Kháng cự, Spread %, Gold/Silver Ratio và dự báo 3 phiên.
 */
export function runLocalTechnicalAnalysis({ livePrices = [], selectedInstrument, historyData = [] }) {
    const sells = historyData
        .map((d) => Number(d.sell_price) || 0)
        .filter((v) => v > 0)

    const currentItem = livePrices.find((p) => p.code === selectedInstrument?.code)
    const currentBuy = Number(currentItem?.buy_price) || (historyData.length ? Number(historyData[historyData.length - 1].buy_price) : 0)
    const currentSell = Number(currentItem?.sell_price) || (sells.length ? sells[sells.length - 1] : 0)
    const spread = Math.max(0, currentSell - currentBuy)
    const spreadPct = currentSell > 0 ? (spread / currentSell) * 100 : 0

    // SMA5 & SMA10
    const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0)
    const sma5 = sells.length >= 5 ? avg(sells.slice(-5)) : avg(sells)
    const sma10 = sells.length >= 10 ? avg(sells.slice(-10)) : avg(sells)

    // RSI theo công thức Wilder smoothing (tối đa 14 phiên)
    let rsi = null
    let rsiPeriod = null
    if (sells.length >= 4) {
        const period = Math.min(14, sells.length - 1)
        rsiPeriod = period

        // Trung bình khởi tạo cho `period` biến động đầu tiên
        let avgGain = 0
        let avgLoss = 0
        for (let i = 0; i < period; i++) {
            const diff = sells[i + 1] - sells[i]
            if (diff > 0) avgGain += diff
            else avgLoss += Math.abs(diff)
        }
        avgGain /= period
        avgLoss /= period

        // Wilder smoothing cho các phiên tiếp theo
        for (let i = period; i < sells.length - 1; i++) {
            const diff = sells[i + 1] - sells[i]
            const gain = diff > 0 ? diff : 0
            const loss = diff < 0 ? Math.abs(diff) : 0
            avgGain = (avgGain * (period - 1) + gain) / period
            avgLoss = (avgLoss * (period - 1) + loss) / period
        }

        if (avgLoss === 0) {
            rsi = avgGain === 0 ? 50 : 100
        } else {
            const rs = avgGain / avgLoss
            rsi = 100 - 100 / (1 + rs)
        }
    }

    // Hỗ trợ / Kháng cự trong khung lịch sử
    const support = sells.length ? Math.min(...sells) : currentSell
    const resistance = sells.length ? Math.max(...sells) : currentSell
    const volatility = historyData.length >= 2 ? calculateVolatility(historyData, 'sell_price') : 0
    const volatilityPct = currentSell > 0 ? (volatility / currentSell) * 100 : 0

    // Dự báo 3 mốc bằng Linear Regression + MA
    const forecastPoints = historyData.length >= 3 ? calculateTrend(historyData, 'sell_price') : []
    const forecastTarget = forecastPoints.length ? forecastPoints[forecastPoints.length - 1].sell_price : null
    const forecastDeltaPct =
        forecastTarget && currentSell > 0 ? ((forecastTarget - currentSell) / currentSell) * 100 : 0

    // Tỷ lệ Vàng / Bạc thế giới (Gold/Silver Ratio)
    const xau = livePrices.find((p) => p.code === 'XAUUSD')
    const xag = livePrices.find((p) => p.code === 'XAGUSD')
    const goldSilverRatio = xau && xag && xag.buy_price > 0 ? xau.buy_price / xag.buy_price : null

    // Chấm điểm tín hiệu kỹ thuật tổng hợp
    let score = 0
    if (sells.length >= 6) {
        if (sma5 > sma10 * 1.001) score += 1
        else if (sma5 < sma10 * 0.999) score -= 1
    }

    if (rsi !== null) {
        if (rsi <= 30) score += 1
        else if (rsi >= 70) score -= 1
    }

    if (forecastDeltaPct > 0.3) score += 1
    else if (forecastDeltaPct < -0.3) score -= 1

    let signal = 'Trung lập'
    let signalTone = 'neutral'
    if (score >= 2) {
        signal = 'Xu hướng tăng'
        signalTone = 'up'
    } else if (score <= -2) {
        signal = 'Áp lực điều chỉnh'
        signalTone = 'down'
    }

    // Nhận định tóm tắt bằng tiếng Việt (nhất quán với ngưỡng chấm điểm)
    const insights = []
    if (sells.length >= 6) {
        if (sma5 > sma10 * 1.001) {
            insights.push('Đường trung bình ngắn hạn (SMA5) đang nằm trên SMA10, cho thấy động lượng giá đang giữ nhịp tích cực.')
        } else if (sma5 < sma10 * 0.999) {
            insights.push('SMA5 nằm dưới SMA10, lực tăng đang chững lại và có dấu hiệu điều chỉnh ngắn hạn.')
        } else {
            insights.push('SMA5 và SMA10 đi ngang sát nhau, thị trường đang trong pha tích lũy hẹp.')
        }
    } else {
        insights.push('Dữ liệu lịch sử ngắn hạn đang được tích lũy thêm để tính đầy đủ SMA/RSI.')
    }

    if (rsi !== null) {
        const rsiLabel = `RSI(${rsiPeriod})`
        if (rsi >= 70) {
            insights.push(`Chỉ báo ${rsiLabel} đạt ${rsi.toFixed(1)} (vùng quá mua), cần thận trọng rủi ro chốt lời ngắn hạn.`)
        } else if (rsi <= 30) {
            insights.push(`Chỉ báo ${rsiLabel} ở mức ${rsi.toFixed(1)} (vùng quá bán), có khả năng xuất hiện nhịp hồi kỹ thuật.`)
        } else {
            insights.push(`Chỉ báo ${rsiLabel} ở mức ${rsi.toFixed(1)} (vùng cân bằng), chưa có tín hiệu quá mua hay quá bán.`)
        }
    }

    if (spreadPct >= 2.5) {
        insights.push(`Chênh lệch mua - bán đang khá rộng (${spreadPct.toFixed(2)}%), bất lợi cho giao dịch lướt sóng ngắn hạn.`)
    } else if (spreadPct > 0) {
        insights.push(`Chênh lệch mua - bán ở mức ${spreadPct.toFixed(2)}%, tương đối ổn định.`)
    }

    if (goldSilverRatio) {
        if (goldSilverRatio > 80) {
            insights.push(`Tỷ lệ Vàng/Bạc thế giới (XAU/XAG) ở mức ${goldSilverRatio.toFixed(1)}x (cao hơn trung bình lịch sử ~65-75x), bạc đang tương đối rẻ so với vàng.`)
        } else {
            insights.push(`Tỷ lệ Vàng/Bạc thế giới (XAU/XAG) hiện ở mức ${goldSilverRatio.toFixed(1)}x.`)
        }
    }

    return {
        signal,
        signalTone,
        sma5,
        sma10,
        rsi,
        rsiPeriod,
        support,
        resistance,
        spread,
        spreadPct,
        volatilityPct,
        forecastTarget,
        forecastDeltaPct,
        goldSilverRatio,
        insights
    }
}
