Moonphase (`paseo-moonphase`) adds a persistent, long-horizon cross-project progress tracker to Paseo.

While Paseo's sidebar focuses on active workspaces and conversations, Moonphase preserves project phases, milestones, progress checkpoints, daily activity pulses, and progress trajectories across weeks, months, and quarters, even after individual workspaces are archived.

## How it works

Moonphase stores project records, milestones, timeline entries, progress snapshots, and daily activity pulses locally on the daemon host under `~/.paseo/plugin-data/<plugin-id>/moonphase-store.json` using atomic file replacement. Connected clients stay synchronized over a live plugin event subscription.

## Setup

Requires Paseo 0.21.5 or later on desktop, web, iOS, or Android. After enabling the plugin, open **Moonphase** from the sidebar or Command Center to sync existing Paseo projects or create tracked projects, open the **Moonphase** workspace panel from any workspace, or type `/moon <summary> [NN%]` in the composer. Configure horizon defaults, dormancy thresholds, automatic activity tracking, row badges, and agent tools under **Settings -> Plugins -> Moonphase**.

## Capabilities, data access, and limits

- **Cross-project overview and trends**: Displays each tracked project's phase (`new_moon`, `waxing_crescent`, `first_quarter`, `waxing_gibbous`, `full_moon`, `waning`), real completion percentage, milestone progress, multi-week activity rhythm heatmap, and historical progress trajectory across 30-day, 90-day, 180-day, and all-time horizons.
- **Timeline and project details**: Groups manual checkpoints, milestone completions, phase changes, blockers, and decisions chronologically by month, with per-project milestone checklists and trajectory curves.
- **Workspace panel and slash check-in**: Matches the current Paseo workspace to its tracked project for inline milestone toggling and quick progress logging; `/moon` logs structured checkpoints without spending model tokens.
- **Passive activity tracking and optional agent tools**: When enabled in host settings, `agent.turn.after` and `workspace.create.after` hooks aggregate daily activity counts per project, and `agent.open.before` exposes `moonphase_get_progress` and `moonphase_log_progress` to interactive agents so they can inspect or record project progress.
- **Local-only persistence and export**: All data remains on the local daemon machine and is never sent to external services. Supports JSON backup export/import and Markdown retrospective report export.
