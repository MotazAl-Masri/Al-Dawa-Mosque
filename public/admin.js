document.addEventListener("DOMContentLoaded", async () => {
  await loadTeachers();
});

async function loadTeachers() {
  const res = await fetch("/api/teachers"); // تأكد من وجود هذا المسار عندك
  const teachers = await res.json();
  const selects = [
    document.getElementById("teacherSelectAdd"),
    document.getElementById("teacherSelectView"),
  ];

  selects.forEach((select) => {
    select.innerHTML =
      '<option value="">اختر الأستاذ...</option>' +
      teachers
        .map((t) => `<option value="${t.id}">${t.name}</option>`)
        .join("");
  });
}

async function handleAddStudent() {
  const data = {
    name: document.getElementById("addName").value,
    fatherName: document.getElementById("addFather").value,
    memorized: document.getElementById("addMemorized").value,
    teacherId: document.getElementById("teacherSelectAdd").value,
  };

  if (!data.name || !data.teacherId) return alert("الاسم والأستاذ مطلوبان!");

  const res = await fetch("/api/attendance/add-student", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

  if (res.ok) {
    alert("✅ تم الإضافة بنجاح");
    location.reload();
  }
}

async function loadStudentsForAdmin() {
  const teacherId = document.getElementById("teacherSelectView").value;
  if (!teacherId) return;

  const res = await fetch(`/api/attendance/students/teacher/${teacherId}`);
  const students = await res.json();

  const tbody = document.getElementById("adminStudentsBody");
  tbody.innerHTML = students
    .map(
      (s) => `
        <tr>
            <td><input type="text" value="${s.name}" id="name-${s.id}"></td>
            <td><input type="text" value="${s.fatherName || ""}" id="father-${s.id}"></td>
            <td><input type="text" value="${s.memorized || ""}" id="memo-${s.id}"></td>
            <td class="actions">
                <button class="btn-edit" onclick="updateStudent(${s.id})">حفظ</button>
                <button class="btn-delete" onclick="deleteStudent(${s.id})">حذف</button>
            </td>
        </tr>
    `,
    )
    .join("");
}

async function updateStudent(id) {
  const data = {
    name: document.getElementById(`name-${id}`).value,
    fatherName: document.getElementById(`father-${id}`).value,
    memorized: document.getElementById(`memo-${id}`).value,
  };

  const res = await fetch(`/api/attendance/students/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

  if (res.ok) alert("✅ تم التحديث في القاعدة والإكسل");
}

async function deleteStudent(id) {
  if (!confirm("هل أنت متأكد من حذف الطالب نهائياً من الموقع والإكسل؟")) return;

  const res = await fetch(`/api/attendance/students/${id}`, {
    method: "DELETE",
  });
  if (res.ok) {
    alert("🗑️ تم الحذف");
    loadStudentsForAdmin();
  }
}
