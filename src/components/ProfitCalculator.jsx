import React, { useMemo, useState } from 'react'

const STORAGE_KEY = 'goldsa_local_holdings_v1'

const readHoldings = () => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

const formatMoney = (value, currency = 'VND') => {
    const num = Number(value) || 0
    if (currency === 'VND') return `${Math.round(num).toLocaleString('vi-VN')}₫`
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const ProfitCalculator = ({ livePrices = [], instruments = [] }) => {
    const [holdings, setHoldings] = useState(readHoldings)
    const [code, setCode] = useState('SJL1L10')
    const [quantity, setQuantity] = useState('1')
    const [unit, setUnit] = useState('luong') // 'luong' | 'chi' (1 lượng = 10 chỉ)
    const [buyPrice, setBuyPrice] = useState('')

    const vnInstruments = useMemo(
        () => instruments.filter((i) => i.region === 'vietnam'),
        [instruments]
    )

    const saveHoldings = (next) => {
        setHoldings(next)
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        } catch {
            // Ignore storage errors
        }
    }

    const handleAdd = (e) => {
        e.preventDefault()
        const qtyNum = parseFloat(quantity)
        const priceNum = parseFloat(buyPrice)
        if (!qtyNum || qtyNum <= 0 || !priceNum || priceNum <= 0) return

        const inst = instruments.find((i) => i.code === code)
        const qtyInLuong = unit === 'chi' ? qtyNum / 10 : qtyNum
        // Nếu người dùng nhập giá theo triệu (vd 125 thay vì 125000000) thì tự nhân 1.000.000
        const normalizedPricePerLuong = priceNum < 1000 ? priceNum * 1000000 : priceNum

        const newItem = {
            id: Date.now(),
            code,
            brand: inst?.brand || code,
            qtyLuong: qtyInLuong,
            displayQty: `${qtyNum} ${unit === 'chi' ? 'chỉ' : 'lượng'}`,
            buyPricePerLuong: normalizedPricePerLuong
        }
        saveHoldings([newItem, ...holdings])
        setBuyPrice('')
    }

    const handleDelete = (id) => {
        saveHoldings(holdings.filter((h) => h.id !== id))
    }

    const rows = useMemo(() => {
        return holdings.map((item) => {
            const live = livePrices.find((p) => p.code === item.code)
            // Bán lại cho tiệm sẽ tính theo giá Mua vào hiện tại của tiệm
            const currentBuyBack = Number(live?.buy_price) || 0
            const cost = item.buyPricePerLuong * item.qtyLuong
            const currentVal = currentBuyBack * item.qtyLuong
            const pnl = currentVal - cost
            const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0
            return { ...item, currentBuyBack, cost, currentVal, pnl, pnlPct }
        })
    }, [holdings, livePrices])

    const totals = useMemo(() => {
        const totalCost = rows.reduce((s, r) => s + r.cost, 0)
        const totalCurrent = rows.reduce((s, r) => s + r.currentVal, 0)
        const totalPnl = totalCurrent - totalCost
        const totalPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0
        return { totalCost, totalCurrent, totalPnl, totalPct }
    }, [rows])

    return (
        <div className="desk-panel">
            <div className="px-5 py-3.5 border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-sm font-semibold text-[#111827]">
                        Tính Lãi / Lỗ danh mục cá nhân
                    </h2>
                    <p className="text-xs text-[#6b7280]">
                        Lưu trực tiếp trên trình duyệt (không cần đăng nhập) · Tính theo giá mua vào thực tế của tiệm
                    </p>
                </div>

                {rows.length > 0 && (
                    <div className="flex items-center gap-4 text-xs">
                        <div>
                            <span className="text-[#6b7280]">Tổng lãi/lỗ: </span>
                            <span className={`font-bold num-tabular ${totals.totalPnl >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                {totals.totalPnl >= 0 ? '+' : ''}{formatMoney(totals.totalPnl)} ({totals.totalPct >= 0 ? '+' : ''}{totals.totalPct.toFixed(2)}%)
                            </span>
                        </div>
                    </div>
                )}
            </div>

            <div className="p-5 space-y-4">
                {/* Form nhập nhanh */}
                <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-3">
                        <label className="block text-xs text-[#4b5563] mb-1">Loại vàng</label>
                        <select
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                        >
                            {vnInstruments.map((i) => (
                                <option key={i.code} value={i.code}>{i.brand}</option>
                            ))}
                        </select>
                    </div>

                    <div className="sm:col-span-2">
                        <label className="block text-xs text-[#4b5563] mb-1">Số lượng</label>
                        <input
                            type="number"
                            step="0.1"
                            min="0.01"
                            value={quantity}
                            onChange={(e) => setQuantity(e.target.value)}
                            className="w-full px-3 py-2 text-xs num-tabular bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                            placeholder="1"
                        />
                    </div>

                    <div className="sm:col-span-2">
                        <label className="block text-xs text-[#4b5563] mb-1">Đơn vị</label>
                        <select
                            value={unit}
                            onChange={(e) => setUnit(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                        >
                            <option value="luong">Lượng (cây)</option>
                            <option value="chi">Chỉ</option>
                        </select>
                    </div>

                    <div className="sm:col-span-3">
                        <label className="block text-xs text-[#4b5563] mb-1">Giá mua / lượng (VD: 125 hoặc 125000000)</label>
                        <input
                            type="number"
                            step="any"
                            min="1"
                            value={buyPrice}
                            onChange={(e) => setBuyPrice(e.target.value)}
                            className="w-full px-3 py-2 text-xs num-tabular bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                            placeholder="125"
                            required
                        />
                    </div>

                    <div className="sm:col-span-2">
                        <button type="submit" className="desk-btn-primary w-full py-2 text-xs">
                            Thêm
                        </button>
                    </div>
                </form>

                {/* Bảng danh mục */}
                {rows.length > 0 && (
                    <div className="overflow-x-auto border border-[#e5e7eb] rounded-[4px]">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="bg-[#f9fafb] border-b border-[#e5e7eb] text-[#6b7280]">
                                    <th className="py-2 px-3 text-left font-medium">Loại</th>
                                    <th className="py-2 px-2 text-right font-medium">Khối lượng</th>
                                    <th className="py-2 px-2 text-right font-medium">Giá mua/lượng</th>
                                    <th className="py-2 px-2 text-right font-medium">Tiệm mua hiện tại</th>
                                    <th className="py-2 px-3 text-right font-medium">Lãi / Lỗ</th>
                                    <th className="py-2 px-2"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#f3f4f6]">
                                {rows.map((r) => (
                                    <tr key={r.id} className="hover:bg-[#f9fafb]">
                                        <td className="py-2.5 px-3 font-medium text-[#111827]">{r.brand}</td>
                                        <td className="py-2.5 px-2 text-right num-tabular text-[#4b5563] whitespace-nowrap">{r.displayQty}</td>
                                        <td className="py-2.5 px-2 text-right num-tabular text-[#4b5563] whitespace-nowrap">{formatMoney(r.buyPricePerLuong)}</td>
                                        <td className="py-2.5 px-2 text-right num-tabular text-[#111827] whitespace-nowrap">{formatMoney(r.currentBuyBack)}</td>
                                        <td className={`py-2.5 px-3 text-right num-tabular font-semibold whitespace-nowrap ${r.pnl >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                            {r.pnl >= 0 ? '+' : ''}{formatMoney(r.pnl)} ({r.pnlPct >= 0 ? '+' : ''}{r.pnlPct.toFixed(2)}%)
                                        </td>
                                        <td className="py-2.5 px-2 text-right">
                                            <button
                                                onClick={() => handleDelete(r.id)}
                                                className="text-[#9ca3af] hover:text-[#dc2626] text-xs px-1.5"
                                                title="Xóa"
                                            >
                                                Xóa
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    )
}

export default ProfitCalculator
