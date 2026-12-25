import React, { useMemo, useRef, useState } from 'react'

const STORAGE_KEY = 'goldsa_local_holdings_v1'
const LUONG_IN_OZ = 1.20565
const KG_IN_OZ = 32.1507466

const UNIT_META = {
    luong: { label: 'Lượng (cây)', short: 'lượng' },
    chi: { label: 'Chỉ', short: 'chỉ' },
    oz: { label: 'Troy oz', short: 'oz' },
    oz_luong: { label: 'Lượng (1.20565 oz)', short: 'lượng' },
    kg: { label: 'Kg (32.15 oz)', short: 'kg' }
}

const normalizeHolding = (raw) => {
    if (!raw || typeof raw !== 'object') return null
    const code = String(raw.code || 'SJL1L10')
    const currency = raw.currency || (code === 'XAUUSD' || code === 'XAGUSD' ? 'USD' : 'VND')
    const baseQty = Number(raw.baseQty ?? raw.qtyLuong)
    const buyPricePerUnit = Number(raw.buyPricePerUnit ?? raw.buyPricePerLuong)
    if (!Number.isFinite(baseQty) || baseQty <= 0 || !Number.isFinite(buyPricePerUnit) || buyPricePerUnit <= 0) {
        return null
    }

    const unit = raw.unit || (currency === 'USD' ? 'oz' : 'luong')
    const rawQty = Number(raw.rawQty) > 0 ? Number(raw.rawQty) : (unit === 'chi' ? baseQty * 10 : baseQty)

    return {
        id: raw.id || Date.now() + Math.random(),
        code,
        brand: String(raw.brand || code),
        currency,
        unit,
        rawQty,
        baseQty,
        qtyLuong: baseQty,
        displayQty: raw.displayQty || `${rawQty} ${UNIT_META[unit]?.short || unit}`,
        buyPricePerUnit,
        buyPricePerLuong: buyPricePerUnit,
        purchaseDate: typeof raw.purchaseDate === 'string' ? raw.purchaseDate : ''
    }
}

const readHoldings = () => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        if (!Array.isArray(parsed)) return []
        return parsed.map(normalizeHolding).filter(Boolean)
    } catch {
        return []
    }
}

const formatMoney = (value, currency = 'VND') => {
    const num = Number(value) || 0
    if (currency === 'VND') return `${Math.round(num).toLocaleString('vi-VN')}₫`
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(num) < 100 ? 3 : 2 })}`
}

const toBaseQty = (qty, unit, currency) => {
    if (currency === 'USD') {
        if (unit === 'oz_luong') return qty * LUONG_IN_OZ
        if (unit === 'kg') return qty * KG_IN_OZ
        return qty
    }
    return unit === 'chi' ? qty / 10 : qty
}

const ProfitCalculator = ({ livePrices = [], instruments = [], usdVndRate = 0 }) => {
    const [holdings, setHoldings] = useState(readHoldings)
    const [code, setCode] = useState('SJL1L10')
    const [quantity, setQuantity] = useState('1')
    const [unit, setUnit] = useState('luong')
    const [buyPrice, setBuyPrice] = useState('')
    const [purchaseDate, setPurchaseDate] = useState('')
    const [editingId, setEditingId] = useState(null)
    const [statusMsg, setStatusMsg] = useState(null)

    const fileInputRef = useRef(null)

    const vnInstruments = useMemo(
        () => instruments.filter((i) => i.region === 'vietnam'),
        [instruments]
    )
    const globalInstruments = useMemo(
        () => instruments.filter((i) => i.region === 'global'),
        [instruments]
    )

    const selectedInst = useMemo(
        () => instruments.find((i) => i.code === code) || { code, brand: code, currency: 'VND' },
        [instruments, code]
    )
    const isUsdSelected = selectedInst.currency === 'USD'

    const showStatus = (text, tone = 'neutral') => {
        setStatusMsg({ text, tone })
        setTimeout(() => {
            setStatusMsg((prev) => (prev?.text === text ? null : prev))
        }, 4000)
    }

    const saveHoldings = (next) => {
        setHoldings(next)
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        } catch {
            // Ignore storage errors
        }
    }

    const handleCodeChange = (nextCode) => {
        setCode(nextCode)
        const nextInst = instruments.find((i) => i.code === nextCode)
        const nextIsUsd = nextInst?.currency === 'USD'
        if (nextIsUsd && (unit === 'luong' || unit === 'chi')) {
            setUnit('oz')
        } else if (!nextIsUsd && (unit === 'oz' || unit === 'oz_luong' || unit === 'kg')) {
            setUnit('luong')
        }
    }

    const resetForm = () => {
        setEditingId(null)
        setQuantity('1')
        setBuyPrice('')
        setPurchaseDate('')
    }

    const handleSubmit = (e) => {
        e.preventDefault()
        const qtyNum = parseFloat(quantity)
        const priceNum = parseFloat(buyPrice)
        if (!Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isFinite(priceNum) || priceNum <= 0) return

        const inst = instruments.find((i) => i.code === code)
        const currency = inst?.currency || 'VND'
        const baseQty = toBaseQty(qtyNum, unit, currency)

        // Vàng VN: nếu nhập tắt theo triệu (vd 125 thay vì 125000000) thì tự nhân 1.000.000
        const normalizedPrice = currency === 'VND' && priceNum < 1000 ? priceNum * 1000000 : priceNum

        const entry = {
            id: editingId || Date.now(),
            code,
            brand: inst?.brand || code,
            currency,
            unit,
            rawQty: qtyNum,
            baseQty,
            qtyLuong: baseQty,
            displayQty: `${qtyNum} ${UNIT_META[unit]?.short || unit}`,
            buyPricePerUnit: normalizedPrice,
            buyPricePerLuong: normalizedPrice,
            purchaseDate: purchaseDate || ''
        }

        if (editingId) {
            saveHoldings(holdings.map((h) => (h.id === editingId ? entry : h)))
            showStatus(`Đã cập nhật khoản ${entry.brand}.`, 'success')
        } else {
            saveHoldings([entry, ...holdings])
            showStatus(`Đã thêm ${entry.displayQty} ${entry.brand}.`, 'success')
        }

        resetForm()
    }

    const handleEdit = (item) => {
        setEditingId(item.id)
        setCode(item.code)
        setUnit(item.unit || (item.currency === 'USD' ? 'oz' : 'luong'))
        setQuantity(String(item.rawQty ?? item.baseQty))
        setBuyPrice(String(item.buyPricePerUnit))
        setPurchaseDate(item.purchaseDate || '')
    }

    const handleDelete = (id) => {
        if (editingId === id) resetForm()
        saveHoldings(holdings.filter((h) => h.id !== id))
    }

    const handleExportJson = () => {
        if (holdings.length === 0) {
            showStatus('Chưa có dữ liệu danh mục để xuất.', 'error')
            return
        }
        const payload = {
            app: 'GoldSA',
            version: 2,
            exportedAt: new Date().toISOString(),
            holdings
        }
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        const dateStr = new Date().toISOString().slice(0, 10)
        a.href = url
        a.download = `goldsa-portfolio-${dateStr}.json`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
        showStatus(`Đã xuất ${holdings.length} khoản sang file JSON.`, 'success')
    }

    const handleImportJson = (e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return

        const reader = new FileReader()
        reader.onload = () => {
            try {
                const parsed = JSON.parse(String(reader.result || ''))
                const rawList = Array.isArray(parsed) ? parsed : parsed?.holdings
                if (!Array.isArray(rawList)) {
                    showStatus('File JSON không đúng định dạng danh mục GoldSA.', 'error')
                    return
                }
                const valid = rawList.map(normalizeHolding).filter(Boolean)
                if (valid.length === 0) {
                    showStatus('Không tìm thấy khoản hợp lệ trong file JSON.', 'error')
                    return
                }
                saveHoldings(valid)
                resetForm()
                showStatus(`Đã nhập thành công ${valid.length} khoản từ file JSON.`, 'success')
            } catch {
                showStatus('Không thể đọc file JSON. Vui lòng kiểm tra lại.', 'error')
            }
        }
        reader.readAsText(file)
    }

    const rows = useMemo(() => {
        return holdings.map((item) => {
            const live = livePrices.find((p) => p.code === item.code)
            // Bán lại cho tiệm tính theo giá Mua vào hiện tại của tiệm
            const currentBuyBack = Number(live?.buy_price) || 0
            const cost = item.buyPricePerUnit * item.baseQty
            const currentVal = currentBuyBack * item.baseQty
            const pnl = currentVal - cost
            const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0
            const breakEvenDiff = item.buyPricePerUnit - currentBuyBack
            const breakEvenPct = currentBuyBack > 0 ? (breakEvenDiff / currentBuyBack) * 100 : 0
            return { ...item, currentBuyBack, cost, currentVal, pnl, pnlPct, breakEvenDiff, breakEvenPct }
        })
    }, [holdings, livePrices])

    // Tự động tổng hợp Giá vốn trung bình (DCA) & Điểm hòa vốn theo từng mã
    const dcaSummary = useMemo(() => {
        const map = new Map()
        for (const r of rows) {
            const existing = map.get(r.code)
            if (!existing) {
                map.set(r.code, {
                    code: r.code,
                    brand: r.brand,
                    currency: r.currency,
                    count: 1,
                    totalBaseQty: r.baseQty,
                    totalCost: r.cost,
                    totalCurrent: r.currentVal,
                    currentBuyBack: r.currentBuyBack
                })
            } else {
                existing.count += 1
                existing.totalBaseQty += r.baseQty
                existing.totalCost += r.cost
                existing.totalCurrent += r.currentVal
            }
        }
        return Array.from(map.values()).map((g) => {
            const avgBuyPrice = g.totalBaseQty > 0 ? g.totalCost / g.totalBaseQty : 0
            const pnl = g.totalCurrent - g.totalCost
            const pnlPct = g.totalCost > 0 ? (pnl / g.totalCost) * 100 : 0
            const breakEvenDiff = avgBuyPrice - g.currentBuyBack
            const breakEvenPct = g.currentBuyBack > 0 ? (breakEvenDiff / g.currentBuyBack) * 100 : 0
            return { ...g, avgBuyPrice, pnl, pnlPct, breakEvenDiff, breakEvenPct }
        })
    }, [rows])

    const totals = useMemo(() => {
        const calc = (list) => {
            const totalCost = list.reduce((s, r) => s + r.cost, 0)
            const totalCurrent = list.reduce((s, r) => s + r.currentVal, 0)
            const totalPnl = totalCurrent - totalCost
            const totalPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0
            return { count: list.length, totalCost, totalCurrent, totalPnl, totalPct }
        }
        const vnd = calc(rows.filter((r) => r.currency === 'VND'))
        const usd = calc(rows.filter((r) => r.currency === 'USD'))
        return { vnd, usd }
    }, [rows])

    return (
        <div className="desk-panel">
            <div className="px-5 py-3.5 border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-sm font-semibold text-[#111827]">
                        Tính Lãi / Lỗ &amp; Sổ tích sản cá nhân
                    </h2>
                    <p className="text-xs text-[#6b7280]">
                        Lưu trực tiếp trên trình duyệt · Tính thanh khoản theo giá mua vào thực tế · Tự động gộp giá vốn DCA &amp; điểm hòa vốn
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                    {totals.vnd.count > 0 && (
                        <div>
                            <span className="text-[#6b7280]">Tổng VND: </span>
                            <span className={`font-bold num-tabular ${totals.vnd.totalPnl >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                {totals.vnd.totalPnl >= 0 ? '+' : ''}{formatMoney(totals.vnd.totalPnl, 'VND')} ({totals.vnd.totalPct >= 0 ? '+' : ''}{totals.vnd.totalPct.toFixed(2)}%)
                            </span>
                        </div>
                    )}
                    {totals.usd.count > 0 && (
                        <div>
                            <span className="text-[#6b7280]">Tổng USD: </span>
                            <span className={`font-bold num-tabular ${totals.usd.totalPnl >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                {totals.usd.totalPnl >= 0 ? '+' : ''}{formatMoney(totals.usd.totalPnl, 'USD')} ({totals.usd.totalPct >= 0 ? '+' : ''}{totals.usd.totalPct.toFixed(2)}%)
                            </span>
                            {usdVndRate > 0 && (
                                <span className="text-[#6b7280] num-tabular ml-1">
                                    (~{formatMoney(totals.usd.totalPnl * usdVndRate, 'VND')})
                                </span>
                            )}
                        </div>
                    )}

                    <div className="inline-flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={handleExportJson}
                            className="desk-btn text-xs py-1 px-2.5"
                            title="Xuất sao lưu danh mục dạng JSON"
                        >
                            Xuất JSON
                        </button>
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="desk-btn text-xs py-1 px-2.5"
                            title="Khôi phục danh mục từ file JSON"
                        >
                            Nhập JSON
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".json,application/json"
                            onChange={handleImportJson}
                            className="hidden"
                        />
                    </div>
                </div>
            </div>

            <div className="p-5 space-y-4">
                {statusMsg && (
                    <div
                        className={`px-3 py-2 text-xs rounded-[4px] border ${
                            statusMsg.tone === 'error'
                                ? 'bg-[#fef2f2] border-[#fecaca] text-[#dc2626]'
                                : 'bg-[#ecfdf5] border-[#a7f3d0] text-[#047857]'
                        }`}
                    >
                        {statusMsg.text}
                    </div>
                )}

                {/* Form nhập / sửa khoản đầu tư */}
                <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-3">
                        <label className="block text-xs text-[#4b5563] mb-1">Loại vàng / bạc</label>
                        <select
                            value={code}
                            onChange={(e) => handleCodeChange(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                        >
                            <optgroup label="Vàng Việt Nam (VND)">
                                {vnInstruments.map((i) => (
                                    <option key={i.code} value={i.code}>{i.brand}</option>
                                ))}
                            </optgroup>
                            {globalInstruments.length > 0 && (
                                <optgroup label="Vàng & Bạc Thế Giới (USD)">
                                    {globalInstruments.map((i) => (
                                        <option key={i.code} value={i.code}>{i.brand}</option>
                                    ))}
                                </optgroup>
                            )}
                        </select>
                    </div>

                    <div className="sm:col-span-2">
                        <label className="block text-xs text-[#4b5563] mb-1">Số lượng</label>
                        <input
                            type="number"
                            step="any"
                            min="0.001"
                            value={quantity}
                            onChange={(e) => setQuantity(e.target.value)}
                            className="w-full px-3 py-2 text-xs num-tabular bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                            placeholder="1"
                            required
                        />
                    </div>

                    <div className="sm:col-span-2">
                        <label className="block text-xs text-[#4b5563] mb-1">Đơn vị</label>
                        <select
                            value={unit}
                            onChange={(e) => setUnit(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                        >
                            {isUsdSelected ? (
                                <>
                                    <option value="oz">Troy oz</option>
                                    <option value="oz_luong">Lượng (1.20565 oz)</option>
                                    <option value="kg">Kg (32.15 oz)</option>
                                </>
                            ) : (
                                <>
                                    <option value="luong">Lượng (cây)</option>
                                    <option value="chi">Chỉ</option>
                                </>
                            )}
                        </select>
                    </div>

                    <div className="sm:col-span-2">
                        <label className="block text-xs text-[#4b5563] mb-1 truncate">
                            {isUsdSelected ? 'Giá mua / oz (USD)' : 'Giá mua / lượng (tr hoặc ₫)'}
                        </label>
                        <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={buyPrice}
                            onChange={(e) => setBuyPrice(e.target.value)}
                            className="w-full px-3 py-2 text-xs num-tabular bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                            placeholder={isUsdSelected ? '3200' : '125'}
                            required
                        />
                    </div>

                    <div className="sm:col-span-2">
                        <label className="block text-xs text-[#4b5563] mb-1">Ngày mua (tùy chọn)</label>
                        <input
                            type="date"
                            value={purchaseDate}
                            onChange={(e) => setPurchaseDate(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs num-tabular bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                        />
                    </div>

                    <div className="sm:col-span-1 flex items-center gap-1">
                        <button type="submit" className="desk-btn-primary w-full py-2 text-xs">
                            {editingId ? 'Lưu' : 'Thêm'}
                        </button>
                        {editingId && (
                            <button
                                type="button"
                                onClick={resetForm}
                                className="desk-btn py-2 px-2 text-xs"
                                title="Hủy chỉnh sửa"
                            >
                                Hủy
                            </button>
                        )}
                    </div>
                </form>

                {/* Tóm tắt giá vốn trung bình (DCA) & Điểm hòa vốn theo từng mã */}
                {dcaSummary.length > 0 && (
                    <div className="border border-[#e5e7eb] rounded-[4px] bg-[#fafbfc]">
                        <div className="px-3 py-2 border-b border-[#e5e7eb] flex items-center justify-between">
                            <span className="text-xs font-semibold text-[#374151]">
                                Giá vốn trung bình (DCA) &amp; Điểm hòa vốn theo mã
                            </span>
                            <span className="text-[11px] text-[#6b7280] num-tabular">
                                {dcaSummary.length} mã đang nắm giữ
                            </span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b border-[#e5e7eb] text-[#6b7280]">
                                        <th className="py-2 px-3 text-left font-medium">Mã</th>
                                        <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Tổng nắm giữ</th>
                                        <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Giá vốn DCA</th>
                                        <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Mua vào hiện tại</th>
                                        <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Điểm hòa vốn (bù spread)</th>
                                        <th className="py-2 px-3 text-right font-medium whitespace-nowrap">Lãi / Lỗ nhóm</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#e5e7eb]">
                                    {dcaSummary.map((g) => (
                                        <tr key={g.code}>
                                            <td className="py-2 px-3 font-medium text-[#111827] whitespace-nowrap">
                                                {g.brand}
                                                <span className="text-[11px] text-[#9ca3af] ml-1.5">({g.count} lần)</span>
                                            </td>
                                            <td className="py-2 px-2 text-right num-tabular text-[#4b5563] whitespace-nowrap">
                                                {Number(g.totalBaseQty.toFixed(4))} {g.currency === 'USD' ? 'oz' : 'lượng'}
                                            </td>
                                            <td className="py-2 px-2 text-right num-tabular font-medium text-[#111827] whitespace-nowrap">
                                                {formatMoney(g.avgBuyPrice, g.currency)}
                                            </td>
                                            <td className="py-2 px-2 text-right num-tabular text-[#4b5563] whitespace-nowrap">
                                                {g.currentBuyBack > 0 ? formatMoney(g.currentBuyBack, g.currency) : '—'}
                                            </td>
                                            <td className="py-2 px-2 text-right num-tabular whitespace-nowrap">
                                                {g.currentBuyBack <= 0 ? (
                                                    <span className="text-[#9ca3af]">—</span>
                                                ) : g.breakEvenDiff <= 0 ? (
                                                    <span className="text-[#047857] font-medium">Đã hòa vốn</span>
                                                ) : (
                                                    <span className="text-[#b45309] font-medium">
                                                        Cần +{formatMoney(g.breakEvenDiff, g.currency)} (+{g.breakEvenPct.toFixed(2)}%)
                                                    </span>
                                                )}
                                            </td>
                                            <td className={`py-2 px-3 text-right num-tabular font-semibold whitespace-nowrap ${g.pnl >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                                {g.pnl >= 0 ? '+' : ''}{formatMoney(g.pnl, g.currency)} ({g.pnlPct >= 0 ? '+' : ''}{g.pnlPct.toFixed(2)}%)
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Bảng chi tiết từng giao dịch */}
                {rows.length > 0 && (
                    <div className="overflow-x-auto border border-[#e5e7eb] rounded-[4px]">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="bg-[#f9fafb] border-b border-[#e5e7eb] text-[#6b7280]">
                                    <th className="py-2 px-3 text-left font-medium">Loại</th>
                                    <th className="py-2 px-2 text-left font-medium whitespace-nowrap">Ngày mua</th>
                                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Khối lượng</th>
                                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Giá mua</th>
                                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Mua vào hiện tại</th>
                                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Hòa vốn</th>
                                    <th className="py-2 px-3 text-right font-medium whitespace-nowrap">Lãi / Lỗ</th>
                                    <th className="py-2 px-2 text-right font-medium">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#f3f4f6]">
                                {rows.map((r) => (
                                    <tr key={r.id} className={editingId === r.id ? 'bg-[#fffbeb]' : 'hover:bg-[#f9fafb]'}>
                                        <td className="py-2.5 px-3 font-medium text-[#111827] whitespace-nowrap">{r.brand}</td>
                                        <td className="py-2.5 px-2 text-[#6b7280] num-tabular whitespace-nowrap">
                                            {r.purchaseDate || '—'}
                                        </td>
                                        <td className="py-2.5 px-2 text-right num-tabular text-[#4b5563] whitespace-nowrap">{r.displayQty}</td>
                                        <td className="py-2.5 px-2 text-right num-tabular text-[#4b5563] whitespace-nowrap">
                                            {formatMoney(r.buyPricePerUnit, r.currency)}
                                        </td>
                                        <td className="py-2.5 px-2 text-right num-tabular text-[#111827] whitespace-nowrap">
                                            {r.currentBuyBack > 0 ? formatMoney(r.currentBuyBack, r.currency) : '—'}
                                        </td>
                                        <td className="py-2.5 px-2 text-right num-tabular whitespace-nowrap">
                                            {r.currentBuyBack <= 0 ? (
                                                <span className="text-[#9ca3af]">—</span>
                                            ) : r.breakEvenDiff <= 0 ? (
                                                <span className="text-[#047857]">Đã hòa</span>
                                            ) : (
                                                <span className="text-[#b45309]">+{r.breakEvenPct.toFixed(2)}%</span>
                                            )}
                                        </td>
                                        <td className={`py-2.5 px-3 text-right num-tabular font-semibold whitespace-nowrap ${r.pnl >= 0 ? 'text-[#047857]' : 'text-[#dc2626]'}`}>
                                            {r.pnl >= 0 ? '+' : ''}{formatMoney(r.pnl, r.currency)} ({r.pnlPct >= 0 ? '+' : ''}{r.pnlPct.toFixed(2)}%)
                                        </td>
                                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                                            <button
                                                type="button"
                                                onClick={() => handleEdit(r)}
                                                className="text-[#4b5563] hover:text-[#111827] text-xs px-1.5"
                                                title="Sửa khoản này"
                                            >
                                                Sửa
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(r.id)}
                                                className="text-[#9ca3af] hover:text-[#dc2626] text-xs px-1.5"
                                                title="Xóa khoản này"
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
