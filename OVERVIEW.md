# Moonphase

Open Moonphase from the Paseo sidebar. In **Manage projects**, search by name or path, select projects and save. New and legacy projects are available for selection. Stopping tracking pauses automatic updates and preserves history.

Switch between in-progress and completed projects. Sort by last update, progress or name in either direction. Select a project to browse its timeline and plan. Search updates or expand an entry with a chevron to read details. On narrow screens, the back arrow returns to the list.

A percentage reflects recorded progress or the share of completed steps in a plan. Without either, the percentage stays blank. Workspace panels and badges follow the selection.

Moonphase reads completed conversations, agent updates, local version history and task lists for tracked projects. Previously disabled sources stay disabled. Historical proposals are retained without counting toward progress.

Agents can list candidates with `moonphase_get_progress(includeCandidates=true)` and set `tracked` with `moonphase_upsert_project` using the project ID and name. Logging progress alone leaves tracking unchanged.

Requires Paseo 0.21.5 or later. Moonphase keeps the local store at `~/.paseo/plugin-data/paseo-moonphase/moonphase-store.json` on the host.
