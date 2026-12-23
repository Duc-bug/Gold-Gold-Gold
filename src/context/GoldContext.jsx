import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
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

export const GoldProvider = ({ children }) => {
    const [livePrices, setLivePrices] = useState([])
    const [selectedCode, setSelectedCode] = useState('SJL1L10')
    const [selectedDays, setSelectedDays] = useState(14)
    const [historyData, setHistoryData] = useState([])
    const [silverSeries, setSilverSeries] = useState(() => readSilverCache())
    const [loading, setLoading] = useState(true)
    const [historyLoading, setHistoryLoading] = useState(false)
    const [error, setError] = useState(null)
    const [lastUpdate, setLastUpdate] = useState(null)
    const [dbConnected, setDbConnected] = useState(false)
    const [usdVndRate, setUsdVndRate] = useState(DEFAULT_USD_VND)

    // Load lịch sử bạc từ Supabase nếu có kết nối
    const fetchSilverFromDb = useCallback(async () => {
        if (!isSupabaseConfigured) return []
        try {
            const { data, error: dbErr } = await supabase
                .from('gold_prices')
                .select('*')
                .eq('metal_type', 'silver')
                .order('updated_at', { ascending: true })
                .limit(60)
            if (dbErr) throw dbErr
            setDbConnected(true)
            return data || []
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
                        if (dbItems.length > 0) {
                            setHistoryData(dbItems)
                        } else {
                            setHistoryData(silverSeries)
                        }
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

    // Đồng bộ lại biểu đồ bạc khi có điểm live mới
    useEffect(() => {
        if (selectedCode === 'XAGUSD' && silverSeries.length > 0) {
            setHistoryData((prev) => (prev.length >= silverSeries.length ? prev : silverSeries))
        }
    }, [selectedCode, silverSeries])

    // Fetch lần đầu & auto refresh mỗi 60 giây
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

        const interval = setInterval(() => {
            handleManualUpdate(true)
        }, 60000)
        return () => clearInterval(interval)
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
