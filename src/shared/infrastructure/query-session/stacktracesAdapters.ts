import { TimeRange } from '@grafana/data';
import { WireFlameGraph, WirePprofProfile } from '@shared/infrastructure/query-session/QuerySession';
import { FlamebearerProfile } from '@shared/types/FlamebearerProfile';
import { PprofProfile } from '@shared/types/PprofProfile';

export function wirePprofToPprofProfile(wire?: WirePprofProfile): PprofProfile {
  return {
    sampleType: (wire?.sample_type ?? []).map((st) => ({
      type: String(st.type ?? 0),
      unit: String(st.unit ?? 0),
    })),
    sample: (wire?.sample ?? []).map((s) => ({
      locationId: (s.location_id ?? []).map((id) => String(id)),
      value: (s.value ?? []).map((v) => String(v)),
    })),
    mapping: (wire?.mapping ?? []).map((m) => ({
      id: String(m.id ?? 0),
      buildId: String(m.build_id ?? 0),
    })),
    location: (wire?.location ?? []).map((l) => ({
      id: String(l.id ?? 0),
      mappingId: String(l.mapping_id ?? 0),
      line: (l.line ?? []).map((ln) => ({
        functionId: String(ln.function_id ?? 0),
        line: String(ln.line ?? 0),
      })),
    })),
    function: (wire?.function ?? []).map((f) => ({
      id: String(f.id ?? 0),
      name: String(f.name ?? 0),
      systemName: String(f.system_name ?? 0),
      filename: String(f.filename ?? 0),
      startLine: String(f.start_line ?? 0),
    })),
    stringTable: wire?.string_table ?? [],
    defaultSampleType: String(wire?.default_sample_type ?? 0),
  };
}

const DIRECT_FLAMEBEARER_UNITS = new Set<FlamebearerProfile['metadata']['units']>([
  'samples',
  'objects',
  'goroutines',
  'bytes',
  'lock_samples',
  'lock_nanoseconds',
  'trace_samples',
  'exceptions',
  'nanoseconds',
]);

function resolveCountUnits(profileTypeId: string): FlamebearerProfile['metadata']['units'] {
  if (profileTypeId.startsWith('goroutine')) {
    return 'goroutines';
  }
  if (profileTypeId.includes('exception')) {
    return 'exceptions';
  }
  if (profileTypeId.includes('lock') || profileTypeId.includes('contentions')) {
    return 'lock_samples';
  }
  if (profileTypeId.includes('alloc') || profileTypeId.includes('inuse')) {
    return 'objects';
  }
  return 'samples';
}

function resolveFlamebearerUnits(profileTypeId: string): FlamebearerProfile['metadata']['units'] {
  const sampleUnit = profileTypeId.split(':')[2] as FlamebearerProfile['metadata']['units'] | 'count' | undefined;
  if (sampleUnit && DIRECT_FLAMEBEARER_UNITS.has(sampleUnit as FlamebearerProfile['metadata']['units'])) {
    return sampleUnit as FlamebearerProfile['metadata']['units'];
  }
  if (sampleUnit === 'count') {
    return resolveCountUnits(profileTypeId);
  }
  return 'nanoseconds';
}

export function wireFlameGraphToFlamebearerProfile({
  flamegraph,
  profileTypeId,
  query,
  timeRange,
  maxNodes,
}: {
  flamegraph?: WireFlameGraph;
  profileTypeId: string;
  query: string;
  timeRange: TimeRange;
  maxNodes: number;
}): FlamebearerProfile {
  return {
    version: 1,
    flamebearer: {
      names: flamegraph?.names ?? [],
      levels: (flamegraph?.levels ?? []).map((level) => (level.values ?? []).map((v) => Number(v))),
      numTicks: Number(flamegraph?.total ?? 0),
      maxSelf: Number(flamegraph?.max_self ?? 0),
    },
    metadata: {
      format: 'single',
      sampleRate: 100,
      spyName: 'unknown',
      units: resolveFlamebearerUnits(profileTypeId),
      query,
      maxNodes,
      startTime: timeRange.from.unix(),
      endTime: timeRange.to.unix(),
    },
  };
}
