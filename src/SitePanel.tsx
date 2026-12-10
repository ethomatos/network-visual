import { useMemo } from 'react';
import { Button } from '@datadog/druids/form/Button';
import { Grid } from '@datadog/druids/layout/Grid';
import { GridItem } from '@datadog/druids/layout/GridItem';
import { SidePanel } from '@datadog/druids/layout/SidePanel';
import { Spacing } from '@datadog/druids/layout/Spacing';
import { StatusPill } from '@datadog/druids/pills/StatusPill';
import { Table, type CellProps, type TableColumn } from '@datadog/druids/table/Table';
import { Text } from '@datadog/druids/typography/Text';

import type { DeviceSummary } from './networkDevices.backend';
import { PieChart } from './PieChart';
import { buildSlices, buildStatusSlices, useChartTheme } from './pieSlices';
import { SiteMetrics } from './SiteMetrics';
import { HEALTH_LABELS, type DeviceAlert, type SiteGroup } from './siteGroups';
import { deviceStatusLevel } from './status';

// The Datadog page that hosts the app, so monitor links open in the same
// org. Falls back to the US1 app when the host cannot be read.
function datadogOrigin(): string {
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

type SitePanelProps = {
    site: SiteGroup | null;
    onClose: () => void;
    onSelectDevice: (device: DeviceSummary) => void;
};

export function SitePanel({ site, onClose, onSelectDevice }: SitePanelProps) {
    const theme = useChartTheme();
    const devices = useMemo(() => site?.devices ?? [], [site]);

    const pies = useMemo(() => {
        const vendors = devices.map((device) => device.vendor);
        const types = devices.map((device) => device.deviceType);
        const interfaces = devices.reduce<Record<string, number>>(
            (sum, device) => ({
                up: (sum.up ?? 0) + device.interfaces.up,
                warning: (sum.warning ?? 0) + device.interfaces.warning,
                down: (sum.down ?? 0) + device.interfaces.down,
                off: (sum.off ?? 0) + device.interfaces.off,
            }),
            {},
        );
        return [
            { title: 'Vendor', unit: 'devices', slices: buildSlices(vendors, vendors, theme, 'Unknown') },
            { title: 'Device type', unit: 'devices', slices: buildSlices(types, types, theme, 'Unknown') },
            { title: 'Interface status', unit: 'interfaces', slices: buildStatusSlices(interfaces, theme) },
        ];
    }, [devices, theme]);

    const alertColumns = useMemo<TableColumn<DeviceAlert>[]>(() => {
        const origin = datadogOrigin();
        return [
            {
                Header: 'Monitor',
                id: 'monitor',
                accessor: (alert) => alert.label,
                Cell: ({ row }: CellProps<DeviceAlert, unknown>) => (
                    <Button
                        isBorderless
                        isExternal
                        isTitleCased={false}
                        label={row.original.label}
                        href={`${origin}/monitors/${row.original.monitorId}`}
                    />
                ),
            },
            {
                Header: 'Status',
                id: 'level',
                accessor: (alert) => alert.level,
                Cell: ({ row }: CellProps<DeviceAlert, unknown>) => (
                    <StatusPill level={row.original.level === 'alert' ? 'danger' : 'warning'}>
                        {row.original.level === 'alert' ? 'Alert' : 'Warn'}
                    </StatusPill>
                ),
            },
            { Header: 'Device', accessor: 'deviceName' },
            { Header: 'Interface', id: 'interface', accessor: (alert) => alert.interfaceName || 'Whole device' },
        ];
    }, []);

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
                        onClick={() => onSelectDevice(row.original)}
                    />
                ),
            },
            {
                Header: 'Status',
                id: 'status',
                accessor: (device) => device.status,
                Cell: ({ row }: CellProps<DeviceSummary, unknown>) => (
                    <StatusPill level={deviceStatusLevel(row.original.status)}>{row.original.status}</StatusPill>
                ),
            },
            { Header: 'Vendor', accessor: 'vendor' },
            { Header: 'Type', accessor: 'deviceType' },
            { Header: 'Site key', accessor: 'siteKey' },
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
        ],
        [onSelectDevice],
    );

    return (
        <SidePanel isOpen={site !== null} isPortalized onClose={onClose} width="760px">
            <Spacing as="div" padding="lg">
                <Text as="h2" size="lg" weight="bold" marginBottom="xs">
                    {site?.name}
                </Text>
                <Text as="p" size="md" variant="secondary" marginBottom="md">
                    {site
                        ? `${[site.city, site.country].filter(Boolean).join(', ')} | ${devices.length} ${devices.length === 1 ? 'device' : 'devices'} | ${HEALTH_LABELS[site.health]}`
                        : ''}
                </Text>
                <Spacing as="div" marginBottom="lg">
                    <Grid columns={3} gap="md">
                        {pies.map((pie) => (
                            <GridItem key={pie.title}>
                                <PieChart title={pie.title} slices={pie.slices} unit={pie.unit} />
                            </GridItem>
                        ))}
                    </Grid>
                </Spacing>
                {site && site.alerts.length > 0 ? (
                    <Spacing as="div" marginBottom="lg">
                        <Text as="h3" size="md" weight="bold" marginBottom="xs">
                            {`Active alerts (${site.alerts.length})`}
                        </Text>
                        <Table
                            data={site.alerts}
                            columns={alertColumns}
                            sorting
                            pagination={{ pageSize: 10 }}
                        />
                    </Spacing>
                ) : null}
                {site ? <SiteMetrics devices={devices} /> : null}
                <Table
                    data={devices}
                    columns={columns}
                    sorting
                    emptyState={{ title: 'No devices', subtitle: 'No devices match the filters at this site.' }}
                />
            </Spacing>
        </SidePanel>
    );
}
