// =========================================================
// ONLINE CHAT-ER JONNO TOMAR FIREBASE CONFIG EKHANE BOSAO
// =========================================================
const firebaseConfig = {
  apiKey: "AIzaSyDmD5HstP6JaybLsHG_Shua1w4X47UewYs",
  authDomain: "my-chat-9e35f.firebaseapp.com",
  databaseURL: "https://my-chat-9e35f-default-rtdb.firebaseio.com/",
  projectId: "my-chat-9e35f",
  storageBucket: "my-chat-9e35f.firebasestorage.app",
  messagingSenderId: "393785076998",
  appId: "1:393785076998:web:cbf5d226ec43aeab3ec287"
};

let db = null;
let isOnline = false;

try {
  if (typeof firebase !== "undefined" && firebaseConfig.apiKey && firebaseConfig.apiKey !== "YOUR_API_KEY") {
    firebase.initializeApp(firebaseConfig);
    db = firebase.database();
    isOnline = true;
  }
} catch (err) {
  console.warn("Running in local mode:", err);
}

// ==================== SAFE HELPERS ====================
const $ = id => document.getElementById(id);
const sanitizeId = raw => (raw || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
const getTime = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const escapeHTML = str => String(str || "").replace(/[&<>'"]/g, t => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
}[t]));

// ==================== APP STATE ====================
let currentUser = JSON.parse(localStorage.getItem("mc_user")) || null;
let darkMode = JSON.parse(localStorage.getItem("mc_dark")) || false;
let pinnedRooms = JSON.parse(localStorage.getItem("mc_pinned")) || [];
let deletedForMe = JSON.parse(localStorage.getItem("mc_del_me")) || [];
let starredMsgs = JSON.parse(localStorage.getItem("mc_starred")) || [];
let localChats = JSON.parse(localStorage.getItem("mc_local_chats")) || {};
let localMsgs = JSON.parse(localStorage.getItem("mc_local_msgs")) || {};
let localStatuses = JSON.parse(localStorage.getItem("mc_local_statuses")) || {};
let wallpaperIdx = Number(localStorage.getItem("mc_wp")) || 0;

let userChatsList = [];
let currentFilter = "all";
let activeRoomId = null;
let activeChatMeta = null;
let activeRoomMessages = {};
let selectedMsgKey = null;
let replyTarget = null;
let editTargetKey = null;
let statusBgColor = "#6366f1";
let pendingStatusPhoto = null;

let messagesRef = null;
let presenceRef = null;
let typingRef = null;
let typingTimer = null;
let statusTimer = null;
let mediaRecorder = null;
let audioChunks = [];

// ==================== INIT ====================
function initApp() {
  applyTheme();
  applyWallpaper();

  if (!currentUser) {
    $("authScreen").classList.remove("hidden");
    $("homeScreen").classList.add("hidden");
    $("chatScreen").classList.add("hidden");
  } else {
    $("authScreen").classList.add("hidden");
    startSession();
  }
}

// ==================== 1. FIRST-TIME LOGIN ====================
function registerUser() {
  const name = $("loginName").value.trim();
  const id = sanitizeId($("loginId").value);
  if (!name || !id) return alert("Tomar naam ar ekta unique ID likho!");

  currentUser = {
    id: id,
    name: name,
    about: "Hey! I am using My-Chat.",
    dp: "",
    showLastSeen: true,
    readReceipts: true
  };

  localStorage.setItem("mc_user", JSON.stringify(currentUser));
  $("authScreen").classList.add("hidden");
  startSession();
}

function startSession() {
  $("homeScreen").classList.remove("hidden");
  updateProfileUI();

  if (isOnline && db) {
    setupOnlinePresence();
    db.ref("userChats/" + currentUser.id).on("value", snap => {
      userChatsList = Object.values(snap.val() || {});
      renderChatList();
    });
    listenStatuses();
  } else {
    userChatsList = Object.values(localChats);
    renderChatList();
    renderStatuses(localStatuses);
  }
}

function setupOnlinePresence() {
  const uRef = db.ref("users/" + currentUser.id);
  db.ref(".info/connected").on("value", snap => {
    if (snap.val() === true) {
      uRef.onDisconnect().update({ online: false, lastSeen: getTime() });
      uRef.update({
        id: currentUser.id,
        name: currentUser.name,
        about: currentUser.about,
        dp: currentUser.dp || "",
        showLastSeen: currentUser.showLastSeen !== false,
        online: true
      });
    }
  });
}

// ==================== 2. HOME CHAT LIST ====================
function setChatFilter(type) {
  currentFilter = type;
  ["all", "unread", "groups"].forEach(f => {
    const el = $("chip-" + f);
    if (el) el.classList.toggle("active", f === type);
  });
  renderChatList();
}

function renderChatList() {
  const listEl = $("chatList");
  const emptyEl = $("emptyChatState");
  const query = ($("searchInput").value || "").toLowerCase();

  const sorted = [...userChatsList].sort((a, b) => {
    const aPin = pinnedRooms.includes(a.roomId) ? 1 : 0;
    const bPin = pinnedRooms.includes(b.roomId) ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    return (b.timestamp || 0) - (a.timestamp || 0);
  });

  const filtered = sorted.filter(c => {
    const matchName = (c.name || "").toLowerCase().includes(query);
    if (!matchName) return false;
    if (currentFilter === "unread") return (c.unread || 0) > 0;
    if (currentFilter === "groups") return c.isGroup === true;
    return true;
  });

  listEl.innerHTML = "";
  emptyEl.classList.toggle("hidden", filtered.length > 0);

  filtered.forEach(chat => {
    const isPinned = pinnedRooms.includes(chat.roomId);
    const div = document.createElement("div");
    div.className = "chat-item";
    div.onclick = () => openChat(chat);
    const avStyle = chat.dp ? `background-image:url('${chat.dp}')` : "";
    const avText = chat.dp ? "" : escapeHTML((chat.name || "?")[0].toUpperCase());

    div.innerHTML = `
      <div class="avatar" style="${avStyle}">${avText}</div>
      <div class="item-info">
        <div class="item-top">
          <h4>${escapeHTML(chat.name)} ${isPinned ? '<span class="pin-tag">📌</span>' : ""}</h4>
          <span class="item-time">${chat.time || ""}</span>
        </div>
        <div class="item-bottom">
          <p>${escapeHTML(chat.lastMsg || "Tap to start chatting")}</p>
          ${chat.unread > 0 ? `<span class="unread-badge">${chat.unread}</span>` : ""}
        </div>
      </div>
    `;
    listEl.appendChild(div);
  });
}

// ==================== 3. NEW CHAT / GROUP ====================
function openNewChatModal() {
  $("newChatModal").classList.remove("hidden");
  $("friendIdInput").value = "";
  $("groupNameInput").value = "";
  $("groupCodeInput").value = "";
  $("isGroupCheck").checked = false;
  toggleGroupInputs();
}

function closeNewChatModal() {
  $("newChatModal").classList.add("hidden");
}

function toggleGroupInputs() {
  const isGroup = $("isGroupCheck").checked;
  $("modalTitle").innerText = isGroup ? "Create / Join Group" : "New Chat";
  $("directChatInputs").classList.toggle("hidden", isGroup);
  $("groupChatInputs").classList.toggle("hidden", !isGroup);
}

function startNewChat() {
  const isGroup = $("isGroupCheck").checked;

  if (!isGroup) {
    const fid = sanitizeId($("friendIdInput").value);
    if (!fid || fid === currentUser.id) return alert("Bondhur sothik User ID likho!");

    if (isOnline && db) {
      db.ref("users/" + fid).once("value").then(snap => {
        if (!snap.exists()) return alert("Ei ID-te kono account khola nei! Bondhuke age account khulte bolo.");
        const f = snap.val();
        const roomId = [currentUser.id, fid].sort().join("_");
        const entry = { roomId, partnerId: fid, name: f.name, dp: f.dp || "", isGroup: false, lastMsg: "", time: "", timestamp: Date.now(), unread: 0 };
        db.ref(`userChats/${currentUser.id}/${roomId}`).update(entry);
        db.ref(`userChats/${fid}/${roomId}`).update({ roomId, partnerId: currentUser.id, name: currentUser.name, dp: currentUser.dp || "", isGroup: false, timestamp: Date.now() });
        closeNewChatModal();
        openChat(entry);
      });
    } else {
      const roomId = "local_" + fid;
      const entry = { roomId, partnerId: fid, name: $("friendIdInput").value.trim(), isGroup: false, lastMsg: "", time: "", timestamp: Date.now(), unread: 0 };
      localChats[roomId] = entry;
      localStorage.setItem("mc_local_chats", JSON.stringify(localChats));
      userChatsList = Object.values(localChats);
      renderChatList();
      closeNewChatModal();
      openChat(entry);
    }
  } else {
    const gName = $("groupNameInput").value.trim();
    const gCode = sanitizeId($("groupCodeInput").value);
    if (!gName || !gCode) return alert("Group Name ar Code dutoi dao!");
    const roomId = "group_" + gCode;
    const entry = { roomId, name: gName, isGroup: true, lastMsg: "Group joined", time: getTime(), timestamp: Date.now(), unread: 0 };

    if (isOnline && db) {
      db.ref(`userChats/${currentUser.id}/${roomId}`).update(entry);
    } else {
      localChats[roomId] = entry;
      localStorage.setItem("mc_local_chats", JSON.stringify(localChats));
      userChatsList = Object.values(localChats);
      renderChatList();
    }
    closeNewChatModal();
    openChat(entry);
  }
}

// ==================== 4. CHAT SCREEN ====================
function openChat(meta) {
    if (messagesRef) { messagesRef.off(); messagesRef = null; }
  if (presenceRef) { presenceRef.off(); presenceRef = null; }
  if (typingRef) { typingRef.off(); typingRef = null; }
  if (isOnline && db && meta && meta.roomId) {
    db.ref("messages/" + meta.roomId).off();
  }
  $("chatBox").innerHTML = "";
  lastChatSearch = "";
  seenSentKeys.clear();

  activeRoomId = meta.roomId;
  activeChatMeta = meta;

  activeRoomId = meta.roomId;
  activeChatMeta = meta;
  cancelReplyOrEdit();

  $("chatDropdown").classList.add("hidden");
  $("chatSearchBar").classList.add("hidden");
  $("chatSearchInput").value = "";
  $("emojiBar").classList.add("hidden");
  $("pinMenuBtn").innerText = pinnedRooms.includes(activeRoomId) ? "Unpin Chat" : "Pin Chat";

  $("activeChatName").innerText = meta.name;
  const av = $("activeChatAvatar");
  if (meta.dp) {
    av.style.backgroundImage = `url('${meta.dp}')`;
    av.innerText = "";
  } else {
    av.style.backgroundImage = "";
    av.innerText = (meta.name || "?")[0].toUpperCase();
  }

  $("homeScreen").classList.add("hidden");
  $("chatScreen").classList.remove("hidden");

  if (isOnline && db) {
    db.ref(`userChats/${currentUser.id}/${activeRoomId}/unread`).set(0);
    messagesRef = db.ref("messages/" + activeRoomId);
    messagesRef.on("value", snap => {
      activeRoomMessages = snap.val() || {};
      renderMessages();
    });
    setupChatPresence(meta);
  } else {
    activeRoomMessages = localMsgs[activeRoomId] || {};
    $("activeChatStatus").innerText = meta.isGroup ? "Group chat (Offline mode)" : "Offline mode";
    $("activeChatStatus").classList.remove("online-text");
    renderMessages();
  }
}

function setupChatPresence(meta) {
  const stEl = $("activeChatStatus");
  let base = meta.isGroup ? "Group chat" : "offline";
  let isPartnerOnline = false;

  if (!meta.isGroup && meta.partnerId) {
    presenceRef = db.ref("users/" + meta.partnerId);
    presenceRef.on("value", snap => {
      const u = snap.val() || {};
      if (u.showLastSeen === false) {
        isPartnerOnline = false;
        base = "";
      } else {
        isPartnerOnline = u.online === true;
        base = isPartnerOnline ? "online" : (u.lastSeen ? "last seen " + u.lastSeen : "offline");
      }
      stEl.innerText = base;
      stEl.classList.toggle("online-text", isPartnerOnline);
    });
  } else {
    stEl.innerText = base;
    stEl.classList.remove("online-text");
  }

  typingRef = db.ref("typing/" + activeRoomId);
  typingRef.on("value", snap => {
    const data = snap.val() || {};
    const typ = Object.entries(data).some(([uid, v]) => uid !== currentUser.id && v === true);
    stEl.innerText = typ ? "typing..." : base;
    stEl.classList.toggle("online-text", typ || isPartnerOnline);
  });
}

function closeChat() {
  if (messagesRef) { messagesRef.off(); messagesRef = null; }
  if (presenceRef) { presenceRef.off(); presenceRef = null; }
  if (typingRef) { typingRef.off(); typingRef = null; }
  if (isOnline && db && activeRoomId) {
    db.ref(`typing/${activeRoomId}/${currentUser.id}`).remove();
  }
  activeRoomId = null;
  activeChatMeta = null;
  $("chatScreen").classList.add("hidden");
  $("homeScreen").classList.remove("hidden");
}

let lastChatSearch = "";

function buildMessageHTML(key, msg, mine) {
  const isStarred = starredMsgs.some(s => s.key === key && s.roomId === activeRoomId);
  let bodyHTML = "";

  if (activeChatMeta && activeChatMeta.isGroup && !mine) {
    bodyHTML += `<div class="sender-tag">${escapeHTML(msg.senderName)}</div>`;
  }
  if (msg.replyTo && !msg.deleted) {
    bodyHTML += `<div class="quoted-box"><strong>${escapeHTML(msg.replyTo.sender)}</strong><div>${escapeHTML(msg.replyTo.text)}</div></div>`;
  }
  if (msg.deleted) {
    bodyHTML += `<div>This message was deleted</div>`;
  } else {
    if (msg.image) bodyHTML += `<img class="chat-img" src="${msg.image}" alt="Photo" />`;
    if (msg.audio) bodyHTML += `<audio class="chat-audio" controls src="${msg.audio}"></audio>`;
    if (msg.text) bodyHTML += `<div>${escapeHTML(msg.text)}</div>`;
  }

  bodyHTML += `
    <div class="msg-meta">
      ${isStarred ? "<span>★</span>" : ""}
      ${msg.edited && !msg.deleted ? "<span>edited</span>" : ""}
      <span>${msg.time || ""}</span>
      ${mine && !msg.deleted ? `<span class="ticks ${msg.seen ? "seen" : ""}">&#10003;&#10003;</span>` : ""}
    </div>
    ${msg.reaction && !msg.deleted ? `<span class="reaction-pill">${msg.reaction}</span>` : ""}
  `;
  return bodyHTML;
}

const seenSentKeys = new Set();

function renderMessages() {
  const box = $("chatBox");
  const q = ($("chatSearchInput").value || "").toLowerCase();
  if (q !== lastChatSearch) {
    box.innerHTML = "";
    lastChatSearch = q;
  }

  const existingMap = new Map();
  Array.from(box.children).forEach(el => {
    const k = el.dataset.key;
    if (!k || existingMap.has(k)) el.remove();
    else existingMap.set(k, el);
  });

  const validKeys = new Set();
  const unseenKeys = [];
  let addedNew = false;

  Object.entries(activeRoomMessages).forEach(([key, msg]) => {
    if (!msg || deletedForMe.includes(activeRoomId + "_" + key)) return;
    if (q && !(msg.text || "").toLowerCase().includes(q)) return;

    validKeys.add(key);
    const mine = msg.senderId === currentUser.id;
    const seenTrackKey = activeRoomId + "_" + key;

    if (isOnline && db && !mine && !msg.seen && !seenSentKeys.has(seenTrackKey) && currentUser.readReceipts !== false) {
      seenSentKeys.add(seenTrackKey);
      unseenKeys.push(key);
    }

    const cls = `message ${mine ? "sent" : "received"}${msg.deleted ? " deleted" : ""}${msg.reaction ? " has-react" : ""}`;
    const isStarred = starredMsgs.some(s => s.key === key && s.roomId === activeRoomId);
    const sig = `${msg.text || ""}|${msg.seen}|${msg.edited}|${msg.deleted}|${msg.reaction || ""}|${isStarred}`;

    let div = existingMap.get(key);
    if (!div) {
      div = document.createElement("div");
      div.dataset.key = key;
      div.dataset.sig = sig;
      div.className = cls;
            div.onclick = e => {
        if (e.target.closest("audio")) return;
        openActionSheet(key);
      };

      div.innerHTML = buildMessageHTML(key, msg, mine);
      box.appendChild(div);
      addedNew = true;
    } else if (div.dataset.sig !== sig) {
      div.dataset.sig = sig;
      div.className = cls;
      div.innerHTML = buildMessageHTML(key, msg, mine);
    }
  });

  existingMap.forEach((el, k) => {
    if (!validKeys.has(k)) el.remove();
  });

  if (addedNew) {
    box.scrollTop = box.scrollHeight;
  }

  if (unseenKeys.length > 0 && activeRoomId) {
    const roomIdNow = activeRoomId;
    setTimeout(() => {
      const updates = {};
      unseenKeys.forEach(k => { updates[`${k}/seen`] = true; });
      db.ref("messages/" + roomIdNow).update(updates);
    }, 150);
  }
}


// ==================== 5. SEND TEXT, PHOTO & VOICE ====================
function handleTyping() {
  if (!isOnline || !db || !activeRoomId) return;
  const r = db.ref(`typing/${activeRoomId}/${currentUser.id}`);
  r.set(true);
  r.onDisconnect().remove();
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => r.remove(), 1500);
}

let isSending = false;
let lastSentText = "";
let lastSentAt = 0;

function sendMessage() {
  if (isSending) return;
  const input = $("msgInput");
  const text = input.value.trim();
  if (!text || !activeRoomId) return;

  const now = Date.now();
  if (!editTargetKey && text === lastSentText && now - lastSentAt < 2000) {
    input.value = "";
    return;
  }

  isSending = true;
  input.value = "";
  setTimeout(() => { isSending = false; }, 600);

  if (editTargetKey) {
    if (isOnline && db) {
      db.ref(`messages/${activeRoomId}/${editTargetKey}`).update({ text: text, edited: true });
    } else if (localMsgs[activeRoomId] && localMsgs[activeRoomId][editTargetKey]) {
      localMsgs[activeRoomId][editTargetKey].text = text;
      localMsgs[activeRoomId][editTargetKey].edited = true;
      localStorage.setItem("mc_local_msgs", JSON.stringify(localMsgs));
      activeRoomMessages = localMsgs[activeRoomId];
      renderMessages();
    }
    cancelReplyOrEdit();
    return;
  }

  lastSentText = text;
  lastSentAt = now;
  pushMessagePayload({ text: text }, text);
  cancelReplyOrEdit();
}



function pushMessagePayload(extra, previewText) {
  const time = getTime();
  const timestamp = Date.now();
  const payload = Object.assign({
    senderId: currentUser.id,
    senderName: currentUser.name,
    text: "",
    time: time,
    timestamp: timestamp,
    seen: false
  }, extra);

  if (replyTarget) payload.replyTo = replyTarget;

  if (isOnline && db) {
    db.ref("messages/" + activeRoomId).push(payload);
    db.ref(`userChats/${currentUser.id}/${activeRoomId}`).update({ lastMsg: previewText, time, timestamp });

    if (activeChatMeta && !activeChatMeta.isGroup && activeChatMeta.partnerId) {
      const fRef = db.ref(`userChats/${activeChatMeta.partnerId}/${activeRoomId}`);
      fRef.once("value").then(s => {
        const prev = (s.val() && s.val().unread) || 0;
        fRef.update({
          roomId: activeRoomId,
          partnerId: currentUser.id,
          name: currentUser.name,
          dp: currentUser.dp || "",
          isGroup: false,
          lastMsg: previewText,
          time,
          timestamp,
          unread: prev + 1
        });
      });
    }
    db.ref(`typing/${activeRoomId}/${currentUser.id}`).remove();
  } else {
    if (!localMsgs[activeRoomId]) localMsgs[activeRoomId] = {};
    localMsgs[activeRoomId]["m_" + timestamp] = payload;
    localStorage.setItem("mc_local_msgs", JSON.stringify(localMsgs));
    if (localChats[activeRoomId]) {
      localChats[activeRoomId].lastMsg = previewText;
      localChats[activeRoomId].time = time;
      localChats[activeRoomId].timestamp = timestamp;
      localStorage.setItem("mc_local_chats", JSON.stringify(localChats));
      userChatsList = Object.values(localChats);
      renderChatList();
    }
    activeRoomMessages = localMsgs[activeRoomId];
    renderMessages();
  }
}

function compressImage(file, maxSize, callback) {
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      let w = img.width, h = img.height;
      if (w > h && w > maxSize) { h = (h * maxSize) / w; w = maxSize; }
      else if (h > maxSize) { w = (w * maxSize) / h; h = maxSize; }
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL("image/jpeg", 0.65));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function sendPhotoMessage(e) {
  const file = e.target.files[0];
  if (!file || !activeRoomId) return;
  compressImage(file, 460, dataUrl => {
    pushMessagePayload({ image: dataUrl }, "📷 Photo");
  });
  e.target.value = "";
}

function openAudioFallback(input) {
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "audio/*";
  picker.setAttribute("capture", "microphone");
  picker.onchange = e => {
    const file = e.target.files && e.target.files[0];
    if (!file) {
      input.placeholder = "Message likho...";
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      input.placeholder = "Voice onek boro (4MB limit)";
      return;
    }
    input.placeholder = "Voice send hochhe...";
    const reader = new FileReader();
    reader.onloadend = () => {
      pushMessagePayload({ audio: reader.result }, "🎤 Voice note");
      input.placeholder = "Message likho...";
    };
    reader.readAsDataURL(file);
  };
  picker.click();
}

async function toggleVoiceRecord() {
  const btn = $("micBtn");
  const input = $("msgInput");

  if (mediaRecorder && mediaRecorder.state === "recording") {
    input.placeholder = "Voice send hochhe...";
    mediaRecorder.stop();
    btn.classList.remove("recording");
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    input.placeholder = "Mic support korche na";
    return;
  }

  try {
    input.placeholder = "Mic chalu hochhe...";
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];

    let mimeType = "";
    if (typeof MediaRecorder !== "undefined") {
      if (MediaRecorder.isTypeSupported("audio/webm")) mimeType = "audio/webm";
      else if (MediaRecorder.isTypeSupported("audio/mp4")) mimeType = "audio/mp4";
      else if (MediaRecorder.isTypeSupported("audio/ogg")) mimeType = "audio/ogg";
    }

    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

    mediaRecorder.ondataavailable = ev => {
      if (ev.data && ev.data.size > 0) audioChunks.push(ev.data);
    };

    mediaRecorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const cleanType = (mimeType || mediaRecorder.mimeType || "audio/webm").split(";")[0];
      const blob = new Blob(audioChunks, { type: cleanType });
      if (blob.size < 200) {
        input.placeholder = "Voice record hoyni, 2 sec bole abar try koro";
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        pushMessagePayload({ audio: reader.result }, "🎤 Voice note");
        input.placeholder = "Message likho...";
      };
      reader.readAsDataURL(blob);
    };

    mediaRecorder.start();
    btn.classList.add("recording");
    input.placeholder = "Recording... kotha bole abar mic-e tap koro";
  } catch (err) {
    btn.classList.remove("recording");
    input.placeholder = "Mic Error: " + (err.name || "Blocked");
  }
}




// ==================== 6. MESSAGE ACTIONS (REPLY, REACT, EDIT, STAR, DELETE) ====================
function openActionSheet(msgKey) {
  const msg = activeRoomMessages[msgKey];
  if (!msg || msg.deleted) return;
  selectedMsgKey = msgKey;
  const mine = msg.senderId === currentUser.id;
  const isStarred = starredMsgs.some(s => s.key === msgKey && s.roomId === activeRoomId);

  $("editMsgBtn").classList.toggle("hidden", !mine || !msg.text);
  $("delEveryoneBtn").classList.toggle("hidden", !mine);
  $("starMsgBtn").innerText = isStarred ? "Unstar Message" : "Star Message";
  $("msgActionSheet").classList.remove("hidden");
}

function closeActionSheet() {
  $("msgActionSheet").classList.add("hidden");
}

function reactToMessage(emoji) {
  if (!selectedMsgKey) return;
  if (isOnline && db) {
    db.ref(`messages/${activeRoomId}/${selectedMsgKey}/reaction`).set(emoji);
  } else {
    localMsgs[activeRoomId][selectedMsgKey].reaction = emoji;
    localStorage.setItem("mc_local_msgs", JSON.stringify(localMsgs));
    renderMessages();
  }
  closeActionSheet();
}

function startReply() {
  const msg = activeRoomMessages[selectedMsgKey];
  if (!msg) return;
  editTargetKey = null;
  replyTarget = { sender: msg.senderName, text: msg.text || (msg.image ? "Photo" : "Voice note") };
  $("replyPreviewSender").innerText = "Replying to " + replyTarget.sender;
  $("replyPreviewText").innerText = replyTarget.text;
  $("replyPreview").classList.remove("hidden");
  closeActionSheet();
  $("msgInput").focus();
}
function startEdit() {
  const msg = activeRoomMessages[selectedMsgKey];
  if (!msg || !msg.text) return;
  replyTarget = null;
  editTargetKey = selectedMsgKey;
  $("replyPreviewSender").innerText = "Editing message";
  $("replyPreviewText").innerText = msg.text;
  $("replyPreview").classList.remove("hidden");
  $("msgInput").value = msg.text;
  closeActionSheet();
  $("msgInput").focus();
}

function cancelReplyOrEdit() {
  replyTarget = null;
  editTargetKey = null;
  $("replyPreview").classList.add("hidden");
}

function toggleStarMessage() {
  const msg = activeRoomMessages[selectedMsgKey];
  if (!msg) return;
  const idx = starredMsgs.findIndex(s => s.key === selectedMsgKey && s.roomId === activeRoomId);
  if (idx > -1) starredMsgs.splice(idx, 1);
  else starredMsgs.unshift({ key: selectedMsgKey, roomId: activeRoomId, sender: msg.senderName, text: msg.text || "Media", time: msg.time });
  localStorage.setItem("mc_starred", JSON.stringify(starredMsgs));
  closeActionSheet();
  renderMessages();
}

function deleteForMe() {
  if (!selectedMsgKey) return;
  deletedForMe.push(activeRoomId + "_" + selectedMsgKey);
  localStorage.setItem("mc_del_me", JSON.stringify(deletedForMe));
  closeActionSheet();
  renderMessages();
}

function deleteForEveryone() {
  if (!selectedMsgKey) return;
  const wiped = { deleted: true, text: "This message was deleted", image: null, audio: null, reaction: null };
  if (isOnline && db) {
    db.ref(`messages/${activeRoomId}/${selectedMsgKey}`).update(wiped);
  } else {
    Object.assign(localMsgs[activeRoomId][selectedMsgKey], wiped);
    localStorage.setItem("mc_local_msgs", JSON.stringify(localMsgs));
    renderMessages();
  }
  closeActionSheet();
}

// ==================== 7. CHAT OPTIONS (PIN, WALLPAPER, DELETE) ====================
function toggleChatMenu() { $("chatDropdown").classList.toggle("hidden"); }
function toggleChatSearch() {
  const b = $("chatSearchBar");
  b.classList.toggle("hidden");
  if (!b.classList.contains("hidden")) $("chatSearchInput").focus();
  else { $("chatSearchInput").value = ""; renderMessages(); }
}

function togglePinChat() {
  toggleChatMenu();
  if (!activeRoomId) return;
  const idx = pinnedRooms.indexOf(activeRoomId);
  if (idx > -1) pinnedRooms.splice(idx, 1);
  else pinnedRooms.push(activeRoomId);
  localStorage.setItem("mc_pinned", JSON.stringify(pinnedRooms));
  $("pinMenuBtn").innerText = pinnedRooms.includes(activeRoomId) ? "Unpin Chat" : "Pin Chat";
  renderChatList();
}

function cycleWallpaper() {
  toggleChatMenu();
  wallpaperIdx = (wallpaperIdx + 1) % 3;
  localStorage.setItem("mc_wp", wallpaperIdx);
  applyWallpaper();
}

function applyWallpaper() {
  const box = $("chatBox");
  if (!box) return;
  box.classList.remove("wp-0", "wp-1", "wp-2");
  box.classList.add("wp-" + wallpaperIdx);
}

function deleteCurrentChat() {
  toggleChatMenu();
  if (!activeRoomId || !confirm("Ei chat-ta delete korbe?")) return;
  if (isOnline && db) {
    db.ref(`userChats/${currentUser.id}/${activeRoomId}`).remove();
  } else {
    delete localChats[activeRoomId];
    localStorage.setItem("mc_local_chats", JSON.stringify(localChats));
    userChatsList = Object.values(localChats);
    renderChatList();
  }
  closeChat();
}

function toggleEmojiBar() { $("emojiBar").classList.toggle("hidden"); }
function insertEmoji(em) { $("msgInput").value += em; $("msgInput").focus(); }

// ==================== 8. STORIES (24H STATUS) ====================
let cachedStatuses = {};

function listenStatuses() {
  db.ref("statuses").on("value", snap => {
    renderStatuses(snap.val() || {});
  });
}

function renderStatuses(all) {
  cachedStatuses = all || {};
  const now = Date.now();
  const dayMs = 86400000;
  const mySt = cachedStatuses[currentUser.id];
  const sub = $("myStatusSub");

  if (mySt && now - mySt.timestamp < dayMs) {
    sub.innerText = "Today, " + mySt.time + " (Tap to view)";
  } else {
    sub.innerText = "Tap kore notun status dao";
  }

  const list = $("statusList");
  list.innerHTML = "";
  let count = 0;

  Object.entries(cachedStatuses).forEach(([uid, st]) => {
    if (uid !== currentUser.id && now - st.timestamp < dayMs) {
      count++;
      const div = document.createElement("div");
      div.className = "status-card";
      div.onclick = () => viewStory(st);
      div.innerHTML = `
        <div class="avatar story-ring">${escapeHTML((st.name || "?")[0].toUpperCase())}</div>
        <div class="item-info">
          <h4>${escapeHTML(st.name)}</h4>
          <p>${st.time}</p>
        </div>
      `;
      list.appendChild(div);
    }
  });

  if (count === 0) {
    list.innerHTML = `<div class="empty-state"><span>Kono recent story nei</span></div>`;
  }
}

function handleMyStatusClick() {
  const mySt = cachedStatuses[currentUser.id];
  if (mySt && Date.now() - mySt.timestamp < 86400000) viewStory(mySt);
  else openAddStatusModal();
}

function openAddStatusModal(e) {
  if (e) e.stopPropagation();
  pendingStatusPhoto = null;
  $("statusPhotoPreview").classList.add("hidden");
  $("newStatusText").value = "";
  setStatusBg("#6366f1");
  $("addStatusModal").classList.remove("hidden");
}

function closeAddStatusModal() { $("addStatusModal").classList.add("hidden"); }
function setStatusBg(color) { statusBgColor = color; $("addStatusModal").style.background = color; }

function previewStatusPhoto(e) {
  const file = e.target.files[0];
  if (!file) return;
  compressImage(file, 520, url => {
    pendingStatusPhoto = url;
    $("statusPhotoPreview").src = url;
    $("statusPhotoPreview").classList.remove("hidden");
  });
  e.target.value = "";
}

function postNewStatus() {
  const text = $("newStatusText").value.trim();
  if (!text && !pendingStatusPhoto) return alert("Kichu likho ba photo select koro!");
  const story = {
    name: currentUser.name,
    text: text,
    image: pendingStatusPhoto || "",
    bg: statusBgColor,
    time: getTime(),
    timestamp: Date.now()
  };

  if (isOnline && db) {
    db.ref("statuses/" + currentUser.id).set(story);
  } else {
    localStatuses[currentUser.id] = story;
    localStorage.setItem("mc_local_statuses", JSON.stringify(localStatuses));
    renderStatuses(localStatuses);
  }
  closeAddStatusModal();
}

function viewStory(st) {
  const modal = $("statusViewer");
  modal.style.background = st.bg || "#6366f1";
  $("viewerName").innerText = st.name;
  $("viewerTime").innerText = st.time;
  $("viewerContent").innerHTML = `${st.image ? `<img src="${st.image}" alt="Story" />` : ""}${st.text ? `<p>${escapeHTML(st.text)}</p>` : ""}`;
  modal.classList.remove("hidden");

  const bar = $("statusProgress");
  bar.style.transition = "none";
  bar.style.width = "0%";
  setTimeout(() => { bar.style.transition = "width 4s linear"; bar.style.width = "100%"; }, 40);
  clearTimeout(statusTimer);
  statusTimer = setTimeout(closeStatusViewer, 4100);
}

function closeStatusViewer() {
  clearTimeout(statusTimer);
  $("statusViewer").classList.add("hidden");
}

// ==================== 9. PROFILE, PRIVACY, STARRED & THEME ====================
function updateProfileUI() {
  if (!currentUser) return;
  $("displayUserId").innerText = currentUser.id;
  $("userNameInput").value = currentUser.name;
  $("userAboutInput").value = currentUser.about || "";
  $("toggleLastSeen").checked = currentUser.showLastSeen !== false;
  $("toggleReadReceipts").checked = currentUser.readReceipts !== false;

  const letter = (currentUser.name || "U")[0].toUpperCase();
  const profAv = $("profileAvatar");
  const stAvWrap = $("myStatusAvatarWrap");
  const stLetter = $("myStatusAvatar");

  if (currentUser.dp) {
    profAv.style.backgroundImage = `url('${currentUser.dp}')`;
    profAv.innerText = "";
    stAvWrap.style.backgroundImage = `url('${currentUser.dp}')`;
    stLetter.innerText = "";
  } else {
    profAv.style.backgroundImage = "";
    profAv.innerText = letter;
    stAvWrap.style.backgroundImage = "";
    stLetter.innerText = letter;
  }
}

function handleDpUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  compressImage(file, 180, url => {
    currentUser.dp = url;
    saveProfile(true);
  });
  e.target.value = "";
}

function saveProfile(silent = false) {
  const n = $("userNameInput").value.trim();
  const a = $("userAboutInput").value.trim();
  if (n) currentUser.name = n;
  currentUser.about = a;
  localStorage.setItem("mc_user", JSON.stringify(currentUser));
  if (isOnline && db) {
    db.ref("users/" + currentUser.id).update({ name: currentUser.name, about: currentUser.about, dp: currentUser.dp || "" });
  }
  updateProfileUI();
  if (!silent) alert("Profile save hoye geche!");
}

function savePrivacy() {
  currentUser.showLastSeen = $("toggleLastSeen").checked;
  currentUser.readReceipts = $("toggleReadReceipts").checked;
  localStorage.setItem("mc_user", JSON.stringify(currentUser));
  if (isOnline && db) {
    db.ref("users/" + currentUser.id).update({ showLastSeen: currentUser.showLastSeen });
  }
}

function copyUserId() {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(currentUser.id);
    alert("Tomar User ID copy hoye geche: " + currentUser.id);
  }
}

function openStarredModal() {
  const list = $("starredList");
  list.innerHTML = starredMsgs.length === 0
    ? "<p style='color:var(--text-sub);font-size:13px'>Kono starred message nei.</p>"
    : starredMsgs.map(s => `<div class="starred-item"><strong>${escapeHTML(s.sender)}</strong> <small>(${s.time})</small><div>${escapeHTML(s.text)}</div></div>`).join("");
  $("starredModal").classList.remove("hidden");
}

function closeStarredModal() { $("starredModal").classList.add("hidden"); }

function switchTab(tab) {
  ["chats", "status", "profile"].forEach(t => {
    $(t + "Tab").classList.toggle("active", t === tab);
    $("nav-" + t).classList.toggle("active", t === tab);
  });
}

function toggleHomeSearch() {
  const bar = $("searchBar");
  bar.classList.toggle("hidden");
  if (!bar.classList.contains("hidden")) $("searchInput").focus();
  else { $("searchInput").value = ""; renderChatList(); }
}

function applyTheme() {
  document.body.classList.toggle("dark", darkMode);
  const lbl = $("darkModeLabel");
  if (lbl) lbl.innerText = darkMode ? "On" : "Off";
  const ic = $("themeIcon");
  if (ic) {
    ic.innerHTML = darkMode
      ? `<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>`
      : `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>`;
  }
}

function toggleDarkMode() {
  darkMode = !darkMode;
  localStorage.setItem("mc_dark", JSON.stringify(darkMode));
  applyTheme();
}

function logoutUser() {
  if (!confirm("Log out korbe?")) return;
  if (isOnline && db && currentUser) {
    db.ref("users/" + currentUser.id).update({ online: false, lastSeen: getTime() });
  }
  localStorage.removeItem("mc_user");
  location.reload();
}

$("msgInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.repeat) {
    e.preventDefault();
    sendMessage();
  }
});

// Scroll korle page reload bondho korar code
let touchStartY = 0;
document.addEventListener("touchstart", e => {
  touchStartY = e.touches[0].clientY;
}, { passive: true });

document.addEventListener("touchmove", e => {
  const touchY = e.touches[0].clientY;
  const scrollable = e.target.closest(".tab-content, .chat-box, .starred-list");
  if (touchY > touchStartY && (!scrollable || scrollable.scrollTop <= 0)) {
    e.preventDefault();
  }
}, { passive: false });

// Send button-e tap korle keyboard jeno bondho na hoy
const sendBtnEl = $("sendBtn");
if (sendBtnEl) {
  sendBtnEl.removeAttribute("onclick");
  sendBtnEl.addEventListener("pointerdown", e => {
    e.preventDefault();
    sendMessage();
    $("msgInput").focus();
  });
}
// ==================== AUTO LOGIN FIX ====================
(function setupAutoLogin() {
  const KEY = "mc_saved_login";

  function saveLogin(name, id) {
    const data = JSON.stringify({ name, id });
    try { localStorage.setItem(KEY, data); } catch (e) {}
    try {
      document.cookie = KEY + "=" + encodeURIComponent(data) + "; max-age=31536000; path=/; SameSite=Lax";
    } catch (e) {}
  }

  function clearLogin() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    try {
      document.cookie = KEY + "=; max-age=0; path=/; SameSite=Lax";
    } catch (e) {}
  }

  function getSavedLogin() {
    try {
      const ls = localStorage.getItem(KEY);
      if (ls) return JSON.parse(ls);
    } catch (e) {}
    try {
      const m = document.cookie.match(new RegExp("(?:^|; )" + KEY + "=([^;]*)"));
      if (m) return JSON.parse(decodeURIComponent(m[1]));
    } catch (e) {}
    return null;
  }

  const auth = document.getElementById("authScreen");
  if (!auth) return;

  const inputs = auth.querySelectorAll("input");
  const btn = auth.querySelector("button");

  if (btn && inputs.length >= 2) {
    btn.addEventListener("click", () => {
      const name = inputs[0].value.trim();
      const id = inputs[1].value.trim();
      if (name && id) saveLogin(name, id);
    }, true);
  }

  // Logout korle saved login muche jabe
  document.addEventListener("click", e => {
    const el = e.target.closest("button, .menu-item, .setting-item");
    if (el && /log\s*out/i.test(el.textContent || "")) clearLogin();
  }, true);

  // App open holei auto-login
  setTimeout(() => {
    if (auth.offsetParent === null) return;
    if (typeof currentUser !== "undefined" && currentUser && currentUser.id) return;
    const saved = getSavedLogin();
    if (saved && saved.name && saved.id && btn && inputs.length >= 2) {
      inputs[0].value = saved.name;
      inputs[1].value = saved.id;
      btn.click();
    }
  }, 150);
})();

initApp();
