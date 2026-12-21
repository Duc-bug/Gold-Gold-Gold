import { GoogleGenAI } from '@google/genai'

const SYSTEM_PROMPT =
    'Bạn là chuyên viên phân tích thị trường vàng và bạc. Trả lời bằng tiếng Việt ngắn gọn, trực diện, có căn cứ từ số liệu được cung cấp, không bịa số.'

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        return await fetch(url, { ...options, signal: controller.signal })
    } finally {
        clearTimeout(timer)
    }
}

function buildForecastPrompt({ livePrices, selectedInstrument, historyData, tech }) {
    const currency = selectedInstrument?.currency || 'VND'
    const marketSummary = livePrices
        .map((p) => `- ${p.brand} (${p.code}): Mua ${p.buy_price} / Bán ${p.sell_price} ${p.currency}`)
        .join('\n')

    const recentHistory = historyData
        .slice(-10)
        .map((h) => `${h.dateLabel || h.updated_at}: Mua ${h.buy_price}, Bán ${h.sell_price} ${h.currency}`)
        .join('\n')

    return `Dựa trên dữ liệu thị trường thực tế sau, hãy đưa ra dự đoán ngắn hạn cho ${selectedInstrument?.brand || 'SJC 9999'} (${currency}):

Bảng giá hiện tại:
${marketSummary || 'Chưa có'}

Lịch sử gần nhất:
${recentHistory || 'Chưa có'}

Chỉ báo kỹ thuật:
- Tín hiệu tổng hợp: ${tech.signal}
- RSI(14): ${tech.rsi !== null ? tech.rsi.toFixed(1) : 'N/A'}
- SMA5: ${tech.sma5 || 'N/A'} | SMA10: ${tech.sma10 || 'N/A'}
- Hỗ trợ / Kháng cự: ${tech.support || 'N/A'} / ${tech.resistance || 'N/A'}
- Spread: ${tech.spreadPct.toFixed(2)}%
- Dự báo định lượng 3 phiên: ${tech.forecastTarget || 'N/A'} (${tech.forecastDeltaPct >= 0 ? '+' : ''}${tech.forecastDeltaPct.toFixed(2)}%)
- Tỷ lệ Vàng/Bạc (XAU/XAG): ${tech.goldSilverRatio ? tech.goldSilverRatio.toFixed(1) : 'N/A'}

Trình bày ngắn gọn đúng 3 mục:
1. **Xu hướng hiện tại** (1–2 câu nêu rõ lực mua/bán và spread).
2. **Dự đoán 3–7 ngày tới** (kịch bản chính: tăng / đi ngang / điều chỉnh, vùng giá kỳ vọng).
3. **Lưu ý rủi ro** (1 câu ngắn, nhấn mạnh chỉ mang tính tham khảo).`
}

async function tryGemini(apiKey, prompt) {
    const client = new GoogleGenAI({ apiKey })
    const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
    let lastErr = null

    for (const model of models) {
        try {
            const interaction = await client.interactions.create({
                model,
                input: prompt,
                system_instruction: SYSTEM_PROMPT,
                store: false
            })
            if (interaction?.output_text) {
                return { text: interaction.output_text, provider: `Gemini (${model})` }
            }
        } catch (err) {
            lastErr = err
        }
    }
    throw lastErr || new Error('Gemini không phản hồi')
}

async function tryGroq(apiKey, prompt) {
    const models = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']
    let lastErr = null

    for (const model of models) {
        try {
            const res = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model,
                    temperature: 0.3,
                    max_tokens: 550,
                    messages: [
                        { role: 'system', content: SYSTEM_PROMPT },
                        { role: 'user', content: prompt }
                    ]
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json?.error?.message || `Groq HTTP ${res.status}`)
            const text = json?.choices?.[0]?.message?.content
            if (text) return { text, provider: `Groq (${model})` }
        } catch (err) {
            lastErr = err
        }
    }
    throw lastErr || new Error('Groq không phản hồi')
}

async function tryOpenRouter(apiKey, prompt) {
    const models = [
        'meta-llama/llama-3.3-70b-instruct:free',
        'google/gemma-3-27b-it:free'
    ]
    let lastErr = null

    for (const model of models) {
        try {
            const res = await fetchWithTimeout('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${apiKey}`,
                    'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://goldsa.app',
                    'X-Title': 'GoldSA'
                },
                body: JSON.stringify({
                    model,
                    temperature: 0.3,
                    max_tokens: 550,
                    messages: [
                        { role: 'system', content: SYSTEM_PROMPT },
                        { role: 'user', content: prompt }
                    ]
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json?.error?.message || `OpenRouter HTTP ${res.status}`)
            const text = json?.choices?.[0]?.message?.content
            if (text) return { text, provider: `OpenRouter (${model.split('/')[1]})` }
        } catch (err) {
            lastErr = err
        }
    }
    throw lastErr || new Error('OpenRouter không phản hồi')
}

async function tryPollinations(prompt) {
    const res = await fetchWithTimeout('https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: 'openai-fast',
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: prompt }
            ]
        })
    }, 12000)

    if (!res.ok) {
        throw new Error(`Pollinations HTTP ${res.status}`)
    }
    const json = await res.json()
    const text = json?.choices?.[0]?.message?.content
    if (!text) throw new Error('Pollinations không trả nội dung')
    return { text, provider: 'Pollinations AI (Miễn phí không cần key)' }
}

function buildQuantitativeFallback({ selectedInstrument, tech }) {
    const name = selectedInstrument?.brand || 'SJC 9999'
    const currency = selectedInstrument?.currency || 'VND'
    const fmt = (v) => {
        if (!v) return '—'
        return currency === 'VND'
            ? `${Math.round(v).toLocaleString('vi-VN')} ₫`
            : `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: v < 100 ? 3 : 2 })}`
    }

    const directionText =
        tech.forecastDeltaPct > 0.25
            ? `nghiêng về **tăng nhẹ** (+${tech.forecastDeltaPct.toFixed(2)}%)`
            : tech.forecastDeltaPct < -0.25
                ? `nghiêng về **điều chỉnh giảm** (${tech.forecastDeltaPct.toFixed(2)}%)`
                : `**đi ngang tích lũy** (${tech.forecastDeltaPct >= 0 ? '+' : ''}${tech.forecastDeltaPct.toFixed(2)}%)`

    const text = `1. **Xu hướng hiện tại:** ${name} đang ở trạng thái **${tech.signal}**${tech.rsi !== null ? ` với RSI(14) = ${tech.rsi.toFixed(1)}` : ''}. Chênh lệch mua - bán (spread) ở mức **${tech.spreadPct.toFixed(2)}%**.
2. **Dự đoán 3–7 ngày tới:** Mô hình hồi quy kết hợp đường trung bình (SMA5/SMA10) cho kịch bản ${directionText}, vùng giá mục tiêu quanh **${fmt(tech.forecastTarget)}** (hỗ trợ ${fmt(tech.support)} — kháng cự ${fmt(tech.resistance)}).
3. **Lưu ý rủi ro:** ${tech.insights[0] || 'Theo dõi thêm biến động giá thế giới.'} *Dự đoán chỉ mang tính tham khảo kỹ thuật, không phải lời khuyên đầu tư.*`

    return { text, provider: 'Mô hình định lượng tự động (Dự phòng)' }
}

/**
 * Tự động chạy chuỗi fallback:
 * Gemini Free -> Groq Free -> OpenRouter Free -> Pollinations (No-key) -> Định lượng tự động
 */
export async function runAutoForecast({ livePrices, selectedInstrument, historyData, tech, keys = {} }) {
    const prompt = buildForecastPrompt({ livePrices, selectedInstrument, historyData, tech })
    const attempts = []

    const geminiKey = (keys.gemini || import.meta.env.VITE_GEMINI_API_KEY || '').trim()
    const groqKey = (keys.groq || import.meta.env.VITE_GROQ_API_KEY || '').trim()
    const openRouterKey = (keys.openrouter || import.meta.env.VITE_OPENROUTER_API_KEY || '').trim()

    if (geminiKey) {
        try {
            const result = await tryGemini(geminiKey, prompt)
            return { ...result, attempts }
        } catch (err) {
            attempts.push(`Gemini: ${err.message}`)
        }
    }

    if (groqKey) {
        try {
            const result = await tryGroq(groqKey, prompt)
            return { ...result, attempts }
        } catch (err) {
            attempts.push(`Groq: ${err.message}`)
        }
    }

    if (openRouterKey) {
        try {
            const result = await tryOpenRouter(openRouterKey, prompt)
            return { ...result, attempts }
        } catch (err) {
            attempts.push(`OpenRouter: ${err.message}`)
        }
    }

    // Luôn thử Pollinations miễn phí không cần key
    try {
        const result = await tryPollinations(prompt)
        return { ...result, attempts }
    } catch (err) {
        attempts.push(`Pollinations: ${err.message}`)
    }

    // Fallback cuối cùng: luôn có kết quả ngay lập tức
    const fallback = buildQuantitativeFallback({ selectedInstrument, tech })
    return { ...fallback, attempts }
}
