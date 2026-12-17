# Add a Profiles Drilldown time series to a notebook

Open a service or label chart menu and select **Add to notebook**. Choose a new or existing notebook. Enable **Lock time range** to keep the chart on its original window. Otherwise it follows the notebook time picker.

The notebook runs the Pyroscope metrics query again. It keeps the datasource, profile type, service, filters, grouping and series limit. The legend recalculates the mean for rates or total for instant profiles, plus the maximum. Exemplar links, highlights and raw profiles stay in Drilldown.

The action requires Grafana's `grafana/add-to-notebook-form/v2` extension and either `notebooks:create` or `notebooks:write`. It appears when the chart has data from a single resolved Pyroscope metrics query and displays the series that query returns. Flame graphs and comparisons are outside this integration.

## Verification

1. Open a service with CPU profiles and choose a populated time range. Add the main chart to a new notebook with the range locked.
2. Add a label breakdown to the same notebook. Check the series, units and values after opening and reloading it. Repeat with a label filter.
3. Leave a chart unlocked and change the notebook range. Only unlocked charts should follow it.
4. Cancel a save and retry a failed save. Check that the notebook contains each intended chart once.
5. Check that the action stays hidden for empty or failed queries, when Notebooks is disabled, and for viewers without notebook write or create permission.
