// A room has one immutable coordinate frame. Only its origin crosses the wire.
export function shareEarth(net, current, travel, home, say, enabled) {
  net.earthOrigin = () => {
    const w = current().world;
    return w && { lat:w.lat, lon:w.lon };
  };
  net.on('connected', async () => {
    if (net.isHost) return;
    const origin = net.earthRoom;
    if (!origin) { if (current().active || current().loading) home(); return; }
    if (!enabled()) {
      net.leave();
      say('Turn on Wider Earth in Settings → World, then join again.');
      return;
    }
    const w = current().world;
    if (w?.lat === origin.lat && w.lon === origin.lon && !current().loading) return;
    const ok = await travel(origin,true);
    if (!ok && net.inGame && net.earthRoom === origin) {
      net.leave(); say('Could not load the host’s place.');
    }
  });
}
