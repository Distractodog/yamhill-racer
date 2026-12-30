export const choice = 'yr-publish-1';
export const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
export const valid = name => /^[A-Za-z0-9 _.-]{2,16}$/.test(name);
export function consent(root, save, settings) {
  const form = document.createElement('div');
  form.className = 'share-form';
  form.innerHTML = (settings ? '<p>Share my race times<small>Your name, times and ghosts on the public list.</small></p>' : '<p>Share your name, times and ghosts on the public list after each solo race?</p>') +
    '<div><input aria-label="Public name" placeholder="Public name" maxlength="16"><button class="publish">Yes, share</button><button>No</button></div><p role="status"></p>';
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
