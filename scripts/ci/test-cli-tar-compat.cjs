const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const fetchAndExtract = require('@dhis2/cli-helpers-engine/lib/cache/fetchAndExtract')
const axios = require(
    require.resolve('axios', {
        paths: [path.dirname(require.resolve('@dhis2/cli-helpers-engine'))],
    })
)
const tar = require('tar')

const main = async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-cli-tar-'))
    const archive = path.join(root, 'fixture.tar.gz')
    const out = path.join(root, 'out')
    const originalGet = axios.get

    try {
        fs.mkdirSync(path.join(root, 'package'), { recursive: true })
        fs.writeFileSync(
            path.join(root, 'package', 'probe.txt'),
            'tar extraction ok'
        )
        await tar.c(
            { cwd: root, gzip: true, file: archive },
            ['package/probe.txt']
        )

        let receivedRequest
        axios.get = async (url, options) => {
            receivedRequest = { options, url }
            const stream = fs.createReadStream(archive)
            return { data: stream, status: 200 }
        }
        try {
            await fetchAndExtract({
                url: 'https://synthetic.invalid/fixture.tar.gz',
                name: 'synthetic fixture',
                tmpLoc: path.join(root, 'extract-tmp'),
                outLoc: out,
                raw: false,
            })
        } finally {
            axios.get = originalGet
        }

        assert.equal(
            fs.readFileSync(path.join(out, 'probe.txt'), 'utf8'),
            'tar extraction ok'
        )
        assert.equal(receivedRequest.url, 'https://synthetic.invalid/fixture.tar.gz')
        assert.equal(receivedRequest.options.responseType, 'stream')
        assert.equal(receivedRequest.options.validateStatus(399), true)
        assert.equal(receivedRequest.options.validateStatus(400), false)
        console.log('DHIS2 helper tar.gz extraction with tar 8: PASS')
    } finally {
        axios.get = originalGet
        fs.rmSync(root, { recursive: true, force: true })
    }
}

main().catch((error) => {
    console.error(error)
    process.exitCode = 1
})
