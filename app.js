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
// 1. PASTE YOUR FIREBASE CONFIG HERE (from Firebase Console -> Project Settings)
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
// 2. SETTINGS & DEFAULT COLORS
// =========================================================================
const HOUR_WIDTH = 72;    // Must match --hour-width in style.css
const TRACK_HEIGHT = 140; // Must match --track-height in style.css
const TRACK_COUNT = 3;    // Only 3 states at one time
const DAYS_STORAGE_KEY = "emotionGanttData_v1";
const STATES_STORAGE_KEY = "emotionGanttStates_v1";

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
let activeEntryId = null;
let editingStateId = null;
let pendingImageDataUrl = "";

// DOM Elements
const datePicker = document.getElementById("datePicker");
const emotionList = document.getElementById("emotionList");
const timeHeader = document.getElementById("timeHeader");
const tracksContainer = document.getElementById("tracksContainer");
const timelineWrapper = document.getElementById("timelineWrapper");
const entryModal = document.getElementById("entryModal");
const stateModal = document.getElementById("stateModal");
const syncStatus = document.getElementById("syncStatus");
const signInBtn = document.getElementById("signInBtn");
const signOutBtn = document.getElementById("signOutBtn");
const userInfo = document.getElementById("userInfo");
const userAvatar = document.getElementById("userAvatar");
const userName = document.getElementById("userName");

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
// 3. LOCAL + CLOUD STORAGE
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
      // First sign-in with local states: upload them privately to cloud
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
    renderEntries();
    syncStatus.textContent = "Synced to cloud";
  } catch (err) {
    console.error("Cloud load failed:", err);
    syncStatus.textContent = "Cloud load failed";
  }
}

// =========================================================================
// 4. AUTHENTICATION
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
      renderEntries();
      syncStatus.textContent = "Saved locally";
    }
  });
}

// =========================================================================
// 5. CUSTOM STATE MANAGEMENT (ADD / EDIT / BULK UPLOAD)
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
  renderEntries();
  closeStateModal();
});

deleteStateBtn.addEventListener("click", async () => {
  if (!editingStateId) return;
  const idToDelete = editingStateId;
  userStates = userStates.filter((s) => s.id !== idToDelete);
  await deleteSingleState(idToDelete);
  renderPalette();
  renderEntries();
  closeStateModal();
});

// Bulk Upload multiple images at once (great for adding 23 states quickly)
document.getElementById("bulkUploadInput").addEventListener("change", async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  // Sort filenames naturally (e.g., states1, states2 ... states23)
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
// 6. RENDER PALETTE & TIMELINE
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
// 7. ENTRY MODAL, DATE NAVIGATION, & BACKUP EXPORT/IMPORT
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
  renderEntries();
}

function shiftDate(days) {
  const d = new Date(currentDate + "T12:00:00");
  d.setDate(d.getDate() + days);
  setDate(formatDateInput(d));
}

datePicker.addEventListener("change", (e) => setDate(e.target.value));
document.getElementById("prevDayBtn").addEventListener("click", () => shiftDate(-1));
document.getElementById("nextDayBtn").addEventListener("click", () => shiftDate(1));
document.getElementById("todayBtn").addEventListener("click", () => setDate(formatDateInput(new Date())));

// Export / Import JSON (includes both private states/images and timeline entries)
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
      renderEntries();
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
renderPalette();
initTimelineGrid();
setDate(currentDate);
timelineWrapper.scrollLeft = 7 * HOUR_WIDTH; // Start view at 7:00 AM
