import { renderToString } from 'react-dom/server'
import { SignalEnrichTab } from './SignalEnrichTab.jsx'

jest.mock('react-router-dom', () => ({
    Link: ({ to, children }) => <a href={String(to)}>{children}</a>,
}))
jest.mock('../../domain/ai.js', () => ({
    aiAvailable: jest.fn(() => Promise.resolve(false)),
}))
jest.mock('../../domain/enrich.js', () => ({
    enrichBlockedReason: () => '',
    runEnrichment: jest.fn(),
    sharedFacts: () => ({}),
    sources: () => [],
}))
jest.mock('../../domain/store.js', () => ({
    can: () => false,
}))

describe('SignalEnrichTab URL scheme validation', () => {
    it('renders anchors only for http(s) URLs and plain text for unsafe schemes', () => {
        const sig = {
            a: {},
            events: [
                {
                    event: 'ev1',
                    stage: 'enrichment',
                    createdAt: '2026-01-01T00:00:00.000Z',
                    v: {
                        enrSources: JSON.stringify({
                            results: [
                                {
                                    source: 'WHO',
                                    date: '2026-01-01',
                                    title: 'Valid HTTPS',
                                    url: 'https://www.who.int/news/1',
                                },
                                {
                                    source: 'News',
                                    date: '2026-01-01',
                                    title: 'Valid HTTP',
                                    url: 'http://example.org/item',
                                },
                                {
                                    source: 'Bad',
                                    date: '2026-01-01',
                                    title: 'Malicious JS',
                                    url: 'javascript:alert(1)',
                                },
                                {
                                    source: 'Bad2',
                                    date: '2026-01-01',
                                    title: 'Malicious Data',
                                    url: 'data:text/html,<script>alert(1)</script>',
                                },
                            ],
                        }),
                    },
                },
            ],
        }

        const out = renderToString(
            <SignalEnrichTab sig={sig} onRefresh={jest.fn()} toast={jest.fn()} />
        )

        expect(out).toContain('href="https://www.who.int/news/1"')
        expect(out).toContain('href="http://example.org/item"')
        expect(out).not.toMatch(/href="javascript:/i)
        expect(out).not.toMatch(/href="data:/i)
        expect(out).not.toContain('href="#"')
        expect(out).toContain('Malicious JS')
        expect(out).toContain('Malicious Data')
    })
})
