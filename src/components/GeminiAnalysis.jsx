import React, { useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { runLocalTechnicalAnalysis } from '../utils/technicalAnalysis'
import { runAutoForecast } from '../services/aiForecastService'

const formatVal = (value, currency) => {
    if (value == null || Number.isNaN(Number(value)) || Number(value) === 0) return '—'
    const num = Number(value)
    if (currency === 'VND') return `${Math.round(num).toLocaleString('vi-VN')} ₫`
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: num < 100 ? 3 : 2 })}`
}

const GeminiAnalysis = ({ livePrices = [], selectedInstrument, historyData = [] }) => {
    const [forecastText, setForecastText] = useState('')
    const [activeProvider, setActiveProvider] = useState('')
    const [loading, setLoading] = useState(false)

    const cacheRef = useRef({})
    const currency = selectedInstrument?.currency || 'VND'

    const tech = useMemo(
        () => runLocalTechnicalAnalysis({ livePrices, selectedInstrument, historyData }),
        [livePrices, selectedInstrument, historyData]
    )

    const executeAutoForecast = async (forceRefresh = false) => {
        if (!selectedInstrument || livePrices.length === 0) return

        const cacheKey = `${selectedInstrument.code}_${historyData.length}`
        if (!forceRefresh && cacheRef.current[cacheKey]) {
            const cached = cacheRef.current[cacheKey]
            setForecastText(cached.text)
            setActiveProvider(cached.provider)
            return
        }

        setLoading(true)
        try {
            const result = await runAutoForecast({
                livePrices,
                selectedInstrument,
                historyData,
                tech
            })
            cacheRef.current[cacheKey] = result
            setForecastText(result.text)
            setActiveProvider(result.provider)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (livePrices.length > 0 && selectedInstrument) {
            executeAutoForecast(false)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedInstrument?.code, historyData.length, livePrices.length])

    const signalColor =
        tech.signalTone === 'up'
            ? 'text-[#0f766e] bg-[#ecfdf5] border-[#99f6e4]'
            : tech.signalTone === 'down'
                ? 'text-[#b91c1c] bg-[#fef2f2] border-[#fecaca]'
                : 'text-[#92400e] bg-[#fef9e7] border-[#fde68a]'

    return (
        <div className="desk-panel">
            {/* Header */}
            <div className="px-4 py-3 border-b border-[#e2e2dc] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-sm font-semibold text-[#121417]">
                        Dự đoán AI tự động — {selectedInstrument?.brand || 'SJC 9999'}
                    </h2>
                    <span className={`text-xs font-semibold px-2 py-0.5 border rounded-[2px] ${signalColor}`}>
                        {tech.signal}
                    </span>
                    {activeProvider && (
                        <span className="text-[11px] text-[#7c8391] num-mono">
                            Nguồn: {activeProvider}
                        </span>
                    )}
                </div>

                <button
                    onClick={() => executeAutoForecast(true)}
                    disabled={loading || livePrices.length === 0}
                    className="desk-btn-primary text-xs"
                >
                    {loading ? 'Đang dự đoán...' : 'Dự đoán lại'}
                </button>
            </div>

            <div className="p-4 space-y-4">
                {/* Dải 6 chỉ số kỹ thuật */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 border border-[#e2e2dc] divide-y md:divide-y-0 md:divide-x divide-[#e2e2dc]">
                    <div className="p-3">
                        <div className="text-[11px] text-[#7c8391] mb-1">RSI (14)</div>
                        <div className="text-base font-semibold num-mono text-[#121417]">
                            {tech.rsi !== null ? tech.rsi.toFixed(1) : '—'}
                        </div>
                    </div>
                    <div className="p-3">
                        <div className="text-[11px] text-[#7c8391] mb-1">SMA 5 phiên</div>
                        <div className="text-sm font-semibold num-mono text-[#121417]">
                            {formatVal(tech.sma5, currency)}
                        </div>
                    </div>
                    <div className="p-3">
                        <div className="text-[11px] text-[#7c8391] mb-1">SMA 10 phiên</div>
                        <div className="text-sm font-semibold num-mono text-[#121417]">
                            {formatVal(tech.sma10, currency)}
                        </div>
                    </div>
                    <div className="p-3">
                        <div className="text-[11px] text-[#7c8391] mb-1">Hỗ trợ / Kháng cự</div>
                        <div className="text-xs font-semibold num-mono text-[#121417]">
                            {formatVal(tech.support, currency)}
                            <span className="text-[#7c8391]"> / </span>
                            {formatVal(tech.resistance, currency)}
                        </div>
                    </div>
                    <div className="p-3">
                        <div className="text-[11px] text-[#7c8391] mb-1">Mục tiêu 3 phiên</div>
                        <div className="text-sm font-semibold num-mono text-[#a16207]">
                            {formatVal(tech.forecastTarget, currency)}
                        </div>
                    </div>
                    <div className="p-3">
                        <div className="text-[11px] text-[#7c8391] mb-1">Tỷ lệ XAU / XAG</div>
                        <div className="text-base font-semibold num-mono text-[#121417]">
                            {tech.goldSilverRatio ? `${tech.goldSilverRatio.toFixed(1)}x` : '—'}
                        </div>
                    </div>
                </div>

                {/* Nội dung dự đoán tự động */}
                <div className="p-4 bg-[#f9f9f7] border border-[#e2e2dc] rounded-[3px]">
                    {loading && !forecastText ? (
                        <p className="text-xs text-[#7c8391] num-mono">
                            Đang tự động phân tích và dự đoán xu hướng...
                        </p>
                    ) : forecastText ? (
                        <div className="prose prose-sm max-w-none text-[#121417] leading-relaxed">
                            <ReactMarkdown>{forecastText}</ReactMarkdown>
                        </div>
                    ) : (
                        <p className="text-xs text-[#7c8391]">
                            Đang chờ dữ liệu giá để tự động dự đoán...
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}

export default GeminiAnalysis
