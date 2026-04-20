const prisma = require("../lib/prisma.js");
const path = require("path");
const fs = require("fs");
const xlsx = require("xlsx");
const PDFDocument = require("pdfkit-table");
const reshaper = require("arabic-persian-reshaper");
const bidi = require("bidi-js")();

const excelPath = path.resolve("data.xlsx");

/**
 * جلب الطلاب الذين لم يتم تسجيل حضورهم لدرس اليوم
 */
const getUnmarkedStudents = async (req, res) => {
  const { teacherId } = req.params;

  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let lesson = await prisma.lesson.findFirst({
      where: {
        teacherId: parseInt(teacherId),
        date: {
          gte: today,
          lt: new Date(today.getTime() + 24 * 60 * 60 * 1000),
        },
      },
    });

    if (!lesson) {
      lesson = await prisma.lesson.create({
        data: {
          teacherId: parseInt(teacherId),
          date: new Date(),
        },
      });
    }

    const students = await prisma.student.findMany({
      where: {
        teacherId: parseInt(teacherId),
        attendance: {
          none: { lessonId: lesson.id },
        },
      },
    });

    res.json({
      lessonId: lesson.id,
      students: students,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "حدث خطأ أثناء معالجة درس اليوم" });
  }
};

/**
 * تسجيل حضور الطلاب
 */
const submitAttendance = async (req, res) => {
  const { lessonId, studentIds } = req.body;

  try {
    const attendanceData = studentIds.map((id) => ({
      studentId: parseInt(id),
      lessonId: parseInt(lessonId),
      status: true,
    }));

    await prisma.attendance.createMany({
      data: attendanceData,
    });

    res.json({ message: "تم تسجيل الحضور بنجاح" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "فشل في تسجيل الحضور" });
  }
};

/*************************
 * @access public
 * @description توليد تقرير أسبوعي عن الحضور والغياب
 * @route GET /api/attendance/weekly-report
 * @return JSON يحتوي على إحصائيات الحضور والغياب للأسبوع الحالي
 ************************
 *
 */
const getWeeklyReport = async (req, res) => {
  try {
    const today = new Date();
    const lastSaturday = new Date();
    const dayOffset = (today.getDay() + 1) % 7;
    lastSaturday.setDate(today.getDate() - dayOffset);
    lastSaturday.setHours(0, 0, 0, 0);

    const totalStudentsCount = await prisma.student.count();

    const weeklyLessons = await prisma.lesson.findMany({
      where: { date: { gte: lastSaturday } },
      select: { id: true },
    });
    const lessonIds = weeklyLessons.map((l) => l.id);

    const absentStudents = await prisma.student.findMany({
      where: {
        attendance: {
          none: { lessonId: { in: lessonIds } },
        },
      },
      select: { name: true },
    });

    const actualAttendanceCount = await prisma.attendance.count({
      where: {
        lessonId: { in: lessonIds },
        status: true,
      },
    });

    const idealAttendanceCount = totalStudentsCount * lessonIds.length;
    const attendancePercentage =
      idealAttendanceCount > 0
        ? (actualAttendanceCount / idealAttendanceCount) * 100
        : 0;

    res.json({
      weekStartingFrom: lastSaturday.toDateString(),
      totalStudents: totalStudentsCount,
      absentStudentsCount: absentStudents.length,
      absentStudentsNames: absentStudents.map((s) => s.name),
      attendanceRate: attendancePercentage.toFixed(2) + "%",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "فشل في توليد تقرير الأسبوع" });
  }
};

/**
 * إضافة طالب جديد (قاعدة بيانات + إكسل)
 */
const addStudent = async (req, res) => {
  const { name, fatherName, memorized, teacherId } = req.body;

  try {
    const existingStudent = await prisma.student.findFirst({
      where: {
        name: name.trim(),
        teacherId: parseInt(teacherId),
      },
    });

    if (existingStudent) {
      return res
        .status(400)
        .json({ error: "هذا الطالب موجود بالفعل في هذه الحلقة" });
    }

    const newStudent = await prisma.student.create({
      data: {
        name: name.trim(),
        fatherName: fatherName?.trim() || "",
        memorized: memorized?.trim() || "",
        teacherId: parseInt(teacherId),
      },
      include: { teacher: true },
    });

    // تحديث ملف الإكسل
    try {
      const workbook = xlsx.readFile(excelPath);
      const teacherName = newStudent.teacher.name.trim();
      const sheetNames = workbook.SheetNames;
      const actualSheetName = sheetNames.find((s) => s.trim() === teacherName);

      if (actualSheetName) {
        const sheet = workbook.Sheets[actualSheetName];
        let data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

        // إضافة سطر جديد: الرقم، الاسم، اسم الأب، المحفوظات
        data.push([
          data.length,
          newStudent.name,
          newStudent.fatherName,
          newStudent.memorized,
        ]);

        workbook.Sheets[actualSheetName] = xlsx.utils.aoa_to_sheet(data);
        xlsx.writeFile(workbook, excelPath);
      }
    } catch (e) {
      console.error("خطأ تحديث إكسل:", e.message);
    }

    res.json({ message: "تمت إضافة الطالب بنجاح", student: newStudent });
  } catch (error) {
    res.status(500).json({ error: "فشل في إضافة الطالب" });
  }
};

/**
 * تحديث بيانات طالب (قاعدة بيانات + إكسل)
 */
const updateStudent = async (req, res) => {
  const { studentId } = req.params;
  const { name, fatherName, memorized } = req.body;

  try {
    // جلب البيانات القديمة لتحديد مكانه في الإكسل
    const oldStudent = await prisma.student.findUnique({
      where: { id: parseInt(studentId) },
      include: { teacher: true },
    });

    if (!oldStudent) return res.status(404).json({ error: "الطالب غير موجود" });

    // تحديث القاعدة
    const updatedStudent = await prisma.student.update({
      where: { id: parseInt(studentId) },
      data: {
        name: name.trim(),
        fatherName: fatherName?.trim() || "",
        memorized: memorized?.trim() || "",
      },
    });

    // تحديث الإكسل
    try {
      const workbook = xlsx.readFile(excelPath);
      const sheet = workbook.Sheets[oldStudent.teacher.name];
      if (sheet) {
        let data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
        // البحث عن السطر وتحديثه (بناءً على الاسم القديم)
        data = data.map((row) => {
          if (row[1] && row[1].toString().trim() === oldStudent.name) {
            return [
              row[0],
              updatedStudent.name,
              updatedStudent.fatherName,
              updatedStudent.memorized,
            ];
          }
          return row;
        });
        workbook.Sheets[oldStudent.teacher.name] =
          xlsx.utils.aoa_to_sheet(data);
        xlsx.writeFile(workbook, excelPath);
      }
    } catch (e) {
      console.error("خطأ تعديل إكسل:", e.message);
    }

    res.json({ message: "تم تحديث بيانات الطالب بنجاح" });
  } catch (error) {
    res.status(500).json({ error: "فشل في تحديث الطالب" });
  }
};

/**
 * حذف طالب (قاعدة بيانات + إكسل)
 */
const deleteStudent = async (req, res) => {
  const { studentId } = req.params;

  try {
    const student = await prisma.student.findUnique({
      where: { id: parseInt(studentId) },
      include: { teacher: true },
    });

    if (!student) return res.status(404).json({ error: "الطالب غير موجود" });

    // حذف من القاعدة
    await prisma.student.delete({ where: { id: parseInt(studentId) } });

    // حذف من الإكسل
    try {
      const workbook = xlsx.readFile(excelPath);
      const sheet = workbook.Sheets[student.teacher.name];
      if (sheet) {
        let data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
        // إزالة السطر الذي يحتوي على الاسم
        data = data.filter(
          (row) => row[1] && row[1].toString().trim() !== student.name,
        );

        workbook.Sheets[student.teacher.name] = xlsx.utils.aoa_to_sheet(data);
        xlsx.writeFile(workbook, excelPath);
      }
    } catch (e) {
      console.error("خطأ حذف من إكسل:", e.message);
    }

    res.json({ message: "تم حذف الطالب نهائياً" });
  } catch (error) {
    res.status(500).json({ error: "فشل في حذف الطالب" });
  }
};

/**
 * جلب جميع الطلاب لأستاذ معين (لأغراض الإدارة)
 */
const getStudentsByTeacher = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const students = await prisma.student.findMany({
      where: { teacherId: parseInt(teacherId) },
    });
    res.json(students);
  } catch (error) {
    res.status(500).json({ error: "فشل جلب قائمة الطلاب" });
  }
};

const puppeteer = require("puppeteer-core");

const exportPDF = async (req, res) => {
  const { teacherId } = req.params;

  try {
    // 1. جلب بيانات الأستاذ والطلاب
    const teacher = await prisma.teacher.findUnique({
      where: { id: parseInt(teacherId) },
      include: { students: true },
    });

    if (!teacher) return res.status(404).send("الأستاذ غير موجود");

    // 2. بناء محتوى HTML (يدعم العربية تلقائياً)
    const htmlContent = `
        <!DOCTYPE html>
        <html dir="rtl" lang="ar">
        <head>
            <meta charset="UTF-8">
            <style>
                body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #333; }
                .header { text-align: center; border-bottom: 2px solid #2c3e50; padding-bottom: 20px; margin-bottom: 30px; }
                h1 { margin: 0; color: #2c3e50; font-size: 28px; }
                h2 { margin: 10px 0; color: #7f8c8d; font-size: 20px; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                th { background-color: #2c3e50; color: white; padding: 12px; text-align: right; }
                td { border: 1px solid #dcdde1; padding: 10px; text-align: right; }
                tr:nth-child(even) { background-color: #f8f9fa; }
                .footer { margin-top: 30px; text-align: left; font-size: 12px; color: #95a5a6; }
            </style>
        </head>
        <body>
            <div class="header">
                <h1>جامع الدعوة</h1>
                <h2>تقرير حلقة الأستاذ: ${teacher.name}</h2>
                <p>تاريخ التصدير: ${new Date().toLocaleDateString("ar-EG")}</p>
            </div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 30%">اسم الطالب</th>
                        <th style="width: 25%">اسم الأب</th>
                        <th style="width: 45%">المحفوظات</th>
                    </tr>
                </thead>
                <tbody>
                    ${teacher.students
                      .map(
                        (s) => `
                        <tr>
                            <td>${s.name}</td>
                            <td>${s.fatherName || "-"}</td>
                            <td>${s.memorized || "-"}</td>
                        </tr>
                    `,
                      )
                      .join("")}
                </tbody>
            </table>
            <div class="footer">طُبع بواسطة نظام أرشفة المسجد</div>
        </body>
        </html>
        `;

    // 3. تشغيل المتصفح المحلي
    // ملاحظة: تأكد أن هذا المسار هو مسار كروم على جهازك
    const chromePath =
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

    const browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: true, // يعمل في الخلفية
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    const page = await browser.newPage();

    // ضبط المحتوى
    await page.setContent(htmlContent, { waitUntil: "networkidle0" });

    // توليد الـ PDF
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true, // لتفعيل ألوان الخلفية في الجدول
      margin: { top: "20mm", right: "10mm", bottom: "20mm", left: "10mm" },
    });

    await browser.close();

    // 4. إرسال الملف
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Report-${teacherId}.pdf`,
    );
    res.send(pdfBuffer);
  } catch (error) {
    console.error("Puppeteer Error:", error);
    res.status(500).send("حدث خطأ أثناء محاولة توليد التقرير عبر المتصفح.");
  }
};

module.exports = {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  addStudent,
  updateStudent,
  deleteStudent,
  getStudentsByTeacher,
  exportPDF,
};
