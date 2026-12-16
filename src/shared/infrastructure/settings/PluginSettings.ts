export type PluginSettings = {
  collapsedFlamegraphs: boolean;
  maxNodes: number;
  enableFunctionDetails: boolean;
  enableMetricsFromProfiles?: boolean;
};

export const DEFAULT_SETTINGS: PluginSettings = Object.freeze({
  collapsedFlamegraphs: false,
  maxNodes: 16384,
  enableFunctionDetails: true,
  enableMetricsFromProfiles: false,
});
