import type { InterfaceSummary } from './networkDevices.backend';

type Level = 'default' | 'success' | 'warning' | 'danger';

export function interfaceStatusLevel(status: InterfaceSummary['status']): Level {
    switch (status) {
        case 'up':
            return 'success';
        case 'warning':
            return 'warning';
        case 'down':
            return 'danger';
        default:
            return 'default';
    }
}

export function deviceStatusLevel(status: string): Level {
    if (status === 'ok') {
        return 'success';
    }
    if (status === 'unreachable') {
        return 'danger';
    }
    return 'default';
}
