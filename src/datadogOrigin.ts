// The Datadog page that hosts the app, so monitor and case links open in the same
// org. Falls back to the US1 app when the host cannot be read.
export function datadogOrigin(): string {
    const candidates = [window.location.ancestorOrigins?.[0], document.referrer];
    for (const candidate of candidates) {
        try {
            const origin = candidate ? new URL(candidate).origin : '';
            if (/^https:\/\/[\w.-]+\.(datadoghq\.(com|eu)|ddog-gov\.com)$/.test(origin)) {
                return origin;
            }
        } catch {
            // Not a URL. Try the next one.
        }
    }
    return 'https://app.datadoghq.com';
}
