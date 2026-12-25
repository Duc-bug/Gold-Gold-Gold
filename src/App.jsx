import React, { useState, useMemo } from 'react'
import { useGold } from './context/GoldContext'
import GoldPriceChart from './components/GoldPriceChart'
import GeminiAnalysis from './components/GeminiAnalysis'
import ProfitCalculator from './components/ProfitCalculator'
import BrowserPriceAlert from './components/BrowserPriceAlert'

const formatMoney = (value, currency) => {
    const num = Number(value) || 0
    if (num === 0) return '—'
    if (currency === 'VND') {
        return `${Math.round(num).toLocaleString('vi-VN')}₫`
    }
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: num < 100 ? 3 : 2 })}`
}

function App() {
    const {
        instruments,
        livePrices,
        selectedCode,
        setSelectedCode,
        selectedDays,
        setSelectedDays,
        selectedInstrument,
        selectedLivePrice,
        historyData,
        historyLoading,
        lastUpdate,
        usdVndRate,
        customUsdVnd,
        setCustomUsdVnd,
        loading,
        error,
        handleManualUpdate
    } = useGold()

    const [activeCategory, setActiveCategory] = useState('all')
    const [activeToolTab, setActiveToolTab] = useState('portfolio')
    const [localCustomUsdVnd, setLocalCustomUsdVnd] = useState(null)
    const [editingRate, setEditingRate] = useState(false)
    const [rateInput, setRateInput] = useState('')

    const activeCustomRate = typeof setCustomUsdVnd === 'function' ? customUsdVnd : localCustomUsdVnd
    const applyCustomRate = typeof setCustomUsdVnd === 'function' ? setCustomUsdVnd : setLocalCustomUsdVnd
    const effectiveUsdVnd = activeCustomRate && Number(activeCustomRate) > 0 ? Number(activeCustomRate) : usdVndRate

    const visibleInstruments = useMemo(() => {
        return instruments.filter((inst) => {
            if (activeCategory === 'vietnam') return inst.region === 'vietnam'
            if (activeCategory === 'global') return inst.region === 'global' && inst.metal_type === 'gold'
            if (activeCategory === 'silver') return inst.metal_type === 'silver'
            return true
        })
    }, [instruments, activeCategory])

    const xauLive = useMemo(() => livePrices.find((p) => p.code === 'XAUUSD'), [livePrices])
    const xagLive = useMemo(() => livePrices.find((p) => p.code === 'XAGUSD'), [livePrices])
    const sjcLive = useMemo(() => livePrices.find((p) => p.code === 'SJL1L10'), [livePrices])
    const sjcNhanLive = useMemo(() => livePrices.find((p) => p.code === 'SJ9999'), [livePrices])

    // Highlight Giá mua cao nhất / Giá bán tốt nhất cho các thương hiệu Vàng VN
    const { bestVnBuyPrice, bestVnSellPrice } = useMemo(() => {
        const vnGold = livePrices.filter((p) => p.region === 'vietnam' && p.metal_type === 'gold')
        const buys = vnGold.map((p) => Number(p.buy_price)).filter((v) => v > 0)
        const sells = vnGold.map((p) => Number(p.sell_price)).filter((v) => v > 0)
        return {
            bestVnBuyPrice: buys.length > 1 ? Math.max(...buys) : null,
            bestVnSellPrice: sells.length > 1 ? Math.min(...sells) : null
        }
    }, [livePrices])

    // Quy đổi Vàng Thế Giới sang VND/lượng (1 lượng = 37.5g = 1.20565 troy oz, chưa thuế/phí)
    const worldConvertedVnd = useMemo(() => {
        if (!xauLive || !effectiveUsdVnd) return 0
        return Number(xauLive.sell_price) * 1.20565 * effectiveUsdVnd
    }, [xauLive, effectiveUsdVnd])

    const sjcWorldGap = useMemo(() => {
        if (!sjcLive || !worldConvertedVnd) return { diff: 0, pct: 0 }
        const diff = Number(sjcLive.sell_price) - worldConvertedVnd
        const pct = (diff / worldConvertedVnd) * 100
        return { diff, pct }
    }, [sjcLive, worldConvertedVnd])

    const sjcNhanWorldGap = useMemo(() => {
        if (!sjcNhanLive || !worldConvertedVnd) return { diff: 0, pct: 0 }
        const diff = Number(sjcNhanLive.sell_price) - worldConvertedVnd
        const pct = (diff / worldConvertedVnd) * 100
        return { diff, pct }
    }, [sjcNhanLive, worldConvertedVnd])

    // Quy đổi Bạc Thế Giới (XAG/USD) sang VND/lượng & VND/kg (1 kg = 32.1507466 troy oz)
    const silverConverted = useMemo(() => {
        if (!xagLive || !effectiveUsdVnd) return { perLuong: 0, perKg: 0 }
        const spot = Number(xagLive.sell_price) || 0
        return {
            perLuong: spot * 1.20565 * effectiveUsdVnd,
            perKg: spot * 32.1507466 * effectiveUsdVnd
        }
    }, [xagLive, effectiveUsdVnd])

    const handleSaveCustomRate = (e) => {
        e.preventDefault()
        const parsed = parseFloat(rateInput)
        if (Number.isFinite(parsed) && parsed > 10000 && parsed < 100000) {
            applyCustomRate(Math.round(parsed))
            setEditingRate(false)
        }
    }

    const latest = useMemo(() => {
        if (selectedLivePrice) {
            return {
                buy: Number(selectedLivePrice.buy_price) || 0,
                sell: Number(selectedLivePrice.sell_price) || 0,
                brand: selectedLivePrice.brand,
                currency: selectedLivePrice.currency,
                changeBuyVal: Number(selectedLivePrice.change_buy) || 0,
                changeSellVal: Number(selectedLivePrice.change_sell) || 0
            }
        }
        return {
            buy: 0,
            sell: 0,
            brand: selectedInstrument?.brand || 'SJC 9999',
            currency: selectedInstrument?.currency || 'VND',
            changeBuyVal: 0,
            changeSellVal: 0
        }
    }, [selectedLivePrice, selectedInstrument])

    const calculateChangePct = (priceField, directChange) => {
        const currentPrice = priceField === 'buy_price' ? latest.buy : latest.sell
        if (directChange && currentPrice > 0) {
            const prev = currentPrice - directChange
            if (prev > 0) return (directChange / prev) * 100
        }
        if (historyData && historyData.length >= 2) {
            const last = Number(historyData[historyData.length - 1][priceField]) || 0
            const prev = Number(historyData[historyData.length - 2][priceField]) || 0
            if (prev > 0) return ((last - prev) / prev) * 100
        }
        return 0
    }

    const buyChange = calculateChangePct('buy_price', latest.changeBuyVal)
    const sellChange = calculateChangePct('sell_price', latest.changeSellVal)
    const spreadValue = Math.max(0, latest.sell - latest.buy)
    const spreadPct = latest.sell > 0 ? (spreadValue / latest.sell) * 100 : 0

    return (
        <div className="min-h-screen bg-[#f5f6f8] text-[#111827]">
            {/* Light Editorial Header đồng bộ với nền sáng */}
            <header className="bg-white border-b border-[#e5e7eb] border-t-2 border-t-[#b45309] sticky top-0 z-40">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                            <img
                                src="/logo-192.png"
                                alt="GoldSA"
                                className="w-7 h-7 rounded-[4px] object-cover"
                            />
                            <span className="text-base font-bold tracking-tight text-[#111827]">GoldSA</span>
                        </div>
                        <span className="hidden lg:inline text-xs text-[#6b7280] border-l border-[#e5e7eb] pl-4">
                            Thị trường Vàng &amp; Bạc trực tuyến
                        </span>
                    </div>

                    {/* Giá tham chiếu nhanh Thế giới trên Header */}
                    <div className="hidden md:flex items-center gap-5 text-xs">
                        {xauLive && (
                            <button
                                onClick={() => setSelectedCode('XAUUSD')}
                                className="flex items-center gap-1.5 hover:text-[#b45309] transition-colors"
                            >
                                <span className="text-[#6b7280] font-medium">XAU/USD</span>
                                <span className="font-semibold num-tabular text-[#111827]">
                                    {formatMoney(xauLive.sell_price, 'USD')}
                                </span>
                            </button>
                        )}
                        {xagLive && (
                            <button
                                onClick={() => setSelectedCode('XAGUSD')}
                                className="flex items-center gap-1.5 hover:text-[#b45309] transition-colors"
                            >
                                <span className="text-[#6b7280] font-medium">XAG/USD</span>
                                <span className="font-semibold num-tabular text-[#111827]">
                                    {formatMoney(xagLive.sell_price, 'USD')}
                                </span>
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-3">
                        {lastUpdate && (
                            <span className="text-xs text-[#6b7280] num-tabular hidden sm:inline">
                                {lastUpdate.toLocaleTimeString('vi-VN')}
                            </span>
                        )}
                        <button
                            onClick={() => handleManualUpdate(false)}
                            disabled={loading}
                            className="desk-btn-primary text-xs"
                        >
                            {loading ? 'Đang tải...' : 'Cập nhật'}
                        </button>
                    </div>
                </div>
            </header>

            {/* Main Container */}
            <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
                {error && (
                    <div className="p-3 bg-[#fef2f2] border border-[#fecaca] text-xs text-[#dc2626] rounded-[4px]">
                        Không thể tải dữ liệu thị trường: {error}
                    </div>
                )}

                {/* Thanh chọn nhanh các mã */}
                <section className="desk-panel">
                    <div className="px-4 py-2.5 border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#374151]">
                            Danh mục theo dõi
                        </span>
                        <div className="max-w-full overflow-x-auto">
                            <div className="inline-flex border border-[#d1d5db] rounded-[4px] overflow-hidden">
                                {[
                                    { id: 'all', label: 'Tất cả' },
                                    { id: 'vietnam', label: 'Vàng VN' },
                                    { id: 'global', label: 'Vàng thế giới' },
                                    { id: 'silver', label: 'Bạc thế giới' }
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveCategory(tab.id)}
                                        className={`px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                                            activeCategory === tab.id
                                                ? 'bg-[#111827] text-white'
                                                : 'bg-white text-[#4b5563] hover:bg-[#f3f4f6]'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 divide-x divide-y divide-[#e5e7eb]">
                        {visibleInstruments.map((inst) => {
                            const p = livePrices.find((item) => item.code === inst.code)
                            const active = selectedCode === inst.code
                            return (
                                <button
                                    key={inst.code}
                                    onClick={() => setSelectedCode(inst.code)}
                                    className={`text-left px-3.5 py-2.5 transition-colors ${
                                        active
                                            ? 'bg-[#fffbeb] shadow-[inset_3px_0_0_#b45309]'
                                            : 'bg-white hover:bg-[#f9fafb]'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                        <span className={`text-xs font-semibold truncate ${active ? 'text-[#92400e]' : 'text-[#111827]'}`}>
                                            {inst.shortName}
                                        </span>
                                        <span className="text-[11px] text-[#9ca3af] font-medium">
                                            {inst.currency}
                                        </span>
                                    </div>
                                    <div className="text-sm font-bold num-tabular text-[#111827] whitespace-nowrap">
                                        {p ? formatMoney(p.sell_price, p.currency) : '—'}
                                    </div>
                                    <div className="text-xs text-[#6b7280] num-tabular whitespace-nowrap mt-0.5">
                                        Mua {p ? formatMoney(p.buy_price, p.currency) : '—'}
                                    </div>
                                </button>
                            )
                        })}
                    </div>
                </section>

                {/* Khu vực chính: Trái (Chỉ số + Biểu đồ) | Phải (Bảng giá tổng hợp) */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-8 space-y-5">
                        {/* Dải số liệu liền khối */}
                        <div className="desk-panel grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#e5e7eb]">
                            <div className="p-4">
                                <div className="text-xs text-[#6b7280] mb-1">Giá mua vào</div>
                                <div className="text-lg sm:text-xl font-bold num-tabular text-[#dc2626] whitespace-nowrap">
                                    {formatMoney(latest.buy, latest.currency)}
                                </div>
                                <div className={`text-xs font-medium num-tabular mt-1 ${buyChange >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                    {buyChange >= 0 ? '+' : ''}{buyChange.toFixed(2)}%
                                </div>
                            </div>

                            <div className="p-4">
                                <div className="text-xs text-[#6b7280] mb-1">Giá bán ra</div>
                                <div className="text-lg sm:text-xl font-bold num-tabular text-[#047857] whitespace-nowrap">
                                    {formatMoney(latest.sell, latest.currency)}
                                </div>
                                <div className={`text-xs font-medium num-tabular mt-1 ${sellChange >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                    {sellChange >= 0 ? '+' : ''}{sellChange.toFixed(2)}%
                                </div>
                            </div>

                            <div className="p-4">
                                <div className="text-xs text-[#6b7280] mb-1">Chênh lệch (Spread)</div>
                                <div className="text-lg sm:text-xl font-bold num-tabular text-[#111827] whitespace-nowrap">
                                    {formatMoney(spreadValue, latest.currency)}
                                </div>
                                <div className="text-xs num-tabular text-[#6b7280] mt-1">
                                    {spreadPct.toFixed(2)}% giá bán
                                </div>
                            </div>

                            <div className="p-4">
                                <div className="text-xs text-[#6b7280] mb-1">Khung dữ liệu</div>
                                <div className="text-lg sm:text-xl font-bold num-tabular text-[#111827] whitespace-nowrap">
                                    {historyData.length} phiên
                                </div>
                                <div className="text-xs text-[#6b7280] mt-1 truncate">
                                    {selectedInstrument?.shortName}
                                </div>
                            </div>
                        </div>

                        {/* Biểu đồ chính */}
                        <GoldPriceChart
                            data={historyData}
                            instrument={selectedInstrument}
                            instruments={instruments}
                            selectedDays={selectedDays}
                            onDaysChange={setSelectedDays}
                            loading={historyLoading}
                        />
                    </div>

                    {/* Bảng giá tổng hợp bên phải — whitespace-nowrap tránh rớt chữ ₫ */}
                    <div className="lg:col-span-4 desk-panel">
                        <div className="px-4 py-3 border-b border-[#e5e7eb] flex items-center justify-between">
                            <h2 className="text-sm font-semibold text-[#111827]">Bảng giá trực tiếp</h2>
                            <span className="text-xs text-[#6b7280] num-tabular">
                                {livePrices.length} mã
                            </span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b border-[#e5e7eb] bg-[#f9fafb] text-[#6b7280]">
                                        <th className="py-2.5 px-3 text-left font-medium">Loại</th>
                                        <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">Mua vào</th>
                                        <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Bán ra</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#f3f4f6]">
                                    {livePrices.map((item) => {
                                        const isSelected = selectedCode === item.code
                                        const isVnGold = item.region === 'vietnam' && item.metal_type === 'gold'
                                        const isBestBuy = isVnGold && bestVnBuyPrice != null && Number(item.buy_price) === bestVnBuyPrice
                                        const isBestSell = isVnGold && bestVnSellPrice != null && Number(item.sell_price) === bestVnSellPrice
                                        return (
                                            <tr
                                                key={item.code}
                                                onClick={() => setSelectedCode(item.code)}
                                                className={`cursor-pointer transition-colors ${
                                                    isSelected
                                                        ? 'bg-[#fffbeb]'
                                                        : 'hover:bg-[#f9fafb]'
                                                }`}
                                            >
                                                <td className="py-2.5 px-3">
                                                    <div className={`font-medium leading-tight ${isSelected ? 'text-[#92400e] font-semibold' : 'text-[#111827]'}`}>
                                                        {item.brand}
                                                    </div>
                                                    <div className="text-[11px] text-[#9ca3af]">
                                                        {item.code}
                                                    </div>
                                                </td>
                                                <td className="py-2.5 px-2 text-right num-tabular text-[#dc2626] whitespace-nowrap align-top">
                                                    <div>{formatMoney(item.buy_price, item.currency)}</div>
                                                    {isBestBuy && (
                                                        <div className="text-[10px] font-medium text-[#b45309] leading-tight mt-0.5">
                                                            Mua cao nhất
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-2.5 px-3 text-right num-tabular font-semibold text-[#047857] whitespace-nowrap align-top">
                                                    <div>{formatMoney(item.sell_price, item.currency)}</div>
                                                    {isBestSell && (
                                                        <div className="text-[10px] font-medium text-[#047857] leading-tight mt-0.5">
                                                            Bán tốt nhất
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>

                {/* Nhận định & Dự đoán tự động */}
                <section>
                    <GeminiAnalysis
                        livePrices={livePrices}
                        selectedInstrument={selectedInstrument}
                        historyData={historyData}
                        historyLoading={historyLoading}
                    />
                </section>

                {/* Quy đổi Vàng & Bạc Thế Giới & Chênh lệch SJC */}
                {worldConvertedVnd > 0 && (
                    <section className="desk-panel grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#e5e7eb]">
                        <div className="p-3.5">
                            <div className="text-xs text-[#6b7280] mb-1">Vàng TG quy đổi</div>
                            <div className="text-base font-bold num-tabular text-[#111827] whitespace-nowrap">
                                {formatMoney(worldConvertedVnd, 'VND')}
                            </div>
                            <div className="text-[11px] text-[#6b7280] num-tabular mt-0.5">
                                {formatMoney(xauLive.sell_price, 'USD')}/oz
                            </div>
                        </div>

                        <div className="p-3.5">
                            <div className="text-xs text-[#6b7280] mb-1">SJC 9999 vs TG</div>
                            {sjcLive ? (
                                <>
                                    <div className={`text-base font-bold num-tabular whitespace-nowrap ${sjcWorldGap.diff >= 0 ? 'text-[#b45309]' : 'text-[#047857]'}`}>
                                        {sjcWorldGap.diff >= 0 ? '+' : ''}{formatMoney(sjcWorldGap.diff, 'VND')}
                                    </div>
                                    <div className="text-[11px] text-[#6b7280] num-tabular mt-0.5">
                                        {sjcWorldGap.diff >= 0 ? '+' : ''}{sjcWorldGap.pct.toFixed(2)}%
                                    </div>
                                </>
                            ) : (
                                <div className="text-sm text-[#9ca3af]">—</div>
                            )}
                        </div>

                        <div className="p-3.5">
                            <div className="text-xs text-[#6b7280] mb-1">SJC Nhẫn vs TG</div>
                            {sjcNhanLive ? (
                                <>
                                    <div className={`text-base font-bold num-tabular whitespace-nowrap ${sjcNhanWorldGap.diff >= 0 ? 'text-[#b45309]' : 'text-[#047857]'}`}>
                                        {sjcNhanWorldGap.diff >= 0 ? '+' : ''}{formatMoney(sjcNhanWorldGap.diff, 'VND')}
                                    </div>
                                    <div className="text-[11px] text-[#6b7280] num-tabular mt-0.5">
                                        {sjcNhanWorldGap.diff >= 0 ? '+' : ''}{sjcNhanWorldGap.pct.toFixed(2)}%
                                    </div>
                                </>
                            ) : (
                                <div className="text-sm text-[#9ca3af]">—</div>
                            )}
                        </div>

                        <div className="p-3.5">
                            <div className="text-xs text-[#6b7280] mb-1">Bạc TG quy đổi</div>
                            {silverConverted.perLuong > 0 ? (
                                <>
                                    <div className="text-base font-bold num-tabular text-[#0369a1] whitespace-nowrap">
                                        {formatMoney(silverConverted.perLuong, 'VND')}<span className="text-xs font-normal text-[#6b7280]">/lượng</span>
                                    </div>
                                    <div className="text-[11px] text-[#6b7280] num-tabular mt-0.5 whitespace-nowrap">
                                        {(silverConverted.perKg / 1000000).toFixed(1)}Tr/kg
                                    </div>
                                </>
                            ) : (
                                <div className="text-sm text-[#9ca3af]">—</div>
                            )}
                        </div>

                        <div className="p-3.5">
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-xs text-[#6b7280]">Tỷ giá USD/VND</span>
                                {!editingRate && (
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setRateInput(String(Math.round(effectiveUsdVnd)))
                                                setEditingRate(true)
                                            }}
                                            className="text-[11px] text-[#4b5563] hover:text-[#111827] underline"
                                        >
                                            Sửa
                                        </button>
                                        {activeCustomRate && (
                                            <button
                                                type="button"
                                                onClick={() => applyCustomRate(null)}
                                                className="text-[11px] text-[#b45309] hover:text-[#92400e] underline"
                                            >
                                                Mặc định
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            {editingRate ? (
                                <form onSubmit={handleSaveCustomRate} className="flex items-center gap-1.5 mt-1">
                                    <input
                                        type="number"
                                        step="1"
                                        min="10000"
                                        max="100000"
                                        value={rateInput}
                                        onChange={(e) => setRateInput(e.target.value)}
                                        className="w-24 px-2 py-1 text-xs num-tabular bg-white border border-[#d1d5db] rounded-[3px] focus:outline-none focus:border-[#111827]"
                                        autoFocus
                                    />
                                    <button type="submit" className="px-2 py-1 text-[11px] font-medium bg-[#111827] text-white rounded-[3px]">
                                        Lưu
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setEditingRate(false)}
                                        className="px-1.5 py-1 text-[11px] text-[#6b7280] hover:text-[#111827]"
                                    >
                                        Hủy
                                    </button>
                                </form>
                            ) : (
                                <>
                                    <div className="text-base font-bold num-tabular text-[#111827] whitespace-nowrap">
                                        {Math.round(effectiveUsdVnd).toLocaleString('vi-VN')}₫
                                    </div>
                                    {activeCustomRate && (
                                        <div className="text-[11px] text-[#b45309] mt-0.5">
                                            Tùy chỉnh
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </section>
                )}

                {/* Công cụ cá nhân: Danh mục Lãi/Lỗ & Cảnh báo giá (1 khung tab gọn) */}
                <section className="desk-panel">
                    <div className="px-5 border-b border-[#e5e7eb] flex items-center gap-6">
                        <button
                            type="button"
                            onClick={() => setActiveToolTab('portfolio')}
                            className={`py-3 text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap ${
                                activeToolTab === 'portfolio'
                                    ? 'border-[#111827] text-[#111827]'
                                    : 'border-transparent text-[#6b7280] hover:text-[#111827]'
                            }`}
                        >
                            Danh mục Lãi/Lỗ
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveToolTab('alerts')}
                            className={`py-3 text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap ${
                                activeToolTab === 'alerts'
                                    ? 'border-[#111827] text-[#111827]'
                                    : 'border-transparent text-[#6b7280] hover:text-[#111827]'
                            }`}
                        >
                            Cảnh báo giá
                        </button>
                    </div>

                    <div className={activeToolTab === 'portfolio' ? '' : 'hidden'}>
                        <ProfitCalculator
                            livePrices={livePrices}
                            instruments={instruments}
                            usdVndRate={effectiveUsdVnd}
                            embedded
                        />
                    </div>
                    <div className={activeToolTab === 'alerts' ? '' : 'hidden'}>
                        <BrowserPriceAlert
                            livePrices={livePrices}
                            instruments={instruments}
                            embedded
                        />
                    </div>
                </section>
            </main>
        </div>
    )
}

export default App
