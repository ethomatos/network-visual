import { useMemo } from 'react';
import { useDatadogAppInput } from '@datadog/apps-frontend/inputs/react';
import { datadogDashboard } from '@datadog/apps-frontend/inputs/schema';
import type { DatadogVisualizationDefinition } from '@datadog/apps-frontend/visualizations';
import { DatadogVisualization } from '@datadog/apps-frontend/visualizations/react';
import { Grid } from '@datadog/druids/layout/Grid';
import { GridItem } from '@datadog/druids/layout/GridItem';
import { Spacing } from '@datadog/druids/layout/Spacing';
import { Text } from '@datadog/druids/typography/Text';

import type { DeviceSummary } from './networkDevices.backend';
import { useChartTheme } from './pieSlices';

// Keep each query bounded. A site with more SNMP devices charts the first ones.
const MAX_CHART_DEVICES = 50;
const IP_PATTERN = /^[0-9a-fA-F.:]{3,45}$/;

type SiteMetricsProps = {
    devices: DeviceSummary[];
};

function timeseries(
    title: string,
    displayType: 'line' | 'bars',
    queries: { name: string; query: string; alias: string }[],
): DatadogVisualizationDefinition {
    return {
        type: 'timeseries',
        title,
        show_legend: true,
        legend_layout: 'horizontal',
        requests: [
            {
                response_format: 'timeseries',
                queries: queries.map(({ name, query }) => ({ data_source: 'metrics', name, query })),
                formulas: queries.map(({ name, alias }) => ({ formula: name, alias })),
                display_type: displayType,
            },
        ],
    };
}

// Charts for the SNMP polled devices at one site. They follow the dashboard
// time picker. Devices from API integrations do not report snmp.if* metrics,
// so they are counted but not charted.
export function SiteMetrics({ devices }: SiteMetricsProps) {
    const dashboard = useDatadogAppInput(datadogDashboard);
    const theme = useChartTheme();
    const timeFrame = dashboard.status === 'ready' ? dashboard.fields.dashboard.timeframe : undefined;

    const snmpIps = useMemo(
        () =>
            [
                ...new Set(
                    devices
                        .filter((device) => device.integration === 'snmp' && IP_PATTERN.test(device.ipAddress))
                        .map((device) => device.ipAddress),
                ),
            ].slice(0, MAX_CHART_DEVICES),
        [devices],
    );

    const charts = useMemo(() => {
        if (snmpIps.length === 0) {
            return [];
        }
        const scope = `{snmp_device IN (${snmpIps.join(',')})}`;
        return [
            timeseries('Bandwidth used (%)', 'line', [
                { name: 'in', query: `avg:snmp.ifBandwidthInUsage.rate${scope}`, alias: 'In' },
                { name: 'out', query: `avg:snmp.ifBandwidthOutUsage.rate${scope}`, alias: 'Out' },
            ]),
            timeseries('Interface errors and discards (per second)', 'bars', [
                {
                    name: 'errors',
                    query: `sum:snmp.ifInErrors.rate${scope} + sum:snmp.ifOutErrors.rate${scope}`,
                    alias: 'Errors',
                },
                {
                    name: 'discards',
                    query: `sum:snmp.ifInDiscards.rate${scope} + sum:snmp.ifOutDiscards.rate${scope}`,
                    alias: 'Discards',
                },
            ]),
        ];
    }, [snmpIps]);

    const busiest = useMemo<DatadogVisualizationDefinition | null>(() => {
        if (snmpIps.length === 0) {
            return null;
        }
        return {
            type: 'toplist',
            title: 'Busiest interfaces, inbound (%)',
            requests: [
                {
                    response_format: 'scalar',
                    queries: [
                        {
                            data_source: 'metrics',
                            name: 'busiest',
                            query: `max:snmp.ifBandwidthInUsage.rate{snmp_device IN (${snmpIps.join(',')})} by {device_hostname,interface}`,
                            aggregator: 'avg',
                        },
                    ],
                    formulas: [{ formula: 'busiest', limit: { count: 5, order: 'desc' } }],
                },
            ],
        };
    }, [snmpIps]);

    const otherCount = devices.length - devices.filter((device) => device.integration === 'snmp').length;

    if (snmpIps.length === 0) {
        return (
            <Text as="p" size="sm" variant="secondary" marginBottom="lg">
                No SNMP interface metrics for this site. Its devices report through API integrations, which do not
                send the snmp.if metrics these charts use.
            </Text>
        );
    }

    return (
        <Spacing as="div" marginBottom="lg">
            <Text as="p" size="sm" variant="secondary" marginBottom="sm">
                {`Charts cover ${snmpIps.length} SNMP polled ${snmpIps.length === 1 ? 'device' : 'devices'}`}
                {otherCount > 0 ? `. ${otherCount} API integration ${otherCount === 1 ? 'device is' : 'devices are'} not charted.` : '.'}
                {timeFrame ? ' They follow the dashboard time picker.' : ' Showing the past hour.'}
            </Text>
            <Grid columns={2} gap="md">
                {charts.map((definition) => (
                    <GridItem key={String(definition.title)}>
                        <Text as="h3" size="md" weight="bold" marginBottom="xs">
                            {String(definition.title)}
                        </Text>
                        <DatadogVisualization
                            definition={definition}
                            timeFrame={timeFrame}
                            theme={theme}
                            height={220}
                        />
                    </GridItem>
                ))}
            </Grid>
            {busiest ? (
                <Spacing as="div" marginTop="md">
                    <Text as="h3" size="md" weight="bold" marginBottom="xs">
                        {String(busiest.title)}
                    </Text>
                    <DatadogVisualization
                        definition={busiest}
                        timeFrame={timeFrame}
                        theme={theme}
                        height={220}
                    />
                </Spacing>
            ) : null}
        </Spacing>
    );
}
