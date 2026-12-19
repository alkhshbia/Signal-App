declare module '*.module.css' {
    const classes: { readonly [key: string]: string }
    export default classes
}

declare module '*.json' {
    const value: unknown
    export default value
}

declare module '@dhis2/d2-i18n' {
    const i18n: {
        t: (key: string, options?: Record<string, unknown>) => string
    }
    export default i18n
}
