import type { DeviceSummary } from './networkDevices.backend';
import type { SiteRow } from './sites.backend';

export type SiteHealth = 'ok' | 'interfaces-down' | 'unreachable';

// Reserved status colors from the dataviz reference palette. They always
// ship with a text label in the legend, never color alone.
export const HEALTH_COLORS: Record<SiteHealth, string> = {
    ok: '#0ca30c',
    'interfaces-down': '#fab219',
    unreachable: '#d03b3b',
};

export const HEALTH_LABELS: Record<SiteHealth, string> = {
    ok: 'All devices ok',
    'interfaces-down': 'Interfaces down',
    unreachable: 'Device unreachable',
};

export type SiteGroup = {
    name: string;
    city: string;
    country: string;
    latitude: number;
    longitude: number;
    devices: DeviceSummary[];
    unreachable: number;
    interfacesDown: number;
    health: SiteHealth;
};

export type GroupedDevices = {
    groups: SiteGroup[];
    unmapped: DeviceSummary[];
};

// Worst state wins: any unreachable device makes the site unreachable,
// otherwise any interface down marks it, otherwise it is ok.
function healthOf(unreachable: number, interfacesDown: number): SiteHealth {
    if (unreachable > 0) {
        return 'unreachable';
    }
    return interfacesDown > 0 ? 'interfaces-down' : 'ok';
}

// Groups devices into one bubble per site name from the Reference Table.
// Devices whose site key has no row stay unmapped.
export function groupDevices(devices: DeviceSummary[], sites: SiteRow[]): GroupedDevices {
    const siteByKey = new Map(sites.map((site) => [site.siteKey, site]));
    const groups = new Map<string, SiteGroup>();
    const unmapped: DeviceSummary[] = [];

    for (const device of devices) {
        const site = siteByKey.get(device.siteKey);
        if (!site) {
            unmapped.push(device);
            continue;
        }
        let group = groups.get(site.siteName);
        if (!group) {
            group = {
                name: site.siteName,
                city: site.city,
                country: site.country,
                latitude: site.latitude,
                longitude: site.longitude,
                devices: [],
                unreachable: 0,
                interfacesDown: 0,
                health: 'ok',
            };
            groups.set(site.siteName, group);
        }
        group.devices.push(device);
        if (device.status === 'unreachable') {
            group.unreachable += 1;
        }
        group.interfacesDown += device.interfaces.down;
    }

    const result = [...groups.values()].map((group) => ({
        ...group,
        health: healthOf(group.unreachable, group.interfacesDown),
    }));
    // Largest first, so small bubbles are drawn on top and stay clickable.
    result.sort((a, b) => b.devices.length - a.devices.length || a.name.localeCompare(b.name));
    return { groups: result, unmapped };
}
