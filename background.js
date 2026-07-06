// Set panel behavior to open sidepanel on action click (Chrome 116+)
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error("Error setting side panel behavior:", error));
}

// Handle notification alarms
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name.startsWith("task-reminder-")) {
    const taskId = alarm.name.replace("task-reminder-", "");
    
    chrome.storage.local.get(["tasks"], (result) => {
      const tasks = result.tasks || [];
      const task = tasks.find(t => t.id === taskId);
      
      if (task && !task.completed) {
        const priorityLabel = task.priority ? `[${task.priority.toUpperCase()}] ` : '';
        const timeLabel = task.dueTime
          ? ` — due at ${task.dueTime}`
          : ' — due today';

        const options = {
          type: "basic",
          iconUrl: "icon.png",
          title: `⏰ ${priorityLabel}${task.title}`,
          message: (task.desc || 'Tap to open Tasks') + timeLabel,
          priority: 2,
          requireInteraction: true
        };
        
        chrome.notifications.create(`notify-${task.id}`, options, (notificationId) => {
          if (chrome.runtime.lastError) {
            console.error("Notification error:", chrome.runtime.lastError);
            options.iconUrl = "";
            chrome.notifications.create(`notify-${task.id}`, options);
          }
        });
      }
    });
  }
});

// Open sidepanel when user clicks a notification
chrome.notifications.onClicked.addListener((notificationId) => {
  chrome.notifications.clear(notificationId);
  // Open the sidepanel by triggering the action
  if (chrome.sidePanel && chrome.sidePanel.open) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.sidePanel.open({ tabId: tabs[0].id }).catch(() => {});
      }
    });
  }
});

// Reschedule alarms when the extension is updated, loaded, or tasks storage changes
chrome.runtime.onInstalled.addListener(() => {
  rescheduleAllAlarms();
});

chrome.runtime.onStartup.addListener(() => {
  rescheduleAllAlarms();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.tasks) {
    rescheduleAllAlarms();
  }
});

function rescheduleAllAlarms() {
  chrome.storage.local.get(["tasks"], (result) => {
    const tasks = result.tasks || [];
    chrome.alarms.clearAll(() => {
      const now = Date.now();
      tasks.forEach(task => {
        if (!task.completed && task.dueDate) {
          // Parse due date in client local timezone to prevent day-shift bugs
          const [year, month, day] = task.dueDate.split("-").map(num => parseInt(num, 10));
          const date = new Date(year, month - 1, day);
          
          if (task.dueTime) {
            const [hours, minutes] = task.dueTime.split(":").map(num => parseInt(num, 10));
            date.setHours(hours, minutes, 0, 0);
          } else {
            // Default to 9:00 AM on due date if no time is specified
            date.setHours(9, 0, 0, 0);
          }
          
          const dueTimeMs = date.getTime();
          
          if (task.reminderOffset !== undefined && task.reminderOffset !== null) {
            const offsetMinutes = parseInt(task.reminderOffset, 10);
            const reminderTime = dueTimeMs - (offsetMinutes * 60 * 1000);
            if (reminderTime > now) {
              chrome.alarms.create(`task-reminder-${task.id}`, {
                when: reminderTime
              });
            }
          } else if (dueTimeMs > now) {
            chrome.alarms.create(`task-reminder-${task.id}`, {
              when: dueTimeMs
            });
          }
        }
      });
    });
  });
}
