import { getInterfaces, listDevices } from '@datadog/action-catalog/dd/networkdevicemonitoring';

// Keep responses small and bounded. The frontend cannot change these.
const MAX_DEVICES = 500;
const MAX_INTERFACES = 500;

// Tag values and device ids come from the dashboard or the page, so only
// accept plain identifier characters and drop anything else.
const TAG_VALUE_PATTERN = /^[\w.\-/]{1,64}$/;
const DEVICE_ID_PATTERN = /^[\w.:\-/]{1,200}$/;

export type DeviceFilters = {
    vendors: string[];
    deviceTypes: string[];
};

export type InterfaceStatus = 'up' | 'down' | 'warning' | 'off';

export type InterfaceCounts = Record<InterfaceStatus, number>;

export type DeviceSummary = {
    id: string;
    name: string;
    vendor: string;
    deviceType: string;
    model: string;
    ipAddress: string;
    location: string;
    // Key into the network_visual_sites Reference Table. Empty when the
    // device carries no site information at all.
    siteKey: string;
    // How NDM collects the device. Only 'snmp' devices report the snmp.if*
    // interface metrics that the site charts use.
    integration: string;
    status: string;
    interfaces: InterfaceCounts;
};

export type DevicesResult = {
    devices: DeviceSummary[];
    totalMatching: number;
};

export type FilterOptions = {
    vendors: string[];
    deviceTypes: string[];
};

export type InterfaceSummary = {
    index: number | null;
    name: string;
    alias: string;
    description: string;
    status: InterfaceStatus | 'unknown';
};

function cleanValues(values: string[]): string[] {
    return values
        .map((value) => value.trim().toLowerCase())
        .filter((value) => value !== '' && value !== '*' && TAG_VALUE_PATTERN.test(value));
}

function tagValue(tags: string[], key: string): string {
    const tag = tags.find((item) => item.startsWith(`${key}:`));
    return tag ? tag.slice(key.length + 1) : '';
}

// The geolocation tag is the most specific site name NDM devices carry. Fall
// back to the device location, then to a location tag, then to the site_name
// tag that integrations such as Aruba Central set.
function siteKeyFor(tags: string[], location: string): string {
    return (tagValue(tags, 'geolocation') || location || tagValue(tags, 'location') || tagValue(tags, 'site_name'))
        .trim()
        .toLowerCase();
}

function uniqueSorted(values: string[]): string[] {
    return [...new Set(values.filter((value) => value !== ''))].sort();
}

export async function getNetworkDevices(filters: DeviceFilters): Promise<DevicesResult> {
    const vendors = cleanValues(filters.vendors);
    const deviceTypes = cleanValues(filters.deviceTypes);

    // The API ANDs tag filters, so it can only filter on a single value per
    // tag. With several values for one tag, fetch more and filter here.
    const tagFilters: string[] = [];
    if (vendors.length === 1) {
        tagFilters.push(`device_vendor:${vendors[0]}`);
    }
    if (deviceTypes.length === 1) {
        tagFilters.push(`device_type:${deviceTypes[0]}`);
    }

    const response = await listDevices({
        inputs: {
            page_size: MAX_DEVICES,
            sort: 'name',
            ...(tagFilters.length > 0 ? { filter_tag: tagFilters.join(',') } : {}),
        },
    });

    const allDevices = (response.data ?? []).map((device): DeviceSummary => {
        const attributes = device.attributes ?? {};
        const counts = attributes.interface_statuses ?? {};
        return {
            id: device.id ?? '',
            name: attributes.name ?? device.id ?? 'unknown',
            vendor: attributes.vendor ?? '',
            deviceType: attributes.device_type ?? '',
            model: attributes.model ?? '',
            ipAddress: attributes.ip_address ?? '',
            location: attributes.location ?? '',
            siteKey: siteKeyFor(attributes.tags ?? [], attributes.location ?? ''),
            integration: attributes.integration ?? '',
            status: attributes.status ?? 'unknown',
            interfaces: {
                up: counts.up ?? 0,
                down: counts.down ?? 0,
                warning: counts.warning ?? 0,
                off: counts.off ?? 0,
            },
        };
    });

    const devices = allDevices.filter(
        (device) =>
            (vendors.length === 0 || vendors.includes(device.vendor)) &&
            (deviceTypes.length === 0 || deviceTypes.includes(device.deviceType)),
    );

    const isFilteredHere = vendors.length > 1 || deviceTypes.length > 1;

    return {
        devices,
        totalMatching: isFilteredHere
            ? devices.length
            : (response.meta?.page?.total_filtered_count ?? devices.length),
    };
}

export async function getFilterOptions(): Promise<FilterOptions> {
    const response = await listDevices({ inputs: { page_size: MAX_DEVICES } });
    const attributes = (response.data ?? []).map((device) => device.attributes ?? {});

    return {
        vendors: uniqueSorted(attributes.map((item) => item.vendor ?? '')),
        deviceTypes: uniqueSorted(attributes.map((item) => item.device_type ?? '')),
    };
}

export async function getDeviceInterfaces(deviceId: string): Promise<InterfaceSummary[]> {
    if (!DEVICE_ID_PATTERN.test(deviceId)) {
        throw new Error('Invalid device id.');
    }

    const response = await getInterfaces({ inputs: { device_id: deviceId } });

    return (response.data ?? [])
        .slice(0, MAX_INTERFACES)
        .map((item): InterfaceSummary => {
            const attributes = item.attributes ?? {};
            return {
                index: attributes.index ?? null,
                name: attributes.name ?? item.id ?? 'unknown',
                alias: attributes.alias ?? '',
                description: attributes.description ?? '',
                status: attributes.status ?? 'unknown',
            };
        })
        .sort((a, b) => (a.index ?? Number.MAX_SAFE_INTEGER) - (b.index ?? Number.MAX_SAFE_INTEGER));
}
