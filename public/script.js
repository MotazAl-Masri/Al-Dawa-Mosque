let currentLessonId = null;

// 1. عند فتح الصفحة: جلب قائمة الأساتذة
window.onload = async () => {
  const res = await fetch("/api/teachers"); // تأكد من وجود هذا الـ Route في الباك إند
  const teachers = await res.json();
  const select = document.getElementById("teacherSelect");

  select.innerHTML =
    '<option value="" disabled selected>اختر اسمك من القائمة...</option>' +
    teachers.map((t) => `<option value="${t.id}">${t.name}</option>`).join("");
};

// 2. عند اختيار أستاذ: جلب طلابه غير المحضرين اليوم
async function loadStudents() {
  const teacherId = document.getElementById("teacherSelect").value;
  const container = document.getElementById("studentsContainer");
  const loading = document.getElementById("loading");
  const submitBtn = document.getElementById("submitBtn");

  loading.style.display = "block";
  container.innerHTML = "";
  submitBtn.style.display = "none";

  try {
    const res = await fetch(`/api/attendance/unmarked/teacher/${teacherId}`);
    const data = await res.json();

    currentLessonId = data.lessonId;

    if (data.students.length === 0) {
      container.innerHTML =
        '<p style="text-align:center;">✅ جميع طلابك تم تحضيرهم لهذا اليوم!</p>';
    } else {
      container.innerHTML = data.students
        .map(
          (s) => `
                <div class="student-row">
                    <span class="student-name">${s.name}</span>
                    <input type="checkbox" class="student-checkbox" value="${s.id}">
                </div>
            `,
        )
        .join("");
      submitBtn.style.display = "block";
    }
  } catch (err) {
    alert("حدث خطأ في الاتصال بالسيرفر");
  } finally {
    loading.style.display = "none";
  }
}

// 3. إرسال التحضير للباك إند
async function submitAttendance() {
  const checkboxes = document.querySelectorAll(".student-checkbox:checked");
  const studentIds = Array.from(checkboxes).map((cb) => parseInt(cb.value));

  if (studentIds.length === 0) {
    if (!confirm("هل أنت متأكد أن جميع الطلاب غائبون؟")) return;
  }

  const res = await fetch("/api/attendance/submit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      lessonId: currentLessonId,
      studentIds: studentIds,
    }),
  });

  if (res.ok) {
    alert("تم تسجيل التحضير بنجاح!");
    loadStudents(); // تحديث القائمة لإخفاء من تم تحضيرهم
  } else {
    alert("فشل في حفظ التحضير");
  }
}

async function addNewStudent() {
  const name = document.getElementById("newStudentName").value;
  const teacherId = document.getElementById("teacherSelect").value;

  if (!name || !teacherId) return alert("يرجى اختيار أستاذ وكتابة الاسم");

  const res = await fetch("/api/attendance/students/add", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, teacherId }),
  });

  const result = await res.json();

  if (res.ok) {
    alert("✅ " + result.message);
    document.getElementById("newStudentName").value = ""; // مسح الخانة بعد الإضافة
    loadStudents();
  } else {
    // عرض رسالة الخطأ القادمة من السيرفر (مثل: الطالب موجود بالفعل)
    alert("⚠️ " + (result.error || "حدث خطأ ما"));
  }
}
