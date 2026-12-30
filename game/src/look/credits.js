// "Credits" in How to play, under the map's credits: models made by others that the detailed look shows
const MODELS = [{ title: 'F22 Raptor FREE', by: 'NLM', link: 'https://sketchfab.com/3d-models/f22-raptor-free-2a64abf0866a405c865466c7642ca689', as: 'Stealth fighter', changed: 'simplified, new colours, longer gear legs, no pictures, missiles or ladder' },
  { title: 'Boeing F/A-18E/F "Super Hornet"', by: 'andertan', link: 'https://sketchfab.com/3d-models/boeing-fa-18ef-super-hornet-f71e9fea01e24fea9b1b380161d21d38', as: 'Fighter jet', changed: 'simplified, rescaled, repainted and animated without source textures' },
  { title: 'Lockheed SR-71 "Blackbird"', by: 'KOG_THORNS (ioai25312)', link: 'https://sketchfab.com/3d-models/lockheed-sr-71-blackbird-e2400e6119f5414c89e075654a82d30a', as: 'SR-71 Blackbird', changed: 'simplified, rescaled, repainted and animated without source textures' },
  { title: 'Air France Boeing 747-400', by: 'zairiqzairiq', link: 'https://sketchfab.com/3d-models/air-france-boeing-747-400-58113c1d27984d90bd1f49cb1ff90db4', as: 'Jumbo jet', changed: 'simplified, rescaled, repainted and animated without source textures' },
  { title: 'Cessna172', by: 'KOG_THORNS (ioai25312)', link: 'https://sketchfab.com/3d-models/cessna172-d1b15841c29c43d0862667300bad55a4', as: 'Prop plane', changed: 'simplified, rescaled, repainted and animated without source textures' },
  { title: 'Extra 330sc - Aerobatic Aircraft', by: 'PODSHOOT', link: 'https://sketchfab.com/3d-models/extra-330sc-aerobatic-aircraft-bf7133064c934c3fa38834f22dbdbf96', as: 'Stunt plane', changed: 'simplified, rescaled, repainted and animated without source textures' },
  { title: 'EC 135', by: 'GRIP420', link: 'https://sketchfab.com/3d-models/ec-135-ec30f802c6ac43a8843948fbadb674d2', as: 'Helicopter', changed: 'simplified, rescaled, repainted and animated without source textures' }];
const LICENCE = 'https://creativecommons.org/licenses/by/4.0/';

export function showCredits() {
  const line = document.getElementById('credits'); if (!line || line.querySelector('details')) return;
  const box = document.createElement('details'), head = document.createElement('summary'), list = document.createElement('ul'), link = (text, href) => Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener' });
  box.style.marginTop = '8px'; head.textContent = 'Credits'; head.style.cursor = 'pointer'; list.style.cssText = 'margin:6px 0 0;padding-left:18px';
  for (const m of MODELS) { const li = document.createElement('li'); li.append(`${m.as}: `, link(m.title, m.link), ` on Sketchfab by ${m.by}, `, link('CC BY 4.0', LICENCE), ` (changed: ${m.changed})`); list.append(li); }
  box.append(head, list); line.append(box);
}
