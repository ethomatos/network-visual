import { createCase } from '@datadog/action-catalog/dd/casem';

import { assertEditor, getSiteAssignments } from './editing.backend';
import { getActiveAlerts } from './monitors.backend';
import { getNetworkDevices } from './networkDevices.backend';
import { HEALTH_LABELS, groupDevices, type SiteGroup } from './siteGroups';
import { getSites } from './sites.backend';

// The Case Management project "Network Visual" (key NETVIS) in the Demo org.
const PROJECT_ID = '4bc6695e-3148-4e96-8315-dd15d81f9ed3';
const DASHBOARD_URL = 'https://demo.datadoghq.com/dashboard/wjh-q8d-ktq';
const MAX_LISTED = 20;
const SITE_NAME_PATTERN = /^[\w .,'()-]{1,64}$/;

export type OpenedCase = {
    key: string;
    url: string;
};

// The page sends only the site name. The case text is built here from the
// same data the map uses, so nothing the browser sends ends up in the case.
async function loadSite(siteName: string): Promise<SiteGroup | null> {
    const [devicesResult, sitesResult, assignments, alertsResult] = await Promise.all([
        getNetworkDevices({ vendors: [], deviceTypes: [] }),
        getSites(),
        getSiteAssignments(),
        getActiveAlerts(),
    ]);
    const assignmentByDevice = new Map(assignments.map((row) => [row.deviceId, row.siteKey]));
    const devices = devicesResult.devices.map((device) => {
        const siteKey = assignmentByDevice.get(device.id);
        return siteKey ? { ...device, siteKey } : device;
    });
    const { groups } = groupDevices(devices, sitesResult.sites, alertsResult.alerts);
    return groups.find((group) => group.name === siteName) ?? null;
}

function list(lines: string[]): string {
    const shown = lines.slice(0, MAX_LISTED);
    const more = lines.length - shown.length;
    return [...shown.map((line) => `- ${line}`), ...(more > 0 ? [`- and ${more} more`] : [])].join('\n');
}

function describe(site: SiteGroup, openedBy: string): string {
    const unreachable = site.devices.filter((device) => device.status === 'unreachable');
    const withDownInterfaces = site.devices
        .filter((device) => device.interfaces.down > 0)
        .sort((a, b) => b.interfaces.down - a.interfaces.down);
    const sections = [
        `Opened from the Network Visual app by ${openedBy}.`,
        `**Site:** ${site.name} (${[site.city, site.country].filter(Boolean).join(', ')})`,
        `**Health:** ${HEALTH_LABELS[site.health]}. ${site.devices.length} devices, ${site.unreachable} unreachable, ${site.interfacesDown} interfaces down.`,
    ];
    if (site.alerts.length > 0) {
        sections.push(
            `**Active alerts (${site.alerts.length}):**\n${list(
                site.alerts.map(
                    (alert) =>
                        `${alert.level === 'alert' ? 'Alert' : 'Warn'}: ${alert.label} on ${alert.deviceName}${alert.interfaceName ? `, ${alert.interfaceName}` : ''} (monitor ${alert.monitorId})`,
                ),
            )}`,
        );
    }
    if (unreachable.length > 0) {
        sections.push(`**Unreachable devices:**\n${list(unreachable.map((device) => `${device.name} (${device.ipAddress})`))}`);
    }
    if (withDownInterfaces.length > 0) {
        sections.push(
            `**Devices with interfaces down:**\n${list(
                withDownInterfaces.map((device) => `${device.name}: ${device.interfaces.down} down`),
            )}`,
        );
    }
    sections.push(`Dashboard: ${DASHBOARD_URL}`);
    return sections.join('\n\n');
}

function priorityFor(site: SiteGroup): 'P2' | 'P3' | 'P4' {
    if (site.unreachable > 0 || site.alertLevel === 'alert') {
        return 'P2';
    }
    return site.health === 'interfaces-down' || site.alertLevel === 'warn' ? 'P3' : 'P4';
}

export async function openSiteCase(siteName: string): Promise<OpenedCase> {
    if (!SITE_NAME_PATTERN.test(siteName)) {
        throw new Error('Invalid site.');
    }
    const editor = await assertEditor();
    const site = await loadSite(siteName);
    if (!site) {
        throw new Error(`Unknown site ${siteName}.`);
    }
    const created = await createCase({
        inputs: {
            project_id: PROJECT_ID,
            title: `${site.name}: ${HEALTH_LABELS[site.health]}${site.alerts.length > 0 ? `, ${site.alerts.length} active alerts` : ''}`,
            description: describe(site, editor.label),
            priority: priorityFor(site),
        },
    });
    return { key: created.key, url: created.url ?? '' };
}
