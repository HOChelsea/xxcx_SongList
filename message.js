const elements = {
  messageList: document.getElementById("messageList"),
  emptyState: document.getElementById("emptyState"),
  memoryOpenBtn: document.getElementById("memoryOpenBtn"),
  memoryModal: document.getElementById("memoryModal"),
  closeMemoryModalBtn: document.getElementById("closeMemoryModalBtn"),
  memoryYear: document.getElementById("memoryYear"),
  memoryYearSelect: document.getElementById("memoryYearSelect"),
  memoryPhotoWrap: document.getElementById("memoryPhotoWrap"),
  memoryEntry: document.getElementById("memoryEntry"),
  memoryPageCount: document.getElementById("memoryPageCount"),
  memoryPrevBtn: document.getElementById("memoryPrevBtn"),
  memoryNextBtn: document.getElementById("memoryNextBtn"),
  contactBubble: document.getElementById("contactBubble"),
  contactModal: document.getElementById("contactModal"),
  closeContactModalBtn: document.getElementById("closeContactModalBtn"),
  contactForm: document.getElementById("contactForm"),
  contactNameInput: document.getElementById("contactNameInput"),
  contactMessageInput: document.getElementById("contactMessageInput"),
  contactSubmitBtn: document.getElementById("contactSubmitBtn"),
  contactSuccessTip: document.getElementById("contactSuccessTip")
};

const STORAGE_KEYS = {
  contactName: "playlist__contactName"
};

const CURRENT_YEAR = new Date().getFullYear(); // 可改成固定年份，例如 2026。

const EMAILJS_CONFIG = {
  publicKey: "ZViuSZnR2gTJ0gblY",
  serviceId: "service_6nz05vp",
  templateId: "template_2fsg8kp",         // 主留言模板
  commentTemplateId: "template_5cifoa7"  // ← 换成你新建的评论模板 id
};

const CONTACT_COOLDOWN_MS = 10_000;

const state = {
  contactSubmitting: false,
  contactCooldownUntil: 0,
  commentSubmitting: false,
  commentCooldownUntil: 0,
  emailJsReady: false,
  memoryEntries: [],
  memoryYears: [],
  memoryYear: "",
  memoryIndex: 0
};

const dateTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit"
});
const diaryDayFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "long", day: "numeric"
});

init().catch((error) => {
  console.error(error);
  renderEmptyState("留言加载失败，请稍后再试。");
});

async function init() {
  initEmailJs();
  bindContactEvents();
  bindMemoryEvents();

  const messages = await fetchMessages();
  const normalized = normalizeMessages(messages);
  sortSubmissions(normalized);

  const currentYearMessages = normalized.filter(
    (message) => getTimestampYear(message.timestamp) === String(CURRENT_YEAR)
  );
  renderMessages(currentYearMessages);
  state.memoryEntries = buildMemoryEntries(normalized);
  renderMemoryYears();
  renderMemoryPage();
}

function bindMemoryEvents() {
  if (!elements.memoryOpenBtn || !elements.memoryModal) return;

  elements.memoryOpenBtn.addEventListener("click", openMemoryModal);
  elements.closeMemoryModalBtn.addEventListener("click", () => {
    elements.memoryModal.close();
  });
  elements.memoryPrevBtn.addEventListener("click", () => turnMemoryPage(-1));
  elements.memoryNextBtn.addEventListener("click", () => turnMemoryPage(1));
  elements.memoryYearSelect.addEventListener("change", () => {
    state.memoryYear = elements.memoryYearSelect.value;
    state.memoryIndex = 0;
    renderMemoryPage();
  });

  elements.memoryModal.addEventListener("click", (event) => {
    if (event.target === elements.memoryModal) elements.memoryModal.close();
  });
}

function openMemoryModal() {
  state.memoryIndex = 0;
  renderMemoryPage();
  elements.memoryModal.showModal();
}

function turnMemoryPage(direction) {
  const yearPages = groupMemoryEntriesByDate(state.memoryEntries, state.memoryYear);
  const nextIndex = state.memoryIndex + direction;
  if (nextIndex < 0 || nextIndex >= yearPages.length) return;
  state.memoryIndex = nextIndex;
  renderMemoryPage(direction);
}

function renderMemoryYears() {
  state.memoryYears = [...new Set(state.memoryEntries.map((entry) => entry.year))]
    .sort((a, b) => Number(b) - Number(a));
  elements.memoryYearSelect.replaceChildren();

  if (!state.memoryYears.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "暂无回忆";
    elements.memoryYearSelect.appendChild(option);
    elements.memoryYearSelect.disabled = true;
    state.memoryYear = "";
    return;
  }

  state.memoryYears.forEach((year) => {
    const option = document.createElement("option");
    option.value = year;
    option.textContent = `${year} 年`;
    elements.memoryYearSelect.appendChild(option);
  });

  state.memoryYear = state.memoryYears[0];
  elements.memoryYearSelect.value = state.memoryYear;
  elements.memoryYearSelect.disabled = false;
}

function renderMemoryPage(direction = 0) {
  const yearPages = groupMemoryEntriesByDate(state.memoryEntries, state.memoryYear);
  const dayPage = yearPages[state.memoryIndex];
  const year = state.memoryYear;

  elements.memoryYear.textContent = year || "往年回忆";
  elements.memoryPhotoWrap.hidden = year !== "2026";
  elements.memoryPageCount.textContent = dayPage
    ? `第 ${state.memoryIndex + 1} / ${yearPages.length} 页`
    : "暂时还没有可展示的回忆";
  elements.memoryPrevBtn.disabled = !dayPage || state.memoryIndex === 0;
  elements.memoryNextBtn.disabled =
    !dayPage || state.memoryIndex === yearPages.length - 1;

  elements.memoryEntry.replaceChildren();
  if (!dayPage) {
    elements.memoryEntry.textContent = "等一段回忆被写下，再回来翻翻这本日记吧。";
    return;
  }

  const page = document.createElement("div");
  page.className = "memory-entry-sheet";
  if (direction > 0) page.classList.add("memory-entry-sheet--next");
  if (direction < 0) page.classList.add("memory-entry-sheet--previous");

  const dayHeading = document.createElement("h3");
  dayHeading.className = "memory-day-heading";
  dayHeading.textContent = dayPage.label;
  page.appendChild(dayHeading);

  dayPage.entries.forEach((entry) => {
    page.appendChild(createSubmissionCard(entry, {
      diary: true,
      comments: entry.comments,
      showCommentForm: true
    }));
  });
  elements.memoryEntry.appendChild(page);
}

function buildMemoryEntries(submissions) {
  return submissions
    .filter((submission) => {
      const year = getTimestampYear(submission.timestamp);
      return year && Number(year) < CURRENT_YEAR;
    })
    .map((submission) => ({
      ...submission,
      year: getTimestampYear(submission.timestamp),
      dateKey: getTimestampDateKey(submission.timestamp),
      comments: submission.comments.filter((comment) => {
        const year = getTimestampYear(comment.timestamp);
        return !year || Number(year) < CURRENT_YEAR;
      })
    }))
    .sort((a, b) => compareByTime(a, b, "asc"));
}

function groupMemoryEntriesByDate(entries, year) {
  const pagesByDate = new Map();
  entries
    .filter((entry) => entry.year === year)
    .forEach((entry) => {
      let page = pagesByDate.get(entry.dateKey);
      if (!page) {
        page = {
          label: diaryDayFormatter.format(new Date(entry.timestamp)),
          entries: []
        };
        pagesByDate.set(entry.dateKey, page);
      }
      page.entries.push(entry);
    });

  return [...pagesByDate.values()];
}

function getTimestampYear(timestamp) {
  return timestamp === null ? "" : String(new Date(timestamp).getFullYear());
}

function getTimestampDateKey(timestamp) {
  if (timestamp === null) return "";
  const date = new Date(timestamp);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

/* ============================================================
 * 主留言弹窗
 * ============================================================ */

function bindContactEvents() {
  if (!elements.contactBubble || !elements.contactModal || !elements.contactForm) {
    return;
  }

  elements.contactBubble.addEventListener("click", openContactModal);

  elements.closeContactModalBtn.addEventListener("click", () => {
    elements.contactModal.close();
  });

  elements.contactModal.addEventListener("click", (event) => {
    const rect = elements.contactModal.getBoundingClientRect();
    const isOutside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;
    if (isOutside) elements.contactModal.close();
  });

  elements.contactModal.addEventListener("close", hideContactSuccessTip);
  elements.contactForm.addEventListener("submit", handleContactSubmit);
}

function initEmailJs() {
  if (!window.emailjs || typeof window.emailjs.init !== "function") {
    state.emailJsReady = false;
    return;
  }
  try {
    window.emailjs.init({ publicKey: EMAILJS_CONFIG.publicKey });
    state.emailJsReady = true;
  } catch (error) {
    state.emailJsReady = false;
    console.warn("EmailJS init failed", error);
  }
}

function openContactModal() {
  hideContactSuccessTip();
  const savedName = readTextStorage(STORAGE_KEYS.contactName, "").trim();
  if (savedName) elements.contactNameInput.value = savedName;

  elements.contactModal.showModal();
  if (savedName) elements.contactMessageInput.focus();
  else elements.contactNameInput.focus();
}

async function handleContactSubmit(event) {
  event.preventDefault();
  if (state.contactSubmitting) return;

  const now = Date.now();
  if (state.contactCooldownUntil > now) {
    const seconds = Math.ceil((state.contactCooldownUntil - now) / 1000);
    showToast(`提交太频繁，请 ${seconds} 秒后再试`);
    return;
  }

  const name = String(elements.contactNameInput.value || "").trim();
  const message = String(elements.contactMessageInput.value || "").trim();
  const submitterName = name || "匿名用戶";

  if (!message) {
    showToast("请先输入想说的话");
    elements.contactMessageInput.focus();
    return;
  }

  if (!state.emailJsReady || !window.emailjs || typeof window.emailjs.send !== "function") {
    showToast("邮件服务尚未配置");
    return;
  }

  state.contactSubmitting = true;
  elements.contactSubmitBtn.disabled = true;
  elements.contactSubmitBtn.textContent = "提交中...";

  try {
    await window.emailjs.send(EMAILJS_CONFIG.serviceId, EMAILJS_CONFIG.templateId, {
      name: submitterName,
      message,
      page_url: window.location.href,
      submitted_at: new Date().toISOString()
    });

    if (name) writeTextStorage(STORAGE_KEYS.contactName, name);
    elements.contactNameInput.value = name;
    elements.contactMessageInput.value = "";
    state.contactCooldownUntil = Date.now() + CONTACT_COOLDOWN_MS;
    showContactSuccessTip();
  } catch (error) {
    console.error("Email send failed", error);
    showToast("提交失败，请稍后再试");
  } finally {
    state.contactSubmitting = false;
    elements.contactSubmitBtn.disabled = false;
    elements.contactSubmitBtn.textContent = "提交留言";
  }
}

function showContactSuccessTip() {
  const tip = elements.contactSuccessTip;
  if (!tip) return;
  tip.hidden = false;
  tip.classList.add("show");
  window.clearTimeout(showContactSuccessTip.timer);
  showContactSuccessTip.timer = window.setTimeout(() => {
    tip.classList.remove("show");
    window.setTimeout(() => { tip.hidden = true; }, 220);
  }, 2200);
}

function hideContactSuccessTip() {
  const tip = elements.contactSuccessTip;
  if (!tip) return;
  window.clearTimeout(showContactSuccessTip.timer);
  tip.classList.remove("show");
  tip.hidden = true;
}

/* ============================================================
 * 数据获取 & 解析
 * ============================================================ */

async function fetchMessages() {
  const response = await fetch("message.json", { cache: "no-store" });
  if (!response.ok) throw new Error("Failed to load message.json");
  const json = await response.json();
  return Array.isArray(json) ? json : [];
}

function parseId(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isInteger(num) ? num : null;
}

function normalizeMessages(records) {
  return records
    .map((record, index) => {
      const submission = record && typeof record === "object" ? record.submission : null;
      if (!submission || typeof submission !== "object") return null;

      const id = parseId(submission.id);
      const name = String(submission.name || "").trim();
      const message = String(submission.message || "").trim();
      const submittedAt = String(submission.submitted_at || "").trim();
      const timestamp = Date.parse(submittedAt);

      if (!name || !message) return null;

      const rawComments = Array.isArray(submission.comment) ? submission.comment : [];
      const comments = rawComments
        .map((c, ci) => {
          if (!c || typeof c !== "object") return null;
          const cName = String(c.name || "").trim();
          const cMessage = String(c.message || "").trim();
          const cAt = String(c.submitted_at || "").trim();
          const cTs = Date.parse(cAt);
          if (!cName || !cMessage) return null;
          return {
            id: parseId(c.id),
            name: cName,
            message: cMessage,
            submittedAt: cAt,
            timestamp: Number.isNaN(cTs) ? null : cTs,
            verified: c.verified === true,   // ← 新增
            originalIndex: ci
          };
        })
        .filter(Boolean);

      return {
        id, name, message, submittedAt,
        pinned: submission.pinned === true,
        verified: submission.verified === true,   // ← 新增
        timestamp: Number.isNaN(timestamp) ? null : timestamp,
        originalIndex: index,
        comments
      };
    })
    .filter(Boolean);
}

function compareByTime(a, b, direction) {
  if (a.timestamp === null && b.timestamp === null) return a.originalIndex - b.originalIndex;
  if (a.timestamp === null) return 1;
  if (b.timestamp === null) return -1;
  if (a.timestamp !== b.timestamp) {
    return direction === "desc" ? b.timestamp - a.timestamp : a.timestamp - b.timestamp;
  }
  return a.originalIndex - b.originalIndex;
}

function sortSubmissions(list) {
  list.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return compareByTime(a, b, "desc");
  });
  list.forEach((item) => {
    item.comments.sort((a, b) => compareByTime(a, b, "asc")); // 楼中楼：旧 → 新
  });
}

/* ============================================================
 * 渲染
 * ============================================================ */

function renderMessages(list) {
  elements.messageList.innerHTML = "";
  if (!list.length) {
    renderEmptyState(`${CURRENT_YEAR} 年暂时还没有留言。`);
    return;
  }
  elements.emptyState.hidden = true;

  const fragment = document.createDocumentFragment();
  list.forEach((submission) => fragment.appendChild(createSubmissionCard(submission)));
  elements.messageList.appendChild(fragment);
}

function createSubmissionCard(
  submission,
  { diary = false, comments = null, showCommentForm = true } = {}
) {
  const article = document.createElement("article");
  article.className = "message-card";
  if (diary) article.classList.add("memory-post-card");
  if (submission.pinned) article.classList.add("message-card--pinned");
  if (!diary && submission.id !== null) article.id = `message-${submission.id}`;

  // header
  const header = document.createElement("header");
  header.className = "message-card-header";

  const author = document.createElement("div");
  author.className = "message-author";

  const name = document.createElement("p");
  name.className = "message-name";
  if (submission.verified) name.classList.add("verified");
  name.textContent = submission.name;

  // 名字 + 徽章 包在同一个 span 内，避免被 flex gap 拉开
  const nameWrap = document.createElement("span");
  nameWrap.className = "message-name-wrap";
  nameWrap.appendChild(name);
  if (submission.verified) nameWrap.appendChild(createVerifiedBadge());

  author.appendChild(nameWrap);
  if (submission.pinned) {
    const pinnedLabel = document.createElement("span");
    pinnedLabel.className = "message-pinned-label";
    pinnedLabel.textContent = "置顶";
    author.appendChild(pinnedLabel);
  }

  const time = document.createElement("time");
  time.className = "message-time";
  time.dateTime = submission.submittedAt;
  time.textContent = formatTimestamp(submission.timestamp);

  header.appendChild(author);
  header.appendChild(time);

  // body
  const body = document.createElement("p");
  body.className = "message-body";
  body.textContent = submission.message;

  article.appendChild(header);
  article.appendChild(body);

  // 右下角「评论」按钮
  if (showCommentForm && submission.id !== null) {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    const commentBtn = document.createElement("button");
    commentBtn.type = "button";
    commentBtn.className = "message-comment-btn";
    commentBtn.textContent = "评论";

    actions.appendChild(commentBtn);
    article.appendChild(actions);

    const inlineForm = createInlineCommentForm(submission);
    article.appendChild(inlineForm);

    commentBtn.addEventListener("click", () => {
      const willOpen = inlineForm.hidden;

      document.querySelectorAll(".inline-comment-form").forEach((f) => {
        if (f !== inlineForm) f.hidden = true;
      });

      inlineForm.hidden = !willOpen;
      if (willOpen) {
        inlineForm.querySelector(".inline-comment-textarea")?.focus();
      }
    });
  }

  // 已有评论
  const visibleComments = comments ?? submission.comments.filter(
    (comment) => getTimestampYear(comment.timestamp) === String(CURRENT_YEAR)
  );
  if (visibleComments.length) {
    const wrap = document.createElement("div");
    wrap.className = "message-children";
    visibleComments.forEach((comment) => {
      wrap.appendChild(createCommentCard(comment, { diary }));
    });
    article.appendChild(wrap);
  }

  return article;
}

function createCommentCard(comment, { diary = false } = {}) {
  const article = document.createElement("article");
  article.className = "message-card message-card--reply";
  if (!diary && comment.id !== null) article.id = `comment-${comment.id}`;

  const header = document.createElement("header");
  header.className = "message-card-header";

  const name = document.createElement("p");
  name.className = "message-name";
  if (comment.verified) name.classList.add("verified");
  name.textContent = comment.name;

  const nameWrap = document.createElement("span");
  nameWrap.className = "message-name-wrap";
  nameWrap.appendChild(name);
  if (comment.verified) nameWrap.appendChild(createVerifiedBadge());

  const time = document.createElement("time");
  time.className = "message-time";
  time.dateTime = comment.submittedAt;
  time.textContent = formatTimestamp(comment.timestamp);

  header.appendChild(nameWrap);
  header.appendChild(time);

  const body = document.createElement("p");
  body.className = "message-body";
  body.textContent = comment.message;

  article.appendChild(header);
  article.appendChild(body);
  return article;
}


function createVerifiedBadge() {
  const badge = document.createElement("span");
  badge.className = "verified-badge";
  badge.setAttribute("title", "已认证用户");
  badge.setAttribute("aria-label", "已认证");
  badge.innerHTML = `
    <svg viewBox="0 0 24 24" role="img" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z"/>
    </svg>
  `;
  return badge;
}

/* ============================================================
 * 内联评论表单
 * ============================================================ */

function createInlineCommentForm(submission) {
  const form = document.createElement("form");
  form.className = "inline-comment-form";
  form.hidden = true;
  form.noValidate = true;

  const savedName = readTextStorage(STORAGE_KEYS.contactName, "").trim();

  // 名字
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "inline-comment-input";
  nameInput.placeholder = "怎么称呼你呀？（选填，留空显示匿名用戶）";
  nameInput.maxLength = 40;
  nameInput.autocomplete = "name";
  nameInput.value = savedName;

  // 内容
  const textarea = document.createElement("textarea");
  textarea.className = "inline-comment-textarea";
  textarea.placeholder = "写下你的评论...";
  textarea.rows = 3;
  textarea.maxLength = 1000;
  textarea.required = true;

  // 按钮
  const btnRow = document.createElement("div");
  btnRow.className = "inline-comment-actions";

  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.className = "inline-comment-submit";
  submitBtn.textContent = "提交评论";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "inline-comment-cancel";
  cancelBtn.textContent = "取消";

  btnRow.appendChild(submitBtn);
  btnRow.appendChild(cancelBtn);

  // 成功提示
  const tip = document.createElement("p");
  tip.className = "inline-comment-tip";
  tip.hidden = true;
  tip.textContent = "提交成功，審核中";

  form.appendChild(nameInput);
  form.appendChild(textarea);
  form.appendChild(btnRow);
  form.appendChild(tip);

  cancelBtn.addEventListener("click", () => {
    form.hidden = true;
    textarea.value = "";
    tip.hidden = true;
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    handleInlineCommentSubmit({ submission, form, nameInput, textarea, submitBtn, tip });
  });

  return form;
}

async function handleInlineCommentSubmit({ submission, form, nameInput, textarea, submitBtn, tip }) {
  if (state.commentSubmitting) return;

  const now = Date.now();
  if (state.commentCooldownUntil > now) {
    const seconds = Math.ceil((state.commentCooldownUntil - now) / 1000);
    showToast(`提交太频繁，请 ${seconds} 秒后再试`);
    return;
  }

  const name = String(nameInput.value || "").trim();
  const message = String(textarea.value || "").trim();
  const submitterName = name || "匿名用戶";

  if (!message) {
    showToast("请先输入评论内容");
    textarea.focus();
    return;
  }

  if (!state.emailJsReady || !window.emailjs || typeof window.emailjs.send !== "function") {
    showToast("邮件服务尚未配置");
    return;
  }

  state.commentSubmitting = true;
  submitBtn.disabled = true;
  const originalText = submitBtn.textContent;
  submitBtn.textContent = "提交中...";

  try {
    await window.emailjs.send(EMAILJS_CONFIG.serviceId, EMAILJS_CONFIG.commentTemplateId, {
      name: submitterName,
      message,
      parent_id: String(submission.id),
      submitted_at: new Date().toISOString(),
      page_url: window.location.href
    });

    if (name) writeTextStorage(STORAGE_KEYS.contactName, name);

    state.commentCooldownUntil = Date.now() + CONTACT_COOLDOWN_MS;
    textarea.value = "";
    tip.hidden = false;

    window.clearTimeout(form._tipTimer);
    form._tipTimer = window.setTimeout(() => {
      tip.hidden = true;
      form.hidden = true;
    }, 2200);
  } catch (error) {
    console.error("Comment send failed", error);
    showToast("提交失败，请稍后再试");
  } finally {
    state.commentSubmitting = false;
    submitBtn.disabled = false;
    submitBtn.textContent = originalText;
  }
}

/* ============================================================
 * 工具
 * ============================================================ */

function formatTimestamp(timestamp) {
  if (timestamp === null) return "时间未填写";
  return dateTimeFormatter.format(new Date(timestamp));
}

function renderEmptyState(message) {
  elements.messageList.innerHTML = "";
  elements.emptyState.textContent = message;
  elements.emptyState.hidden = false;
}

function readTextStorage(key, fallback = "") {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : String(value);
  } catch {
    return fallback;
  }
}

function writeTextStorage(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch { /* ignore */ }
}

function showToast(message) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = String(message || "");
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    toast.classList.remove("show");
  }, 1800);
}