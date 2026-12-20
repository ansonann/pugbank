'use strict';
const Pair = (() => {
  const bucket = () => sb.storage.from('pug-pair-v4');
  let writing = false,
    checking = false,
    timer,
    retryAt = 0,
    latest,
    seen = new Set(),
    refresh;
  const size = 160 * 1024;
  function asData(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(Error('照片讀取失敗'));
      r.readAsDataURL(blob);
    });
  }
  // Decode once. Canvas strips camera metadata. Quality drops before resolution.
  async function compress(file) {
    if (!file?.size || (file.type && !file.type.startsWith('image/'))) throw Error('請選擇照片');
    const img = new Image(),
      url = URL.createObjectURL(file),
      c = document.createElement('canvas');
    try {
      img.src = url;
      await img.decode();
      const w = img.naturalWidth,
        h = img.naturalHeight;
      if (!w || !h) throw Error('無法讀取照片');
      const ctx = c.getContext('2d', { alpha: false });
      for (let edge = Math.min(1280, Math.max(w, h)); edge > 0; edge = Math.floor(edge * 0.78)) {
        const scale = edge / Math.max(w, h);
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        for (const q of [0.82, 0.7, 0.58]) {
          const encode = (type) => new Promise((resolve) => c.toBlob(resolve, type, q));
          let blob = await encode('image/webp');
          if (blob?.type !== 'image/webp') blob = await encode('image/jpeg');
          if (blob?.size && blob.size <= size && /^image\/(webp|jpeg)$/.test(blob.type)) return blob;
        }
        if (edge <= 320) break;
      }
      throw Error('照片壓縮失敗，請重新選擇');
    } finally {
      URL.revokeObjectURL(url);
      c.width = c.height = 1;
    }
  }
  async function photo(path) {
    const { data, error } = await bucket().download(path);
    if (error || !data || !['image/webp', 'image/jpeg'].includes(data.type)) throw Error('讀取照片失敗');
    return asData(data);
  }
  async function withUpload(file, save) {
    const token = authEpoch;
    if (!currentUser || !navigator.onLine) throw Error('連線後才能儲存');
    let path = null;
    try {
      if (file) {
        if (file.size > size) throw Error('照片太大，請重新選擇');
        path = currentUser + '/' + crypto.randomUUID() + (file.type === 'image/webp' ? '.webp' : '.jpg');
        const { error } = await bucket().upload(path, file, {
          contentType: file.type,
          upsert: false,
          cacheControl: '0',
        });
        if (error) throw Error('照片上傳失敗，請檢查連線與私人儲存區容量');
      }
      if (token !== authEpoch) throw Error('請重新登入');
      const { data, error } = await save(path);
      if (error) throw Error(error.code === 'P0001' ? error.message : '儲存失敗，請重新整理並確認更新腳本已執行');
      path = null;
      if (token !== authEpoch) throw Error('請重新登入');
      return data;
    } catch (e) {
      // Storage RLS blocks deletion if a timed-out transaction committed.
      if (path && token === authEpoch) await remove(path);
      throw e;
    }
  }
  async function remove(path) {
    try {
      const r = await bucket().remove([path]);
      if (r.error) throw r.error;
    } catch {
      console.warn('未能清理未引用的相片');
    }
  }
  async function saveMemory(id, editing, note, file, version) {
    if (writing) throw Error('回憶儲存中');
    writing = true;
    try {
      const result = await withUpload(file, (path) =>
        sb.rpc('pug_save_memory', { p_id: id, p_edit: editing, p_note: note, p_photo: path, p_version: version }),
      );
      if (result?.previous) await remove(result.previous);
    } finally {
      writing = false;
      requestRefresh(true);
    }
  }
  async function tracks() {
    let data = [];
    while (true) {
      const r = await sb
        .from('pug_v4_tracks')
        .select('*')
        .order('id')
        .range(data.length, data.length + 499);
      if (r.error) return r;
      data.push(...r.data);
      if (r.data.length < 500) return { data };
    }
  }
  async function invitations() {
    const r = await sb
      .from('date_invitations')
      .select('*')
      .is('archived_track', null)
      .in('status', ['pending', 'accepted'])
      .order('created_at', { ascending: false });
    return r.error
      ? sb
          .from('date_invitations')
          .select('*')
          .in('status', ['pending', 'accepted'])
          .order('created_at', { ascending: false })
      : r;
  }
  async function inbox() {
    const [main, extra] = await Promise.all(
      ['pug_alerts', 'pug_date_notes'].map((table) =>
        sb
          .from(table)
          .select('*')
          .eq('recipient', currentUser)
          .order('created_at', { ascending: false })
          .limit(60),
      ),
    );
    if (main.error) return main;
    return {
      data: [...main.data, ...(extra.data || []).map((n) => ({ ...n, kind: 'date_memory', tab: 'tracks' }))]
        .filter((n) => Date.now() - Date.parse(n.created_at) < 30 * 864e5)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, 60),
    };
  }
  function schedule() {
    clearTimeout(timer);
    if (document.hidden || (!IS_DEMO && !currentUser)) return;
    const times = state.invitations
      .filter((x) => x.status === 'accepted' && x.scheduled_at && !x.archived_track)
      .map((x) => Date.parse(x.scheduled_at))
      .filter(Number.isFinite);
    if (!times.length) return;
    const delta = Math.max(Math.min(...times) + 120 - Date.now(), retryAt - Date.now(), 0);
    timer = setTimeout(() => check(), Math.min(delta, 2147483000));
  }
  function demoCheck(manual) {
    const due = state.invitations.filter(
      (x) => x.status === 'accepted' && (manual ? x.id === manual : Date.parse(x.scheduled_at) <= Date.now()),
    );
    for (const inv of due) {
      const id = Math.max(100, ...state.tracks.map((t) => t.id)) + 1;
      const now = new Date().toISOString();
      state.tracks.push({
        id,
        title: inv.title,
        completed: true,
        completed_at: inv.scheduled_at || now,
        is_custom: true,
        category: '自訂約會',
        fox_reward: 0,
        husky_reward: 0,
        joint_reward: 0,
      });
      state.invitations = state.invitations.filter((x) => x.id !== inv.id);
      receiveAlert({
        id: 'preview-' + id,
        pug_track_id: id,
        tab: 'tracks',
        kind: 'date_memory',
        title: '約會時間到囉！',
        body: '「' + inv.title + '」已收進自訂約會。要放張合照或寫下心得嗎？兩項都可以跳過。',
        created_at: now,
      });
    }
    if (due.length) renderAll();
  }
  async function check(manual = null) {
    if (checking || (!IS_DEMO && !currentUser)) return;
    if (IS_DEMO) return demoCheck(manual);
    const token = authEpoch;
    checking = true;
    try {
      const { data, error } = await sb.rpc('pug_check_dates', { p_manual: manual });
      if (token !== authEpoch) return;
      if (error) throw error;
      if (
        data ||
        manual ||
        state.invitations.some((i) => i.status === 'accepted' && Date.parse(i.scheduled_at) <= Date.now())
      ) {
        requestRefresh(true);
        loadAlerts();
      }
    } catch {
      if (token === authEpoch) showToast('約會未同步，請檢查連線與更新腳本');
    } finally {
      if (token === authEpoch) {
        checking = false;
        retryAt = state.invitations.some(
          (i) => i.status === 'accepted' && Date.parse(i.scheduled_at) <= Date.now(),
        )
          ? Date.now() + 5000
          : 0;
        schedule();
      }
    }
  }
  function archive() {
    el('trackSearch').value = '';
    currentCategory = '自訂約會';
    currentStatusFilter = 'done';
    trackPage = 0;
    setTrackViewMode('list');
    switchTab('tracks');
  }
  async function openDate(row) {
    dismiss(row);
    archive();
    const token = authEpoch;
    if (!IS_DEMO) {
      const res = await sb.from('pug_v4_tracks').select('*').eq('id', row.pug_track_id).single();
      if (token !== authEpoch) return;
      if (res.error) return showToast('暫時讀不到這次約會，請稍後重試');
      const slot = state.tracks.findIndex((t) => t.id === row.pug_track_id);
      if (slot < 0) state.tracks.push(res.data);
      else state.tracks[slot] = res.data;
      trackRevision++;
      renderTracks();
    }
    openMemoryModal(row.pug_track_id, true);
  }
  function dismiss(row) {
    if (!row) return;
    seen.add(String(row.id));
    latest = null;
    el('datePrompt').hidden = true;
    if (!IS_DEMO) storage.set('shiba-seen-' + currentUser, JSON.stringify([...seen].slice(-60)));
  }
  function prompt(rows) {
    const row = rows.find((r) => r.pug_track_id && !r.read_at && !seen.has(String(r.id)));
    if (!row) {
      el('datePrompt').hidden = true;
      latest = null;
      return;
    }
    if (row.id === latest?.id) return;
    latest = row;
    el('dateGo').textContent = row.body;
    el('dateGo').onclick = () => {
      dismiss(row);
      markAlerts(row.created_at);
      openDate(row);
    };
    el('dateLater').onclick = () => dismiss(row);
    el('datePrompt').hidden = false;
  }
  function start() {
    try {
      seen = new Set(JSON.parse(storage.get('shiba-seen-' + currentUser) || '[]'));
    } catch {}
    check();
    clearInterval(refresh);
    refresh = setInterval(() => {
      if (!document.hidden && currentUser) {
        check();
        loadAlerts();
        if (!subscribed) requestRefresh(true);
      }
    }, 120000);
  }
  function reset() {
    clearTimeout(timer);
    clearInterval(refresh);
    retryAt = 0;
    checking = false;
    latest = null;
    seen.clear();
    el('datePrompt').hidden = true;
    el('dateGo').textContent = '';
    el('dateGo').onclick = el('dateLater').onclick = null;
  }
  return {
    compress,
    asData,
    photo,
    withUpload,
    saveMemory,
    busy: () => writing,
    tracks,
    invitations,
    inbox,
    openDate,
    archive,
    dateLabel: (iso) =>
      new Date(iso).toLocaleString('zh-TW', {
        timeZone: 'Asia/Taipei',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    prompt,
    start,
    schedule,
    finish: (id) => {
      if (confirm('將這次約會收進已完成的自訂約會嗎？')) check(id);
    },
    resume: () => {
      schedule();
      if (currentUser) check();
    },
    reset,
  };
})();
