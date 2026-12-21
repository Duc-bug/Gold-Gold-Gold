import React, { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { useGold } from './context/GoldContext'
import GoldPriceChart from './components/GoldPriceChart'
import PriceCard from './components/PriceCard'
import StatCard from './components/StatCard'
import PriceAlertForm from './components/PriceAlertForm'
import GeminiAnalysis from './components/GeminiAnalysis'

const formatTableMoney = (value, currency) => {
    const num = Number(value) || 0
    if (currency === 'VND') {
        return `${Math.round(num).toLocaleString('vi-VN')}₫`
    }
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: num < 100 ? 3 : 2 })}`
}

function App() {
    const { user, profile, signOut } = useAuth()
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

    const navigate = useNavigate()
    const [activeCategory, setActiveCategory] = useState('all') // 'all' | 'vietnam' | 'global' | 'silver'

    useEffect(() => {
        if ('Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission()
        }
    }, [])

    const filteredLivePrices = useMemo(() => {
        if (activeCategory === 'vietnam') {
            return livePrices.filter((p) => p.region === 'vietnam')
        }
        if (activeCategory === 'global') {
            return livePrices.filter((p) => p.region === 'global' && p.metal_type === 'gold')
        }
        if (activeCategory === 'silver') {
            return livePrices.filter((p) => p.metal_type === 'silver')
        }
        return livePrices
    }, [livePrices, activeCategory])

    // Giá hiện tại của đúng mã đang chọn (không trộn giữa các thương hiệu)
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
            brand: selectedInstrument?.brand || 'N/A',
            currency: selectedInstrument?.currency || 'VND',
            changeBuyVal: 0,
            changeSellVal: 0
        }
    }, [selectedLivePrice, selectedInstrument])

    // Tính % thay đổi chính xác từ cùng 1 thương hiệu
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

    return (
        <div className="min-h-screen">
            {/* Navigation Header */}
            <nav className="bg-slate-900 border-b border-white/10 sticky top-0 z-50 shadow-md">
                <div className="max-w-7xl mx-auto px-6 py-4">
                    <div className="flex items-center justify-between">
                        <Link to="/" className="text-2xl font-bold text-white hover:text-gold-200 transition-colors flex items-center gap-2">
                            <span>🪙</span>
                            <span>GoldSA</span>
                        </Link>

                        <div className="flex items-center gap-4">
                            <Link to="/" className="text-white/80 hover:text-white transition-colors font-medium">
                                Home
                            </Link>

                            {user ? (
                                <>
                                    <Link to="/dashboard" className="text-white/80 hover:text-white transition-colors font-medium">
                                        Dashboard
                                    </Link>
                                    <div className="flex items-center gap-3">
                                        <Link
                                            to="/settings"
                                            className="p-2 text-white/80 hover:text-white transition-colors"
                                            title="Settings"
                                        >
                                            ⚙️
                                        </Link>
                                        <div className="flex items-center gap-2 px-3 py-2 bg-white/10 backdrop-blur-sm rounded-lg border border-white/20">
                                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center text-white font-bold text-sm shadow-lg">
                                                {(profile?.display_name || user.email)?.[0]?.toUpperCase()}
                                            </div>
                                            <span className="text-white text-sm hidden md:block font-medium">
                                                {profile?.display_name || user.email?.split('@')[0]}
                                            </span>
                                        </div>
                                        <button
                                            onClick={async () => {
                                                if (window.confirm('Are you sure you want to logout?')) {
                                                    try {
                                                        await signOut()
                                                        navigate('/login')
                                                    } catch (err) {
                                                        console.error('Logout error:', err)
                                                    }
                                                }
                                            }}
                                            className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm transition-all font-semibold shadow-md"
                                        >
                                            Logout
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <Link to="/login" className="text-white/80 hover:text-white transition-colors font-medium">
                                        Login
                                    </Link>
                                    <Link to="/signup" className="btn-primary text-sm shadow-lg">
                                        Sign Up
                                    </Link>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </nav>

            {/* Main Content */}
            <div className="max-w-7xl mx-auto p-4 md:p-8">
                {/* Header */}
                <header className="mb-8">
                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <div>
                            <h1 className="text-3xl md:text-4xl font-bold mb-2" style={{ fontFamily: 'Poppins, Inter, sans-serif' }}>
                                <span className="text-gold">GoldSA</span> <span style={{ color: 'var(--text-primary)' }}>Analytics</span>
                            </h1>
                            <p className="text-sm font-medium" style={{ color: 'var(--text-tertiary)' }}>
                                Theo dõi giá Vàng VN (SJC, DOJI, PNJ, BTMC) • Vàng & Bạc Thế Giới (XAU/XAG) • Phân tích AI
                            </p>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                            <button
                                onClick={() => handleManualUpdate(false)}
                                disabled={loading}
                                className="btn-primary text-sm shadow-lg hover:shadow-xl disabled:opacity-60"
                            >
                                {loading ? '⏳ Đang tải...' : '🔄 Cập Nhật Ngay'}
                            </button>
                            {lastUpdate && (
                                <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                                    Cập nhật lúc: {lastUpdate.toLocaleTimeString('vi-VN')}
                                </p>
                            )}
                        </div>
                    </div>
                </header>

                {/* Error State */}
                {error && (
                    <div className="glass-card p-5 mb-6 border-red-200 bg-red-50">
                        <h3 className="text-base font-semibold text-red-700 mb-1 flex items-center gap-2">
                            <span>⚠️</span>
                            <span>Không thể tải dữ liệu thị trường</span>
                        </h3>
                        <p className="text-sm text-red-600">{error}</p>
                    </div>
                )}

                {/* Main Content Space */}
                <div className="space-y-8 mb-8">
                    {/* Instrument Selector Pills */}
                    <div className="glass-card p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                            <span className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                                Chọn loại Vàng / Bạc để xem biểu đồ:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                                {[
                                    { id: 'all', label: 'Tất cả' },
                                    { id: 'vietnam', label: '🇻🇳 Vàng VN' },
                                    { id: 'global', label: '🌍 Vàng Thế Giới' },
                                    { id: 'silver', label: '🥈 Bạc Thế Giới' }
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveCategory(tab.id)}
                                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                                            activeCategory === tab.id
                                                ? 'bg-slate-900 text-white'
                                                : 'bg-slate-200/70 text-slate-600 hover:bg-slate-300/70'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                            {instruments
                                .filter((inst) => {
                                    if (activeCategory === 'vietnam') return inst.region === 'vietnam'
                                    if (activeCategory === 'global') return inst.region === 'global' && inst.metal_type === 'gold'
                                    if (activeCategory === 'silver') return inst.metal_type === 'silver'
                                    return true
                                })
                                .map((inst) => {
                                    const p = livePrices.find((item) => item.code === inst.code)
                                    const active = selectedCode === inst.code
                                    return (
                                        <button
                                            key={inst.code}
                                            onClick={() => setSelectedCode(inst.code)}
                                            className={`text-left p-3 rounded-xl border transition-all ${
                                                active
                                                    ? 'border-amber-500 bg-amber-500/15 shadow-sm'
                                                    : 'border-slate-200/80 bg-white/50 hover:border-amber-400/60'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between mb-1">
                                                <span className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                                                    {inst.metal_type === 'silver' ? '🥈 ' : '🥇 '}
                                                    {inst.shortName}
                                                </span>
                                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-900/10 text-slate-600">
                                                    {inst.currency}
                                                </span>
                                            </div>
                                            <div className="text-sm font-extrabold text-amber-600">
                                                {p ? formatTableMoney(p.sell_price, p.currency) : '—'}
                                            </div>
                                            <div className="text-[11px] text-slate-500">
                                                Mua: {p ? formatTableMoney(p.buy_price, p.currency) : '—'}
                                            </div>
                                        </button>
                                    )
                                })}
                        </div>
                    </div>

                    {/* Top Section: Latest Prices for Selected Instrument */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <PriceCard
                            title={`Giá Mua vào (${latest.brand})`}
                            price={latest.buy}
                            change={buyChange}
                            icon="💰"
                            currency={latest.currency}
                            loading={loading && livePrices.length === 0}
                        />
                        <PriceCard
                            title={`Giá Bán ra (${latest.brand})`}
                            price={latest.sell}
                            change={sellChange}
                            icon="💵"
                            currency={latest.currency}
                            loading={loading && livePrices.length === 0}
                        />
                    </div>

                    {/* Stats */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <StatCard
                            label="Mốc lịch sử"
                            value={historyData.length}
                            icon="📊"
                            color="blue"
                        />
                        <StatCard
                            label="Đang xem"
                            value={selectedInstrument?.shortName || latest.brand}
                            icon={selectedInstrument?.metal_type === 'silver' ? '🥈' : '🏷️'}
                            color="gold"
                        />
                        <StatCard
                            label="Chênh lệch (Spread)"
                            value={formatTableMoney(spreadValue, latest.currency)}
                            icon="📈"
                            color="green"
                        />
                        <StatCard
                            label="Trạng thái"
                            value={loading ? 'Loading' : 'Live'}
                            icon={loading ? '⏳' : '🟢'}
                            color="purple"
                        />
                    </div>

                    {/* Main Chart */}
                    <GoldPriceChart
                        data={historyData}
                        instrument={selectedInstrument}
                        selectedDays={selectedDays}
                        onDaysChange={setSelectedDays}
                        loading={historyLoading}
                    />

                    {/* Gemini AI Analysis */}
                    <GeminiAnalysis
                        livePrices={filteredLivePrices.length > 0 ? filteredLivePrices : livePrices}
                        selectedInstrument={selectedInstrument}
                        historyData={historyData}
                    />

                    {/* Bottom Section: Alerts & Live Comparison Table */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <PriceAlertForm />
                        </div>

                        <div className="glass-card p-6 h-full">
                            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--text-primary)', fontFamily: 'Poppins, Inter, sans-serif' }}>
                                <span>📋</span>
                                <span>Bảng Giá Tổng Hợp</span>
                            </h3>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                                            <th className="py-2 pr-2">Loại</th>
                                            <th className="py-2 px-2 text-right">Mua vào</th>
                                            <th className="py-2 pl-2 text-right">Bán ra</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {livePrices.map((item) => (
                                            <tr
                                                key={item.code}
                                                onClick={() => setSelectedCode(item.code)}
                                                className={`border-b border-slate-100 cursor-pointer transition-colors ${
                                                    selectedCode === item.code ? 'bg-amber-500/10 font-semibold' : 'hover:bg-slate-500/5'
                                                }`}
                                            >
                                                <td className="py-2.5 pr-2" style={{ color: 'var(--text-primary)' }}>
                                                    {item.metal_type === 'silver' ? '🥈 ' : '🥇 '}
                                                    {item.brand}
                                                </td>
                                                <td className="py-2.5 px-2 text-right text-red-500">
                                                    {formatTableMoney(item.buy_price, item.currency)}
                                                </td>
                                                <td className="py-2.5 pl-2 text-right text-emerald-600">
                                                    {formatTableMoney(item.sell_price, item.currency)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <footer className="text-center text-gray-500 text-sm mt-12 pt-6 border-t border-gray-200">
                    <p className="font-medium text-gray-600">
                        React + Vite + Tailwind CSS + Supabase + Recharts + Gemini AI
                    </p>
                    <p className="mt-2 text-navy font-semibold">
                        © 2026 GoldSA - Sản phẩm của Nguyễn Thiện Đức
                    </p>
                </footer>
            </div>
        </div>
    )
}

export default App
