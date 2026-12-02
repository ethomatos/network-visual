import { useDatadogAppInput } from '@datadog/apps-frontend/inputs/react';
import { datadogTheme } from '@datadog/apps-frontend/inputs/schema';

// Validated categorical slots (dataviz reference palette) plus a neutral
// "Other". Four named slices plus Other is the most that passes the color
// blindness and contrast checks in both themes when every slice touches two
// neighbours around the circle.
const PALETTE = {
    light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100'],
    dark: ['#3987e5', '#d95926', '#199e70', '#c98500'],
};
const OTHER_COLOR = { light: '#7a7972', dark: '#76756f' };
const MAX_NAMED_SLICES = 4;

export type PieSlice = {
    label: string;
    count: number;
    color: string;
};

// Groups values into the top four plus Other. The ranking comes from
// `rankValues`, so that colors stay attached to the same entity while the
// counted values are narrowed by search or other filters.
export function buildSlices(
    values: string[],
    rankValues: string[],
    theme: 'light' | 'dark',
    emptyLabel: string,
): PieSlice[] {
    const label = (value: string) => value || emptyLabel;

    const rankCounts = new Map<string, number>();
    for (const value of rankValues) {
        rankCounts.set(label(value), (rankCounts.get(label(value)) ?? 0) + 1);
    }
    const ranked = [...rankCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([name]) => name);
    const named = ranked.length > MAX_NAMED_SLICES + 1 ? ranked.slice(0, MAX_NAMED_SLICES) : ranked;

    const counts = new Map<string, number>();
    let other = 0;
    for (const value of values) {
        const name = label(value);
        if (named.includes(name)) {
            counts.set(name, (counts.get(name) ?? 0) + 1);
        } else {
            other += 1;
        }
    }

    const slices = named
        .map((name, index) => ({
            label: name,
            count: counts.get(name) ?? 0,
            color: index < MAX_NAMED_SLICES ? PALETTE[theme][index] : OTHER_COLOR[theme],
        }))
        .filter((slice) => slice.count > 0);
    if (other > 0) {
        slices.push({ label: 'Other', count: other, color: OTHER_COLOR[theme] });
    }
    return slices;
}

// Interface status is a state, not an identity, so it uses the reserved
// status colors instead of the categorical palette. The fixed order up,
// warning, down, off keeps green and red apart around the circle, which is
// the order that passes the color blindness check.
const STATUS_ORDER = ['up', 'warning', 'down', 'off', 'unknown'] as const;
const STATUS_COLORS = { up: '#0ca30c', warning: '#fab219', down: '#d03b3b' };

// Takes either a list of statuses (one per interface) or counts per status.
export function buildStatusSlices(
    statuses: string[] | Partial<Record<string, number>>,
    theme: 'light' | 'dark',
): PieSlice[] {
    const colors: Record<(typeof STATUS_ORDER)[number], string> = {
        ...STATUS_COLORS,
        off: OTHER_COLOR[theme],
        unknown: theme === 'light' ? '#b5b4ad' : '#4f4e49',
    };
    const countOf = (status: string) =>
        Array.isArray(statuses) ? statuses.filter((value) => value === status).length : (statuses[status] ?? 0);
    return STATUS_ORDER.map((status) => ({
        label: status,
        count: countOf(status),
        color: colors[status],
    })).filter((slice) => slice.count > 0);
}

export function useChartTheme(): 'light' | 'dark' {
    const theme = useDatadogAppInput(datadogTheme);
    return theme.status === 'ready' ? theme.fields.theme : 'light';
}
