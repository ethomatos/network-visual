import { getInitiatingUser } from '@datadog/apps-backend/user';
import { getDevice } from '@datadog/action-catalog/dd/networkdevicemonitoring';
import { deleteRowsV2, listRows, listTables, upsertRowsV2 } from '@datadog/action-catalog/dd/reference_tables';

// The published app runs as its author, so every write below is recorded as
// the author whoever is viewing. Only the users listed in this table may
// write, and the check runs here in the backend on every write.
const EDITORS_TABLE = 'network_visual_editors';
// Site assignments made in the app, keyed by NDM device id. They override
// the site value the device carries.
const ASSIGNMENTS_TABLE = 'network_visual_device_sites';
const SITES_TABLE = 'network_visual_sites';
const MAX_ROWS = 1000;

const DEVICE_ID_PATTERN = /^[\w.:\-/]{1,200}$/;
const SITE_KEY_PATTERN = /^[\w.\-/ ]{1,64}$/;

export type EditorStatus = {
    canEdit: boolean;
    name: string;
};

export type SiteAssignment = {
    deviceId: string;
    siteKey: string;
    assignedBy: string;
    assignedAt: string;
};

function text(value: unknown): string {
    return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

async function tableIdFor(tableName: string): Promise<string | null> {
    const tables = await listTables({ inputs: { filter_table_name_exact: tableName, page_limit: 1 } });
    return tables.data[0]?.id ?? null;
}

async function readTable(tableName: string): Promise<Record<string, unknown>[]> {
    const tableId = await tableIdFor(tableName);
    if (!tableId) {
        return [];
    }
    const rows = await listRows({ inputs: { id: tableId, page_limit: MAX_ROWS } });
    return rows.data.map((row) => row.attributes?.values ?? {});
}

async function currentEditor(): Promise<{ id: string; label: string } | null> {
    const user = await getInitiatingUser();
    const editors = await readTable(EDITORS_TABLE);
    const isEditor = editors.some((row) => text(row.user_id) === user.id);
    return isEditor ? { id: user.id, label: user.email || user.name || user.id } : null;
}

// Throws unless the viewer is a listed editor. Other backends use it too.
export async function assertEditor(): Promise<{ id: string; label: string }> {
    const editor = await currentEditor();
    if (!editor) {
        throw new Error('Only Network Visual editors can make changes.');
    }
    return editor;
}

export async function getEditorStatus(): Promise<EditorStatus> {
    const editor = await currentEditor();
    return { canEdit: editor !== null, name: editor?.label ?? '' };
}

export async function getSiteAssignments(): Promise<SiteAssignment[]> {
    const rows = await readTable(ASSIGNMENTS_TABLE);
    return rows
        .map((row) => ({
            deviceId: text(row.device_id),
            siteKey: text(row.site_key).toLowerCase(),
            assignedBy: text(row.assigned_by),
            assignedAt: text(row.assigned_at),
        }))
        .filter((row) => row.deviceId !== '' && row.siteKey !== '');
}

export async function assignDeviceSite(deviceId: string, siteKey: string): Promise<SiteAssignment> {
    const key = siteKey.trim().toLowerCase();
    if (!DEVICE_ID_PATTERN.test(deviceId) || !SITE_KEY_PATTERN.test(key)) {
        throw new Error('Invalid device or site.');
    }
    const editor = await assertEditor();

    // Only existing sites and real devices, so a bad call cannot add junk rows.
    const sites = await readTable(SITES_TABLE);
    if (!sites.some((row) => text(row.site_key).toLowerCase() === key)) {
        throw new Error(`Unknown site ${key}.`);
    }
    const device = await getDevice({ inputs: { device_id: deviceId } });
    if (!device.data?.id) {
        throw new Error('Unknown device.');
    }

    const assignment: SiteAssignment = {
        deviceId,
        siteKey: key,
        assignedBy: editor.label,
        assignedAt: new Date().toISOString(),
    };
    const tableId = await tableIdFor(ASSIGNMENTS_TABLE);
    if (!tableId) {
        throw new Error(`The ${ASSIGNMENTS_TABLE} Reference Table was not found.`);
    }
    // The row id is the primary key, the device id.
    await upsertRowsV2({
        inputs: {
            id: tableId,
            data: [
                {
                    id: assignment.deviceId,
                    type: 'row',
                    attributes: {
                        values: {
                            device_id: assignment.deviceId,
                            site_key: assignment.siteKey,
                            assigned_by: assignment.assignedBy,
                            assigned_at: assignment.assignedAt,
                        },
                    },
                },
            ],
        },
    });
    return assignment;
}

export async function clearDeviceSite(deviceId: string): Promise<void> {
    if (!DEVICE_ID_PATTERN.test(deviceId)) {
        throw new Error('Invalid device.');
    }
    await assertEditor();
    const tableId = await tableIdFor(ASSIGNMENTS_TABLE);
    if (!tableId) {
        throw new Error(`The ${ASSIGNMENTS_TABLE} Reference Table was not found.`);
    }
    await deleteRowsV2({ inputs: { id: tableId, data: [{ id: deviceId, type: 'row' }] } });
}
