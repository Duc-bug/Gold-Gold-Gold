import React, { useMemo, useState } from 'react'
import {
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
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
        return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Math.round(num))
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
                ? item.dateLabel.slice(5) // MM-DD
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

        // Nối điểm cuối thực tế với đường dự báo để đường liền mạch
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
                fullTime: `Dự báo #${idx + 1} (độ tin cậy ~${pred.confidence}%)`,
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
            <div className="glass-card p-4 border border-gold-500/40 shadow-xl">
                <p className="text-xs mb-2 font-medium" style={{ color: 'var(--text-tertiary)' }}>
                    {row.fullTime}
                </p>
                {row.buyPrice != null && (
                    <div className="mb-1.5">
                        <p className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                            <span className="w-2 h-2 rounded-full bg-red-500"></span>
                            Giá Mua vào
                        </p>
                        <p className="text-base font-bold text-red-500">
                            {formatMoney(row.buyPrice, currency)}
                        </p>
                    </div>
                )}
                {row.sellPrice != null && (
                    <div className="mb-1.5">
                        <p className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                            Giá Bán ra
                        </p>
                        <p className="text-base font-bold text-emerald-500">
                            {formatMoney(row.sellPrice, currency)}
                        </p>
                    </div>
                )}
                {row.forecastSell != null && row.isPrediction && (
                    <div>
                        <p className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                            Dự báo xu hướng (Bán ra)
                        </p>
                        <p className="text-base font-bold text-amber-400">
                            {formatMoney(row.forecastSell, currency)}
                        </p>
                    </div>
                )}
            </div>
        )
    }

    return (
        <div className="glass-card p-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                <div>
                    <h2
                        className="text-xl md:text-2xl font-bold mb-1 flex items-center gap-2"
                        style={{ color: 'var(--text-primary)', fontFamily: 'Poppins, Inter, sans-serif' }}
                    >
                        <span>{isSilver ? '🥈' : '📊'}</span>
                        <span>Biểu đồ {instrument?.brand || 'Giá Vàng'}</span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500">
                            {currency}
                        </span>
                    </h2>
                    <p className="text-xs md:text-sm" style={{ color: 'var(--text-tertiary)' }}>
                        {hasHistoryApi
                            ? `Lịch sử ${selectedDays} ngày gần nhất — tách riêng từng thương hiệu`
                            : 'Theo dõi trực tiếp theo từng phút (lịch sử dài ngày sẽ tự lưu khi bật Cron Supabase)'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {hasHistoryApi && onDaysChange && (
                        <div className="inline-flex rounded-lg bg-slate-800/10 p-1 border border-slate-300/30">
                            {[7, 14, 30].map((d) => (
                                <button
                                    key={d}
                                    onClick={() => onDaysChange(d)}
                                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                                        selectedDays === d
                                            ? 'bg-amber-500 text-slate-900 shadow'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    {d}N
                                </button>
                            ))}
                        </div>
                    )}

                    <button
                        onClick={() => setShowForecast((v) => !v)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                            showForecast
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-600'
                                : 'bg-transparent border-slate-300/40 text-slate-500'
                        }`}
                    >
                        {showForecast ? '📈 Đang bật dự báo' : '📈 Bật dự báo'}
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="flex items-center justify-center min-h-[360px]">
                    <div className="text-center">
                        <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                        <p className="text-sm text-gray-400">Đang tải dữ liệu biểu đồ...</p>
                    </div>
                </div>
            ) : chartData.length === 0 ? (
                <div className="flex items-center justify-center min-h-[360px]">
                    <p className="text-gray-400 text-sm">Chưa có dữ liệu cho mã này. Bấm "Cập Nhật Ngay" để lấy giá mới nhất.</p>
                </div>
            ) : (
                <ResponsiveContainer width="100%" height={380}>
                    <ComposedChart data={chartData} margin={{ top: 10, right: 24, left: 10, bottom: 10 }}>
                        <defs>
                            <linearGradient id="colorBuy" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.25} />
                                <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="colorSell" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={isSilver ? '#38bdf8' : '#10b981'} stopOpacity={0.28} />
                                <stop offset="95%" stopColor={isSilver ? '#38bdf8' : '#10b981'} stopOpacity={0} />
                            </linearGradient>
                        </defs>

                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis
                            dataKey="time"
                            stroke="#64748b"
                            style={{ fontSize: '12px' }}
                            tickMargin={8}
                        />
                        <YAxis
                            stroke="#64748b"
                            style={{ fontSize: '12px' }}
                            domain={['auto', 'auto']}
                            width={72}
                            tickFormatter={(v) => formatAxisTick(v, currency)}
                        />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend />

                        <Area
                            name="Giá Mua vào"
                            type="monotone"
                            dataKey="buyPrice"
                            stroke="#ef4444"
                            strokeWidth={2.5}
                            fill="url(#colorBuy)"
                            dot={{ r: 3 }}
                            activeDot={{ r: 5 }}
                            connectNulls
                        />
                        <Area
                            name="Giá Bán ra"
                            type="monotone"
                            dataKey="sellPrice"
                            stroke={isSilver ? '#0284c7' : '#10b981'}
                            strokeWidth={2.5}
                            fill="url(#colorSell)"
                            dot={{ r: 3 }}
                            activeDot={{ r: 5 }}
                            connectNulls
                        />
                        {showForecast && (
                            <Line
                                name="Dự báo xu hướng"
                                type="monotone"
                                dataKey="forecastSell"
                                stroke="#f59e0b"
                                strokeWidth={2.5}
                                strokeDasharray="6 4"
                                dot={{ r: 4, fill: '#f59e0b' }}
                                connectNulls
                            />
                        )}
                    </ComposedChart>
                </ResponsiveContainer>
            )}
        </div>
    )
}

export default GoldPriceChart
