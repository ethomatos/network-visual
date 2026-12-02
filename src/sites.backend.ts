import { listRows, listTables } from '@datadog/action-catalog/dd/reference_tables';

// The Reference Table that maps device site keys to map coordinates. Edit
// its rows in Datadog (Reference Tables) to place more devices on the map.
const SITES_TABLE = 'network_visual_sites';
const MAX_ROWS = 1000;

export type SiteRow = {
    siteKey: string;
    siteName: string;
    city: string;
    country: string;
    latitude: number;
    longitude: number;
};

export type SitesResult = {
    tableFound: boolean;
    sites: SiteRow[];
};

function text(value: unknown): string {
    return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

export async function getSites(): Promise<SitesResult> {
    const tables = await listTables({ inputs: { filter_table_name_exact: SITES_TABLE, page_limit: 1 } });
    const tableId = tables.data[0]?.id;
    if (!tableId) {
        return { tableFound: false, sites: [] };
    }

    const rows = await listRows({ inputs: { id: tableId, page_limit: MAX_ROWS } });

    const sites: SiteRow[] = [];
    for (const row of rows.data) {
        const values = row.attributes?.values ?? {};
        const latitude = Number(text(values.latitude));
        const longitude = Number(text(values.longitude));
        const siteKey = text(values.site_key).toLowerCase();
        // Skip rows that cannot be placed, rather than drawing them at 0,0.
        if (
            siteKey === '' ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            Math.abs(latitude) > 90 ||
            Math.abs(longitude) > 180
        ) {
            continue;
        }
        sites.push({
            siteKey,
            siteName: text(values.site_name) || siteKey,
            city: text(values.city),
            country: text(values.country),
            latitude,
            longitude,
        });
    }

    return { tableFound: true, sites };
}
