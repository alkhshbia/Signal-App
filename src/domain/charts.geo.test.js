import {
    geoHasPolygons,
    getGeoLoadMeta,
    isPolygonGeometry,
    mapSvg,
    polygonsForLevel,
} from './charts.js'

describe('mapSvg empty boundaries', () => {
    it('shows a clear reason when no polygons exist at the level', () => {
        const svg = mapSvg(new Map(), {
            level: 2,
            values: new Map(),
            legendTitle: 'Open now',
        })
        const text = [...svg.querySelectorAll('text')]
            .map((t) => t.textContent)
            .join(' ')
        expect(text).toMatch(/No boundaries available/)
        expect(text).toMatch(/Open now/)
        // Must not tell the user to “Try Map level = Region” when already on Region
        expect(text).not.toMatch(/Try Map level = Region/)
        expect(text.length).toBeGreaterThan(40)
        expect(getGeoLoadMeta()).toEqual(
            expect.objectContaining({
                count: expect.any(Number),
            })
        )
    })

    it('falls back to another level when the requested level has no polygons', () => {
        const geo = new Map([
            [
                'ou3',
                {
                    id: 'ou3',
                    level: 3,
                    geometry: {
                        type: 'Polygon',
                        coordinates: [
                            [
                                [0, 0],
                                [1, 0],
                                [1, 1],
                                [0, 1],
                                [0, 0],
                            ],
                        ],
                    },
                },
            ],
        ])
        const { polys, level } = polygonsForLevel(geo, 2)
        expect(level).toBe(3)
        expect(polys).toHaveLength(1)
        const svg = mapSvg(geo, { level: 2, values: new Map([['ou3', 4]]) })
        expect(svg.querySelectorAll('path').length).toBeGreaterThan(0)
    })

    it('renders a reported zero while leaving a missing value unlabeled', () => {
        const ring = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]
        const geo = new Map(
            ['zero', 'missing'].map((id, index) => [
                id,
                {
                    id,
                    level: 2,
                    geometry: {
                        type: 'Polygon',
                        coordinates: [ring.map(([x, y]) => [x + index * 2, y])],
                    },
                },
            ])
        )
        const svg = mapSvg(geo, {
            level: 2,
            values: new Map([['zero', 0]]),
            labels: false,
            legendTitle: 'Cases',
        })
        const paths = [...svg.querySelectorAll('path')]
        const zero = paths.find((path) => path.querySelector('title')?.textContent.endsWith(': 0'))
        const missing = paths.find((path) => path.querySelector('title')?.textContent.endsWith(': —'))
        expect(zero).not.toBeNull()
        expect(missing).not.toBeNull()
        expect(zero.getAttribute('fill')).toBe('#e3f2fd')
        expect(missing.getAttribute('fill')).toBe('#eceff1')
    })

    it('geoHasPolygons is false for empty or point-only maps', () => {
        expect(geoHasPolygons(new Map(), 2)).toBe(false)
        const pts = new Map([
            [
                'pt',
                {
                    id: 'pt',
                    level: 2,
                    geometry: { type: 'Point', coordinates: [44, 11] },
                },
            ],
        ])
        expect(geoHasPolygons(pts, 2)).toBe(false)
        const poly = new Map([
            [
                'poly',
                {
                    id: 'poly',
                    level: 2,
                    geometry: {
                        type: 'Polygon',
                        coordinates: [
                            [
                                [0, 0],
                                [1, 0],
                                [1, 1],
                                [0, 0],
                            ],
                        ],
                    },
                },
            ],
        ])
        expect(geoHasPolygons(poly, 2)).toBe(true)
    })

    it('ignores Point geometries when picking polygons', () => {
        expect(isPolygonGeometry({ type: 'Point', coordinates: [0, 0] })).toBe(
            false
        )
        const geo = new Map([
            [
                'pt',
                {
                    id: 'pt',
                    level: 2,
                    geometry: { type: 'Point', coordinates: [44, 11] },
                },
            ],
            [
                'poly',
                {
                    id: 'poly',
                    level: 1,
                    geometry: {
                        type: 'Polygon',
                        coordinates: [
                            [
                                [0, 0],
                                [2, 0],
                                [2, 2],
                                [0, 2],
                                [0, 0],
                            ],
                        ],
                    },
                },
            ],
        ])
        const { polys, level } = polygonsForLevel(geo, 2)
        expect(level).toBe(1)
        expect(polys.map((p) => p.id)).toEqual(['poly'])
    })
})
