import { useState } from 'react';
import { Text } from '@datadog/druids/typography/Text';

import type { PieSlice } from './pieSlices';

const SIZE = 120;
const RADIUS = SIZE / 2;
// Angular gap between slices, so neighbours never touch.
const GAP = 0.03;

function arcPath(start: number, end: number): string {
    const startX = RADIUS + RADIUS * Math.sin(start);
    const startY = RADIUS - RADIUS * Math.cos(start);
    const endX = RADIUS + RADIUS * Math.sin(end);
    const endY = RADIUS - RADIUS * Math.cos(end);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return `M ${RADIUS} ${RADIUS} L ${startX} ${startY} A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${endX} ${endY} Z`;
}

function formatPercent(count: number, total: number): string {
    const percent = (count / total) * 100;
    return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
}

type PieChartProps = {
    title: string;
    slices: PieSlice[];
    // What is being counted, for example "devices" or "interfaces".
    unit?: string;
    // Show the count next to each percentage in the legend.
    showCounts?: boolean;
};

export function PieChart({ title, slices, unit = 'devices', showCounts = false }: PieChartProps) {
    const [active, setActive] = useState<string | null>(null);
    const total = slices.reduce((sum, slice) => sum + slice.count, 0);

    const gap = slices.length > 1 ? GAP : 0;
    const arcs = slices.map((slice, index) => {
        const before = slices.slice(0, index).reduce((sum, item) => sum + item.count, 0);
        const start = (before / total) * 2 * Math.PI;
        const end = ((before + slice.count) / total) * 2 * Math.PI;
        return { slice, start: start + gap / 2, end: end - gap / 2 };
    });

    const activeSlice = slices.find((slice) => slice.label === active);

    return (
        <section aria-label={`${title} breakdown`}>
            <Text as="h3" size="sm" weight="bold" marginBottom="xs">
                {title}
            </Text>
            <Text as="p" size="xs" variant="secondary" marginBottom="sm">
                {activeSlice
                    ? `${activeSlice.label}: ${activeSlice.count} of ${total} (${formatPercent(activeSlice.count, total)})`
                    : `${total} ${total === 1 ? unit.replace(/s$/, '') : unit}`}
            </Text>
            {total === 0 ? (
                <Text as="p" size="sm" variant="secondary">
                    {`No ${unit}`}
                </Text>
            ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <svg
                        width={SIZE}
                        height={SIZE}
                        viewBox={`0 0 ${SIZE} ${SIZE}`}
                        role="img"
                        aria-label={`${title}: ${slices
                            .map((slice) => `${slice.label} ${formatPercent(slice.count, total)}`)
                            .join(', ')}`}
                        style={{ flexShrink: 0 }}
                    >
                        {arcs.map(({ slice, start, end }) =>
                            slices.length === 1 ? (
                                <circle key={slice.label} cx={RADIUS} cy={RADIUS} r={RADIUS} fill={slice.color} />
                            ) : (
                                <path
                                    key={slice.label}
                                    d={arcPath(start, end)}
                                    fill={slice.color}
                                    opacity={active === null || active === slice.label ? 1 : 0.35}
                                    onMouseEnter={() => setActive(slice.label)}
                                    onMouseLeave={() => setActive(null)}
                                />
                            ),
                        )}
                    </svg>
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, minWidth: 0, flex: 1, maxWidth: 220 }}>
                        {slices.map((slice) => (
                            <li
                                key={slice.label}
                                onMouseEnter={() => setActive(slice.label)}
                                onMouseLeave={() => setActive(null)}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '2px 0',
                                    opacity: active === null || active === slice.label ? 1 : 0.5,
                                }}
                            >
                                <span
                                    aria-hidden
                                    style={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: 2,
                                        background: slice.color,
                                        flexShrink: 0,
                                    }}
                                />
                                <Text
                                    as="span"
                                    size="sm"
                                    style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                >
                                    {slice.label}
                                </Text>
                                <Text as="span" size="sm" variant="secondary">
                                    {showCounts
                                        ? `${slice.count} | ${formatPercent(slice.count, total)}`
                                        : formatPercent(slice.count, total)}
                                </Text>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}
