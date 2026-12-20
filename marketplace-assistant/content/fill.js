// Fills the Marketplace form on the page. Runs only when a person clicks Fill.
// It types into boxes, picks dropdown options and attaches photos.
// It never clicks Next, Publish or any button named in fb-selectors.js,
// and it reads nothing from the page except the form it is filling.
(function (root) {
  const WAIT_MS = 150; // fixed pause so dropdown menus can open; not random

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none') return false;
    return el.getClientRects().length > 0;
  }

  function nameOf(el) {
    return norm(el.getAttribute('aria-label') || el.innerText || el.textContent || '');
  }

  function isForbidden(el) {
    const FB = root.MA_FB;
    const btn = el.closest('button, [role="button"], input[type="submit"]') || el;
    return FB.forbiddenButtons.test(nameOf(btn)) || FB.forbiddenButtons.test(nameOf(el));
  }

  function safeClick(el) {
    if (isForbidden(el)) throw new Error('Refused to click "' + nameOf(el) + '"');
    el.scrollIntoView({ block: 'center' });
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach(t =>
      el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
    el.click();
  }

  const CONTROL = 'input:not([type=hidden]):not([type=file]), textarea, select, [role="combobox"], [contenteditable="true"], [role="textbox"], [aria-haspopup="listbox"]';

  // Finds the form control for a field by its visible label or aria attributes.
  function findControl(labels) {
    const wanted = labels.map(norm);
    const matches = t => wanted.includes(norm(t));

    // 1. aria-label on the control itself
    for (const el of document.querySelectorAll(CONTROL)) {
      if (visible(el) && matches(el.getAttribute('aria-label'))) return el;
    }
    // 2. aria-labelledby pointing at matching text
    for (const el of document.querySelectorAll('[aria-labelledby]')) {
      if (!el.matches(CONTROL) || !visible(el)) continue;
      const text = el.getAttribute('aria-labelledby').split(/\s+/)
        .map(id => { const n = document.getElementById(id); return n ? n.textContent : ''; }).join(' ');
      if (matches(text)) return el;
    }
    // 3. a <label> (or label-like wrapper) whose own text matches
    for (const t of document.querySelectorAll('label, span, div')) {
      if (t.children.length > 0 && t.tagName !== 'LABEL') continue;
      if (!matches(t.textContent)) continue;
      const lab = t.closest('label');
      if (lab) {
        const c = lab.control || lab.querySelector(CONTROL) || (lab.htmlFor && document.getElementById(lab.htmlFor));
        if (c && visible(c)) return c;
        if (lab.matches('[role="combobox"], [aria-haspopup]') && visible(lab)) return lab;
      }
      const combo = t.closest('[role="combobox"], [aria-haspopup="listbox"]');
      if (combo && visible(combo)) return combo;
    }
    return null;
  }

  function setText(el, value) {
    value = String(value);
    el.focus();
    if (el.isContentEditable || el.getAttribute('role') === 'textbox' && !('value' in el)) {
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, value);
    } else {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    el.blur();
  }

  function pickOption(options, value, aliases) {
    const v = norm(value);
    const target = aliases && Object.keys(aliases).find(k => norm(k) === v);
    const goal = target ? norm(aliases[target]) : v;
    const list = options.map(o => ({ el: o, t: norm(o.textContent) })).filter(o => o.t);
    return (list.find(o => o.t === goal) ||
      list.find(o => o.t.startsWith(goal)) ||
      list.filter(o => goal.includes(o.t)).sort((a, b) => b.t.length - a.t.length)[0] ||
      list.find(o => o.t.includes(goal)) || {}).el || null;
  }

  async function chooseFromDropdown(el, value, aliases) {
    if (el.tagName === 'SELECT') {
      const opt = pickOption(Array.from(el.options), value, aliases);
      if (!opt) return false;
      el.value = opt.value;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    safeClick(el);
    let options = [];
    for (let i = 0; i < 14 && !options.length; i++) {
      await sleep(WAIT_MS);
      options = Array.from(document.querySelectorAll('[role="option"], [role="menuitemradio"]')).filter(visible);
    }
    const opt = pickOption(options, value, aliases);
    if (!opt) {
      document.activeElement && document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return false;
    }
    safeClick(opt);
    await sleep(WAIT_MS);
    return true;
  }

  function findPhotoInput() {
    const spec = root.MA_FB.photoInput || {};
    const inputs = Array.from(document.querySelectorAll('input[type=file]'));
    const byLabel = inputs.find(i => (spec.labels || []).map(norm).includes(norm(i.getAttribute('aria-label'))));
    return byLabel || inputs.find(i => (i.getAttribute('accept') || '').includes(spec.acceptContains || 'image')) || null;
  }

  function attachPhotos(photos) {
    if (!photos || !photos.length) return { attached: 0, note: 'No photos to attach' };
    const input = findPhotoInput();
    if (!input) return { attached: 0, note: 'Photo upload box not found. Add photos by hand.' };
    const dt = new DataTransfer();
    photos.forEach(p => {
      const bin = atob(p.b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      dt.items.add(new File([bytes], p.name, { type: p.type }));
    });
    if (!input.multiple && photos.length > 1) {
      input.files = (() => { const one = new DataTransfer(); one.items.add(dt.files[0]); return one.files; })();
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return { attached: 1, note: 'Upload box takes one photo at a time. Add the rest by hand.' };
    }
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { attached: photos.length };
  }

  function showPanel(report, label) {
    const old = document.getElementById('ma-fill-panel');
    if (old) old.remove();
    const host = document.createElement('div');
    host.id = 'ma-fill-panel';
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;';
    const sh = host.attachShadow({ mode: 'open' });
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const manual = report.manual.map(m => '<li>' + esc(m.field) + ': ' + esc(m.reason) + '</li>').join('');
    sh.innerHTML =
      '<style>div{font:13px/1.45 system-ui,sans-serif;background:#fff;color:#16181d;border:1px solid #d1d5db;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:14px 16px;width:300px}' +
      'b{display:block;font-size:14px;margin-bottom:4px}ul{margin:6px 0 8px;padding-left:18px}p{margin:6px 0}.r{color:#b45309}' +
      '.k{background:#111827;color:#fff;border-radius:6px;padding:8px 10px;margin-top:8px;font-weight:600}button{float:right;border:0;background:none;font-size:16px;cursor:pointer;color:#6b7280}</style>' +
      '<div><button title="Close">×</button><b>Filled: ' + esc(label) + '</b>' +
      '<p>' + report.filled.length + ' fields filled. Photos attached: ' + report.photos.attached + '.</p>' +
      (manual ? '<p class="r">Do these by hand:</p><ul class="r">' + manual + '</ul>' : '') +
      '<div class="k">Check every field and photo, then click Next and Publish yourself.</div></div>';
    sh.querySelector('button').onclick = () => host.remove();
    document.body.appendChild(host);
  }

  root.MA_fill = async function (payload) {
    const FB = root.MA_FB;
    if (!FB) return { ok: false, error: 'Selector file did not load.' };
    if (!FB.verified || !FB.fields.length) {
      return { ok: false, error: 'The Facebook field map is not set up yet. See the README section "Connecting to Facebook\'s form".' };
    }
    const report = { ok: true, filled: [], manual: [], photos: { attached: 0 } };
    for (const spec of FB.fields) {
      const value = spec.fixed !== undefined ? spec.fixed : payload.values[spec.key];
      const name = spec.labels[0];
      if (value === undefined || value === null || String(value).trim() === '') {
        if (!spec.optional) report.manual.push({ field: name, reason: 'no value in inventory' });
        continue;
      }
      const el = findControl(spec.labels);
      if (!el) { report.manual.push({ field: name, reason: 'field not found on the page' }); continue; }
      try {
        if (spec.type === 'select') {
          const ok = await chooseFromDropdown(el, value, spec.aliases);
          if (ok) report.filled.push(name); else report.manual.push({ field: name, reason: 'no option matching "' + value + '"' });
        } else {
          setText(el, value);
          report.filled.push(name);
        }
      } catch (e) {
        report.manual.push({ field: name, reason: e.message });
      }
      await sleep(WAIT_MS);
    }
    report.photos = attachPhotos(payload.photos);
    if (payload.photoFailures) {
      report.manual.push({ field: 'Photos', reason: payload.photoFailures + ' photo(s) could not be downloaded' });
    }
    if (report.photos.note && report.photos.attached === 0 && payload.photos && payload.photos.length) {
      report.manual.push({ field: 'Photos', reason: report.photos.note });
    }
    showPanel(report, payload.label || '');
    return report;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
