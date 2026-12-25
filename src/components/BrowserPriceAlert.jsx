import React, { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'

const STORAGE_KEY = 'goldsa_browser_alerts_v1'

const readAlerts = () => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        if (!Array.isArray(parsed)) return []
        return parsed.filter(
            (a) =>
                a &&
                typeof a === 'object' &&
                a.code &&
                Number.isFinite(Number(a.targetPrice)) &&
                Number(a.targetPrice) > 0
        )
    } catch {
        return []
    }
}

const formatMoney = (value, currency = 'VND') => {
    const num = Number(value) || 0
    if (num <= 0) return '—'
    if (currency === 'VND') return `${Math.round(num).toLocaleString('vi-VN')}₫`
    return `$${num.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: Math.abs(num) < 100 ? 3 : 2
    })}`
}

const formatTime = (iso) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit'
    })
}

const getInitialNotifPermission = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
    return Notification.permission
}

const BrowserPriceAlert = ({ livePrices = [], instruments = [] }) => {
    const [alerts, setAlerts] = useState(readAlerts)
    const [code, setCode] = useState('SJL1L10')
    const [condition, setCondition] = useState('gte') // 'gte' (>=) | 'lte' (<=)
    const [targetInput, setTargetInput] = useState('')
    const [notifPermission, setNotifPermission] = useState(getInitialNotifPermission)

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
    const isUsd = selectedInst.currency === 'USD'

    const saveAlerts = (next) => {
        setAlerts(next)
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        } catch {
            // Ignore storage errors
        }
    }

    const handleRequestNotification = async () => {
        if (typeof window === 'undefined' || !('Notification' in window)) return
        try {
            const result = await Notification.requestPermission()
            setNotifPermission(result)
            if (result === 'granted') {
                toast.success('Đã bật thông báo trình duyệt cho cảnh báo giá.')
            } else if (result === 'denied') {
                toast.error('Trình duyệt đang chặn thông báo. Bạn vẫn nhận được cảnh báo trong trang.')
            }
        } catch {
            // Ignore permission API errors
        }
    }

    const handleCreateAlert = (e) => {
        e.preventDefault()
        const rawVal = parseFloat(targetInput)
        if (!Number.isFinite(rawVal) || rawVal <= 0) return

        const currency = selectedInst.currency || 'VND'
        // Vàng VN: nhập tắt theo triệu (VD: 135 -> 135.000.000₫)
        const normalizedTarget = currency === 'VND' && rawVal < 1000 ? rawVal * 1000000 : rawVal

        const nextAlert = {
            id: Date.now(),
            code: selectedInst.code,
            brand: selectedInst.brand,
            currency,
            condition,
            targetPrice: normalizedTarget,
            triggered: false,
            triggeredAt: null,
            triggeredPrice: null,
            createdAt: new Date().toISOString()
        }

        saveAlerts([nextAlert, ...alerts])
        setTargetInput('')
        toast.success(`Đã tạo cảnh báo ${nextAlert.brand} ${condition === 'gte' ? '>=' : '<='} ${formatMoney(normalizedTarget, currency)}`)
    }

    const handleDelete = (id) => {
        saveAlerts(alerts.filter((a) => a.id !== id))
    }

    const handleResetAlert = (id) => {
        saveAlerts(
            alerts.map((a) =>
                a.id === id ? { ...a, triggered: false, triggeredAt: null, triggeredPrice: null } : a
            )
        )
    }

    // Kiểm tra cảnh báo mỗi khi livePrices cập nhật
    useEffect(() => {
        if (!livePrices.length || !alerts.length) return

        const nowIso = new Date().toISOString()
        const newlyTriggered = []
        let changed = false

        const nextAlerts = alerts.map((alert) => {
            if (alert.triggered) return alert
            const live = livePrices.find((p) => p.code === alert.code)
            const currentSell = Number(live?.sell_price) || 0
            if (currentSell <= 0) return alert

            const hit =
                alert.condition === 'gte'
                    ? currentSell >= alert.targetPrice
                    : currentSell <= alert.targetPrice

            if (!hit) return alert

            changed = true
            const updated = {
                ...alert,
                triggered: true,
                triggeredAt: nowIso,
                triggeredPrice: currentSell
            }
            newlyTriggered.push(updated)
            return updated
        })

        if (!changed) return

        saveAlerts(nextAlerts)

        for (const item of newlyTriggered) {
            const opLabel = item.condition === 'gte' ? '>=' : '<='
            const msg = `Cảnh báo giá: ${item.brand} đã đạt ${formatMoney(item.triggeredPrice, item.currency)} (${opLabel} ${formatMoney(item.targetPrice, item.currency)})`
            toast.success(msg, { duration: 6000 })

            if (
                typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted'
            ) {
                try {
                    new Notification('GoldSA — Cảnh báo giá', {
                        body: msg,
                        icon: '/favicon.svg'
                    })
                } catch {
                    // Ignore browser notification errors
                }
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [livePrices])

    const activeCount = alerts.filter((a) => !a.triggered).length

    return (
        <div className="desk-panel">
            <div className="px-5 py-3.5 border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-sm font-semibold text-[#111827]">
                        Cảnh báo giá tự động
                    </h2>
                    <p className="text-xs text-[#6b7280]">
                        Lưu trên trình duyệt (không cần đăng nhập) · Tự kiểm tra theo giá bán ra mỗi lần cập nhật
                    </p>
                </div>

                <div className="flex items-center gap-2.5 text-xs">
                    {alerts.length > 0 && (
                        <span className="text-[#6b7280] num-tabular">
                            {activeCount} đang theo dõi / {alerts.length} tổng
                        </span>
                    )}

                    {notifPermission === 'granted' ? (
                        <span className="px-2 py-1 text-[11px] font-medium text-[#047857] bg-[#ecfdf5] border border-[#a7f3d0] rounded-[3px]">
                            Thông báo trình duyệt: Đã bật
                        </span>
                    ) : notifPermission === 'denied' ? (
                        <span className="px-2 py-1 text-[11px] font-medium text-[#6b7280] bg-[#f9fafb] border border-[#e5e7eb] rounded-[3px]">
                            Thông báo bị chặn
                        </span>
                    ) : notifPermission === 'default' ? (
                        <button
                            type="button"
                            onClick={handleRequestNotification}
                            className="desk-btn text-xs py-1 px-2.5"
                        >
                            Bật thông báo trình duyệt
                        </button>
                    ) : null}
                </div>
            </div>

            <div className="p-5 space-y-4">
                {/* Form tạo cảnh báo */}
                <form onSubmit={handleCreateAlert} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-4">
                        <label className="block text-xs text-[#4b5563] mb-1">Loại vàng / bạc</label>
                        <select
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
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

                    <div className="sm:col-span-3">
                        <label className="block text-xs text-[#4b5563] mb-1">Điều kiện (Giá bán ra)</label>
                        <select
                            value={condition}
                            onChange={(e) => setCondition(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                        >
                            <option value="gte">Lớn hơn hoặc bằng (&gt;=)</option>
                            <option value="lte">Nhỏ hơn hoặc bằng (&lt;=)</option>
                        </select>
                    </div>

                    <div className="sm:col-span-3">
                        <label className="block text-xs text-[#4b5563] mb-1 truncate">
                            {isUsd ? 'Mốc giá mục tiêu (USD)' : 'Mốc giá mục tiêu (tr hoặc ₫)'}
                        </label>
                        <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={targetInput}
                            onChange={(e) => setTargetInput(e.target.value)}
                            className="w-full px-3 py-2 text-xs num-tabular bg-white border border-[#d1d5db] rounded-[4px] focus:outline-none focus:border-[#111827]"
                            placeholder={isUsd ? '3650' : '136'}
                            required
                        />
                    </div>

                    <div className="sm:col-span-2">
                        <button type="submit" className="desk-btn-primary w-full py-2 text-xs">
                            Tạo cảnh báo
                        </button>
                    </div>
                </form>

                {/* Danh sách cảnh báo */}
                {alerts.length > 0 && (
                    <div className="overflow-x-auto border border-[#e5e7eb] rounded-[4px]">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="bg-[#f9fafb] border-b border-[#e5e7eb] text-[#6b7280]">
                                    <th className="py-2 px-3 text-left font-medium">Loại</th>
                                    <th className="py-2 px-2 text-left font-medium whitespace-nowrap">Điều kiện</th>
                                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">Giá bán hiện tại</th>
                                    <th className="py-2 px-2 text-left font-medium whitespace-nowrap">Trạng thái</th>
                                    <th className="py-2 px-3 text-right font-medium">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#f3f4f6]">
                                {alerts.map((a) => {
                                    const live = livePrices.find((p) => p.code === a.code)
                                    const currentSell = Number(live?.sell_price) || 0
                                    return (
                                        <tr key={a.id} className={a.triggered ? 'bg-[#fffbeb]' : 'hover:bg-[#f9fafb]'}>
                                            <td className="py-2.5 px-3 font-medium text-[#111827] whitespace-nowrap">
                                                {a.brand}
                                            </td>
                                            <td className="py-2.5 px-2 num-tabular text-[#374151] whitespace-nowrap">
                                                {a.condition === 'gte' ? '>=' : '<='} {formatMoney(a.targetPrice, a.currency)}
                                            </td>
                                            <td className="py-2.5 px-2 text-right num-tabular text-[#111827] whitespace-nowrap">
                                                {formatMoney(currentSell, a.currency)}
                                            </td>
                                            <td className="py-2.5 px-2 whitespace-nowrap">
                                                {a.triggered ? (
                                                    <span className="text-[#b45309] font-medium num-tabular">
                                                        Đã kích hoạt · {formatTime(a.triggeredAt)}
                                                    </span>
                                                ) : (
                                                    <span className="text-[#047857] font-medium">
                                                        Đang theo dõi
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                {a.triggered && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleResetAlert(a.id)}
                                                        className="text-[#4b5563] hover:text-[#111827] text-xs px-1.5"
                                                        title="Đặt lại để tiếp tục theo dõi"
                                                    >
                                                        Đặt lại
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(a.id)}
                                                    className="text-[#9ca3af] hover:text-[#dc2626] text-xs px-1.5"
                                                    title="Xóa cảnh báo"
                                                >
                                                    Xóa
                                                </button>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    )
}

export default BrowserPriceAlert
