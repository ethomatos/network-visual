import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SidePanel } from '@datadog/druids/layout/SidePanel';
import { Spacing } from '@datadog/druids/layout/Spacing';
import { Table, type TableColumn } from '@datadog/druids/table/Table';
import { Text } from '@datadog/druids/typography/Text';

import { getNetworkDevices } from './networkDevices.backend';
import { PieChart } from './PieChart';
import { buildSlices, useChartTheme } from './pieSlices';

type VendorPanelProps = {
    vendor: string | null;
    onClose: () => void;
};

type TypeRow = {
    deviceType: string;
    count: number;
    share: string;
};

export function VendorPanel({ vendor, onClose }: VendorPanelProps) {
    // Load the vendor on its own, so the breakdown covers every device type
    // for this vendor even when the page is filtered to one type.
    const { data, isLoading, isError } = useQuery({
        queryKey: ['devices', [vendor], []],
        queryFn: () => getNetworkDevices({ vendors: vendor ? [vendor] : [], deviceTypes: [] }),
        enabled: vendor !== null,
    });

    const theme = useChartTheme();
    const types = useMemo(() => (data?.devices ?? []).map((device) => device.deviceType), [data]);
    const slices = useMemo(() => buildSlices(types, types, theme, 'Unknown'), [types, theme]);

    // The pie folds small groups into Other, so the table lists every type.
    const rows = useMemo<TypeRow[]>(() => {
        const counts = new Map<string, number>();
        for (const type of types) {
            const label = type || 'Unknown';
            counts.set(label, (counts.get(label) ?? 0) + 1);
        }
        return [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([deviceType, count]) => ({
                deviceType,
                count,
                share: `${Math.round((count / types.length) * 100)}%`,
            }));
    }, [types]);

    const columns = useMemo<TableColumn<TypeRow>[]>(
        () => [
            { Header: 'Device type', accessor: 'deviceType' },
            { Header: 'Devices', accessor: 'count' },
            { Header: 'Share', accessor: 'share' },
        ],
        [],
    );

    return (
        <SidePanel isOpen={vendor !== null} isPortalized onClose={onClose} width="640px">
            <Spacing as="div" padding="lg">
                <Text as="h2" size="lg" weight="bold" marginBottom="xs">
                    {vendor}
                </Text>
                <Text as="p" size="md" variant="secondary" marginBottom="md">
                    {isLoading ? 'Loading devices…' : `${types.length} ${types.length === 1 ? 'device' : 'devices'}`}
                </Text>
                {!isLoading && !isError && types.length > 0 && (
                    <Spacing as="div" marginBottom="lg">
                        <PieChart title="Device types" slices={slices} showCounts />
                    </Spacing>
                )}
                <Table
                    data={rows}
                    columns={columns}
                    isLoading={isLoading}
                    emptyState={{
                        title: 'No devices',
                        subtitle: 'This vendor has no devices.',
                    }}
                    errorState={{
                        isShown: isError,
                        title: 'Unable to load devices',
                        subtitle: 'Check the dev server terminal for the backend error.',
                    }}
                />
            </Spacing>
        </SidePanel>
    );
}
