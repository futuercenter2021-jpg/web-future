const API_BASE = "https://stunning-happiness-production-546bdaca.up.railway.app/api";
const invoke = window.__TAURI__?.core?.invoke;

const state = {
  token: localStorage.getItem("fut_admin_token") || null,
  rejectingReqId: null,
  pwStudentId: null,
  pollTimer: null,
  selectedTeacherId: null,
  selectedCourseId: null,
  activeCourseTab: "content",
  teachersCache: [],
};

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  if (state.token) {
    enterDashboard();
  }
});

function bindEvents() {
  document.getElementById("admin-login-form").addEventListener("submit", handleAdminLogin);
  document.getElementById("admin-logout-btn").addEventListener("click", handleAdminLogout);

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("teacher-form").addEventListener("submit", handleSaveTeacher);
  document.getElementById("reset-teacher-form").addEventListener("click", () => {
    document.getElementById("teacher-form").reset();
    document.getElementById("teacher-id").value = "";
  });

  document.getElementById("course-form").addEventListener("submit", handleCreateCourse);
  document.getElementById("lesson-form").addEventListener("submit", handleUploadLesson);

  document.getElementById("back-to-teachers-admin").addEventListener("click", () => {
    state.selectedTeacherId = null;
    state.selectedCourseId = null;
    document.getElementById("teacher-workspace").classList.add("hidden");
    document.getElementById("course-workspace").classList.add("hidden");
    document.getElementById("teachers-level").classList.remove("hidden");
  });

  document.getElementById("back-to-teacher-courses").addEventListener("click", () => {
    state.selectedCourseId = null;
    document.getElementById("course-workspace").classList.add("hidden");
    document.getElementById("teacher-workspace").classList.remove("hidden");
    if (state.selectedTeacherId) openAdminTeacher(state.selectedTeacherId);
  });

  document.querySelectorAll(".course-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchCourseTab(btn.dataset.courseTab));
  });

  document.getElementById("student-search-btn").addEventListener("click", () => {
    loadStudents(document.getElementById("student-search-input").value.trim());
  });
  document.getElementById("support-search-btn").addEventListener("click", () => {
    loadSupportPanel(document.getElementById("support-search-input").value.trim());
  });

  document.getElementById("confirm-reject-btn").addEventListener("click", confirmRejectOrder);
  document.getElementById("cancel-reject-btn").addEventListener("click", () => {
    document.getElementById("reject-modal").classList.add("hidden");
  });

  document.getElementById("confirm-pw-btn").addEventListener("click", confirmResetPassword);
  document.getElementById("cancel-pw-btn").addEventListener("click", () => {
    document.getElementById("password-modal").classList.add("hidden");
  });

  // Event delegation for all dynamically rendered buttons (CSP-safe)
  document.addEventListener("click", handleDelegatedAdminClick);
}

function handleDelegatedAdminClick(e) {
  const filterBtn = e.target.closest("[data-order-status]");
  if (filterBtn) {
    loadOrders(filterBtn.dataset.orderStatus);
    return;
  }

  const btn = e.target.closest("[data-action]");
  if (!btn || btn.disabled) return;

  const action = btn.dataset.action;
  const id = Number(btn.dataset.id);
  const secondaryId = Number(btn.dataset.secondaryId);

  if (action === "approve-order") approveOrder(id);
  else if (action === "approve-course-order") approveCourseOrder(id);
  else if (action === "open-reject-modal") openRejectModal(id);
  else if (action === "open-teacher") openAdminTeacher(id);
  else if (action === "edit-teacher") {
    const teacherObj = state.teachersCache.find((item) => item.id === id);
    if (teacherObj) editTeacher(teacherObj);
  } else if (action === "delete-teacher") deleteTeacher(id);
  else if (action === "open-course") openCourseWorkspace(id);
  else if (action === "delete-course") deleteCourse(id);
  else if (action === "delete-lesson") deleteLesson(id);
  else if (action === "remove-course-enrollment") removeCourseEnrollment(id, secondaryId);
  else if (action === "ban-student") banStudent(id);
  else if (action === "unban-student") unbanStudent(id);
  else if (action === "remove-enrollment") removeEnrollment(id, secondaryId);
  else if (action === "delete-student") deleteStudentAccount(id);
  else if (action === "open-password-modal") openPasswordModal(id, btn.dataset.studentName || "");
  else if (action === "reset-hwid") resetStudentHwid(id);
}

async function apiFetch(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
  };
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;

  const resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "حدث خطأ في الاتصال بالسيرفر");
  return data;
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const identifier = document.getElementById("admin-username").value.trim();
  const password = document.getElementById("admin-password").value;
  const alertEl = document.getElementById("admin-login-alert");
  alertEl.classList.add("hidden");

  try {
    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    if (data.user.role !== "admin") {
      throw new Error("هذا الحساب لا يملك صلاحيات الإدارة");
    }
    state.token = data.token;
    localStorage.setItem("fut_admin_token", data.token);
    enterDashboard();
  } catch (err) {
    alertEl.textContent = err.message;
    alertEl.classList.remove("hidden");
  }
}

function handleAdminLogout() {
  state.token = null;
  localStorage.removeItem("fut_admin_token");
  clearInterval(state.pollTimer);
  document.getElementById("admin-shell").classList.add("hidden");
  document.getElementById("admin-login-screen").classList.remove("hidden");
}

function enterDashboard() {
  document.getElementById("admin-login-screen").classList.add("hidden");
  document.getElementById("admin-shell").classList.remove("hidden");
  refreshStats();
  switchView("orders");

  // Real-time polling for incoming purchase requests every 10s
  clearInterval(state.pollTimer);
  state.pollTimer = setInterval(refreshStats, 10000);
}

async function refreshStats() {
  try {
    const s = await apiFetch("/admin/stats");
    document.getElementById("stats-bar").innerHTML = `
      <span class="chip chip-blue">الطلاب: ${s.students_count}</span>
      <span class="chip chip-emerald">المدرسين: ${s.teachers_count}</span>
      <span class="chip chip-gold">الكورسات: ${s.courses_count}</span>
      <span class="chip chip-danger">طلبات معلقة: ${s.pending_requests_count}</span>
    `;
    const badge = document.getElementById("pending-badge");
    if (s.pending_requests_count > 0) {
      badge.textContent = s.pending_requests_count;
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  } catch { }
}

function switchView(view) {
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  document.querySelectorAll(".view-section").forEach((s) => s.classList.add("hidden"));
  document.getElementById(`view-${view}`).classList.remove("hidden");

  const titles = {
    orders: "طلبات شراء الكورسات والإشعارات",
    teachers: "إدارة المدرسين والمحتوى التعليمي",
    students: "إدارة حسابات الطلاب والاشتراكات",
    support: "مركز الدعم الفني وحل مشاكل الطلاب (Reset HWID)",
  };
  document.getElementById("admin-page-title").textContent = titles[view] || "";

  if (view === "orders") loadOrders("pending");
  if (view === "teachers") loadTeachersAndCourses();
  if (view === "students") loadStudents("");
  if (view === "support") loadSupportPanel("");
}

// ==================== ORDERS & APPROVALS ====================
async function loadOrders(statusFilter = "pending") {
  const tbody = document.getElementById("orders-tbody");
  tbody.innerHTML = "<tr><td colspan='9'>جاري التحميل...</td></tr>";
  try {
    const q = statusFilter ? `?status=${statusFilter}` : "";
    const data = await apiFetch(`/admin/purchase-requests${q}`);
    if (!data.requests.length) {
      tbody.innerHTML = "<tr><td colspan='9'>لا توجد طلبات في هذا القسم.</td></tr>";
      return;
    }
    tbody.innerHTML = data.requests
      .map((r) => {
        const statusChip =
          r.status === "pending"
            ? `<span class="chip chip-gold">قيد المراجعة</span>`
            : r.status === "approved"
              ? `<span class="chip chip-emerald">مقبول</span>`
              : `<span class="chip chip-danger">مرفوض</span>`;

        const actions =
          r.status === "pending"
            ? `<button type="button" class="btn btn-emerald" data-action="approve-order" data-id="${r.id}">قبول وتفعيل الاشتراك</button>
               <button type="button" class="btn btn-outline-danger" data-action="open-reject-modal" data-id="${r.id}">رفض</button>`
            : r.rejection_reason || "—";

        return `
        <tr>
          <td>#${r.id}</td>
          <td><strong>${r.student_name}</strong><br><small>${r.student_code || ""}</small></td>
          <td>${r.student_phone || ""}</td>
          <td>${r.teacher_name || ""}</td>
          <td>${r.course_title || ""}</td>
          <td>${r.course_price || 0} ج.م</td>
          <td>${new Date(r.created_at).toLocaleDateString("ar-EG")}</td>
          <td>${statusChip}</td>
          <td style="display:flex; gap:6px;">${actions}</td>
        </tr>`;
      })
      .join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan='9'>${err.message}</td></tr>`;
  }
}

async function approveOrder(reqId) {
  try {
    const data = await apiFetch(`/admin/purchase-requests/${reqId}/approve`, { method: "POST" });
    showToast(data.message);
    refreshStats();
    loadOrders("pending");
  } catch (err) {
    showToast(err.message);
  }
}

function openRejectModal(reqId) {
  state.rejectingReqId = reqId;
  document.getElementById("reject-reason-input").value = "";
  document.getElementById("reject-modal").classList.remove("hidden");
}

async function confirmRejectOrder() {
  const reason = document.getElementById("reject-reason-input").value.trim();
  try {
    const data = await apiFetch(`/admin/purchase-requests/${state.rejectingReqId}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
    document.getElementById("reject-modal").classList.add("hidden");
    showToast(data.message);
    refreshStats();
    loadOrders("pending");
  } catch (err) {
    showToast(err.message);
  }
}

// ==================== TEACHERS -> COURSES -> COURSE 4-TAB WORKSPACE ====================
async function loadTeachersAndCourses() {
  document.getElementById("teacher-workspace").classList.add("hidden");
  document.getElementById("course-workspace").classList.add("hidden");
  document.getElementById("teachers-level").classList.remove("hidden");

  try {
    const tData = await apiFetch("/admin/teachers");
    state.teachersCache = tData.teachers || [];
    document.getElementById("teachers-list-admin").innerHTML = state.teachersCache
      .map(
        (t) => `
      <div class="card">
        <h3>${t.full_name}</h3>
        <span class="chip chip-gold">${t.subject || ""}</span>
        <p style="color:var(--text-secondary); font-size:0.88rem;">${t.bio || ""}</p>
        <small>عدد الكورسات: ${t.courses.length}</small>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:auto;">
          <button type="button" class="btn btn-gold" data-action="open-teacher" data-id="${t.id}">دخول وكورسات المدرس</button>
          <button type="button" class="btn btn-blue" data-action="edit-teacher" data-id="${t.id}">تعديل</button>
          <button type="button" class="btn btn-outline-danger" data-action="delete-teacher" data-id="${t.id}">حذف</button>
        </div>
      </div>`
      )
      .join("");
  } catch (err) {
    showToast(err.message);
  }
}

async function openAdminTeacher(teacherId) {
  state.selectedTeacherId = teacherId;
  document.getElementById("teachers-level").classList.add("hidden");
  document.getElementById("course-workspace").classList.add("hidden");
  document.getElementById("teacher-workspace").classList.remove("hidden");

  try {
    const tData = await apiFetch("/admin/teachers");
    state.teachersCache = tData.teachers || [];
    const teacher = state.teachersCache.find((t) => t.id === teacherId);
    if (!teacher) return;

    document.getElementById("admin-teacher-banner").innerHTML = `
      <h3>${teacher.full_name} — <span style="color:var(--gold)">${teacher.subject || ""}</span></h3>
      <p style="color:var(--text-secondary); margin-top:4px;">${teacher.bio || ""}</p>
    `;

    const grid = document.getElementById("teacher-courses-admin");
    if (!teacher.courses.length) {
      grid.innerHTML = "<p>لا توجد كورسات لهذا المدرس بعد. أضف أول كورس من النموذج أعلاه.</p>";
      return;
    }

    grid.innerHTML = teacher.courses
      .map(
        (c) => `
      <div class="card">
        <h3>${c.title}</h3>
        <p style="color:var(--text-secondary); font-size:0.86rem;">${c.description || ""}</p>
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <span class="chip chip-gold">${c.price} ج.م</span>
          <span class="chip chip-blue">${c.enrolled_count || 0} طالب مشترك</span>
          <small>${c.lessons_count} محاضرات</small>
        </div>
        <div style="display:flex; gap:8px; margin-top:auto;">
          <button type="button" class="btn btn-emerald" data-action="open-course" data-id="${c.id}">إدارة الكورس والمحتوى والطلاب</button>
          <button type="button" class="btn btn-outline-danger" data-action="delete-course" data-id="${c.id}">حذف</button>
        </div>
      </div>`
      )
      .join("");
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteCourse(courseId) {
  if (!confirm("هل أنت متأكد من حذف هذا الكورس وجميع محاضراته؟")) return;
  try {
    await apiFetch(`/admin/courses/${courseId}`, { method: "DELETE" });
    showToast("تم حذف الكورس");
    openAdminTeacher(state.selectedTeacherId);
    refreshStats();
  } catch (err) {
    showToast(err.message);
  }
}

function switchCourseTab(tabName) {
  state.activeCourseTab = tabName;
  document.querySelectorAll(".course-tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.courseTab === tabName);
  });
  document.querySelectorAll(".course-tab-pane").forEach((p) => p.classList.add("hidden"));
  document.getElementById(`course-tab-${tabName}`).classList.remove("hidden");
}

async function openCourseWorkspace(courseId) {
  state.selectedCourseId = courseId;
  document.getElementById("teacher-workspace").classList.add("hidden");
  document.getElementById("course-workspace").classList.remove("hidden");
  switchCourseTab(state.activeCourseTab || "content");

  try {
    const data = await apiFetch(`/admin/courses/${courseId}/details`);
    const c = data.course;
    document.getElementById("admin-course-banner").innerHTML = `
      <h3>${c.title} <span class="chip chip-gold" style="margin-right:8px;">${c.price} ج.م</span></h3>
      <p style="color:var(--text-secondary); margin-top:4px;">المدرس: ${c.teacher_name || ""}</p>
    `;

    document.getElementById("cnt-enrolled").textContent = data.enrolled_students.length;
    document.getElementById("cnt-requests").textContent = data.requests.filter((r) => r.status === "pending").length;
    document.getElementById("cnt-banned").textContent = data.banned_students.length;

    // Tab 1: Lessons
    document.getElementById("course-lessons-list").innerHTML = data.lessons.length
      ? data.lessons
        .map(
          (l) => `
        <div class="card">
          <h4>${l.order_index}. ${l.title}</h4>
          <p style="color:var(--text-secondary); font-size:0.84rem;">${l.description || ""}</p>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${l.video_url ? `<span class="chip chip-blue">رابط مشاهدة</span>` : ""}
            ${l.download_url ? `<span class="chip chip-emerald">رابط تحميل</span>` : ""}
            ${l.has_video && !l.video_url ? `<span class="chip chip-gold">فيديو مرفوع</span>` : ""}
            ${l.has_pdf ? `<span class="chip chip-emerald">PDF</span>` : ""}
          </div>
          <button type="button" class="btn btn-outline-danger" style="margin-top:auto;" data-action="delete-lesson" data-id="${l.id}">حذف المحاضرة</button>
        </div>`
        )
        .join("")
      : "<p>لا توجد محاضرات في هذا الكورس بعد.</p>";

    // Tab 2: Enrolled Students
    document.getElementById("course-enrolled-list").innerHTML = data.enrolled_students.length
      ? data.enrolled_students
        .map(
          (s) => `
        <div class="card">
          <div style="display:flex; justify-content:space-between;">
            <strong>${s.full_name}</strong>
            <span class="chip chip-blue">${s.student_code || ""}</span>
          </div>
          <small style="color:var(--text-secondary)">الهاتف: ${s.phone || "—"}</small>
          <div style="display:flex; gap:8px; margin-top:auto;">
            <button type="button" class="btn btn-outline-danger" data-action="remove-course-enrollment" data-id="${s.id}" data-secondary-id="${courseId}">إلغاء الاشتراك</button>
            <button type="button" class="btn btn-gold" data-action="ban-student" data-id="${s.id}">حظر الطالب</button>
          </div>
        </div>`
        )
        .join("")
      : "<p>لا يوجد طلاب مشتركون في هذا الكورس حالياً.</p>";

    // Tab 3: Course Requests
    document.getElementById("course-requests-list").innerHTML = data.requests.length
      ? data.requests
        .map(
          (r) => `
        <div class="card">
          <div style="display:flex; justify-content:space-between;">
            <strong>${r.student_name}</strong>
            <span class="chip ${r.status === "pending" ? "chip-gold" : r.status === "approved" ? "chip-emerald" : "chip-danger"}">
              ${r.status === "pending" ? "معلق" : r.status === "approved" ? "مقبول" : "مرفوض"}
            </span>
          </div>
          <small style="color:var(--text-secondary)">الهاتف: ${r.student_phone || "—"} | ${r.student_code || ""}</small>
          ${r.status === "pending"
              ? `<div style="display:flex; gap:8px; margin-top:auto;">
                  <button type="button" class="btn btn-emerald" data-action="approve-course-order" data-id="${r.id}">قبول وتفعيل</button>
                  <button type="button" class="btn btn-outline-danger" data-action="open-reject-modal" data-id="${r.id}">رفض</button>
                </div>`
              : ""
            }
        </div>`
        )
        .join("")
      : "<p>لا توجد طلبات شراء لهذا الكورس.</p>";

    // Tab 4: Banned Students
    document.getElementById("course-banned-list").innerHTML = data.banned_students.length
      ? data.banned_students
        .map(
          (s) => `
        <div class="card">
          <strong>${s.full_name} (${s.student_code || ""})</strong>
          <small style="color:var(--text-secondary)">الهاتف: ${s.phone || "—"}</small>
          <span class="chip chip-danger">سبب الحظر: ${s.ban_reason || "مخالفة"}</span>
          <button type="button" class="btn btn-emerald" style="margin-top:auto;" data-action="unban-student" data-id="${s.id}">رفع الحظر</button>
        </div>`
        )
        .join("")
      : "<p>لا يوجد طلاب محظورون.</p>";
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteLesson(lessonId) {
  if (!confirm("حذف هذه المحاضرة؟")) return;
  try {
    await apiFetch(`/admin/lessons/${lessonId}`, { method: "DELETE" });
    showToast("تم حذف المحاضرة");
    openCourseWorkspace(state.selectedCourseId);
  } catch (err) {
    showToast(err.message);
  }
}

async function removeCourseEnrollment(studentId, courseId) {
  if (!confirm("إلغاء اشتراك الطالب في هذا الكورس؟")) return;
  try {
    await apiFetch(`/admin/students/${studentId}/enrollments/${courseId}`, { method: "DELETE" });
    showToast("تم إلغاء الاشتراك");
    openCourseWorkspace(courseId);
  } catch (err) {
    showToast(err.message);
  }
}

async function approveCourseOrder(reqId) {
  try {
    await apiFetch(`/admin/purchase-requests/${reqId}/approve`, { method: "POST" });
    showToast("تم قبول الطلب وتفعيل الاشتراك");
    refreshStats();
    openCourseWorkspace(state.selectedCourseId);
  } catch (err) {
    showToast(err.message);
  }
}

async function banStudent(studentId) {
  const reason = prompt("اكتب سبب حظر الطالب:", "مخالفة قواعد المنصة");
  if (reason === null) return;
  try {
    await apiFetch(`/admin/students/${studentId}/ban`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
    showToast("تم حظر الطالب");
    openCourseWorkspace(state.selectedCourseId);
  } catch (err) {
    showToast(err.message);
  }
}

async function unbanStudent(studentId) {
  try {
    await apiFetch(`/admin/students/${studentId}/unban`, { method: "POST" });
    showToast("تم رفع الحظر عن الطالب");
    openCourseWorkspace(state.selectedCourseId);
  } catch (err) {
    showToast(err.message);
  }
}

function editTeacher(t) {
  document.getElementById("teacher-id").value = t.id;
  document.getElementById("teacher-name").value = t.full_name;
  document.getElementById("teacher-subject").value = t.subject || "";
  document.getElementById("teacher-avatar").value = t.avatar_url || "";
  document.getElementById("teacher-bio").value = t.bio || "";
}

async function handleSaveTeacher(e) {
  e.preventDefault();
  const id = document.getElementById("teacher-id").value;
  const payload = {
    full_name: document.getElementById("teacher-name").value.trim(),
    subject: document.getElementById("teacher-subject").value.trim(),
    avatar_url: document.getElementById("teacher-avatar").value.trim(),
    bio: document.getElementById("teacher-bio").value.trim(),
  };

  try {
    if (id) {
      await apiFetch(`/admin/teachers/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("تم تحديث بيانات المدرس");
    } else {
      await apiFetch("/admin/teachers", { method: "POST", body: JSON.stringify(payload) });
      showToast("تم إضافة المدرس بنجاح");
    }
    document.getElementById("teacher-form").reset();
    document.getElementById("teacher-id").value = "";
    loadTeachersAndCourses();
    refreshStats();
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteTeacher(id) {
  if (!confirm("هل أنت متأكد من حذف هذا المدرس وجميع كورساته؟")) return;
  try {
    await apiFetch(`/admin/teachers/${id}`, { method: "DELETE" });
    showToast("تم حذف المدرس");
    loadTeachersAndCourses();
    refreshStats();
  } catch (err) {
    showToast(err.message);
  }
}

async function handleCreateCourse(e) {
  e.preventDefault();
  if (!state.selectedTeacherId) return showToast("اختر مدرساً أولاً");
  const payload = {
    teacher_id: state.selectedTeacherId,
    title: document.getElementById("course-title").value.trim(),
    price: Number(document.getElementById("course-price").value),
    description: document.getElementById("course-desc").value.trim(),
  };
  try {
    await apiFetch("/admin/courses", { method: "POST", body: JSON.stringify(payload) });
    showToast("تم إنشاء الكورس بنجاح");
    document.getElementById("course-form").reset();
    openAdminTeacher(state.selectedTeacherId);
    refreshStats();
  } catch (err) {
    showToast(err.message);
  }
}

async function handleUploadLesson(e) {
  e.preventDefault();
  const courseId = state.selectedCourseId;
  if (!courseId) return showToast("اختر كورساً أولاً");

  const formData = new FormData();
  formData.append("title", document.getElementById("lesson-title").value.trim());
  formData.append("order_index", document.getElementById("lesson-order").value);
  formData.append("description", document.getElementById("lesson-desc").value.trim());
  formData.append("video_url", document.getElementById("lesson-video-url").value.trim());
  formData.append("download_url", document.getElementById("lesson-download-url").value.trim());
  formData.append("pdf_url", document.getElementById("lesson-pdf-url").value.trim());

  const encryptFlag = document.getElementById("lesson-encrypt-upload").checked;
  formData.append("is_encrypted_upload", String(encryptFlag));

  const videoInput = document.getElementById("lesson-video");
  if (videoInput.files[0]) {
    let videoFile = videoInput.files[0];
    if (encryptFlag && invoke) {
      const buf = Array.from(new Uint8Array(await videoFile.arrayBuffer()));
      const encBytes = await invoke("encrypt_buffer_aes256", {
        data: buf,
        secretPassphrase: "FUTURE_ADMIN_UPLOAD_KEY",
      });
      videoFile = new File([new Uint8Array(encBytes)], videoFile.name + ".enc");
    }
    formData.append("video", videoFile);
  }

  const pdfInput = document.getElementById("lesson-pdf");
  if (pdfInput.files[0]) {
    formData.append("pdf", pdfInput.files[0]);
  }

  try {
    await apiFetch(`/admin/courses/${courseId}/lessons`, { method: "POST", body: formData });
    showToast("تمت إضافة المحاضرة بنجاح");
    document.getElementById("lesson-form").reset();
    openCourseWorkspace(courseId);
  } catch (err) {
    showToast(err.message);
  }
}

// ==================== STUDENTS MANAGEMENT ====================
async function loadStudents(q = "") {
  const container = document.getElementById("students-list-admin");
  container.innerHTML = "<p>جاري تحميل الطلاب...</p>";
  try {
    const data = await apiFetch(`/admin/students?q=${encodeURIComponent(q)}`);
    if (!data.students.length) {
      container.innerHTML = "<p>لا يوجد طلاب مطابقون للبحث.</p>";
      return;
    }
    const headerHtml = `<div style="grid-column: 1 / -1; margin-bottom: 4px;">
      <span class="chip chip-blue">عدد الطلاب المعروضين: ${data.students.length}</span>
    </div>`;
    container.innerHTML = headerHtml + data.students
      .map(
        (s) => `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h3>${s.full_name}</h3>
          <span class="chip chip-blue">${s.student_code || ""}</span>
        </div>
        <small style="color:var(--text-secondary)">الهاتف: ${s.phone || "—"} | المستخدم: ${s.username}</small>
        <div>
          <strong style="font-size:0.85rem;">المواد المشترك بها:</strong>
          ${s.enrollments.length
            ? s.enrollments
              .map(
                (enr) => `
                <div class="enrollment-pill" style="margin-top:6px;">
                  <span>${enr.course_title}</span>
                  <button type="button" class="btn btn-outline-danger" style="padding:4px 8px; font-size:0.75rem;"
                    data-action="remove-enrollment" data-id="${s.id}" data-secondary-id="${enr.course_id}">إلغاء اشتراك</button>
                </div>`
              )
              .join("")
            : "<p style='color:var(--text-secondary); font-size:0.82rem;'>لا توجد اشتراكات حالية.</p>"
          }
        </div>
        <button type="button" class="btn btn-outline-danger" style="margin-top:auto;" data-action="delete-student" data-id="${s.id}">
          حذف الحساب نهائياً
        </button>
      </div>`
      )
      .join("");
  } catch (err) {
    container.innerHTML = `<p>${err.message}</p>`;
  }
}

async function removeEnrollment(studentId, courseId) {
  if (!confirm("هل تريد إلغاء اشتراك الطالب في هذه المادة فقط؟")) return;
  try {
    const data = await apiFetch(`/admin/students/${studentId}/enrollments/${courseId}`, { method: "DELETE" });
    showToast(data.message);
    loadStudents(document.getElementById("student-search-input").value.trim());
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteStudentAccount(studentId) {
  if (!confirm("تحذير: سيتم حذف حساب الطالب وجميع اشتراكاته نهائياً! هل أنت متأكد؟")) return;
  try {
    const data = await apiFetch(`/admin/students/${studentId}`, { method: "DELETE" });
    showToast(data.message);
    refreshStats();
    loadStudents(document.getElementById("student-search-input").value.trim());
  } catch (err) {
    showToast(err.message);
  }
}

// ==================== SUPPORT & HWID TROUBLESHOOTING ====================
async function loadSupportPanel(q = "") {
  const container = document.getElementById("support-students-list");
  container.innerHTML = "<p>جاري تحميل بيانات الدعم...</p>";
  try {
    const data = await apiFetch(`/admin/students?q=${encodeURIComponent(q)}`);
    container.innerHTML = data.students
      .map(
        (s) => `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h3>${s.full_name}</h3>
          <span class="chip ${s.hwid_bound ? "chip-emerald" : "chip-gold"}">
            ${s.hwid_bound ? "مرتبط بجهاز" : "غير مرتبط بجهاز"}
          </span>
        </div>
        <div style="font-size:0.86rem; color:var(--text-secondary);">
          <div>اسم المستخدم: <strong style="color:#fff">${s.username}</strong></div>
          <div>رقم الهاتف: <strong style="color:#fff">${s.phone || "—"}</strong></div>
          <div>البريد: <strong style="color:#fff">${s.email || "—"}</strong></div>
          <div>الكود: <strong style="color:var(--gold)">${s.student_code || "—"}</strong></div>
          <div style="word-break:break-all; margin-top:4px;">HWID: <code>${s.hwid ? s.hwid.slice(0, 20) + "..." : "غير مسجل"}</code></div>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:auto;">
          <button type="button" class="btn btn-gold" data-action="open-password-modal" data-id="${s.id}" data-student-name="${escapeAttr(s.full_name)}">
            تعيين كلمة مرور جديدة
          </button>
          <button type="button" class="btn btn-blue" data-action="reset-hwid" data-id="${s.id}" ${!s.hwid_bound ? "disabled" : ""}>
            فك ارتباط الجهاز (Reset Device ID)
          </button>
        </div>
      </div>`
      )
      .join("");
  } catch (err) {
    container.innerHTML = `<p>${err.message}</p>`;
  }
}

async function resetStudentHwid(studentId) {
  if (!confirm("سيتم مسح بصمة الجهاز الحالية ليتمكن الطالب من تسجيل الدخول من جهاز جديد. متابعة؟")) return;
  try {
    const data = await apiFetch(`/admin/students/${studentId}/reset-hwid`, { method: "POST" });
    showToast(data.message);
    loadSupportPanel(document.getElementById("support-search-input").value.trim());
  } catch (err) {
    showToast(err.message);
  }
}

function openPasswordModal(studentId, fullName) {
  state.pwStudentId = studentId;
  document.getElementById("pw-student-label").textContent = `الطالب: ${fullName}`;
  document.getElementById("new-student-pw").value = "";
  document.getElementById("password-modal").classList.remove("hidden");
}

async function confirmResetPassword() {
  const newPassword = document.getElementById("new-student-pw").value;
  try {
    const data = await apiFetch(`/admin/students/${state.pwStudentId}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ new_password: newPassword }),
    });
    document.getElementById("password-modal").classList.add("hidden");
    showToast(data.message);
  } catch (err) {
    showToast(err.message);
  }
}

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function showToast(msg) {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}