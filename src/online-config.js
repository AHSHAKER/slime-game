// Settings for online play when the game runs on its own page, outside claude.ai.
// signalUrl: the WebSocket address of a Supabase project's Realtime service, with its public (publishable) key:
//   wss://<project-ref>.supabase.co/realtime/v1/websocket?apikey=<publishable key>&vsn=1.0.0
// It is only used to let players find each other; the game itself goes player to player.
// Left empty, online play outside claude.ai only links tabs of one browser (for testing).
export const ONLINE = {
  // MixedDB's public key: only Realtime broadcast on public channels is used, nothing is stored
  signalUrl: 'wss://czwdhpfkrbkdhcgrhddh.supabase.co/realtime/v1/websocket?apikey=sb_publishable_O2gq_jbdO1rOpUiOGDVxfg_-Dilh29o&vsn=1.0.0',
  // the game's own page, where online play needs no account
  pageUrl: 'https://ahshaker.github.io/slime-game/',
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]
};
