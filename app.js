// =========================================================================
// 1. CONFIGURE YOUR 23 EMOTIONS HERE
// Rename the `name` or adjust the `color` hex code for each state anytime.
// =========================================================================
const EMOTIONS = [
  { id: "state1",  name: "State 1",  color: "#fef08a", image: "images/states1.jpg" },
  { id: "state2",  name: "State 2",  color: "#bbf7d0", image: "images/states2.jpg" },
  { id: "state3",  name: "State 3",  color: "#bfdbfe", image: "images/states3.jpg" },
  { id: "state4",  name: "State 4",  color: "#fed7aa", image: "images/states4.jpg" },
  { id: "state5",  name: "State 5",  color: "#ddd6fe", image: "images/states5.jpg" },
  { id: "state6",  name: "State 6",  color: "#fecaca", image: "images/states6.jpg" },
  { id: "state7",  name: "State 7",  color: "#fbcfe8", image: "images/states7.jpg" },
  { id: "state8",  name: "State 8",  color: "#a5f3fc", image: "images/states8.jpg" },
  { id: "state9",  name: "State 9",  color: "#d9f99d", image: "images/states9.jpg" },
  { id: "state10", name: "State 10", color: "#fde68a", image: "images/states10.jpg" },
  { id: "state11", name: "State 11", color: "#c7d2fe", image: "images/states11.jpg" },
  { id: "state12", name: "State 12", color: "#f5d0fe", image: "images/states12.jpg" },
  { id: "state13", name: "State 13", color: "#99f6e4", image: "images/states13.jpg" },
  { id: "state14", name: "State 14", color: "#fecdd3", image: "images/states14.jpg" },
  { id: "state15", name: "State 15", color: "#e2e8f0", image: "images/states15.jpg" },
  { id: "state16", name: "State 16", color: "#fef08a", image: "images/states16.jpg" },
  { id: "state17", name: "State 17", color: "#bbf7d0", image: "images/states17.jpg" },
  { id: "state18", name: "State 18", color: "#bfdbfe", image: "images/states18.jpg" },
  { id: "state19", name: "State 19", color: "#fed7aa", image: "images/states19.jpg" },
  { id: "state20", name: "State 20", color: "#ddd6fe", image: "images/states20.jpg" },
  { id: "state21", name: "State 21", color: "#fecaca", image: "images/states21.jpg" },
  { id: "state22", name: "State 22", color: "#fbcfe8", image: "images/states22.jpg" },
  { id: "state23", name: "State 23", color: "#a5f3fc", image: "images/states23.jpg" },
];
// Timeline settings
const HOUR_WIDTH = 72;   // Must match --hour-width in style.css
const TRACK_HEIGHT = 60; // Must match --track-height in style.css
const TRACK_COUNT = 8;   // Number of horizontal rows
const STORAGE_KEY = "emotionGanttData_v1";

// State
let allData = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
let currentDate = formatDateInput(new Date());
let activeEntryId = null;

// DOM Elements
const datePicker = document.getElementById("datePicker");
const emotionList = document.getElementById("emotionList");
const timeHeader = document.getElementById("timeHeader");
const tracksContainer = document.getElementById("tracksContainer");
const timelineWrapper = document.getElementById("timelineWrapper");
const entryModal = document.getElementById("entryModal");

// Helpers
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

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(allData));
}

// Build Static UI
function initPalette() {
  emotionList.innerHTML = "";
  EMOTIONS.forEach((emo) => {
    const item = document.createElement("div");
    item.className = "palette-item";
    item.draggable = true;
    item.innerHTML = `<img src="${emo.image}" alt="${emo.name}" /><span>${emo.name}</span>`;
    item.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/plain", emo.id);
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
      if (!EMOTIONS.some((em) => em.id === emotionId)) return;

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
      saveData();
      renderEntries();
    });

    tracksContainer.appendChild(row);
  }
}

// Render Gantt Bars
function renderEntries() {
  tracksContainer.querySelectorAll(".gantt-bar").forEach((el) => el.remove());
  const entries = getEntriesForDate(currentDate);

  entries.forEach((entry) => {
    const emo = EMOTIONS.find((e) => e.id === entry.emotionId) || EMOTIONS[0];
    const bar = document.createElement("div");
    bar.className = "gantt-bar";
    bar.style.backgroundColor = emo.color;
    bar.style.left = `${entry.start * HOUR_WIDTH}px`;
    bar.style.width = `${entry.duration * HOUR_WIDTH}px`;
    bar.style.top = `${entry.track * TRACK_HEIGHT + 6}px`;

    bar.innerHTML = `
      <div class="resize-handle left"></div>
      <img src="${emo.image}" alt="${emo.name}" />
      <div class="gantt-bar-text">
        <span class="gantt-bar-name">${emo.name}</span>
        ${entry.note ? `<span class="gantt-bar-note">${entry.note}</span>` : ""}
      </div>
      <div class="resize-handle right"></div>
    `;

    attachBarInteractions(bar, entry);
    tracksContainer.appendChild(bar);
  });
}

// Drag to Move, Resize Handles, and Click to Edit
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
        saveData();
      } else if (mode === "move") {
        openModal(entry);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
}

// Modal Controls
function openModal(entry) {
  activeEntryId = entry.id;
  const emo = EMOTIONS.find((e) => e.id === entry.emotionId) || EMOTIONS[0];
  document.getElementById("modalIcon").src = emo.image;
  document.getElementById("modalTitle").textContent = emo.name;
  document.getElementById("modalTime").textContent =
    `${formatHour(entry.start)} – ${formatHour(entry.start + entry.duration)}`;
  document.getElementById("modalNote").value = entry.note || "";
  entryModal.classList.remove("hidden");
}

function closeModal() {
  activeEntryId = null;
  entryModal.classList.add("hidden");
}

document.getElementById("saveModalBtn").addEventListener("click", () => {
  const entries = getEntriesForDate(currentDate);
  const entry = entries.find((e) => e.id === activeEntryId);
  if (entry) {
    entry.note = document.getElementById("modalNote").value.trim();
    saveData();
    renderEntries();
  }
  closeModal();
});

document.getElementById("deleteEntryBtn").addEventListener("click", () => {
  allData[currentDate] = getEntriesForDate(currentDate).filter((e) => e.id !== activeEntryId);
  saveData();
  renderEntries();
  closeModal();
});

document.getElementById("cancelModalBtn").addEventListener("click", closeModal);

// Date Navigation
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

// Export / Import JSON
document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(allData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `emotion-gantt-backup-${currentDate}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("importInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      allData = JSON.parse(reader.result);
      saveData();
      renderEntries();
    } catch {
      alert("Invalid JSON file.");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

// Initialize App
initPalette();
initTimelineGrid();
setDate(currentDate);
timelineWrapper.scrollLeft = 7 * HOUR_WIDTH; // Start view at 7:00 AM
