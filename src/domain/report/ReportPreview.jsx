import { useEffect, useRef } from 'react'
import { safeSvgNode } from './safeSvg.js'

/** Render a report model (banner/table/kpis/…) to React nodes. */
export function ReportPreview({ model, dir = 'ltr' }) {
    if (!model?.blocks?.length) {
        return null
    }
    return (
        <div className="report-doc" dir={dir} data-testid="report-preview">
            {model.blocks.filter(Boolean).map((b, i) => (
                <Block key={i} b={b} />
            ))}
        </div>
    )
}

function cell(c) {
    const o = c !== null && typeof c === 'object' ? c : { text: c }
    return (
        <td
            style={{
                background: o.fill ? `#${o.fill}` : undefined,
                color: o.color
                    ? `#${String(o.color).replace('#', '')}`
                    : undefined,
                fontWeight: o.bold ? 700 : undefined,
                textAlign: o.align || undefined,
                fontSize: o.size ? `${o.size}px` : undefined,
            }}
        >
            {String(o.text ?? '')}
        </td>
    )
}

function Block({ b }) {
    switch (b.type) {
        case 'banner':
            return (
                <div className="r-banner" data-pdf-block>
                    <div className="r-kicker">{b.kicker}</div>
                    <div className="r-title">{b.title}</div>
                    <div className="r-sub">{b.subtitle}</div>
                </div>
            )
        case 'h1':
            return (
                <h2 className="r-h1" data-pdf-block>
                    {b.text}
                </h2>
            )
        case 'h2':
            return (
                <h3 className="r-h2" data-pdf-block>
                    {b.text}
                </h3>
            )
        case 'h3':
            return (
                <h4 className="r-h3" data-pdf-block>
                    {b.text}
                </h4>
            )
        case 'p':
            return (
                <p
                    className={b.muted ? 'r-p muted' : 'r-p'}
                    data-pdf-block
                >
                    {b.text}
                </p>
            )
        case 'note':
            return (
                <div className="r-note" data-pdf-block>
                    {b.text}
                </div>
            )
        case 'bullets':
            return (
                <ul className="r-ul" data-pdf-block>
                    {(b.items || []).map((item, i) => (
                        <li key={i}>{item}</li>
                    ))}
                </ul>
            )
        case 'kpis':
            return (
                <div className="r-kpis" data-pdf-block>
                    {(b.items || []).map((k, i) => (
                        <div className="r-kpi" key={i}>
                            <div
                                className="r-kpi-v"
                                style={
                                    k.color
                                        ? {
                                              color: `#${String(k.color).replace('#', '')}`,
                                          }
                                        : undefined
                                }
                            >
                                {String(k.value)}
                            </div>
                            <div className="r-kpi-l">{k.label}</div>
                            {k.sub ? (
                                <div className="sub">{k.sub}</div>
                            ) : null}
                        </div>
                    ))}
                </div>
            )
        case 'table':
            return (
                <div className="r-table-wrap" data-pdf-block>
                    {b.title ? (
                        <div className="r-table-title">{b.title}</div>
                    ) : null}
                    <table className="r-table">
                        {b.head ? (
                            <thead>
                                <tr>
                                    {b.head.map((c, i) => (
                                        <th key={i}>
                                            {typeof c === 'object'
                                                ? c.text
                                                : c}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                        ) : null}
                        <tbody>
                            {(b.rows || []).map((r, ri) => (
                                <tr key={ri}>
                                    {(r || []).map((c, ci) => (
                                        <FragmentCell key={ci} c={c} />
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )
        case 'image':
            return <ImageBlock b={b} />
        case 'pagebreak':
            return <div className="page-break" />
        default:
            return null
    }
}

function FragmentCell({ c }) {
    return cell(c)
}

function ImageBlock({ b }) {
    const host = useRef(null)
    useEffect(() => {
        const el = host.current
        if (!el) {
            return undefined
        }
        el.replaceChildren()
        if (b.svg && typeof b.svg === 'object' && b.svg.nodeType === 1) {
            el.appendChild(b.svg.cloneNode(true))
        } else if (typeof b.svg === 'string') {
            const node = safeSvgNode(b.svg)
            if (node) {
                el.appendChild(node)
            }
        }
        return undefined
    }, [b.svg])
    return (
        <figure className="r-fig" data-pdf-block>
            <div ref={host} />
            {b.dataUrl ? (
                <img src={b.dataUrl} alt={b.caption || ''} />
            ) : null}
            {b.caption ? <figcaption>{b.caption}</figcaption> : null}
        </figure>
    )
}
