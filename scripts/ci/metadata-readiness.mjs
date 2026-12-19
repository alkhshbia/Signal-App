import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

/** Counts metadata indicators only. This cannot certify server permissions or validation. */
export function metadataReadiness(metadata) {
    if (!metadata || !Array.isArray(metadata.programs) ||
        !Array.isArray(metadata.trackedEntityAttributes) ||
        !Array.isArray(metadata.programStages)) {
        throw new TypeError('Metadata must include programs, trackedEntityAttributes, and programStages arrays')
    }
    if (metadata.programRules !== undefined && !Array.isArray(metadata.programRules)) {
        throw new TypeError('Metadata programRules must be an array when present')
    }
    const compulsoryStageDataElements = metadata.programStages.reduce((count, stage) => {
        if (!Array.isArray(stage.programStageDataElements)) {
            throw new TypeError(`Program stage ${stage.id || '(unknown)'} has no data-element list`)
        }
        return count + stage.programStageDataElements.filter((item) => item.compulsory === true).length
    }, 0)
    return {
        openPrograms: metadata.programs.filter((program) => program.accessLevel === 'OPEN').length,
        confidentialAttributes: metadata.trackedEntityAttributes.filter((attribute) => attribute.confidential === true).length,
        compulsoryStageDataElements,
        programRules: (metadata.programRules || []).length,
        scope: 'Bundled public/metadata.json only. Indicators do not certify effective server permissions or workflow validation.',
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const source = await readFile(new URL('../../public/metadata.json', import.meta.url), 'utf8')
    const metadata = JSON.parse(source)
    console.log(JSON.stringify(metadataReadiness(metadata), null, 2))
}
