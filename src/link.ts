/* The live connection between the TV and phones.
   Everything else only knows the Link interface, so to change how messages travel
   (your own backend, WebSockets, anything) write another function like mqttLink and call it from main.ts. */

/** 'state' goes from the TV to phones. 'vote' goes from phones to the TV. */
export type Channel = 'state' | 'vote';

export interface Link {
  /** Send a message to everyone in the room listening on that channel. Dropped if not connected. */
  send(channel: Channel, message: object): void;
}

/* Public test brokers. Fine for a demo, but anyone can read or send messages. */
const BROKERS: string[] = import.meta.env.VITE_BROKERS?.split(',') ?? ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const SHORT = { state: 's', vote: 'v' };

/** Join a room over MQTT and listen on one channel. Uses every broker at once, so one being down doesn't matter. */
export function mqttLink(room: string, listen: Channel, onMessage: (message: any) => void): Link {
  const topic = (c: Channel) => `varcall-demo/${room}/${SHORT[c]}`;
  let clients: import('mqtt').MqttClient[] = [];
  import('mqtt').then(({ default: mqtt }) => {
    clients = BROKERS.map(url => {
      const c = mqtt.connect(url, { reconnectPeriod: 1500, connectTimeout: 6000 });
      c.on('connect', () => c.subscribe(topic(listen)));
      c.on('error', () => {});
      c.on('message', (_, body) => { try { onMessage(JSON.parse(body.toString())); } catch { /* not ours */ } });
      return c;
    });
  });
  return {
    send(channel, message) {
      const m = JSON.stringify(message);
      clients.forEach(c => c.connected && c.publish(topic(channel), m));
    },
  };
}
