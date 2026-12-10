import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@datadog/druids/form/Button';
import { Select } from '@datadog/druids/form/Select';
import { Grid } from '@datadog/druids/layout/Grid';
import { GridItem } from '@datadog/druids/layout/GridItem';
import { Spacing } from '@datadog/druids/layout/Spacing';
import { StatusPill } from '@datadog/druids/pills/StatusPill';
import { Table, type CellProps, type TableColumn } from '@datadog/druids/table/Table';
import { Text } from '@datadog/druids/typography/Text';

import { AssignSitesPanel, type AssignedDevice } from './AssignSitesPanel';
import { getEditorStatus, getSiteAssignments } from './editing.backend';
import { InterfacesPanel } from './InterfacesPanel';
import { VendorPanel } from './VendorPanel';
import { getFilterOptions, getNetworkDevices, type DeviceSummary } from './networkDevices.backend';
import { useChartTheme } from './pieSlices';
import { groupDevices, type SiteGroup } from './siteGroups';
import { SitePanel } from './SitePanel';
import { getActiveAlerts } from './monitors.backend';
import { getSites } from './sites.backend';
import { deviceStatusLevel } from './status';
import { useDeviceFilters } from './useDeviceFilters';
import { WorldMap } from './WorldMap';

type Option = { label: string; value: string };

const ALL_OPTION: Option = { label: 'All', value: '' };
// Site filter value for devices with no row in the sites Reference Table.
const UNMAPPED = '__unmapped__';

function toOptions(values: string[]): Option[] {
    return [ALL_OPTION, ...values.map((value) => ({ label: value, value }))];
}

function describeValues(values: string[]): string {
    return values.length === 0 ? 'all' : values.join(', ');
}

type FilterSelectProps = {
    label: string;
    options: Option[];
    value: string;
    onChange: (value: string | null) => void;
    lockedNote?: string;
};

function FilterSelect({ label, options, value, onChange, lockedNote }: FilterSelectProps) {
    return (
        <>
            <Text as="p" size="sm" weight="bold" marginBottom="xs">
                {label}
            </Text>
            <Select
                label={label}
                isFullWidth
                disabled={lockedNote !== undefined}
                options={options}
                value={value}
                onChange={(option: Option) => onChange(option.value || null)}
            />
            {lockedNote && (
                <Text as="p" size="xs" variant="secondary" marginTop="xxs">
                    {lockedNote}
                </Text>
            )}
        </>
    );
}

function App() {
    const {
        isEmbedded,
        isPending,
        filters,
        vendorFromDashboard,
        deviceTypeFromDashboard,
        setVendor,
        setDeviceType,
    } = useDeviceFilters();
    const chartTheme = useChartTheme();
    const [site, setSite] = useState<string | null>(null);
    const [selectedSite, setSelectedSite] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [selectedDevice, setSelectedDevice] = useState<DeviceSummary | null>(null);
    const [selectedVendor, setSelectedVendor] = useState<string | null>(null);
    const [isAssigning, setIsAssigning] = useState(false);

    const devicesQuery = useQuery({
        queryKey: ['devices', filters.vendors, filters.deviceTypes],
        queryFn: () => getNetworkDevices(filters),
        enabled: !isPending,
    });

    const optionsQuery = useQuery({
        queryKey: ['filterOptions'],
        queryFn: () => getFilterOptions(),
        enabled: !isPending && !(vendorFromDashboard && deviceTypeFromDashboard),
        staleTime: 5 * 60 * 1000,
    });

    // Site coordinates rarely change, so cache them for five minutes.
    const sitesQuery = useQuery({
        queryKey: ['sites'],
        queryFn: () => getSites(),
        staleTime: 5 * 60 * 1000,
    });

    // Alert states change often, so refresh them every minute.
    const alertsQuery = useQuery({
        queryKey: ['alerts'],
        queryFn: () => getActiveAlerts(),
        staleTime: 60 * 1000,
        refetchInterval: 60 * 1000,
    });

    // Only editors listed in network_visual_editors see the write features.
    // The backend checks again on every write.
    const editorQuery = useQuery({
        queryKey: ['editor'],
        queryFn: () => getEditorStatus(),
        staleTime: 5 * 60 * 1000,
    });
    const canEdit = editorQuery.data?.canEdit === true;

    // Site assignments made in the app take priority over the device's own
    // site value.
    const assignmentsQuery = useQuery({
        queryKey: ['assignments'],
        queryFn: () => getSiteAssignments(),
        staleTime: 60 * 1000,
    });
    const assignmentByDevice = useMemo(
        () => new Map((assignmentsQuery.data ?? []).map((row) => [row.deviceId, row])),
        [assignmentsQuery.data],
    );

    const loadedDevices = useMemo(
        () =>
            (devicesQuery.data?.devices ?? []).map((device) => {
                const assignment = assignmentByDevice.get(device.id);
                return assignment ? { ...device, siteKey: assignment.siteKey } : device;
            }),
        [devicesQuery.data, assignmentByDevice],
    );
    const assignedDevices = useMemo<AssignedDevice[]>(
        () =>
            loadedDevices.flatMap((device) => {
                const assignment = assignmentByDevice.get(device.id);
                return assignment ? [{ device, assignment }] : [];
            }),
        [loadedDevices, assignmentByDevice],
    );
    const sites = useMemo(() => sitesQuery.data?.sites ?? [], [sitesQuery.data]);

    // Site name for each device, or null when its site key has no row.
    const siteNameByKey = useMemo(() => new Map(sites.map((row) => [row.siteKey, row.siteName])), [sites]);

    // Site and search filter the loaded devices in the browser, so the map
    // and the table always show the same devices. Vendor and type are
    // applied by the backend.
    const devices = useMemo(() => {
        const term = search.trim().toLowerCase();
        return loadedDevices.filter((device) => {
            const siteName = siteNameByKey.get(device.siteKey) ?? null;
            const siteMatches =
                site === null || (site === UNMAPPED ? siteName === null : siteName === site);
            return (
                siteMatches &&
                (term === '' ||
                    [device.name, device.ipAddress, device.vendor, device.deviceType, device.model, device.siteKey, siteName ?? '']
                        .some((field) => field.toLowerCase().includes(term)))
            );
        });
    }, [loadedDevices, siteNameByKey, site, search]);

    const alerts = useMemo(() => alertsQuery.data?.alerts ?? [], [alertsQuery.data]);
    const { groups, unmapped } = useMemo(() => groupDevices(devices, sites, alerts), [devices, sites, alerts]);
    const sitesWithAlerts = groups.filter((group) => group.alertLevel !== null).length;
    const openSite: SiteGroup | null = groups.find((group) => group.name === selectedSite) ?? null;

    const interfacesDown = devices.reduce((sum, device) => sum + device.interfaces.down, 0);
    const interfacesTotal = devices.reduce(
        (sum, device) =>
            sum + device.interfaces.up + device.interfaces.down + device.interfaces.warning + device.interfaces.off,
        0,
    );

    const siteOptions = useMemo(
        () => [
            ALL_OPTION,
            ...[...new Set(sites.map((row) => row.siteName))].sort().map((name) => ({ label: name, value: name })),
            { label: 'Unmapped', value: UNMAPPED },
        ],
        [sites],
    );

    const columns = useMemo<TableColumn<DeviceSummary>[]>(
        () => [
            {
                Header: 'Device',
                id: 'name',
                accessor: (device) => device.name,
                Cell: ({ row }: CellProps<DeviceSummary, unknown>) => (
                    <Button
                        isBorderless
                        isTitleCased={false}
                        label={row.original.name}
                        onClick={() => {
                            setSelectedVendor(null);
                            setSelectedDevice(row.original);
                        }}
                    />
                ),
            },
            {
                Header: 'Status',
                id: 'status',
                accessor: (device) => device.status,
                Cell: ({ row }: CellProps<DeviceSummary, unknown>) => (
                    <StatusPill level={deviceStatusLevel(row.original.status)}>
                        {row.original.status}
                    </StatusPill>
                ),
            },
            {
                Header: 'Vendor',
                id: 'vendor',
                accessor: (device) => device.vendor,
                Cell: ({ row }: CellProps<DeviceSummary, unknown>) =>
                    row.original.vendor ? (
                        <Button
                            isBorderless
                            isTitleCased={false}
                            label={row.original.vendor}
                            onClick={() => {
                                setSelectedDevice(null);
                                setSelectedVendor(row.original.vendor);
                            }}
                        />
                    ) : null,
            },
            { Header: 'Type', accessor: 'deviceType' },
            { Header: 'IP address', accessor: 'ipAddress' },
            {
                Header: 'Site',
                id: 'site',
                accessor: (device) => siteNameByKey.get(device.siteKey) ?? 'Unmapped',
            },
            { Header: 'Site key', accessor: 'siteKey' },
            { Header: 'Model', accessor: 'model' },
            {
                Header: 'Up',
                id: 'up',
                accessor: (device) => device.interfaces.up,
            },
            {
                Header: 'Down',
                id: 'down',
                accessor: (device) => device.interfaces.down,
                Cell: ({ row }: CellProps<DeviceSummary, unknown>) =>
                    row.original.interfaces.down > 0 ? (
                        <StatusPill level="danger" count={row.original.interfaces.down} />
                    ) : (
                        0
                    ),
            },
            {
                Header: 'Warning',
                id: 'warning',
                accessor: (device) => device.interfaces.warning,
                Cell: ({ row }: CellProps<DeviceSummary, unknown>) =>
                    row.original.interfaces.warning > 0 ? (
                        <StatusPill level="warning" count={row.original.interfaces.warning} />
                    ) : (
                        0
                    ),
            },
        ],
        [siteNameByKey],
    );

    const isLoading = isPending || devicesQuery.isLoading || sitesQuery.isLoading;
    const total = devicesQuery.data?.totalMatching ?? 0;
    const isTruncated = !isLoading && total > loadedDevices.length;

    return (
        <Spacing as="main" padding={isEmbedded ? 'md' : 'lg'}>
            <Grid columns={1} gap="lg" isFullWidth>
                {!isEmbedded && (
                    <GridItem>
                        <Text as="h1" size="xl" weight="bold">
                            Network Visual
                        </Text>
                    </GridItem>
                )}
                <GridItem>
                    <Text as="p" size="md" weight="bold" marginBottom="md">
                        {isLoading
                            ? 'Loading network devices…'
                            : `${devices.length} ${devices.length === 1 ? 'device' : 'devices'}. ${interfacesDown} of ${interfacesTotal} interfaces down.${sitesWithAlerts > 0 ? ` ${sitesWithAlerts} ${sitesWithAlerts === 1 ? 'site has' : 'sites have'} active alerts.` : ''}`}
                    </Text>
                    {sitesQuery.data && !sitesQuery.data.tableFound && (
                        <Text as="p" size="sm" variant="secondary" marginBottom="sm">
                            The network_visual_sites Reference Table was not found, so no sites can be placed.
                        </Text>
                    )}
                    {alertsQuery.data && !alertsQuery.data.tableFound && (
                        <Text as="p" size="sm" variant="secondary" marginBottom="sm">
                            The network_visual_monitors Reference Table was not found, so no alerts are shown.
                        </Text>
                    )}
                    {alertsQuery.isError && (
                        <Text as="p" size="sm" variant="secondary" marginBottom="sm">
                            Unable to load monitor alerts. Check the dev server terminal for the backend error.
                        </Text>
                    )}
                    {sitesQuery.isError && (
                        <Text as="p" size="sm" variant="secondary" marginBottom="sm">
                            Unable to load site coordinates. Check the dev server terminal for the backend error.
                        </Text>
                    )}
                    {!isLoading && (
                        <WorldMap
                            groups={groups}
                            selected={selectedSite}
                            onSelect={(name) => {
                                setSelectedDevice(null);
                                setSelectedVendor(null);
                                setSelectedSite(name);
                            }}
                            theme={chartTheme}
                        />
                    )}
                    {!isLoading && unmapped.length > 0 && (
                        <Text as="p" size="sm" variant="secondary" marginTop="xs">
                            {`${unmapped.length} ${unmapped.length === 1 ? 'device has' : 'devices have'} no mapped site and ${unmapped.length === 1 ? 'is' : 'are'} not on the map. Pick Site: Unmapped below to list them.`}
                        </Text>
                    )}
                    {!isLoading && canEdit && (
                        <Spacing as="div" marginTop="xs">
                            <Button
                                label="Assign sites"
                                isTitleCased={false}
                                onClick={() => {
                                    setSelectedSite(null);
                                    setIsAssigning(true);
                                }}
                            />
                        </Spacing>
                    )}
                    {isTruncated && (
                        <Text as="p" size="sm" variant="secondary" marginTop="xs">
                            {`${total} devices match. Showing the first ${loadedDevices.length}.`}
                        </Text>
                    )}
                </GridItem>
                <GridItem>
                    <Grid columns={3} gap="md">
                        <GridItem>
                            <FilterSelect
                                label="Vendor"
                                options={
                                    vendorFromDashboard
                                        ? [{ label: describeValues(filters.vendors), value: '' }]
                                        : toOptions(optionsQuery.data?.vendors ?? [])
                                }
                                value={vendorFromDashboard ? '' : (filters.vendors[0] ?? '')}
                                onChange={setVendor}
                                lockedNote={vendorFromDashboard ? 'Set by the dashboard' : undefined}
                            />
                        </GridItem>
                        <GridItem>
                            <FilterSelect
                                label="Device type"
                                options={
                                    deviceTypeFromDashboard
                                        ? [{ label: describeValues(filters.deviceTypes), value: '' }]
                                        : toOptions(optionsQuery.data?.deviceTypes ?? [])
                                }
                                value={deviceTypeFromDashboard ? '' : (filters.deviceTypes[0] ?? '')}
                                onChange={setDeviceType}
                                lockedNote={deviceTypeFromDashboard ? 'Set by the dashboard' : undefined}
                            />
                        </GridItem>
                        <GridItem>
                            <FilterSelect
                                label="Site"
                                options={siteOptions}
                                value={site ?? ''}
                                onChange={setSite}
                            />
                        </GridItem>
                    </Grid>
                </GridItem>
                <GridItem>
                    <Table
                        data={devices}
                        columns={columns}
                        isLoading={isLoading}
                        globalFilter={{
                            isEnabled: true,
                            isManual: true,
                            value: search,
                            onChange: setSearch,
                            placeholder: 'Search devices, IPs, models, sites',
                        }}
                        summary
                        menu
                        hiddenColumns={{ isEnabled: true, initialValue: [] }}
                        pagination={{ pageSize: 25, hasPageSizeSelector: true }}
                        emptyState={{
                            title: 'No devices found',
                            subtitle: 'No network devices match these filters.',
                        }}
                        errorState={{
                            isShown: devicesQuery.isError,
                            title: 'Unable to load devices',
                            subtitle:
                                'Check the dev server terminal. A 401 or 403 usually means the application key lacks Actions API Access.',
                        }}
                    />
                </GridItem>
            </Grid>
            <SitePanel
                site={openSite}
                onClose={() => setSelectedSite(null)}
                onSelectDevice={(device) => {
                    setSelectedSite(null);
                    setSelectedDevice(device);
                }}
                canEdit={canEdit}
            />
            <InterfacesPanel device={selectedDevice} onClose={() => setSelectedDevice(null)} />
            {canEdit && (
                <AssignSitesPanel
                    isOpen={isAssigning}
                    onClose={() => setIsAssigning(false)}
                    unmapped={unmapped}
                    assigned={assignedDevices}
                    sites={sites}
                />
            )}
            <VendorPanel vendor={selectedVendor} onClose={() => setSelectedVendor(null)} />
        </Spacing>
    );
}

export default App;
