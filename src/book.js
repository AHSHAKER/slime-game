// The skill book: your slime's page (form, branch, hearts, power) and every stolen skill.
// Pick three skills for the action bar (Q, E, R); the rest wait here until you want them.

import { FUSIONS, FUSION_ORDER, MAX_LV, SKILLS, SKILL_ORDER, BRANCHES, STAGE_HP, BAR_SIZE, stageName, ENEMIES, CORES, CORE_ORDER, CORE_SLOTS, WEAK_TO } from './skills.js';
import { drawSlime, PALETTES, EVOLVED } from './creatureart.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STRONG = {}; for (const [t, ks] of Object.entries(WEAK_TO)) for (const k of ks) (STRONG[k] = STRONG[k] || []).push(ENEMIES[t].name);
const HOLDS = new Set(['web', 'roots', 'frost', 'wings', 'phase', 'tail', 'blizzard', 'icelance', 'burnnet', 'rhino', 'thorns', 'shadow']);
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
    if (act === 'core') { this.pick = 'core:' + k; }
    if (act === 'fusion') { this.pick = p.skills.includes(k) ? k : 'fuse:' + k; }
    if (act === 'fuse') { const f = this.pick.slice(5); if (G.fuse(p, f)) { this.pick = f; this.note = G.barOf(p).includes(f) ? 'Fused and put on your bar.' : 'Fused. Tap a bar slot to swap it in.'; } }
    if (act === 'wear') { const c = this.pick.slice(5), on = (p.coreOn || []).includes(c); if (!G.wearCore(p, c, !on)) this.note = `You can wear ${CORE_SLOTS} cores. Take one off first.`; }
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
      ['Skills stolen', `${p.skills.filter(k => !FUSIONS[k]).length} / ${SKILL_ORDER.length}`], ['Fusions', `${p.skills.filter(k => FUSIONS[k]).length} / ${FUSION_ORDER.length}`]
    ].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    const passives = [];
    if (br) passives.push(`<li><b>${esc(br.name)}</b>${esc(br.perk)}</li>`);
    if (p.stage === 3) passives.push('<li><b>Crystal body</b>All skills 70% stronger than a newborn slime</li>');
    for (const c of p.coreOn || []) passives.push(`<li><img alt="" src="${this.icons['core_' + c]}"><b>${CORES[c].name}</b>${CORES[c].desc}</li>`);
    $('#bookPerk').innerHTML = `<h3>Passives</h3>${passives.length ? `<ul>${passives.join('')}</ul>` : `<p>${p.stage === 1 ? 'Evolve to unlock a branch: you become what you eat most.' : 'Beat a boss to get its core.'}</p>`}`;
    // action bar
    let html = '';
    for (let i = 0; i < BAR_SIZE; i++) {
      const k = bar[i];
      html += `<button class="slot${k && k === this.pick ? ' sel' : ''}${i === this.slot ? ' aim' : ''}${k ? '' : ' empty'}" data-act="bar" data-i="${i}" aria-label="Bar slot ${i + 1}${k ? ': ' + SKILLS[k].name : ''}"><kbd>${"QER"[i] || i + 1}</kbd>${k ? `<img alt="" src="${I[k]}">` : ''}</button>`;
    }
    $('#bookBar').innerHTML = html;
    // every skill, stolen or not yet
    $('#bookGrid').innerHTML = SKILL_ORDER.map(k => {
      if (!p.skills.includes(k)) return `<div class="slot locked" title="Not stolen yet"><img alt="" src="${I.lock}"></div>`;
      return `<button class="slot${k === this.pick ? ' sel' : ''}${bar.includes(k) ? ' on' : ''}" data-act="skill" data-k="${k}" aria-label="${SKILLS[k].name}"><img alt="" src="${I[k]}">${p.lv[k] > 1 ? `<em>${p.lv[k]}</em>` : ''}</button>`;
    }).join('');
    // boss cores
    const owned = p.cores || [], on = p.coreOn || [];
    $('#bookCores').innerHTML = CORE_ORDER.map(c => owned.includes(c)
      ? `<button class="slot${this.pick === 'core:' + c ? ' sel' : ''}${on.includes(c) ? ' on' : ''}" data-act="core" data-k="${c}" aria-label="${CORES[c].name}"><img alt="" src="${I['core_' + c]}"></button>`
      : `<div class="slot locked" title="Beat the ${ENEMIES[CORES[c].boss].name} to get it"><img alt="" src="${I.lock}"></div>`).join('') + `<span class="cnote">${on.length} of ${CORE_SLOTS} worn</span>`;
    // fusions: hidden until you own both parts
    $('#bookFusions').innerHTML = FUSION_ORDER.map(f => {
      const parts = FUSIONS[f], known = parts.every(k => p.skills.includes(k)), have = p.skills.includes(f);
      if (!known) return `<div class="slot locked fq" title="Steal the right two skills to find this fusion">???</div>`;
      return `<button class="slot${this.pick === f || this.pick === 'fuse:' + f ? ' sel' : ''}${have ? (bar.includes(f) ? ' on' : '') : G.canFuse(p, f) ? ' ready' : ' dim'}" data-act="fusion" data-k="${f}" aria-label="${SKILLS[f].name}"><img alt="" src="${I[f]}"></button>`;
    }).join('');
    if (String(this.pick).startsWith('fuse:')) {
      const f = this.pick.slice(5), S = SKILLS[f], [a, b] = FUSIONS[f], ok = G.canFuse(p, f);
      $('#bookInfo').innerHTML = `<div class="ttl"><img alt="" src="${I[f]}"><div><b>${S.name}</b><small><span class="role">Fusion</span> ${S.cd} s cooldown</small></div></div>
        <p>${S.desc}.</p><p class="combo">Needs ${SKILLS[a].name} (level ${p.lv[a] || 1} of ${MAX_LV}) and ${SKILLS[b].name} (level ${p.lv[b] || 1} of ${MAX_LV}). Both stay in your book.</p>
        <button class="btn small" data-act="fuse"${ok ? '' : ' disabled'}>${ok ? 'Fuse' : `Both need level ${MAX_LV}`}</button><p class="note">${this.note || ''}</p>`;
      return;
    }
    if (String(this.pick).startsWith('core:')) {
      const c = this.pick.slice(5), C = CORES[c], worn = on.includes(c);
      $('#bookInfo').innerHTML = `<div class="ttl"><img alt="" src="${I['core_' + c]}"><div><b>${C.name}</b><small>From the ${ENEMIES[C.boss].name} · ${worn ? 'worn' : 'not worn'}</small></div></div>
        <p>${C.desc}.</p><button class="btn small" data-act="wear">${worn ? 'Take it off' : 'Wear it'}</button><p class="note">${this.note || ''}</p>`;
      return;
    }
    // the picked skill
    const k = this.pick, S = SKILLS[k];
    if (S) {
      const lv = p.lv[k] || 1, on = bar.includes(k);
      $('#bookInfo').innerHTML = `<div class="ttl"><img alt="" src="${I[k]}"><div><b>${S.name}</b><small><span class="role">${S.role || 'Skill'}</span> ${FUSIONS[k] ? '' : `Level ${lv} of 5 · `}${S.cd} s cooldown${SOURCE[k] ? ' · from the ' + SOURCE[k] : ''}</small></div></div>
        <p>${S.desc}.</p>${HOLDS.has(k) ? '<p class="combo">Combo: enemies it holds or dizzies take 50% more damage from your next hits.</p>' : ''}${k === 'spore' ? '<p class="combo">Combo: poisoned enemies take 25% more damage from everything.</p>' : ''}${STRONG[k] ? `<p class="combo">Strong against: ${STRONG[k].join(', ')}.</p>` : ''}${FUSIONS[k] ? `<p class="combo">Fused from ${FUSIONS[k].map(x => SKILLS[x].name).join(' and ')}.</p>` : `<div class="pips">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= lv ? 'on' : ''}"></i>`).join('')}<span>Eat more to level up</span></div>`}
        <button class="btn small" data-act="equip">${on ? 'Take off the bar' : this.slot >= 0 ? `Put in slot ${this.slot + 1}` : 'Put on the bar'}</button><p class="note">${this.note || ''}</p>`;
    }
  }
}
