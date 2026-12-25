import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Area,
    Line,
    ReferenceLine,
    ComposedChart
} from 'recharts'
import { calculateTrend } from '../utils/forecast'
import { fetchInstrumentHistory } from '../api/realGoldPrices'

const formatMoney = (value, currency) => {
    if (value == null || Number.isNaN(Number(value))) return '—'
    const num = Number(value)
    if (currency === 'VND') {
        return `${Math.round(num).toLocaleString('vi-VN')}₫`
    }
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: num < 100 ? 3 : 2 })}`
}

const formatAxisTick = (value, currency, visibleSpan = Infinity) => {
    const num = Number(value)
    if (!Number.isFinite(num)) return ''
    if (currency === 'VND') {
        if (num >= 1000000) {
            const decimals = visibleSpan < 2000000 ? 2 : 1
            return `${(num / 1000000).toFixed(decimals)}Tr`
        }
        return num.toLocaleString('vi-VN')
    }
    if (num >= 1000) return `$${num.toLocaleString('en-US', { maximumFractionDigits: 1 })}`
    return `$${num.toFixed(2)}`
}

const formatUtcMonthDay = (timestampMs) => {
    const d = new Date(timestampMs)
    if (Number.isNaN(d.getTime())) return ''
    return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

const parseUtcDateLabel = (dateLabel) => {
    if (typeof dateLabel !== 'string') return null
    const match = dateLabel.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!match) return null
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

const GoldPriceChart = ({
    data = [],
    instrument,
    instruments = [],
    selectedDays = 14,
    onDaysChange,
    loading = false
}) => {
    const [showBuy, setShowBuy] = useState(true)
    const [showSell, setShowSell] = useState(true)
    const [showForecast, setShowForecast] = useState(true)
    const [compareCode, setCompareCode] = useState('')
    const [compareData, setCompareData] = useState([])
    const [compareLoading, setCompareLoading] = useState(false)
    const [zoomRange, setZoomRange] = useState({ startIndex: 0, endIndex: 0 })

    const trackRef = useRef(null)
    const dragStateRef = useRef(null)

    const currency = instrument?.currency || 'VND'
    const isSilver = instrument?.metal_type === 'silver'
    const hasHistoryApi = Boolean(instrument?.hasVangTodayHistory)

    const comparableInstruments = useMemo(
        () =>
            instruments.filter(
                (i) =>
                    i.region === 'vietnam' &&
                    i.currency === 'VND' &&
                    i.hasVangTodayHistory &&
                    i.code !== instrument?.code
            ),
        [instruments, instrument?.code]
    )

    const compareInstrument = useMemo(
        () => instruments.find((i) => i.code === compareCode) || null,
        [instruments, compareCode]
    )

    // Tự động xóa so sánh khi chuyển sang mã không phải VND hoặc trùng mã chính
    useEffect(() => {
        if (currency !== 'VND' || !hasHistoryApi || (compareCode && compareCode === instrument?.code)) {
            setCompareCode('')
            setCompareData([])
        }
    }, [currency, hasHistoryApi, instrument?.code, compareCode])

    // Tải lịch sử cho mã so sánh khớp khung ngày
    useEffect(() => {
        if (!compareCode || currency !== 'VND' || !hasHistoryApi) {
            setCompareData([])
            setCompareLoading(false)
            return
        }

        let cancelled = false
        setCompareLoading(true)
        fetchInstrumentHistory(compareCode, selectedDays)
            .then((items) => {
                if (!cancelled) setCompareData(Array.isArray(items) ? items : [])
            })
            .catch(() => {
                if (!cancelled) setCompareData([])
            })
            .finally(() => {
                if (!cancelled) setCompareLoading(false)
            })

        return () => {
            cancelled = true
        }
    }, [compareCode, selectedDays, currency, hasHistoryApi])

    const compareByDate = useMemo(() => {
        const map = new Map()
        for (const item of compareData) {
            if (!item?.dateLabel) continue
            const sellNum = Number(item.sell_price)
            if (Number.isFinite(sellNum) && sellNum > 0) {
                map.set(item.dateLabel, sellNum)
            }
        }
        return map
    }, [compareData])

    const chartData = useMemo(() => {
        if (!data || data.length === 0) return []

        const basePoints = data.map((item) => {
            const d = new Date(item.updated_at)
            const timeLabel = item.dateLabel
                ? item.dateLabel.slice(5)
                : d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
            const buyNum = Number(item.buy_price)
            const sellNum = Number(item.sell_price)
            const compareSell = compareCode && item.dateLabel ? (compareByDate.get(item.dateLabel) ?? null) : null
            return {
                time: timeLabel,
                fullTime: item.dateLabel || d.toLocaleString('vi-VN'),
                buyPrice: Number.isFinite(buyNum) && buyNum > 0 ? buyNum : null,
                sellPrice: Number.isFinite(sellNum) && sellNum > 0 ? sellNum : null,
                compareSell: Number.isFinite(compareSell) && compareSell > 0 ? compareSell : null,
                forecastSell: null,
                isPrediction: false
            }
        })

        if (!showForecast || data.length < 3) {
            return basePoints
        }

        const predictions = calculateTrend(data, 'sell_price')
        if (predictions.length === 0) return basePoints

        const lastRaw = data[data.length - 1]
        const lastReal = basePoints[basePoints.length - 1]
        const lastDateUtc = parseUtcDateLabel(lastRaw?.dateLabel)

        const connectedBase = basePoints.map((pt, idx) =>
            idx === basePoints.length - 1 ? { ...pt, forecastSell: lastReal.sellPrice } : pt
        )

        const forecastPoints = predictions.map((pred, idx) => {
            let timeLabel = `+${idx + 1}*`
            if (hasHistoryApi) {
                if (lastDateUtc !== null) {
                    const md = formatUtcMonthDay(lastDateUtc + (idx + 1) * 86400000)
                    timeLabel = md ? `${md}*` : `+${idx + 1}*`
                } else {
                    const md = formatUtcMonthDay(new Date(pred.updated_at).getTime())
                    timeLabel = md ? `${md}*` : `+${idx + 1}*`
                }
            }
            const predVal = Number(pred.sell_price)
            return {
                time: timeLabel,
                fullTime: `Dự báo phiên +${idx + 1} (tin cậy ~${pred.confidence}%)`,
                buyPrice: null,
                sellPrice: null,
                compareSell: null,
                forecastSell: Number.isFinite(predVal) && predVal > 0 ? predVal : null,
                isPrediction: true
            }
        })

        return [...connectedBase, ...forecastPoints]
    }, [data, showForecast, hasHistoryApi, compareCode, compareByDate])

    // Reset zoom khi đổi mã, khung ngày, hoặc độ dài chuỗi thay đổi
    useEffect(() => {
        setZoomRange({
            startIndex: 0,
            endIndex: Math.max(0, chartData.length - 1)
        })
    }, [instrument?.code, selectedDays, chartData.length])

    // Đảm bảo chỉ số zoom luôn hợp lệ trong [0, chartData.length - 1]
    const clampedZoom = useMemo(() => {
        const maxIdx = Math.max(0, chartData.length - 1)
        const start = Math.max(0, Math.min(Math.trunc(zoomRange.startIndex || 0), maxIdx))
        const end = Math.max(start, Math.min(Math.trunc(zoomRange.endIndex ?? maxIdx), maxIdx))
        return { startIndex: start, endIndex: end }
    }, [chartData.length, zoomRange])

    // Cắt trực tiếp visibleData thay vì để Recharts Brush tự mutate domain gây lệch đường & lỗi SVG NaN
    const visibleData = useMemo(() => {
        if (!chartData.length) return []
        return chartData.slice(clampedZoom.startIndex, clampedZoom.endIndex + 1)
    }, [chartData, clampedZoom])

    const minWindowPoints = Math.min(4, Math.max(1, chartData.length))

    // Zoom in / Zoom out / Reset
    const handleZoomIn = () => {
        if (chartData.length <= 4) return
        setZoomRange(() => {
            const span = clampedZoom.endIndex - clampedZoom.startIndex + 1
            if (span <= minWindowPoints) return clampedZoom
            const step = Math.max(1, Math.floor(span * 0.25))
            const nextStart = Math.min(clampedZoom.endIndex - (minWindowPoints - 1), clampedZoom.startIndex + step)
            return { startIndex: Math.max(0, nextStart), endIndex: clampedZoom.endIndex }
        })
    }

    const handleZoomOut = () => {
        if (chartData.length === 0) return
        setZoomRange(() => {
            const span = clampedZoom.endIndex - clampedZoom.startIndex + 1
            const step = Math.max(1, Math.floor(span * 0.35))
            const nextStart = Math.max(0, clampedZoom.startIndex - step)
            const nextEnd = Math.min(chartData.length - 1, clampedZoom.endIndex + step)
            return { startIndex: nextStart, endIndex: nextEnd }
        })
    }

    const handleResetZoom = () => {
        setZoomRange({ startIndex: 0, endIndex: Math.max(0, chartData.length - 1) })
    }

    // Xử lý kéo thanh scrubber (trái / phải / dịch chuyển vùng) không dùng Recharts Brush
    useEffect(() => {
        const handlePointerMove = (e) => {
            const drag = dragStateRef.current
            const track = trackRef.current
            if (!drag || !track || chartData.length <= 4) return

            const rect = track.getBoundingClientRect()
            if (rect.width <= 0) return

            const maxIdx = chartData.length - 1
            const minGap = minWindowPoints - 1
            const ratio = (e.clientX - rect.left) / rect.width
            const pointerIdx = Math.max(0, Math.min(maxIdx, Math.round(ratio * maxIdx)))

            if (drag.mode === 'left') {
                const nextStart = Math.max(0, Math.min(pointerIdx, drag.originEnd - minGap))
                setZoomRange({ startIndex: nextStart, endIndex: drag.originEnd })
            } else if (drag.mode === 'right') {
                const nextEnd = Math.min(maxIdx, Math.max(pointerIdx, drag.originStart + minGap))
                setZoomRange({ startIndex: drag.originStart, endIndex: nextEnd })
            } else if (drag.mode === 'pan') {
                const deltaPx = e.clientX - drag.startX
                const deltaIdx = Math.round((deltaPx / rect.width) * maxIdx)
                const span = drag.originEnd - drag.originStart
                let nextStart = drag.originStart + deltaIdx
                let nextEnd = nextStart + span
                if (nextStart < 0) {
                    nextStart = 0
                    nextEnd = span
                }
                if (nextEnd > maxIdx) {
                    nextEnd = maxIdx
                    nextStart = maxIdx - span
                }
                setZoomRange({ startIndex: nextStart, endIndex: nextEnd })
            }
        }

        const handlePointerUp = () => {
            dragStateRef.current = null
        }

        window.addEventListener('pointermove', handlePointerMove)
        window.addEventListener('pointerup', handlePointerUp)
        return () => {
            window.removeEventListener('pointermove', handlePointerMove)
            window.removeEventListener('pointerup', handlePointerUp)
        }
    }, [chartData.length, minWindowPoints])

    const startDrag = (mode, e) => {
        e.preventDefault()
        e.stopPropagation()
        dragStateRef.current = {
            mode,
            startX: e.clientX,
            originStart: clampedZoom.startIndex,
            originEnd: clampedZoom.endIndex
        }
    }

    const isZoomed =
        chartData.length > 0 &&
        (clampedZoom.startIndex > 0 || clampedZoom.endIndex < chartData.length - 1)

    // Tính trục Y sát với dữ liệu trong vùng đang zoom để tách rõ các đường
    const yDomain = useMemo(() => {
        if (!visibleData.length) return ['auto', 'auto']

        const vals = []
        for (const pt of visibleData) {
            if (showBuy && Number.isFinite(pt.buyPrice)) vals.push(pt.buyPrice)
            if (showSell && Number.isFinite(pt.sellPrice)) vals.push(pt.sellPrice)
            if (compareCode && Number.isFinite(pt.compareSell)) vals.push(pt.compareSell)
            if (showForecast && Number.isFinite(pt.forecastSell)) vals.push(pt.forecastSell)
        }
        if (vals.length === 0) return ['auto', 'auto']

        const min = Math.min(...vals)
        const max = Math.max(...vals)
        const diff = max - min
        const pad = diff > 0 ? diff * 0.12 : Math.max(min * 0.005, 0.5)
        return [Number((min - pad).toFixed(4)), Number((max + pad).toFixed(4))]
    }, [visibleData, showBuy, showSell, showForecast, compareCode])

    const visibleSpan = useMemo(() => {
        if (Array.isArray(yDomain) && Number.isFinite(yDomain[0]) && Number.isFinite(yDomain[1])) {
            return yDomain[1] - yDomain[0]
        }
        return Infinity
    }, [yDomain])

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
                {compareCode && row.compareSell != null && (
                    <div className="flex items-center justify-between gap-4 py-0.5">
                        <span className="text-neutral-600 flex items-center gap-1.5">
                            <span className="w-2 h-2 bg-[#2563eb] inline-block"></span>
                            {compareInstrument?.shortName || compareCode} (Bán)
                        </span>
                        <span className="font-semibold text-[#2563eb] num-tabular whitespace-nowrap">
                            {formatMoney(row.compareSell, currency)}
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

    const latestRealSell = useMemo(() => {
        for (let i = chartData.length - 1; i >= 0; i--) {
            if (!chartData[i].isPrediction && Number.isFinite(chartData[i].sellPrice)) {
                return chartData[i].sellPrice
            }
        }
        return null
    }, [chartData])

    const renderForecastDot = (props) => {
        const { cx, cy, payload, index } = props
        if (!payload?.isPrediction || !Number.isFinite(cx) || !Number.isFinite(cy)) return null
        return (
            <circle
                key={`fc-dot-${index}`}
                cx={cx}
                cy={cy}
                r={2.5}
                fill="#b45309"
                stroke="#ffffff"
                strokeWidth={1}
            />
        )
    }

    const maxIdx = Math.max(1, chartData.length - 1)
    const leftPct = (clampedZoom.startIndex / maxIdx) * 100
    const rightPct = (clampedZoom.endIndex / maxIdx) * 100
    const widthPct = Math.max(2, rightPct - leftPct)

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

                    {/* Dropdown So sánh thương hiệu Vàng VN */}
                    {currency === 'VND' && hasHistoryApi && comparableInstruments.length > 0 && (
                        <div className="inline-flex items-center gap-1">
                            <select
                                id="chart-compare-select"
                                aria-label="So sánh thương hiệu"
                                value={compareCode}
                                onChange={(e) => setCompareCode(e.target.value)}
                                className={`px-2 py-1 text-xs rounded-[4px] border bg-white focus:outline-none focus:border-[#111827] ${
                                    compareCode
                                        ? 'border-[#93c5fd] bg-[#eff6ff] text-[#1d4ed8] font-medium'
                                        : 'border-[#d1d5db] text-[#4b5563]'
                                }`}
                                title="So sánh với thương hiệu Vàng VN khác"
                            >
                                <option value="">So sánh...</option>
                                {comparableInstruments.map((item) => (
                                    <option key={item.code} value={item.code}>
                                        {item.brand}
                                    </option>
                                ))}
                            </select>
                            {compareLoading && (
                                <span className="text-[11px] text-[#6b7280]">...</span>
                            )}
                        </div>
                    )}

                    {/* Nút Phóng to / Thu nhỏ */}
                    <div className="inline-flex border border-[#d1d5db] rounded-[4px] overflow-hidden">
                        <button
                            onClick={handleZoomIn}
                            disabled={chartData.length <= 4 || (clampedZoom.endIndex - clampedZoom.startIndex + 1) <= minWindowPoints}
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
            <div className="p-3.5">
                {loading ? (
                    <div className="flex items-center justify-center h-[360px]">
                        <p className="text-xs text-[#6b7280]">Đang tải dữ liệu lịch sử...</p>
                    </div>
                ) : visibleData.length === 0 ? (
                    <div className="flex items-center justify-center h-[360px]">
                        <p className="text-xs text-[#6b7280]">
                            Chưa có dữ liệu lịch sử.
                        </p>
                    </div>
                ) : (
                    <>
                        <ResponsiveContainer width="100%" height={355}>
                            <ComposedChart data={visibleData} margin={{ top: 6, right: 12, left: 0, bottom: 2 }}>
                                <defs>
                                    <linearGradient id="fillSellFlat" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor={sellStroke} stopOpacity={0.18} />
                                        <stop offset="65%" stopColor={sellStroke} stopOpacity={0.04} />
                                        <stop offset="100%" stopColor={sellStroke} stopOpacity={0} />
                                    </linearGradient>
                                </defs>

                                <CartesianGrid stroke="#f1f5f9" strokeDasharray="2 2" vertical={false} />
                                <XAxis
                                    dataKey="time"
                                    stroke="#6b7280"
                                    tick={{ fontSize: 11, fontFamily: 'Inter, sans-serif' }}
                                    tickLine={false}
                                    axisLine={{ stroke: '#e5e7eb' }}
                                    tickMargin={6}
                                />
                                <YAxis
                                    stroke="#6b7280"
                                    tick={{ fontSize: 11, fontFamily: 'Inter, sans-serif' }}
                                    tickLine={false}
                                    axisLine={false}
                                    domain={yDomain}
                                    width={72}
                                    tickFormatter={(v) => formatAxisTick(v, currency, visibleSpan)}
                                />
                                <Tooltip
                                    content={<CustomTooltip />}
                                    cursor={{ stroke: '#9ca3af', strokeWidth: 1, strokeDasharray: '3 3' }}
                                />

                                {showSell && Number.isFinite(latestRealSell) && (
                                    <ReferenceLine
                                        y={latestRealSell}
                                        stroke={sellStroke}
                                        strokeOpacity={0.35}
                                        strokeDasharray="3 3"
                                    />
                                )}

                                {showSell && (
                                    <Area
                                        name="Giá Bán ra"
                                        type="monotone"
                                        dataKey="sellPrice"
                                        stroke={sellStroke}
                                        strokeWidth={2}
                                        fill="url(#fillSellFlat)"
                                        dot={false}
                                        activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: sellStroke }}
                                        isAnimationActive={false}
                                        connectNulls
                                    />
                                )}
                                {showBuy && (
                                    <Line
                                        name="Giá Mua vào"
                                        type="monotone"
                                        dataKey="buyPrice"
                                        stroke="#dc2626"
                                        strokeWidth={1.6}
                                        dot={false}
                                        activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: '#dc2626' }}
                                        isAnimationActive={false}
                                        connectNulls
                                    />
                                )}
                                {compareCode && compareData.length > 0 && (
                                    <Line
                                        name={compareInstrument?.brand || 'So sánh'}
                                        type="monotone"
                                        dataKey="compareSell"
                                        stroke="#2563eb"
                                        strokeWidth={1.75}
                                        dot={false}
                                        activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: '#2563eb' }}
                                        isAnimationActive={false}
                                        connectNulls
                                    />
                                )}
                                {showForecast && (
                                    <Line
                                        name="Dự báo"
                                        type="monotone"
                                        dataKey="forecastSell"
                                        stroke="#b45309"
                                        strokeWidth={1.85}
                                        strokeDasharray="4 3"
                                        dot={renderForecastDot}
                                        activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: '#b45309' }}
                                        isAnimationActive={false}
                                        connectNulls
                                    />
                                )}
                            </ComposedChart>
                        </ResponsiveContainer>

                        {/* Thanh kéo chọn vùng phóng to/thu nhỏ phẳng, không lỗi SVG NaN */}
                        {chartData.length > 4 && (
                            <div className="mt-1.5 pl-[72px] pr-3 select-none">
                                <div
                                    ref={trackRef}
                                    className="relative h-5 bg-[#f9fafb] border border-[#e5e7eb] rounded-[3px] overflow-hidden touch-none"
                                >
                                    <div
                                        onPointerDown={(e) => startDrag('pan', e)}
                                        className="absolute top-0 bottom-0 bg-[#e5e7eb]/80 border-x border-[#9ca3af] cursor-grab active:cursor-grabbing flex items-center justify-center"
                                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                        title="Kéo để di chuyển vùng hiển thị"
                                    >
                                        <span className="text-[10px] text-[#4b5563] num-tabular truncate px-2 pointer-events-none">
                                            {visibleData[0]?.time} — {visibleData[visibleData.length - 1]?.time}
                                        </span>

                                        <button
                                            type="button"
                                            aria-label="Điểm bắt đầu vùng phóng to"
                                            onPointerDown={(e) => startDrag('left', e)}
                                            className="absolute left-0 top-0 bottom-0 w-2 bg-[#9ca3af] hover:bg-[#4b5563] cursor-ew-resize"
                                        />
                                        <button
                                            type="button"
                                            aria-label="Điểm kết thúc vùng phóng to"
                                            onPointerDown={(e) => startDrag('right', e)}
                                            className="absolute right-0 top-0 bottom-0 w-2 bg-[#9ca3af] hover:bg-[#4b5563] cursor-ew-resize"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    )
}

export default GoldPriceChart
