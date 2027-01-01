export default async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD')
        return res.status(405).json({ error: 'Method not allowed' })
    }

    const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
        .trim()
        .replace(/\/$/, '')
    const supabaseKey = (
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_SECRET_KEY ||
        process.env.VITE_SUPABASE_ANON_KEY ||
        ''
    ).trim()

    if (!supabaseUrl || !supabaseKey) {
        return res.status(500).json({
            ok: false,
            error: 'Missing SUPABASE_URL or Supabase API key in Vercel Environment Variables'
        })
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)

    try {
        const pingRes = await fetch(`${supabaseUrl}/rest/v1/gold_prices?select=id&limit=1`, {
            method: 'GET',
            headers: {
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`
            },
            signal: controller.signal
        })

        const pingedAt = new Date().toISOString()
        if (!pingRes.ok) {
            const detail = await pingRes.text()
            return res.status(502).json({
                ok: false,
                status: pingRes.status,
                pingedAt,
                error: detail.slice(0, 200)
            })
        }

        return res.status(200).json({
            ok: true,
            status: pingRes.status,
            pingedAt
        })
    } catch (err) {
        return res.status(502).json({
            ok: false,
            error: err.message || 'Keepalive ping failed'
        })
    } finally {
        clearTimeout(timer)
    }
}
