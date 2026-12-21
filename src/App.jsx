import React, { useState, useMemo } from 'react'
import { useGold } from './context/GoldContext'
import GoldPriceChart from './components/GoldPriceChart'
import GeminiAnalysis from './components/GeminiAnalysis'
import ProfitCalculator from './components/ProfitCalculator'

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
        loading,
        error,
        handleManualUpdate
    } = useGold()

    const [activeCategory, setActiveCategory] = useState('all')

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

    // Quy đổi Vàng Thế Giới sang VND/lượng (1 lượng = 37.5g = 1.20565 troy oz, chưa thuế/phí)
    const worldConvertedVnd = useMemo(() => {
        if (!xauLive || !usdVndRate) return 0
        return Number(xauLive.sell_price) * 1.20565 * usdVndRate
    }, [xauLive, usdVndRate])

    const sjcWorldGap = useMemo(() => {
        if (!sjcLive || !worldConvertedVnd) return { diff: 0, pct: 0 }
        const diff = Number(sjcLive.sell_price) - worldConvertedVnd
        const pct = (diff / worldConvertedVnd) * 100
        return { diff, pct }
    }, [sjcLive, worldConvertedVnd])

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
                            <span className="w-2 h-2 bg-[#b45309] inline-block"></span>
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
                                    className={`px-3 py-1 text-xs font-medium transition-colors ${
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
                                                <td className="py-2.5 px-2 text-right num-tabular text-[#dc2626] whitespace-nowrap">
                                                    {formatMoney(item.buy_price, item.currency)}
                                                </td>
                                                <td className="py-2.5 px-3 text-right num-tabular font-semibold text-[#047857] whitespace-nowrap">
                                                    {formatMoney(item.sell_price, item.currency)}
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
                    />
                </section>

                {/* Quy đổi Vàng Thế Giới & Chênh lệch SJC */}
                {worldConvertedVnd > 0 && sjcLive && (
                    <section className="desk-panel grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#e5e7eb]">
                        <div className="p-4">
                            <div className="text-xs text-[#6b7280] mb-1">Vàng TG quy đổi (chưa thuế/phí)</div>
                            <div className="text-base sm:text-lg font-bold num-tabular text-[#111827] whitespace-nowrap">
                                {formatMoney(worldConvertedVnd, 'VND')}
                            </div>
                            <div className="text-[11px] text-[#6b7280] num-tabular mt-0.5">
                                {formatMoney(xauLive.sell_price, 'USD')}/oz × 1.20565
                            </div>
                        </div>
                        <div className="p-4">
                            <div className="text-xs text-[#6b7280] mb-1">SJC 9999 bán ra</div>
                            <div className="text-base sm:text-lg font-bold num-tabular text-[#047857] whitespace-nowrap">
                                {formatMoney(sjcLive.sell_price, 'VND')}
                            </div>
                            <div className="text-[11px] text-[#6b7280] mt-0.5">
                                Giá niêm yết trong nước
                            </div>
                        </div>
                        <div className="p-4">
                            <div className="text-xs text-[#6b7280] mb-1">Chênh lệch SJC vs Thế giới</div>
                            <div className={`text-base sm:text-lg font-bold num-tabular whitespace-nowrap ${sjcWorldGap.diff >= 0 ? 'text-[#b45309]' : 'text-[#047857]'}`}>
                                {sjcWorldGap.diff >= 0 ? '+' : ''}{formatMoney(sjcWorldGap.diff, 'VND')}
                            </div>
                            <div className="text-[11px] text-[#6b7280] num-tabular mt-0.5">
                                {sjcWorldGap.diff >= 0 ? 'Cao hơn' : 'Thấp hơn'} {Math.abs(sjcWorldGap.pct).toFixed(2)}%
                            </div>
                        </div>
                        <div className="p-4">
                            <div className="text-xs text-[#6b7280] mb-1">Tỷ giá tham chiếu USD/VND</div>
                            <div className="text-base sm:text-lg font-bold num-tabular text-[#111827] whitespace-nowrap">
                                {Math.round(usdVndRate).toLocaleString('vi-VN')}₫
                            </div>
                            <div className="text-[11px] text-[#6b7280] mt-0.5">
                                Cập nhật tự động
                            </div>
                        </div>
                    </section>
                )}

                {/* Máy tính Lãi / Lỗ danh mục cá nhân */}
                <section>
                    <ProfitCalculator livePrices={livePrices} instruments={instruments} />
                </section>
            </main>
        </div>
    )
}

export default App
