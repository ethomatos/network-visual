import type { ActiveAlert, AlertLevel } from './monitors.backend';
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

// Ring colors for monitors in Alert or Warn. The same reserved status hues,
// drawn as a ring so they read apart from the bubble fill.
export const ALERT_COLORS: Record<AlertLevel, string> = {
    alert: '#d03b3b',
    warn: '#fab219',
};

export const ALERT_LABELS: Record<AlertLevel, string> = {
    alert: 'Monitor in Alert',
    warn: 'Monitor in Warn',
};

export type DeviceAlert = ActiveAlert & { deviceName: string };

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
    alerts: DeviceAlert[];
    alertLevel: AlertLevel | null;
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

// Matches monitor groups to devices. SNMP monitors name the device by IP in
// snmp_device; IPs are only unique among SNMP devices, so that match is limited
// to them. Other monitors name it by device_hostname.
export function alertsByDevice(devices: DeviceSummary[], alerts: ActiveAlert[]): Map<string, DeviceAlert[]> {
    const byIp = new Map<string, DeviceSummary>();
    const byName = new Map<string, DeviceSummary>();
    for (const device of devices) {
        if (device.integration === 'snmp' && device.ipAddress) {
            byIp.set(device.ipAddress, device);
        }
        byName.set(device.name.toLowerCase(), device);
    }
    const result = new Map<string, DeviceAlert[]>();
    for (const alert of alerts) {
        const device = (alert.snmpDevice && byIp.get(alert.snmpDevice)) || (alert.hostname && byName.get(alert.hostname));
        if (!device) {
            continue;
        }
        const list = result.get(device.id) ?? [];
        list.push({ ...alert, deviceName: device.name });
        result.set(device.id, list);
    }
    return result;
}

// Groups devices into one bubble per site name from the Reference Table.
// Devices whose site key has no row stay unmapped.
export function groupDevices(
    devices: DeviceSummary[],
    sites: SiteRow[],
    alerts: ActiveAlert[] = [],
): GroupedDevices {
    const deviceAlerts = alertsByDevice(devices, alerts);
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
                alerts: [],
                alertLevel: null,
            };
            groups.set(site.siteName, group);
        }
        group.devices.push(device);
        if (device.status === 'unreachable') {
            group.unreachable += 1;
        }
        group.interfacesDown += device.interfaces.down;
        group.alerts.push(...(deviceAlerts.get(device.id) ?? []));
    }

    const result = [...groups.values()].map((group) => ({
        ...group,
        health: healthOf(group.unreachable, group.interfacesDown),
        alertLevel: group.alerts.some((alert) => alert.level === 'alert')
            ? ('alert' as const)
            : group.alerts.length > 0
              ? ('warn' as const)
              : null,
    }));
    // Largest first, so small bubbles are drawn on top and stay clickable.
    result.sort((a, b) => b.devices.length - a.devices.length || a.name.localeCompare(b.name));
    return { groups: result, unmapped };
}
