/* How the TV's state reaches phones: through this site's own API (api/state.ts), which keeps it in ClickHouse.
   It is plain HTTPS to the same address as the page, so it works on any network the page loads on. */

export interface Link {
  /** The TV sends its state to every phone in the room */
  send(state: object): void;
}

const post = (data: object) => fetch('/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

/** Join a room. Phones pass onState and are told the TV's state about twice a second. */
export function apiLink(room: string, onState?: (state: any) => void): Link {
  if (onState) {
    let busy = false;
    setInterval(() => {
      if (busy) return;
      busy = true;
      post({ room }).then(r => r.json()).then(m => { if (m.state) onState(m.state); }).catch(() => {}).finally(() => { busy = false; });
    }, 500);
  }
  let sending = false;
  return {
    send(state) {
      if (sending) return; // the next send, half a second later, carries newer state anyway
      sending = true;
      post({ room, state }).catch(() => {}).finally(() => { sending = false; });
    },
  };
}
