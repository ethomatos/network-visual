# Network Visual notes

These notes explain what each file does and why, in plain words. Network Visual builds on network-devices: the same device data and panels, now placed on a world map.

## What the app does

The page shows a world map with one bubble per site. Bubble size is the number of devices at the site. Bubble color is the site's worst state: red when any device is unreachable, yellow when any interface is down, green when all devices are ok. The legend always names each color, so color never carries meaning alone.

Hovering a bubble shows the site's device count, interfaces down, and unreachable devices. Clicking it opens a side panel for the site, with pies of vendors, device types, and interface status, and a list of its devices. Clicking a device opens its interfaces.

Below the map are the Vendor, Device type, and Site filters, and the device table with search. The Site filter has an Unmapped option for devices that are not on the map.

The dashboard can set Vendor and Device type through template variables on `device_vendor` and `device_type`, the same way as network-devices.

## Where the site locations come from

NDM devices do not carry coordinates. Many carry a site name instead, in a `geolocation` tag, the device location, a `location` tag, or a `site_name` tag. The app takes the first of those that is set, in that order, and calls it the device's site key.

The Datadog Reference Table `network_visual_sites` turns site keys into places. Each row has a `site_key`, the `site_name` of the bubble it belongs to, a `city`, a `country`, and a `latitude` and `longitude` in decimal degrees. Several keys can share one bubble, for example `nyc`, `nyc-dc4`, and `times-square` all belong to New York.

To put more devices on the map, add rows to the table in Datadog under Reference Tables. The app picks them up within five minutes, with no redeploy. Devices whose key has no row are counted as unmapped.

## Files

### `src/sites.backend.ts`

Reads the `network_visual_sites` Reference Table through `@datadog/action-catalog/dd/reference_tables`. It finds the table by name, reads up to 1,000 rows, and skips rows without a key or with coordinates outside the valid range, so a bad row never lands at 0,0.

### `src/networkDevices.backend.ts`

The same device backend as network-devices, plus the `siteKey` for each device.

### `src/siteGroups.ts`

Groups devices into one bubble per site name and works out each site's health. Also holds the health colors and labels.

### `src/WorldMap.tsx`

Draws the map as plain SVG. The world outline is the public domain Natural Earth data from the `world-atlas` package, bundled with the app, so the map makes no requests to outside tile servers. `d3-geo` turns latitude and longitude into map positions with the Natural Earth projection. The map is cropped to the populated latitudes, so Antarctica does not take space.

Nearby sites such as London and Paris would sit on top of each other, so overlapping bubbles are pushed apart by a few pixels. Bubble area, not radius, grows with device count. Each bubble is a keyboard focusable button with a full text label.

### `src/SitePanel.tsx`

The side panel for one site: three pies and the list of its devices.

### `src/App.tsx`

The page. It loads devices and sites, applies the Site filter and search in the browser, and feeds the same list to the map and the table.

### Reused from network-devices

`InterfacesPanel.tsx`, `VendorPanel.tsx`, `PieChart.tsx`, `pieSlices.ts`, `status.ts`, and `useDeviceFilters.ts`. `pieSlices.ts` now also builds the interface status pie from counts, for the site panel.

## Things to know

- **Credentials.** The dev server uses the API and application keys in the shell, so load the keys for the org you want first. The application key needs **Actions API Access** for the backend and **Apps** to upload.
- **The Reference Table lives in one org.** It was created in the Demo org. Another org needs its own `network_visual_sites` table, or the map shows no sites.
- **Unmapped devices.** In the Demo org on Dec 2, 2026, 52 of 133 devices had no matching row: values such as `East`, `West`, and `SITE_101`, and 31 devices with no site at all.
- **Map packages.** `d3-geo`, `topojson-client`, and `world-atlas` are pinned to exact versions in `package.json`.
