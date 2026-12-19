jest.mock('./api.js', () => ({
    CONTEXT: '..',
    dsGet: jest.fn(),
    dsSet: jest.fn(),
    withDataStoreLock: jest.fn(async (n, fn) => ({ ran: true, value: await fn() })),
}))
jest.mock('./workflow.js', () => ({ addEvents: jest.fn(async () => ({})), onWorkflowEvent: jest.fn() }))
jest.mock('./config.js', () => ({
    cfg: () => ({ templates: [{ id: 't', subject: 'New {{title}}', body: 'Report: {{title}} at {{location}}' }], rules: [], autoNotify: true }),
    hazardGroupOf: () => 'BIOLOGICAL',
}))
jest.mock('dhis2-notify', () => ({
    ...jest.requireActual('dhis2-notify'),
    sendEmail: jest.fn(async () => ({})),
    sendInbox: jest.fn(async () => ({})),
    usersOfGroup: jest.fn(async (id) => [{ id: 'u-' + id, username: 'user-' + id, email: id + '@example.org' }]),
    usersByName: jest.fn(async () => []),
}))

import { sendEmail, sendInbox, usersByName } from 'dhis2-notify'
import { IDS } from './ids.js'
import { notify, overdueDue, recipientSummary, serverBase, signalLink } from './notify.js'
import { addEvents } from './workflow.js'

const sig = (conf) => ({ id: 'TE1', enrollment: 'EN1', orgUnit: 'OU1', a: { key: 'SIG-XX-1', title: 'Fever in Ali family', confidentiality: conf, stage: 'TRIAGE' } })

describe('notification privacy (R-16)', () => {
    beforeEach(() => jest.clearAllMocks())

    it('a confidential signal sends only key and link, to cleared groups only', async () => {
        await notify(sig('CONFIDENTIAL'), {
            templateId: 't',
            spec: { userGroups: ['triage', 'viewers'], emails: 'outside@example.org', contacts: ['c1'] },
        })
        const [to, subject, body] = sendEmail.mock.calls[0]
        expect(to).toEqual([`${IDS.userGroups.triage}@example.org`.toLowerCase()])
        expect(subject).toContain('SIG-XX-1')
        expect(subject + body).not.toContain('Ali')
        expect(body).toContain('/api/apps/signal-management/index.html#/signal/TE1')
    })

    it('a confidential signal keeps named DHIS2 users and reports what it removed', async () => {
        usersByName.mockResolvedValueOnce([{ id: 'u9', username: 'omar', email: 'omar@example.org' }])
        const r = await notify(sig('CONFIDENTIAL'), {
            templateId: 't',
            spec: { users: ['omar'], userGroups: ['viewers'], emails: 'x@y.org', contacts: ['c1'] },
            inbox: true,
        })
        expect(usersByName).toHaveBeenCalledWith(['omar'])
        expect(sendEmail.mock.calls[0][0]).toEqual(['omar@example.org'])
        expect(r.confidential).toBe(true)
        expect(r.removed).toEqual({ groups: 1, contacts: 1, emails: 1 })
        const status = addEvents.mock.calls[0][1][0].values.notStatus
        expect(status).toContain('3 recipient(s) outside cleared roles')
        expect(status).not.toMatch(/@/)
    })

    it('an open signal still uses the template', async () => {
        await notify(sig('OPEN'), { templateId: 't', spec: { userGroups: ['viewers'] } })
        expect(sendEmail.mock.calls[0][1]).toContain('Fever in Ali family')
    })

    it('the notification log stores counts and groups, never addresses', async () => {
        await notify(sig('OPEN'), { templateId: 't', spec: { userGroups: ['managers'], emails: 'a@b.org' } })
        const logged = addEvents.mock.calls[0][1][0].values.notRecipients
        expect(logged).toBe('2 email | groups: managers')
        expect(logged).not.toMatch(/@/)
        expect(recipientSummary({ emails: ['x@y.z'], groups: [], users: [{}] }, true)).toBe('1 email | inbox: 1')
    })

    it('reports partial delivery without logging provider details', async () => {
        sendInbox.mockRejectedValueOnce(new Error('private@example.org'))
        const result = await notify(sig('OPEN'), { templateId: 't', spec: { userGroups: ['managers'] }, inbox: true })
        expect(result).toMatchObject({ status: 'PARTIAL', error: 'INBOX' })
        expect(addEvents.mock.calls[0][1][0].values.notStatus).toBe('PARTIAL: INBOX')
    })

    it('links are built from the server base URL', () => {
        expect(serverBase('..', 'https://srv.org/nut/api/apps/signal-management/index.html')).toBe('https://srv.org/nut/api/apps')
        expect(serverBase('https://srv.org/nut/', 'http://localhost:3000/')).toBe('https://srv.org/nut')
        expect(signalLink({ id: 'X' }, 'https://srv.org/nut')).toBe('https://srv.org/nut/api/apps/signal-management/index.html#/signal/X')
    })
})

describe('overdue reminders (L-02)', () => {
    const s = (id, stage, at, extra = {}) => ({ id, a: { stage, stageEnteredAt: at, ...extra } })
    it('one reminder per stage entry, historical skipped, capped at 20', () => {
        const all = [s('a', 'TRIAGE', 't1'), s('b', 'TRIAGE', 't1', { historical: 'true' }), s('c', 'VERIFICATION', 't2')]
        const due = overdueDue(all, { c: 'VERIFICATION@t2' }, () => true)
        expect(due.map((x) => x.id)).toEqual(['a'])
        const many = Array.from({ length: 30 }, (_, i) => s('x' + i, 'TRIAGE', 't'))
        expect(overdueDue(many, {}, () => true)).toHaveLength(20)
        expect(overdueDue([s('a', 'VERIFICATION', 't3')], { a: 'TRIAGE@t1' }, () => true)).toHaveLength(1)
    })
})
