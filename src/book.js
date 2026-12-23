// The skill book: your slime's page (form, branch, hearts, power) and every stolen skill.
// Pick up to six skills for the action bar; the rest wait here until you want them.

import { SKILLS, SKILL_ORDER, BRANCHES, STAGE_HP, BAR_SIZE, stageName, ENEMIES } from './skills.js';
import { drawSlime, PALETTES, EVOLVED } from './creatureart.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SOURCE = Object.fromEntries(Object.entries(ENEMIES).filter(([, d]) => d.skill).map(([t, d]) => [d.skill, d.name]));

export class SkillBook {
  constructor(game, icons) {
    this.game = game; this.icons = icons; this.pick = null; this.slot = -1;
    this.el = $('#book');
    this.el.addEventListener('click', e => this.click(e));
  }
  get p() { return this.game.localPlayers[0]; }
  get open() { return !this.el.hidden; }
  show() { const p = this.p; this.pick = this.game.barOf(p)[p.sel] || p.skills[0]; this.slot = -1; this.el.hidden = false; this.render(); }
  hide() { this.el.hidden = true; }
  click(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const G = this.game, p = this.p, bar = G.barOf(p), act = t.dataset.act, k = t.dataset.k;
    this.note = '';
    if (act === 'close') { this.hide(); this.onClose?.(); return; }
    if (act === 'bar') { // a bar slot: swap the picked skill into it, or pick what is there
      const i = +t.dataset.i;
      if (this.pick && !bar.includes(this.pick)) { G.equip(p, this.pick, i); this.slot = -1; }
      else if (this.pick && bar.includes(this.pick) && bar[i] && bar[i] !== this.pick && this.slot >= 0) { G.equip(p, this.pick, i); this.slot = -1; }
      else { this.pick = bar[i] || this.pick; this.slot = i; }
    }
    if (act === 'skill') { this.pick = k; }
    if (act === 'equip') {
      if (bar.includes(this.pick)) { if (bar.length > 1) G.unequip(p, this.pick); else this.note = 'Keep at least one skill on your bar.'; }
      else if (!G.equip(p, this.pick, this.slot >= 0 ? this.slot : undefined)) this.note = 'Your bar is full. Tap a bar slot to swap this skill in.';
      this.slot = -1;
    }
    this.render();
  }
  render() {
    const G = this.game, p = this.p, bar = G.barOf(p), I = this.icons;
    // character page
    const cv = $('#bookFace'), g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    drawSlime(g, p.stage === 3 ? EVOLVED[p.slot] : PALETTES[p.slot], 24, 40, { t: G.t, stage: p.stage, parts: p.parts || G.partsFor(p), glow: p.stage === 3 ? 0.9 : 0.4, lookX: 0.4, lookY: 0.3 });
    const br = p.branch && BRANCHES[p.branch], eaten = Object.values(p.eaten || {}).reduce((a, b) => a + b, 0);
    const power = Math.round((1 + 0.35 * (p.stage - 1)) * 100);
    $('#bookWho').innerHTML = `<b>${esc(p.name)}</b><span>${esc(stageName(p))}</span>`;
    $('#bookStats').innerHTML = [
      ['Form', ['Slime', 'Evolved slime', 'Crystal slime'][p.stage - 1]],
      ['Hearts', `${Math.ceil(p.hp / 2)} / ${p.maxHp / 2}`],
      ['Skill power', power + '%'],
      ['Creatures eaten', eaten],
      ['Skills stolen', `${p.skills.length} / ${SKILL_ORDER.length}`]
    ].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    $('#bookPerk').innerHTML = br ? `<b>${esc(br.name)}</b>: ${esc(br.perk)}` : p.stage === 1 ? 'Evolve to unlock a branch. You become what you eat most.' : 'No branch: eat more of one creature.';
    // action bar
    let html = '';
    for (let i = 0; i < BAR_SIZE; i++) {
      const k = bar[i];
      html += `<button class="slot${k && k === this.pick ? ' sel' : ''}${i === this.slot ? ' aim' : ''}${k ? '' : ' empty'}" data-act="bar" data-i="${i}" aria-label="Bar slot ${i + 1}${k ? ': ' + SKILLS[k].name : ''}"><kbd>${i + 1}</kbd>${k ? `<img alt="" src="${I[k]}">` : ''}</button>`;
    }
    $('#bookBar').innerHTML = html;
    // every skill, stolen or not yet
    $('#bookGrid').innerHTML = SKILL_ORDER.map(k => {
      if (!p.skills.includes(k)) return `<div class="slot locked" title="Not stolen yet"><img alt="" src="${I.lock}"></div>`;
      return `<button class="slot${k === this.pick ? ' sel' : ''}${bar.includes(k) ? ' on' : ''}" data-act="skill" data-k="${k}" aria-label="${SKILLS[k].name}"><img alt="" src="${I[k]}">${p.lv[k] > 1 ? `<em>${p.lv[k]}</em>` : ''}</button>`;
    }).join('');
    // the picked skill
    const k = this.pick, S = SKILLS[k];
    if (S) {
      const lv = p.lv[k] || 1, on = bar.includes(k);
      $('#bookInfo').innerHTML = `<div class="ttl"><img alt="" src="${I[k]}"><div><b>${S.name}</b><small>Level ${lv} of 5 · ${S.cd} s cooldown${SOURCE[k] ? ' · from the ' + SOURCE[k] : ''}</small></div></div>
        <p>${S.desc}</p><div class="pips">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= lv ? 'on' : ''}"></i>`).join('')}<span>Eat more to level up</span></div>
        <button class="btn small" data-act="equip">${on ? 'Take off the bar' : this.slot >= 0 ? `Put in slot ${this.slot + 1}` : 'Put on the bar'}</button><p class="note">${this.note || ''}</p>`;
    }
  }
}
