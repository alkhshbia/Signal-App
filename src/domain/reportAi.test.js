import { reportAiFacts, TITLE_WITHHELD } from './reportAi.js'

const signals = [
    {
        a: {
            key: 'SIG-001',
            title: 'Cholera at the market',
            confidentiality: 'OPEN',
        },
    },
    {
        a: {
            key: 'SIG-002',
            title: 'VIP case in the capital',
            confidentiality: 'CONFIDENTIAL',
        },
    },
]
const blocks = [
    { type: 'kpis', items: [{ label: 'Signals', value: 2 }] },
    {
        type: 'table',
        head: ['Key', 'Title'],
        rows: [
            ['SIG-001', 'Cholera at the market'],
            ['SIG-002', { text: 'VIP case in the capital' }],
        ],
    },
    { type: 'bullets', items: ['SIG-002 escalated', 'Two signals this week'] },
    { type: 'p', text: 'not sent' },
]

describe('Draft with AI uses the enrichment privacy settings', () => {
    it('drops confidential signals and withholds titles by default', () => {
        const { text, droppedRows } = reportAiFacts(blocks, signals, {})
        expect(text).not.toMatch(/SIG-002|VIP/)
        expect(text).not.toMatch(/Cholera at the market/)
        expect(text).toContain(`SIG-001 | ${TITLE_WITHHELD}`)
        expect(text).toContain('Signals: 2')
        expect(text).toContain('Two signals this week')
        expect(text).not.toContain('not sent')
        expect(droppedRows).toBe(2)
    })

    it('keeps them when the administrator allows it', () => {
        const { text } = reportAiFacts(blocks, signals, {
            allowConfidential: true,
            shareTitle: true,
        })
        expect(text).toContain('SIG-002 | VIP case in the capital')
        expect(text).toContain('Cholera at the market')
    })
})
