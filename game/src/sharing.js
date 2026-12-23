export const choice = 'yr-publish-1';
export const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
export const valid = name => /^[A-Za-z0-9 _.-]{2,16}$/.test(name);
export function style() {
  if (document.getElementById('scores-style')) return;
  const css = document.createElement('style'); css.id = 'scores-style';
  css.textContent = `
  #scores {width:min(580px,85vw);max-height:75vh;padding:22px;background:#122b26;color:#fff;
    border:1px solid #ffffff38;border-radius:16px;box-shadow:0 16px 60px #0008;font:15px system-ui}
  #scores::backdrop{background:#06100ec9}
  #scores h2{margin:0 0 10px;font-size:22px}
  #scores article{display:grid;grid-template-columns:24px 1fr auto auto;gap:14px;align-items:center;
    border-top:1px solid #ffffff25;padding:10px 0;font-variant-numeric:tabular-nums}
  #scores small{display:block;color:#bfd2c9}
  #scores button,.score-tools button,.score-tools input{font:600 14px system-ui;color:white;padding:7px 11px;
    background:#ffffff12;border:1px solid #ffffff45;border-radius:8px;margin:3px;cursor:pointer}
  #scores article button,.score-tools .publish {background:#eac17c;color:#122b26}
  #scores button:hover,.score-tools button:hover{border-color:white}
  .score-tools{margin:8px 0;font-size:14px}
  .score-tools input{width:145px;cursor:text}
  .score-tools p{margin:4px 0}
  `;
  document.head.append(css);
}
export function consent(root, save, settings) {
  const form = document.createElement('div');
  form.className = 'share-form';
  form.innerHTML = (settings ? '<p>Share my race times<small>Your name, times and ghosts on the public list.</small></p>' : '<p>Share your name, times and ghosts on the public list after each solo race?</p>') +
    '<input aria-label="Public name" placeholder="Public name" maxlength="16"><button class="publish">Yes, share</button><button>No</button><p role="status"></p>';
  const input = form.querySelector('input'), status = form.lastChild;
  input.value = read(choice) || read('yr-mp-name-1') || '';
  function set(share) {
    const name = share ? input.value.trim() : '';
    if (share && !valid(name)) { status.textContent = 'Use 2–16 letters, numbers, spaces, dots, dashes or underscores.'; return; }
    try { localStorage.setItem(choice,name); } catch { status.textContent = 'Allow browser storage to save your choice.'; return; }
    if (settings) status.textContent = name ? 'Sharing as '+name+'.' : 'Sharing is off.';
    else { form.remove(); if (name) save(name); }
  }
  form.querySelector('.publish').onclick = () => set(true);
  form.querySelectorAll('button')[1].onclick = () => set(false);
  if (settings) status.textContent = read(choice) ? 'Sharing as '+read(choice)+'.' : 'Sharing is off.';
  root.append(form);
}
export function preferences(tuning) {
  style();
  let section = tuning.querySelector('#score-settings');
  if (!section) {
    section = document.createElement('section'); section.id = 'score-settings'; section.className = 'score-tools';
    tuning.append(section);
  }
  section.replaceChildren();
  consent(section,null,true);
  const label = document.createElement('label');
  label.className = 'set-switch'; label.innerHTML = '<span>Send anonymous error reports</span><input type="checkbox">';
  const send = label.lastChild; send.checked = read('yr-errors-1') !== 'off';
  send.onchange = () => {
    try { localStorage.setItem('yr-errors-1',send.checked ? 'on' : 'off'); }
    catch { send.checked = false; label.firstChild.append(' Browser storage is blocked.'); }
  };
  section.append(label);
}
