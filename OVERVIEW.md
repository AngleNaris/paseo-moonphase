Moonphase (`paseo-moonphase`) adds a persistent, long-horizon cross-project progress tracker to Paseo.

While Paseo's sidebar focuses on active workspaces and conversations, Moonphase preserves project phases, milestones, progress checkpoints, daily activity pulses, and progress trajectories across weeks, months, and quarters, even after individual workspaces are archived.

## How it works

Moonphase stores project records, milestones, timeline entries, progress snapshots, and daily activity pulses locally on the daemon host under `~/.paseo/plugin-data/<plugin-id>/moonphase-store.json` using atomic file replacement. Connected clients stay synchronized over a live plugin event subscription.

## Setup

Requires Paseo 0.21.5 or later on desktop, web, iOS, or Android. After enabling the plugin, open **Moonphase** from the sidebar or Command Center to sync existing Paseo projects or create tracked projects, open the **Moonphase** workspace panel from any workspace, or type `/moon <summary> [NN%]` in the composer. Configure horizon defaults, dormancy thresholds, automatic activity tracking, row badges, and agent tools under **Settings -> Plugins -> Moonphase**.

## Capabilities, data access, and limits

- **Cross-project overview and trends**: Displays each tracked project's phase (`new_moon`, `waxing_crescent`, `first_quarter`, `waxing_gibbous`, `full_moon`, `waning`), real completion percentage, milestone progress, multi-week activity rhythm heatmap, and historical progress trajectory across 30-day, 90-day, 180-day, and all-time horizons.
- **Timeline and project details**: Groups manual checkpoints, milestone completions, phase changes, blockers, and decisions chronologically by month, with per-project milestone checklists and trajectory curves.
- **Workspace panel and slash check-in**: Matches the current Paseo workspace to its tracked project for inline milestone toggling, pending proposal triage, and quick progress logging; `/moon` logs checkpoints, `/moon ms <title>` adds milestones, and `/moon sync` refreshes Git and Starcode signals without spending model tokens.
- **Multi-channel AI write paths and automated update loop**: Exposes six idempotent agent tools (`moonphase_get_progress`, `moonphase_log_progress`, `moonphase_upsert_milestone`, `moonphase_upsert_project`, `moonphase_sync_signals`, `moonphase_review_proposal`) to interactive agents and Stargaze Bot with automatic stdio MCP fallback (`bin/moonphase-mcp.mjs`, also usable by external MCP clients) plus a zero-dependency CLI (`bin/moonphase-cli.mjs`). Incrementally syncs local Git commits/tags and read-only Starcode ledgers on demand or on a schedule, captures completed turns into a reviewable Pending Updates inbox (or auto-logs if configured), deduplicates by `dedupeKey`, and supports inline entry editing and dismissal suppression.
- **Local-only persistence and export**: All data remains on the local daemon machine and is never sent to external services. Supports multi-process safe atomic persistence, JSON backup export/import, and Markdown retrospective report export.
