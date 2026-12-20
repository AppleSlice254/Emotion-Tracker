import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// =========================================================================
// 1. PASTE YOUR FIREBASE CONFIG HERE
// =========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyCdkU2mV_MfcrB9-goopxdAFslPHtV0ekc",
  authDomain: "emotion-tracker-5163e.firebaseapp.com",
  projectId: "emotion-tracker-5163e",
  storageBucket: "emotion-tracker-5163e.firebasestorage.app",
  messagingSenderId: "379491052561",
  appId: "1:379491052561:web:3202c03c26f647e35655b0",
  measurementId: "G-FFSG123MEP"
};

const isFirebaseConfigured = !firebaseConfig.apiKey.startsWith("PASTE_");
let auth = null;
let db = null;
let provider = null;
let currentUser = null;

if (isFirebaseConfigured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  provider = new GoogleAuthProvider();
}

// =========================================================================
// 2. SETTINGS & CONSTANTS
// =========================================================================
const HOUR_WIDTH = 72;
const TRACK_HEIGHT = 140;
const TRACK_COUNT = 3;
const DAYS_STORAGE_KEY = "emotionGanttData_v1";
const STATES_STORAGE_KEY = "emotionGanttStates_v1";
const ICON_SIZE_KEY = "emotionGanttIconSize_v1";

const PASTEL_COLORS = [
  "#fef08a", "#bbf7d0", "#bfdbfe", "#fed7aa", "#ddd6fe",
  "#fecaca", "#fbcfe8", "#a5f3fc", "#d9f99d", "#fde68a",
  "#c7d2fe", "#f5d0fe", "#99f6e4", "#fecdd3", "#e2e8f0",
];

const FALLBACK_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">
      <rect width="120" height="120" fill="#e2e8f0"/>
      <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#64748b">No Image</text>
    </svg>`
  );

// App State
let userStates = JSON.parse(localStorage.getItem(STATES_STORAGE_KEY) || "[]");
let allData = JSON.parse(localStorage.getItem(DAYS_STORAGE_KEY) || "{}");
let currentDate = formatDateInput(new Date());
let currentView = "day";     // "day" | "week" | "stats"
let statsRange = "week";     // "week" | "month" | "all"
let activeEntryId = null;
let editingStateId = null;
let pendingImageDataUrl = "";

// DOM Elements
const datePicker = document.getElementById("datePicker");
const dateControls = document.getElementById("dateControls");
const emotionList = document.getElementById("emotionList");
const paletteSidebar = document.getElementById("paletteSidebar");
const timeHeader = document.getElementById("timeHeader");
const tracksContainer = document.getElementById("tracksContainer");
const dayView = document.getElementById("dayView");
const weekView = document.getElementById("weekView");
const weekGrid = document.getElementById("weekGrid");
const weekRangeTitle = document.getElementById("weekRangeTitle");
const statsView = document.getElementById("statsView");
const statsContent = document.getElementById("statsContent");
const entryModal = document.getElementById("entryModal");
const stateModal = document.getElementById("stateModal");
const syncStatus = document.getElementById("syncStatus");
const signInBtn = document.getElementById("signInBtn");
const signOutBtn = document.getElementById("signOutBtn");
const userInfo = document.getElementById("userInfo");
const userAvatar = document.getElementById("userAvatar");
const userName = document.getElementById("userName");

const iconSizeSlider = document.getElementById("iconSizeSlider");
const iconSizeValue = document.getElementById("iconSizeValue");

const stateNameInput = document.getElementById("stateNameInput");
const stateColorInput = document.getElementById("stateColorInput");
const stateImageInput = document.getElementById("stateImageInput");
const stateImagePreview = document.getElementById("stateImagePreview");
const stateImagePlaceholder = document.getElementById("stateImagePlaceholder");
const deleteStateBtn = document.getElementById("deleteStateBtn");

// Helpers
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateInput(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatHour(hourVal) {
  const h = Math.floor(hourVal);
  const m = Math.round((hourVal - h) * 60);
  const suffix = h >= 12 && h < 24 ? "PM" : "AM";
  const displayH = h % 12 === 0 ? 12 : h % 12;
  return `${displayH}:${String(m).padStart(2, "0")} ${suffix}`;
}

function formatShortHour(h) {
  if (h === 0) return "12a";
  if (h < 12) return `${h}a`;
  if (h === 12) return "12p";
  return `${h - 12}p`;
}

function snapHalfHour(val) {
  return Math.round(val * 2) / 2;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getEntriesForDate(dateStr) {
  if (!allData[dateStr]) allData[dateStr] = [];
  return allData[dateStr];
}

function getStateById(id) {
  return (
    userStates.find((s) => s.id === id) || {
      id,
      name: "Deleted State",
      color: "#e2e8f0",
      image: FALLBACK_IMG,
    }
  );
}

function getWeekDates(anchorDateStr) {
  const anchor = new Date(anchorDateStr + "T12:00:00");
  const sunday = new Date(anchor);
  sunday.setDate(anchor.getDate() - anchor.getDay());
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    days.push(d);
  }
  return days;
}

function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")
  );
}

// Compress uploaded image into a 200x200 center-cropped JPEG Data URL (~10 KB)
function compressImageFile(file, size = 200, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// =========================================================================
// 3. GLOBAL ICON SIZE SETTING
// =========================================================================
function applyIconSize(px) {
  document.documentElement.style.setProperty("--icon-size", `${px}px`);
  iconSizeSlider.value = px;
  iconSizeValue.textContent = `${px}px`;
  localStorage.setItem(ICON_SIZE_KEY, String(px));
}

iconSizeSlider.addEventListener("input", (e) => {
  applyIconSize(Number(e.target.value));
});

// =========================================================================
// 4. VIEW SWITCHING (DAY / WEEK / STATS)
// =========================================================================
function switchView(view) {
  currentView = view;
  document.querySelectorAll(".view-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });

  dayView.classList.toggle("hidden", view !== "day");
  weekView.classList.toggle("hidden", view !== "week");
  statsView.classList.toggle("hidden", view !== "stats");
  paletteSidebar.classList.toggle("hidden", view !== "day");
  dateControls.classList.toggle("hidden", view === "stats");

  if (view === "day") renderEntries();
  if (view === "week") renderWeekView();
  if (view === "stats") renderStatsView();
}

document.querySelectorAll(".view-tab").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});

// =========================================================================
// 5. LOCAL + CLOUD STORAGE
// =========================================================================
function saveLocal() {
  try {
    localStorage.setItem(DAYS_STORAGE_KEY, JSON.stringify(allData));
    localStorage.setItem(STATES_STORAGE_KEY, JSON.stringify(userStates));
  } catch (err) {
    console.warn("Local storage full:", err);
  }
}

async function saveDays() {
  saveLocal();
  if (currentUser && db) {
    syncStatus.textContent = "Syncing...";
    try {
      await setDoc(doc(db, "users", currentUser.uid), {
        days: allData,
        updatedAt: Date.now(),
      });
      syncStatus.textContent = "Synced to cloud";
    } catch (err) {
      console.error("Cloud save failed:", err);
      syncStatus.textContent = "Sync error (saved locally)";
    }
  } else {
    syncStatus.textContent = "Saved locally";
  }
}

async function saveSingleState(stateObj) {
  saveLocal();
  if (currentUser && db) {
    syncStatus.textContent = "Syncing state...";
    try {
      await setDoc(doc(db, "users", currentUser.uid, "states", stateObj.id), stateObj);
      syncStatus.textContent = "Synced to cloud";
    } catch (err) {
      console.error("State cloud save failed:", err);
      syncStatus.textContent = "Sync error (saved locally)";
    }
  } else {
    syncStatus.textContent = "Saved locally";
  }
}

async function deleteSingleState(stateId) {
  saveLocal();
  if (currentUser && db) {
    syncStatus.textContent = "Syncing...";
    try {
      await deleteDoc(doc(db, "users", currentUser.uid, "states", stateId));
      syncStatus.textContent = "Synced to cloud";
    } catch (err) {
      console.error("State cloud delete failed:", err);
      syncStatus.textContent = "Sync error (saved locally)";
    }
  } else {
    syncStatus.textContent = "Saved locally";
  }
}

async function loadCloudData(uid) {
  syncStatus.textContent = "Loading cloud data...";
  try {
    const [daysSnap, statesSnap] = await Promise.all([
      getDoc(doc(db, "users", uid)),
      getDocs(collection(db, "users", uid, "states")),
    ]);

    const cloudStates = [];
    statesSnap.forEach((d) => cloudStates.push(d.data()));
    cloudStates.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    if (cloudStates.length > 0) {
      userStates = cloudStates;
    } else if (userStates.length > 0) {
      await Promise.all(
        userStates.map((s) => setDoc(doc(db, "users", uid, "states", s.id), s))
      );
    }

    if (daysSnap.exists() && daysSnap.data().days) {
      allData = daysSnap.data().days;
    } else if (Object.keys(allData).length > 0) {
      await setDoc(doc(db, "users", uid), { days: allData, updatedAt: Date.now() });
    }

    saveLocal();
    renderPalette();
    refreshActiveView();
    syncStatus.textContent = "Synced to cloud";
  } catch (err) {
    console.error("Cloud load failed:", err);
    syncStatus.textContent = "Cloud load failed";
  }
}

function refreshActiveView() {
  if (currentView === "day") renderEntries();
  if (currentView === "week") renderWeekView();
  if (currentView === "stats") renderStatsView();
}

// =========================================================================
// 6. AUTHENTICATION
// =========================================================================
signInBtn.addEventListener("click", async () => {
  if (!isFirebaseConfigured) {
    alert("Paste your Firebase config into app.js first to enable Google Sign-In.");
    return;
  }
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    console.error("Sign-in error:", err);
    alert("Sign-in failed: " + err.message);
  }
});

signOutBtn.addEventListener("click", async () => {
  if (!auth) return;
  await signOut(auth);
});

if (auth) {
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    if (user) {
      signInBtn.classList.add("hidden");
      userInfo.classList.remove("hidden");
      userName.textContent = user.displayName || user.email;
      userAvatar.src = user.photoURL || "";
      userAvatar.classList.toggle("hidden", !user.photoURL);
      loadCloudData(user.uid);
    } else {
      signInBtn.classList.remove("hidden");
      userInfo.classList.add("hidden");
      userStates = JSON.parse(localStorage.getItem(STATES_STORAGE_KEY) || "[]");
      allData = JSON.parse(localStorage.getItem(DAYS_STORAGE_KEY) || "{}");
      renderPalette();
      refreshActiveView();
      syncStatus.textContent = "Saved locally";
    }
  });
}

// =========================================================================
// 7. CUSTOM STATE MANAGEMENT + CLICK-TO-PICK COLOR FROM IMAGE
// =========================================================================
function openStateModal(stateObj = null) {
  editingStateId = stateObj ? stateObj.id : null;
  document.getElementById("stateModalHeading").textContent = stateObj
    ? "Edit State"
    : "Add State";

  stateNameInput.value = stateObj ? stateObj.name : "";
  stateColorInput.value = stateObj
    ? stateObj.color
    : PASTEL_COLORS[userStates.length % PASTEL_COLORS.length];
  stateImageInput.value = "";
  pendingImageDataUrl = stateObj ? stateObj.image : "";

  if (pendingImageDataUrl) {
    stateImagePreview.src = pendingImageDataUrl;
    stateImagePreview.classList.remove("hidden");
    stateImagePlaceholder.classList.add("hidden");
  } else {
    stateImagePreview.classList.add("hidden");
    stateImagePlaceholder.classList.remove("hidden");
  }

  deleteStateBtn.classList.toggle("hidden", !stateObj);
  stateModal.classList.remove("hidden");
  stateNameInput.focus();
}

function closeStateModal() {
  editingStateId = null;
  pendingImageDataUrl = "";
  stateModal.classList.add("hidden");
}

// Click directly on the preview image to sample a pixel's color
stateImagePreview.addEventListener("click", (e) => {
  if (!stateImagePreview.naturalWidth) return;
  const rect = stateImagePreview.getBoundingClientRect();
  const x = Math.floor(((e.clientX - rect.left) / rect.width) * stateImagePreview.naturalWidth);
  const y = Math.floor(((e.clientY - rect.top) / rect.height) * stateImagePreview.naturalHeight);

  const canvas = document.createElement("canvas");
  canvas.width = stateImagePreview.naturalWidth;
  canvas.height = stateImagePreview.naturalHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(stateImagePreview, 0, 0);

  const pixel = ctx.getImageData(
    clamp(x, 0, canvas.width - 1),
    clamp(y, 0, canvas.height - 1),
    1,
    1
  ).data;
  stateColorInput.value = rgbToHex(pixel[0], pixel[1], pixel[2]);
});

document.getElementById("addStateBtn").addEventListener("click", () => openStateModal(null));
document.getElementById("cancelStateModalBtn").addEventListener("click", closeStateModal);

stateImageInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    pendingImageDataUrl = await compressImageFile(file);
    stateImagePreview.src = pendingImageDataUrl;
    stateImagePreview.classList.remove("hidden");
    stateImagePlaceholder.classList.add("hidden");
  } catch {
    alert("Could not read that image file.");
  }
});

document.getElementById("saveStateBtn").addEventListener("click", async () => {
  const name = stateNameInput.value.trim();
  if (!name) {
    alert("Please enter a state name.");
    return;
  }

  const image = pendingImageDataUrl || FALLBACK_IMG;
  const color = stateColorInput.value;

  if (editingStateId) {
    const existing = userStates.find((s) => s.id === editingStateId);
    if (existing) {
      existing.name = name;
      existing.color = color;
      existing.image = image;
      await saveSingleState(existing);
    }
  } else {
    const newState = {
      id: "state_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name,
      color,
      image,
      order: userStates.length,
    };
    userStates.push(newState);
    await saveSingleState(newState);
  }

  renderPalette();
  refreshActiveView();
  closeStateModal();
});

deleteStateBtn.addEventListener("click", async () => {
  if (!editingStateId) return;
  const idToDelete = editingStateId;
  userStates = userStates.filter((s) => s.id !== idToDelete);
  await deleteSingleState(idToDelete);
  renderPalette();
  refreshActiveView();
  closeStateModal();
});

document.getElementById("bulkUploadInput").addEventListener("change", async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  syncStatus.textContent = `Processing ${files.length} images...`;
  const created = [];

  for (const file of files) {
    try {
      const dataUrl = await compressImageFile(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      const newState = {
        id: "state_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        name: cleanName,
        color: PASTEL_COLORS[userStates.length % PASTEL_COLORS.length],
        image: dataUrl,
        order: userStates.length,
      };
      userStates.push(newState);
      created.push(newState);
    } catch (err) {
      console.error("Failed to process", file.name, err);
    }
  }

  saveLocal();
  renderPalette();

  if (currentUser && db && created.length) {
    syncStatus.textContent = "Uploading states to cloud...";
    try {
      await Promise.all(
        created.map((s) => setDoc(doc(db, "users", currentUser.uid, "states", s.id), s))
      );
      syncStatus.textContent = "Synced to cloud";
    } catch (err) {
      console.error("Bulk cloud upload failed:", err);
      syncStatus.textContent = "Sync error (saved locally)";
    }
  } else {
    syncStatus.textContent = "Saved locally";
  }

  e.target.value = "";
});

// =========================================================================
// 8. RENDER PALETTE & DAY VIEW
// =========================================================================
function renderPalette() {
  emotionList.innerHTML = "";

  if (userStates.length === 0) {
    emotionList.innerHTML = `
      <div class="empty-palette">
        No states yet.<br/>Click <strong>+ Add</strong> or <strong>Bulk Upload</strong> above to add your own private images.
      </div>
    `;
    return;
  }

  userStates.forEach((stateObj) => {
    const item = document.createElement("div");
    item.className = "palette-item";
    item.draggable = true;
    item.innerHTML = `
      <button class="edit-state-btn" title="Edit state">&#9998;</button>
      <img src="${stateObj.image}" alt="${escapeHtml(stateObj.name)}" />
      <span>${escapeHtml(stateObj.name)}</span>
    `;

    item.querySelector(".edit-state-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openStateModal(stateObj);
    });

    item.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/plain", stateObj.id);
    });

    emotionList.appendChild(item);
  });
}

function initTimelineGrid() {
  timeHeader.innerHTML = "";
  for (let h = 0; h < 24; h++) {
    const label = document.createElement("div");
    label.className = "hour-label";
    label.textContent = formatHour(h);
    timeHeader.appendChild(label);
  }

  tracksContainer.innerHTML = "";
  for (let t = 0; t < TRACK_COUNT; t++) {
    const row = document.createElement("div");
    row.className = "track-row";
    row.dataset.track = t;

    row.addEventListener("dragover", (e) => {
      e.preventDefault();
      row.classList.add("drag-over");
    });

    row.addEventListener("dragleave", () => {
      row.classList.remove("drag-over");
    });

    row.addEventListener("drop", (e) => {
      e.preventDefault();
      row.classList.remove("drag-over");
      const emotionId = e.dataTransfer.getData("text/plain");
      if (!userStates.some((s) => s.id === emotionId)) return;

      const rect = tracksContainer.getBoundingClientRect();
      const dropX = e.clientX - rect.left;
      const start = clamp(snapHalfHour(dropX / HOUR_WIDTH), 0, 22);

      const newEntry = {
        id: "entry_" + Date.now(),
        emotionId,
        start,
        duration: 2,
        track: t,
        note: "",
      };

      getEntriesForDate(currentDate).push(newEntry);
      saveDays();
      renderEntries();
    });

    tracksContainer.appendChild(row);
  }
}

function renderEntries() {
  tracksContainer.querySelectorAll(".gantt-bar").forEach((el) => el.remove());
  const entries = getEntriesForDate(currentDate);

  entries.forEach((entry) => {
    const emo = getStateById(entry.emotionId);
    const bar = document.createElement("div");
    bar.className = "gantt-bar";
    bar.style.backgroundColor = emo.color;
    bar.style.left = `${entry.start * HOUR_WIDTH}px`;
    bar.style.width = `${entry.duration * HOUR_WIDTH}px`;
    bar.style.top = `${entry.track * TRACK_HEIGHT + 6}px`;

    bar.innerHTML = `
      <div class="resize-handle left"></div>
      <img src="${emo.image}" alt="${escapeHtml(emo.name)}" />
      <div class="gantt-bar-text">
        <span class="gantt-bar-name">${escapeHtml(emo.name)}</span>
        ${entry.note ? `<span class="gantt-bar-note">${escapeHtml(entry.note)}</span>` : ""}
      </div>
      <div class="resize-handle right"></div>
    `;

    attachBarInteractions(bar, entry);
    tracksContainer.appendChild(bar);
  });
}

function attachBarInteractions(bar, entry) {
  bar.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const isLeft = e.target.classList.contains("left");
    const isRight = e.target.classList.contains("right");
    const mode = isLeft ? "resize-left" : isRight ? "resize-right" : "move";

    const startX = e.clientX;
    const startY = e.clientY;
    const origStart = entry.start;
    const origDuration = entry.duration;
    const origTrack = entry.track;
    let moved = false;

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;

      const deltaHours = snapHalfHour(dx / HOUR_WIDTH);

      if (mode === "move") {
        entry.start = clamp(origStart + deltaHours, 0, 24 - origDuration);
        const deltaTracks = Math.round(dy / TRACK_HEIGHT);
        entry.track = clamp(origTrack + deltaTracks, 0, TRACK_COUNT - 1);
      } else if (mode === "resize-right") {
        entry.duration = clamp(origDuration + deltaHours, 0.5, 24 - origStart);
      } else if (mode === "resize-left") {
        const newStart = clamp(origStart + deltaHours, 0, origStart + origDuration - 0.5);
        entry.duration = origStart + origDuration - newStart;
        entry.start = newStart;
      }

      bar.style.left = `${entry.start * HOUR_WIDTH}px`;
      bar.style.width = `${entry.duration * HOUR_WIDTH}px`;
      bar.style.top = `${entry.track * TRACK_HEIGHT + 6}px`;
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) {
        saveDays();
      } else if (mode === "move") {
        openEntryModal(entry);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
}

// =========================================================================
// 9. WEEKLY VIEW
// =========================================================================
function renderWeekView() {
  const days = getWeekDates(currentDate);
  const todayStr = formatDateInput(new Date());
  const fmt = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  weekRangeTitle.textContent = `Week of ${fmt(days[0])} – ${fmt(days[6])}`;

  let html = `
    <div class="week-time-row">
      <div class="week-day-col-header">Day</div>
      <div class="week-hours-track">
        ${Array.from({ length: 24 }, (_, h) => `<div class="week-hour-cell">${formatShortHour(h)}</div>`).join("")}
      </div>
    </div>
  `;

  days.forEach((d) => {
    const dateStr = formatDateInput(d);
    const dayName = d.toLocaleDateString(undefined, { weekday: "short" });
    const entries = allData[dateStr] || [];
    const isToday = dateStr === todayStr;

    const barsHtml = entries
      .map((entry) => {
        const emo = getStateById(entry.emotionId);
        const leftPct = (entry.start / 24) * 100;
        const widthPct = (entry.duration / 24) * 100;
        const topPx = (entry.track || 0) * 30 + 5;
        const title = `${emo.name} (${formatHour(entry.start)} – ${formatHour(entry.start + entry.duration)})${entry.note ? ": " + entry.note : ""}`;

        return `
          <div class="week-bar"
               data-date="${dateStr}"
               title="${escapeHtml(title)}"
               style="left:${leftPct}%; width:${widthPct}%; top:${topPx}px; background:${emo.color};">
            <img src="${emo.image}" alt="" />
            <span>${escapeHtml(emo.name)}</span>
          </div>
        `;
      })
      .join("");

    html += `
      <div class="week-day-row ${isToday ? "is-today" : ""}">
        <div class="week-day-label" data-date="${dateStr}">
          <span class="week-day-name">${dayName}</span>
          <span class="week-day-date">${fmt(d)}</span>
        </div>
        <div class="week-day-timeline">${barsHtml}</div>
      </div>
    `;
  });

  weekGrid.innerHTML = html;

  weekGrid.querySelectorAll("[data-date]").forEach((el) => {
    el.addEventListener("click", () => {
      setDate(el.dataset.date);
      switchView("day");
    });
  });
}

// =========================================================================
// 10. STATISTICS VIEW
// =========================================================================
document.querySelectorAll(".stats-range-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    statsRange = btn.dataset.range;
    document.querySelectorAll(".stats-range-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.range === statsRange);
    });
    renderStatsView();
  });
});

function getFilteredEntriesForStats() {
  const weekSet = new Set(getWeekDates(currentDate).map(formatDateInput));
  const monthPrefix = currentDate.slice(0, 7); // YYYY-MM
  const matched = [];
  const daysSet = new Set();

  Object.entries(allData).forEach(([dateStr, entries]) => {
    if (!Array.isArray(entries) || entries.length === 0) return;
    if (statsRange === "week" && !weekSet.has(dateStr)) return;
    if (statsRange === "month" && !dateStr.startsWith(monthPrefix)) return;

    daysSet.add(dateStr);
    entries.forEach((e) => matched.push({ ...e, dateStr }));
  });

  return { entries: matched, daysCount: daysSet.size };
}

function renderStatsView() {
  const { entries, daysCount } = getFilteredEntriesForStats();

  if (entries.length === 0) {
    statsContent.innerHTML = `
      <div class="stats-panel">
        <p class="hint" style="margin: 0;">No emotions logged for this time period yet. Switch to Day View and drag states onto the timeline to see statistics here.</p>
      </div>
    `;
    return;
  }

  let totalHours = 0;
  const byState = {};
  const hourlyTotals = Array(24).fill(0);
  const timeBlocks = [
    { name: "Night",     sub: "12 AM – 6 AM",  start: 0,  end: 6,  hours: 0, states: {} },
    { name: "Morning",   sub: "6 AM – 12 PM",  start: 6,  end: 12, hours: 0, states: {} },
    { name: "Afternoon", sub: "12 PM – 6 PM",  start: 12, end: 18, hours: 0, states: {} },
    { name: "Evening",   sub: "6 PM – 12 AM",  start: 18, end: 24, hours: 0, states: {} },
  ];

  entries.forEach((entry) => {
    const dur = Number(entry.duration) || 0;
    totalHours += dur;

    if (!byState[entry.emotionId]) {
      byState[entry.emotionId] = { id: entry.emotionId, count: 0, hours: 0 };
    }
    byState[entry.emotionId].count += 1;
    byState[entry.emotionId].hours += dur;

    // Distribute duration across each hour and time-of-day block
    const startH = entry.start;
    const endH = entry.start + dur;
    for (let h = 0; h < 24; h++) {
      const overlap = Math.max(0, Math.min(endH, h + 1) - Math.max(startH, h));
      if (overlap > 0) {
        hourlyTotals[h] += overlap;
        const block = timeBlocks[Math.floor(h / 6)];
        block.hours += overlap;
        block.states[entry.emotionId] = (block.states[entry.emotionId] || 0) + overlap;
      }
    }
  });

  const sortedStates = Object.values(byState).sort((a, b) => b.hours - a.hours);
  const topState = getStateById(sortedStates[0].id);
  const maxHourVal = Math.max(...hourlyTotals, 0.1);

  const stateRowsHtml = sortedStates
    .map((st) => {
      const emo = getStateById(st.id);
      const pct = totalHours > 0 ? Math.round((st.hours / totalHours) * 100) : 0;
      return `
        <div class="state-stat-row">
          <img src="${emo.image}" alt="" />
          <div class="state-stat-info">
            <div class="state-stat-top">
              <strong>${escapeHtml(emo.name)}</strong>
              <span>${st.hours.toFixed(1)} hrs &middot; ${st.count} ${st.count === 1 ? "time" : "times"} (${pct}%)</span>
            </div>
            <div class="state-stat-bar-bg">
              <div class="state-stat-bar-fill" style="width:${pct}%; background:${emo.color};"></div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  const timeBlocksHtml = timeBlocks
    .map((blk) => {
      const topEntry = Object.entries(blk.states).sort((a, b) => b[1] - a[1])[0];
      let topHtml = `<span class="hint" style="margin:0;">No data</span>`;
      if (topEntry) {
        const emo = getStateById(topEntry[0]);
        topHtml = `
          <div class="time-block-top-state">
            <img src="${emo.image}" alt="" />
            <span>${escapeHtml(emo.name)} (${topEntry[1].toFixed(1)}h)</span>
          </div>
        `;
      }
      return `
        <div class="time-block-card">
          <div class="time-block-title">${blk.name}</div>
          <div class="time-block-sub">${blk.sub} &middot; ${blk.hours.toFixed(1)} hrs total</div>
          ${topHtml}
        </div>
      `;
    })
    .join("");

  const hourlyBarsHtml = hourlyTotals
    .map((val, h) => {
      const pct = Math.round((val / maxHourVal) * 100);
      return `
        <div class="hourly-bar-col" title="${formatHour(h)}: ${val.toFixed(1)} hrs logged">
          <div class="hourly-bar-fill" style="height:${pct}%;"></div>
          <span class="hourly-bar-label">${h % 3 === 0 ? formatShortHour(h) : ""}</span>
        </div>
      `;
    })
    .join("");

  statsContent.innerHTML = `
    <div class="stats-summary-grid">
      <div class="stat-card">
        <div class="stat-card-label">Total Hours Logged</div>
        <div class="stat-card-value">${totalHours.toFixed(1)}h</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">Total Entries</div>
        <div class="stat-card-value">${entries.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">Days Tracked</div>
        <div class="stat-card-value">${daysCount}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">Most Present State</div>
        <div class="stat-card-value" style="font-size:1.1rem;">${escapeHtml(topState.name)}</div>
      </div>
    </div>

    <div class="stats-panel">
      <h3>State Breakdown (Hours & Frequency)</h3>
      ${stateRowsHtml}
    </div>

    <div class="stats-panel">
      <h3>Time of Day Patterns</h3>
      <div class="time-blocks-grid">${timeBlocksHtml}</div>
      <div class="stat-card-label">Activity by Hour of Day</div>
      <div class="hourly-chart">${hourlyBarsHtml}</div>
    </div>
  `;
}

// =========================================================================
// 11. ENTRY MODAL, DATE NAVIGATION, & BACKUP EXPORT/IMPORT
// =========================================================================
function openEntryModal(entry) {
  activeEntryId = entry.id;
  const emo = getStateById(entry.emotionId);
  document.getElementById("modalIcon").src = emo.image;
  document.getElementById("modalTitle").textContent = emo.name;
  document.getElementById("modalTime").textContent =
    `${formatHour(entry.start)} – ${formatHour(entry.start + entry.duration)}`;
  document.getElementById("modalNote").value = entry.note || "";
  entryModal.classList.remove("hidden");
}

function closeEntryModal() {
  activeEntryId = null;
  entryModal.classList.add("hidden");
}

document.getElementById("saveModalBtn").addEventListener("click", () => {
  const entries = getEntriesForDate(currentDate);
  const entry = entries.find((e) => e.id === activeEntryId);
  if (entry) {
    entry.note = document.getElementById("modalNote").value.trim();
    saveDays();
    renderEntries();
  }
  closeEntryModal();
});

document.getElementById("deleteEntryBtn").addEventListener("click", () => {
  allData[currentDate] = getEntriesForDate(currentDate).filter((e) => e.id !== activeEntryId);
  saveDays();
  renderEntries();
  closeEntryModal();
});

document.getElementById("cancelModalBtn").addEventListener("click", closeEntryModal);

function setDate(dateStr) {
  currentDate = dateStr;
  datePicker.value = currentDate;
  refreshActiveView();
}

function shiftDate(days) {
  const d = new Date(currentDate + "T12:00:00");
  d.setDate(d.getDate() + days);
  setDate(formatDateInput(d));
}

datePicker.addEventListener("change", (e) => setDate(e.target.value));
document.getElementById("prevDayBtn").addEventListener("click", () =>
  shiftDate(currentView === "week" ? -7 : -1)
);
document.getElementById("nextDayBtn").addEventListener("click", () =>
  shiftDate(currentView === "week" ? 7 : 1)
);
document.getElementById("todayBtn").addEventListener("click", () =>
  setDate(formatDateInput(new Date()))
);

document.getElementById("exportBtn").addEventListener("click", () => {
  const payload = { states: userStates, days: allData };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `emotion-gantt-backup-${currentDate}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("importInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (parsed.days || parsed.states) {
        if (Array.isArray(parsed.states)) userStates = parsed.states;
        if (parsed.days && typeof parsed.days === "object") allData = parsed.days;
      } else {
        allData = parsed;
      }
      saveLocal();
      renderPalette();
      refreshActiveView();
      if (currentUser && db) {
        await saveDays();
        await Promise.all(
          userStates.map((s) => setDoc(doc(db, "users", currentUser.uid, "states", s.id), s))
        );
      }
    } catch {
      alert("Invalid JSON file.");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

// Initialize App
applyIconSize(Number(localStorage.getItem(ICON_SIZE_KEY) || 64));
renderPalette();
initTimelineGrid();
setDate(currentDate);
dayView.scrollLeft = 7 * HOUR_WIDTH; // Start view at 7:00 AM
