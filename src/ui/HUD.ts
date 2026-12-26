import { TRACK } from '../config';
import type { SledPhysics } from '../physics/SledPhysics';
import { clamp } from '../utils';

const pad = (n: number, l = 2) => String(n).padStart(l, '0');
export function fmtTime(t: number) { const cs = Math.floor(t * 100); return `${pad(Math.floor(cs / 6000))}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`; }

const HOUSE = '<svg viewBox="0 0 48 40"><path fill="currentColor" d="M24 3 3 20h5v17h12V26h8v11h12V20h5L36 12.600V5h-5v3.600z"/><path fill="#1b3457" d="M12 23h6v6h-6zM30 23h6v6h-6z"/></svg>';
const PEAK = '<svg viewBox="0 0 56 40"><path fill="currentColor" d="M2 37 20 7l10 16 6-9 18 23z"/><path fill="#1b3457" d="m20 13-5 8.500 3-1.500 2.500 3 2.500-3 3 1.500zM36 19l-3 4.500 3-.8 2.500 1.600z"/></svg>';
const SLED = '<svg viewBox="0 0 64 44"><g fill="currentColor"><path d="M4 29h46c5 0 7-3 7-7h-3c0 2-1.500 3.500-4 3.500H4z"/><path d="M3 38h50c5 0 8-3 8-8h-2.800c0 3.200-2 5.200-5.200 5.200H3z"/><path d="M12 30h3v7h-3zM40 30h3v7h-3z"/><circle cx="13" cy="19" r="6"/><circle cx="17" cy="10.500" r="4.600"/><path d="M18 8.500h7v4h-7z"/><circle cx="28" cy="19" r="6"/><circle cx="32" cy="9.500" r="4.600"/><path d="M33 7.500h7v4h-7z"/><circle cx="43" cy="19.500" r="6"/><circle cx="47" cy="11" r="4.600"/><path d="M48 9h7v4h-7z"/></g></svg>';

/** A sitting dog seen from the front, origin at its seat so it can tilt. */
const pup = (coat: string, ear: string, collar: string, face: string, poodle: boolean) => `
  <g stroke="#fff" stroke-width="2.200" stroke-linejoin="round" fill="${coat}">
    <path d="M-13 0c-2-9 1-17 5-23h16c4 6 7 14 5 23z"/>
    <path d="M-6 0v-10M6 0v-10" fill="none" stroke="${face}" stroke-width="1.500" opacity=".6"/>
    <path d="M-8-23h16l1.500-4.500h-19z" fill="${collar}"/>
    ${poodle ? '<path d="M-10-37c-1-6 2-11 6-11 2-3 7-3 9 0 4 0 7 5 5 11-1 7-4 11-10 11s-9-4-10-11z"/>' : '<path d="M-11-37c0-7 5-11 11-11s11 4 11 11-5 11.500-11 11.500S-11-30-11-37z"/>'}
    <path d="M-9-44c-5 0-8 5-7.500 11 .3 4 2 6 4 6 3 0 4-6 5-11z" fill="${ear}"/><path d="M9-44c5 0 8 5 7.500 11-.3 4-2 6-4 6-3 0-4-6-5-11z" fill="${ear}"/>
  </g>
  <g fill="${face}"><circle cx="-4" cy="-38" r="1.600"/><circle cx="4" cy="-38" r="1.600"/><ellipse cx="0" cy="-33" rx="2.500" ry="1.900"/></g>
  <path d="M-3.500-29.500q3.500 3 7 0" fill="none" stroke="${face}" stroke-width="1.300" stroke-linecap="round"/>`;

export class HUD {
  private $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
  private toastT = 0;
  onStart = () => {};
  onRestart = () => {};
  onPause = () => {};
  onMute = () => false;

  constructor(private touch: boolean, best: number | null) {
    document.body.classList.toggle('touch', touch);
    this.$('hud').innerHTML = `
      <div class="speed"><svg viewBox="0 0 200 112" aria-hidden="true">
          <defs><linearGradient id="sg"><stop offset="0" stop-color="#4db5e8"/><stop offset=".4" stop-color="#8fd6a0"/><stop offset=".68" stop-color="#ffc24d"/><stop offset="1" stop-color="#ff5a36"/></linearGradient></defs>
          <path d="M16 104a84 84 0 0 1 168 0" fill="none" stroke="#fff" stroke-width="21"/>
          <path d="M16 104a84 84 0 0 1 168 0" fill="none" stroke="#1d3558" stroke-width="16"/>
          <path id="arc" d="M16 104a84 84 0 0 1 168 0" fill="none" stroke="url(#sg)" stroke-width="16" pathLength="100" stroke-dasharray="0 200"/>
        </svg><b id="mph">0</b><span>MPH</span>
        <div class="stab"><label>STABILITY</label><i><u id="stab"></u></i></div></div>
      <div class="progress"><div class="line">${PEAK}<div class="bar"><u id="done"></u><em id="mark">${SLED}</em></div>${HOUSE}</div>
        <p><span id="dist"></span> TO VILLAGE <s>•</s> LIGHTS: <span id="lights">0</span> / ${TRACK.arches}</p></div>
      <div class="lean"><svg viewBox="-75 -56 150 82" aria-hidden="true">
          <path id="arrow" d="M0-50" fill="none"/>
          <g id="p0"></g><g id="p1"></g><g id="p2"></g>
          <rect x="-70" y="8" width="140" height="8" rx="4" fill="#1d3558" stroke="#fff" stroke-width="2"/>
          <rect id="fillbar" y="10" height="4" fill="#ffb84d"/>
          <circle id="dot" cy="12" r="8.500" fill="#fff" stroke="#1d3558" stroke-width="2"/></svg>
        <p class="keys"><kbd>A</kbd> LEAN LEFT <s>•</s> <kbd>D</kbd> LEAN RIGHT</p></div>
      <div class="status"><p>TIME: <span id="time">00:00.00</span></p>
        <p id="boostline">BOOST: <span id="boost">0%</span> <kbd>SPACE</kbd></p><i><u id="boostbar"></u></i></div>
      <button id="boostbtn" type="button" aria-label="Boost"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="35"/><circle id="boostring" cx="40" cy="40" r="35" pathLength="100"/></svg><span>WOOF!</span></button>
      <div id="toast" role="status"></div>`;
    this.$('title').innerHTML = `<div class="card"><h1><span>Sleigh</span> <span>Pups</span></h1>
        <p class="tag">Bear, Daisy and LuLu are going to the village.</p>
        <button type="button" id="go">Start the ride</button>
        <p class="how">${touch ? 'Drag left or right to steer, or hold one side of the screen. Tap WOOF! when it glows to boost.' : '<kbd>A</kbd> <kbd>D</kbd> or <kbd>←</kbd> <kbd>→</kbd> lean &nbsp; <kbd>SPACE</kbd> boost &nbsp; <kbd>C</kbd> camera &nbsp; <kbd>P</kbd> pause &nbsp; <kbd>R</kbd> restart &nbsp; <kbd>M</kbd> mute'}</p>
        <p class="best" id="best"></p></div>
        <p class="credit">Owl calls, edited: <a href="https://xeno-canto.org/450919" target="_blank" rel="noopener">M. &amp; K. LaTour</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>), <a href="https://xeno-canto.org/156403" target="_blank" rel="noopener">Bushman</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>)<br>"Imperial AT-AT Walker - Star Wars" (<a href="https://skfb.ly/6S86y" target="_blank" rel="noopener">https://skfb.ly/6S86y</a>) by Quiznos323 is licensed under CC Attribution-NonCommercial-ShareAlike (<a href="http://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">http://creativecommons.org/licenses/by-nc-sa/4.0/</a>).</p>`;
    this.$('ready').innerHTML = `<button type="button" id="set-off">Start the ride</button>${touch ? '' : '<p class="how"><kbd>SPACE</kbd> or <kbd>ENTER</kbd></p>'}`;
    this.$('paused').innerHTML = `<div class="card"><h2>Paused</h2><button type="button" id="resume">Resume</button><button type="button" id="anew">Restart</button>
        ${touch ? '' : '<p class="how"><kbd>P</kbd> resume &nbsp; <kbd>R</kbd> restart</p>'}</div>`;
    this.setBest(best);
    for (const id of ['go', 'set-off']) this.$(id).addEventListener('click', () => this.onStart());
    for (const id of ['resume', 'pause']) this.$(id).addEventListener('click', () => { this.onPause(); this.$(id).blur(); });
    this.$('anew').addEventListener('click', () => this.onRestart());
    const mute = this.$<HTMLButtonElement>('mute');
    mute.addEventListener('click', () => { this.setMuted(this.onMute()); mute.blur(); });
  }
  /** Show the pups front to back in this ride's seating order. */
  setOrder(order: number[]) {
    const art = [pup('#dfa865', '#b97b3c', '#d63333', '#3b2110', false), pup('#30343d', '#1d2026', '#f2b533', '#dfe7f5', true), pup('#30343d', '#1d2026', '#2a9d8f', '#dfe7f5', true)];
    order.forEach((dog, seat) => { this.$(`p${seat}`).innerHTML = art[dog]; });
  }
  setBest(b: number | null) { this.$('best').textContent = b ? `Best time ${fmtTime(b)}` : ''; }
  setMuted(m: boolean) { const e = this.$('mute'); e.textContent = m ? 'Muted. Turn sound on' : 'Mute'; e.classList.toggle('muted', m); }
  /** While the graphics are away, say so and hold the button that would carry on. */
  waiting(on: boolean) { document.body.classList.toggle('waiting', on); (this.$('resume') as HTMLButtonElement).disabled = on; this.$('paused').querySelector('h2')!.textContent = on ? 'One moment…' : 'Paused'; }
  pause(on: boolean) { document.body.classList.toggle('paused', on); if (on) this.$('resume').focus({ preventScroll: true }); }
  show(state: 'title' | 'ready' | 'playing' | 'finished') { document.body.dataset.state = state; }

  toast(text: string, cls = '') { const t = this.$('toast'); t.textContent = text; t.className = `on ${cls}`; this.toastT = 1.3; }

  update(p: SledPhysics, dt: number) {
    const mph = p.v * 2.237;
    this.$('mph').textContent = String(Math.round(mph));
    this.$('arc').setAttribute('stroke-dasharray', `${clamp((mph / 65) * 100, 0, 100)} 200`);
    const st = this.$('stab'); st.style.width = `${p.stability}%`; st.className = p.stability < 30 ? 'bad' : p.stability < 60 ? 'mid' : '';
    const f = clamp(p.progress / TRACK.length, 0, 1);
    this.$('done').style.width = this.$('mark').style.left = `${f * 100}%`;
    this.$('dist').textContent = `${Math.max(0, Math.round(TRACK.length - p.progress))}m`;
    this.$('lights').textContent = String(p.lights);
    this.$('time').textContent = fmtTime(p.time);
    const b = Math.round(p.boost), ready = p.boost >= 100;
    this.$('boost').textContent = p.boostT > 0 ? 'GO!' : ready ? 'READY' : `${b}%`;
    this.$('boostbar').style.width = `${p.boostT > 0 ? (p.boostT / 2.6) * 100 : b}%`;
    this.$('boostring').setAttribute('stroke-dasharray', `${b} 200`);
    document.body.classList.toggle('ready', ready);
    this.$('dot').setAttribute('cx', String(p.lean * 60));
    const fb = this.$('fillbar'); fb.setAttribute('x', String(Math.min(0, p.lean * 60))); fb.setAttribute('width', String(Math.abs(p.lean * 60)));
    [-42, 0, 42].forEach((x, i) => this.$(`p${i}`).setAttribute('transform', `translate(${x + p.lean * 4} 0) rotate(${p.lean * (15 + i * 4)})`));
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.$('toast').className = '';
  }

  finish(p: SledPhysics, best: boolean) {
    const all = p.lights === TRACK.arches;
    this.$('finished').innerHTML = `<div class="card"><h2>${all ? 'Every light lit!' : best ? 'New best time!' : 'Home for Christmas'}</h2>
      <p class="big">${fmtTime(p.time)}</p>${p.detour ? `
      <p class="way">by way of ${p.detour.name}</p>` : ''}
      <dl><div><dt>Lights</dt><dd>${p.lights} / ${TRACK.arches}</dd></div><div><dt>Top speed</dt><dd>${Math.round(p.topSpeed * 2.237)} MPH</dd></div><div><dt>Biggest air</dt><dd>${p.bigAir.toFixed(1)} s</dd></div></dl>
      <button type="button" id="again">Ride again</button>${this.touch ? '' : '<p class="how"><kbd>R</kbd> or <kbd>ENTER</kbd></p>'}</div>`;
    this.$('again').addEventListener('click', () => this.onRestart());
  }
}
