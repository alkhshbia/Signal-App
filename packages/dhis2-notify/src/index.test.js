import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
    renderTemplate,
    collectEmails,
    emailRe,
    isHtml,
    emailHtml,
} from './index.js'

describe('dhis2-notify', () => {
    it('renderTemplate substitutes placeholders', () => {
        assert.equal(
            renderTemplate('Hello {{ name }}', { name: 'Ada' }),
            'Hello Ada'
        )
        assert.equal(
            renderTemplate(
                'Go {{ link }}',
                { link: 'https://x' },
                { html: true }
            ),
            'Go <a href="https://x">https://x</a>'
        )
        assert.equal(
            renderTemplate(
                'Go {{ link }}',
                { link: 'http://example.org/a' },
                { html: true }
            ),
            'Go <a href="http://example.org/a">http://example.org/a</a>'
        )
    })

    it('renderTemplate only wraps http(s) links in anchor tags', () => {
        for (const bad of [
            'javascript:alert(1)',
            'JAVASCRIPT:alert(1)',
            'data:text/html,<script>alert(1)</script>',
            'vbscript:msgbox(1)',
            '/relative/path',
        ]) {
            const out = renderTemplate(
                'Go {{ link }}',
                { link: bad },
                { html: true }
            )
            assert.ok(!out.includes('<a '), `should not wrap ${bad}`)
            assert.ok(!out.includes('<script>'), `should escape ${bad}`)
        }
    })

    it('emailHtml escapes title and footer while preserving bodyHtml', () => {
        const out = emailHtml('<p>Body</p>', {
            title: '<script>alert(1)</script> & "Title"',
            footer: '<img src=x onerror=alert(2)> \'Footer\'',
        })
        assert.ok(out.includes('<p>Body</p>'))
        assert.ok(
            out.includes(
                '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Title&quot;'
            )
        )
        assert.ok(
            out.includes(
                '&lt;img src=x onerror=alert(2)&gt; &#39;Footer&#39;'
            )
        )
        assert.ok(!out.includes('<script>'))
        assert.ok(!out.includes('<img'))
    })

    it('emailHtml omits empty title and footer blocks', () => {
        const out = emailHtml('<p>Only body</p>')
        assert.ok(out.includes('<p>Only body</p>'))
        assert.ok(!out.includes('background-color: #1f3a60'))
        assert.ok(!out.includes('color: #78909c'))
    })

    it('collectEmails dedupes and validates', () => {
        assert.deepEqual(
            collectEmails(['a@b.com', 'bad', 'A@B.com'], ['c@d.com']),
            ['a@b.com', 'c@d.com']
        )
        assert.ok(emailRe.test('x@y.z'))
    })

    it('isHtml detects markup', () => {
        assert.equal(isHtml('<p>Hi</p>'), true)
        assert.equal(isHtml('plain'), false)
    })
})
