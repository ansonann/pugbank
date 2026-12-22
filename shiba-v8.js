"use strict";
const Shiba = (() => {
  const $ = (id) => document.getElementById(id);
  const goods = [
    ["berry", "莓果領巾", "scarf", 30, "#f37285"],
    ["mint", "薄荷領巾", "scarf", 30, "#68d3bb"],
    ["honey", "蜂蜜小帽", "hat", 55, "#ffba4e"],
    ["sprout", "嫩芽帽", "hat", 60, "#aeda71"],
    ["sun", "夕陽飛盤", "disc", 25, "#ff9950"],
    ["ocean", "海浪飛盤", "disc", 25, "#5abff1"],
    ["moon", "星夜小屋", "room", 90, "#ac93ff"],
    ["sakura", "櫻花小屋", "room", 90, "#ffb9d2"],
  ];
  const icons = {
    pat: "M7 11V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-13 4L2 12q-1-3 2-2l3 3Z",
    scratch:
      "M3 14q5-8 10-1 3 5 7 1M3 20q5-8 10-1 3 5 7 1M15 2v6m-3-3h6M6 3v3M4.5 4.5h3",
    ball: "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M3 8q10 2 13 13M8 3q10 3 13 13",
    disc: "M2 14c0-6 18-12 20-5 2 6-20 14-20 5Zm0 0 1 3c3 6 22-2 19-8M7 12q4-3 10-3",
    clean: "m20 2-9 10M7 10l7 6-4 6-9-7zM7 17l-2 2M3 3v5M1 5.5h5",
    scarf: "M2 7q10 3 20 0L12 20zM5 9l3-5h8l3 5",
    hat: "M5 13a7 7 0 1 1 14 0M2 14q10-3 20 0v3q-10 3-20 0Z",
    room: "M2 11l10-9 10 9M5 9v12h14V9M10 21v-7h4v7",
    heart: "M12 21C1 14-1 7 5 4c3-1 5 0 7 3 2-3 4-4 7-3 6 3 4 10-7 17Z",
  };
  function icon(key) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
  }
  const actions = [
    ["ball", "丟球"],
    ["disc", "飛盤"],
    ["clean", "清便便"],
  ];
  $("dogActions").innerHTML = actions
    .map(
      ([k, title]) =>
        `<button data-action="${k}" onclick="Shiba.play('${k}')">${icon(k)}${title}</button>`,
    )
    .join("");
  let isWall = false,
    photoObserver,
    wallPage = 0;
  let dog = null,
    mode = "",
    sheetId = 0,
    scene = null,
    script,
    callMode = false,
    pending = false,
    feedBlob,
    selected = "",
    month = "",
    photos = [],
    readNo = 0,
    albumNo = 0,
    albumCache = new Map();
  let refreshTimer,
    ideaTimer,
    autoTimer,
    speechTimer,
    playTimer,
    actionUntil = 0,
    lastVisit = "",
    audio,
    chooser = 0;
  const active = () =>
    currentTab === "pet" &&
    !document.hidden &&
    !$("appShell").classList.contains("hidden");
  const showError = (msg) => {
    $("petError").hidden = !msg;
    $("petError").textContent = msg;
  };
  const hour = () =>
    IS_DEMO
      ? previewHour
      : Number(
          new Intl.DateTimeFormat("en-GB", {
            hour: "2-digit",
            hourCycle: "h23",
            timeZone: "Asia/Taipei",
          }).format(new Date()),
        );
  const age = () =>
    Math.max(
      1,
      1 +
        Math.floor(
          (parseIsoDateUTC(dog.today) -
            parseIsoDateUTC(state.bank.start_date)) /
            864e5,
        ),
    );
  // The shared clock comes from the feeding RPC. The phone's own timezone
  // cannot reset the meter. Between reads keep the UI responsive, even offline.
  const DAY_MS = 86400000;
  let serverOffset=0, previewElapsed=0;
  const hungerClock=()=>Date.now()+serverOffset+(IS_DEMO?previewElapsed:0);
  // Same whole-percentage boundaries as shiba_satiety_v7 on the server.
  function satiety(){
    if(!dog)return 58;
    const now=hungerClock();
    const left=(start,points,step)=>{
      const stamp=Date.parse(start);
      return Number.isFinite(stamp) ? Math.max(0,points-Math.floor(Math.max(0,now-stamp)/step)) : 0;
    };
    if(!dog.last_fed_at)return dog.satiety_since ? left(dog.satiety_since,58,DAY_MS/100) : 58;
    const duo=dog.last_double_at ?? (dog.fed.length===2 ? dog.last_fed_at : null);
    return Math.max(left(dog.last_fed_at,80,DAY_MS/80),left(duo,100,DAY_MS/100));
  }
  const petName = () => dog?.pet_name || "柴柴";
  function paintName() {
    const pet = petName();
    $("dogName").textContent = pet;
    $("dogName").toggleAttribute("data-long", Array.from(pet).length > 4);
    $("dogEdit").setAttribute("aria-label", "幫" + pet + "取名");
    $("dogEdit").disabled = !dog;
    $("dogStage").setAttribute("aria-label", "摸摸" + pet + "，按 Enter 摸頭、空白鍵搔癢");
    $("dogStoreLabel").textContent = pet + "小舖";
    $("dogStoreLabel").title = pet + "小舖";
    updateSound();
    if (mode === "shop") $("dogHeading").textContent = pet + "小舖";
    if (mode === "feed" && $("dogSend") && !pending) {
      $("dogSend").textContent = dog.fed.includes(myRole) ? "收進狗糧日記" : "餵" + pet + "，收進狗糧日記";
    }
  }
  function rename() {
    if (!dog || pending) return showToast("正在同步，稍等一下喔！");
    const oldName = petName();
    sheet("rename", "幫狗狗取名", `
      <form id="nameForm">
        <div class="tag-preview">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17c0-2.8 4-7 7-7s7 4.2 7 7c0 4.8-4 2.4-7 2.4S5 21.8 5 17Z"/><circle cx="3" cy="10" r="2"/><circle cx="9" cy="5" r="2.3"/><circle cx="15" cy="5" r="2.3"/><circle cx="21" cy="10" r="2"/></svg>
          <strong id="tagText"></strong>
        </div>
        <label for="newDogName">狗狗的名字 <small id="nameCount"></small></label>
        <input id="newDogName" autocomplete="off" enterkeyhint="done" aria-describedby="nameHelp nameError" placeholder="例如，麻糬">
        <p class="dog-hint" id="nameHelp">兩個人都可以改名。小院和之後的餵食通知會一起更新。</p>
        <p role="status" id="nameError"></p>
        <button class="dog-primary wide" type="submit" id="saveDogName">儲存名字</button>
      </form>`);
    const input = $("newDogName"), save = $("saveDogName"), id = sheetId;
    input.value = oldName;
    function validate() {
      const value = input.value.trim();
      const count = Array.from(value).length;
      const bad = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(value) || !/[^\s\ufe00-\ufe0f]/u.test(value);
      const error = !count ? "先幫我取個名字吧！" : count > 8 ? "名字最多 8 個字喔。" : bad ? "請換個看得見的名字，避免隱藏字元。" : "";
      $("tagText").textContent = (count <= 8 && !bad && value) || oldName;
      $("nameCount").textContent = count + " / 8";
      $("nameError").textContent = error;
      input.setAttribute("aria-invalid",String(!!error));
      save.disabled = !!error || value === oldName;
      return value;
    }
    input.oninput = validate;
    validate();
    input.focus();
    input.select();
    $("nameForm").onsubmit = async (event) => {
      event.preventDefault();
      if (pending || input.disabled) return;
      const next = validate();
      if (save.disabled) return;
      save.disabled = input.disabled = true;
      save.textContent = "正在儲存…";
      const ok = await command("rename",next,oldName);
      if (sheetId !== id) return;
      if (!ok) {
        input.disabled = false;
        save.textContent = "重新儲存";
        validate();
        return;
      }
      close();
      $("dogEdit").focus({preventScroll:true});
      say("汪！以後就叫我" + petName() + "吧！");
      fx("♥");
    };
  }
  function feedHint(){
    if(dog.fed.includes(myRole))return "你今天餵過囉，再發的照片只會收進日記。";
    return dog.fed.length ? "換你加菜！餵完就滿 100%，也會通知"+name(other())+"你們都餵過了。"
      : "今天第一份補到 80%，也會通知"+name(other())+"來加菜。";
  }
  const waitingFor=()=>name(dog.fed[0]==="fox"?"husky":"fox");
  const hungry=()=>satiety()<=60;
  const sleep = () => hour() < 7 || hour() >= 23;
  const happy = () => dog.fed.length === 2 && !dog.hiding && !hungry();
  const other = () => (myRole === "fox" ? "husky" : "fox");
  const name = (role) => state.profiles[role].display_name;
  const demo = { meals: [], scores: { fox: 0, husky: 0 } };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const safe = (val) => escapeHtml(String(val || ""));
  const humanTime = (t) =>
    new Date(t).toLocaleTimeString("zh-TW", {
      timeZone: "Asia/Taipei",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  const voiceCache = new Map(),
    voices = new Set(),
    lastClip = {};
  let muted = storage.get("pug-muted") === "1",
    voiceSeq = 0;
  function silence() {
    ++voiceSeq;
    for (const v of voices) {
      try {
        const now = audio.currentTime;
        v.gain.gain.cancelScheduledValues(now);
        v.gain.gain.setTargetAtTime(0, now, 0.009);
        v.source.stop(now + 0.045);
      } catch {}
    }
    voices.clear();
  }
  function updateSound() {
    $("dogSound").setAttribute("aria-pressed", String(!muted));
    $("dogSound").setAttribute(
      "aria-label",
      (muted ? "開啟" : "關閉") + petName() + "的聲音",
    );
    $("dogSound").title = muted ? "開啟聲音" : "關閉聲音";
  }
  $("dogSound").onclick = () => {
    muted = !muted;
    silence();
    storage.set("pug-muted", muted ? "1" : "0");
    updateSound();
  };
  updateSound();
  function clip(id) {
    if (voiceCache.has(id)) return voiceCache.get(id);
    const bytes = atob(window.PugVoices[id]),
      buf = audio.createBuffer(1, bytes.length / 2, 24000);
    const samples = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      let x = bytes.charCodeAt(2 * i) + 256 * bytes.charCodeAt(2 * i + 1);
      samples[i] = (x > 32767 ? x - 65536 : x) / 32768;
    }
    voiceCache.set(id, buf);
    return buf;
  }
  async function vocalize(key) {
    silence();
    if (muted) return;
    const id = voiceSeq;
    try {
      if (!audio || audio.state === "closed")
        audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state !== "running") await audio.resume();
      if (id !== voiceSeq || !active() || callMode || muted) return;
      const count =
        key === "woof" ? (age() >= 100 ? 3 : age() >= 30 ? 2 : 1) : 1;
      for (let i = 0; i < count; i++) {
        const source = audio.createBufferSource(),
          gain = audio.createGain(),
          v = { source, gain };
        lastClip[key] =
          lastClip[key] === undefined
            ? Math.floor(Math.random() * 2)
            : 1 - lastClip[key];
        source.buffer = clip(key + lastClip[key]);
        source.playbackRate.value =
          (age() < 30 ? 1.07 : age() >= 180 ? 0.96 : 1) *
          (0.973 + Math.random() * 0.054);
        gain.gain.value = i ? 0.74 : 0.93;
        source.connect(gain).connect(audio.destination);
        source.onended = () => {
          voices.delete(v);
          source.disconnect();
          gain.disconnect();
        };
        voices.add(v);
        source.start(audio.currentTime + i * 0.365);
      }
    } catch {
      if (id === voiceSeq) showToast("聲音暫時無法播放，請檢查裝置音訊。");
    }
  }
  const source = (src) =>
    new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  async function mount() {
    if (document.hidden || (!callMode && !active())) {
      scene?.stop();
      return;
    }
    const token = authEpoch;
    try {
      if (!window.makeShibaScene)
        script ??= source("./vendor/three.min.js").then(() =>
          source("./scene-v6.js"),
        );
      await script;
      if (token !== authEpoch || document.hidden || (!callMode && !active()))
        return;
      const host = callMode ? $("callDog") : $("dogCanvas");
      scene ??= window.makeShibaScene(host);
      scene.show(host, callMode);
      $("incomingCallEmoji").hidden = true;
      if (dog) scene.update(appearance());
    } catch {
      script = null;
      if (callMode) {
        $("incomingCallEmoji").hidden = false;
        $("incomingCallEmoji").textContent = "🐕";
        return;
      }
      fallback();
      showError("此裝置無法啟動 3D，仍可餵食、照顧及使用相簿。");
    }
  }
  function appearance() {
    return {
      ...dog.outfit,
      age: age(),
      fav: dog.favorite === myRole,
      dirty: dog.dirty,
      fed: !hungry(),
      satiety:satiety(),
      hiding: dog.hiding,
      sleep: sleep(),
      happy: happy(),
      night: hour() >= 18 || hour() < 6,
    };
  }
  function act(k) {
    if (callMode || !active()) return;
    actionUntil =
      Date.now() + ({ return: 4050, ball: 3100, disc: 3100 }[k] || 2350);
    scene?.act(k);
  }
  function fx(chars = "♥") {
    if (!active()) return;
    const box = $("dogFX");
    for (let i = 0; i < 7; i++) {
      const particle = document.createElement("b");
      particle.textContent = chars;
      particle.style.cssText = `left:${23 + Math.random() * 54}%;top:${45 + Math.random() * 26}%;animation-delay:${i * 0.078}s`;
      box.append(particle);
      setTimeout(() => particle.remove(), 2200);
    }
  }
  function thoughts() {
    if (!dog) return "汪！等你回來好久了。";
    if (dog.hiding)
      return dog.coax.length
        ? "還差" +
            name(dog.coax[0] === "fox" ? "husky" : "fox") +
            "的照片，我就出來了。"
        : "我躲進紙箱了。兩個人都餵我一張，好嗎？";
    if(!sleep() && dog.fed.length===1 && hungry())return "咕嚕…還想吃"+waitingFor()+"的照片！";
    if(!sleep() && dog.fed.length===2 && hungry())return "今天兩份都吃完啦，明天再餵我喔！";
    if(!sleep() && satiety()<=20)return satiety()===0?petName()+"快餓死了啦 🥹 飯飯呢？":"我一直在等飯飯…分我一張照片嘛 🥹";
    if (sleep() && Math.random() < 0.6) return "呼嚕…夢到我們三個一起去海邊。";
    if (dog.dirty)
      return pick([
        "這裡臭臭的…本柴拒絕在這裡翻肚。",
        "可以幫我把便便收走嗎？",
      ]);
    if (sleep())
      return pick([
        "呼嚕…夢到我們三個一起去海邊。",
        "都幾點了，快去睡覺，不然我要拆家囉！",
      ]);
    if (hungry())
      return pick([
        "咕嚕咕嚕…今天誰要發美照給我吃？",
        "今天看到了什麼？分我一張嘛。",
      ]);
    if(!dog.fed.length)return "上一餐還飽飽的，陪我玩一下嘛！";
    if (happy())
      return pick(["兩份飯，兩倍的愛！", "兩個人都在，連尾巴都忙不過來！"]);
    return pick([
      "等"+waitingFor()+"也發一張，就能加菜囉！",
      "今天的照片真香。要丟球嗎？",
      "摸一下頭嘛，就一下下。",
    ]);
  }
  function say(msg, duration = 4600) {
    clearTimeout(speechTimer);
    $("dogSpeech").textContent = msg || thoughts();
    speechTimer = setTimeout(() => {
      if (active()) say("", 12000);
    }, duration);
  }
  function render() {
    if (!dog) return;
    const d = age(),
      h = hour(),
      sat=satiety(),
      mood = dog.hiding
        ? "躲在紙箱裡"
        : sat<=20 ? (sat===0?"餓扁了":"好餓喔") : happy()
          ? "超級幸福"
          : dog.dirty
            ? "有點委屈"
            : sleep()
              ? "睡得香甜"
              : sat>60 ? "心滿意足" : sat>35 ? "有點餓了" : "肚子餓了";
    $("dogAge").textContent =
      `相伴第 ${d} 天  ·  ${d < 30 ? "小幼柴" : d < 100 ? "少年柴" : d < 365 ? "大柴柴" : "貼心老夥伴"}`;
    $("dogMood").textContent = performance.now() < moodUntil ? reaction : mood;
    const art = $("dogCanvas").querySelector("svg.dog-fallback");
    if (art) art.style.visibility = dog.hiding ? "hidden" : "";
    $("dogClean").textContent = dog.dirty ? "院子待清理" : "院子乾淨";
    $("dogHour").textContent =
      h >= 23 || h < 7
        ? "☾  睡覺中"
        : h < 12
          ? "早安"
          : h < 18
            ? "午後"
            : "晚安";
    const food=$("dogFood");
    food.dataset.level=sat<=20?"urgent":sat<=60?"low":"full";
    food.innerHTML=`飽足 ${sat}% <progress aria-label="飽足度" value="${sat}" max="100"></progress>`;
    const last=dog.last_fed_at;
    $("lastMeal").textContent=last ? "上一餐 "+new Date(last).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}) : "還在等第一餐";
    document.querySelector(".dog-feed h3").textContent = [
      "今天還沒餵食", "已吃一份 · 等加菜", "兩人都餵過了"
    ][dog.fed.length];
    $("dogFed").innerHTML = ["fox", "husky"]
      .map(
        (r) =>
          `<span class="${dog.fed.includes(r) ? "full" : ""}">${dog.fed.includes(r) ? "✓" : "○"} ${safe(name(r))}</span>`,
      )
      .join("");
    $("dogActions")
      .querySelectorAll("button")
      .forEach((b) => {
        b.disabled = b.dataset.action === "clean" ? !dog.dirty : dog.hiding;
        if (b.dataset.action === "clean")
          b.classList.toggle("dirty", dog.dirty);
      });
    const proposal = state.tracks.find((t) => t.id === dog.proposal);
    $("dogIdea").textContent = proposal
      ? proposal.title
      : "清單裡的任務都完成了！";
    $("dogInvite").hidden = !proposal;
    if (proposal)
      $("dogInvite").textContent = proposal.completed ? "再約一次" : "邀約 →";
    scene?.update(appearance());
  }
  function firstWalk() {
    if (!dog || !active() || callMode || dog.hiding || sleep() || !dog.proposal)
      return;
    const key = "pug-walk-" + (currentUser || "demo") + "-" + myRole;
    if (
      lastVisit === key + dog.week_of ||
      (!IS_DEMO && storage.get(key) === dog.week_of)
    )
      return;
    lastVisit = key + dog.week_of;
    clearTimeout(ideaTimer);
    ideaTimer = setTimeout(() => {
      if (
        !active() ||
        !dog ||
        dog.hiding ||
        callMode ||
        mode ||
        sleep() ||
        down || Date.now() < actionUntil
      ) {
        lastVisit = "";
        return;
      }
      if (!IS_DEMO) storage.set(key, dog.week_of);
      act("return");
      say("散步撿到一張紙條！看下面的本週提案。");
    }, 8500);
  }
  function runLife() {
    clearInterval(autoTimer);
    clearInterval(refreshTimer);
    autoTimer = setInterval(() => {
      if (
        !active() ||
        !dog ||
        dog.hiding ||
        callMode ||
        mode ||
        sleep() ||
        down || Date.now() < actionUntil
      )
        return;
      firstWalk();
      if (happy() && !dog.dirty && Math.random() < 0.36) {
        act("happy");
        fx();
      } else
        act(
          pick([
            "zoom",
            ...(age() >= 30 ? ["wave"] : []),
            ...(age() >= 100 ? ["bow"] : []),
          ]),
        );
    }, 15600);
    refreshTimer = setInterval(() => {
      if (active() && !pending) {if(dog)render();read();}
    }, 60000);
  }
  function setDog(data) {
    if (dog && data.revision < dog.revision) return;
    const old = dog;
    if(!IS_DEMO && Number.isFinite(Date.parse(data.now)))serverOffset=Date.parse(data.now)-Date.now();
    dog = data;
    paintName();
    render();
    if (
      !old ||
      old.last_fed_at !== dog.last_fed_at ||
      old.hiding !== dog.hiding ||
      old.dirty !== dog.dirty ||
      old.today !== dog.today ||
      old.fed.length !== dog.fed.length
    )
      say();
    if (mode==="feed" && $("feedHint")) {
      $("feedHint").textContent=feedHint();
      $("feedDate").textContent=dog.today.replaceAll("-", "/")+" · 台北時間";
      $("dogHeading").textContent=dog.fed.includes(myRole) ? "收進狗糧日記" : "一張照片，一餐狗糧";
    }
    if (old && old.pet_name !== dog.pet_name && mode !== "rename" && active()) say("汪！我現在叫"+petName()+"囉！");
    if (dog.hiding) {
      silence();
      cancelContact();
      $("dogMood").textContent = "躲在紙箱裡";
    }
    if (old && !old.dirty && dog.dirty) act("loo");
    if (
      old &&
      old.acted_at !== dog.acted_at &&
      dog.last_actor === other() &&
      Date.now() - Date.parse(dog.acted_at) < 8000
    ) {
      act(dog.last_action);
      say(name(other()) + "剛剛也來陪我了！");
      if (happy() && old.fed.length < 2) celebrate();
    }
    firstWalk();
  }
  function report(e) {
    return e?.code === "P0001"
      ? e.message
      : e?.code === "PGRST202"
        ? "尚未安裝柴柴更新，請執行 upgrade_shiba.sql。"
        : e instanceof Error && !e.code
          ? e.message
          : "同步失敗，請檢查網路後再試。";
  }
  async function read() {
    const id = ++readNo,
      token = authEpoch;
    if (!IS_DEMO && !currentUser) return;
    try {
      const r = IS_DEMO ? { data: demoDog() } : await sb.rpc("pug_shiba");
      if (id !== readNo || token !== authEpoch) return;
      if (r.error) throw r.error;
      if (!$("dogCanvas").querySelector(".dog-fallback")) showError("");
      const changed = r.data.revision !== dog?.revision;
      setDog(r.data);
      if (mode === "diary" && changed) loadAlbum();
      if (mode === "shop" && changed) shopView();
    } catch (e) {
      if (id === readNo && active()) showError(report(e));
    }
  }
  let syncSoon;
  function sync(row) {
    if (!active() || row.revision <= dog?.revision) return;
    clearTimeout(syncSoon);
    syncSoon = setTimeout(() => {
      if (active()) read();
    }, 340);
  }
  async function command(k, value = "", note = "", file = null) {
    if (pending || !dog) {
      showToast("稍等一下，柴柴正在同步");
      return false;
    }
    pending = true;
    const token = authEpoch;
    ++readNo;
    try {
      const next = IS_DEMO
        ? await demoAction(k, value, note, file)
        : await Pair.withUpload(file, (path) =>
            sb.rpc("pug_shiba", {
              p_action: k,
              p_value: path || value,
              p_text: note,
            }),
          );
      if (token !== authEpoch) return false;
      setDog(next);
      return true;
    } catch (e) {
      if (token === authEpoch) {
        showToast(report(e));
        read();
      }
      return false;
    } finally {
      pending = false;
    }
  }
  async function play(k) {
    if (!dog || pending || callMode) return;
    if (dog.hiding && k !== "clean") return say();
    if (!["ball", "disc", "clean"].includes(k)) return;
    silence();
    cancelContact();
    render();
    act(k);
    if (await command(k)) {
      if (k === "clean") fx("✦");
      say(
        {
          pat: "就是這裡，再摸一下下！",
          scratch: "好癢！不可以偷摸小肚肚！",
          disc: "這次我一定接得住！",
          ball: "丟遠一點，我跑給你看！",
          clean: "好乾淨！謝謝你幫忙。",
        }[k],
      );
    }
  }
  let down = null,
    taps = [],
    reaction = "",
    moodUntil = 0,
    moodTimer,
    lastTouch = -Infinity;
  function cancelContact() {
    down = null;
    taps = [];
    moodUntil = 0;
    lastTouch = -Infinity;
    clearTimeout(moodTimer);
  }
  // A vector fallback keeps the same silhouette hit test on devices without WebGL.
  function fallback() {
    $("dogCanvas").innerHTML = `<svg class="dog-fallback" viewBox="0 0 340 240">
      <path fill="#87b56d" d="M0 163Q150 136 340 165V240H0Z"/>
      <g data-zone="body" fill="#df762f"><path d="M190 162q46-41 44-2t-41 15" fill="none" stroke="#df762f" stroke-width="19" stroke-linecap="round"/>
      <rect x="132" y="130" width="76" height="79" rx="32"/><ellipse cx="170" cy="172" rx="25" ry="29" fill="#fff1d6"/>
      <ellipse cx="148" cy="201" rx="15" ry="10" fill="#ffebcb"/><ellipse cx="192" cy="201" rx="15" ry="10" fill="#ffebcb"/></g>
      <g data-zone="head" fill="#f28a3a"><path d="M115 104L116 60Q118 51 125 57L154 78H186L215 57Q222 51 224 60L225 104Z"/>
      <ellipse cx="170" cy="115" rx="65" ry="50"/><ellipse cx="170" cy="140" rx="49" ry="25" fill="#fff2d8"/>
      <g fill="#321f21"><circle cx="144" cy="115" r="6"/><circle cx="196" cy="115" r="6"/><ellipse cx="170" cy="132" rx="9" ry="6"/></g>
      <path d="M153 141q9 8 17-4q8 12 17 4" stroke="#321f21" stroke-width="3" fill="none"/></g></svg>`;
    if (dog) render();
  }
  function zone(e) {
    if (!active() || !dog || dog.hiding || callMode || mode) return null;
    const {clientX:x,clientY:y}=e;
    // The overlay has no native image or text actions. Labels above it stay inert.
    if(document.elementFromPoint(x,y)!==$("dogShield"))return null;
    if(scene && $("dogCanvas").querySelector("canvas"))return scene.hit(x,y);
    const shape=document.elementsFromPoint(x,y).find(node=>node.closest("#dogCanvas [data-zone]"));
    return shape?.closest("[data-zone]")?.dataset.zone;
  }
  function touch(part, stroke = false) {
    const now = performance.now();
    if (
      !dog ||
      dog.hiding ||
      !active() ||
      mode ||
      callMode ||
      now - lastTouch < 65
    )
      return;
    lastTouch = now;
    taps = stroke ? [] : taps.filter((t) => now - t < 2600).concat(now);
    const angry = taps.length >= 3;
    if (angry) taps = [];
    const kind = angry
      ? "grump"
      : stroke || part === "body"
        ? "nuzzle"
        : hungry()
          ? "hungry"
          : "woof";
    const [label, msg] = {
      grump: [
        "生氣了",
        pick(["嗚…先讓我休息一下。", "別一直戳嘛，我要躲了喔！"]),
      ],
      nuzzle: [
        "撒嬌中",
        pick(["嗯～就是這裡，再一下。", "好舒服，手先不要拿開嘛。"]),
      ],
      hungry: [
        "肚子餓了",
        pick(["肚子咕嚕叫了…有照片吃嗎？", "我聞到飯飯了！今天吃什麼？"]),
      ],
      woof: ["好開心", pick(["汪！再摸一下嘛。", "今天換我陪你玩！"])],
    }[kind];
    reaction = label;
    moodUntil = now + 2100;
    clearTimeout(moodTimer);
    moodTimer = setTimeout(() => {
      moodUntil = 0;
      if (active() && dog) render();
    }, 2150);
    $("dogMood").textContent = label;
    act(kind);
    say(msg, 3200);
    vocalize(kind);
    if (kind === "nuzzle" || kind === "woof") fx();
    if (!pending) command(part === "head" ? "pat" : "scratch");
  }
  const stage = $("dogStage");
  for(const type of ["selectstart","dragstart","contextmenu"]){
    stage.addEventListener(type,e=>e.preventDefault(),{capture:true});
  }
  // Leave touchstart alone so the page can still scroll and pinch to zoom.
  stage.addEventListener("pointerdown", (e) => {
    down = null;
    if (!e.isPrimary || e.button !== 0) return;
    if(e.pointerType==="mouse" && e.detail>1)e.preventDefault();
    const part = zone(e);
    if (part)
      down = {
        part,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        at: performance.now(),
      };
  });
  stage.addEventListener(
    "pointermove",
    (e) => {
      if (down && down.id === e.pointerId) {
        if (!zone(e)) down = null;
      } else if (e.pointerType === "mouse" && !e.buttons)
        stage.style.cursor = zone(e) ? "pointer" : "default";
    },
    { passive: true },
  );
  stage.addEventListener("pointerleave", () => {
    down = null;
    stage.style.cursor = "default";
  });
  stage.addEventListener("pointercancel", () => (down = null));
  stage.addEventListener("pointerup", (e) => {
    const start = down;
    down = null;
    if (!start || start.id !== e.pointerId || !zone(e)) return;
    touch(
      start.part,
      performance.now() - start.at > 430 ||
        Math.hypot(start.x - e.clientX, start.y - e.clientY) > 10,
    );
  });
  stage.addEventListener("keydown", (e) => {
    if (e.repeat || !["Enter", " "].includes(e.key)) return;
    e.preventDefault();
    touch(e.key === "Enter" ? "head" : "body");
  });
  function invite() {
    if (!dog) return;
    const t = state.tracks.find((t) => t.id === dog.proposal);
    if (t) openInviteModal(t.title, t.id);
  }
  function sheet(kind, title, body) {
    ++sheetId;
    silence();
    cancelContact();
    if (dog) render();
    mode = kind;
    $("dogHeading").textContent = title;
    $("dogContent").innerHTML = body;
    $("petModal").classList.remove("hidden");
    $("petModal").scrollTop = 0;
  }
  function close() {
    ++sheetId;
    ++albumNo;
    ++chooser;
    photoObserver?.disconnect();
    mode = "";
    feedBlob = null;
    albumCache.clear();
    photos = [];
    $("petModal").classList.add("hidden");
    $("dogContent").replaceChildren();
    $("dogHeading").textContent = "";
  }
  function guide() {
    sheet(
      "guide",
      "成長手冊",
      `<div class="dog-guide">
   <h3>一天一份，兩人一起餵最開心</h3>
   <p>每天至少一人發一張照片，飽足補到 80%。另一人當天也發一張，就能補到 100%，${safe(petName())}還會進入「超級幸福」。有便便時，清乾淨再看牠翻肚肚。</p>
   <p>每天第一次餵食會通知對方。還沒餵的人會收到加菜提醒，已經餵過的人會收到兩人都餵完的消息。點右上角的鈴鐺就能設定手機推播。</p>
   <p>每人每天只算第一張，多發的照片照樣收進狗糧日記。台北時間午夜會清除今天的打勾，剩下的飽足繼續算。剛吃完跨日再餵，飽足也不會倒扣。</p>
   <p>一人餵完，6 小時後剩 60%，12 小時後剩 40%。兩人都餵，從第二份開始算，6 小時後剩 75%，12 小時後剩 50%。兩種情況下，24 小時沒再吃就會歸零。</p>
   <p>剩 20% 以下會提醒兩人，至少隔 6 小時才會再提醒一次，每輪最多兩次。晚上 11 點到隔天早上 8 點，以及當天兩人都餵過時，暫停提醒。</p>
   <p>連續兩個完整日子沒吃飯，${safe(petName())}會躲在紙箱裡。從躲起來那刻算起，兩人各餵一張就能哄牠回家。</p>
   <h3>相伴越久，撒嬌的花樣越多</h3>
   <p>第 1 天 · 摸頭、搔癢和追玩具<br>第 30 天 · 揮爪和連叫兩聲<br>第 100 天 · 伸懶腰和連叫三聲<br>第 180 天 · 長成大柴柴</p>
   <h3>${safe(petName())}的小習慣</h3>
   <p>依台北時間，晚上 11 點到早上 7 點睡覺，早上 8 點和傍晚 6 點上廁所。最近七天陪玩、清便便較多的人回家時，尾巴會搖得更快。每週散步帶回一項還沒完成的情侶任務。</p>
   <p>輕點頭，飽足剩 60% 以下會討飯，吃飽就會開心地汪汪叫。摸身體或在頭上輕按半秒會撒嬌，2.6 秒內連戳三下會生氣。右上喇叭可以靜音。</p></div>`,
    );
  }
  function feed() {
    if (!dog) return read();
    sheet(
      "feed",
      dog.fed.includes(myRole) ? "收進狗糧日記" : "一張照片，一餐狗糧",
      `<label class="dog-picker"><input type="file" accept="image/*" id="dogFile" hidden>
     <img id="dogPreview" hidden alt="選取的照片"><span id="choosePhoto">＋ 從相簿選一張照片</span></label>
     <p id="feedDate" class="dog-hint">${dog.today.replaceAll("-", "/")} · 台北時間</p>
     <p id="feedHint" class="dog-hint">${safe(feedHint())}</p>
     <textarea id="dogCaption" maxlength="250" rows="3" placeholder="說說今天發生的事（選填）"></textarea>
     <button class="dog-primary wide" id="dogSend" disabled>${dog.fed.includes(myRole)?"收進狗糧日記":"餵"+safe(petName())+"，收進狗糧日記"}</button>`,
    );
    $("dogFile").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const n = ++chooser;
      feedBlob = null;
      $("dogSend").disabled = true;
      $("dogPreview").hidden = true;
      $("choosePhoto").textContent = "正在準備照片…";
      try {
        const blob = await Pair.compress(f),
          src = await Pair.asData(blob);
        if (n !== chooser) return;
        feedBlob = blob;
        $("dogPreview").src = src;
        $("dogPreview").hidden = false;
        $("choosePhoto").textContent =
          "換一張照片";
        $("dogSend").disabled = false;
      } catch {
        if (n === chooser)
          $("choosePhoto").textContent = "讀取失敗，請改選 JPG 或 PNG。";
      }
    };
    $("dogSend").onclick = async () => {
      if (!feedBlob || pending) return;
      const n = sheetId,
        was = dog.hiding, previousMeal=dog.last_fed_at, already=dog.fed.includes(myRole), sentDay=dog.today;
      $("dogSend").disabled = $("dogFile").disabled = true;
      $("dogSend").textContent = already ? "正在收進日記…" : "正在餵"+petName()+"…";
      const ok = await command(
        "feed",
        "",
        $("dogCaption").value.trim(),
        feedBlob,
      );
      if (n !== sheetId) return;
      if (!ok) {
        $("dogSend").disabled = $("dogFile").disabled = false;
        $("dogSend").textContent = "再試一次";
        return;
      }
      close();
      if ((already && dog.today===sentDay) || dog.last_fed_at===previousMeal) {
        say("照片收好囉！今天你已經餵過我了。");
        return;
      }
      act("feed");
      fx("✦");

      say(
        dog.hiding
          ? thoughts()
          : was
            ? "我回來了！兩個人都沒有忘記我。"
            : happy()
              ? "雙人加菜！太幸福了！"
              : "第一份吃完囉！等"+waitingFor()+"來加菜。",
      );
      if (happy()) celebrate();
      if (IS_DEMO) showToast("點上方「換"+name(other())+"」看對方收到的通知");
    };
  }
  function celebrate() {
    clearTimeout(playTimer);
    playTimer = setTimeout(() => {
      if (!dog || !active()) return;
      fx();
      if (!dog.dirty) act("happy");
      else say("超級幸福！清乾淨我再翻肚肚。");
    }, 2300);
  }
  function shop() {
    if (!dog) return read();
    sheet("shop", petName()+"小舖", "");
    shopView();
  }
  function shopView() {
    $("dogContent").innerHTML =
      `<p class="dog-hint">我的愛心點數 <b>${dog.balance} pts</b> · 一人兌換，兩人共用</p>
   <div class="dog-store">${goods
     .map(([k, title, slot, cost, color]) => {
       const owned = dog.wardrobe.includes(k),
         wear = dog.outfit[slot] === k;
       return `<button data-item="${k}" style="--sku:${color}" class="${wear ? "wear" : ""}">${icon(slot)}<span>${title}<small>${wear ? "使用中 · 取下" : owned ? "已擁有 · 使用" : cost + " pts · 兌換"}</small></span></button>`;
     })
     .join("")}</div>`;
    $("dogContent")
      .querySelectorAll("[data-item]")
      .forEach(
        (b) =>
          (b.onclick = async () => {
            const [k, title, slot, cost] = goods.find(
              (g) => g[0] === b.dataset.item,
            );
            const op =
              dog.outfit[slot] === k
                ? "remove"
                : dog.wardrobe.includes(k)
                  ? "wear"
                  : "buy";
            if (
              op === "buy" &&
              !confirm(`花 ${cost} 點兌換「${title}」並立即使用嗎？`)
            )
              return;
            const n = sheetId;
            if (await command(op, k)) {
              if (!IS_DEMO) requestRefresh();
              if (sheetId !== n) return;
              close();
              say(op === "remove" ? "換個造型也不錯。" : "喜歡我的新造型嗎？");
              fx();
              if (slot === "disc" && op !== "remove" && !dog.hiding)
                act("disc");
            }
          }),
      );
  }
  function diary() {
    if (!dog) return read();
    isWall = false;
    wallPage = 0;
    selected = dog.today;
    month = selected.slice(0, 7);
    sheet(
      "diary",
      "狗糧日記",
      `<div class="dog-month"><button aria-label="上個月" id="prevMonth">‹</button><b id="monthLabel"></b><button aria-label="下個月" id="nextMonth">›</button></div>
   <div class="album-switch"><button id="dogByDay" aria-pressed="true">餵食月曆</button><button id="dogByPhoto" aria-pressed="false">回憶牆</button></div>
   <div id="dogCalendar"></div><div id="dogEntries"></div>`,
    );
    $("dogByPhoto").onclick = () => {
      isWall = true;
      wallPage = 0;
      entries();
    };
    $("dogByDay").onclick = () => {
      isWall = false;
      entries();
    };
    function turn(dir) {
      const day = new Date(month + "-01T00:00:00Z");
      day.setUTCMonth(day.getUTCMonth() + dir);
      if (day.getUTCFullYear() < 1900) return;
      wallPage = 0;
      month = day.toISOString().slice(0, 7);
      selected = month === dog.today.slice(0, 7) ? dog.today : "";
      loadAlbum();
    }
    $("prevMonth").onclick = () => turn(-1);
    $("nextMonth").onclick = () => turn(1);
    loadAlbum();
  }
  async function loadAlbum() {
    const id = ++albumNo;
    $("monthLabel").textContent =
      month.slice(0, 4) + " 年 " + Number(month.slice(5)) + " 月";
    $("nextMonth").disabled = month >= dog.today.slice(0, 7);
    const same = $("dogCalendar").dataset.month === month;
    if (!same) {
      $("dogEntries").textContent = "翻開日記中…";
      $("dogCalendar").replaceChildren();
      albumCache.clear();
    }
    try {
      const { data, error } = IS_DEMO
        ? { data: demo.meals.filter((m) => m.day.startsWith(month)) }
        : await sb.rpc("pug_album", { p_month: month + "-01" });
      if (id !== albumNo || mode !== "diary") return;
      if (error) throw error;
      photos = data;
      if (!selected) selected = photos[0]?.day || month + "-01";
      $("dogCalendar").dataset.month = month;
      calendar();
      entries();
    } catch {
      if (id === albumNo && mode === "diary")
        $("dogEntries").textContent = "讀取失敗，請重新開啟狗糧日記。";
    }
  }
  function calendar() {
    const year = Number(month.slice(0, 4)),
      m = Number(month.slice(-2));
    const offset = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
    let html =
      Array.from("日一二三四五六")
        .map((t) => "<small>" + t + "</small>")
        .join("") + "<i></i>".repeat(offset);
    for (let n = 1; n <= new Date(Date.UTC(year, m, 0)).getUTCDate(); n++) {
      const date = month + "-" + String(n).padStart(2, "0"),
        list = photos.filter((x) => x.day === date);
      html += `<button data-day="${date}" aria-pressed="${selected === date}" class="${dog.today === date ? "today" : ""}" ${date > dog.today ? "disabled" : ""}><span>${n}</span>${list.length ? "<i>" + [...new Set(list.map((x) => x.role))].map((r) => "●").join("") + "</i>" : ""}</button>`;
    }
    $("dogCalendar").innerHTML = html;
    $("dogCalendar")
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.onclick = () => {
            selected = b.dataset.day;
            calendar();
            entries();
          }),
      );
  }
  function fillPhoto(img, p) {
    if (IS_DEMO) img.src = p.photo;
    else if (albumCache.has(p.id)) img.src = albumCache.get(p.id);
    else
      Pair.photo(p.photo)
        .then((src) => {
          if (!img.isConnected) return;
          img.src = src;
          albumCache.set(p.id, src);
          if (albumCache.size > 18)
            albumCache.delete(albumCache.keys().next().value);
        })
        .catch(() => (img.alt = "照片讀取失敗，請重新點選日期"));
  }
  function wall(parent) {
    const start = wallPage * 12,
      stop = start + 12;
    parent.innerHTML = `<p class="dog-hint">${photos.length ? "本月 " + photos.length + " 張 · 點照片看當天的文字與留言" : "這個月還沒有餵食照片。"}</p><div class="meal-wall"></div>`;
    const grid = parent.querySelector(".meal-wall");
    photoObserver = new IntersectionObserver(
      (rows) => {
        for (const row of rows)
          if (row.isIntersecting) {
            photoObserver.unobserve(row.target);
            const meal = photos.find((x) => x.id === row.target.dataset.id);
            if (meal) fillPhoto(row.target, meal);
          }
      },
      { root: $("petModal"), rootMargin: "120px" },
    );
    for (const p of photos.slice(start, stop)) {
      const b = document.createElement("button");
      b.innerHTML = `<img alt="${safe(name(p.role))}的照片"><small>${p.day.slice(-2)} 日 · ${humanTime(p.created_at)}</small>`;
      const img = b.querySelector("img");
      img.dataset.id = p.id;
      b.onclick = () => {
        selected = p.day;
        isWall = false;
        calendar();
        entries();
        const selectedCard = Array.from(parent.querySelectorAll("input"))
          .find((i) => i.dataset.id === p.id)
          ?.closest("article");
        selectedCard?.scrollIntoView({ block: "start" });
      };
      grid.append(b);
      photoObserver.observe(img);
    }
    if (photos.length > 12) {
      const nav = document.createElement("div");
      nav.className = "dog-month";
      nav.innerHTML = `<button ${start ? "" : "disabled"} aria-label="上一頁">‹</button>${wallPage + 1} / ${Math.ceil(photos.length / 12)}<button ${photos.length > stop ? "" : "disabled"} aria-label="下一頁">›</button>`;
      nav.firstElementChild.onclick = () => {
        wallPage--;
        entries();
      };
      nav.lastElementChild.onclick = () => {
        wallPage++;
        entries();
      };
      parent.append(nav);
    }
  }
  function entries() {
    photoObserver?.disconnect();
    const parent = $("dogEntries"),
      list = photos.filter((x) => x.day === selected);
    $("dogCalendar").hidden = isWall;
    $("dogByPhoto").setAttribute("aria-pressed", isWall);
    $("dogByDay").setAttribute("aria-pressed", !isWall);
    if (isWall) {
      wall(parent);
      return;
    }
    const drafts = new Map(
      Array.from(parent.querySelectorAll("input"), (i) => [
        i.dataset.id,
        i.value,
      ]),
    );
    const focused = document.activeElement?.dataset?.id;
    parent.innerHTML = `<p class="dog-hint">${selected.replaceAll("-", "/")} · ${list.length ? list.length + " 張照片" : "這天沒有餵食紀錄"}</p>`;
    for (const p of list) {
      const card = document.createElement("article"),
        hearted = p.hearts.includes(myRole);
      card.innerHTML = `<div class="dog-credit"><strong>${safe(name(p.role))}</strong> ${humanTime(p.created_at)}</div>
       <img alt="餵食照片" loading="lazy"><p>${safe(p.caption)}</p>
       <button class="dog-heart ${hearted ? "liked" : ""}" aria-pressed="${hearted}">${icon("heart")} ${p.hearts.length || "按愛心"}</button>
       ${p.comments.map((c) => `<p class="comment"><b>${safe(name(c.role))}</b> ${safe(c.body)}</p>`).join("")}
       <form><input maxlength="160" placeholder="留一句話…" required><button>送出</button></form>`;
      const input = card.querySelector("input");
      input.dataset.id = p.id;
      input.value = drafts.get(p.id) || "";
      card.querySelector(".dog-heart").onclick = async () => {
        if ((await command("heart", p.id)) && mode === "diary") loadAlbum();
      };
      card.querySelector("form").onsubmit = async (e) => {
        e.preventDefault();
        if (!input.value.trim()) return;
        if (
          (await command("comment", p.id, input.value.trim())) &&
          mode === "diary"
        ) {
          input.value = "";
          loadAlbum();
        }
      };
      parent.append(card);
      if (p.id === focused) input.focus({ preventScroll: true });
      const img = card.querySelector("img");
      fillPhoto(img, p);
    }
  }
  function call(on) {
    callMode = on;
    mount();
    if (on) {
      silence();
      cancelContact();
      if (!dog) read();
      else if (!scene) render();
    }
  }
  function tab(t) {
    if (t !== "pet") {
      silence();
      cancelContact();
      if (!callMode) scene?.stop();
      clearInterval(autoTimer);
      clearInterval(refreshTimer);
      clearTimeout(speechTimer);
      return;
    }
    mount();
    read();
    say();
    runLife();
  }
  function resume() {
    mount();
    if (active()) {
      read();
      say();
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      silence();
      cancelContact();
      scene?.stop();
    }
  });
  function reset() {
    ++readNo;
    clearTimeout(syncSoon);
    clearTimeout(playTimer);
    clearTimeout(ideaTimer);
    clearTimeout(speechTimer);
    clearInterval(refreshTimer);
    clearInterval(autoTimer);
    close();
    silence();
    cancelContact();
    serverOffset=0;
    dog = null;
    paintName();
    callMode = false;
    scene?.dispose();
    scene = null;
    for (const k of [
      "dogCanvas",
      "dogFX",
      "dogSpeech",
      "dogMood",
      "dogClean",
      "dogFood","lastMeal",
      "dogIdea",
      "dogAge",
      "dogFed",
    ])
      $(k).replaceChildren();
  }
  // Isolated sample state. No production session, network writes, or persistence.
  const demoInboxes = { fox: [], husky: [] };
  const demoWaiting = { fox: [], husky: [] };
  let sample,
    previewHour = 14;
  function demoStart() {
    const d = getTaipeiTodayStr();
    previewElapsed=Date.parse(d+"T08:00:00+08:00")-Date.now();
    demoInboxes[myRole] = alerts;
    sample = {
      pet_name: "柴柴",
      today: d,
      born: d,
      satiety_since:new Date(hungerClock()).toISOString(),
      last_double_at:null,
      hunger_pings:0,
      hiding: false,
      dirty: true,
      wardrobe: [],
      outfit: {},
      proposal: pick(state.tracks.filter((x) => !x.completed))?.id,
      revision: 1,
      coax: [],
      week_of: d,
    };
    $("demoBanner").innerHTML =
      '試玩　<button id="demoHunger">＋6 小時</button> · <button id="swapDemo">換小狐狸</button> · <button id="demoCall">模擬來電</button> · <button id="demoTime">夜晚</button>';
    // Preview ages the appetite only, without touching any account, clock or push subscription.
    function demoPing(){
      if(!dog || dog.fed.length===2 || satiety()>20 || previewHour>=23 || previewHour<8 || sample.hunger_pings>=2 || hungerClock()-(sample.sentAt||0)<21600000)return;
      sample.sentAt=hungerClock();sample.hunger_pings++;
      receiveAlert({id:'pet-'+sample.sentAt,kind:'shiba_hunger',title:satiety()===0?petName()+'快餓死了啦 🥹':petName()+'的肚子咕嚕叫了 🥹',body:'飽足只剩 '+satiety()+'%！今天誰要分我一張照片吃呀？',tab:'pet',created_at:new Date().toISOString()});
    }
    $("demoHunger").onclick=()=>{
      if(!dog)return;
      previewElapsed+=21600000;
      sample.revision++;
      dog=demoDog();
      if(mode==="feed")close();
      cancelContact();render();say();demoPing();
    };
    $("demoTime").onclick = () => {
      previewHour = previewHour === 14 ? 23 : 14;
      $("demoTime").textContent = previewHour === 14 ? "夜晚" : "白天";
      render();
      say();demoPing();
    };
    document.querySelectorAll("[data-face]").forEach((img) => {
      img.src = $("appShell").querySelector("header img").src;
      img.style.objectFit = "contain";
    });
    $("swapDemo").onclick = () => {
      if (pending) return;
      if (mode) close();
      demoInboxes[myRole] = alerts;
      myRole = other();
      alerts = demoInboxes[myRole];
      paintAlerts();
      while (demoWaiting[myRole].length) receiveAlert(demoWaiting[myRole].shift());
      $("swapDemo").textContent = "換" + name(other());
      renderAll();
      read();
    };
    $("demoCall").onclick = () =>
      showIncomingCallBanner({
        title: name(other()) + " 正在呼叫你！",
        body: "快來看"+petName()+"！",
      });
  }
  function demoDog() {
    sample.today=new Date(hungerClock()+8*3600000).toISOString().slice(0,10);
    return {
      ...structuredClone(sample),
      balance: state.profiles[myRole].points,
      fed: [
        ...new Set(
          demo.meals.filter((x) => x.day === sample.today).map((x) => x.role),
        ),
      ],
      favorite:
        demo.scores.fox === demo.scores.husky
          ? null
          : demo.scores.fox > demo.scores.husky
            ? "fox"
            : "husky",
    };
  }
  async function demoAction(k, v, text, file) {
    const role = myRole,
      created_at = new Date(hungerClock()).toISOString(),
      p = demo.meals.find((x) => x.id === v);
    if (k === "rename") {
      if (sample.pet_name !== text && sample.pet_name !== v) throw Error("對方剛改了名字，請重新開啟取名視窗。");
      sample.pet_name = v;
    }
    if (k === "feed") {
      const fedToday=demoDog().fed;
      demo.meals.unshift({
        id: String(Date.now()),
        created_at,
        role,
        photo: await Pair.asData(file),
        day: sample.today,
        hearts: [],
        caption: text,
        comments: [],
      });
      sample.last_meal = sample.today;
      if(!fedToday.includes(role)){
        const recipient = role === "fox" ? "husky" : "fox";
        demoWaiting[recipient].push({
          id:"meal-"+role+"-"+sample.today, tab:"pet",kind:"shiba_feed",
          title:name(role)+"剛剛餵了"+sample.pet_name+"吃飯！🐾",
          body:fedToday.length ? "今天你們都餵過啦，兩份飯都吃光光了！" : "換你加菜囉！再餵一張照片，飽足度就能補到 100%。",
          created_at:new Date().toISOString()
        });
        sample.last_fed_at=created_at;
        if(fedToday.length===1)sample.last_double_at=created_at;
        sample.hunger_pings=0;sample.sentAt=0;
      }
    }
    if (k === "comment") p.comments.push({ body: text, role, created_at });
    if (k === "heart")
      p.hearts = p.hearts.includes(role)
        ? p.hearts.filter((x) => x !== role)
        : [...p.hearts, role];
    if (["clean", "disc", "ball"].includes(k)) {
      demo.scores[role] += k === "clean" ? 2 : 1;
      if (k === "clean") sample.dirty = false;
    }
    if (["buy", "wear", "remove"].includes(k)) {
      const [, , slot, cost] = goods.find((x) => x[0] === v);
      if (k === "buy" && !sample.wardrobe.includes(v)) {
        if (state.profiles[role].points < cost) throw Error("愛心點數還不夠喔");
        state.profiles[role].points -= cost;
        sample.wardrobe.push(v);
        renderAll();
      }
      if (k === "remove") delete sample.outfit[slot];
      else sample.outfit[slot] = v;
    }
    sample.revision++;
    return demoDog();
  }
  return {
    tab,
    call,
    play,
    guide,
    rename,
    feed,
    shop,
    diary,
    invite,
    reset,
    close,
    read,
    sync,
    resume,
    demoStart,
    busy: () => pending,
  };
})();
