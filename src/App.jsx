// DHIS2 App Platform entry point. The app's screens are plain DOM modules (src/main.js and src/views/*),
// mounted into one container; no DHIS2 UI library is used.
import React, { useEffect, useRef, useState } from 'react'
import { loadScript, loadCss } from './appBase.js'
import './styles.css'

let started = false

const App = () => {
    const ref = useRef(null)
    const [error, setError] = useState(null)
    useEffect(() => {
        if (started) return
        started = true
        loadCss('vendor/leaflet.css')
        loadScript('vendor/leaflet.js')
            .catch((e) => console.warn(e))
            .then(() => import('./main.js'))
            .catch((e) => setError(e.message))
    }, [])
    return (
        <>
            {error && <p className="error">{error}</p>}
            <div id="app" ref={ref} />
        </>
    )
}

export default App
