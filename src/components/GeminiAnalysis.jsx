import React, { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { GoogleGenAI } from '@google/genai'
import toast from 'react-hot-toast'

const STORAGE_KEY = 'goldsa_gemini_api_key'
const DEFAULT_MODEL = 'gemini-4-hydrogen'

const GeminiAnalysis = ({ livePrices = [], selectedInstrument, historyData = [] }) => {
    const envKey = import.meta.env.VITE_GEMINI_API_KEY || ''
    const [apiKey, setApiKey] = useState(() => localStorage.getItem(STORAGE_KEY) || envKey)
    const [showKeyInput, setShowKeyInput] = useState(false)
    const [analysis, setAnalysis] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    const handleSaveKey = () => {
        const trimmed = apiKey.trim()
        if (!trimmed) {
            localStorage.removeItem(STORAGE_KEY)
            toast.success('Đã xóa Gemini API Key khỏi trình duyệt')
        } else {
            localStorage.setItem(STORAGE_KEY, trimmed)
            toast.success('Đã lưu Gemini API Key')
        }
        setShowKeyInput(false)
    }

    const handleAnalyze = async () => {
        const keyToUse = (apiKey || envKey).trim()
        if (!keyToUse) {
            setShowKeyInput(true)
            setError('Vui lòng nhập Gemini API Key (lấy miễn phí tại Google AI Studio).')
            return
        }

        setLoading(true)
        setError('')

        try {
            const client = new GoogleGenAI({ apiKey: keyToUse })

            const marketSummary = livePrices
                .map((p) => `- ${p.brand} (${p.metal_type}/${p.region}): Mua ${p.buy_price} / Bán ${p.sell_price} ${p.currency}`)
                .join('\n')

            const recentHistory = historyData
                .slice(-10)
                .map((h) => `${h.dateLabel || h.updated_at}: Mua ${h.buy_price}, Bán ${h.sell_price} ${h.currency}`)
                .join('\n')

            const prompt = `Phân tích nhanh thị trường vàng & bạc hiện tại dựa trên dữ liệu thực tế sau:

### Bảng giá mới nhất:
${marketSummary || 'Chưa có dữ liệu'}

### Lịch sử gần đây của ${selectedInstrument?.brand || 'SJC 9999'} (${selectedInstrument?.currency || 'VND'}):
${recentHistory || 'Chưa có dữ liệu lịch sử'}

Hãy trả lời bằng tiếng Việt ngắn gọn, rõ ràng theo 4 mục:
1. **Xu hướng hiện tại** của ${selectedInstrument?.brand || 'SJC 9999'} và tương quan Vàng (XAU) / Bạc (XAG).
2. **Chênh lệch mua - bán (Spread)** & mức độ rủi ro ngắn hạn.
3. **Kịch bản ngắn hạn (3-7 ngày)** (tăng / đi ngang / điều chỉnh).
4. **Lưu ý tham khảo** (nhấn mạnh đây không phải lời khuyên tài chính).`

            const interaction = await client.interactions.create({
                model: DEFAULT_MODEL,
                input: prompt,
                system_instruction: 'Bạn là chuyên gia phân tích thị trường kim loại quý (vàng, bạc) tại Việt Nam và quốc tế. Trả lời súc tích, khách quan, dùng số liệu thực tế được cung cấp, không bịa số.',
                store: false
            })

            const text = interaction?.output_text
            if (!text) {
                throw new Error('Gemini không trả về nội dung phân tích.')
            }
            setAnalysis(text)
        } catch (err) {
            console.error('Gemini analysis error:', err)
            setError(err?.message || 'Không thể kết nối Gemini API. Kiểm tra lại API key.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="glass-card p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                    <h3
                        className="text-xl font-bold flex items-center gap-2"
                        style={{ color: 'var(--text-primary)', fontFamily: 'Poppins, Inter, sans-serif' }}
                    >
                        <span>✨</span>
                        <span>Phân Tích AI (Gemini)</span>
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                        Sử dụng SDK <code>@google/genai</code> ({DEFAULT_MODEL}) phân tích dữ liệu vàng & bạc trực tiếp
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setShowKeyInput((v) => !v)}
                        className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-300/40 hover:bg-slate-500/10 transition-colors"
                        style={{ color: 'var(--text-secondary)' }}
                    >
                        🔑 {apiKey ? 'Đổi API Key' : 'Nhập API Key'}
                    </button>
                    <button
                        onClick={handleAnalyze}
                        disabled={loading || livePrices.length === 0}
                        className="btn-primary text-xs sm:text-sm disabled:opacity-50"
                    >
                        {loading ? '⏳ Đang phân tích...' : '🤖 Phân Tích Ngay'}
                    </button>
                </div>
            </div>

            {showKeyInput && (
                <div className="mb-4 p-4 rounded-lg bg-slate-900/5 border border-slate-300/40 flex flex-col sm:flex-row gap-2">
                    <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="Dán Gemini API Key (AIza...) — chỉ lưu trên trình duyệt của bạn"
                        className="input-field flex-1 text-sm"
                    />
                    <button onClick={handleSaveKey} className="btn-primary text-sm">
                        Lưu Key
                    </button>
                </div>
            )}

            {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-500">
                    ❌ {error}
                </div>
            )}

            {analysis ? (
                <div
                    className="prose prose-sm max-w-none p-4 rounded-xl bg-white/50 border border-slate-200/60"
                    style={{ color: 'var(--text-primary)' }}
                >
                    <ReactMarkdown>{analysis}</ReactMarkdown>
                </div>
            ) : (
                <div className="p-5 rounded-xl bg-slate-500/5 border border-dashed border-slate-300/50 text-center">
                    <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                        Bấm <strong>"Phân Tích Ngay"</strong> để AI đánh giá xu hướng <strong>{selectedInstrument?.brand}</strong>, spread mua-bán và tương quan Vàng/Bạc thế giới.
                    </p>
                </div>
            )}
        </div>
    )
}

export default GeminiAnalysis
