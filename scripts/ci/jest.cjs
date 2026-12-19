// Extend the platform defaults. Capture actual Jest results for discovery checks.
module.exports = {
    reporters: ['default', require.resolve('./reporter.cjs')],
}
