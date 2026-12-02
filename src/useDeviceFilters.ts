import { useState } from 'react';
import { useDatadogAppInput } from '@datadog/apps-frontend/inputs/react';
import { datadogDashboard } from '@datadog/apps-frontend/inputs/schema';

import type { DeviceFilters } from './networkDevices.backend';

type TemplateVariable = {
    name: string;
    value: string;
    values?: string[];
    prefix?: string;
};

// A dashboard template variable matches when its tag prefix is the NDM tag,
// or when it is simply named after the filter.
const VENDOR_KEYS = ['device_vendor', 'vendor'];
const DEVICE_TYPE_KEYS = ['device_type', 'type'];

// Returns null when the dashboard has no matching variable, so the local
// filter stays usable. An empty array means the variable is set to all.
function findValues(variables: readonly TemplateVariable[], keys: string[]): string[] | null {
    const variable =
        variables.find((item) => item.prefix !== undefined && keys.includes(item.prefix)) ??
        variables.find((item) => keys.includes(item.name.toLowerCase()));
    if (!variable) {
        return null;
    }
    const values = variable.values && variable.values.length > 0 ? variable.values : [variable.value];
    // "*" means "all" on a dashboard, which is the same as no filter.
    return values.filter((value) => value !== '' && value !== '*');
}

export type DeviceFilterState = {
    // True once the embedding dashboard has answered, even with no variables.
    isEmbedded: boolean;
    isPending: boolean;
    filters: DeviceFilters;
    // Which filters the dashboard controls. Those cannot be changed locally.
    vendorFromDashboard: boolean;
    deviceTypeFromDashboard: boolean;
    setVendor: (vendor: string | null) => void;
    setDeviceType: (deviceType: string | null) => void;
};

export function useDeviceFilters(): DeviceFilterState {
    const dashboard = useDatadogAppInput(datadogDashboard);
    const [localVendor, setVendor] = useState<string | null>(null);
    const [localDeviceType, setDeviceType] = useState<string | null>(null);

    const variables = dashboard.status === 'ready' ? dashboard.fields.dashboard.templateVariables : [];
    const dashboardVendors = findValues(variables, VENDOR_KEYS);
    const dashboardDeviceTypes = findValues(variables, DEVICE_TYPE_KEYS);

    return {
        isEmbedded: dashboard.status === 'ready',
        isPending: dashboard.status === 'pending',
        filters: {
            vendors: dashboardVendors ?? (localVendor ? [localVendor] : []),
            deviceTypes: dashboardDeviceTypes ?? (localDeviceType ? [localDeviceType] : []),
        },
        vendorFromDashboard: dashboardVendors !== null,
        deviceTypeFromDashboard: dashboardDeviceTypes !== null,
        setVendor,
        setDeviceType,
    };
}
