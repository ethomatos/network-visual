import { useMemo, useState } from 'react';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { Text } from '@datadog/druids/typography/Text';
import world from 'world-atlas/countries-110m.json';

import type { AlertLevel } from './monitors.backend';
import { ALERT_COLORS, ALERT_LABELS, HEALTH_COLORS, HEALTH_LABELS, type SiteGroup, type SiteHealth } from './siteGroups';

// The world outline is bundled with the app (Natural Earth, public domain),
// so the map makes no requests to outside tile servers.
const topology = world as unknown as Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
const land = feature(topology, topology.objects.land);
const borders = mesh(topology, topology.objects.countries, (a, b) => a !== b);

const WIDTH = 960;
const HEIGHT = 440;
// Fit the populated latitudes only (from 56 S to 78 N), so Antarctica and the
// polar seas do not take space from the sites.
const projection = geoNaturalEarth1().fitExtent(
    [
        [0, 0],
        [WIDTH, HEIGHT],
    ],
    {
        type: 'MultiPoint',
        coordinates: [
            [-180, 78],
            [0, 78],
            [180, 78],
            [-180, -56],
            [0, -56],
            [180, -56],
        ],
    },
);
const path = geoPath(projection);
const LAND_PATH = path(land) ?? '';
const BORDER_PATH = path(borders) ?? '';

const SURFACE = {
    light: { ocean: '#f4f4f1', land: '#dddcd6', border: '#ffffff', ring: '#ffffff' },
    dark: { ocean: '#1f1f1d', land: '#3a3a36', border: '#1a1a19', ring: '#1a1a19' },
};

// The DRUIDS body font. SVG text does not inherit it on its own.
const MAP_FONT = '"NotoSans", "Lucida Grande", "Lucida Sans Unicode", Arial, sans-serif';

// Viewers who ask for less motion get a still ring instead of a pulse.
const prefersReducedMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

const MIN_RADIUS = 7;
const MAX_RADIUS = 26;

type WorldMapProps = {
    groups: SiteGroup[];
    selected: string | null;
    onSelect: (name: string) => void;
    theme: 'light' | 'dark';
};

export function WorldMap({ groups, selected, onSelect, theme }: WorldMapProps) {
    const [hovered, setHovered] = useState<string | null>(null);
    const colors = SURFACE[theme];

    const bubbles = useMemo(() => {
        const max = Math.max(1, ...groups.map((group) => group.devices.length));
        const placed = groups.flatMap((group) => {
            const point = projection([group.longitude, group.latitude]);
            if (!point) {
                return [];
            }
            // Area, not radius, scales with device count.
            const radius = MIN_RADIUS + (MAX_RADIUS - MIN_RADIUS) * Math.sqrt(group.devices.length / max);
            return [{ group, x: point[0], y: point[1], radius }];
        });
        // Nearby sites such as London and Paris land almost on the same spot.
        // Push overlapping bubbles apart a little so each stays readable and
        // clickable. Positions move by a few pixels at most.
        for (let pass = 0; pass < 30; pass += 1) {
            for (let i = 0; i < placed.length; i += 1) {
                for (let j = i + 1; j < placed.length; j += 1) {
                    const a = placed[i];
                    const b = placed[j];
                    const dx = b.x - a.x || 0.01;
                    const dy = b.y - a.y || 0.01;
                    const distance = Math.hypot(dx, dy);
                    const overlap = a.radius + b.radius + 2 - distance;
                    if (overlap > 0) {
                        const shift = overlap / 2 / distance;
                        a.x -= dx * shift;
                        a.y -= dy * shift;
                        b.x += dx * shift;
                        b.y += dy * shift;
                    }
                }
            }
        }
        return placed;
    }, [groups]);

    const focus = groups.find((group) => group.name === (hovered ?? selected));

    return (
        <section aria-label="Sites map">
            <Text as="p" size="sm" variant="secondary" marginBottom="xs">
                {focus
                    ? `${focus.name}: ${focus.devices.length} ${focus.devices.length === 1 ? 'device' : 'devices'}, ${focus.interfacesDown} interfaces down, ${focus.unreachable} unreachable${focus.alerts.length > 0 ? `, ${focus.alerts.length} active ${focus.alerts.length === 1 ? 'alert' : 'alerts'}` : ''}`
                    : 'Hover a site for details. Click it to open the site.'}
            </Text>
            <svg
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                width="100%"
                role="group"
                aria-label={`Map of ${groups.length} sites`}
                style={{ display: 'block', overflow: 'hidden', fontFamily: MAP_FONT }}
            >
                <rect width={WIDTH} height={HEIGHT} fill={colors.ocean} />
                <path d={LAND_PATH} fill={colors.land} />
                <path d={BORDER_PATH} fill="none" stroke={colors.border} strokeWidth={0.5} />
                {bubbles.map(({ group, x, y, radius }) => {
                    const isActive = group.name === hovered || group.name === selected;
                    return (
                        <g
                            key={group.name}
                            role="button"
                            tabIndex={0}
                            aria-label={`${group.name}, ${group.devices.length} devices, ${HEALTH_LABELS[group.health]}${group.alertLevel ? `, ${ALERT_LABELS[group.alertLevel]}` : ''}`}
                            onMouseEnter={() => setHovered(group.name)}
                            onMouseLeave={() => setHovered(null)}
                            onClick={() => onSelect(group.name)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    onSelect(group.name);
                                }
                            }}
                            style={{ cursor: 'pointer' }}
                        >
                            {group.alertLevel && (
                                <circle
                                    cx={x}
                                    cy={y}
                                    r={radius + 5}
                                    fill="none"
                                    stroke={ALERT_COLORS[group.alertLevel]}
                                    strokeWidth={3}
                                    pointerEvents="none"
                                >
                                    {!prefersReducedMotion && (
                                        <>
                                            <animate
                                                attributeName="r"
                                                values={`${radius + 3};${radius + 11};${radius + 3}`}
                                                dur="1.8s"
                                                repeatCount="indefinite"
                                            />
                                            <animate
                                                attributeName="stroke-opacity"
                                                values="1;0.15;1"
                                                dur="1.8s"
                                                repeatCount="indefinite"
                                            />
                                        </>
                                    )}
                                </circle>
                            )}
                            {/* Invisible hit area larger than the mark. */}
                            <circle cx={x} cy={y} r={radius + 6} fill="transparent" />
                            <circle
                                cx={x}
                                cy={y}
                                r={radius}
                                fill={HEALTH_COLORS[group.health]}
                                fillOpacity={isActive ? 1 : 0.85}
                                stroke={colors.ring}
                                strokeWidth={isActive ? 3 : 2}
                            />
                            <text
                                x={x}
                                y={y + 4}
                                textAnchor="middle"
                                fontSize={radius > 12 ? 12 : 10}
                                fontWeight={600}
                                fill={theme === 'light' ? '#1a1a19' : '#f0efec'}
                                pointerEvents="none"
                            >
                                {group.devices.length}
                            </text>
                        </g>
                    );
                })}
            </svg>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 8 }}>
                {(Object.keys(HEALTH_COLORS) as SiteHealth[]).map((health) => (
                    <span key={health} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span
                            aria-hidden
                            style={{
                                width: 10,
                                height: 10,
                                borderRadius: 5,
                                background: HEALTH_COLORS[health],
                            }}
                        />
                        <Text as="span" size="sm">
                            {HEALTH_LABELS[health]}
                        </Text>
                    </span>
                ))}
                {(Object.keys(ALERT_COLORS) as AlertLevel[]).map((level) => (
                    <span key={level} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span
                            aria-hidden
                            style={{
                                width: 8,
                                height: 8,
                                borderRadius: 6,
                                border: `2px solid ${ALERT_COLORS[level]}`,
                            }}
                        />
                        <Text as="span" size="sm">
                            {`Ring: ${ALERT_LABELS[level]}`}
                        </Text>
                    </span>
                ))}
                <Text as="span" size="sm" variant="secondary">
                    Bubble size is the number of devices.
                </Text>
            </div>
        </section>
    );
}
