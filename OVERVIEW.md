# Moonphase

Open Moonphase from the Paseo sidebar. In **Manage projects**, search by name or path, select projects and save. New and legacy projects are available for selection. Stopping tracking pauses automatic updates and preserves history.

Switch between in-progress and completed projects. Sort by last update, progress or name in either direction. Select a project to browse its timeline and plan. Search updates or expand an entry with a chevron to read details. On narrow screens, the back arrow returns to the list.

Project details show a percentage when progress has been recorded or can be calculated from completed steps. Workspace panels and badges follow the selection.

With workspace badges enabled, other sidebar views such as FanFrame 0.4.2 or later can look up a tracked project's badge on the same host. The read-only interface supplies the phase icon, progress or status, tone and accessible label. It does not expose timeline entries or plans.

## Setup and data access

Requires Paseo 0.21.5 or later. No separate account or token is needed. Moonphase discovers project names and paths on the host. For tracked projects it can extract updates from completed agent turns, record workspace activity, run local Git commands to read commit subjects and tags, and read Starcode's project progress cache. Git history requires Git on the host. Optional inactivity notifications show the project name and days since the last update.

Agent tools are enabled by default. They can list candidates, change tracking, read and write progress and milestones across projects, sync activity and review proposals. Logging an update alone leaves tracking unchanged. Moonphase adds instructions to supported sessions and can start its bundled local stdio MCP server when native tools are unavailable. Your agent provider may receive these instructions and tool results, including paths and conversation excerpts.

Moonphase stores records under `~/.paseo/plugin-data/paseo-moonphase/` by default. Connected Paseo clients can read them. Backups include history and can be merged or restored, replacing local records. Moonphase makes no direct requests to external services.
