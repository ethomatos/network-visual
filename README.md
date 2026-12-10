# Network Visual

A Datadog App that puts your Network Device Monitoring (NDM) devices on a world map by site, shows which sites have problems right now and over time, and lets named editors fix site data and open cases without leaving the dashboard.

It is built with the Datadog Apps framework (React, TypeScript, Vite, and backend functions that run on Datadog) and is meant to be embedded as a dashboard widget. It grew out of [network-devices](https://github.com/ethomatos/network-devices), which lists the same devices in a table.

## What it shows

- **A world map with one bubble per site.** Bubble size is the number of devices. Fill color is the worst device state: red when a device is unreachable, yellow when interfaces are down, green when all is well. The legend names every color.
- **Live alerts.** Sites with a monitor in Alert get a pulsing red ring, and sites in Warn get a yellow ring. Only monitors you list count, so a busy shared org does not light up every site.
- **Region zoom.** World, North America, South America, Europe, and Asia Pacific views spread close sites apart.
- **A site panel.** Click a bubble to see vendor, device type, and interface status pies, the site's active alerts with links to each monitor, native Datadog charts of bandwidth, errors and discards, and the busiest interfaces, and the site's devices. The charts follow the dashboard time picker.
- **The device table** below the map, with search, filters for vendor, device type, and site, and panels for each device's interfaces and each vendor's device types.

## What editors can do

People listed as editors also see:

- **Assign sites.** Put a device with no known site on the map by picking its site. The choice is saved in a Reference Table and can be undone. NDM device tags are never changed.
- **Open case.** Create a Case Management case for a site, filled in from live data: health, active alerts, unreachable devices, devices with interfaces down, and a link back to the dashboard.

Every change asks for confirmation first.

## How it works

NDM devices carry a site name but no coordinates. The app turns site names into places with Reference Tables you control:

| Reference Table | Purpose | Columns (all STRING) |
| --- | --- | --- |
| `network_visual_sites` | Site name to map position. Several keys can share one bubble. | `site_key` (primary key), `site_name`, `city`, `country`, `latitude`, `longitude` |
| `network_visual_monitors` | The monitors that make a site pulse. | `monitor_id` (primary key), `label` |
| `network_visual_editors` | Who may assign sites and open cases. | `user_id` (primary key, Datadog user UUID), `email`, `name` |
| `network_visual_device_sites` | Site assignments made in the app. | `device_id` (primary key), `site_key`, `assigned_by`, `assigned_at` |

A device's site key is the first one set of its `geolocation` tag, its location, its `location` tag, or its `site_name` tag. An assignment made in the app takes priority over all of them. Editing a table in Datadog takes effect within minutes, with no redeploy.

Charts cover devices that NDM polls over SNMP, because only those report the `snmp.if*` interface metrics. Devices from API integrations such as Meraki or Aruba Central still appear on the map and in the panels, and each site panel says how many it leaves out of the charts.

### Safety model

A published Datadog App runs as its author, so a write from the dashboard would be recorded as the author whoever clicks. To keep that safe, the backend looks up the viewer with `getInitiatingUser()` and allows a write only for users in `network_visual_editors`. Everyone else sees the app read only. Monitors are only ever read, and all data access stays in backend functions with fixed limits.

## Run it in your own org

You need Node.js and a Datadog API key and application key for your org. The application key needs the **Actions API Access** and **Apps** scopes.

1. Clone the repo and run `npm ci`.
2. In `datadog-app.config.json`, set `datadogSite` to your Datadog site.
3. Create the four Reference Tables above in Datadog, with the same names and columns. Add rows to `network_visual_sites` for your site names, your monitor IDs to `network_visual_monitors`, and yourself to `network_visual_editors`.
4. For cases, create a Case Management project and set `PROJECT_ID` and `DASHBOARD_URL` at the top of `src/cases.backend.ts`. Those two values point at the author's demo org.
5. Export `DD_API_KEY` and `DD_APP_KEY`, then run `npm run dev` to try it locally, or `npm run upload` to publish it.
6. Add the app to a dashboard as a widget.

Uploading publishes the app live in the org the keys belong to.

## Project layout

| Path | What it is |
| --- | --- |
| `src/*.backend.ts` | Backend functions: devices, sites, monitors, editing, and cases. |
| `src/WorldMap.tsx` | The SVG map, bubbles, rings, zoom, and legend. The world outline is bundled Natural Earth data, so the map makes no outside requests. |
| `src/SitePanel.tsx`, `src/SiteMetrics.tsx`, `src/SiteCaseButton.tsx` | The site panel, its charts, and the case button. |
| `src/AssignSitesPanel.tsx` | The editor panel for site assignments. |
| `src/App.tsx` | The page that ties it together. |
| `docs/NOTES.md` | A plain English walk through every file and decision. |
| `AGENTS.md`, `docs/agents/` | Guidance from the Datadog Apps scaffold. |

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run dev         # local dev server
npm run upload      # publish to Datadog
```

## Status

A personal demo project, built and tested in a Datadog demo org. It is not an official Datadog product.
