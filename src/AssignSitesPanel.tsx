import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@datadog/druids/dialogs/Modal';
import { Button } from '@datadog/druids/form/Button';
import { Select } from '@datadog/druids/form/Select';
import { SidePanel } from '@datadog/druids/layout/SidePanel';
import { Spacing } from '@datadog/druids/layout/Spacing';
import { Table, type CellProps, type TableColumn } from '@datadog/druids/table/Table';
import { Text } from '@datadog/druids/typography/Text';

import { assignDeviceSite, clearDeviceSite, type SiteAssignment } from './editing.backend';
import type { DeviceSummary } from './networkDevices.backend';
import type { SiteRow } from './sites.backend';

type Option = { label: string; value: string };

export type AssignedDevice = { device: DeviceSummary; assignment: SiteAssignment };

type AssignSitesPanelProps = {
    isOpen: boolean;
    onClose: () => void;
    unmapped: DeviceSummary[];
    assigned: AssignedDevice[];
    sites: SiteRow[];
};

type PendingChange =
    | { kind: 'assign'; device: DeviceSummary; siteKey: string; siteName: string }
    | { kind: 'clear'; device: DeviceSummary; siteName: string };

// Some devices have no name in NDM, so fall back to the IP, then the id.
function deviceLabel(device: DeviceSummary): string {
    return device.name || device.ipAddress || device.id;
}

// One option per map bubble. Several keys can share a bubble, so the first
// key of each site name stands for it.
function siteOptions(sites: SiteRow[]): Option[] {
    const byName = new Map<string, string>();
    for (const site of [...sites].sort((a, b) => a.siteKey.localeCompare(b.siteKey))) {
        if (!byName.has(site.siteName)) {
            byName.set(site.siteName, site.siteKey);
        }
    }
    return [...byName.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, key]) => ({ label: name, value: key }));
}

export function AssignSitesPanel({ isOpen, onClose, unmapped, assigned, sites }: AssignSitesPanelProps) {
    const queryClient = useQueryClient();
    const options = useMemo(() => siteOptions(sites), [sites]);
    const siteNameByKey = useMemo(() => new Map(sites.map((site) => [site.siteKey, site.siteName])), [sites]);
    // The pickers sit above the table: a DRUIDS Table does not re-render its
    // cells when outside state changes, so a picker inside a cell loses its
    // value.
    const [deviceId, setDeviceId] = useState('');
    const [siteKey, setSiteKey] = useState('');
    const [pending, setPending] = useState<PendingChange | null>(null);

    const selectedDevice = unmapped.find((device) => device.id === deviceId) ?? null;

    const change = useMutation({
        mutationFn: (next: PendingChange) =>
            next.kind === 'assign'
                ? assignDeviceSite(next.device.id, next.siteKey).then(() => undefined)
                : clearDeviceSite(next.device.id),
        onSuccess: () => {
            setPending(null);
            setDeviceId('');
            setSiteKey('');
            void queryClient.invalidateQueries({ queryKey: ['assignments'] });
        },
    });

    const unmappedColumns = useMemo<TableColumn<DeviceSummary>[]>(
        () => [
            { Header: 'Device', id: 'name', accessor: (device) => deviceLabel(device) },
            { Header: 'Vendor', accessor: 'vendor' },
            { Header: 'Site value', id: 'siteKey', accessor: (device) => device.siteKey || 'None' },
        ],
        [],
    );

    const assignedColumns = useMemo<TableColumn<AssignedDevice>[]>(
        () => [
            { Header: 'Device', id: 'name', accessor: (item) => deviceLabel(item.device) },
            {
                Header: 'Site',
                id: 'site',
                accessor: (item) => siteNameByKey.get(item.assignment.siteKey) ?? item.assignment.siteKey,
            },
            { Header: 'By', id: 'by', accessor: (item) => item.assignment.assignedBy },
            {
                Header: 'When',
                id: 'when',
                accessor: (item) => item.assignment.assignedAt.replace('T', ' ').slice(0, 16),
            },
            {
                Header: '',
                id: 'undo',
                accessor: (item) => item.device.id,
                Cell: ({ row }: CellProps<AssignedDevice, unknown>) => (
                    <Button
                        label="Undo"
                        isTitleCased={false}
                        onClick={() =>
                            setPending({
                                kind: 'clear',
                                device: row.original.device,
                                siteName:
                                    siteNameByKey.get(row.original.assignment.siteKey) ??
                                    row.original.assignment.siteKey,
                            })
                        }
                    />
                ),
            },
        ],
        [siteNameByKey],
    );

    return (
        <SidePanel isOpen={isOpen} isPortalized onClose={onClose} width="860px">
            <Spacing as="div" padding="lg">
                <Text as="h2" size="lg" weight="bold" marginBottom="xs">
                    Assign sites
                </Text>
                <Text as="p" size="md" variant="secondary" marginBottom="lg">
                    Put devices on the map by choosing their site. Assignments are saved in the
                    network_visual_device_sites Reference Table and take priority over the site value on the device.
                    Device tags in NDM are not changed.
                </Text>
                <Text as="h3" size="md" weight="bold" marginBottom="xs">
                    {`Unmapped devices (${unmapped.length})`}
                </Text>
                {unmapped.length > 0 && (
                    <Spacing as="div" marginBottom="sm" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <Select
                            label="Device"
                            options={[
                                { label: 'Pick a device', value: '' },
                                ...unmapped.map((device) => ({ label: deviceLabel(device), value: device.id })),
                            ]}
                            value={deviceId}
                            onChange={(option: Option) => setDeviceId(option.value)}
                        />
                        <Select
                            label="Site"
                            options={[{ label: 'Pick a site', value: '' }, ...options]}
                            value={siteKey}
                            onChange={(option: Option) => setSiteKey(option.value)}
                        />
                        <Button
                            label="Assign"
                            isPrimary
                            isTitleCased={false}
                            isDisabled={!selectedDevice || siteKey === ''}
                            onClick={() =>
                                selectedDevice &&
                                setPending({
                                    kind: 'assign',
                                    device: selectedDevice,
                                    siteKey,
                                    siteName: siteNameByKey.get(siteKey) ?? siteKey,
                                })
                            }
                        />
                    </Spacing>
                )}
                <Spacing as="div" marginBottom="lg">
                    <Table
                        data={unmapped}
                        columns={unmappedColumns}
                        emptyState={{ title: 'Every device is on the map', subtitle: 'No devices are unmapped.' }}
                    />
                </Spacing>
                <Text as="h3" size="md" weight="bold" marginBottom="xs">
                    {`Assigned in the app (${assigned.length})`}
                </Text>
                <Table
                    data={assigned}
                    columns={assignedColumns}
                    emptyState={{ title: 'No assignments yet', subtitle: 'Sites assigned here are listed for undo.' }}
                />
            </Spacing>
            <Modal
                isOpen={pending !== null}
                onClose={() => {
                    setPending(null);
                    change.reset();
                }}
                title={pending?.kind === 'clear' ? 'Undo site assignment' : 'Assign site'}
                size="sm"
                footer={
                    <Spacing as="div" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                        <Button
                            label="Cancel"
                            isTitleCased={false}
                            onClick={() => {
                                setPending(null);
                                change.reset();
                            }}
                        />
                        <Button
                            label={pending?.kind === 'clear' ? 'Undo' : 'Assign'}
                            isPrimary
                            isTitleCased={false}
                            isLoading={change.isPending}
                            onClick={() => pending && change.mutate(pending)}
                        />
                    </Spacing>
                }
            >
                <Text as="p" size="md">
                    {pending?.kind === 'clear'
                        ? `Remove the app assignment of ${deviceLabel(pending.device)} to ${pending.siteName}? The device goes back to its own site value.`
                        : pending
                          ? `Place ${deviceLabel(pending.device)} at ${pending.siteName}? This writes one row to a shared Reference Table in this org.`
                          : ''}
                </Text>
                {change.isError && (
                    <Text as="p" size="sm" variant="danger" marginTop="sm">
                        {change.error instanceof Error ? change.error.message : 'The change failed.'}
                    </Text>
                )}
            </Modal>
        </SidePanel>
    );
}
