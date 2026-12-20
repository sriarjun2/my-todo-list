
// ==========================================
// 1. ELEMENTS AND APPLICATION DATA
// ==========================================

const $ = (id) => document.getElementById(id);

const STORAGE_KEY = "todoTasks";
const POMODORO_KEY = "pomodoroData";

let tasks = [];
let currentView = "all";
let selectedCalendarDate = todayString();
let calendarDate = new Date();

const categories = ["Study", "Work", "Personal", "Health", "Other"];

const taskForm = $("taskForm");
const taskInput = $("taskInput");
const taskList = $("taskList");

let FOCUS_DURATIONS = {
    focus: 25 * 60,
    short: 5 * 60,
    long: 15 * 60
};

const MODE_LABELS = {
    focus: "FOCUS SESSION",
    short: "SHORT BREAK",
    long: "LONG BREAK"
};

let pomodoro = {
    mode: "focus",
    remaining: FOCUS_DURATIONS.focus,
    endTime: null,
    running: false,
    completedFocusSessions: 0,
    history: []
};

let timerInterval = null;


// ==========================================
// 2. DATE AND GENERAL HELPERS
// ==========================================

function todayString() {
    return dateString(new Date());
}

function dateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function parseDate(value) {
    if (!value) return null;

    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, amount) {
    const result = new Date(date);
    result.setDate(result.getDate() + amount);
    return result;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatDate(value) {
    if (!value) return "No date";

    const date = parseDate(value);

    return date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function isSameOrAfter(dateA, dateB) {
    return startOfDay(dateA).getTime() >= startOfDay(dateB).getTime();
}

function isSameOrBefore(dateA, dateB) {
    return startOfDay(dateA).getTime() <= startOfDay(dateB).getTime();
}


// ==========================================
// 3. LOAD AND SAVE TASKS
// ==========================================

function loadTasks() {
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");

        if (!Array.isArray(stored)) return [];

        return stored.map((task, index) => ({
            ...task,
            id: task.id ?? Date.now() + index,
            name: task.name || task.text || "",
            completed: Boolean(task.completed),
            priority: task.priority || "Medium",
            category: task.category || "Other",
            recurrence: task.recurrence || "One-time",
            startDate: task.startDate || "",
            endDate: task.endDate || "",
            completions: Array.isArray(task.completions) ? task.completions : [],
            notifiedDates: Array.isArray(task.notifiedDates) ? task.notifiedDates : [],
            createdAt: task.createdAt || new Date().toISOString()
        })).filter(task => task.name.trim() !== "");

    } catch (error) {
        console.error("Could not load tasks:", error);
        return [];
    }
}

function saveTasks() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}


// ==========================================
// 4. TASK SCHEDULING AND COMPLETION
// ==========================================

function isScheduled(task, date) {
    const target = startOfDay(date);
    const start = parseDate(task.startDate) || startOfDay(new Date());
    const end = task.endDate ? parseDate(task.endDate) : null;

    if (!isSameOrAfter(target, start)) return false;
    if (end && !isSameOrBefore(target, end)) return false;

    if (task.recurrence === "Daily") return true;

    if (task.recurrence === "Weekly") {
        return target.getDay() === start.getDay();
    }

    if (task.recurrence === "Monthly") {
        const lastDayOfTargetMonth = new Date(
            target.getFullYear(),
            target.getMonth() + 1,
            0
        ).getDate();

        const scheduledDay = Math.min(start.getDate(), lastDayOfTargetMonth);

        return target.getDate() === scheduledDay;
    }

    return dateString(target) === dateString(start);
}

function isCompletedOn(task, date) {
    return task.completions.includes(dateString(date));
}

function isCompletedForDate(task, date) {
    return isScheduled(task, date) && isCompletedOn(task, date);
}

function getTasksForDate(date) {
    return tasks.filter(task => isScheduled(task, date));
}

function isOverdue(task) {
    if (!task.startDate || task.completed) return false;

    const today = parseDate(todayString());
    const start = parseDate(task.startDate);

    if (task.recurrence === "One-time") {
        return start < today;
    }

    if (task.endDate && parseDate(task.endDate) < today) {
        return false;
    }

    let check = new Date(start);
    const end = parseDate(todayString());

    while (check < end) {
        if (isScheduled(task, check) && !isCompletedOn(task, check)) {
            return true;
        }

        check = addDays(check, 1);
    }

    return false;
}


// ==========================================
// 5. ADD, EDIT, COMPLETE AND DELETE TASKS
// ==========================================

taskForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const name = taskInput.value.trim();

    if (!name) return;

    const startDate = $("startDateInput").value || todayString();
    const endDate = $("endDateInput").value;

    if (endDate && endDate < startDate) {
        alert("End date cannot be before the start date.");
        return;
    }

    tasks.push({
        id: Date.now(),
        name,
        completed: false,
        priority: $("priorityInput").value,
        category: $("categoryInput").value,
        recurrence: $("recurrenceInput").value,
        startDate,
        endDate,
        reminder: $("reminderInput").value,
        completions: [],
        notifiedDates: [],
        createdAt: new Date().toISOString()
    });

    saveTasks();

    taskForm.reset();

    $("priorityInput").value = "Medium";
    $("recurrenceInput").value = "One-time";

    refresh();
});

function toggleTask(id) {
    const task = tasks.find(item => item.id === id);

    if (!task) return;

    const today = todayString();
    const alreadyCompleted = task.completions.includes(today);

    if (alreadyCompleted) {
        task.completions = task.completions.filter(date => date !== today);
    } else {
        task.completions.push(today);
    }

    if (task.recurrence === "One-time") {
        task.completed = !alreadyCompleted;
    }

    saveTasks();
    refresh();
}

function editTask(id) {
    const task = tasks.find(item => item.id === id);

    if (!task) return;

    const name = prompt("Edit task name:", task.name);

    if (name === null) return;

    const trimmedName = name.trim();

    if (!trimmedName) {
        alert("Task name cannot be empty.");
        return;
    }

    const priority = prompt(
        "Priority: High, Medium or Low",
        task.priority
    );

    if (priority === null) return;

    const validPriorities = ["High", "Medium", "Low"];

    if (!validPriorities.includes(priority)) {
        alert("Please enter High, Medium or Low.");
        return;
    }

    const category = prompt(
        "Category: Study, Work, Personal, Health or Other",
        task.category
    );

    if (category === null) return;

    if (!categories.includes(category)) {
        alert("Please enter a valid category.");
        return;
    }

    const recurrence = prompt(
        "Repeat: One-time, Daily, Weekly or Monthly",
        task.recurrence
    );

    if (recurrence === null) return;

    if (!["One-time", "Daily", "Weekly", "Monthly"].includes(recurrence)) {
        alert("Please enter a valid repeat option.");
        return;
    }

    const startDate = prompt(
        "Start date (YYYY-MM-DD):",
        task.startDate || ""
    );

    if (startDate === null) return;

    const endDate = prompt(
        "End date (YYYY-MM-DD), or leave blank:",
        task.endDate || ""
    );

    if (endDate === null) return;

    if (startDate && !parseDate(startDate)) {
        alert("Please enter the start date in YYYY-MM-DD format.");
        return;
    }

    if (endDate && !parseDate(endDate)) {
        alert("Please enter the end date in YYYY-MM-DD format.");
        return;
    }

    if (startDate && endDate && endDate < startDate) {
        alert("End date cannot be before the start date.");
        return;
    }

    const reminder = prompt(
        "Reminder time (HH:MM), or leave blank:",
        task.reminder || ""
    );

    if (reminder === null) return;

    task.name = trimmedName;
    task.priority = priority;
    task.category = category;
    task.recurrence = recurrence;
    task.startDate = startDate;
    task.endDate = endDate;
    task.reminder = reminder;

    saveTasks();
    refresh();
}

function deleteTask(id) {
    if (!confirm("Are you sure you want to delete this task?")) return;

    tasks = tasks.filter(task => task.id !== id);

    saveTasks();
    refresh();
}


// ==========================================
// 6. TASK FILTERING AND DISPLAY
// ==========================================

function getVisibleTasks() {
    let visible = [...tasks];

    if (currentView === "today") {
        visible = visible.filter(task =>
            isScheduled(task, parseDate(todayString()))
        );

    } else if (currentView === "upcoming") {
        visible = visible.filter(task => {
            if (!task.startDate || task.completed) return false;

            return parseDate(task.startDate) > parseDate(todayString());
        });

    } else if (currentView === "overdue") {
        visible = visible.filter(isOverdue);
    }

    const search = $("searchInput").value.toLowerCase().trim();
    const category = $("filterCategory").value;
    const status = $("filterStatus").value;
    const sort = $("sortTasks").value;

    if (search) {
        visible = visible.filter(task =>
            task.name.toLowerCase().includes(search)
        );
    }

    if (category !== "all") {
        visible = visible.filter(task => task.category === category);
    }

    if (status === "pending") {
        visible = visible.filter(task => {
            if (task.recurrence === "One-time") return !task.completed;

            return !isCompletedOn(task, parseDate(todayString()));
        });
    }

    if (status === "completed") {
        visible = visible.filter(task => {
            if (task.recurrence === "One-time") return task.completed;

            return isCompletedOn(task, parseDate(todayString()));
        });
    }

    if (sort === "recent") {
        visible.sort((a, b) =>
            new Date(b.createdAt) - new Date(a.createdAt)
        );

    } else if (sort === "priority") {
        const order = { High: 1, Medium: 2, Low: 3 };

        visible.sort((a, b) =>
            order[a.priority] - order[b.priority]
        );

    } else if (sort === "due") {
        visible.sort((a, b) =>
            (a.startDate || "9999").localeCompare(b.startDate || "9999")
        );

    } else if (sort === "name") {
        visible.sort((a, b) => a.name.localeCompare(b.name));
    }

    return visible;
}

function renderTasks() {
    const visible = getVisibleTasks();

    if (!visible.length) {
        taskList.innerHTML = `
            <div class="empty-state">
                No tasks found. Add a task to get started.
            </div>
        `;
        return;
    }

    taskList.innerHTML = visible.map(task => {
        const doneToday = isCompletedOn(task, parseDate(todayString()));

        const isDone = task.recurrence === "One-time"
            ? task.completed
            : doneToday;

        const recurrenceText = task.recurrence === "One-time"
            ? "One-time"
            : `Repeats ${task.recurrence}`;

        return `
            <article class="task-item ${isDone ? "completed" : ""}">
                <input
                    class="task-check"
                    type="checkbox"
                    ${isDone ? "checked" : ""}
                    aria-label="Mark task complete"
                    onchange="toggleTask(${Number(task.id)})"
                >

                <div class="task-content">
                    <div class="task-name">${escapeHTML(task.name)}</div>

                    <div class="task-meta">
                        <span class="tag">${escapeHTML(task.category)}</span>

                        <span class="tag priority-${task.priority.toLowerCase()}">
                            ${escapeHTML(task.priority)} Priority
                        </span>

                        <span>${escapeHTML(recurrenceText)}</span>

                        <span>Start: ${escapeHTML(formatDate(task.startDate))}</span>

                        ${task.endDate
                            ? `<span>End: ${escapeHTML(formatDate(task.endDate))}</span>`
                            : ""}

                        ${task.reminder
                            ? `<span>Reminder: ${escapeHTML(task.reminder)}</span>`
                            : ""}
                    </div>
                </div>

                <div class="task-actions">
                    <button onclick="editTask(${Number(task.id)})">Edit</button>
                    <button onclick="deleteTask(${Number(task.id)})">Delete</button>
                </div>
            </article>
        `;
    }).join("");
}


// ==========================================
// 7. DASHBOARD STATISTICS
// ==========================================

function renderStats() {
    const total = tasks.length;
    const completed = tasks.filter(task => task.completed).length;
    const pending = total - completed;

    const percentage = total
        ? Math.round(completed / total * 100)
        : 0;

    $("totalTasks").textContent = total;
    $("completedTasks").textContent = completed;
    $("pendingTasks").textContent = pending;
    $("progressPercent").textContent = `${percentage}%`;

    $("progressBar").style.width = `${percentage}%`;
}

function renderTodayOverview() {
    const today = parseDate(todayString());
    const todaysTasks = getTasksForDate(today);

    const completed = todaysTasks.filter(task =>
        isCompletedOn(task, today)
    ).length;

    const pending = todaysTasks.length - completed;

    const percentage = todaysTasks.length
        ? Math.round(completed / todaysTasks.length * 100)
        : 0;

    $("todayOverview").innerHTML = `
        <span class="overview-item">Scheduled: ${todaysTasks.length}</span>
        <span class="overview-item">Completed: ${completed}</span>
        <span class="overview-item">Pending: ${pending}</span>
        <span class="overview-item">Today's progress: ${percentage}%</span>
    `;
}

function renderCategoryStats() {
    $("categoryStats").innerHTML = categories.map(category => {
        const count = tasks.filter(task =>
            task.category === category
        ).length;

        return `
            <div class="category-stat">
                <span>${category}</span>
                <strong>${count}</strong>
            </div>
        `;
    }).join("");
}

function renderOverdue() {
    const overdue = tasks.filter(isOverdue);

    $("overdueTasks").innerHTML = overdue.length
        ? overdue.map(task => `
            <div class="mini-task">
                <strong>${escapeHTML(task.name)}</strong>
                <div class="muted">
                    Due: ${escapeHTML(formatDate(task.startDate))}
                </div>
            </div>
        `).join("")
        : `<div class="empty-state">No overdue tasks. Great work!</div>`;
}

function renderUpcoming() {
    const upcoming = tasks.filter(task =>
        task.startDate &&
        !task.completed &&
        parseDate(task.startDate) > parseDate(todayString())
    ).sort((a, b) =>
        a.startDate.localeCompare(b.startDate)
    ).slice(0, 5);

    $("upcomingTasks").innerHTML = upcoming.length
        ? upcoming.map(task => `
            <div class="mini-task">
                <strong>${escapeHTML(task.name)}</strong>
                <div class="muted">
                    ${escapeHTML(formatDate(task.startDate))}
                </div>
            </div>
        `).join("")
        : `<div class="empty-state">No upcoming tasks.</div>`;
}


// ==========================================
// 8. PRODUCTIVITY ANALYTICS
// ==========================================

function getAnalyticsDates(period) {
    const today = parseDate(todayString());

    if (period === "daily") return [today];

    if (period === "weekly") {
        const mondayOffset = (today.getDay() + 6) % 7;
        const monday = addDays(today, -mondayOffset);

        return Array.from({ length: 7 }, (_, index) =>
            addDays(monday, index)
        );
    }

    const first = new Date(
        today.getFullYear(),
        today.getMonth(),
        1
    );

    const last = new Date(
        today.getFullYear(),
        today.getMonth() + 1,
        0
    );

    return Array.from({ length: last.getDate() }, (_, index) =>
        addDays(first, index)
    );
}

function completedCountForDate(date) {
    return tasks.filter(task =>
        isCompletedForDate(task, date)
    ).length;
}

function calculateCurrentStreak() {
    const completionDates = new Set();

    tasks.forEach(task => {
        task.completions.forEach(date =>
            completionDates.add(date)
        );
    });

    let date = parseDate(todayString());

    if (!completionDates.has(dateString(date))) {
        date = addDays(date, -1);
    }

    let streak = 0;

    while (completionDates.has(dateString(date))) {
        streak++;
        date = addDays(date, -1);
    }

    return streak;
}

function renderAnalytics() {
    const period = $("analyticsPeriod").value;
    const dates = getAnalyticsDates(period);
    const today = parseDate(todayString());

    let completed = 0;
    let scheduled = 0;

    dates.forEach(date => {
        if (date > today) return;

        const dailyTasks = getTasksForDate(date);

        scheduled += dailyTasks.length;

        completed += dailyTasks.filter(task =>
            isCompletedOn(task, date)
        ).length;
    });

    const pending = Math.max(0, scheduled - completed);

    const rate = scheduled
        ? Math.round(completed / scheduled * 100)
        : 0;

    $("analyticsCompleted").textContent = completed;
    $("analyticsPending").textContent = pending;
    $("analyticsRate").textContent = `${rate}%`;
    $("currentStreak").textContent = `${calculateCurrentStreak()} days`;

    $("chartHeading").textContent =
        period === "daily" ? "Today's Productivity" :
        period === "weekly" ? "Weekly Productivity" :
        "Monthly Productivity";

    const chartDates = period === "monthly"
        ? dates.filter((date, index) =>
            index % 3 === 0 || index === dates.length - 1
        )
        : dates;

    const chartValues = chartDates.map(date => ({
        date,
        count: date <= today ? completedCountForDate(date) : 0
    }));

    const max = Math.max(
        1,
        ...chartValues.map(item => item.count)
    );

    $("productivityChart").innerHTML = chartValues.map(item => {
        const height = item.count / max * 100;

        const label = period === "daily"
            ? "Today"
            : period === "monthly"
                ? item.date.getDate()
                : item.date.toLocaleDateString(undefined, {
                    weekday: "short"
                });

        return `
            <div class="chart-column">
                <span class="chart-value">${item.count}</span>

                <div class="chart-bar-track">
                    <div class="chart-bar" style="height:${height}%"></div>
                </div>

                <span class="chart-label">${label}</span>
            </div>
        `;
    }).join("");

    renderAnalyticsInsights(dates);
}

function renderAnalyticsInsights(dates) {
    const today = parseDate(todayString());

    const weekdayCounts = Array(7).fill(0);
    const categoryCounts = {};

    dates.forEach(date => {
        if (date > today) return;

        const count = completedCountForDate(date);

        weekdayCounts[date.getDay()] += count;

        tasks.forEach(task => {
            if (isCompletedForDate(task, date)) {
                categoryCounts[task.category] =
                    (categoryCounts[task.category] || 0) + 1;
            }
        });
    });

    const bestDayCount = Math.max(...weekdayCounts);
    const bestDayIndex = weekdayCounts.indexOf(bestDayCount);

    $("mostProductiveDay").textContent = bestDayCount
        ? new Date(2024, 0, bestDayIndex + 1).toLocaleDateString(
            undefined,
            { weekday: "long" }
        )
        : "—";

    const bestCategory = Object.entries(categoryCounts)
        .sort((a, b) => b[1] - a[1])[0];

    $("bestCategory").textContent = bestCategory
        ? bestCategory[0]
        : "—";

    const maxCategory = Math.max(
        1,
        ...Object.values(categoryCounts)
    );

    $("analyticsCategories").innerHTML = categories.map(category => {
        const count = categoryCounts[category] || 0;
        const percentage = count / maxCategory * 100;

        return `
            <div class="performance-heading">
                <span>${category}</span>
                <span>${count} completed</span>
            </div>

            <div class="performance-track">
                <div class="performance-fill" style="width:${percentage}%"></div>
            </div>
        `;
    }).join("");
}

$("analyticsPeriod").addEventListener("change", renderAnalytics);


// ==========================================
// 9. TASK FILTER AND VIEW LISTENERS
// ==========================================

["searchInput", "filterCategory", "filterStatus", "sortTasks"].forEach(id => {
    $(id).addEventListener("input", renderTasks);
    $(id).addEventListener("change", renderTasks);
});

document.querySelectorAll(".view-btn").forEach(button => {
    button.addEventListener("click", () => {
        currentView = button.dataset.view;

        document.querySelectorAll(".view-btn").forEach(btn =>
            btn.classList.toggle("active", btn === button)
        );

        renderTasks();
    });
});

$("clearCompletedBtn").addEventListener("click", () => {
    const completedOneTime = tasks.filter(task =>
        task.recurrence === "One-time" && task.completed
    );

    if (!completedOneTime.length) {
        alert("There are no completed one-time tasks to clear.");
        return;
    }

    if (!confirm("Clear all completed one-time tasks?")) return;

    tasks = tasks.filter(task =>
        !(task.recurrence === "One-time" && task.completed)
    );

    saveTasks();
    refresh();
});


// ==========================================
// 10. CALENDAR
// ==========================================

$("toggleCalendarBtn").addEventListener("click", () => {
    const section = $("calendarSection");

    section.hidden = !section.hidden;

    $("toggleCalendarBtn").textContent = section.hidden
        ? "Show Calendar"
        : "Hide Calendar";

    if (!section.hidden) renderCalendar();
});

$("prevMonth").addEventListener("click", () => {
    calendarDate.setMonth(calendarDate.getMonth() - 1);
    renderCalendar();
});

$("nextMonth").addEventListener("click", () => {
    calendarDate.setMonth(calendarDate.getMonth() + 1);
    renderCalendar();
});

function renderCalendar() {
    if ($("calendarSection").hidden) return;

    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    $("calendarMonth").textContent =
        calendarDate.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric"
        });

    const firstDay = new Date(year, month, 1);
    const start = new Date(
        year,
        month,
        1 - firstDay.getDay()
    );

    let html = "";

    for (let i = 0; i < 42; i++) {
        const date = addDays(start, i);
        const dateKey = dateString(date);

        const dayTasks = getTasksForDate(date);

        const completed = dayTasks.filter(task =>
            isCompletedOn(task, date)
        ).length;

        const classes = [
            "calendar-day",
            date.getMonth() !== month ? "muted-day" : "",
            dateKey === todayString() ? "today" : "",
            dateKey === selectedCalendarDate ? "selected" : ""
        ].filter(Boolean).join(" ");

        html += `
            <button class="${classes}" data-date="${dateKey}">
                ${date.getDate()}

                ${dayTasks.length ? `
                    <span class="calendar-count">
                        ${completed}/${dayTasks.length} done
                    </span>
                ` : ""}
            </button>
        `;
    }

    $("calendarGrid").innerHTML = html;

    document.querySelectorAll(".calendar-day").forEach(button => {
        button.addEventListener("click", () => {
            selectedCalendarDate = button.dataset.date;

            renderCalendar();
            renderSelectedDateTasks();
        });
    });

    renderSelectedDateTasks();
}

function renderSelectedDateTasks() {
    const date = parseDate(selectedCalendarDate);
    const dateTasks = getTasksForDate(date);

    $("selectedDateTasks").innerHTML = `
        <h3>Tasks for ${escapeHTML(formatDate(selectedCalendarDate))}</h3>

        ${dateTasks.length
            ? dateTasks.map(task => `
                <div class="mini-task">
                    ${isCompletedOn(task, date) ? "✓" : "○"}
                    ${escapeHTML(task.name)}
                </div>
            `).join("")
            : `<div class="empty-state">No tasks scheduled for this date.</div>`
        }
    `;
}


// ==========================================
// 11. BACKUP AND RESTORE
// ==========================================

$("exportBackupBtn").addEventListener("click", () => {
    const backup = {
        app: "Modern Dark Premium To-Do List",
        version: 3,
        exportedAt: new Date().toISOString(),
        tasks,
        pomodoroData: {
            history: pomodoro.history,
            completedFocusSessions: pomodoro.completedFocusSessions,
            durations: {
                focus: FOCUS_DURATIONS.focus / 60,
                short: FOCUS_DURATIONS.short / 60,
                long: FOCUS_DURATIONS.long / 60
            }
        }
    };

    const blob = new Blob(
        [JSON.stringify(backup, null, 2)],
        { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `todo-backup-${todayString()}.json`;
    link.click();

    URL.revokeObjectURL(url);
});

$("importBackupBtn").addEventListener("click", () => {
    $("backupFileInput").click();
});

$("backupFileInput").addEventListener("change", async (event) => {
    const file = event.target.files[0];

    if (!file) return;

    try {
        const content = await file.text();
        const backup = JSON.parse(content);

        if (!Array.isArray(backup.tasks)) {
            throw new Error("Invalid backup format.");
        }

        const validTasks = backup.tasks.every(task =>
            task &&
            typeof task === "object" &&
            typeof (task.name || task.text) === "string"
        );

        if (!validTasks) {
            throw new Error("The backup contains invalid task data.");
        }

        if (!confirm("Importing will replace your current tasks. Continue?")) {
            event.target.value = "";
            return;
        }

        tasks = backup.tasks.map((task, index) => ({
            ...task,
            id: task.id ?? Date.now() + index,
            name: task.name || task.text || "",
            completed: Boolean(task.completed),
            priority: ["High", "Medium", "Low"].includes(task.priority)
                ? task.priority : "Medium",
            category: categories.includes(task.category)
                ? task.category : "Other",
            recurrence: ["One-time", "Daily", "Weekly", "Monthly"].includes(task.recurrence)
                ? task.recurrence : "One-time",
            startDate: task.startDate || "",
            endDate: task.endDate || "",
            completions: Array.isArray(task.completions)
                ? task.completions : [],
            notifiedDates: Array.isArray(task.notifiedDates)
                ? task.notifiedDates : [],
            createdAt: task.createdAt || new Date().toISOString()
        }));

        if (backup.pomodoroData) {
            pomodoro.history = Array.isArray(backup.pomodoroData.history)
                ? backup.pomodoroData.history : [];

            pomodoro.completedFocusSessions =
                Number(backup.pomodoroData.completedFocusSessions) || 0;

            if (backup.pomodoroData.durations) {
                FOCUS_DURATIONS = {
                    focus: validDuration(
                        backup.pomodoroData.durations.focus, 25
                    ) * 60,
                    short: validDuration(
                        backup.pomodoroData.durations.short, 5
                    ) * 60,
                    long: validDuration(
                        backup.pomodoroData.durations.long, 15
                    ) * 60
                };
            }

            savePomodoro();
            loadTimerSettingsIntoInputs();
            updateTimerModeLabels();
            resetTimer();
        }

        saveTasks();
        refresh();

        alert("Backup imported successfully!");

    } catch (error) {
        alert("Could not import backup: " + error.message);
    }

    event.target.value = "";
});


// ==========================================
// 12. BROWSER NOTIFICATIONS
// ==========================================

async function requestNotificationPermission() {
    if (!("Notification" in window)) return false;

    if (Notification.permission === "granted") return true;
    if (Notification.permission === "denied") return false;

    const permission = await Notification.requestPermission();

    return permission === "granted";
}

function sendNotification(title, message) {
    if (
        "Notification" in window &&
        Notification.permission === "granted"
    ) {
        new Notification(title, { body: message });
    }
}

document.addEventListener("click", async () => {
    if (
        "Notification" in window &&
        Notification.permission === "default"
    ) {
        await requestNotificationPermission();
    }
}, { once: true });


// ==========================================
// 13. POMODORO DATA STORAGE
// ==========================================

function validDuration(value, fallback) {
    const number = Number(value);

    if (!Number.isInteger(number) || number < 1 || number > 180) {
        return fallback;
    }

    return number;
}

function loadPomodoro() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(POMODORO_KEY) || "{}"
        );

        pomodoro.history = Array.isArray(saved.history)
            ? saved.history
            : [];

        pomodoro.completedFocusSessions =
            Number(saved.completedFocusSessions) || 0;

        if (saved.durations) {
            FOCUS_DURATIONS = {
                focus: validDuration(saved.durations.focus, 25) * 60,
                short: validDuration(saved.durations.short, 5) * 60,
                long: validDuration(saved.durations.long, 15) * 60
            };
        }

    } catch (error) {
        pomodoro.history = [];
        pomodoro.completedFocusSessions = 0;
    }

    pomodoro.mode = "focus";
    pomodoro.running = false;
    pomodoro.endTime = null;
    pomodoro.remaining = FOCUS_DURATIONS.focus;
}

function savePomodoro() {
    localStorage.setItem(POMODORO_KEY, JSON.stringify({
        history: pomodoro.history,
        completedFocusSessions: pomodoro.completedFocusSessions,

        durations: {
            focus: FOCUS_DURATIONS.focus / 60,
            short: FOCUS_DURATIONS.short / 60,
            long: FOCUS_DURATIONS.long / 60
        }
    }));
}

function getTodayFocusSessions() {
    return pomodoro.history.filter(session =>
        session.date === todayString()
    );
}

function getTodayFocusMinutes() {
    return getTodayFocusSessions().reduce(
        (total, session) => total + session.minutes,
        0
    );
}


// ==========================================
// 14. CUSTOMIZABLE TIMER SETTINGS
// ==========================================

function updateTimerModeLabels() {
    document.querySelector('[data-mode="focus"]').textContent =
        `Focus · ${FOCUS_DURATIONS.focus / 60} min`;

    document.querySelector('[data-mode="short"]').textContent =
        `Short Break · ${FOCUS_DURATIONS.short / 60} min`;

    document.querySelector('[data-mode="long"]').textContent =
        `Long Break · ${FOCUS_DURATIONS.long / 60} min`;
}

function loadTimerSettingsIntoInputs() {
    $("focusDurationInput").value = FOCUS_DURATIONS.focus / 60;
    $("shortDurationInput").value = FOCUS_DURATIONS.short / 60;
    $("longDurationInput").value = FOCUS_DURATIONS.long / 60;
}

$("saveTimerSettingsBtn").addEventListener("click", () => {
    const focus = Number($("focusDurationInput").value);
    const short = Number($("shortDurationInput").value);
    const long = Number($("longDurationInput").value);

    if (
        !Number.isInteger(focus) ||
        focus < 1 ||
        focus > 180
    ) {
        alert("Focus duration must be between 1 and 180 minutes.");
        return;
    }

    if (
        !Number.isInteger(short) ||
        short < 1 ||
        short > 60
    ) {
        alert("Short break must be between 1 and 60 minutes.");
        return;
    }

    if (
        !Number.isInteger(long) ||
        long < 1 ||
        long > 60
    ) {
        alert("Long break must be between 1 and 60 minutes.");
        return;
    }

    // Stop the timer before changing its duration.
    pauseTimer();

    FOCUS_DURATIONS = {
        focus: focus * 60,
        short: short * 60,
        long: long * 60
    };

    // Reset the selected mode to its new duration.
    pomodoro.remaining = FOCUS_DURATIONS[pomodoro.mode];

    savePomodoro();
    updateTimerModeLabels();
    updateTimerDisplay();

    $("timerSettingsMessage").textContent =
        "Your timer settings have been saved successfully!";

    $("timerSettingsMessage").style.color = "var(--green)";
});


// ==========================================
// 15. POMODORO TASK SELECTOR
// ==========================================

function renderFocusTaskOptions() {
    const select = $("focusTaskSelect");
    const selectedValue = select.value;

    const options = tasks.map(task => `
        <option value="${escapeHTML(task.id)}">
            ${escapeHTML(task.name)}
        </option>
    `).join("");

    select.innerHTML = `
        <option value="">No specific task</option>
        ${options}
    `;

    if (tasks.some(task => String(task.id) === selectedValue)) {
        select.value = selectedValue;
    }
}


// ==========================================
// 16. POMODORO TIMER DISPLAY
// ==========================================

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function updateTimerDisplay() {
    const duration = FOCUS_DURATIONS[pomodoro.mode];
    const remaining = Math.max(0, pomodoro.remaining);

    const progress = duration
        ? 1 - remaining / duration
        : 0;

    $("timerDisplay").textContent = formatTime(remaining);
    $("timerModeLabel").textContent = MODE_LABELS[pomodoro.mode];

    $("timerSubLabel").textContent = pomodoro.running
        ? "Stay focused. You've got this!"
        : pomodoro.remaining === duration
            ? "Ready when you are"
            : "Timer paused";

    $("timerRing").style.background =
        `conic-gradient(var(--green) ${progress * 360}deg, var(--panel-light) 0deg)`;

    $("timerStatus").textContent = pomodoro.running
        ? "Timer running"
        : "Ready to focus";

    $("startPauseBtn").textContent = pomodoro.running
        ? "Pause"
        : pomodoro.remaining === duration
            ? "Start " + (pomodoro.mode === "focus" ? "Focus" : "Break")
            : "Resume";

    $("startPauseBtn").disabled = false;

    document.querySelectorAll(".mode-btn").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.mode === pomodoro.mode
        );
    });
}

function stopTimerInterval() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}


// ==========================================
// 17. POMODORO START, PAUSE AND RESET
// ==========================================

async function startTimer() {
    if (pomodoro.running) return;

    await requestNotificationPermission();

    pomodoro.running = true;
    pomodoro.endTime = Date.now() + pomodoro.remaining * 1000;

    $("timerStatus").textContent = "Timer running";

    updateTimerDisplay();

    stopTimerInterval();

    timerInterval = setInterval(() => {
        const millisecondsLeft = pomodoro.endTime - Date.now();

        pomodoro.remaining = Math.max(
            0,
            Math.ceil(millisecondsLeft / 1000)
        );

        updateTimerDisplay();

        if (millisecondsLeft <= 0) {
            completeTimerSession();
        }
    }, 250);
}

function pauseTimer() {
    if (!pomodoro.running) return;

    pomodoro.remaining = Math.max(
        0,
        Math.ceil((pomodoro.endTime - Date.now()) / 1000)
    );

    pomodoro.running = false;
    pomodoro.endTime = null;

    stopTimerInterval();
    updateTimerDisplay();
}

function resetTimer() {
    pauseTimer();

    pomodoro.remaining = FOCUS_DURATIONS[pomodoro.mode];

    updateTimerDisplay();
}

$("startPauseBtn").addEventListener("click", () => {
    if (pomodoro.running) {
        pauseTimer();
    } else {
        startTimer();
    }
});

$("resetTimerBtn").addEventListener("click", resetTimer);


// ==========================================
// 18. POMODORO MODE SELECTION
// ==========================================

function setTimerMode(mode) {
    if (!Object.prototype.hasOwnProperty.call(FOCUS_DURATIONS, mode)) {
        return;
    }

    pauseTimer();

    pomodoro.mode = mode;
    pomodoro.remaining = FOCUS_DURATIONS[mode];

    updateTimerDisplay();
}

document.querySelectorAll(".mode-btn").forEach(button => {
    button.addEventListener("click", () => {
        setTimerMode(button.dataset.mode);
    });
});


// ==========================================
// 19. COMPLETE FOCUS SESSION
// ==========================================

function completeTimerSession() {
    stopTimerInterval();

    const finishedMode = pomodoro.mode;

    pomodoro.running = false;
    pomodoro.endTime = null;
    pomodoro.remaining = 0;

    if (finishedMode === "focus") {
        const selectedTaskId = $("focusTaskSelect").value;

        const actualFocusMinutes = FOCUS_DURATIONS.focus / 60;

        pomodoro.history.push({
            date: todayString(),
            taskId: selectedTaskId || null,
            minutes: actualFocusMinutes,
            completedAt: new Date().toISOString()
        });

        pomodoro.completedFocusSessions++;

        savePomodoro();

        sendNotification(
            "Focus session completed!",
            "Great work! Time to take a break."
        );

        if (pomodoro.completedFocusSessions % 4 === 0) {
            pomodoro.mode = "long";
        } else {
            pomodoro.mode = "short";
        }

    } else {
        sendNotification(
            "Break completed!",
            "You're refreshed. Ready for another focus session?"
        );

        if (finishedMode === "long") {
            pomodoro.completedFocusSessions = 0;
            savePomodoro();
        }

        pomodoro.mode = "focus";
    }

    pomodoro.remaining = FOCUS_DURATIONS[pomodoro.mode];

    renderFocusStats();
    updateTimerDisplay();

    $("timerSubLabel").textContent =
        finishedMode === "focus"
            ? "Focus session complete!"
            : "Break complete!";
}

$("skipTimerBtn").addEventListener("click", () => {
    if (!confirm("Skip this timer session? It will not be counted as completed.")) {
        return;
    }

    pauseTimer();

    if (pomodoro.mode === "focus") {
        pomodoro.mode = "short";
    } else {
        pomodoro.mode = "focus";
    }

    pomodoro.remaining = FOCUS_DURATIONS[pomodoro.mode];

    updateTimerDisplay();
});


// ==========================================
// 20. POMODORO DAILY STATISTICS
// ==========================================

function renderFocusStats() {
    const sessions = getTodayFocusSessions();

    $("focusSessionsToday").textContent = sessions.length;

    $("focusMinutesToday").textContent =
        `${getTodayFocusMinutes()} min`;

    const completedInCycle = pomodoro.completedFocusSessions % 4;

    const remaining = completedInCycle === 0
        ? 4
        : 4 - completedInCycle;

    $("sessionsUntilLongBreak").textContent = remaining;
}

$("focusTaskSelect").addEventListener("change", () => {
    // The selected task is associated with the next focus session.
});


// ==========================================
// 21. REFRESH THE APPLICATION
// ==========================================

function refresh() {
    renderStats();
    renderTodayOverview();
    renderCategoryStats();
    renderOverdue();
    renderUpcoming();
    renderTasks();
    renderAnalytics();
    renderCalendar();
    renderFocusTaskOptions();
    renderFocusStats();
}


// ==========================================
// 22. INITIALIZE APPLICATION
// ==========================================

tasks = loadTasks();
loadPomodoro();

saveTasks();
refresh();

loadTimerSettingsIntoInputs();
updateTimerModeLabels();
updateTimerDisplay();
