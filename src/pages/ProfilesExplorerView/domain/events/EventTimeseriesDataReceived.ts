import { BusEventWithPayload, DataFrame } from '@grafana/data';

interface EventTimeseriesDataReceivedPayload {
  series?: DataFrame[];
  streaming?: boolean;
}

export class EventTimeseriesDataReceived extends BusEventWithPayload<EventTimeseriesDataReceivedPayload> {
  public static type = 'timeseries-data-received';
}
