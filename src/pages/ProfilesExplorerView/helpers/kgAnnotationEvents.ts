import { AnnotationEvent, DataFrame, Field, FieldType } from '@grafana/data';

const SEVERITY_COLOR: Record<string, string> = {
  critical: 'red',
  warning: 'yellow',
};

/** OOM-kill and high CPU only. A bare `memory` or `Saturation` name also covers other resources. */
const OOM_OR_HIGH_CPU = /oom|out[\s-]*of[\s-]*memory|cpu/i;

/** Turns Knowledge Graph annotation frames into events for the time-series lane. */
export function annotationEventsFromFrames(frames: DataFrame[]): AnnotationEvent[] {
  const events: AnnotationEvent[] = [];

  for (const frame of frames) {
    const name = assertionName(frame);
    const timeField = frame.fields.find((field) => field.name === 'time' || field.type === FieldType.time);
    const timeEndField = frame.fields.find((field) => field.name === 'timeEnd');
    const severityField = frame.fields.find((field) => field.name === 'severity');
    const rowCount = timeField?.values.length ?? 0;

    for (let index = 0; index < rowCount; index++) {
      const event = annotationEventAt(name, timeField, timeEndField, severityField, index);
      if (event) {
        events.push(event);
      }
    }
  }

  return events;
}

function annotationEventAt(
  name: string,
  timeField: Field | undefined,
  timeEndField: Field | undefined,
  severityField: Field | undefined,
  index: number
): AnnotationEvent | undefined {
  if (!OOM_OR_HIGH_CPU.test(name)) {
    return undefined;
  }

  const time = epochMs(valueAt(timeField, index));
  if (time == null) {
    return undefined;
  }

  const severity = stringValue(valueAt(severityField, index)).toLowerCase();
  if (severity === 'info') {
    return undefined;
  }

  const timeEnd = epochMs(valueAt(timeEndField, index)) ?? time;
  return {
    time,
    timeEnd,
    isRegion: timeEnd !== time,
    text: name,
    color: SEVERITY_COLOR[severity] ?? 'blue',
  };
}

function assertionName(frame: DataFrame): string {
  if (frame.name) {
    return frame.name;
  }

  const textField = frame.fields.find((field) => field.name === 'text');
  return stringValue(valueAt(textField, 0));
}

function valueAt(field: Field | undefined, index: number): unknown {
  if (!field) {
    return undefined;
  }

  const values = field.values as { get?: (index: number) => unknown };
  if (typeof values.get === 'function') {
    return values.get(index);
  }

  return (field.values as unknown[])[index];
}

function stringValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (value == null) {
    return '';
  }

  return String(value);
}

function epochMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? undefined : parsed;
  }

  return undefined;
}
