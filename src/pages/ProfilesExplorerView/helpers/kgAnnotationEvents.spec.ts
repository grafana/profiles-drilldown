import { createDataFrame, FieldType } from '@grafana/data';

import { annotationEventsFromFrames } from './kgAnnotationEvents';

describe('annotationEventsFromFrames', () => {
  it('keeps OOM and high CPU intervals', () => {
    const events = annotationEventsFromFrames([
      frame('CPU:USAGE::Saturation', 10, 20, 'critical'),
      frame('ErrorRatioBreach', 10, 20, 'critical'),
      frame('OOMKilled', 30, 40, 'warning'),
      frame('MEMORY:USAGE::Saturation', 50, 60, 'warning'),
    ]);

    expect(events).toEqual([
      { time: 10, timeEnd: 20, isRegion: true, text: 'CPU:USAGE::Saturation', color: 'red' },
      { time: 30, timeEnd: 40, isRegion: true, text: 'OOMKilled', color: 'yellow' },
    ]);
  });

  it('omits info assertions', () => {
    const events = annotationEventsFromFrames([
      frame('CPU:USAGE::Saturation', 10, 20, 'critical'),
      frame('OOMKilled', 30, 40, 'info'),
    ]);

    expect(events.map((event) => event.text)).toEqual(['CPU:USAGE::Saturation']);
  });
});

function frame(name: string, start: number, end: number, severity: string) {
  return createDataFrame({
    name,
    fields: [
      { name: 'time', type: FieldType.time, values: [start] },
      { name: 'timeEnd', type: FieldType.time, values: [end] },
      { name: 'severity', type: FieldType.string, values: [severity] },
      { name: 'text', type: FieldType.string, values: [name] },
    ],
  });
}
