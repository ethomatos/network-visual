# Network Visual notes

These notes explain what each file does and why, in plain words. Network Visual builds on network-devices: the same device data and panels, now placed on a world map.

## What the app does

The page shows a world map with one bubble per site. Bubble size is the number of devices at the site. Bubble color is the site's worst state: red when any device is unreachable, yellow when any interface is down, green when all devices are ok. The legend always names each color, so color never carries meaning alone.

Hovering a bubble shows the site's device count, interfaces down, and unreachable devices. Clicking it opens a side panel for the site, with pies of vendors, device types, and interface status, and a list of its devices. Clicking a device opens its interfaces.

Below the map are the Vendor, Device type, and Site filters, and the device table with search. The Site filter has an Unmapped option for devices that are not on the map.

The dashboard can set Vendor and Device type through template variables on `device_vendor` and `device_type`, the same way as network-devices.

## Where the site locations come from

NDM devices do not carry coordinates. Many carry a site name instead, in a `geolocation` tag, the device location, a `location` tag, or a `site_name` tag. The app takes the first of those that is set, in that order, and calls it the device's site key. A site assigned in the app (see `editing.backend.ts`) takes priority over all of them.

The Datadog Reference Table `network_visual_sites` turns site keys into places. Each row has a `site_key`, the `site_name` of the bubble it belongs to, a `city`, a `country`, and a `latitude` and `longitude` in decimal degrees. Several keys can share one bubble, for example `nyc`, `nyc-dc4`, and `times-square` all belong to New York.

To put more devices on the map, add rows to the table in Datadog under Reference Tables. The app picks them up within five minutes, with no redeploy. Devices whose key has no row are counted as unmapped.

## Files

### `src/sites.backend.ts`

Reads the `network_visual_sites` Reference Table through `@datadog/action-catalog/dd/reference_tables`. It finds the table by name, reads up to 1,000 rows, and skips rows without a key or with coordinates outside the valid range, so a bad row never lands at 0,0.

### `src/monitors.backend.ts`

Reads the monitors that count for the map from the Reference Table `network_visual_monitors` (columns `monitor_id` and `label`). Then it asks Datadog for the groups of those monitors that are in Alert or Warn, up to 500 groups. The app refreshes this every minute.

Many SEs share the Demo org and its monitors, so only the listed monitors make a site pulse. Showing every network monitor would flag almost every site. To change the list, edit the table rows in Datadog. No redeploy is needed, and nobody's monitors are changed.

### `src/editing.backend.ts`

The write features. A published Datadog App runs as its author, so a write from the dashboard is recorded as the author whoever clicks. To keep that safe, only users listed in the Reference Table `network_visual_editors` (by Datadog user ID) may write. The backend finds the viewer with `getInitiatingUser()` from `@datadog/apps-backend/user` and checks the list on every write, and the page shows the write buttons only to editors.

Site assignments go to the Reference Table `network_visual_device_sites`, one row per device: `device_id`, `site_key`, `assigned_by`, `assigned_at`. The backend accepts only an existing site key and a real NDM device. Undo deletes the row. NDM device tags are never changed. Writes use the V2 row actions `upsertRowsV2` and `deleteRowsV2`, which take the table ID and the row ID (the device ID). The older `upsertRows` and `deleteRows` failed with "no action registered".

### `src/cases.backend.ts` and `src/SiteCaseButton.tsx`

Editors see an Open case button in the site panel. After a confirmation, the backend creates a case in the Case Management project "Network Visual" (key NETVIS). The page sends only the site name. The backend rebuilds the site from the same data the map uses, then writes the case: a title with the site and its health, a description with the active alerts, unreachable devices, devices with interfaces down, and a link to the dashboard, and a priority (P2 for an unreachable device or a monitor in Alert, P3 for interfaces down or Warn, P4 otherwise). The panel then links to the new case, built on the Datadog site that hosts the app (`src/datadogOrigin.ts`), because the URL the API returns points at app.datadoghq.com.

### `src/AssignSitesPanel.tsx`

The editor panel opened by Assign sites. A Device picker, a Site picker and an Assign button sit above the list of unmapped devices, and the assignments made in the app are listed with an Undo button. Every change asks for confirmation first. The pickers are outside the table because a DRUIDS Table does not re-render its cells when outside state changes, so a picker inside a cell lost its value.

### `src/networkDevices.backend.ts`

The same device backend as network-devices, plus the `siteKey` for each device.

### `src/siteGroups.ts`

Groups devices into one bubble per site name and works out each site's health. Also holds the health colors and labels.

It also matches monitor groups to devices. SNMP monitors name a device by its IP in `snmp_device`. IPs repeat across sites for the API integration devices, so that match only looks at SNMP devices. Other monitors name a device by `device_hostname`. A site whose devices have any group in Alert gets a red ring. One with only Warn groups gets a yellow ring.

### `src/WorldMap.tsx`

Draws the map as plain SVG. The world outline is the public domain Natural Earth data from the `world-atlas` package, bundled with the app, so the map makes no requests to outside tile servers. `d3-geo` turns latitude and longitude into map positions with the Natural Earth projection. The map is cropped to the populated latitudes, so Antarctica does not take space.

Buttons above the map zoom it to World, North America, Europe, or Asia Pacific. Zooming moves sites apart but keeps the bubble sizes, so close sites such as London and Paris separate. A region view shows only the sites inside that region's longitude and latitude bounds. North America stands in for the Americas because every site there is in North America.

A site with active alerts gets a pulsing ring in the alert color, named in the legend and in the bubble's label. Viewers who ask their system for less motion see a still ring.

Nearby sites such as London and Paris would sit on top of each other, so overlapping bubbles are pushed apart by a few pixels. Bubble area, not radius, grows with device count. Each bubble is a keyboard focusable button with a full text label.

### `src/SitePanel.tsx`

The side panel for one site: three pies, the site's active alerts with a link to each monitor, the site charts, and the list of its devices.

### `src/SiteMetrics.tsx`

Native Datadog charts for one site, drawn with `DatadogVisualization` from `@datadog/apps-frontend`. They show bandwidth used in and out, interface errors and discards, and the five busiest interfaces. On a dashboard they follow the time picker, through the dashboard input's `timeframe`. Outside a dashboard they show the past hour.

The charts need no backend code of our own. The package ships a backend function that runs each chart query through Datadog's public query actions.

Only devices that NDM polls over SNMP report the `snmp.if*` metrics, so the charts cover those devices and say how many API integration devices they leave out. A site with no SNMP devices, such as Boston, says so in place of the charts. Each query covers at most 50 devices.

### `src/App.tsx`

The page. It loads devices and sites, applies the Site filter and search in the browser, and feeds the same list to the map and the table.

### Reused from network-devices

`InterfacesPanel.tsx`, `VendorPanel.tsx`, `PieChart.tsx`, `pieSlices.ts`, `status.ts`, and `useDeviceFilters.ts`. `pieSlices.ts` now also builds the interface status pie from counts, for the site panel.

## Things to know

- **Credentials.** The dev server uses the API and application keys in the shell, so load the keys for the org you want first. The application key needs **Actions API Access** for the backend and **Apps** to upload.
- **The Reference Table lives in one org.** It was created in the Demo org. Another org needs its own `network_visual_sites` table, or the map shows no sites.
- **Unmapped devices.** In the Demo org on Dec 9, 2026, 5 of 133 devices had no matching row: `SITE_101`, `santi-office`, and 1 device with no site at all.
- **Map packages.** `d3-geo`, `topojson-client`, and `world-atlas` are pinned to exact versions in `package.json`.
