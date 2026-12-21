import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import ToastContainer from './components/ToastContainer'
import { GoldProvider } from './context/GoldContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <GoldProvider>
            <ToastContainer />
            <App />
        </GoldProvider>
    </React.StrictMode>
)
