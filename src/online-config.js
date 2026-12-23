// Settings for online play when the game runs on its own page, outside claude.ai.
// signalUrl: the WebSocket address of a Supabase project's Realtime service, with its public (publishable) key:
//   wss://<project-ref>.supabase.co/realtime/v1/websocket?apikey=<publishable key>&vsn=1.0.0
// It is only used to let players find each other; the game itself goes player to player.
// Left empty, online play outside claude.ai only links tabs of one browser (for testing).
export const ONLINE = {
  signalUrl: '',
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]
};
