import React, { useMemo, useState } from 'react'
import {
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Area,
    Line,
    ComposedChart
} from 'recharts'
import { calculateTrend } from '../utils/forecast'

const formatMoney = (value, currency) => {
    if (value == null || Number.isNaN(Number(value))) return '—'
    const num = Number(value)
    if (currency === 'VND') {
        return `${Math.round(num).toLocaleString('vi-VN')}₫`
    }
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: num < 100 ? 3 : 2 })}`
}

const formatAxisTick = (value, currency) => {
    const num = Number(value)
    if (currency === 'VND') {
        if (num >= 1000000) return `${(num / 1000000).toFixed(1)}Tr`
        return num.toLocaleString('vi-VN')
    }
    if (num >= 1000) return `$${num.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
    return `$${num.toFixed(2)}`
}

const GoldPriceChart = ({
    data = [],
    instrument,
    selectedDays = 14,
    onDaysChange,
    loading = false
}) => {
    const [showForecast, setShowForecast] = useState(true)
    const currency = instrument?.currency || 'VND'
    const isSilver = instrument?.metal_type === 'silver'
    const hasHistoryApi = Boolean(instrument?.hasVangTodayHistory)

    const chartData = useMemo(() => {
        if (!data || data.length === 0) return []

        const basePoints = data.map((item) => {
            const d = new Date(item.updated_at)
            const timeLabel = item.dateLabel
                ? item.dateLabel.slice(5)
                : d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
            return {
                time: timeLabel,
                fullTime: item.dateLabel || d.toLocaleString('vi-VN'),
                buyPrice: Number(item.buy_price) || null,
                sellPrice: Number(item.sell_price) || null,
                forecastSell: null,
                isPrediction: false
            }
        })

        if (!showForecast || data.length < 3) {
            return basePoints
        }

        const predictions = calculateTrend(data, 'sell_price')
        if (predictions.length === 0) return basePoints

        const lastReal = basePoints[basePoints.length - 1]
        const connectedBase = basePoints.map((pt, idx) =>
            idx === basePoints.length - 1 ? { ...pt, forecastSell: lastReal.sellPrice } : pt
        )

        const forecastPoints = predictions.map((pred, idx) => {
            const d = new Date(pred.updated_at)
            const timeLabel = hasHistoryApi
                ? `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}*`
                : `+${idx + 1}*`
            return {
                time: timeLabel,
                fullTime: `Dự báo phiên +${idx + 1} (tin cậy ~${pred.confidence}%)`,
                buyPrice: null,
                sellPrice: null,
                forecastSell: Number(pred.sell_price),
                isPrediction: true
            }
        })

        return [...connectedBase, ...forecastPoints]
    }, [data, showForecast, hasHistoryApi])

    const CustomTooltip = ({ active, payload }) => {
        if (!active || !payload || !payload.length) return null
        const row = payload[0].payload
        return (
            <div className="bg-white border border-neutral-300 px-3 py-2.5 text-xs">
                <p className="text-neutral-500 font-medium mb-1.5 num-tabular">{row.fullTime}</p>
                {row.buyPrice != null && (
                    <div className="flex items-center justify-between gap-4 py-0.5">
                        <span className="text-neutral-600 flex items-center gap-1.5">
                            <span className="w-2 h-2 bg-red-600 inline-block"></span>
                            Mua vào
                        </span>
                        <span className="font-semibold text-red-600 num-tabular whitespace-nowrap">
                            {formatMoney(row.buyPrice, currency)}
                        </span>
                    </div>
                )}
                {row.sellPrice != null && (
                    <div className="flex items-center justify-between gap-4 py-0.5">
                        <span className="text-neutral-600 flex items-center gap-1.5">
                            <span className={`w-2 h-2 inline-block ${isSilver ? 'bg-sky-700' : 'bg-emerald-700'}`}></span>
                            Bán ra
                        </span>
                        <span className={`font-semibold num-tabular whitespace-nowrap ${isSilver ? 'text-sky-700' : 'text-emerald-700'}`}>
                            {formatMoney(row.sellPrice, currency)}
                        </span>
                    </div>
                )}
                {row.forecastSell != null && row.isPrediction && (
                    <div className="flex items-center justify-between gap-4 py-0.5">
                        <span className="text-neutral-600 flex items-center gap-1.5">
                            <span className="w-2 h-2 bg-amber-600 inline-block"></span>
                            Dự báo
                        </span>
                        <span className="font-semibold text-amber-700 num-tabular whitespace-nowrap">
                            {formatMoney(row.forecastSell, currency)}
                        </span>
                    </div>
                )}
            </div>
        )
    }

    const sellStroke = isSilver ? '#0369a1' : '#0f766e'

    return (
        <div className="desk-panel">
            {/* Toolbar */}
            <div className="px-4 py-3 border-b border-[#e2e2dc] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-2.5">
                    <h2 className="text-sm font-semibold text-[#121417]">
                        {instrument?.brand || 'SJC 9999'}
                    </h2>
                    <span className="text-xs text-[#7c8391] num-mono">
                        {instrument?.code} · {currency}
                    </span>
                </div>

                <div className="flex items-center gap-2">
                    {/* Legend inline */}
                    <div className="hidden sm:flex items-center gap-3 mr-2 text-xs text-[#525866]">
                        <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-0.5 bg-[#b91c1c] inline-block"></span>
                            Mua vào
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-0.5 inline-block" style={{ backgroundColor: sellStroke }}></span>
                            Bán ra
                        </span>
                        {showForecast && (
                            <span className="flex items-center gap-1.5">
                                <span className="w-2.5 h-0.5 bg-[#b45309] inline-block"></span>
                                Dự báo
                            </span>
                        )}
                    </div>

                    {hasHistoryApi && onDaysChange && (
                        <div className="inline-flex border border-[#c8c8c0] rounded-[3px] overflow-hidden">
                            {[7, 14, 30].map((d) => (
                                <button
                                    key={d}
                                    onClick={() => onDaysChange(d)}
                                    className={`px-2.5 py-1 text-xs font-medium num-mono transition-colors ${
                                        selectedDays === d
                                            ? 'bg-[#121417] text-white'
                                            : 'bg-white text-[#4b5260] hover:bg-[#f1f1ed]'
                                    }`}
                                >
                                    {d}N
                                </button>
                            ))}
                        </div>
                    )}

                    <button
                        onClick={() => setShowForecast((v) => !v)}
                        className={`px-2.5 py-1 text-xs font-medium border rounded-[3px] transition-colors ${
                            showForecast
                                ? 'border-[#b45309] bg-[#fef9e7] text-[#92400e]'
                                : 'border-[#c8c8c0] bg-white text-[#4b5260] hover:bg-[#f1f1ed]'
                        }`}
                    >
                        Dự báo: {showForecast ? 'Bật' : 'Tắt'}
                    </button>
                </div>
            </div>

            {/* Chart Area */}
            <div className="p-4">
                {loading ? (
                    <div className="flex items-center justify-center h-[360px]">
                        <p className="text-xs text-[#7c8391] num-mono">Đang tải dữ liệu lịch sử...</p>
                    </div>
                ) : chartData.length === 0 ? (
                    <div className="flex items-center justify-center h-[360px]">
                        <p className="text-xs text-[#7c8391]">
                            Chưa có dữ liệu lịch sử cho mã này. Bấm "Cập nhật" để ghi nhận điểm giá mới.
                        </p>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height={360}>
                        <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                            <defs>
                                <linearGradient id="fillSellFlat" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={sellStroke} stopOpacity={0.12} />
                                    <stop offset="100%" stopColor={sellStroke} stopOpacity={0} />
                                </linearGradient>
                            </defs>

                            <CartesianGrid stroke="#e5e5df" strokeDasharray="2 2" vertical={false} />
                            <XAxis
                                dataKey="time"
                                stroke="#6b7280"
                                tick={{ fontSize: 11, fontFamily: 'Inter, sans-serif' }}
                                tickLine={false}
                                axisLine={{ stroke: '#e5e7eb' }}
                                tickMargin={8}
                            />
                            <YAxis
                                stroke="#6b7280"
                                tick={{ fontSize: 11, fontFamily: 'Inter, sans-serif' }}
                                tickLine={false}
                                axisLine={false}
                                domain={['auto', 'auto']}
                                width={66}
                                tickFormatter={(v) => formatAxisTick(v, currency)}
                            />
                            <Tooltip content={<CustomTooltip />} />

                            <Area
                                name="Giá Bán ra"
                                type="monotone"
                                dataKey="sellPrice"
                                stroke={sellStroke}
                                strokeWidth={2}
                                fill="url(#fillSellFlat)"
                                dot={{ r: 2.5, strokeWidth: 0, fill: sellStroke }}
                                activeDot={{ r: 4 }}
                                connectNulls
                            />
                            <Line
                                name="Giá Mua vào"
                                type="monotone"
                                dataKey="buyPrice"
                                stroke="#b91c1c"
                                strokeWidth={1.75}
                                dot={{ r: 2, strokeWidth: 0, fill: '#b91c1c' }}
                                activeDot={{ r: 4 }}
                                connectNulls
                            />
                            {showForecast && (
                                <Line
                                    name="Dự báo"
                                    type="monotone"
                                    dataKey="forecastSell"
                                    stroke="#b45309"
                                    strokeWidth={2}
                                    strokeDasharray="5 4"
                                    dot={{ r: 3, fill: '#b45309', strokeWidth: 0 }}
                                    connectNulls
                                />
                            )}
                        </ComposedChart>
                    </ResponsiveContainer>
                )}

                {!hasHistoryApi && (
                    <p className="mt-2 text-[11px] text-[#7c8391]">
                        Giá bạc thế giới (XAG/USD) cập nhật trực tiếp mỗi phút; lịch sử dài ngày được lưu dần qua cron Supabase.
                    </p>
                )}
            </div>
        </div>
    )
}

export default GoldPriceChart
