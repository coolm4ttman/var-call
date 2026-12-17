/* A local MQTT broker over WebSocket for the end-to-end tests, so they never touch the public brokers. */
import { createServer } from 'node:http';
import { Aedes } from 'aedes';
import { WebSocketServer, createWebSocketStream } from 'ws';

const port = +(process.env.BROKER_PORT || 18830);
const broker = await Aedes.createBroker();
const server = createServer();
new WebSocketServer({ server }).on('connection', socket => broker.handle(createWebSocketStream(socket)));
server.listen(port, () => console.log(`MQTT test broker on ws://localhost:${port}`));
