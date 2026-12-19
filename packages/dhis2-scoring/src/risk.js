/**
 * QIRA + basic 3-question risk scoring (pure; pass config in).
 */

/**
 * Boolean rule language for QIRA scoring (spec R-05): variable names, true, false,
 * !, &&, || and parentheses. Nothing is ever turned into code; any other token is rejected.
 */
const TOKEN_RE = /\s+|&&|\|\||[()!]|[A-Za-z_][A-Za-z0-9_]*/y

export function tokenizeRule(expr) {
    const src = String(expr ?? '')
    const out = []
    TOKEN_RE.lastIndex = 0
    while (TOKEN_RE.lastIndex < src.length) {
        const at = TOKEN_RE.lastIndex
        const m = TOKEN_RE.exec(src)
        if (!m || m.index !== at) {
            throw new Error(`Invalid scoring rule: unexpected "${src.slice(at, at + 8)}"`)
        }
        if (!/^\s+$/.test(m[0])) {out.push(m[0])}
    }
    return out
}

/** Parse a rule into a small tree; throws on unknown variables or bad syntax. */
export function parseRule(expr, allowedVars) {
    const toks = tokenizeRule(expr)
    if (!toks.length) {throw new Error('Invalid scoring rule: empty')}
    let i = 0
    const peek = () => toks[i]
    const take = (t) => {
        if (toks[i] !== t) {throw new Error(`Invalid scoring rule: expected "${t}" in ${expr}`)}
        i++
    }
    const primary = () => {
        const t = toks[i++]
        if (t === undefined) {throw new Error(`Invalid scoring rule: incomplete ${expr}`)}
        if (t === '!') {return { op: '!', a: primary() }}
        if (t === '(') {
            const e = or()
            take(')')
            return e
        }
        if (t === 'true' || t === 'false') {return { lit: t === 'true' }}
        if (/^[A-Za-z_]/.test(t)) {
            if (allowedVars && !allowedVars.has(t)) {
                throw new Error(`Invalid scoring rule: unknown variable "${t}"`)
            }
            return { v: t }
        }
        throw new Error(`Invalid scoring rule: unexpected "${t}"`)
    }
    const and = () => {
        let l = primary()
        while (peek() === '&&') {
            i++
            l = { op: '&&', a: l, b: primary() }
        }
        return l
    }
    function or() {
        let l = and()
        while (peek() === '||') {
            i++
            l = { op: '||', a: l, b: and() }
        }
        return l
    }
    const tree = or()
    if (i !== toks.length) {throw new Error(`Invalid scoring rule: unexpected "${toks[i]}"`)}
    return tree
}

function evalTree(n, vars) {
    if ('lit' in n) {return n.lit}
    if ('v' in n) {return !!vars[n.v]}
    if (n.op === '!') {return !evalTree(n.a, vars)}
    if (n.op === '&&') {return evalTree(n.a, vars) && evalTree(n.b, vars)}
    return evalTree(n.a, vars) || evalTree(n.b, vars)
}

/** Variables a QIRA configuration exposes to its scoring rules. */
export function qiraVariables(qiraCfg) {
    const names = new Set(['SPREAD', 'CAP'])
    for (const d of qiraCfg.domains || []) {
        for (const q of d.questions || []) {
            names.add(q.inverse ? q.code + 'N' : q.code)
        }
    }
    return names
}

/** Returns a list of { index, error } for scoring rules that would be refused. */
export function validateQiraRules(qiraCfg) {
    const allowed = qiraVariables(qiraCfg)
    const out = []
    ;(qiraCfg.scoring || []).forEach((r, index) => {
        try {
            parseRule(r.if, allowed)
        } catch (e) {
            out.push({ index, error: e.message })
        }
    })
    return out
}

function safeEval(expr, vars, allowed) {
    return evalTree(parseRule(expr, allowed), vars)
}

/**
 * @param {Record<string,string|boolean>} answers
 * @param {object} qiraCfg domains + scoring + actions
 */
export function computeQira(answers, qiraCfg) {
    const yesish = (v) =>
        v === 'YES' || v === 'UNKNOWN' || v === true || v === 'true'
    const vars = {}
    for (const d of qiraCfg.domains) {
        for (const q of d.questions) {
            const v = answers[q.code]
            if (q.inverse) {
                vars[q.code + 'N'] = v === 'NO' || v === 'UNKNOWN'
            } else {
                vars[q.code] = v !== 'SKIPPED' && yesish(v)
            }
        }
    }
    vars.SPREAD = !!(vars.S31 || vars.S32)
    vars.CAP = !!(vars.C41 || vars.C42N)
    let risk = 'LOW'
    const allowed = qiraVariables(qiraCfg)
    for (const r of qiraCfg.scoring || []) {
        if (safeEval(r.if, vars, allowed)) {
            risk = r.risk
            break
        }
    }
    const drivers = qiraCfg.domains
        .filter((d) =>
            d.questions.some((q) =>
                q.inverse ? vars[q.code + 'N'] : vars[q.code]
            )
        )
        .map((d) => d.code)
    return {
        risk,
        vars,
        drivers,
        actions: (qiraCfg.actionTypes || {})[risk] || [],
        guidance: (qiraCfg.actions || {})[risk] || [],
    }
}

export function qiraSkipped(domain, answers) {
    return (
        !!domain.skipIf &&
        Object.entries(domain.skipIf).every(([k, v]) => answers[k] === v)
    )
}

export const BASIC = [
    {
        code: 'severity',
        en: 'Severity (deaths, severe illness, vulnerable people)',
        fr: 'Gravité (décès, formes graves, personnes vulnérables)',
        options: ['LOW', 'HIGH'],
    },
    {
        code: 'spread',
        en: 'Potential to spread',
        fr: 'Potentiel de propagation',
        options: ['LOW', 'HIGH'],
    },
    {
        code: 'countermeasures',
        en: 'Effective countermeasures available locally',
        fr: 'Contre-mesures efficaces disponibles localement',
        options: ['YES', 'NO'],
    },
]

export function computeBasic(ans) {
    const bad =
        (ans.severity === 'HIGH') +
        (ans.spread === 'HIGH') +
        (ans.countermeasures === 'NO')
    const risk =
        bad === 3
            ? 'VERY_HIGH'
            : bad === 2
              ? 'HIGH'
              : bad === 1
                ? 'MODERATE'
                : 'LOW'
    return {
        risk,
        drivers: BASIC.filter((q) =>
            q.code === 'countermeasures'
                ? ans[q.code] === 'NO'
                : ans[q.code] === 'HIGH'
        ).map((q) => q.code),
    }
}

/** Compare risk levels against an ordered list (low → high). */
export function riskAtLeast(r, min, order) {
    if (!min) {return true}
    return order.indexOf(r) >= order.indexOf(min)
}
