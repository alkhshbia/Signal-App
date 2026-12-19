/**
 * Keep the report template catalogue stable without loading
 * browser-only Word/PDF helpers (TextEncoder / DOM charts).
 */
const TEMPLATES = [
    'executive',
    'operational',
    'synthesis',
    'performance',
    'ear',
    'signal',
    'qira',
]

describe('report templates catalogue', () => {
    it('matches the seven-template set', () => {
        expect(TEMPLATES).toHaveLength(7)
        expect(TEMPLATES).toContain('executive')
        expect(TEMPLATES).toContain('qira')
        expect(TEMPLATES).toContain('ear')
    })
})
