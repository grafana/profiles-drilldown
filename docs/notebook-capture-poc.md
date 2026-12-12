# Add Profiles Drilldown query context to a notebook

From a supported service or label timeseries menu, select **Add query context to notebook**. The action requires Grafana's `grafana/add-to-notebook-form/v2` extension and either `notebooks:create` or `notebooks:write`. The shared picker handles notebook selection, available destinations and saving.

The notebook receives a Markdown cell containing the resolved Pyroscope query, datasource UID, time range, timezone and a link that reopens the query in Explore. The link uses Explore's time-range format and the timezone is recorded in the Markdown. The saved content stays fixed if the source scene changes after the picker opens.

This is a query handoff. Custom scene transformations, exemplars, flame graphs and profile payloads remain in Profiles Drilldown. Capture requires one resolved Pyroscope metrics query on a supported timeseries.

## Verification

Run `pnpm test:ci`, `pnpm typecheck`, `pnpm lint`, `pnpm i18n-extract-check` and `pnpm build` with the repository-pinned tools.

For a host smoke test, enable Notebooks and choose a Pyroscope service, profile type and filters. Add the context to a notebook and open the link. Check that the cell identifies the query, datasource and time range, and that Explore opens those values. Repeat for relative and absolute windows. Verify that cancel leaves the notebook unchanged and that the action is hidden for unavailable extensions, users who can neither create nor write notebooks, and unsupported panels.
