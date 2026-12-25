import React, { useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { runLocalTechnicalAnalysis } from '../utils/technicalAnalysis'
import { runAutoForecast } from '../services/aiForecastService'

const formatVal = (value, currency) => {
    if (value == null || Number.isNaN(Number(value)) || Number(value) === 0) return '—'
    const num = Number(value)
    if (currency === 'VND') return `${Math.round(num).toLocaleString('vi-VN')}₫`
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: num < 100 ? 3 : 2 })}`
}

const GeminiAnalysis = ({ livePrices = [], selectedInstrument, historyData = [], historyLoading = false }) => {
    const [forecastText, setForecastText] = useState('')
    const [activeProvider, setActiveProvider] = useState('')
    const [loading, setLoading] = useState(false)

    const cacheRef = useRef({})
    const requestIdRef = useRef(0)
    const currency = selectedInstrument?.currency || 'VND'

    const selectedLivePrice = useMemo(
        () => livePrices.find((p) => p.code === selectedInstrument?.code) || null,
        [livePrices, selectedInstrument?.code]
    )

    // Chặn race condition: chỉ dùng historyData khi không còn loading và đúng mã đang chọn
    const isHistoryReady = !historyLoading && (
        historyData.length === 0 ||
        !historyData[0]?.code ||
        historyData[0].code === selectedInstrument?.code
    )

    const safeHistoryData = useMemo(
        () => (isHistoryReady ? historyData : []),
        [isHistoryReady, historyData]
    )

    const tech = useMemo(
        () => runLocalTechnicalAnalysis({ livePrices, selectedInstrument, historyData: safeHistoryData }),
        [livePrices, selectedInstrument, safeHistoryData]
    )

    const executeAutoForecast = async (forceRefresh = false) => {
        if (!selectedInstrument || livePrices.length === 0 || !isHistoryReady) return

        const liveBuy = Number(selectedLivePrice?.buy_price) || 0
        const liveSell = Number(selectedLivePrice?.sell_price) || 0
        const lastStamp = safeHistoryData.length > 0
            ? (safeHistoryData[safeHistoryData.length - 1]?.dateLabel || safeHistoryData[safeHistoryData.length - 1]?.updated_at || '')
            : ''
        const cacheKey = `${selectedInstrument.code}_${safeHistoryData.length}_${liveBuy}_${liveSell}_${lastStamp}`

        if (!forceRefresh && cacheRef.current[cacheKey]) {
            requestIdRef.current += 1
            const cached = cacheRef.current[cacheKey]
            setForecastText(cached.text)
            setActiveProvider(cached.provider)
            setLoading(false)
            return
        }

        const currentReqId = ++requestIdRef.current
        setLoading(true)
        try {
            const result = await runAutoForecast({
                livePrices,
                selectedInstrument,
                historyData: safeHistoryData,
                tech
            })
            if (currentReqId !== requestIdRef.current) return
            cacheRef.current[cacheKey] = result
            setForecastText(result.text)
            setActiveProvider(result.provider)
        } finally {
            if (currentReqId === requestIdRef.current) {
                setLoading(false)
            }
        }
    }

    useEffect(() => {
        if (!selectedInstrument || livePrices.length === 0) return

        if (!isHistoryReady) {
            // Hủy mọi request đang chạy của mã cũ và xóa nhận định cũ tránh hiển thị nhầm
            requestIdRef.current += 1
            setForecastText('')
            setActiveProvider('')
            setLoading(true)
            return
        }

        executeAutoForecast(false)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        selectedInstrument?.code,
        isHistoryReady,
        safeHistoryData.length,
        selectedLivePrice?.buy_price,
        selectedLivePrice?.sell_price,
        livePrices.length
    ])

    const signalStyle =
        tech.signalTone === 'up'
            ? 'text-[#047857] bg-[#ecfdf5] border-[#a7f3d0]'
            : tech.signalTone === 'down'
                ? 'text-[#dc2626] bg-[#fef2f2] border-[#fecaca]'
                : 'text-[#b45309] bg-[#fffbeb] border-[#fde68a]'

    const rsiValue = tech.rsi !== null ? Math.min(100, Math.max(0, tech.rsi)) : null
    const rsiLabel =
        rsiValue === null
            ? 'Chưa đủ dữ liệu'
            : rsiValue >= 70
                ? 'Quá mua'
                : rsiValue <= 30
                    ? 'Quá bán'
                    : 'Cân bằng'

    return (
        <div className="desk-panel">
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-sm font-semibold text-[#111827]">
                        Nhận định &amp; Dự đoán — {selectedInstrument?.brand || 'SJC 9999'}
                    </h2>
                    <span className={`text-xs font-semibold px-2 py-0.5 border rounded-[3px] ${signalStyle}`}>
                        {tech.signal}
                    </span>
                    {activeProvider && (
                        <span className="text-xs text-[#6b7280]">
                            · {activeProvider}
                        </span>
                    )}
                </div>

                <button
                    onClick={() => executeAutoForecast(true)}
                    disabled={loading || livePrices.length === 0}
                    className="desk-btn text-xs"
                >
                    {loading ? 'Đang cập nhật...' : 'Làm mới dự đoán'}
                </button>
            </div>

            {/* Body 2 cột cân đối */}
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#e5e7eb]">
                {/* Cột trái: Nhận định AI / Dự đoán */}
                <div className="lg:col-span-7 p-5">
                    <div className="text-xs font-semibold text-[#6b7280] mb-3">
                        Tóm tắt kịch bản ngắn hạn (3–7 ngày)
                    </div>
                    {loading && !forecastText ? (
                        <p className="text-sm text-[#6b7280]">
                            Đang tổng hợp dữ liệu và tạo dự đoán...
                        </p>
                    ) : forecastText ? (
                        <div className="prose prose-sm max-w-none text-[#1f2937] leading-relaxed [&_ul]:space-y-2 [&_ul]:pl-4 [&_p]:mb-2 [&_strong]:text-[#111827]">
                            <ReactMarkdown disallowedElements={['a', 'img']} unwrapDisallowed>
                                {forecastText}
                            </ReactMarkdown>
                        </div>
                    ) : (
                        <p className="text-sm text-[#6b7280]">
                            Đang chờ dữ liệu giá...
                        </p>
                    )}
                </div>

                {/* Cột phải: Chỉ số kỹ thuật rõ ràng, không rớt chữ */}
                <div className="lg:col-span-5 p-5 bg-[#fafbfc] space-y-4">
                    {/* Thanh RSI trực quan */}
                    <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                            <span className="font-medium text-[#4b5563]">Chỉ số RSI ({tech.rsiPeriod || 14})</span>
                            <span className="num-tabular font-semibold text-[#111827]">
                                {rsiValue !== null ? `${rsiValue.toFixed(1)} · ${rsiLabel}` : '—'}
                            </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#e5e7eb] rounded-sm overflow-hidden relative">
                            <div
                                className="h-full bg-[#111827] transition-all duration-300"
                                style={{ width: `${rsiValue ?? 0}%` }}
                            />
                        </div>
                        <div className="flex justify-between text-[11px] text-[#9ca3af] mt-1 num-tabular">
                            <span>0 (Quá bán)</span>
                            <span>50</span>
                            <span>100 (Quá mua)</span>
                        </div>
                    </div>

                    {/* Bảng chỉ số 2 cột thoáng */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-2 border-t border-[#e5e7eb]">
                        <div>
                            <div className="text-xs text-[#6b7280]">Mục tiêu 3 phiên</div>
                            <div className="text-sm font-bold num-tabular text-[#b45309] whitespace-nowrap mt-0.5">
                                {formatVal(tech.forecastTarget, currency)}
                            </div>
                        </div>
                        <div>
                            <div className="text-xs text-[#6b7280]">Tỷ lệ Vàng / Bạc</div>
                            <div className="text-sm font-semibold num-tabular text-[#111827] whitespace-nowrap mt-0.5">
                                {tech.goldSilverRatio ? `${tech.goldSilverRatio.toFixed(1)}x` : '—'}
                            </div>
                        </div>
                        <div>
                            <div className="text-xs text-[#6b7280]">SMA 5 phiên</div>
                            <div className="text-sm font-semibold num-tabular text-[#111827] whitespace-nowrap mt-0.5">
                                {formatVal(tech.sma5, currency)}
                            </div>
                        </div>
                        <div>
                            <div className="text-xs text-[#6b7280]">SMA 10 phiên</div>
                            <div className="text-sm font-semibold num-tabular text-[#111827] whitespace-nowrap mt-0.5">
                                {formatVal(tech.sma10, currency)}
                            </div>
                        </div>
                        <div>
                            <div className="text-xs text-[#6b7280]">Vùng hỗ trợ</div>
                            <div className="text-sm font-semibold num-tabular text-[#047857] whitespace-nowrap mt-0.5">
                                {formatVal(tech.support, currency)}
                            </div>
                        </div>
                        <div>
                            <div className="text-xs text-[#6b7280]">Vùng kháng cự</div>
                            <div className="text-sm font-semibold num-tabular text-[#dc2626] whitespace-nowrap mt-0.5">
                                {formatVal(tech.resistance, currency)}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default GeminiAnalysis
