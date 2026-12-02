import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SidePanel } from '@datadog/druids/layout/SidePanel';
import { Spacing } from '@datadog/druids/layout/Spacing';
import { StatusPill } from '@datadog/druids/pills/StatusPill';
import { Table, type CellProps, type TableColumn } from '@datadog/druids/table/Table';
import { Text } from '@datadog/druids/typography/Text';

import { getDeviceInterfaces, type DeviceSummary, type InterfaceSummary } from './networkDevices.backend';
import { PieChart } from './PieChart';
import { buildStatusSlices, useChartTheme } from './pieSlices';
import { interfaceStatusLevel } from './status';

type InterfacesPanelProps = {
    device: DeviceSummary | null;
    onClose: () => void;
};

export function InterfacesPanel({ device, onClose }: InterfacesPanelProps) {
    const deviceId = device?.id ?? '';
    const { data, isLoading, isError } = useQuery({
        queryKey: ['interfaces', deviceId],
        queryFn: () => getDeviceInterfaces(deviceId),
        enabled: deviceId !== '',
    });

    const columns = useMemo<TableColumn<InterfaceSummary>[]>(
        () => [
            {
                Header: 'Index',
                id: 'index',
                accessor: (item) => item.index ?? '',
                width: 70,
            },
            { Header: 'Interface', accessor: 'name' },
            {
                Header: 'Status',
                id: 'status',
                accessor: (item) => item.status,
                Cell: ({ row }: CellProps<InterfaceSummary, unknown>) => (
                    <StatusPill level={interfaceStatusLevel(row.original.status)}>
                        {row.original.status}
                    </StatusPill>
                ),
            },
            {
                Header: 'Alias',
                id: 'alias',
                accessor: (item) => item.alias || item.description,
            },
        ],
        [],
    );

    const interfaces = useMemo(() => data ?? [], [data]);
    const theme = useChartTheme();
    const statusSlices = useMemo(
        () => buildStatusSlices(interfaces.map((item) => item.status), theme),
        [interfaces, theme],
    );

    return (
        <SidePanel isOpen={device !== null} isPortalized onClose={onClose} width="640px">
            <Spacing as="div" padding="lg">
                <Text as="h2" size="lg" weight="bold" marginBottom="xs">
                    {device?.name}
                </Text>
                <Text as="p" size="md" variant="secondary" marginBottom="md">
                    {[device?.vendor, device?.deviceType, device?.model, device?.ipAddress]
                        .filter(Boolean)
                        .join(' | ')}
                </Text>
                {!isLoading && !isError && interfaces.length > 0 && (
                    <Spacing as="div" marginBottom="lg">
                        <PieChart title="Interface status" slices={statusSlices} unit="interfaces" showCounts />
                    </Spacing>
                )}
                <Table
                    data={interfaces}
                    columns={columns}
                    isLoading={isLoading}
                    emptyState={{
                        title: 'No interfaces',
                        subtitle: 'This device reports no interfaces.',
                    }}
                    errorState={{
                        isShown: isError,
                        title: 'Unable to load interfaces',
                        subtitle: 'Check the dev server terminal for the backend error.',
                    }}
                />
            </Spacing>
        </SidePanel>
    );
}
