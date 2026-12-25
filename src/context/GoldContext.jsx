import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react'
import toast from 'react-hot-toast'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
    fetchLiveMarketPrices,
    fetchInstrumentHistory,
    fetchUsdVndRate,
    DEFAULT_USD_VND,
    MARKET_INSTRUMENTS,
    INSTRUMENT_MAP
} from '../api/realGoldPrices'

const GoldContext = createContext(null)
const SILVER_CACHE_KEY = 'goldsa_xag_history_v1'
const CUSTOM_USD_VND_KEY = 'goldsa_custom_usd_vnd_v1'

export const useGold = () => useContext(GoldContext)

const readSilverCache = () => {
    try {
        const raw = localStorage.getItem(SILVER_CACHE_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

const writeSilverCache = (items) => {
    try {
        localStorage.setItem(SILVER_CACHE_KEY, JSON.stringify(items.slice(-60)))
    } catch {
        // Ignore quota errors
    }
}

const readCustomUsdVnd = () => {
    try {
        const raw = localStorage.getItem(CUSTOM_USD_VND_KEY)
        if (!raw) return null
        const num = Number(raw)
        return Number.isFinite(num) && num > 0 ? num : null
    } catch {
        return null
    }
}

const mergeSilverHistory = (baseItems = [], liveItems = []) => {
    const combined = [...baseItems, ...liveItems]
        .filter((item) => item && (item.updated_at || item.created_at))
        .map((item) => ({
            ...item,
            code: item.code || 'XAGUSD',
            updated_at: item.updated_at || item.created_at
        }))
        .sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime())

    const deduped = []
    for (const item of combined) {
        const itemTime = new Date(item.updated_at).getTime()
        if (Number.isNaN(itemTime)) continue
        const prev = deduped[deduped.length - 1]
        if (prev) {
            const prevTime = new Date(prev.updated_at).getTime()
            const isNearSamePrice =
                Math.abs(itemTime - prevTime) < 45000 &&
                Number(prev.buy_price) === Number(item.buy_price)
            if (isNearSamePrice) {
                deduped[deduped.length - 1] = item
                continue
            }
        }
        deduped.push(item)
    }

    return deduped.slice(-60)
}

export const GoldProvider = ({ children }) => {
    const [livePrices, setLivePrices] = useState([])
    const [selectedCode, setSelectedCodeState] = useState('SJL1L10')
    const [selectedDays, setSelectedDays] = useState(14)
    const [historyData, setHistoryData] = useState([])
    const [silverSeries, setSilverSeries] = useState(() => readSilverCache())
    const [loading, setLoading] = useState(true)
    const [historyLoading, setHistoryLoading] = useState(false)
    const [error, setError] = useState(null)
    const [lastUpdate, setLastUpdate] = useState(null)
    const [dbConnected, setDbConnected] = useState(false)
    const [usdVndRate, setUsdVndRate] = useState(DEFAULT_USD_VND)
    const [customUsdVnd, setCustomUsdVndState] = useState(() => readCustomUsdVnd())

    const selectedCodeRef = useRef(selectedCode)
    selectedCodeRef.current = selectedCode

    const silverSeriesRef = useRef(silverSeries)
    silverSeriesRef.current = silverSeries

    const silverOrderColRef = useRef('created_at')

    const setSelectedCode = useCallback((nextCode) => {
        if (nextCode === selectedCodeRef.current) return
        setHistoryData([])
        setSelectedCodeState(nextCode)
    }, [])

    const setCustomUsdVnd = useCallback((val) => {
        if (val === null || val === undefined || val === '') {
            setCustomUsdVndState(null)
            try {
                localStorage.removeItem(CUSTOM_USD_VND_KEY)
            } catch {
                // Ignore storage errors
            }
            return
        }
        const num = Number(val)
        if (Number.isFinite(num) && num > 0) {
            setCustomUsdVndState(num)
            try {
                localStorage.setItem(CUSTOM_USD_VND_KEY, String(num))
            } catch {
                // Ignore storage errors
            }
        } else {
            setCustomUsdVndState(null)
            try {
                localStorage.removeItem(CUSTOM_USD_VND_KEY)
            } catch {
                // Ignore storage errors
            }
        }
    }, [])

    const effectiveUsdVnd = useMemo(
        () => (customUsdVnd && customUsdVnd > 0 ? customUsdVnd : usdVndRate),
        [customUsdVnd, usdVndRate]
    )

    // Load lịch sử bạc từ Supabase nếu có kết nối (ưu tiên created_at, tự fallback sang updated_at nếu DB schema khác)
    const fetchSilverFromDb = useCallback(async () => {
        if (!isSupabaseConfigured) return []
        const queryByCol = (col) =>
            supabase
                .from('gold_prices')
                .select('*')
                .eq('metal_type', 'silver')
                .order(col, { ascending: false })
                .limit(60)

        try {
            const primaryCol = silverOrderColRef.current
            let { data, error: dbErr } = await queryByCol(primaryCol)

            if (dbErr && (dbErr.code === '42703' || dbErr.message?.includes(primaryCol))) {
                const fallbackCol = primaryCol === 'created_at' ? 'updated_at' : 'created_at'
                const retry = await queryByCol(fallbackCol)
                data = retry.data
                dbErr = retry.error
                if (!dbErr) {
                    silverOrderColRef.current = fallbackCol
                }
            }

            if (dbErr) throw dbErr
            setDbConnected(true)
            return (data || [])
                .reverse()
                .map((row) => ({
                    ...row,
                    code: row.code || 'XAGUSD',
                    updated_at: row.updated_at || row.created_at
                }))
        } catch {
            return []
        }
    }, [])

    // Cập nhật giá live toàn thị trường (Vàng VN + XAU + XAG)
    const handleManualUpdate = useCallback(async (isAuto = false) => {
        try {
            if (!isAuto) setLoading(true)
            const freshPrices = await fetchLiveMarketPrices()
            setLivePrices(freshPrices)
            setLastUpdate(new Date())
            setError(null)

            if (!isAuto) {
                fetchUsdVndRate().then(setUsdVndRate).catch(() => {})
            }

            // Lưu điểm bạc mới vào chuỗi lịch sử bạc (local + state)
            const silverNow = freshPrices.find((p) => p.code === 'XAGUSD')
            if (silverNow) {
                setSilverSeries((prev) => {
                    const last = prev[prev.length - 1]
                    const isSameMinute =
                        last &&
                        Math.abs(new Date(silverNow.updated_at) - new Date(last.updated_at)) < 45000 &&
                        last.buy_price === silverNow.buy_price
                    if (isSameMinute) return prev
                    const next = [...prev, silverNow].slice(-60)
                    writeSilverCache(next)
                    return next
                })
            }

            // Đồng bộ nền vào Supabase nếu đã cấu hình & có phiên đăng nhập
            if (isSupabaseConfigured) {
                try {
                    const { data: sessionData } = await supabase.auth.getSession()
                    if (sessionData?.session) {
                        const { error: insertErr } = await supabase
                            .from('gold_prices')
                            .insert(freshPrices)
                        if (!insertErr) {
                            setDbConnected(true)
                        }
                    }
                } catch {
                    // Không làm gián đoạn UX nếu DB đang pause
                }
            }

            if (!isAuto) {
                toast.success(`Đã cập nhật ${freshPrices.length} bảng giá vàng & bạc!`)
            }
        } catch (err) {
            setError(err.message)
            if (!isAuto) {
                toast.error(`Lỗi cập nhật giá: ${err.message}`)
            }
        } finally {
            setLoading(false)
        }
    }, [])

    // Load lịch sử theo mã đang chọn & số ngày
    useEffect(() => {
        let cancelled = false

        // Xóa ngay dữ liệu cũ để không bao giờ trộn lịch sử giữa các mã (VD: SJC VND vs XAU/USD)
        setHistoryData([])

        const loadHistory = async () => {
            setHistoryLoading(true)
            try {
                const inst = INSTRUMENT_MAP[selectedCode]
                if (inst?.hasVangTodayHistory) {
                    const items = await fetchInstrumentHistory(selectedCode, selectedDays)
                    if (!cancelled) setHistoryData(items)
                } else if (selectedCode === 'XAGUSD') {
                    const dbItems = await fetchSilverFromDb()
                    if (!cancelled) {
                        setHistoryData(mergeSilverHistory(dbItems, silverSeriesRef.current))
                    }
                }
            } catch (err) {
                console.warn('History fetch warning:', err.message)
            } finally {
                if (!cancelled) setHistoryLoading(false)
            }
        }

        loadHistory()
        return () => {
            cancelled = true
        }
    }, [selectedCode, selectedDays, fetchSilverFromDb])

    // Luôn nối thêm các điểm giá bạc live mới vào biểu đồ ngay cả khi đã có dữ liệu DB
    useEffect(() => {
        if (selectedCode === 'XAGUSD' && silverSeries.length > 0) {
            setHistoryData((prev) => mergeSilverHistory(prev, silverSeries))
        }
    }, [selectedCode, silverSeries])

    // Fetch lần đầu & auto refresh mỗi 60 giây (tỷ giá USD/VND refresh định kỳ mỗi 10 phút)
    useEffect(() => {
        handleManualUpdate(true)
        fetchUsdVndRate().then(setUsdVndRate)

        // Khi có người mở trang web, gửi 1 truy vấn nhẹ để reset bộ đếm 7 ngày của Supabase
        if (isSupabaseConfigured) {
            supabase
                .from('gold_prices')
                .select('id')
                .limit(1)
                .then(({ error: pingErr }) => {
                    if (!pingErr) setDbConnected(true)
                })
                .catch(() => {})
        }

        const priceInterval = setInterval(() => {
            handleManualUpdate(true)
        }, 60000)

        const fxInterval = setInterval(() => {
            fetchUsdVndRate().then(setUsdVndRate).catch(() => {})
        }, 10 * 60 * 1000)

        return () => {
            clearInterval(priceInterval)
            clearInterval(fxInterval)
        }
    }, [handleManualUpdate])

    const selectedInstrument = useMemo(
        () => INSTRUMENT_MAP[selectedCode] || MARKET_INSTRUMENTS[0],
        [selectedCode]
    )

    const selectedLivePrice = useMemo(
        () => livePrices.find((p) => p.code === selectedCode) || null,
        [livePrices, selectedCode]
    )

    const value = {
        // Dữ liệu mới chuẩn hóa
        instruments: MARKET_INSTRUMENTS,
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
        dbConnected,
        usdVndRate,
        customUsdVnd,
        setCustomUsdVnd,
        effectiveUsdVnd,
        // Tương thích ngược với các component cũ (PortfolioTracker, v.v.)
        data: livePrices,
        loading,
        error,
        handleManualUpdate
    }

    return (
        <GoldContext.Provider value={value}>
            {children}
        </GoldContext.Provider>
    )
}
