import * as audio from "./drive-audio.js";
import * as radio from "./drive-radio.js";


const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"];

const $ = (id) => document.getElementById(id);

function h(tag, props, kids) {
  const e = document.createElement(tag);
  if (props) {
    for (const k of Object.keys(props)) {
      if (k === "class") e.className = props[k];
      else if (k === "text") e.textContent = props[k];
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), props[k]);
      else e.setAttribute(k, props[k]);
    }
  }
  if (kids) {
    for (const c of kids) if (c) e.appendChild(c);
  }
  return e;
}

function fmtSize(bytes) {
  if (!bytes) return "";
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1).replace(".", ",") + " MB";
  return Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function armConfirm(btn, idleLabel, action) {
  let timer = null;
  btn.addEventListener("click", () => {
    if (btn.getAttribute("data-armed") === "1") {
      clearTimeout(timer);
      btn.setAttribute("data-armed", "0");
      btn.textContent = idleLabel;
      action();
      return;
    }
    btn.setAttribute("data-armed", "1");
    btn.textContent = "Biztosan?";
    timer = setTimeout(() => {
      btn.setAttribute("data-armed", "0");
      btn.textContent = idleLabel;
    }, 3000);
  });
}

export function initMediaUi(opts) {
  const db = opts.db;
  const character = opts.character;
  let open = false;
  let opener = null;
  let tab = "music";
  let previewT = 0;

  const modal = $("media-modal");
  const status = $("media-status");
  const tabs = { music: $("tab-music"), clips: $("tab-clips"), avatar: $("tab-avatar") };
  const panels = { music: $("panel-music"), clips: $("panel-clips"), avatar: $("panel-avatar") };

  function setStatus(msg, isErr) {
    status.textContent = msg || "";
    status.className = isErr ? "media-status err" : "media-status";
  }

  function selectTab(name) {
    tab = name;
    for (const k of Object.keys(tabs)) {
      const active = k === name;
      tabs[k].setAttribute("aria-selected", active ? "true" : "false");
      tabs[k].setAttribute("tabindex", active ? "0" : "-1");
      panels[k].hidden = !active;
    }
    setStatus("");
    if (name === "music") renderMusic();
    if (name === "clips") renderClips();
    if (name === "avatar") renderAvatar();
  }

  function openModal(fromEl) {
    if (open) return;
    open = true;
    opener = fromEl || null;
    modal.hidden = false;
    if (opts.onOpen) opts.onOpen();
    selectTab(tab);
    try {
      $("media-close").focus({ preventScroll: true });
    } catch (e) {
    }
  }

  function closeModal() {
    if (!open) return;
    open = false;
    modal.hidden = true;
    audio.stopVoice();
    if (opts.onClose) opts.onClose();
    if (opener && opener.focus) {
      try {
        opener.focus({ preventScroll: true });
      } catch (e) {
      }
    }
  }


  function renderMusic() {
    const list = $("music-list");
    list.textContent = "";
    const tracks = radio.getTracks();
    if (tracks.length === 0) {
      list.appendChild(h("li", { class: "empty", text: "Még nincs feltöltött zene. A SZINTI FM zene nélkül is szól." }));
      return;
    }
    const own = tracks.filter((t) => !t.bundled);
    tracks.forEach((t) => {
      const idx = own.findIndex((o) => o.id === t.id);
      const li = h("li", { class: "media-item" });
      li.appendChild(h("span", { class: "mi-name", text: t.name }));
      li.appendChild(h("span", { class: "mi-size", text: t.bundled ? "beépített" : fmtSize(t.size) }));
      if (!t.bundled) {
        const up = h("button", { type: "button", "aria-label": "Feljebb: " + t.name, text: "▲" });
        up.disabled = idx <= 0;
        up.addEventListener("click", async () => {
          await radio.moveTrack(t.id, -1);
          renderMusic();
        });
        const down = h("button", { type: "button", "aria-label": "Lejjebb: " + t.name, text: "▼" });
        down.disabled = idx < 0 || idx >= own.length - 1;
        down.addEventListener("click", async () => {
          await radio.moveTrack(t.id, 1);
          renderMusic();
        });
        const del = h("button", { type: "button", class: "danger", "aria-label": "Törlés: " + t.name, text: "Törlés" });
        armConfirm(del, "Törlés", async () => {
          await radio.removeTrack(t.id);
          setStatus(t.name + " törölve.");
          renderMusic();
        });
        li.appendChild(up);
        li.appendChild(down);
        li.appendChild(del);
      }
      list.appendChild(li);
    });
  }

  async function addMusicFiles(files) {
    const arr = Array.prototype.slice.call(files || []);
    if (arr.length === 0) return;
    let ok = 0;
    const errors = [];
    for (const f of arr) {
      const res = await radio.addTrack(f);
      if (res.ok) ok += 1;
      else errors.push(res.error);
    }
    await radio.reloadTracks();
    renderMusic();
    if (errors.length) setStatus((ok ? ok + " fájl hozzáadva. " : "") + errors.join(" "), true);
    else setStatus(ok + " zene hozzáadva.");
  }

  const drop = $("music-drop");
  const musicInput = $("music-input");
  drop.addEventListener("click", () => musicInput.click());
  drop.addEventListener("keydown", (e) => {
    if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      musicInput.click();
    }
  });
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.className = "drop over";
  });
  drop.addEventListener("dragleave", () => {
    drop.className = "drop";
  });
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.className = "drop";
    addMusicFiles(e.dataTransfer && e.dataTransfer.files);
  });
  musicInput.addEventListener("change", () => {
    addMusicFiles(musicInput.files);
    musicInput.value = "";
  });


  const OPT_LABELS = [
    ["caption", "Felirat"],
    ["duck", "Auto-ducking"],
    ["echo", "Komoly echo"],
    ["tts", "TTS"]
  ];

  function renderClips() {
    const root = $("clips-list");
    root.textContent = "";
    for (const key of audio.CLIP_KEYS) {
      const meta = audio.CLIP_META[key];
      const info = audio.clipInfo(key);
      const row = h("div", { class: "clip-row" });
      row.appendChild(
        h("div", { class: "clip-head" }, [
          h("b", { text: meta.label }),
          h("span", { class: "clip-count", text: info.length ? info.length + " klip" : "nincs klip (TTS / szinti)" })
        ])
      );
      if (meta.hint) {
        row.appendChild(h("div", { class: "clip-files", text: meta.hint }));
      }
      if (info.length) {
        row.appendChild(h("div", { class: "clip-files", text: info.map((i) => i.name).join(", ") }));
      }

      const fileInput = h("input", { type: "file", accept: "audio/*", multiple: "multiple", hidden: "hidden" });
      fileInput.addEventListener("change", async () => {
        const files = Array.prototype.slice.call(fileInput.files || []);
        fileInput.value = "";
        let ok = 0;
        const errors = [];
        for (const f of files) {
          const res = await audio.addClip(db, key, f);
          if (res.ok) ok += 1;
          else errors.push(res.error);
        }
        renderClips();
        if (errors.length) setStatus((ok ? ok + " klip hozzáadva. " : "") + errors.join(" "), true);
        else if (ok) setStatus(meta.label + ": " + ok + " klip hozzáadva.");
      });

      const test = h("button", { type: "button", text: "Teszt" });
      test.addEventListener("click", () => {
        audio.unlock();
        if (audio.isMuted()) {
          setStatus("A hang némítva van, kapcsold vissza a fejlécben.", true);
          return;
        }
        const r = audio.playVoice(key, { force: true });
        setStatus(r ? meta.label + ": lejátszás (" + (r.kind === "clip" ? "klip" : r.kind === "tts" ? "TTS" : "szinti") + ")." : "Nem sikerült lejátszani.", !r);
      });
      const add = h("button", { type: "button", text: "Hozzáad" });
      add.addEventListener("click", () => fileInput.click());
      const del = h("button", { type: "button", class: "danger", text: "Töröl" });
      armConfirm(del, "Töröl", async () => {
        await audio.removeClips(db, key);
        setStatus(meta.label + ": a saját klipek törölve.");
        renderClips();
      });
      const actions = [test, add, del, fileInput];
      if (key === "tailgater_rage") {
        const honk = h("button", { type: "button", text: "Duda teszt" });
        honk.addEventListener("click", () => {
          audio.unlock();
          if (audio.isMuted()) {
            setStatus("A hang némítva van, kapcsold vissza a fejlécben.", true);
            return;
          }
          const played = audio.tailgaterHonk();
          setStatus(played ? "Dupla duda lejátszva." : "A duda még pihen, próbáld újra egy pillanat múlva.", !played);
        });
        actions.splice(1, 0, honk);
      }
      row.appendChild(h("div", { class: "clip-actions" }, actions));

      const o = audio.getClipOpts(key);
      const optBox = h("div", { class: "clip-opts" });
      for (const pair of OPT_LABELS) {
        const cb = h("input", { type: "checkbox" });
        cb.checked = !!o[pair[0]];
        cb.addEventListener("change", () => audio.setClipOpt(key, pair[0], cb.checked));
        optBox.appendChild(h("label", {}, [cb, h("span", { text: " " + pair[1] })]));
      }
      row.appendChild(optBox);
      root.appendChild(row);
    }
  }


  function renderAvatar() {
    $("avatar-info").textContent = character.hasPhoto()
      ? "Saját fotó van beállítva (cover vágás, élő effektekkel)."
      : "A rajzolt alapkarakter van használatban.";
  }

  async function setAvatarFile(file) {
    if (!file) return;
    if (AVATAR_TYPES.indexOf(file.type) < 0) {
      setStatus("Csak PNG, JPG vagy WebP kép tölthető fel.", true);
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setStatus("A kép túl nagy (max 8 MB).", true);
      return;
    }
    const okLoad = await character.setPhoto(file);
    if (!okLoad) {
      setStatus("A képet nem sikerült betölteni.", true);
      await character.setPhoto(null);
      return;
    }
    try {
      await db.put("avatar", { id: 1, name: file.name, type: file.type, blob: file });
    } catch (e) {
      setStatus("A kép betöltve, de a tartós mentés nem sikerült.", true);
      renderAvatar();
      return;
    }
    setStatus("Karakterkép beállítva.");
    renderAvatar();
    if (opts.onAvatarChange) opts.onAvatarChange();
  }

  const avatarInput = $("avatar-input");
  $("avatar-pick").addEventListener("click", () => avatarInput.click());
  avatarInput.addEventListener("change", () => {
    const f = avatarInput.files && avatarInput.files[0];
    avatarInput.value = "";
    setAvatarFile(f);
  });
  $("avatar-reset").addEventListener("click", async () => {
    await character.setPhoto(null);
    try {
      await db.remove("avatar", 1);
    } catch (e) {
    }
    setStatus("Visszaállítva a rajzolt karakterre.");
    renderAvatar();
    if (opts.onAvatarChange) opts.onAvatarChange();
  });


  $("media-open").addEventListener("click", (e) => openModal(e.currentTarget));
  $("media-close").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  for (const k of Object.keys(tabs)) {
    tabs[k].addEventListener("click", () => selectTab(k));
  }

  modal.addEventListener("keydown", (e) => {
    if (e.code === "Escape") {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.code !== "Tab") return;
    const items = Array.prototype.slice
      .call(modal.querySelectorAll("button, input, [tabindex]"))
      .filter((el) => !el.disabled && el.getAttribute("tabindex") !== "-1" && el.type !== "file" && !el.closest("[hidden]"));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  function tickPreview(dt) {
    if (!open || tab !== "avatar") return;
    previewT += dt;
    const cv = $("avatar-preview");
    const c = cv.getContext("2d");
    const mouth = Math.max(0, Math.sin(previewT * 9)) * Math.abs(Math.sin(previewT * 2.3));
    character.drawFull(c, cv.width, cv.height, { t: previewT, mouth, sweat: 0.5, anger: 0.4 + Math.sin(previewT * 2) * 0.3, serious: Math.floor(previewT / 3) % 2 === 1 });
  }

  return { tickPreview, isOpen: () => open, close: closeModal, refresh: () => (tab === "music" ? renderMusic() : null) };
}
