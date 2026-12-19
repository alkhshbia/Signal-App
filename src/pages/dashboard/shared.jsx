import { Link } from 'react-router-dom'
import { optLabel } from '../../domain/options.js'
import { ouName } from '../../domain/store.js'
import { ouAncestor } from './perfScope.js'

export function Section({ title, children }) {
    return (
        <section className="card" style={{ marginTop: 12 }}>
            <h3 style={{ marginTop: 0 }}>{title}</h3>
            {children}
        </section>
    )
}

export function IncidentCell({ sig }) {
    if (!sig) {
        return '—'
    }
    return (
        <>
            <Link to={`/signal/${sig.id}`}>{sig.a.key}</Link>
            <div className="sub">
                {optLabel('hazard', sig.a.hazard) || '—'} ·{' '}
                {ouName(ouAncestor(sig.orgUnit, 2)) ||
                    ouName(sig.orgUnit) ||
                    '—'}
            </div>
        </>
    )
}
