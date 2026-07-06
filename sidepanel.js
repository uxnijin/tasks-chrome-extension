// sidepanel.js - Core logic for Tasks Extension
import { initializeApp } from './lib/firebase-app.js';
import { getAuth, signInWithCredential, GoogleAuthProvider, onAuthStateChanged, signOut } from './lib/firebase-auth.js';
import { getFirestore, doc, collection, setDoc, getDocs, onSnapshot, writeBatch, deleteDoc } from './lib/firebase-firestore.js';

// --- State Variables ---
let tasks = [];
let categories = ['All', 'Work', 'Personal', 'Shopping', 'Health'];
let priorities = ['High', 'Medium', 'Low'];
let selectedCategory = 'All';
let searchQuery = '';
let currentEditTaskId = null;
let formSubtasks = [];
let taskImageBase64 = '';
let isCompletedCollapsed = false;

// Voice input state
let voiceRecognition = null;
let isListening = false;

// Drag-to-reorder state
let dragSrcIndex = null;

// Firebase state
let firebaseApp = null;
let firebaseAuth = null;
let firestoreDb = null;
let currentUser = null;
let unsubscribeFirestore = null;
let firebaseConfig = null;
let syncError = null;
let isFirstSyncOnLogin = false;
let pendingCloudTasks = null;
let syncStatusTimeout = null;

// --- Default Preference Settings ---
let appSettings = {
  defaultPriority: 'Medium'
};

// --- DOM References ---
const settingsBtn = document.getElementById('settingsBtn');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const addPrimaryBtn = document.getElementById('addPrimaryBtn');
const categoryChips = document.getElementById('categoryChips');

const activeTaskList = document.getElementById('activeTaskList');
const completedHeaderRow = document.getElementById('completedHeaderRow');
const completedCollapseBtn = document.getElementById('completedCollapseBtn');
const completedCount = document.getElementById('completedCount');
const completedTaskList = document.getElementById('completedTaskList');
const emptyState = document.getElementById('emptyState');

// Creator Panel
const creatorSection = document.getElementById('creatorSection');
const creatorTitle = document.getElementById('creatorTitle');
const cancelFormBtn = document.getElementById('cancelFormBtn');
const submitFormBtn = document.getElementById('submitFormBtn');
const taskForm = document.getElementById('taskForm');
const taskIdInput = document.getElementById('taskIdInput');
const taskTitleInput = document.getElementById('taskTitleInput');
const taskDescInput = document.getElementById('taskDescInput');
const formCategorySelect = document.getElementById('formCategorySelect');
const formPrioritySelect = document.getElementById('formPrioritySelect');
const taskDateInput = document.getElementById('taskDateInput');
const taskTimeInput = document.getElementById('taskTimeInput');
const clearDateBtn = document.getElementById('clearDateBtn');
const advancedToggleBtn = document.getElementById('advancedToggleBtn');
const advancedFieldsContainer = document.getElementById('advancedFieldsContainer');
const formRepeatSelect = document.getElementById('formRepeatSelect');
const formOffsetSelect = document.getElementById('formOffsetSelect');
const taskLinkInput = document.getElementById('taskLinkInput');
const taskLocationInput = document.getElementById('taskLocationInput');
const taskImageInput = document.getElementById('taskImageInput');
const uploadTriggerBtn = document.getElementById('uploadTriggerBtn');
const clearImageBtn = document.getElementById('clearImageBtn');
const imagePreviewContainer = document.getElementById('imagePreviewContainer');
const imagePreview = document.getElementById('imagePreview');
const subtaskTitleInput = document.getElementById('subtaskTitleInput');
const addSubtaskBtn = document.getElementById('addSubtaskBtn');
const subtaskFormList = document.getElementById('subtaskFormList');
const exportIcsFormBtn = document.getElementById('exportIcsFormBtn');

// Detail Panel
const detailSection = document.getElementById('detailSection');
const detailBackBtn = document.getElementById('detailBackBtn');
const detailEditBtn = document.getElementById('detailEditBtn');
const detailTitle = document.getElementById('detailTitle');
const detailBadges = document.getElementById('detailBadges');
const detailDesc = document.getElementById('detailDesc');
const detailLinkContainer = document.getElementById('detailLinkContainer');
const detailLink = document.getElementById('detailLink');
const detailLocationContainer = document.getElementById('detailLocationContainer');
const detailLocationLink = document.getElementById('detailLocationLink');
const detailLocation = document.getElementById('detailLocation');
const detailImageContainer = document.getElementById('detailImageContainer');
const detailImage = document.getElementById('detailImage');
const detailImagePreviewContainer = document.getElementById('detailImagePreviewContainer');
const detailSubtasksContainer = document.getElementById('detailSubtasksContainer');
const detailSubtasksList = document.getElementById('detailSubtasksList');
const detailDeleteBtn = document.getElementById('detailDeleteBtn');

// Settings Panel
const settingsSection = document.getElementById('settingsSection');
const settingsBackBtn = document.getElementById('settingsBackBtn');
const settingsCategoryInput = document.getElementById('settingsCategoryInput');
const addSettingsCategoryBtn = document.getElementById('addSettingsCategoryBtn');
const settingsCategoryList = document.getElementById('settingsCategoryList');
const settingsPriorityInput = document.getElementById('settingsPriorityInput');
const addSettingsPriorityBtn = document.getElementById('addSettingsPriorityBtn');
const settingsPriorityList = document.getElementById('settingsPriorityList');
const settingsDefaultPrioritySelect = document.getElementById('settingsDefaultPrioritySelect');
const clearCompletedTasksBtn = document.getElementById('clearCompletedTasksBtn');
const resetAppDataBtn = document.getElementById('resetAppDataBtn');

// Sync Alert/Banner DOM references
const syncPromptBanner = document.getElementById('syncPromptBanner');
const syncRestoreBtn = document.getElementById('syncRestoreBtn');
const syncKeepLocalBtn = document.getElementById('syncKeepLocalBtn');
const welcomeOverlay = document.getElementById('welcomeOverlay');
const welcomeOverlayTitle = document.getElementById('welcomeOverlayTitle');
const welcomeOverlaySub = document.getElementById('welcomeOverlaySub');

const syncStatusIcon = document.getElementById('syncStatusIcon');
const syncStatusText = document.getElementById('syncStatusText');
const syncUserEmail = document.getElementById('syncUserEmail');
const syncAuthBtn = document.getElementById('syncAuthBtn');

// New feature DOM refs
const voiceInputBtn = document.getElementById('voiceInputBtn');
const detailCalendarBtn = document.getElementById('detailCalendarBtn');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  loadLocalState();
  initUIEventListeners();
  initFirebase();
  renderApp();
});

// --- Local Storage Management ---
function loadLocalState() {
  try {
    // Tasks
    const localTasks = localStorage.getItem('tasks');
    tasks = localTasks ? JSON.parse(localTasks) : getTutorialTasks();
    
    // Categories
    const localCats = localStorage.getItem('categories');
    if (localCats) {
      categories = JSON.parse(localCats);
    } else {
      localStorage.setItem('categories', JSON.stringify(categories));
    }
    
    // Priorities
    const localPriorities = localStorage.getItem('priorities');
    if (localPriorities) {
      priorities = JSON.parse(localPriorities);
    } else {
      localStorage.setItem('priorities', JSON.stringify(priorities));
    }
    
    // Settings
    const localSettings = localStorage.getItem('settings');
    if (localSettings) {
      appSettings = JSON.parse(localSettings);
    }
    
    // Firebase Config
    const localFirebaseConfig = localStorage.getItem('firebaseConfig');
    if (localFirebaseConfig) {
      firebaseConfig = JSON.parse(localFirebaseConfig);
      // Auto-migrate if Google Client ID is missing
      if (!firebaseConfig.clientId) {
        firebaseConfig.clientId = "669175319476-eat702mb35kfm3ptc1q8brh2b4i9jjrp.apps.googleusercontent.com";
        localStorage.setItem('firebaseConfig', JSON.stringify(firebaseConfig));
      }
      populateFirebaseConfigFields();
    } else {
      // Prepopulate with user's Firebase config
      firebaseConfig = {
        apiKey: "AIzaSyBOkHiNFGZ6HJ1Bu_Bd_WO7TdogelsHxvY",
        authDomain: "chrome-task-manager-af150.firebaseapp.com",
        projectId: "chrome-task-manager-af150",
        appId: "1:669175319476:web:b7164823e8f181814e00e1",
        clientId: "669175319476-eat702mb35kfm3ptc1q8brh2b4i9jjrp.apps.googleusercontent.com"
      };
      localStorage.setItem('firebaseConfig', JSON.stringify(firebaseConfig));
      populateFirebaseConfigFields();
    }
  } catch (e) {
    console.error("Error loading local state:", e);
    tasks = getTutorialTasks();
  }
}

function saveTasksLocally() {
  localStorage.setItem('tasks', JSON.stringify(tasks));
  // Sync to chrome storage so that background.js can see the updates and reschedule alarms
  if (chrome && chrome.storage && chrome.storage.local) {
    chrome.storage.local.set({ tasks });
  }
  syncTasksToCloud();
}

function saveAppStateLocally() {
  localStorage.setItem('categories', JSON.stringify(categories));
  localStorage.setItem('priorities', JSON.stringify(priorities));
  localStorage.setItem('settings', JSON.stringify(appSettings));
  
  // Sync state metadata (categories/priorities) to Firebase if logged in
  syncAppStateToCloud();
}

function getTutorialTasks() {
  return [
    {
      id: 'tutorial-1',
      title: 'Welcome to Tasks!',
      desc: 'This is a premium, offline-first Chrome Extension todo list. Tap the check circle to complete it!',
      category: 'Work',
      priority: 'High',
      dueDate: getTodayDateString(),
      dueTime: '18:00',
      color: 'default',
      link: 'https://github.com',
      location: 'Chrome Extension Sidepanel',
      image: '',
      subtasks: [
        { id: 'sub-1', title: 'Open settings and customize categories', completed: false },
        { id: 'sub-2', title: 'Configure Google Sign-in to sync tasks', completed: false }
      ],
      completed: false,
      completedAt: null,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ];
}

function getTodayDateString() {
  const d = new Date();
  const month = '' + (d.getMonth() + 1);
  const day = '' + d.getDate();
  const year = d.getFullYear();
  return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
}

// --- UI Event Listeners ---
function initUIEventListeners() {
  // Navigation Overlays
  settingsBtn.addEventListener('click', () => settingsSection.classList.add('active'));
  settingsBackBtn.addEventListener('click', () => settingsSection.classList.remove('active'));
  
  addPrimaryBtn.addEventListener('click', () => openCreatorPanel());
  cancelFormBtn.addEventListener('click', () => closeCreatorPanel());

  // Detail Panel navigation
  detailBackBtn.addEventListener('click', closeDetailPanel);
  detailEditBtn.addEventListener('click', () => {
    if (currentEditTaskId) {
      const taskId = currentEditTaskId;
      closeDetailPanel();
      openCreatorPanel(taskId);
    }
  });
  detailDeleteBtn.addEventListener('click', () => {
    if (currentEditTaskId) {
      deleteTask(currentEditTaskId);
      closeDetailPanel();
    }
  });
  detailImagePreviewContainer.addEventListener('click', () => {
    const task = tasks.find(t => t.id === currentEditTaskId);
    if (task && task.image) {
      openImageLightbox(task.image);
    }
  });
  
  // Form Advanced Fields Toggle
  advancedToggleBtn.addEventListener('click', () => {
    advancedToggleBtn.classList.toggle('expanded');
    advancedFieldsContainer.classList.toggle('hidden');
  });

  // Search filter
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    if (searchQuery) {
      clearSearchBtn.classList.remove('hidden');
    } else {
      clearSearchBtn.classList.add('hidden');
    }
    renderTaskList();
  });
  
  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.classList.add('hidden');
    renderTaskList();
  });

  // Date/Time Clear Button
  clearDateBtn.addEventListener('click', () => {
    taskDateInput.value = '';
    taskTimeInput.value = '';
  });

  // Subtask Adding in Form
  addSubtaskBtn.addEventListener('click', addSubtaskFromForm);
  subtaskTitleInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSubtaskFromForm();
    }
  });

  // Image upload handlers
  uploadTriggerBtn.addEventListener('click', () => taskImageInput.click());
  taskImageInput.addEventListener('change', handleImageUpload);
  clearImageBtn.addEventListener('click', clearFormImage);

  // Form submission
  taskForm.addEventListener('submit', handleFormSubmit);
  // Completed Section Collapse Toggle
  completedCollapseBtn.addEventListener('click', () => {
    isCompletedCollapsed = !isCompletedCollapsed;
    const container = document.getElementById('completedTasksContainer');
    if (isCompletedCollapsed) {
      completedCollapseBtn.classList.add('collapsed');
      container.style.maxHeight = '0';
      container.style.overflow = 'hidden';
    } else {
      completedCollapseBtn.classList.remove('collapsed');
      container.style.maxHeight = 'none';
      container.style.overflow = 'visible';
    }
  });

  // ICS Export
  exportIcsFormBtn.addEventListener('click', () => {
    if (currentEditTaskId) {
      const task = tasks.find(t => t.id === currentEditTaskId);
      if (task) exportTaskToIcs(task);
    }
  });

  // Settings: Add Category
  addSettingsCategoryBtn.addEventListener('click', addNewCategory);
  settingsCategoryInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addNewCategory();
  });

  // Settings: Add Priority
  addSettingsPriorityBtn.addEventListener('click', addNewPriority);
  settingsPriorityInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addNewPriority();
  });

  // Settings: Default Priority Select
  settingsDefaultPrioritySelect.addEventListener('change', (e) => {
    appSettings.defaultPriority = e.target.value;
    saveAppStateLocally();
  });

  // Settings: Action Data sweep
  clearCompletedTasksBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to delete all completed tasks forever?')) {
      tasks = tasks.map(t => {
        if (t.completed) {
          return { ...t, deleted: true, updatedAt: Date.now() };
        }
        return t;
      });
      saveTasksLocally();
      renderApp();
    }
  });

  resetAppDataBtn.addEventListener('click', () => {
    if (confirm('CRITICAL WARNING: This will delete ALL tasks, custom categories, custom priorities, and Cloud configurations permanently. Proceed?')) {
      localStorage.clear();
      if (chrome && chrome.storage && chrome.storage.local) {
        chrome.storage.local.clear();
      }
      
      // Reset variables
      tasks = [];
      categories = ['All', 'Work', 'Personal', 'Shopping', 'Health'];
      priorities = ['High', 'Medium', 'Low'];
      selectedCategory = 'All';
      appSettings = { defaultPriority: 'Medium' };
      firebaseConfig = null;
      
      if (unsubscribeFirestore) {
        unsubscribeFirestore();
        unsubscribeFirestore = null;
      }
      currentUser = null;
      firebaseApp = null;
      firebaseAuth = null;
      firestoreDb = null;
      
      populateFirebaseConfigFields();
      updateSyncStatusUI();
      loadLocalState();
      renderApp();
      settingsSection.classList.remove('active');
    }
  });

  // Sync Prompt Banner listeners
  syncRestoreBtn.addEventListener('click', () => {
    if (pendingCloudTasks) {
      restoreFromCloud(pendingCloudTasks);
      pendingCloudTasks = null;
    }
    syncPromptBanner.classList.add('hidden');
  });

  syncKeepLocalBtn.addEventListener('click', () => {
    if (pendingCloudTasks) {
      overwriteCloudWithLocal(pendingCloudTasks);
      pendingCloudTasks = null;
    }
    syncPromptBanner.classList.add('hidden');
  });

  syncAuthBtn.addEventListener('click', handleAuthButtonClick);

  // ===== VOICE INPUT =====
  if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    voiceRecognition = new SR();
    voiceRecognition.lang = 'en-US';
    voiceRecognition.interimResults = false;
    voiceRecognition.maxAlternatives = 1;

    voiceRecognition.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      taskTitleInput.value = transcript;
      taskTitleInput.dispatchEvent(new Event('input'));
    };
    voiceRecognition.onend = () => {
      isListening = false;
      voiceInputBtn.classList.remove('listening');
      voiceInputBtn.title = 'Voice input';
    };
    voiceRecognition.onerror = () => {
      isListening = false;
      voiceInputBtn.classList.remove('listening');
    };

    voiceInputBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      if (isListening) {
        voiceRecognition.stop();
        return;
      }

      // Request microphone permission first
      const hasPermission = await ensureMicrophonePermission();
      if (!hasPermission) {
        alert("Microphone permission is required for voice input. Please enable it in browser settings.");
        return;
      }

      isListening = true;
      voiceInputBtn.classList.add('listening');
      voiceInputBtn.title = 'Listening...';
      try {
        voiceRecognition.start();
      } catch (err) {
        console.error("Speech recognition start failed:", err);
        isListening = false;
        voiceInputBtn.classList.remove('listening');
      }
    });
  } else {
    if (voiceInputBtn) voiceInputBtn.style.display = 'none';
  }

  // ===== GOOGLE CALENDAR =====
  detailCalendarBtn.addEventListener('click', () => {
    const task = tasks.find(t => t.id === currentEditTaskId);
    if (task) openInGoogleCalendar(task);
  });
}

// --- Dynamic Form Select Populating ---
function populateFormDropdowns() {
  // Category dropdown (exclude 'All')
  formCategorySelect.innerHTML = '';
  categories.filter(c => c !== 'All').forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    formCategorySelect.appendChild(opt);
  });

  // Priority dropdown
  formPrioritySelect.innerHTML = '';
  priorities.forEach(prio => {
    const opt = document.createElement('option');
    opt.value = prio;
    opt.textContent = prio;
    formPrioritySelect.appendChild(opt);
  });
}

function populateSettingsDropdowns() {
  // Default priority select in settings
  settingsDefaultPrioritySelect.innerHTML = '';
  priorities.forEach(prio => {
    const opt = document.createElement('option');
    opt.value = prio;
    opt.textContent = prio;
    if (prio === appSettings.defaultPriority) {
      opt.selected = true;
    }
    settingsDefaultPrioritySelect.appendChild(opt);
  });
}

// --- Creator Panel Operations ---
function openCreatorPanel(taskId = null) {
  populateFormDropdowns();
  taskForm.reset();
  formSubtasks = [];
  taskImageBase64 = '';
  imagePreview.src = '';
  imagePreviewContainer.classList.add('hidden');
  clearImageBtn.classList.add('hidden');
  subtaskFormList.innerHTML = '';
  advancedFieldsContainer.classList.add('hidden');
  advancedToggleBtn.classList.remove('expanded');
  
  if (taskId) {
    // Edit Mode
    currentEditTaskId = taskId;
    creatorTitle.textContent = 'Edit Task';
    exportIcsFormBtn.classList.remove('hidden');
    
    const task = tasks.find(t => t.id === taskId);
    if (task) {
      taskIdInput.value = task.id;
      taskTitleInput.value = task.title;
      taskDescInput.value = task.desc || '';
      formCategorySelect.value = task.category || categories[1];
      formPrioritySelect.value = task.priority || appSettings.defaultPriority;
      taskDateInput.value = task.dueDate || '';
      taskTimeInput.value = task.dueTime || '';
      formRepeatSelect.value = task.repeat || 'none';
      formOffsetSelect.value = task.reminderOffset || '0';
      taskLinkInput.value = task.link || '';
      taskLocationInput.value = task.location || '';

      
      // Image details
      if (task.image) {
        taskImageBase64 = task.image;
        imagePreview.src = task.image;
        imagePreviewContainer.classList.remove('hidden');
        clearImageBtn.classList.remove('hidden');
      }

      // Load subtasks
      if (task.subtasks) {
        formSubtasks = JSON.parse(JSON.stringify(task.subtasks)); // clone
        renderFormSubtasks();
      }

      // Expand advanced section if custom fields are configured
      if (task.repeat !== 'none' || task.reminderOffset !== '0' || task.link || task.location || task.image || (task.subtasks && task.subtasks.length > 0)) {
        advancedToggleBtn.classList.add('expanded');
        advancedFieldsContainer.classList.remove('hidden');
      }
    }
  } else {
    // New Task Mode
    currentEditTaskId = null;
    creatorTitle.textContent = 'New Task';
    exportIcsFormBtn.classList.add('hidden');
    taskIdInput.value = '';
    
    // Set default category & priority based on selection
    if (selectedCategory !== 'All') {
      formCategorySelect.value = selectedCategory;
    }
    formPrioritySelect.value = appSettings.defaultPriority;
  }

  creatorSection.classList.add('active');
}

function closeCreatorPanel() {
  creatorSection.classList.remove('active');
  currentEditTaskId = null;
}

// --- Detail View Panel Operations ---
function openDetailPanel(taskId) {
  currentEditTaskId = taskId;
  const task = tasks.find(t => t.id === taskId);
  if (!task) return;

  // Set Title & Description
  detailTitle.textContent = task.title;
  if (task.desc) {
    detailDesc.textContent = task.desc;
    detailDesc.style.display = 'block';
  } else {
    detailDesc.style.display = 'none';
  }

  // Set Badges (Category, Priority, Date)
  detailBadges.innerHTML = '';
  if (task.category) {
    const badge = document.createElement('span');
    badge.className = 'badge badge-category';
    badge.textContent = task.category;
    detailBadges.appendChild(badge);
  }

  if (task.priority) {
    const badge = document.createElement('span');
    const prioLower = task.priority.toLowerCase();
    badge.className = `badge badge-priority-${prioLower}`;
    let icon = 'priority_high';
    if (prioLower === 'medium') icon = 'horizontal_rule';
    else if (prioLower === 'low') icon = 'arrow_downward';
    badge.innerHTML = `<span class="material-symbols-outlined">${icon}</span>${task.priority}`;
    detailBadges.appendChild(badge);
  }

  if (task.dueDate) {
    const badge = document.createElement('span');
    badge.className = 'badge badge-date';
    const todayStr = getTodayDateString();
    if (!task.completed && task.dueDate < todayStr) {
      badge.classList.add('overdue');
    }
    let text = task.dueDate;
    if (task.dueDate === todayStr) text = 'Today';
    else if (task.dueDate === getTomorrowDateString()) text = 'Tomorrow';
    if (task.dueTime) text += ` ${formatTime12h(task.dueTime)}`;
    badge.innerHTML = `<span class="material-symbols-outlined">calendar_today</span>${text}`;
    detailBadges.appendChild(badge);
  }

  if (task.repeat && task.repeat !== 'none') {
    const badge = document.createElement('span');
    badge.className = 'badge badge-repeat';
    badge.innerHTML = `<span class="material-symbols-outlined">sync</span>${task.repeat}`;
    detailBadges.appendChild(badge);
  }

  // Link Attachment
  if (task.link) {
    detailLink.href = task.link;
    detailLinkContainer.classList.remove('hidden');
  } else {
    detailLinkContainer.classList.add('hidden');
  }

  // Subtasks — shown first
  if (task.subtasks && task.subtasks.length > 0) {
    renderDetailSubtasks(task);
    detailSubtasksContainer.classList.remove('hidden');
  } else {
    detailSubtasksContainer.classList.add('hidden');
  }

  // Location with Google Maps link
  if (task.location) {
    detailLocation.textContent = task.location;
    // If already a URL, link directly; otherwise build a Maps search URL
    const isUrl = /^https?:\/\//i.test(task.location);
    detailLocationLink.href = isUrl
      ? task.location
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(task.location)}`;
    detailLocationContainer.classList.remove('hidden');
  } else {
    detailLocationContainer.classList.add('hidden');
  }

  // Image Attachment
  if (task.image) {
    detailImage.src = task.image;
    detailImageContainer.classList.remove('hidden');
  } else {
    detailImageContainer.classList.add('hidden');
  }

  detailSection.classList.add('active');
}

function closeDetailPanel() {
  detailSection.classList.remove('active');
  currentEditTaskId = null;
}

function renderDetailSubtasks(task) {
  detailSubtasksList.innerHTML = '';
  task.subtasks.forEach((sub) => {
    const li = document.createElement('li');
    li.className = 'subtask-form-item';
    li.style.backgroundColor = 'var(--chrome-gray)';
    li.style.border = '1px solid var(--border-color)';
    li.style.padding = '8px 12px';
    li.style.borderRadius = 'var(--radius-s)';
    li.style.display = 'flex';
    li.style.alignItems = 'center';
    li.style.justifyContent = 'space-between';

    const div = document.createElement('div');
    div.className = 'subtask-form-item-content';

    const chk = document.createElement('span');
    chk.className = 'material-symbols-outlined';
    chk.style.fontSize = '18px';
    chk.style.cursor = 'pointer';
    chk.style.color = sub.completed ? 'var(--chrome-blue)' : 'var(--text-disabled)';
    chk.textContent = sub.completed ? 'check_circle' : 'radio_button_unchecked';
    chk.addEventListener('click', () => {
      toggleListSubtask(task.id, sub.id);
      const updatedTask = tasks.find(t => t.id === task.id);
      renderDetailSubtasks(updatedTask);
    });

    const span = document.createElement('span');
    span.className = 'subtask-text' + (sub.completed ? ' completed' : '');
    span.style.fontSize = '13px';
    span.textContent = sub.title;

    div.appendChild(chk);
    div.appendChild(span);
    li.appendChild(div);
    detailSubtasksList.appendChild(li);
  });
}

// --- Image Attachment Builder ---
function handleImageUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;

      // Restrict max bounds to 800px (standard size for thumbnails/previews)
      const MAX_DIM = 800;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width > height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      // Compress to JPEG with 0.7 quality to guarantee it fits under Firestore's 1MB document limit
      const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
      
      taskImageBase64 = compressedBase64;
      imagePreview.src = compressedBase64;
      imagePreviewContainer.classList.remove('hidden');
      clearImageBtn.classList.remove('hidden');
    };
    img.src = event.target.result;
  };
  reader.readAsDataURL(file);
}

function clearFormImage() {
  taskImageBase64 = '';
  taskImageInput.value = '';
  imagePreview.src = '';
  imagePreviewContainer.classList.add('hidden');
  clearImageBtn.classList.add('hidden');
}

// --- Subtask Builder within Form ---
function addSubtaskFromForm() {
  const title = subtaskTitleInput.value.trim();
  if (!title) return;

  const newSub = {
    id: 'sub-' + Date.now() + Math.random().toString(36).substr(2, 4),
    title: title,
    completed: false
  };

  formSubtasks.push(newSub);
  subtaskTitleInput.value = '';
  renderFormSubtasks();
}

function renderFormSubtasks() {
  subtaskFormList.innerHTML = '';
  formSubtasks.forEach((sub, index) => {
    const li = document.createElement('li');
    li.className = 'subtask-form-item';
    
    const div = document.createElement('div');
    div.className = 'subtask-form-item-content';
    
    // Subtask complete indicator
    const chk = document.createElement('span');
    chk.className = 'material-symbols-outlined';
    chk.style.fontSize = '16px';
    chk.style.cursor = 'pointer';
    chk.style.color = sub.completed ? 'var(--chrome-blue)' : 'var(--text-disabled)';
    chk.textContent = sub.completed ? 'check_circle' : 'radio_button_unchecked';
    chk.addEventListener('click', () => {
      formSubtasks[index].completed = !formSubtasks[index].completed;
      renderFormSubtasks();
    });

    const span = document.createElement('span');
    span.className = 'subtask-text' + (sub.completed ? ' completed' : '');
    span.textContent = sub.title;

    div.appendChild(chk);
    div.appendChild(span);

    // Delete subtask button
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'chrome-icon-button';
    delBtn.innerHTML = '<span class="material-symbols-outlined">close</span>';
    delBtn.addEventListener('click', () => {
      formSubtasks.splice(index, 1);
      renderFormSubtasks();
    });

    li.appendChild(div);
    li.appendChild(delBtn);
    subtaskFormList.appendChild(li);
  });
}

// --- Task Submission Actions ---
function handleFormSubmit(e) {
  e.preventDefault();
  
  const title = taskTitleInput.value.trim();
  if (!title) return;

  const taskId = taskIdInput.value;
  const taskData = {
    title: title,
    desc: taskDescInput.value.trim(),
    category: formCategorySelect.value,
    priority: formPrioritySelect.value,
    dueDate: taskDateInput.value,
    dueTime: taskTimeInput.value,
    repeat: formRepeatSelect.value,
    reminderOffset: formOffsetSelect.value,
    color: 'default',
    link: taskLinkInput.value.trim(),
    location: taskLocationInput.value.trim(),
    image: taskImageBase64,
    subtasks: formSubtasks,
    updatedAt: Date.now()
  };

  if (taskId) {
    // Update existing task
    tasks = tasks.map(t => {
      if (t.id === taskId) {
        return { ...t, ...taskData };
      }
      return t;
    });
  } else {
    // Add new task
    const newTask = {
      id: 'task-' + Date.now() + Math.random().toString(36).substr(2, 6),
      ...taskData,
      completed: false,
      completedAt: null,
      createdAt: Date.now()
    };
    tasks.push(newTask);
  }

  saveTasksLocally();
  renderApp();
  closeCreatorPanel();
}

// --- Task Checkbox / Recurring Handler ---
function toggleTaskCompletion(taskId) {
  tasks = tasks.map(t => {
    if (t.id === taskId) {
      const nextCompletedState = !t.completed;
      const completedAt = nextCompletedState ? Date.now() : null;

      // Handle Repeat interval scheduling
      if (nextCompletedState && t.repeat && t.repeat !== 'none') {
        setTimeout(() => triggerRecurringTask(t), 200); // Small timeout for completion transition delay
      }

      return {
        ...t,
        completed: nextCompletedState,
        completedAt: completedAt,
        updatedAt: Date.now()
      };
    }
    return t;
  });

  saveTasksLocally();
  renderApp();
}

function triggerRecurringTask(task) {
  if (!task.dueDate) return;
  const currentDueDate = parseLocalDate(task.dueDate);
  // Shift due date
  if (task.repeat === 'daily') {
    currentDueDate.setDate(currentDueDate.getDate() + 1);
  } else if (task.repeat === 'weekly') {
    currentDueDate.setDate(currentDueDate.getDate() + 7);
  } else if (task.repeat === 'monthly') {
    currentDueDate.setMonth(currentDueDate.getMonth() + 1);
  } else if (task.repeat === 'yearly') {
    currentDueDate.setFullYear(currentDueDate.getFullYear() + 1);
  }

  // Build the next task instance
  const nextDueDateString = [
    currentDueDate.getFullYear(),
    ('' + (currentDueDate.getMonth() + 1)).padStart(2, '0'),
    ('' + currentDueDate.getDate()).padStart(2, '0')
  ].join('-');

  // Reset completion state for nested subtasks in the next recurring instance
  const resetSubtasks = task.subtasks ? task.subtasks.map(s => ({ ...s, completed: false })) : [];

  const nextTask = {
    ...task,
    id: 'task-' + Date.now() + Math.random().toString(36).substr(2, 6),
    dueDate: nextDueDateString,
    subtasks: resetSubtasks,
    completed: false,
    completedAt: null,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  tasks.push(nextTask);
  saveTasksLocally();
  renderApp();
}

// --- Toggle Subtask in List Directly ---
function toggleListSubtask(taskId, subId) {
  tasks = tasks.map(t => {
    if (t.id === taskId) {
      const updatedSubtasks = t.subtasks.map(s => {
        if (s.id === subId) {
          return { ...s, completed: !s.completed };
        }
        return s;
      });
      return { ...t, subtasks: updatedSubtasks, updatedAt: Date.now() };
    }
    return t;
  });
  saveTasksLocally();
  renderTaskList();
}

// --- Task Deletion ---
function deleteTask(taskId) {
  if (confirm('Delete this task?')) {
    tasks = tasks.map(t => {
      if (t.id === taskId) {
        return { ...t, deleted: true, updatedAt: Date.now() };
      }
      return t;
    });
    saveTasksLocally();
    renderApp();
  }
}

// --- ICS Calendar Export File Builder ---
function exportTaskToIcs(task) {
  const formatIcsDate = (date) => {
    return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  };

  let startDate = new Date();
  if (task.dueDate) {
    startDate = new Date(task.dueDate);
    if (task.dueTime) {
      const [hours, minutes] = task.dueTime.split(':');
      startDate.setHours(parseInt(hours, 10));
      startDate.setMinutes(parseInt(minutes, 10));
    }
  }

  // End date is set 1 hour after start
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

  const cleanDescription = (task.desc || '')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tasks Sync Extension//EN',
    'BEGIN:VEVENT',
    `UID:${task.id}`,
    `DTSTAMP:${formatIcsDate(new Date())}`,
    `DTSTART:${formatIcsDate(startDate)}`,
    `DTEND:${formatIcsDate(endDate)}`,
    `SUMMARY:${task.title}`,
    `DESCRIPTION:${cleanDescription}`,
    task.location ? `LOCATION:${task.location.replace(/,/g, '\\,')}` : '',
    task.link ? `URL:${task.link}` : '',
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(line => line !== '');

  const icsContent = icsLines.join('\r\n');
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `${task.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --- Main UI Rendering Controller ---
function renderApp() {
  renderCategoryChips();
  renderTaskList();
  renderSettingsPanels();
}

function renderCategoryChips() {
  categoryChips.innerHTML = '';
  categories.forEach(cat => {
    const chip = document.createElement('div');
    chip.className = 'chip' + (selectedCategory === cat ? ' active' : '');
    chip.textContent = cat;
    
    // Add simple icon hints for predefined categories
    if (cat === 'All') chip.innerHTML = '<span class="material-symbols-outlined" style="font-size: 16px;">list</span>All';
    else if (cat === 'Work') chip.innerHTML = '<span class="material-symbols-outlined" style="font-size: 16px;">business_center</span>Work';
    else if (cat === 'Personal') chip.innerHTML = '<span class="material-symbols-outlined" style="font-size: 16px;">person</span>Personal';
    else if (cat === 'Shopping') chip.innerHTML = '<span class="material-symbols-outlined" style="font-size: 16px;">shopping_cart</span>Shopping';
    else if (cat === 'Health') chip.innerHTML = '<span class="material-symbols-outlined" style="font-size: 16px;">favorite</span>Health';
    
    chip.addEventListener('click', () => {
      selectedCategory = cat;
      renderCategoryChips();
      renderTaskList();
    });
    categoryChips.appendChild(chip);
  });
}

function renderTaskList() {
  activeTaskList.innerHTML = '';
  completedTaskList.innerHTML = '';

  // Filter tasks (ignore soft-deleted items)
  const filteredTasks = tasks.filter(t => {
    if (t.deleted) return false;
    
    const matchesCategory = (selectedCategory === 'All' || t.category === selectedCategory);
    
    const matchesSearch = !searchQuery || 
      t.title.toLowerCase().includes(searchQuery) || 
      (t.desc && t.desc.toLowerCase().includes(searchQuery)) ||
      (t.location && t.location.toLowerCase().includes(searchQuery)) ||
      (t.category && t.category.toLowerCase().includes(searchQuery));
      
    return matchesCategory && matchesSearch;
  });

  // Sort: respect manual order field first, then priority, then date
  const priorityWeight = { 'High': 3, 'Medium': 2, 'Low': 1 };

  const activeTasks = filteredTasks.filter(t => !t.completed);
  const completedTasks = filteredTasks.filter(t => t.completed);

  activeTasks.sort((a, b) => {
    // Manual drag order takes precedence
    if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
    const weightA = priorityWeight[a.priority] || 0;
    const weightB = priorityWeight[b.priority] || 0;
    if (weightB !== weightA) return weightB - weightA;
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });

  const activeCount = activeTasks.length;
  const completedCountVal = completedTasks.length;

  // Render Completed Header
  if (completedCountVal > 0) {
    completedHeaderRow.classList.remove('hidden');
    completedCount.textContent = completedCountVal;
  } else {
    completedHeaderRow.classList.add('hidden');
  }

  // Toggle Empty State visibility
  if (activeCount === 0 && completedCountVal === 0) {
    emptyState.classList.remove('hidden');
  } else {
    emptyState.classList.add('hidden');
  }

  activeTasks.forEach((task, idx) => {
    const li = createTaskCardDOM(task, idx, activeTasks.length);
    activeTaskList.appendChild(li);
  });

  completedTasks.forEach(task => {
    const li = createTaskCardDOM(task);
    completedTaskList.appendChild(li);
  });
}

function createTaskCardDOM(task, listIndex, listTotal) {
  const li = document.createElement('li');
  li.className = 'task-item';
  li.dataset.taskId = task.id;
  li.dataset.listIndex = listIndex ?? -1;

  if (task.completed) li.classList.add('completed');

  // Drag to reorder attributes & listeners (only for active tasks)
  if (!task.completed && listTotal > 1) {
    li.setAttribute('draggable', 'true');
    li.addEventListener('dragstart', (e) => {
      dragSrcIndex = listIndex;
      li.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    li.addEventListener('dragend', () => li.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom'));
    li.addEventListener('dragover', (e) => {
      e.preventDefault();
      const rect = li.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      li.classList.remove('drag-over-top', 'drag-over-bottom');
      li.classList.add(e.clientY < midY ? 'drag-over-top' : 'drag-over-bottom');
      e.dataTransfer.dropEffect = 'move';
    });
    li.addEventListener('dragleave', () => li.classList.remove('drag-over-top', 'drag-over-bottom'));
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      const dropIndex = listIndex;
      const isTop = li.classList.contains('drag-over-top');
      li.classList.remove('drag-over-top', 'drag-over-bottom');
      if (dragSrcIndex === null || dragSrcIndex === dropIndex) return;
      reorderActiveTasks(dragSrcIndex, dropIndex, isTop);
    });
  }

  // 1. Circular custom checkbox
  const checkboxContainer = document.createElement('label');
  checkboxContainer.className = 'checkbox-container';
  const chkInput = document.createElement('input');
  chkInput.type = 'checkbox';
  chkInput.checked = task.completed;
  chkInput.addEventListener('change', () => toggleTaskCompletion(task.id));
  
  const customChk = document.createElement('span');
  customChk.className = 'custom-checkbox';
  customChk.innerHTML = '<span class="material-symbols-outlined">check</span>';
  
  checkboxContainer.appendChild(chkInput);
  checkboxContainer.appendChild(customChk);

  // 2. Task Details Block
  const details = document.createElement('div');
  details.className = 'task-details';

  const title = document.createElement('span');
  title.className = 'task-title';
  title.textContent = task.title;
  details.appendChild(title);

  if (task.desc) {
    const desc = document.createElement('p');
    desc.style.fontSize = '12px';
    desc.style.color = 'var(--text-secondary)';
    desc.style.marginTop = '2px';
    desc.style.whiteSpace = 'nowrap';
    desc.style.overflow = 'hidden';
    desc.style.textOverflow = 'ellipsis';
    desc.textContent = task.desc;
    details.appendChild(desc);
  }

  // Subtask Indicators & Direct checklist toggle list
  if (task.subtasks && task.subtasks.length > 0) {
    const doneSubs = task.subtasks.filter(s => s.completed).length;
    const totalSubs = task.subtasks.length;
    
    const subContainer = document.createElement('div');
    subContainer.className = 'subtask-list-container';
    subContainer.style.marginTop = '4px';

    const subToggler = document.createElement('div');
    subToggler.style.display = 'flex';
    subToggler.style.alignItems = 'center';
    subToggler.style.gap = '4px';
    subToggler.style.fontSize = '11px';
    subToggler.style.color = 'var(--text-secondary)';
    subToggler.style.cursor = 'pointer';
    subToggler.innerHTML = `
      <span class="material-symbols-outlined" style="font-size: 14px;">playlist_add_check</span>
      <span>${doneSubs}/${totalSubs} Subtasks</span>
      <span class="material-symbols-outlined sub-chevron" style="font-size: 14px; transition: transform 0.2s;">expand_more</span>
    `;

    const subList = document.createElement('ul');
    subList.style.listStyle = 'none';
    subList.style.display = 'none';
    subList.style.flexDirection = 'column';
    subList.style.gap = '4px';
    subList.style.paddingLeft = '8px';
    subList.style.marginTop = '6px';
    subList.style.borderLeft = '1.5px solid var(--border-color)';

    task.subtasks.forEach(sub => {
      const subLi = document.createElement('li');
      subLi.style.display = 'flex';
      subLi.style.alignItems = 'center';
      subLi.style.gap = '6px';
      subLi.style.fontSize = '11px';

      const sChk = document.createElement('span');
      sChk.className = 'material-symbols-outlined';
      sChk.style.fontSize = '14px';
      sChk.style.cursor = 'pointer';
      sChk.style.color = sub.completed ? 'var(--chrome-blue)' : 'var(--text-disabled)';
      sChk.textContent = sub.completed ? 'check_circle' : 'radio_button_unchecked';
      sChk.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleListSubtask(task.id, sub.id);
      });

      const sText = document.createElement('span');
      sText.style.color = sub.completed ? 'var(--text-disabled)' : 'var(--text-primary)';
      if (sub.completed) sText.style.textDecoration = 'line-through';
      sText.textContent = sub.title;

      subLi.appendChild(sChk);
      subLi.appendChild(sText);
      subList.appendChild(subLi);
    });

    subToggler.addEventListener('click', (e) => {
      e.stopPropagation();
      const isExpanded = subList.style.display === 'flex';
      subList.style.display = isExpanded ? 'none' : 'flex';
      const chevron = subToggler.querySelector('.sub-chevron');
      if (isExpanded) {
        chevron.style.transform = 'rotate(0deg)';
      } else {
        chevron.style.transform = 'rotate(180deg)';
      }
    });

    subContainer.appendChild(subToggler);
    subContainer.appendChild(subList);
    details.appendChild(subContainer);
  }

  // 3. Badges Metadata container
  const meta = document.createElement('div');
  meta.className = 'task-meta';
  meta.style.marginTop = '5px';

  // Date / Due / Overdue badge — shown first and prominently
  if (task.dueDate) {
    const dateBadge = document.createElement('span');
    dateBadge.className = 'badge badge-date';
    
    const todayStr = getTodayDateString();
    const isOverdue = !task.completed && task.dueDate < todayStr;
    if (isOverdue) dateBadge.classList.add('overdue');

    let dateText = task.dueDate;
    if (task.dueDate === todayStr) dateText = 'Today';
    else if (task.dueDate === getTomorrowDateString()) dateText = 'Tomorrow';

    if (task.dueTime) dateText += ` ${formatTime12h(task.dueTime)}`;

    dateBadge.innerHTML = `<span class="material-symbols-outlined">calendar_today</span>${dateText}`;
    meta.appendChild(dateBadge);
  }

  // Repeat badge
  if (task.repeat && task.repeat !== 'none') {
    const repBadge = document.createElement('span');
    repBadge.className = 'badge badge-repeat';
    repBadge.innerHTML = `<span class="material-symbols-outlined">sync</span>${task.repeat}`;
    meta.appendChild(repBadge);
  }

  // Priority — single letter dot badge (H / M / L)
  if (task.priority) {
    const prioLower = task.priority.toLowerCase();
    const prioLetter = task.priority.charAt(0).toUpperCase(); // H, M, or L
    const prioBadge = document.createElement('span');
    prioBadge.className = `badge-priority-dot badge-priority-dot-${prioLower}`;
    prioBadge.title = task.priority;
    prioBadge.textContent = prioLetter;
    meta.appendChild(prioBadge);
  }

  if (meta.children.length > 0) {
    details.appendChild(meta);
  }

  // Click handler to open detailed view panel
  details.style.cursor = 'pointer';
  details.addEventListener('click', (e) => {
    if (e.target.closest('.subtask-list-container') || e.target.closest('a') || e.target.closest('.task-badge-icon')) {
      return;
    }
    openDetailPanel(task.id);
  });

  // 4. Hover Actions
  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const editBtn = document.createElement('button');
  editBtn.className = 'chrome-icon-button';
  editBtn.title = 'Edit task';
  editBtn.innerHTML = '<span class="material-symbols-outlined">edit</span>';
  editBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openCreatorPanel(task.id);
  });

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'chrome-icon-button';
  deleteBtn.title = 'Delete task';
  deleteBtn.innerHTML = '<span class="material-symbols-outlined">delete</span>';
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteTask(task.id);
  });

  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  li.appendChild(checkboxContainer);
  li.appendChild(details);
  li.appendChild(actions);

  return li;
}

function getTomorrowDateString() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const month = '' + (d.getMonth() + 1);
  const day = '' + d.getDate();
  const year = d.getFullYear();
  return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
}

function formatTime12h(time24) {
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  h = h ? h : 12; // 0 should be 12
  return `${h}:${mStr} ${ampm}`;
}

// Lightbox for base64 image click
function openImageLightbox(base64Src) {
  const overlay = document.createElement('div');
  overlay.style.position = 'fixed';
  overlay.style.top = '0';
  overlay.style.left = '0';
  overlay.style.width = '100vw';
  overlay.style.height = '100vh';
  overlay.style.backgroundColor = 'rgba(0,0,0,0.85)';
  overlay.style.zIndex = '9999';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.cursor = 'zoom-out';

  const img = document.createElement('img');
  img.src = base64Src;
  img.style.maxWidth = '90%';
  img.style.maxHeight = '90%';
  img.style.objectFit = 'contain';
  img.style.borderRadius = 'var(--radius-s)';
  img.style.border = '2px solid rgba(255,255,255,0.1)';

  overlay.appendChild(img);
  overlay.addEventListener('click', () => document.body.removeChild(overlay));
  document.body.appendChild(overlay);
}

// --- Settings Customizing Renders ---
function renderSettingsPanels() {
  populateSettingsDropdowns();

  // 1. Categories listing in Settings
  settingsCategoryList.innerHTML = '';
  categories.forEach(cat => {
    const li = document.createElement('li');
    li.className = 'settings-category-item';
    
    const span = document.createElement('span');
    span.className = 'settings-category-name';
    span.textContent = cat;
    li.appendChild(span);

    // Categories like 'All' cannot be deleted
    if (cat !== 'All') {
      const delBtn = document.createElement('button');
      delBtn.className = 'chrome-icon-button';
      delBtn.innerHTML = '<span class="material-symbols-outlined">close</span>';
      delBtn.addEventListener('click', () => {
        if (confirm(`Remove category "${cat}"? Tasks in this category will keep their label but category option will be removed.`)) {
          categories = categories.filter(c => c !== cat);
          saveAppStateLocally();
          renderApp();
        }
      });
      li.appendChild(delBtn);
    }
    settingsCategoryList.appendChild(li);
  });

  // 2. Priorities listing in Settings
  settingsPriorityList.innerHTML = '';
  priorities.forEach(prio => {
    const li = document.createElement('li');
    li.className = 'settings-category-item';
    
    const span = document.createElement('span');
    span.className = 'settings-category-name';
    span.textContent = prio;
    li.appendChild(span);

    // Prevent deleting core priorities if it causes crash
    const isCore = ['High', 'Medium', 'Low'].includes(prio);
    if (!isCore) {
      const delBtn = document.createElement('button');
      delBtn.className = 'chrome-icon-button';
      delBtn.innerHTML = '<span class="material-symbols-outlined">close</span>';
      delBtn.addEventListener('click', () => {
        if (confirm(`Remove priority "${prio}"?`)) {
          priorities = priorities.filter(p => p !== prio);
          if (appSettings.defaultPriority === prio) {
            appSettings.defaultPriority = 'Medium';
          }
          saveAppStateLocally();
          renderApp();
        }
      });
      li.appendChild(delBtn);
    }
    settingsPriorityList.appendChild(li);
  });
}

function addNewCategory() {
  const newCat = settingsCategoryInput.value.trim();
  if (!newCat) return;
  if (categories.includes(newCat)) {
    alert('Category already exists!');
    return;
  }
  categories.push(newCat);
  settingsCategoryInput.value = '';
  saveAppStateLocally();
  renderApp();
}

function addNewPriority() {
  const newPrio = settingsPriorityInput.value.trim();
  if (!newPrio) return;
  
  // Format to title case
  const formatted = newPrio.charAt(0).toUpperCase() + newPrio.slice(1).toLowerCase();
  
  if (priorities.includes(formatted)) {
    alert('Priority level already exists!');
    return;
  }
  priorities.push(formatted);
  settingsPriorityInput.value = '';
  saveAppStateLocally();
  renderApp();
}

// --- Firebase Configuration & Sync Engine ---
function populateFirebaseConfigFields() {
  // Config is hardcoded, no-op
}

function initFirebase() {
  if (!firebaseConfig) {
    updateSyncStatusUI();
    return;
  }

  try {
    firebaseApp = initializeApp(firebaseConfig);
    firebaseAuth = getAuth(firebaseApp);
    firestoreDb = getFirestore(firebaseApp);

    onAuthStateChanged(firebaseAuth, (user) => {
      currentUser = user;
      updateSyncStatusUI();
      
      if (user) {
        updateProfileAvatarUI(user.photoURL);
        startFirestoreSyncListener();
      } else {
        updateProfileAvatarUI(null);
        if (unsubscribeFirestore) {
          unsubscribeFirestore();
          unsubscribeFirestore = null;
        }
      }
    });
  } catch (error) {
    console.error("Firebase Initialization Error:", error);
    showSyncErrorUI(error);
  }
}

function updateProfileAvatarUI(photoURL) {
  if (photoURL) {
    settingsBtn.innerHTML = `<img src="${photoURL}" alt="Profile Avatar" style="width: 24px; height: 24px; border-radius: 50%; object-fit: cover;">`;
  } else {
    settingsBtn.innerHTML = `<span class="material-symbols-outlined" style="font-size: 22px;">account_circle</span>`;
  }
}

function updateSyncStatusUI() {
  if (!firebaseConfig) {
    syncStatusIcon.textContent = 'cloud_off';
    syncStatusIcon.style.color = 'var(--text-disabled)';
    syncStatusText.textContent = 'Offline (Local-only)';
    syncUserEmail.textContent = 'Sync is disabled.';
    syncAuthBtn.textContent = 'Connect';
    syncAuthBtn.classList.add('hidden');
    return;
  }

  syncAuthBtn.classList.remove('hidden');
  
  syncAuthBtn.style.padding = '';
  syncAuthBtn.style.fontSize = '';
  syncAuthBtn.style.height = '';

  if (currentUser) {
    if (syncError) {
      syncStatusIcon.textContent = 'warning';
      syncStatusIcon.style.color = 'var(--priority-high)'; // red
      syncStatusText.textContent = 'Sync Error';
      syncUserEmail.textContent = syncError;
      syncAuthBtn.textContent = 'Sign Out';
      syncAuthBtn.className = 'chrome-button-secondary danger-action sync-btn-auth';
    } else {
      syncStatusIcon.textContent = 'cloud_done';
      syncStatusIcon.style.color = 'var(--priority-low)'; // green
      if (syncStatusText.textContent !== 'Syncing...' && syncStatusText.textContent !== 'Sync Finished') {
        syncStatusText.textContent = 'Cloud Synced';
      }
      syncUserEmail.textContent = currentUser.email;
      syncAuthBtn.textContent = 'Sign Out';
      syncAuthBtn.className = 'chrome-button-secondary danger-action sync-btn-auth';
    }
  } else {
    syncStatusIcon.textContent = 'cloud_off';
    syncStatusIcon.style.color = 'var(--text-secondary)';
    syncStatusText.textContent = 'Signed Out';
    syncUserEmail.textContent = 'Sign in to restore and backup tasks';
    syncAuthBtn.textContent = 'Sign In';
    syncAuthBtn.className = 'chrome-button-primary sync-btn-auth';
  }
}

function showSyncErrorUI(error) {
  syncError = error.message || String(error);
  if (syncStatusIcon) syncStatusIcon.classList.remove('rotating');
  updateSyncStatusUI();
}

function showWelcomeSplash(userName) {
  welcomeOverlayTitle.textContent = `Welcome, ${userName || 'User'}!`;
  welcomeOverlaySub.textContent = "Synchronizing your dashboard...";
  welcomeOverlay.classList.remove('hidden');
  setTimeout(() => {
    welcomeOverlay.classList.add('hidden');
  }, 2200);
}

function showSignOutSplash() {
  welcomeOverlayTitle.textContent = "Goodbye!";
  welcomeOverlaySub.textContent = "Signing out of cloud sync...";
  welcomeOverlay.classList.remove('hidden');
  setTimeout(() => {
    welcomeOverlay.classList.add('hidden');
  }, 1200);
}

function setCloudSyncing(isSyncing) {
  if (!currentUser || syncError) return;

  if (isSyncing) {
    if (syncStatusTimeout) {
      clearTimeout(syncStatusTimeout);
      syncStatusTimeout = null;
    }
    syncStatusText.textContent = 'Syncing...';
    syncStatusIcon.textContent = 'sync';
    syncStatusIcon.classList.add('rotating');
  } else {
    syncStatusIcon.classList.remove('rotating');
    syncStatusIcon.textContent = 'cloud_done';
    syncStatusText.textContent = 'Sync Finished';
    
    syncStatusTimeout = setTimeout(() => {
      if (currentUser && !syncError) {
        syncStatusText.textContent = 'Cloud Synced';
      }
      syncStatusTimeout = null;
    }, 2500);
  }
}

// Google Sign-in Handler via extension Identity API
function handleAuthButtonClick() {
  if (currentUser) {
    signOut(firebaseAuth)
      .then(() => {
        currentUser = null;
        syncError = null;
        updateSyncStatusUI();
        updateProfileAvatarUI(null);
        showSignOutSplash();
      })
      .catch(err => {
        console.error("Sign Out Error:", err);
      });
  } else {
    if (!firebaseConfig || !firebaseConfig.clientId) {
      showSyncErrorUI(new Error('Firebase Client ID is not configured.'));
      return;
    }

    try {
      const redirectUrl = chrome.identity.getRedirectURL();
      const clientId = firebaseConfig.clientId;
      const scopes = ['profile', 'email'].join(' ');
      const nonce = Math.random().toString(36).substring(2, 15);
      
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
        `client_id=${encodeURIComponent(clientId)}&` +
        `response_type=id_token&` +
        `redirect_uri=${encodeURIComponent(redirectUrl)}&` +
        `scope=${encodeURIComponent(scopes)}&` +
        `nonce=${encodeURIComponent(nonce)}`;

      syncStatusText.textContent = 'Connecting...';
      syncAuthBtn.disabled = true;

      chrome.identity.launchWebAuthFlow({
        url: authUrl,
        interactive: true
      }, (responseUrl) => {
        syncAuthBtn.disabled = false;
        
        if (chrome.runtime.lastError || !responseUrl) {
          const errMsg = chrome.runtime.lastError ? chrome.runtime.lastError.message : 'User cancelled authentication popup.';
          console.error("Google Auth Flow Error:", errMsg);
          showSyncErrorUI(new Error(`Google Sign-In failed: ${errMsg}`));
          return;
        }

        const urlObj = new URL(responseUrl);
        const params = new URLSearchParams(urlObj.hash.substring(1));
        const idToken = params.get('id_token');

        if (!idToken) {
          showSyncErrorUI(new Error('Could not retrieve credentials from Google response.'));
          return;
        }

        const credential = GoogleAuthProvider.credential(idToken);
        signInWithCredential(firebaseAuth, credential)
          .then((result) => {
            isFirstSyncOnLogin = true;
            showWelcomeSplash(result.user.displayName);
          })
          .catch((authError) => {
            console.error("Firebase Signin with Credential Error:", authError);
            showSyncErrorUI(authError);
          });
      });
    } catch (err) {
      console.error("Identity flow instantiation error:", err);
      showSyncErrorUI(err);
      syncAuthBtn.disabled = false;
    }
  }
}

// --- Bi-directional Sync Controller ---
function startFirestoreSyncListener() {
  if (!firestoreDb || !currentUser) return;

  if (unsubscribeFirestore) {
    unsubscribeFirestore();
  }

  const tasksRef = collection(firestoreDb, 'users', currentUser.uid, 'tasks');
  
  // Start real-time listener for tasks
  unsubscribeFirestore = onSnapshot(tasksRef, (snapshot) => {
    syncError = null;
    let cloudTasks = [];
    snapshot.forEach(doc => {
      cloudTasks.push(doc.data());
    });

    if (isFirstSyncOnLogin) {
      isFirstSyncOnLogin = false;
      const activeCloudTasks = cloudTasks.filter(t => !t.deleted);
      if (activeCloudTasks.length > 0) {
        // Intercept and show visual in-app banner for choice
        pendingCloudTasks = cloudTasks;
        syncPromptBanner.classList.remove('hidden');
        return;
      }
    }

    reconcileAndMergeTasks(cloudTasks);
  }, (error) => {
    console.error("Firestore real-time listener error:", error);
    showSyncErrorUI(error);
  });

  // Pull settings, categories, and priorities once on load
  const stateDocRef = doc(firestoreDb, 'users', currentUser.uid, 'settings', 'appState');
  getDocs(collection(firestoreDb, 'users', currentUser.uid, 'settings'))
    .then((querySnapshot) => {
      querySnapshot.forEach(d => {
        if (d.id === 'appState') {
          const appState = d.data();
          let stateChanged = false;

          if (appState.categories) {
            const mergedCats = Array.from(new Set([...categories, ...appState.categories]));
            if (JSON.stringify(categories) !== JSON.stringify(mergedCats)) {
              categories = mergedCats;
              stateChanged = true;
            }
          }
          if (appState.priorities) {
            const mergedPrios = Array.from(new Set([...priorities, ...appState.priorities]));
            if (JSON.stringify(priorities) !== JSON.stringify(mergedPrios)) {
              priorities = mergedPrios;
              stateChanged = true;
            }
          }
          if (appState.settings) {
            appSettings = { ...appSettings, ...appState.settings };
            stateChanged = true;
          }

          if (stateChanged) {
            saveAppStateLocally();
            renderApp();
          }
        }
      });
    })
    .catch((err) => {
      console.error("Error fetching remote metadata state:", err);
      showSyncErrorUI(err);
    });
}

// Local vs Cloud task reconciler (Local-First Conflict Resolution)
// Full restore: replaces local tasks entirely with cloud tasks (user-chosen)
function restoreFromCloud(cloudTasks) {
  const activeTasks = cloudTasks.filter(t => !t.deleted);
  tasks = activeTasks;
  localStorage.setItem('tasks', JSON.stringify(tasks));
  if (chrome && chrome.storage && chrome.storage.local) {
    chrome.storage.local.set({ tasks });
  }
  renderApp();
}

function reconcileAndMergeTasks(cloudTasks) {
  let localModified = false;
  const cloudTaskMap = new Map(cloudTasks.map(t => [t.id, t]));
  const localTaskMap = new Map(tasks.map(t => [t.id, t]));

  // 1. Process tasks present in Cloud
  cloudTaskMap.forEach((cloudTask, taskId) => {
    const localTask = localTaskMap.get(taskId);
    if (!localTask) {
      if (!cloudTask.deleted) {
        tasks.push(cloudTask);
        localModified = true;
      }
    } else {
      const cloudTime = cloudTask.updatedAt || 0;
      const localTime = localTask.updatedAt || 0;
      if (cloudTime > localTime) {
        tasks = tasks.map(t => (t.id === taskId ? cloudTask : t));
        localModified = true;
      } else if (localTime > cloudTime) {
        uploadTaskToCloud(localTask);
      }
    }
  });

  // 2. Process tasks present locally but not in Cloud
  localTaskMap.forEach((localTask, taskId) => {
    if (!cloudTaskMap.get(taskId)) {
      if (!localTask.deleted) {
        uploadTaskToCloud(localTask);
      } else {
        tasks = tasks.filter(t => t.id !== taskId);
        localModified = true;
      }
    }
  });

  if (localModified) {
    localStorage.setItem('tasks', JSON.stringify(tasks));
    if (chrome && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ tasks });
    }
    renderTaskList();
  }
}

function uploadTaskToCloud(task) {
  if (!firestoreDb || !currentUser) return;
  setCloudSyncing(true);
  const taskRef = doc(firestoreDb, 'users', currentUser.uid, 'tasks', task.id);
  setDoc(taskRef, task)
    .then(() => {
      syncError = null;
      setCloudSyncing(false);
      updateSyncStatusUI();
    })
    .catch(err => {
      console.error("Error uploading task to cloud:", err);
      showSyncErrorUI(err);
    });
}

function syncTasksToCloud() {
  if (!firestoreDb || !currentUser) return;
  
  const batch = writeBatch(firestoreDb);
  let batchCount = 0;

  tasks.forEach(task => {
    const taskRef = doc(firestoreDb, 'users', currentUser.uid, 'tasks', task.id);
    batch.set(taskRef, task);
    batchCount++;
  });

  if (batchCount > 0) {
    setCloudSyncing(true);
    batch.commit()
      .then(() => {
        syncError = null;
        setCloudSyncing(false);
        updateSyncStatusUI();
        const initialLen = tasks.length;
        tasks = tasks.filter(t => !t.deleted);
        if (tasks.length !== initialLen) {
          localStorage.setItem('tasks', JSON.stringify(tasks));
          if (chrome && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ tasks });
          }
          renderTaskList();
        }
      })
      .catch(err => {
        console.error("Batch synchronization commit error:", err);
        showSyncErrorUI(err);
      });
  }
}

function syncAppStateToCloud() {
  if (!firestoreDb || !currentUser) return;
  
  setCloudSyncing(true);
  const stateDocRef = doc(firestoreDb, 'users', currentUser.uid, 'settings', 'appState');
  setDoc(stateDocRef, {
    categories: categories,
    priorities: priorities,
    settings: appSettings,
    updatedAt: Date.now()
  })
    .then(() => {
      syncError = null;
      setCloudSyncing(false);
      updateSyncStatusUI();
    })
    .catch(err => {
      console.error("Error syncing app settings metadata:", err);
      showSyncErrorUI(err);
    });
}

function overwriteCloudWithLocal(cloudTasks) {
  if (!firestoreDb || !currentUser) return;

  setCloudSyncing(true);
  const localTaskMap = new Map(tasks.map(t => [t.id, t]));
  const batch = writeBatch(firestoreDb);

  // 1. Delete all tasks in the cloud that are not present locally
  cloudTasks.forEach(cloudTask => {
    if (!localTaskMap.has(cloudTask.id)) {
      const docRef = doc(firestoreDb, 'users', currentUser.uid, 'tasks', cloudTask.id);
      batch.delete(docRef);
    }
  });

  // 2. Upload/Save all local tasks to Firestore
  tasks.forEach(localTask => {
    const docRef = doc(firestoreDb, 'users', currentUser.uid, 'tasks', localTask.id);
    batch.set(docRef, { ...localTask, updatedAt: Date.now() });
  });

  batch.commit()
    .then(() => {
      console.log("Cloud database successfully overwritten with local tasks.");
      syncError = null;
      setCloudSyncing(false);
      updateSyncStatusUI();
    })
    .catch(err => {
      console.error("Error overwriting cloud with local tasks:", err);
      showSyncErrorUI(err);
    });
}

// ===== MICROPHONE PERMISSION =====
async function ensureMicrophonePermission() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(track => track.stop());
    return true;
  } catch (err) {
    console.error("Microphone permission check failed:", err);
    return false;
  }
}

// Helper to parse date string strictly in local timezone instead of UTC to avoid timezone/day shift bugs
function parseLocalDate(dateStr) {
  if (!dateStr) return new Date();
  const [year, month, day] = dateStr.split('-').map(num => parseInt(num, 10));
  return new Date(year, month - 1, day);
}

// ===== DRAG TO REORDER =====
function reorderActiveTasks(fromIndex, toIndex, dropOnTop) {
  // Get only the active (non-deleted, non-completed) tasks in current order
  const activeTasks = tasks.filter(t => !t.deleted && !t.completed);

  // Sort them the same way as renderTaskList does right now
  const priorityWeight = { 'High': 3, 'Medium': 2, 'Low': 1 };
  activeTasks.sort((a, b) => {
    if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
    const wA = priorityWeight[a.priority] || 0;
    const wB = priorityWeight[b.priority] || 0;
    if (wB !== wA) return wB - wA;
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });

  // Splice to reorder
  const [moved] = activeTasks.splice(fromIndex, 1);
  const insertAt = dropOnTop ? toIndex : toIndex + 1;
  activeTasks.splice(Math.min(insertAt, activeTasks.length), 0, moved);

  // Write new order values back into the main tasks array
  activeTasks.forEach((t, idx) => {
    const taskInMain = tasks.find(m => m.id === t.id);
    if (taskInMain) {
      taskInMain.order = idx;
      taskInMain.updatedAt = Date.now();
    }
  });

  saveTasksLocally();
  renderTaskList();
}

// ===== GOOGLE CALENDAR =====
function openInGoogleCalendar(task) {
  let startStr = '';
  let endStr = '';

  if (task.dueDate) {
    const dateParts = task.dueDate.split('-');
    if (task.dueTime) {
      // Date + Time → timed event (1 hour duration)
      const [h, m] = task.dueTime.split(':');
      const start = new Date(
        parseInt(dateParts[0]), parseInt(dateParts[1]) - 1, parseInt(dateParts[2]),
        parseInt(h), parseInt(m)
      );
      const end = new Date(start.getTime() + 60 * 60 * 1000); // +1 hour
      const fmt = d =>
        `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}00`;
      startStr = fmt(start);
      endStr = fmt(end);
    } else {
      // All-day event
      const fmt = s => s.replace(/-/g, '');
      startStr = fmt(task.dueDate);
      // End = next day for all-day
      const d = new Date(task.dueDate);
      d.setDate(d.getDate() + 1);
      endStr = fmt(d.toISOString().slice(0, 10));
    }
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: task.title,
    ...(startStr && endStr ? { dates: `${startStr}/${endStr}` } : {}),
    ...(task.desc ? { details: task.desc } : {}),
    ...(task.location ? { location: task.location } : {}),
  });

  const url = `https://calendar.google.com/calendar/r/eventedit?${params.toString()}`;
  window.open(url, '_blank');
}

