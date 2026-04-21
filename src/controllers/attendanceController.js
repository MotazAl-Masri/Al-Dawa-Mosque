const AttendanceService = require("../services/attendanceService");
const prisma = require("../lib/prisma");

const getUnmarkedStudents = async (req, res) => {
  try {
    const data = await AttendanceService.getUnmarkedStudents(
      req.params.teacherId,
    );
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: "حدث خطأ أثناء معالجة درس اليوم" });
  }
};

const submitAttendance = async (req, res) => {
  try {
    await AttendanceService.submitAttendance(
      req.body.lessonId,
      req.body.studentIds,
    );
    res.json({ message: "تم تسجيل الحضور بنجاح" });
  } catch (error) {
    res.status(500).json({ error: "فشل في تسجيل الحضور" });
  }
};

const getWeeklyReport = async (req, res) => {
  try {
    const stats = await AttendanceService.getWeeklyStats();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: "فشل في توليد تقرير الأسبوع" });
  }
};

const exportPDF = async (req, res) => {
  try {
    const teacher = await prisma.teacher.findUnique({
      where: { id: parseInt(req.params.teacherId) },
      include: { students: true },
    });

    if (!teacher) return res.status(404).send("الأستاذ غير موجود");

    const htmlContent = `
            <html dir="rtl" lang="ar">
            <head><meta charset="UTF-8"><style>body { font-family: 'Segoe UI', Tahoma; padding: 40px; } table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #ddd; padding: 8px; text-align: right; } th { background: #2c3e50; color: white; }</style></head>
            <body>
                <h1>جامع الدعوة</h1>
                <h2>تقرير حلقة الأستاذ: ${teacher.name}</h2>
                <table>
                    <thead><tr><th>اسم الطالب</th><th>اسم الأب</th><th>المحفوظات</th></tr></thead>
                    <tbody>${teacher.students.map((s) => `<tr><td>${s.name}</td><td>${s.fatherName || "-"}</td><td>${s.memorized || "-"}</td></tr>`).join("")}</tbody>
                </table>
            </body>
            </html>`;

    const pdfBuffer = await AttendanceService.generatePDF(htmlContent);
    const encodedName = encodeURIComponent(
      `تقرير حلقة الأستاذ ${teacher.name}.pdf`,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodedName}`,
    );
    res.send(pdfBuffer);
  } catch (error) {
    res.status(500).send("خطأ في توليد PDF");
  }
};

const exportGeneralAttendancePDF = async (req, res) => {
  try {
    const teachers = await prisma.teacher.findMany({
      include: { students: { include: { attendance: true } } },
    });

    const reportData = teachers.map((teacher) => {
      const allAttendance = teacher.students.flatMap((s) => s.attendance);
      const total = allAttendance.length;
      const present = allAttendance.filter(
        (a) => a.status === "PRESENT",
      ).length;
      const late = allAttendance.filter((a) => a.status === "LATE").length;
      const absent = allAttendance.filter((a) => a.status === "ABSENT").length;
      const percentage =
        total > 0 ? (((present + late) / total) * 100).toFixed(1) : 0;

      return {
        name: teacher.name,
        studentCount: teacher.students.length,
        present,
        absent,
        late,
        percentage,
      };
    });

    const htmlContent = `
            <html dir="rtl" lang="ar">
            <head><meta charset="UTF-8"><style>body { font-family: 'Segoe UI'; padding: 30px; } table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #ddd; padding: 10px; text-align: center; } th { background: #2c3e50; color: white; }</style></head>
            <body>
                <h1>التقرير العام للحضور - جامع الدعوة</h1>
                <table>
                    <thead><tr><th>المعلم</th><th>الطلاب</th><th>حضور</th><th>غياب</th><th>النسبة</th></tr></thead>
                    <tbody>${reportData.map((d) => `<tr><td>${d.name}</td><td>${d.studentCount}</td><td>${d.present}</td><td style="color:red">${d.absent}</td><td>${d.percentage}%</td></tr>`).join("")}</tbody>
                </table>
            </body>
            </html>`;

    const pdfBuffer = await AttendanceService.generatePDF(htmlContent);
    res.setHeader("Content-Type", "application/pdf");
    res.send(pdfBuffer);
  } catch (error) {
    res.status(500).send("خطأ في التقرير العام");
  }
};

const exportDetailedAttendancePDF = async (req, res) => {
  try {
    const teacher = await prisma.teacher.findUnique({
      where: { id: parseInt(req.params.teacherId) },
      include: {
        students: { include: { attendance: { orderBy: { date: "desc" } } } },
      },
    });

    const htmlContent = `
            <html dir="rtl" lang="ar">
            <head><meta charset="UTF-8"><style>body { font-family: 'Segoe UI'; padding: 30px; } .student-block { border: 1px solid #eee; padding: 15px; margin-bottom: 20px; } table { width: 100%; border-collapse: collapse; } .present { background: #f0fff4; color: #27ae60; } .absent { background: #fff5f5; color: #e74c3c; }</style></head>
            <body>
                <h1>سجل حضور حلقة: ${teacher.name}</h1>
                ${teacher.students
                  .map(
                    (s) => `
                    <div class="student-block">
                        <h3>الطالب: ${s.name}</h3>
                        <table>
                            <thead><tr><th>التاريخ</th><th>الحالة</th></tr></thead>
                            <tbody>${(s.attendance || []).map((r) => `<tr class="${r.status ? "present" : "absent"}"><td>${new Date(r.date).toLocaleDateString("ar-EG")}</td><td>${r.status ? "✔ حاضر" : "✘ غائب"}</td></tr>`).join("")}</tbody>
                        </table>
                    </div>
                `,
                  )
                  .join("")}
            </body>
            </html>`;

    const pdfBuffer = await AttendanceService.generatePDF(htmlContent);
    res.setHeader("Content-Type", "application/pdf");
    res.send(pdfBuffer);
  } catch (error) {
    res.status(500).send("خطأ في التقرير التفصيلي");
  }
};

const exportFullMosqueAttendancePDF = async (req, res) => {
  try {
    const teachers = await prisma.teacher.findMany({
      include: {
        students: {
          include: { attendance: { orderBy: { id: "desc" }, take: 10 } },
        },
      },
    });

    const htmlContent = `
            <html dir="rtl" lang="ar">
            <head><meta charset="UTF-8"><style>body { font-family: 'Segoe UI'; padding: 20px; } .teacher-section { border: 2px solid #2c3e50; padding: 15px; margin-bottom: 30px; } table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }</style></head>
            <body>
                <h1>كشف الحضور العام - جامع الدعوة</h1>
                ${teachers
                  .map(
                    (t) => `
                    <div class="teacher-section">
                        <h2>الأستاذ: ${t.name}</h2>
                        <table>
                            <thead><tr><th>الطالب</th><th>التاريخ</th><th>الحالة</th></tr></thead>
                            <tbody>${t.students.map((s) => (s.attendance || []).map((r) => `<tr><td>${s.name}</td><td>${new Date(r.date).toLocaleDateString("ar-EG")}</td><td style="color:${r.status ? "green" : "red"}">${r.status ? "حاضر" : "غائب"}</td></tr>`).join("")).join("")}</tbody>
                        </table>
                    </div>
                `,
                  )
                  .join("")}
            </body>
            </html>`;

    const pdfBuffer = await AttendanceService.generatePDF(htmlContent);
    res.setHeader("Content-Type", "application/pdf");
    res.send(pdfBuffer);
  } catch (error) {
    res.status(500).send("خطأ في تقرير المسجد");
  }
};

module.exports = {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  exportPDF,
  exportGeneralAttendancePDF,
  exportDetailedAttendancePDF,
  exportFullMosqueAttendancePDF,
};
