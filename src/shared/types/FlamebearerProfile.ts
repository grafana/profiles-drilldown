type Flamebearer = {
  numTicks: number;
  maxSelf: number;
  names: string[];
  levels: number[][];
};

export type FlamebearerProfile = {
  version: number;
  flamebearer: Flamebearer;
  metadata: {
    appName?: string;
    endTime?: number;
    format: 'single' | 'double';
    maxNodes?: number;
    name?: string;
    query?: string;
    sampleRate: number;
    spyName:
      | ''
      | 'dotnetspy'
      | 'ebpfspy'
      | 'gospy'
      | 'phpspy'
      | 'pyspy'
      | 'rbspy'
      | 'nodespy'
      | 'javaspy'
      | 'pyroscope-rs'
      | 'scrape' // for compability purposes, it should be golang
      | 'tracing'
      | 'unknown';
    startTime?: number;
    units:
      | 'samples'
      | 'objects'
      | 'goroutines'
      | 'bytes'
      | 'lock_samples'
      | 'lock_nanoseconds'
      | 'trace_samples'
      | 'exceptions'
      | 'nanoseconds';
  };
  timeline?: { startTime: number; durationDelta: number; samples: number[]; watermarks: null } | null;
  groups?: null;
  heatmap?: null;
  leftTicks?: number;
  rightTicks?: number;
};
