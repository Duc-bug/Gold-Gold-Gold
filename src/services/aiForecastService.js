import { GoogleGenAI } from '@google/genai'

const SYSTEM_PROMPT =
    'Bạn là chuyên viên phân tích thị trường vàng và bạc. Trả lời bằng tiếng Việt ngắn gọn, rõ ràng, dựa đúng trên số liệu thực tế được cung cấp, không bịa số.'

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

    return `Phân tích và dự đoán ngắn hạn cho ${selectedInstrument?.brand || 'SJC 9999'} (${currency}) dựa trên dữ liệu thực tế:

Bảng giá hiện tại:
${marketSummary || 'Chưa có'}

Lịch sử gần nhất:
${recentHistory || 'Chưa có'}

Chỉ báo kỹ thuật:
- Tín hiệu: ${tech.signal}
- RSI(14): ${tech.rsi !== null ? tech.rsi.toFixed(1) : 'N/A'}
- SMA5: ${tech.sma5 || 'N/A'} | SMA10: ${tech.sma10 || 'N/A'}
- Hỗ trợ / Kháng cự: ${tech.support || 'N/A'} / ${tech.resistance || 'N/A'}
- Spread: ${tech.spreadPct.toFixed(2)}%
- Mục tiêu hồi quy 3 phiên: ${tech.forecastTarget || 'N/A'} (${tech.forecastDeltaPct >= 0 ? '+' : ''}${tech.forecastDeltaPct.toFixed(2)}%)
- Tỷ lệ Vàng/Bạc (XAU/XAG): ${tech.goldSilverRatio ? tech.goldSilverRatio.toFixed(1) : 'N/A'}

Trả lời ngắn gọn đúng 3 ý gạch đầu dòng:
- **Xu hướng hiện tại:** (1–2 câu về giá, lực mua/bán, spread).
- **Dự đoán 3–7 ngày tới:** (kịch bản tăng / đi ngang / điều chỉnh và vùng giá kỳ vọng).
- **Rủi ro cần lưu ý:** (1 câu ngắn gọn, mang tính tham khảo).`
}

async function tryGemini(apiKey, prompt) {
    const client = new GoogleGenAI({ apiKey })
    const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']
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

async function tryCerebras(apiKey, prompt) {
    const models = ['llama-3.3-70b', 'llama3.1-8b']
    let lastErr = null

    for (const model of models) {
        try {
            const res = await fetchWithTimeout('https://api.cerebras.ai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model,
                    temperature: 0.3,
                    max_tokens: 500,
                    messages: [
                        { role: 'system', content: SYSTEM_PROMPT },
                        { role: 'user', content: prompt }
                    ]
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json?.error?.message || `Cerebras HTTP ${res.status}`)
            const text = json?.choices?.[0]?.message?.content
            if (text) return { text, provider: `Cerebras (${model})` }
        } catch (err) {
            lastErr = err
        }
    }
    throw lastErr || new Error('Cerebras không phản hồi')
}

async function tryOpenRouter(apiKey, prompt) {
    const res = await fetchWithTimeout('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://goldsa.app',
            'X-Title': 'GoldSA'
        },
        body: JSON.stringify({
            model: 'openrouter/free',
            temperature: 0.3,
            max_tokens: 900,
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: prompt }
            ]
        })
    }, 20000)
    const json = await res.json()
    if (!res.ok) throw new Error(json?.error?.message || `OpenRouter HTTP ${res.status}`)
    const text = json?.choices?.[0]?.message?.content?.trim()
    if (!text) throw new Error('OpenRouter không trả nội dung')
    const modelName = json?.model ? json.model.split('/').pop().replace(':free', '') : 'free'
    return { text, provider: `OpenRouter (${modelName})` }
}

async function tryMistral(apiKey, prompt) {
    const res = await fetchWithTimeout('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            model: 'mistral-small-latest',
            temperature: 0.3,
            max_tokens: 500,
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: prompt }
            ]
        })
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json?.error?.message || `Mistral HTTP ${res.status}`)
    const text = json?.choices?.[0]?.message?.content
    if (!text) throw new Error('Mistral không trả nội dung')
    return { text, provider: 'Mistral Free (mistral-small)' }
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
    }, 10000)

    if (!res.ok) throw new Error(`Pollinations HTTP ${res.status}`)
    const json = await res.json()
    const text = json?.choices?.[0]?.message?.content
    if (!text) throw new Error('Pollinations không trả nội dung')
    return { text, provider: 'Pollinations AI (Miễn phí)' }
}

function buildQuantitativeFallback({ selectedInstrument, tech }) {
    const name = selectedInstrument?.brand || 'SJC 9999'
    const currency = selectedInstrument?.currency || 'VND'
    const fmt = (v) => {
        if (!v) return '—'
        return currency === 'VND'
            ? `${Math.round(v).toLocaleString('vi-VN')}₫`
            : `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: v < 100 ? 3 : 2 })}`
    }

    const directionText =
        tech.forecastDeltaPct > 0.25
            ? `nghiêng về **tăng nhẹ** (+${tech.forecastDeltaPct.toFixed(2)}%)`
            : tech.forecastDeltaPct < -0.25
                ? `nghiêng về **điều chỉnh giảm** (${tech.forecastDeltaPct.toFixed(2)}%)`
                : `**đi ngang tích lũy** (${tech.forecastDeltaPct >= 0 ? '+' : ''}${tech.forecastDeltaPct.toFixed(2)}%)`

    const rsiNote =
        tech.rsi !== null
            ? tech.rsi <= 35
                ? `RSI(14) = ${tech.rsi.toFixed(1)} đang gần vùng quá bán, mở ra khả năng hồi kỹ thuật.`
                : tech.rsi >= 70
                    ? `RSI(14) = ${tech.rsi.toFixed(1)} đang ở vùng quá mua, cần đề phòng chốt lời.`
                    : `RSI(14) = ${tech.rsi.toFixed(1)} ở vùng trung tính.`
            : ''

    const text = `- **Xu hướng hiện tại:** ${name} đang ở trạng thái **${tech.signal}**. ${rsiNote} Chênh lệch mua - bán ở mức **${tech.spreadPct.toFixed(2)}%**.
- **Dự đoán 3–7 ngày tới:** Mô hình hồi quy dự kiến giá ${directionText}, mục tiêu quanh **${fmt(tech.forecastTarget)}** trong biên độ hỗ trợ **${fmt(tech.support)}** – kháng cự **${fmt(tech.resistance)}**.
- **Rủi ro cần lưu ý:** ${tech.spreadPct >= 2.5 ? 'Biên độ mua - bán đang rộng, không thuận lợi cho giao dịch lướt sóng ngắn hạn.' : 'Theo dõi sát biến động giá vàng/bạc thế giới (XAU/XAG).'} *Số liệu chỉ mang tính tham khảo.*`

    return { text, provider: 'Phân tích định lượng tự động' }
}

/**
 * Chuỗi dự đoán tự động có Fallback đa tầng:
 * Gemini Free -> Cerebras Free -> OpenRouter Free -> Mistral Free -> Pollinations (No-key) -> Định lượng tự động
 */
export async function runAutoForecast({ livePrices, selectedInstrument, historyData, tech }) {
    const prompt = buildForecastPrompt({ livePrices, selectedInstrument, historyData, tech })

    const geminiKey = (import.meta.env.VITE_GEMINI_API_KEY || '').trim()
    const cerebrasKey = (import.meta.env.VITE_CEREBRAS_API_KEY || '').trim()
    const openRouterKey = (import.meta.env.VITE_OPENROUTER_API_KEY || '').trim()
    const mistralKey = (import.meta.env.VITE_MISTRAL_API_KEY || '').trim()

    if (geminiKey) {
        try {
            return await tryGemini(geminiKey, prompt)
        } catch (err) {
            console.warn('Gemini fallback:', err.message)
        }
    }

    if (openRouterKey) {
        try {
            return await tryOpenRouter(openRouterKey, prompt)
        } catch (err) {
            console.warn('OpenRouter fallback:', err.message)
        }
    }

    if (cerebrasKey) {
        try {
            return await tryCerebras(cerebrasKey, prompt)
        } catch (err) {
            console.warn('Cerebras fallback:', err.message)
        }
    }

    if (mistralKey) {
        try {
            return await tryMistral(mistralKey, prompt)
        } catch (err) {
            console.warn('Mistral fallback:', err.message)
        }
    }

    try {
        return await tryPollinations(prompt)
    } catch (err) {
        console.warn('Pollinations fallback:', err.message)
    }

    return buildQuantitativeFallback({ selectedInstrument, tech })
}
