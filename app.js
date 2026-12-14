/* روج — مركز النشر
   تكتب البوست مرة، تعلّم على الجروبات والصفحات، وتدوس «انزل».
   الحفظ محلي على الجهاز (localStorage) + مزامنة سحابية اختيارية لو سجّلت دخول. */
(function () {
  'use strict';

  var FB = { k: 'AIzaSyCWFxI-jWaO6XjdHCC8AAb780wjeWThg8U', p: 'itqan-ifrs' };
  var GID = '270743202291-s9aovkdugp269eb92dg2fdu6j9pg4rki.apps.googleusercontent.com';
  var POSTS = 'rwj_posts', TGTS = 'rwj_targets';
  var LS_T = 'rwj-targets-v1', LS_Q = 'rwj-queue-v1', LS_S = 'rwj-sel-v1';

  var PLATFORMS = {
    facebook: { label: 'فيسبوك', limit: 63206, cls: 'fb' },
    facebook_group: { label: 'جروبات فيسبوك', limit: 63206, cls: 'fb' },
    linkedin: { label: 'لينكدإن', limit: 3000, cls: 'li' },
    x: { label: 'إكس', limit: 280, cls: 'x' },
    instagram: { label: 'انستجرام', limit: 2200, cls: 'ig' },
    tiktok: { label: 'تيك توك', limit: 2200, cls: 'tt' },
    youtube: { label: 'يوتيوب', limit: 5000, cls: 'yt' }
  };
  var ORDER = ['facebook', 'facebook_group', 'linkedin', 'x', 'instagram', 'tiktok', 'youtube'];

  var DEFAULTS = [
    { id: 'fb-profile', plat: 'facebook', name: 'بروفايلي — Elsayed Ibrahim', link: '', live: true },
    { id: 'fb-nour', plat: 'facebook', name: 'نور الله', link: '', live: true },
    { id: 'fb-hawadeet', plat: 'facebook', name: 'حواديت آخر الليل', link: '', live: true },
    { id: 'fb-hatstaghreb', plat: 'facebook', name: 'هتستغرب', link: 'https://www.facebook.com/profile.php?id=61596809290956', live: true },
    { id: 'fb-jawib', plat: 'facebook', name: 'جاوب لو تقدر', link: 'https://www.facebook.com/profile.php?id=61596678736730', live: true },
    { id: 'li-main', plat: 'linkedin', name: 'لينكدإن — Elsayed Ibrahim', link: '', live: true },
    { id: 'x-main', plat: 'x', name: 'إكس — Elsayed22764905', link: 'https://x.com/Elsayed22764905', live: true },
    { id: 'ig-main', plat: 'instagram', name: 'حساب انستجرام', link: '', live: false },
    { id: 'tt-main', plat: 'tiktok', name: 'حساب تيك توك', link: '', live: false },
    { id: 'yt-nour', plat: 'youtube', name: 'قناة نور الله', link: '', live: true },
    { id: 'yt-hatstaghreb', plat: 'youtube', name: 'هتستغرب', link: '', live: true },
    { id: 'yt-zakirat', plat: 'youtube', name: 'ذاكرة الحضارات', link: '', live: false }
  ];


  var state = {
    user: null, db: null, auth: null, cloudTried: false, cloudOk: false,
    targets: [], sel: {}, queue: [], media: '', mediaType: '', previewTab: 'facebook'
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.hidden = true; }, 2800);
  }
  function arDate(ms) {
    try {
      return new Date(ms).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return new Date(ms).toISOString(); }
  }
  function uid(prefix) {
    return (prefix || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ---------- approval fingerprint + send receipts ---------- */
  function fnv(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function contentHash(post) {
    var t = post.text || '';
    var m = post.media ? (post.media.length + ':' + post.media.slice(-48)) : '';
    var ids = (post.targets || []).map(function (x) { return x.id; }).sort().join(',');
    return fnv(t + '|' + m + '|' + ids);
  }
  function isStale(post) {
    return !!(post.approval && post.approval.hash && post.approval.hash !== contentHash(post));
  }
  function stampApproval(post) {
    var h = contentHash(post);
    post.approval = { hash: h, ts: Date.now(), by: (state.user && state.user.email) || 'local' };
    (post.targets || []).forEach(function (t, i) {
      if (!t.receipt || t.receipt.hash !== h) {
        t.receipt = { key: h.slice(0, 6) + '-' + (i + 1) + '-' + String(t.id).slice(-4), hash: h, sentAt: t.sentAt || null };
      }
    });
    return post.approval;
  }
  function receiptsOf(post) {
    return (post.targets || []).map(function (t) {
      return {
        target: t.name, plat: t.plat, link: t.link || '',
        receipt: (t.receipt && t.receipt.key) || '', hash: (t.receipt && t.receipt.hash) || '',
        status: t.status || 'pending', sentAt: t.sentAt || null
      };
    });
  }

  /* ---------- storage ---------- */
  function readLS(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('ls write failed', e); }
  }

  function loadTargets() {
    var t = readLS(LS_T, null);
    state.targets = (Array.isArray(t) && t.length) ? t : DEFAULTS.slice();
    var s = readLS(LS_S, null);
    state.sel = (s && typeof s === 'object') ? s : {};
  }
  function saveTargets() { writeLS(LS_T, state.targets); }
  function saveSel() { writeLS(LS_S, state.sel); }
  function saveQueue() { writeLS(LS_Q, state.queue); }
  function loadQueue() { state.queue = readLS(LS_Q, []) || []; }

  function subOf(t) {
    if (t.link) return t.link;
    return t.plat === 'facebook_group' ? 'ضيف لينك الجروب عشان النشر يشتغل' : 'الصفحة معروفة لإنستنكت';
  }

  function findTarget(id) {
    for (var i = 0; i < state.targets.length; i++) if (state.targets[i].id === id) return state.targets[i];
    return null;
  }

  /* ---------- optional cloud sync ---------- */
  function initFirebase() {
    if (typeof firebase === 'undefined') return;
    try {
      firebase.initializeApp({
        apiKey: FB.k,
        authDomain: FB.p + '.firebaseapp.com',
        projectId: FB.p,
        storageBucket: FB.p + '.appspot.com'
      });
      state.auth = firebase.auth();
      state.db = firebase.firestore();
      state.auth.onAuthStateChanged(function (u) {
        state.user = u || null;
        renderAuth();
        if (u) { state.cloudOk = true; pullCloud(); } else setFoot();
      });
      initGsi();
    } catch (e) { console.warn('firebase init failed', e); }
  }

  function cloudFail(e) {
    if (state.cloudOk) {
      state.cloudOk = false;
      setFoot();
      toast('المزامنة السحابية مش متاحة — كل حاجة بتتحفظ على جهازك');
    }
    console.warn('cloud', e && (e.code || e.message));
  }

  function setFoot() {
    var el = $('foot-sync');
    if (!el) return;
    if (state.user && state.cloudOk) el.textContent = 'متزامن مع السحابة · ' + (state.user.email || '');
    else if (state.user) el.textContent = 'الحفظ على جهازك (السحابة مش متاحة)';
    else el.textContent = 'الطلبات والأهداف محفوظة على جهازك';
  }

  function renderAuth() {
    var area = $('auth-area');
    if (!area) return;
    if (state.user) {
      area.innerHTML = '<span class="who">' + esc(state.user.email || 'داخل') + '</span>' +
        '<button class="btn ghost sm" id="btn-logout" type="button">خروج</button>';
      var b = $('btn-logout');
      if (b) b.onclick = function () { state.auth.signOut(); };
    } else {
      area.innerHTML = '<button class="btn ghost sm" id="btn-cloud" type="button">ربط السحابة</button>';
      var c = $('btn-cloud');
      if (c) c.onclick = signIn;
    }
    setFoot();
  }

  function gsiReady() { return !!(window.google && google.accounts && google.accounts.id); }

  function initGsi() {
    if (!gsiReady()) { setTimeout(initGsi, 800); return; }
    try {
      google.accounts.id.initialize({
        client_id: GID,
        callback: onGsiCredential,
        ux_mode: 'popup',
        auto_select: false
      });
      state.gsi = true;
    } catch (e) { console.warn('gsi init', e); }
  }

  function onGsiCredential(resp) {
    if (!resp || !resp.credential) { toast('الدخول ما كمّلش — جرب تاني'); return; }
    var cred = firebase.auth.GoogleAuthProvider.credential(resp.credential);
    state.auth.signInWithCredential(cred).then(function () {
      state.cloudOk = true; pullCloud(); toast('اتربطت — المزامنة شغالة');
    }).catch(function (e) {
      console.warn('credential signin', e);
      toast('الدخول ما كمّلش: ' + ((e && (e.code || e.message)) || 'خطأ'));
    });
  }

  function signIn() {
    if (!state.auth) { toast('السحابة مش متاحة هنا — الحفظ على جهازك شغال'); return; }
    var card = $('cloud-card');
    if (card) card.hidden = false;
    if (!gsiReady()) {
      initGsi();
      setTimeout(function () { if (!gsiReady()) toast('جوجل مش اتحمّل — جرب تحدّث الصفحة'); }, 1500);
      return;
    }
    var box = $('gsi-btn');
    if (box && !box.getAttribute('data-done')) {
      google.accounts.id.renderButton(box, {
        theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ar', width: 260
      });
      box.setAttribute('data-done', '1');
    }
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function pullCloud() {
    if (!state.db || !state.user) return;
    state.db.collection(POSTS).limit(100).get().then(function (snap) {
      state.cloudOk = true;
      var byId = {};
      state.queue.forEach(function (p) { byId[p.id] = p; });
      snap.forEach(function (d) {
        var v = d.data() || {};
        v.id = d.id;
        if (!byId[v.id]) byId[v.id] = v;
      });
      state.queue = Object.keys(byId).map(function (k) { return byId[k]; })
        .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }).slice(0, 100);
      saveQueue(); renderQueue(); setFoot();
    }).catch(cloudFail);

    state.db.collection(TGTS).get().then(function (snap) {
      var have = {};
      state.targets.forEach(function (t) { have[t.id] = true; });
      var added = 0;
      snap.forEach(function (d) {
        var v = d.data() || {};
        v.id = d.id;
        if (!have[v.id] && v.name) { state.targets.push(v); added++; }
      });
      if (added) { saveTargets(); renderTargets(); renderTargetList(); }
    }).catch(cloudFail);
  }

  function mirrorPost(post) {
    if (!state.db || !state.user) return;
    var doc = {
      uid: state.user.uid, by: state.user.email || '', ts: post.ts, text: post.text,
      link: post.link || '', mediaType: post.mediaType || '',
      media: (post.media && post.media.length < 700000) ? post.media : '',
      targets: post.targets, status: post.status, approval: post.approval || null
    };
    state.db.collection(POSTS).doc(post.id).set(doc)
      .then(function () { state.cloudOk = true; setFoot(); }).catch(cloudFail);
  }
  function mirrorPatch(post) {
    if (!state.db || !state.user) return;
    state.db.collection(POSTS).doc(post.id).update({ targets: post.targets, status: post.status, approval: post.approval || null })
      .catch(cloudFail);
  }
  function mirrorDelete(id) {
    if (!state.db || !state.user) return;
    state.db.collection(POSTS).doc(id).delete().catch(cloudFail);
  }
  function mirrorTarget(t) {
    if (!state.db || !state.user) return;
    state.db.collection(TGTS).doc(t.id).set({ name: t.name, plat: t.plat, link: t.link || '', live: !!t.live, uid: state.user.uid })
      .catch(cloudFail);
  }
  function mirrorTargetDelete(id) {
    if (!state.db || !state.user) return;
    state.db.collection(TGTS).doc(id).delete().catch(cloudFail);
  }

  /* ---------- targets (composer) ---------- */
  function selectedIds() {
    return Object.keys(state.sel).filter(function (k) { return state.sel[k] && findTarget(k); });
  }

  function renderTargets() {
    var box = $('targets');
    var html = '';
    ORDER.forEach(function (pl) {
      var list = state.targets.filter(function (t) { return t.plat === pl; });
      if (!list.length) return;
      html += '<div class="tgroup">' + esc(PLATFORMS[pl].label) + '</div>';
      list.forEach(function (t) {
        var on = !!state.sel[t.id];
        html += '<label class="titem' + (on ? ' on' : '') + '" data-id="' + esc(t.id) + '">' +
          '<input type="checkbox"' + (on ? ' checked' : '') + '>' +
          '<span class="dot' + (t.live ? ' live' : '') + '"></span>' +
          '<span class="tx"><span class="tname">' + esc(t.name) + '</span>' +
          '<span class="tsub">' + esc(subOf(t)) + '</span></span>' +
          '</label>';
      });
    });
    box.innerHTML = html;
    $('targets-empty').hidden = !!state.targets.length;
    Array.prototype.forEach.call(box.querySelectorAll('.titem'), function (el) {
      var cb = el.querySelector('input');
      cb.addEventListener('change', function () {
        var id = el.getAttribute('data-id');
        if (cb.checked) { state.sel[id] = true; el.classList.add('on'); }
        else { delete state.sel[id]; el.classList.remove('on'); }
        saveSel(); updateCounts(); renderPreview();
      });
    });
    updateCounts();
  }

  function renderTargetList() {
    var box = $('target-list');
    if (!state.targets.length) {
      box.innerHTML = '<div class="empty">مفيش أهداف — ضيف أول جروب بالاسم واللينك.</div>';
      return;
    }
    var html = '';
    ORDER.forEach(function (pl) {
      var list = state.targets.filter(function (t) { return t.plat === pl; });
      if (!list.length) return;
      list.forEach(function (t) {
        html += '<div class="trow" data-id="' + esc(t.id) + '">' +
          '<span class="plat">' + esc(PLATFORMS[pl].label) + '</span>' +
          '<span class="tx"><span class="tname">' + esc(t.name) + '</span>' +
          '<span class="tsub">' + esc(subOf(t)) + '</span></span>' +
          '<button class="btn ghost xs" data-act="del" type="button">حذف</button>' +
          '</div>';
      });
    });
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('.trow'), function (row) {
      var id = row.getAttribute('data-id');
      row.querySelector('[data-act=del]').onclick = function () {
        if (!confirm('تحذف الهدف ده من القائمة؟')) return;
        state.targets = state.targets.filter(function (t) { return t.id !== id; });
        delete state.sel[id];
        saveTargets(); saveSel(); mirrorTargetDelete(id);
        renderTargets(); renderTargetList(); renderPreview();
        toast('اتحذف');
      };
    });
  }

  function addTarget() {
    var name = $('new-name').value.trim();
    var link = $('new-link').value.trim();
    var plat = $('new-plat').value;
    if (!name) { toast('اكتب اسم الهدف'); return; }
    if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
    var t = { id: uid('t'), plat: plat, name: name, link: link, live: true };
    state.targets.push(t);
    state.sel[t.id] = true;
    saveTargets(); saveSel(); mirrorTarget(t);
    $('new-name').value = ''; $('new-link').value = '';
    $('add-target').hidden = true;
    renderTargets(); renderTargetList(); renderPreview();
    toast('الهدف اتضاف واتعلّم');
  }

  /* ---------- preview ---------- */
  function selectedPlatforms() {
    var set = {};
    selectedIds().forEach(function (id) {
      var t = findTarget(id);
      if (t) set[t.plat] = true;
    });
    return set;
  }

  function renderPreviewTabs() {
    var keys = Object.keys(selectedPlatforms());
    if (!keys.length) keys = ['facebook'];
    if (keys.indexOf(state.previewTab) < 0) state.previewTab = keys[0];
    $('preview-tabs').innerHTML = keys.map(function (k) {
      return '<button class="tab' + (k === state.previewTab ? ' on' : '') + '" data-tab="' + k + '" type="button">' +
        esc(PLATFORMS[k].label) + '</button>';
    }).join('');
    Array.prototype.forEach.call($('preview-tabs').querySelectorAll('.tab'), function (b) {
      b.onclick = function () { state.previewTab = b.getAttribute('data-tab'); renderPreviewTabs(); renderPreview(); };
    });
  }

  function previewAccount(plat) {
    var id = selectedIds().filter(function (t) {
      var x = findTarget(t);
      return x && x.plat === plat;
    })[0];
    var t = id ? findTarget(id) : null;
    return t || { name: PLATFORMS[plat].label };
  }

  function renderPreview() {
    renderPreviewTabs();
    var plat = state.previewTab;
    var meta = PLATFORMS[plat] || PLATFORMS.facebook;
    var acc = previewAccount(plat);
    var text = $('post-text').value || '';
    var link = $('post-link').value || '';
    var media = state.media || $('post-media-url').value || '';
    var isImg = state.mediaType === 'image' || (media && !/\.(mp4|mov|webm)(\?|$)/i.test(media));
    var sub = plat === 'facebook_group' ? 'جروب · الآن' : (plat === 'x' ? 'الآن' : 'الآن · عام');

    var body = '<div class="pv ' + meta.cls + '">' +
      '<div class="pv-head"><div class="pv-ava">' + esc((acc.name || 'ر').slice(0, 1)) + '</div>' +
      '<div><div class="pv-name">' + esc(acc.name) + '</div><div class="pv-sub">' + esc(sub) + '</div></div></div>' +
      '<div class="pv-text">' + esc(text || 'نص البوست هيظهر هنا') + '</div>' +
      (media ? '<div class="pv-media">' + (isImg ? '<img src="' + esc(media) + '" alt="">' : 'فيديو') + '</div>' : '') +
      (link ? '<div class="pv-link">' + esc(link) + '</div>' : '') +
      '<div class="pv-foot"><span>أعجبني</span><span>تعليق</span><span>مشاركة</span></div>' +
      '</div>';

    var note = '';
    if (plat === 'x' && text.length > 280) note = 'النص أطول من 280 حرف — إكس هيقصه.';
    else if (plat === 'instagram' && !media) note = 'انستجرام محتاج صورة مع البوست.';
    $('preview-body').innerHTML = body + (note ? '<div class="pv-note">' + esc(note) + '</div>' : '');
  }

  /* ---------- composer ---------- */
  function updateCounts() {
    var n = ($('post-text').value || '').length;
    $('counter').textContent = n + ' حرف';
    var c = selectedIds().length;
    $('sel-count').textContent = c + ' مختار';
    $('ab-count').textContent = c ? c + ' مختار' : 'علّم الأهداف';
  }

  function setMedia(src, type, label) {
    state.media = src; state.mediaType = type;
    var wrap = $('media-preview');
    if (!src) { wrap.hidden = true; $('media-img').hidden = true; renderPreview(); return; }
    wrap.hidden = false;
    if (type === 'image') {
      $('media-img').src = src; $('media-img').hidden = false;
      $('media-meta').textContent = label || ('صورة · ' + Math.round(src.length / 1024) + ' كيلوبايت');
    } else {
      $('media-img').hidden = true;
      $('media-meta').textContent = label || src;
    }
    renderPreview();
  }

  function compressImage(file, cb) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1200, w = img.width, h = img.height;
        if (w > max || h > max) {
          var r = Math.min(max / w, max / h);
          w = Math.round(w * r); h = Math.round(h * r);
        }
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        cb(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { cb(null); };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  function buildPost(status) {
    var text = ($('post-text').value || '').trim();
    var ids = selectedIds();
    if (!text) { toast('اكتب نص البوست الأول'); return null; }
    if (!ids.length) { toast('علّم جروب أو صفحة واحدة على الأقل'); return null; }
    var targets = ids.map(function (id) {
      var t = findTarget(id);
      return { id: t.id, name: t.name, plat: t.plat, link: t.link || '', status: 'pending' };
    });
    return {
      id: uid('p'),
      ts: Date.now(),
      text: text,
      link: ($('post-link').value || '').trim(),
      media: state.media || ($('post-media-url').value || '').trim(),
      mediaType: state.mediaType || (($('post-media-url').value || '').trim() ? 'image' : ''),
      targets: targets,
      status: status || 'pending'
    };
  }

  function platLabel(plat) { return (PLATFORMS[plat] || {}).label || plat; }

  function handoffText(post) {
    var lines = [];
    if (isStale(post)) lines.push('⛔ موقوف: المحتوى اتغيّر بعد الموافقة — متبعتش لحد ما يتعتمد من جديد.');
    lines.push('طلب نشر — روج');
    if (post.approval) lines.push('بصمة الاعتماد: ' + post.approval.hash + ' · ' + arDate(post.approval.ts));
    lines.push('الأهداف (' + post.targets.length + '):');
    post.targets.forEach(function (t) {
      var rc = t.receipt ? ' [إيصال ' + t.receipt.key + (t.sentAt ? ' · اتبعت ' + arDate(t.sentAt) : '') + ']' : '';
      lines.push('• ' + t.name + ' — ' + platLabel(t.plat) + (t.link ? ' — ' + t.link : '') + rc);
    });
    if (post.approval) lines.push('', 'قبل أي إرسال: راجع الإيصالات — أي هدف عنده «اتبعت» متبعتش تاني.');
    lines.push('', 'البوست:');
    lines.push(post.text);
    if (post.link) lines.push('', post.link);
    if (post.media && post.media.indexOf('data:') !== 0) lines.push('', 'صورة: ' + post.media);
    else if (post.media) lines.push('', '[معاه صورة — هتتبعت مع الرسالة]');
    return lines.join('\n');
  }

  function handoff(post) {
    var msg = handoffText(post);
    var finish = function (how) {
      if (how === 'shared') toast('اتسجّل الطلب — كمّل إرسال الرسالة لإنستنكت');
      else toast('اتسجّل الطلب — النص اتنسخ، ابعته لإنستنكت');
    };
    // With an uploaded image, try to share the actual file so Instinct receives it.
    if (post.media && post.media.indexOf('data:') === 0 && navigator.canShare) {
      try {
        var parts = post.media.split(',');
        var mime = (parts[0].match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
        var bin = atob(parts[1]);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var file = new File([arr], 'post.jpg', { type: mime });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], text: msg })
            .then(function () { finish('shared'); })
            .catch(function () { copyText(msg); finish('copied'); });
          return;
        }
      } catch (e) { /* fall through to text share */ }
    }
    if (navigator.share) {
      navigator.share({ title: 'طلب نشر — روج', text: msg })
        .then(function () { finish('shared'); })
        .catch(function () { copyText(msg); finish('copied'); });
    } else {
      copyText(msg);
      finish('copied');
    }
  }

  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { toast('اتنسخ'); }, function () { toast('مش قادر أنسخ'); });
    } else {
      var ta = document.createElement('textarea');
      ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('اتنسخ'); } catch (e) { toast('مش قادر أنسخ'); }
      document.body.removeChild(ta);
    }
  }

  function submit(status) {
    var post = buildPost(status);
    if (!post) return;
    stampApproval(post);
    state.queue.unshift(post);
    saveQueue(); mirrorPost(post);
    clearComposer(); renderQueue();
    if (status === 'draft') { toast('اتحفظت كمسودة'); return; }
    handoff(post);
  }

  function clearComposer() {
    $('post-text').value = ''; $('post-link').value = ''; $('post-media-url').value = '';
    state.sel = {}; saveSel();
    setMedia('', '', '');
    renderTargets(); renderPreview(); updateCounts();
  }

  /* ---------- queue ---------- */
  function postBadge(p) {
    var ts = p.targets || [];
    var done = ts.filter(function (t) { return t.status === 'done'; }).length;
    var failed = ts.filter(function (t) { return t.status === 'failed'; }).length;
    if (ts.length && done === ts.length) return '<span class="chip ok">خلص · ' + done + '/' + ts.length + '</span>';
    if (failed && done + failed === ts.length) return '<span class="chip bad">' + failed + ' فشل</span>';
    if (done) return '<span class="chip warn">' + done + '/' + ts.length + ' تم</span>';
    return '<span class="chip">منتظر</span>';
  }

  function renderQueue() {
    var box = $('queue-list');
    var rows = state.queue || [];
    $('queue-count').textContent = rows.length;
    if (!rows.length) {
      box.innerHTML = '<div class="empty">مفيش طلبات لسه. اكتب بوست فوق واضغط «انزل».</div>';
      return;
    }
    var html = '';
    rows.forEach(function (p) {
      var stale = isStale(p);
      var pills = (p.targets || []).map(function (t, i) {
        var st = t.status || 'pending';
        var label = st === 'done' ? 'تم' : (st === 'failed' ? 'فشل' : 'منتظر');
        if (st === 'done' && t.sentAt) label += ' · ' + arDate(t.sentAt);
        var rc = (t.receipt && t.receipt.key) ? ' · <span class="rc">' + esc(t.receipt.key) + '</span>' : '';
        return '<button class="pill ' + st + '" data-act="cyc" data-i="' + i + '" type="button">' +
          '<span class="d"></span>' + esc(t.name) + ' · ' + label + rc + '</button>';
      }).join('');
      var appr = p.approval
        ? '<span class="chip ' + (stale ? 'bad' : 'ok') + '">' + (stale ? 'اتعدّل بعد الموافقة' : 'معتمد') + '</span>'
        : '<span class="chip warn">من غير بصمة</span>';
      html += '<div class="qi' + (stale ? ' stopped' : '') + '" data-id="' + esc(p.id) + '">' +
        '<div class="qi-top"><div class="qi-text">' + esc((p.text || '').slice(0, 400)) + '</div>' +
        '<div class="qi-badges">' + (p.status === 'draft' ? '<span class="chip warn">مسودة</span>' : postBadge(p)) + appr + '</div></div>' +
        (stale ? '<div class="stopline">⛔ اتغيّر بعد الموافقة — متبعتش. اعتمد النسخة الحالية لو عايزه يمشي.</div>' : '') +
        (p.link ? '<div class="qi-meta" dir="ltr" style="text-align:left">' + esc(p.link) + '</div>' : '') +
        '<div class="qi-meta">' + pills + '</div>' +
        '<div class="qi-meta"><span>' + esc(arDate(p.ts || Date.now())) + '</span>' +
        '<span>·</span><span>' + (p.targets || []).length + ' هدف</span>' +
        (p.approval ? '<span>·</span><span>بصمة ' + esc(p.approval.hash) + '</span>' : '') + '</div>' +
        '<div class="qi-actions">' +
        '<button class="btn ghost xs" data-act="copy" type="button">نسخ الطلب</button>' +
        '<button class="btn ghost xs" data-act="receipts" type="button">نسخ الإيصالات</button>' +
        '<button class="btn ghost xs" data-act="edit" type="button">تعديل</button>' +
        (stale ? '<button class="btn xs" data-act="approve" type="button">اعتماد النسخة الحالية</button>' : '') +
        '<button class="btn ghost xs" data-act="alldone" type="button">الكل تم</button>' +
        '<button class="btn ghost xs" data-act="del" type="button">حذف</button>' +
        '</div></div>';
    });
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('.qi'), function (el) {
      var id = el.getAttribute('data-id');
      var post = rows.filter(function (r) { return r.id === id; })[0];
      el.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('[data-act]') : null;
        if (!btn || !post) return;
        var act = btn.getAttribute('data-act');
        if (act === 'cyc') {
          var i = parseInt(btn.getAttribute('data-i'), 10);
          var t = post.targets[i];
          t.status = t.status === 'pending' ? 'done' : (t.status === 'done' ? 'failed' : 'pending');
          if (t.status === 'done' && !t.sentAt) {
            t.sentAt = Date.now();
            if (t.receipt) t.receipt.sentAt = t.sentAt;
          }
          saveQueue(); mirrorPatch(post); renderQueue();
        } else if (act === 'copy') {
          copyText(handoffText(post));
        } else if (act === 'receipts') {
          copyText(JSON.stringify({ id: post.id, approval: post.approval || null, stale: isStale(post), targets: receiptsOf(post) }, null, 2));
        } else if (act === 'approve') {
          stampApproval(post);
          saveQueue(); mirrorPatch(post); renderQueue();
          toast('اتعتمدت النسخة الحالية — البصمة اتحدّثت');
        } else if (act === 'edit') {
          loadIntoComposer(post);
        } else if (act === 'alldone') {
          if (isStale(post) && !confirm('الطلب اتغيّر بعد الموافقة. تعتمد النسخة الحالية الأول؟')) return;
          if (isStale(post)) stampApproval(post);
          (post.targets || []).forEach(function (t) { t.status = 'done'; if (!t.sentAt) { t.sentAt = Date.now(); if (t.receipt) t.receipt.sentAt = t.sentAt; } });
          saveQueue(); mirrorPatch(post); renderQueue(); toast('اتعلّم الكل تم');
        } else if (act === 'del') {
          if (!confirm('تحذف الطلب؟')) return;
          state.queue = state.queue.filter(function (r) { return r.id !== id; });
          saveQueue(); mirrorDelete(id); renderQueue();
        }
      });
    });
  }

  function loadIntoComposer(p) {
    $('post-text').value = p.text || '';
    $('post-link').value = p.link || '';
    $('post-media-url').value = (p.media && p.media.indexOf('data:') !== 0) ? p.media : '';
    state.sel = {};
    (p.targets || []).forEach(function (t) { if (findTarget(t.id)) state.sel[t.id] = true; });
    saveSel();
    setMedia(p.media && p.media.indexOf('data:') === 0 ? p.media : '', p.mediaType || '', '');
    renderTargets(); renderPreview(); updateCounts();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('الطلب اتحمّل في المحرر');
  }

  /* ---------- boot ---------- */
  function boot() {
    loadTargets();
    loadQueue();
    initFirebase();
    renderAuth();
    renderTargets();
    renderTargetList();
    renderQueue();
    renderPreview();
    updateCounts();

    $('post-text').addEventListener('input', function () { updateCounts(); renderPreview(); });
    $('post-link').addEventListener('input', renderPreview);
    $('post-media-url').addEventListener('input', function () {
      var u = $('post-media-url').value.trim();
      if (u) setMedia(u, /\.(mp4|mov|webm)(\?|$)/i.test(u) ? 'video' : 'image', u);
      else setMedia('', '', '');
    });
    $('btn-pick-media').onclick = function () { $('post-media-file').click(); };
    $('post-media-file').addEventListener('change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      if (f.size > 10 * 1024 * 1024) { toast('الصورة كبيرة — خليها أقل من 10 ميجا'); return; }
      compressImage(f, function (d) {
        if (!d) { toast('مش قادر أقرأ الصورة'); return; }
        setMedia(d, 'image', 'صورة محمّلة · ' + Math.round(d.length / 1024) + ' كيلوبايت');
      });
    });
    $('btn-clear-media').onclick = function () { $('post-media-url').value = ''; setMedia('', '', ''); };
    $('btn-all').onclick = function () {
      state.targets.forEach(function (t) { state.sel[t.id] = true; });
      saveSel(); renderTargets(); renderPreview();
    };
    $('btn-none').onclick = function () {
      state.sel = {}; saveSel(); renderTargets(); renderPreview();
    };
    $('btn-publish').onclick = function () { submit('pending'); };
    $('btn-publish-2').onclick = function () { submit('pending'); };
    $('btn-draft').onclick = function () { submit('draft'); };
    $('btn-toggle-add').onclick = function () {
      var f = $('add-target');
      f.hidden = !f.hidden;
      if (!f.hidden) $('new-name').focus();
    };
    $('btn-cancel-add').onclick = function () { $('add-target').hidden = true; };
    $('btn-add-target').onclick = addTarget;
    $('btn-copy-json').onclick = function () {
      var rows = state.queue.map(function (p) {
        return { text: p.text, link: p.link, mediaType: p.mediaType, targets: p.targets, status: p.status, ts: p.ts };
      });
      copyText(JSON.stringify(rows, null, 2));
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
