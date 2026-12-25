import React from 'react'
import { Toaster } from 'react-hot-toast'

const ToastContainer = () => {
    return (
        <Toaster
            position="top-right"
            reverseOrder={false}
            gutter={8}
            containerClassName=""
            containerStyle={{}}
            toastOptions={{
                // Default options
                duration: 4000,
                style: {
                    background: '#ffffff',
                    color: '#111827',
                    border: '1px solid #e5e7eb',
                    boxShadow: '0 4px 12px rgba(17, 24, 39, 0.08)',
                    borderRadius: '10px',
                    padding: '12px 16px',
                    fontSize: '13px',
                    fontWeight: 500,
                },
                // Success toast
                success: {
                    duration: 3000,
                    iconTheme: {
                        primary: '#10b981',
                        secondary: '#ffffff',
                    },
                },
                // Error toast
                error: {
                    duration: 5000,
                    iconTheme: {
                        primary: '#ef4444',
                        secondary: '#ffffff',
                    },
                },
                // Loading toast
                loading: {
                    iconTheme: {
                        primary: '#f59e0b',
                        secondary: '#ffffff',
                    },
                },
            }}
        />
    )
}

export default ToastContainer
