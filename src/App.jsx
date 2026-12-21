import React, { useState, useMemo } from 'react'
import { useGold } from './context/GoldContext'
import GoldPriceChart from './components/GoldPriceChart'
import GeminiAnalysis from './components/GeminiAnalysis'

const formatMoney = (value, currency) => {
    const num = Number(value) || 0
    if (num === 0) return '—'
    if (currency === 'VND') {
        return `${Math.round(num).toLocaleString('vi-VN')} ₫`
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
        <div className="min-h-screen bg-[#f6f6f3] text-[#121417]">
            {/* Top Bar tối giản — không Login / Sign Up */}
            <header className="bg-[#121417] text-white border-b border-neutral-800 sticky top-0 z-40">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 h-13 py-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <span className="text-base font-bold tracking-tight text-white">GoldSA</span>
                        <span className="hidden sm:inline text-xs text-neutral-400 border-l border-neutral-700 pl-3">
                            Bảng giá Vàng Việt Nam &amp; Kim loại quý Thế giới
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        {lastUpdate && (
                            <span className="text-xs text-neutral-400 num-mono hidden sm:inline">
                                Cập nhật {lastUpdate.toLocaleTimeString('vi-VN')}
                            </span>
                        )}
                        <button
                            onClick={() => handleManualUpdate(false)}
                            disabled={loading}
                            className="px-3 py-1.5 text-xs font-medium bg-white text-[#121417] hover:bg-neutral-200 rounded-[3px] transition-colors disabled:opacity-50"
                        >
                            {loading ? 'Đang tải...' : 'Cập nhật'}
                        </button>
                    </div>
                </div>
            </header>

            {/* Main Container */}
            <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
                {error && (
                    <div className="p-3 bg-[#fef2f2] border border-[#fecaca] text-xs text-[#b91c1c] rounded-[3px]">
                        Không thể tải dữ liệu thị trường: {error}
                    </div>
                )}

                {/* Thanh lọc & chọn nhanh các mã */}
                <section className="desk-panel">
                    <div className="px-4 py-2.5 border-b border-[#e2e2dc] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#4b5260]">
                            Thị trường theo dõi
                        </span>
                        <div className="inline-flex border border-[#c8c8c0] rounded-[3px] overflow-hidden">
                            {[
                                { id: 'all', label: 'Tất cả' },
                                { id: 'vietnam', label: 'Vàng VN' },
                                { id: 'global', label: 'Vàng thế giới' },
                                { id: 'silver', label: 'Bạc thế giới' }
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveCategory(tab.id)}
                                    className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                                        activeCategory === tab.id
                                            ? 'bg-[#121417] text-white'
                                            : 'bg-white text-[#4b5260] hover:bg-[#f1f1ed]'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 divide-x divide-y divide-[#e2e2dc]">
                        {visibleInstruments.map((inst) => {
                            const p = livePrices.find((item) => item.code === inst.code)
                            const active = selectedCode === inst.code
                            return (
                                <button
                                    key={inst.code}
                                    onClick={() => setSelectedCode(inst.code)}
                                    className={`text-left px-3.5 py-2.5 transition-colors ${
                                        active
                                            ? 'bg-[#fef9e7] border-l-2 border-l-[#a16207]'
                                            : 'bg-white hover:bg-[#f9f9f6]'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                        <span className={`text-xs font-semibold truncate ${active ? 'text-[#92400e]' : 'text-[#121417]'}`}>
                                            {inst.shortName}
                                        </span>
                                        <span className="text-[10px] text-[#7c8391] num-mono">
                                            {inst.currency}
                                        </span>
                                    </div>
                                    <div className="text-sm font-semibold num-mono text-[#121417]">
                                        {p ? formatMoney(p.sell_price, p.currency) : '—'}
                                    </div>
                                    <div className="text-[11px] text-[#7c8391] num-mono">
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
                        {/* Thanh số liệu liền khối — thay thế các card bo tròn pastel */}
                        <div className="desk-panel grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#e2e2dc]">
                            <div className="p-4">
                                <div className="text-xs text-[#7c8391] mb-1">Giá mua vào</div>
                                <div className="text-xl font-bold num-mono text-[#b91c1c]">
                                    {formatMoney(latest.buy, latest.currency)}
                                </div>
                                <div className={`text-xs num-mono mt-1 ${buyChange >= 0 ? 'text-[#0f766e]' : 'text-[#b91c1c]'}`}>
                                    {buyChange >= 0 ? '+' : ''}{buyChange.toFixed(2)}%
                                </div>
                            </div>

                            <div className="p-4">
                                <div className="text-xs text-[#7c8391] mb-1">Giá bán ra</div>
                                <div className="text-xl font-bold num-mono text-[#0f766e]">
                                    {formatMoney(latest.sell, latest.currency)}
                                </div>
                                <div className={`text-xs num-mono mt-1 ${sellChange >= 0 ? 'text-[#0f766e]' : 'text-[#b91c1c]'}`}>
                                    {sellChange >= 0 ? '+' : ''}{sellChange.toFixed(2)}%
                                </div>
                            </div>

                            <div className="p-4">
                                <div className="text-xs text-[#7c8391] mb-1">Chênh lệch (Spread)</div>
                                <div className="text-xl font-bold num-mono text-[#121417]">
                                    {formatMoney(spreadValue, latest.currency)}
                                </div>
                                <div className="text-xs num-mono text-[#7c8391] mt-1">
                                    {spreadPct.toFixed(2)}% giá bán
                                </div>
                            </div>

                            <div className="p-4">
                                <div className="text-xs text-[#7c8391] mb-1">Dữ liệu biểu đồ</div>
                                <div className="text-xl font-bold num-mono text-[#121417]">
                                    {historyData.length} phiên
                                </div>
                                <div className="text-xs text-[#7c8391] mt-1 truncate">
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

                    {/* Bảng giá tổng hợp bên phải */}
                    <div className="lg:col-span-4 desk-panel">
                        <div className="px-4 py-3 border-b border-[#e2e2dc] flex items-center justify-between">
                            <h2 className="text-sm font-semibold text-[#121417]">Bảng giá trực tiếp</h2>
                            <span className="text-[11px] text-[#7c8391] num-mono">
                                {livePrices.length} mã
                            </span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b border-[#e2e2dc] bg-[#f9f9f6] text-[#7c8391]">
                                        <th className="py-2.5 px-3 text-left font-medium">Loại</th>
                                        <th className="py-2.5 px-2 text-right font-medium">Mua vào</th>
                                        <th className="py-2.5 px-3 text-right font-medium">Bán ra</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#ecece7]">
                                    {livePrices.map((item) => {
                                        const isSelected = selectedCode === item.code
                                        return (
                                            <tr
                                                key={item.code}
                                                onClick={() => setSelectedCode(item.code)}
                                                className={`cursor-pointer transition-colors ${
                                                    isSelected
                                                        ? 'bg-[#fef9e7]'
                                                        : 'hover:bg-[#f9f9f6]'
                                                }`}
                                            >
                                                <td className="py-2.5 px-3">
                                                    <div className={`font-medium ${isSelected ? 'text-[#92400e] font-semibold' : 'text-[#121417]'}`}>
                                                        {item.brand}
                                                    </div>
                                                    <div className="text-[10px] text-[#7c8391] num-mono">
                                                        {item.code}
                                                    </div>
                                                </td>
                                                <td className="py-2.5 px-2 text-right num-mono text-[#b91c1c]">
                                                    {formatMoney(item.buy_price, item.currency)}
                                                </td>
                                                <td className="py-2.5 px-3 text-right num-mono font-semibold text-[#0f766e]">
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

                {/* Bộ phân tích kỹ thuật Local (Free) + Trợ lý AI (Gemini / Groq / Ollama) */}
                <section>
                    <GeminiAnalysis
                        livePrices={livePrices}
                        selectedInstrument={selectedInstrument}
                        historyData={historyData}
                    />
                </section>
            </main>
        </div>
    )
}

export default App
