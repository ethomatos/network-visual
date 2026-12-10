import { searchMonitorGroups } from '@datadog/action-catalog/dd/monitor';
import { listRows, listTables } from '@datadog/action-catalog/dd/reference_tables';

// The Reference Table that lists which monitors count for the map. Many SEs
// share the Demo org, so only these monitors make a site pulse. Edit its rows
// in Datadog (Reference Tables) to change the list, no redeploy needed.
const MONITORS_TABLE = 'network_visual_monitors';
const MAX_MONITORS = 50;
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const MONITOR_ID_PATTERN = /^\d{1,12}$/;

export type AlertLevel = 'alert' | 'warn';

export type ActiveAlert = {
    monitorId: number;
    label: string;
    level: AlertLevel;
    // How the group names its device. SNMP monitors use snmp_device (the
    // device IP); others use device_hostname (the device name).
    snmpDevice: string;
    hostname: string;
    interfaceName: string;
};

export type AlertsResult = {
    tableFound: boolean;
    monitorCount: number;
    alerts: ActiveAlert[];
};

function text(value: unknown): string {
    return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function tagValue(tags: string[], key: string): string {
    const tag = tags.find((item) => item.startsWith(`${key}:`));
    return tag ? tag.slice(key.length + 1) : '';
}

async function readMonitorList(): Promise<Map<number, string> | null> {
    const tables = await listTables({ inputs: { filter_table_name_exact: MONITORS_TABLE, page_limit: 1 } });
    const tableId = tables.data[0]?.id;
    if (!tableId) {
        return null;
    }
    const rows = await listRows({ inputs: { id: tableId, page_limit: MAX_MONITORS } });
    const monitors = new Map<number, string>();
    for (const row of rows.data) {
        const values = row.attributes?.values ?? {};
        const id = text(values.monitor_id);
        if (MONITOR_ID_PATTERN.test(id)) {
            monitors.set(Number(id), text(values.label));
        }
    }
    return monitors;
}

export async function getActiveAlerts(): Promise<AlertsResult> {
    const monitors = await readMonitorList();
    if (!monitors) {
        return { tableFound: false, monitorCount: 0, alerts: [] };
    }
    if (monitors.size === 0) {
        return { tableFound: true, monitorCount: 0, alerts: [] };
    }

    const query = `id:(${[...monitors.keys()].join(' OR ')}) (status:alert OR status:warn)`;
    const alerts: ActiveAlert[] = [];

    for (let page = 0; page < MAX_PAGES; page += 1) {
        const response = await searchMonitorGroups({ inputs: { query, page, per_page: PAGE_SIZE } });
        const groups = response.groups ?? [];
        for (const group of groups) {
            const status = (group.status ?? '').toLowerCase();
            const monitorId = group.monitor_id ?? 0;
            if ((status !== 'alert' && status !== 'warn') || !monitors.has(monitorId)) {
                continue;
            }
            const tags = group.group_tags ?? [];
            alerts.push({
                monitorId,
                label: monitors.get(monitorId) || group.monitor_name || `Monitor ${monitorId}`,
                level: status,
                snmpDevice: tagValue(tags, 'snmp_device'),
                hostname: tagValue(tags, 'device_hostname').toLowerCase(),
                interfaceName: tagValue(tags, 'interface'),
            });
        }
        if (groups.length < PAGE_SIZE) {
            break;
        }
    }

    return { tableFound: true, monitorCount: monitors.size, alerts };
}
