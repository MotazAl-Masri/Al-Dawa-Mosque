const prisma = require("../lib/prisma.js");
const path = require("path");
const fs = require("fs");
const xlsx = require("xlsx");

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

module.exports = {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  addStudent,
  updateStudent,
  deleteStudent,
  getStudentsByTeacher,
};
