/* How the TV's state reaches phones. Votes don't travel this way: they go to ClickHouse (see votes.ts).
   Everything else only knows the Link interface, so to change how state travels
   write another function like mqttLink and call it from main.ts. */

export interface Link {
  /** The TV sends its state to every phone in the room. Dropped if not connected. */
  send(state: object): void;
}

/* Public test brokers. Fine for a demo, but anyone can read or send messages. */
const BROKERS: string[] = import.meta.env.VITE_BROKERS?.split(',') ?? ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

/** Join a room over MQTT. Phones pass onState to hear the TV. Uses every broker at once, so one being down doesn't matter. */
export function mqttLink(room: string, onState?: (state: any) => void): Link {
  const topic = `varcall-demo/${room}/s`;
  let clients: import('mqtt').MqttClient[] = [];
  import('mqtt').then(({ default: mqtt }) => {
    clients = BROKERS.map(url => {
      const c = mqtt.connect(url, { reconnectPeriod: 1500, connectTimeout: 6000 });
      if (onState) c.on('connect', () => c.subscribe(topic));
      c.on('error', () => {});
      c.on('message', (_, body) => { try { onState?.(JSON.parse(body.toString())); } catch { /* not ours */ } });
      return c;
    });
  });
  return {
    send(state) {
      const m = JSON.stringify(state);
      clients.forEach(c => c.connected && c.publish(topic, m));
    },
  };
}
