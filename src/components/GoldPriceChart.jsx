import React, { useEffect, useMemo, useState } from 'react'
import {
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Area,
    Line,
    Brush,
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
    if (num >= 1000) return `$${num.toLocaleString('en-US', { maximumFractionDigits: 1 })}`
    return `$${num.toFixed(2)}`
}

const GoldPriceChart = ({
    data = [],
    instrument,
    selectedDays = 14,
    onDaysChange,
    loading = false
}) => {
    const [showBuy, setShowBuy] = useState(true)
    const [showSell, setShowSell] = useState(true)
    const [showForecast, setShowForecast] = useState(true)
    const [zoomRange, setZoomRange] = useState({ startIndex: 0, endIndex: 0 })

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

    // Reset zoom khi đổi mã hoặc khung ngày
    useEffect(() => {
        setZoomRange({
            startIndex: 0,
            endIndex: Math.max(0, chartData.length - 1)
        })
    }, [instrument?.code, selectedDays, chartData.length])

    // Zoom in / Zoom out / Reset
    const handleZoomIn = () => {
        if (chartData.length <= 4) return
        setZoomRange((prev) => {
            const span = prev.endIndex - prev.startIndex + 1
            if (span <= 4) return prev
            const step = Math.max(1, Math.floor(span * 0.25))
            const nextStart = Math.min(prev.endIndex - 3, prev.startIndex + step)
            return { startIndex: nextStart, endIndex: prev.endIndex }
        })
    }

    const handleZoomOut = () => {
        if (chartData.length === 0) return
        setZoomRange((prev) => {
            const span = prev.endIndex - prev.startIndex + 1
            const step = Math.max(1, Math.floor(span * 0.35))
            const nextStart = Math.max(0, prev.startIndex - step)
            const nextEnd = Math.min(chartData.length - 1, prev.endIndex + step)
            return { startIndex: nextStart, endIndex: nextEnd }
        })
    }

    const handleResetZoom = () => {
        setZoomRange({ startIndex: 0, endIndex: Math.max(0, chartData.length - 1) })
    }

    const isZoomed =
        chartData.length > 0 &&
        (zoomRange.startIndex > 0 || zoomRange.endIndex < chartData.length - 1)

    // Tính trục Y sát với dữ liệu trong vùng đang zoom để tách rõ các đường
    const yDomain = useMemo(() => {
        if (!chartData.length) return ['auto', 'auto']
        const start = Math.max(0, Math.min(zoomRange.startIndex, chartData.length - 1))
        const end = Math.max(start, Math.min(zoomRange.endIndex, chartData.length - 1))
        const visible = chartData.slice(start, end + 1)

        const vals = []
        for (const pt of visible) {
            if (showBuy && pt.buyPrice != null) vals.push(pt.buyPrice)
            if (showSell && pt.sellPrice != null) vals.push(pt.sellPrice)
            if (showForecast && pt.forecastSell != null) vals.push(pt.forecastSell)
        }
        if (vals.length === 0) return ['auto', 'auto']

        const min = Math.min(...vals)
        const max = Math.max(...vals)
        const diff = max - min
        const pad = diff > 0 ? diff * 0.12 : Math.max(min * 0.005, 0.5)
        return [Number((min - pad).toFixed(4)), Number((max + pad).toFixed(4))]
    }, [chartData, zoomRange, showBuy, showSell, showForecast])

    const CustomTooltip = ({ active, payload }) => {
        if (!active || !payload || !payload.length) return null
        const row = payload[0].payload
        return (
            <div className="bg-white border border-neutral-300 px-3 py-2.5 text-xs">
                <p className="text-neutral-500 font-medium mb-1.5 num-tabular">{row.fullTime}</p>
                {showBuy && row.buyPrice != null && (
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
                {showSell && row.sellPrice != null && (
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
                {showForecast && row.forecastSell != null && row.isPrediction && (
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

    const sellStroke = isSilver ? '#0369a1' : '#047857'

    return (
        <div className="desk-panel">
            {/* Toolbar */}
            <div className="px-4 py-3 border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-2.5">
                    <h2 className="text-sm font-semibold text-[#111827]">
                        {instrument?.brand || 'SJC 9999'}
                    </h2>
                    <span className="text-xs text-[#6b7280] num-tabular">
                        {instrument?.code} · {currency}
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {/* Bấm bật/tắt từng đường */}
                    <div className="inline-flex items-center gap-1.5 text-xs">
                        <button
                            onClick={() => setShowBuy((v) => !v)}
                            className={`px-2 py-1 rounded-[3px] border text-xs flex items-center gap-1.5 transition-colors ${
                                showBuy
                                    ? 'border-[#fecaca] bg-[#fef2f2] text-[#dc2626] font-medium'
                                    : 'border-[#e5e7eb] bg-white text-[#9ca3af] line-through'
                            }`}
                            title="Ẩn/hiện đường Giá mua vào"
                        >
                            <span className="w-2 h-0.5 bg-[#dc2626] inline-block"></span>
                            Mua
                        </button>
                        <button
                            onClick={() => setShowSell((v) => !v)}
                            className={`px-2 py-1 rounded-[3px] border text-xs flex items-center gap-1.5 transition-colors ${
                                showSell
                                    ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857] font-medium'
                                    : 'border-[#e5e7eb] bg-white text-[#9ca3af] line-through'
                            }`}
                            title="Ẩn/hiện đường Giá bán ra"
                        >
                            <span className="w-2 h-0.5 inline-block" style={{ backgroundColor: sellStroke }}></span>
                            Bán
                        </button>
                        <button
                            onClick={() => setShowForecast((v) => !v)}
                            className={`px-2 py-1 rounded-[3px] border text-xs flex items-center gap-1.5 transition-colors ${
                                showForecast
                                    ? 'border-[#fde68a] bg-[#fffbeb] text-[#b45309] font-medium'
                                    : 'border-[#e5e7eb] bg-white text-[#9ca3af] line-through'
                            }`}
                            title="Ẩn/hiện đường Dự báo"
                        >
                            <span className="w-2 h-0.5 bg-[#b45309] inline-block"></span>
                            Dự báo
                        </button>
                    </div>

                    {/* Nút Phóng to / Thu nhỏ */}
                    <div className="inline-flex border border-[#d1d5db] rounded-[4px] overflow-hidden">
                        <button
                            onClick={handleZoomIn}
                            disabled={chartData.length <= 4}
                            className="px-2 py-1 text-xs font-semibold bg-white text-[#374151] hover:bg-[#f3f4f6] disabled:opacity-40"
                            title="Phóng to vùng gần nhất"
                        >
                            +
                        </button>
                        <button
                            onClick={handleZoomOut}
                            disabled={!isZoomed}
                            className="px-2 py-1 text-xs font-semibold bg-white text-[#374151] hover:bg-[#f3f4f6] border-l border-[#d1d5db] disabled:opacity-40"
                            title="Thu nhỏ"
                        >
                            −
                        </button>
                        {isZoomed && (
                            <button
                                onClick={handleResetZoom}
                                className="px-2 py-1 text-xs font-medium bg-[#f9fafb] text-[#111827] hover:bg-[#e5e7eb] border-l border-[#d1d5db]"
                                title="Xem toàn bộ khung ngày"
                            >
                                Reset
                            </button>
                        )}
                    </div>

                    {/* Khung ngày */}
                    {hasHistoryApi && onDaysChange && (
                        <div className="inline-flex border border-[#d1d5db] rounded-[4px] overflow-hidden">
                            {[7, 14, 30].map((d) => (
                                <button
                                    key={d}
                                    onClick={() => onDaysChange(d)}
                                    className={`px-2.5 py-1 text-xs font-medium num-tabular transition-colors ${
                                        selectedDays === d
                                            ? 'bg-[#111827] text-white'
                                            : 'bg-white text-[#4b5563] hover:bg-[#f3f4f6]'
                                    }`}
                                >
                                    {d}N
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Chart Area */}
            <div className="p-4">
                {loading ? (
                    <div className="flex items-center justify-center h-[380px]">
                        <p className="text-xs text-[#6b7280]">Đang tải dữ liệu lịch sử...</p>
                    </div>
                ) : chartData.length === 0 ? (
                    <div className="flex items-center justify-center h-[380px]">
                        <p className="text-xs text-[#6b7280]">
                            Chưa có dữ liệu lịch sử cho mã này. Bấm "Cập nhật" để ghi nhận điểm giá mới.
                        </p>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height={390}>
                        <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                            <defs>
                                <linearGradient id="fillSellFlat" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={sellStroke} stopOpacity={0.12} />
                                    <stop offset="100%" stopColor={sellStroke} stopOpacity={0} />
                                </linearGradient>
                            </defs>

                            <CartesianGrid stroke="#e5e7eb" strokeDasharray="2 2" vertical={false} />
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
                                domain={yDomain}
                                width={68}
                                tickFormatter={(v) => formatAxisTick(v, currency)}
                            />
                            <Tooltip content={<CustomTooltip />} />

                            {showSell && (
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
                            )}
                            {showBuy && (
                                <Line
                                    name="Giá Mua vào"
                                    type="monotone"
                                    dataKey="buyPrice"
                                    stroke="#dc2626"
                                    strokeWidth={1.75}
                                    dot={{ r: 2, strokeWidth: 0, fill: '#dc2626' }}
                                    activeDot={{ r: 4 }}
                                    connectNulls
                                />
                            )}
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

                            {/* Thanh kéo chọn vùng phóng to/thu nhỏ */}
                            {chartData.length > 4 && (
                                <Brush
                                    dataKey="time"
                                    height={24}
                                    stroke="#9ca3af"
                                    fill="#f9fafb"
                                    travellerWidth={8}
                                    startIndex={zoomRange.startIndex}
                                    endIndex={zoomRange.endIndex}
                                    onChange={(range) => {
                                        if (range && typeof range.startIndex === 'number' && typeof range.endIndex === 'number') {
                                            setZoomRange({ startIndex: range.startIndex, endIndex: range.endIndex })
                                        }
                                    }}
                                />
                            )}
                        </ComposedChart>
                    </ResponsiveContainer>
                )}

                <p className="mt-2 text-[11px] text-[#6b7280]">
                    {hasHistoryApi
                        ? 'Mẹo: Kéo thanh phía dưới biểu đồ hoặc bấm +/- để phóng to từng đoạn; bấm nút Mua/Bán để tách riêng từng đường.'
                        : 'Giá bạc thế giới (XAG/USD) cập nhật trực tiếp mỗi phút; lịch sử dài ngày được lưu dần qua cron Supabase.'}
                </p>
            </div>
        </div>
    )
}

export default GoldPriceChart
