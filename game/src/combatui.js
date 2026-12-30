export function createCombatUI(parent = document.body) {
  const health = document.createElement('div'); health.id = 'combat-health'; health.hidden = true;
  const label = document.createElement('span'), bar = document.createElement('meter'); bar.min = 0; bar.max = 100; bar.value = 100;
  bar.setAttribute('aria-label', 'Vehicle health'); health.append(label, bar);
  const feed = document.createElement('div'); feed.id = 'combat-feed'; feed.hidden = true; feed.setAttribute('role', 'status');
  const flash = document.createElement('div'); flash.id = 'combat-flash'; flash.hidden = true;
  (document.getElementById?.('hud') || parent).append(health); parent.append(feed, flash);
  let feedTime = 0, flashTime = 0, lastHealth = -1, lastLabel = '';
  return {
    feed(text) { feed.textContent = text; feedTime = 5; feed.hidden = false; feed.style.opacity = '1'; },
    hit() { flashTime = .3; flash.hidden = false; },
    update(dt, inGame, state) {
      health.hidden = !inGame;
      const value = Math.ceil(state.health), text = state.wrecked ? 'Wrecked' : state.protected ? 'Protected' : 'Health';
      if (value !== lastHealth) { lastHealth = value; bar.value = value; }
      if (text !== lastLabel) { lastLabel = text; label.textContent = text; }
      if (flashTime > 0) { flashTime -= dt; if (flashTime <= 0) flash.hidden = true; }
      if (feedTime > 0) { const prev = feedTime; feedTime -= dt; if (prev > 1 && feedTime <= 1) feed.style.opacity = '0'; if (feedTime <= 0) feed.hidden = true; }
      if (!inGame) { flash.hidden = feed.hidden = true; flashTime = feedTime = 0; }
    },
    dispose() { health.remove(); feed.remove(); flash.remove(); },
  };
}
