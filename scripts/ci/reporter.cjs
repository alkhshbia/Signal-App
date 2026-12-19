const { writeFileSync } = require('node:fs')
const { relative, join } = require('node:path')

module.exports = class SuiteReporter {
    onRunComplete(_, result) {
        const suites = result.testResults.map(suite => ({
            file: relative(process.cwd(), suite.testFilePath),
            passed: suite.numPassingTests,
            failed: suite.numFailingTests,
            skipped: suite.numPendingTests,
        }))
        writeFileSync(join(process.env.LOGS, 'jest.json'), JSON.stringify(suites, null, 2))
    }
}
