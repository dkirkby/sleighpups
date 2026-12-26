const KEY = 'sleigh-pups-diary';
/** Keeps a note of every long stall, in this browser only, so that one on a phone can be looked into. `?debug` shows it on screen. */
export class Diary {
  private lines: string[] = []; private box?: HTMLElement;
  constructor(show: boolean) {
    try { this.lines = JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { /* start afresh */ }
    if (show) { this.box = document.createElement('pre'); this.box.id = 'diary'; document.body.append(this.box); this.draw(); }
  }
  note(text: string) {
    this.lines = [...this.lines, `${new Date().toTimeString().slice(0, 8)} ${text}`].slice(-24); this.draw();
    try { localStorage.setItem(KEY, JSON.stringify(this.lines)); } catch { /* private browsing */ }
  }
  private draw() { if (this.box) this.box.textContent = this.lines.slice(-9).join('\n'); }
}
