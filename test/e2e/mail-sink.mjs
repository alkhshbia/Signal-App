// A mailbox for tests: accepts any mail over SMTP, delivers nothing, and keeps what it got.
import { createServer } from 'node:net'

const decode = (raw) => {
    const [head, ...rest] = raw.split('\r\n\r\n')
    let body = rest.join('\r\n\r\n')
    if (/quoted-printable/i.test(raw)) {
        const bytes = body.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
        body = Buffer.from(bytes, 'latin1').toString('utf8')
    }
    return { head, body }
}

export function mailSink() {
    const mails = []
    let refuse = false
    const server = createServer((socket) => {
        let data = null
        let to = []
        let pending = ''
        const say = (line) => socket.write(`${line}\r\n`)
        socket.on('error', () => {})
        say('220 sink')
        socket.on('data', (chunk) => {
            pending += chunk.toString('latin1')
            let at
            while ((at = pending.indexOf('\r\n')) >= 0) {
                const line = pending.slice(0, at)
                pending = pending.slice(at + 2)
                if (data !== null) {
                    if (line === '.') {
                        mails.push({ to, ...decode(data) })
                        data = null
                        to = []
                        say('250 kept')
                    } else {data += `${line.replace(/^\.\./, '.')}\r\n`}
                } else if (/^DATA/i.test(line)) {
                    data = ''
                    say('354 go on')
                } else if (/^RCPT/i.test(line)) {
                    if (refuse) {say('550 refused')} else {
                        to.push(line.match(/<(.*)>/)?.[1] || line)
                        say('250 ok')
                    }
                } else if (/^QUIT/i.test(line)) {
                    say('221 bye')
                    socket.end()
                } else {say('250 ok')}
            }
        })
    })
    return {
        mails,
        refuse: (x) => { refuse = x },
        listen: (port) => new Promise((done) => server.listen(port, '0.0.0.0', done)),
        close: () => server.close(),
    }
}
