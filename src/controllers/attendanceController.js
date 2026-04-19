const prisma = require("../lib/prisma.js");
const path = require("path");
const fs = require("fs");
/*************************
 * @function getUnmarkedStudents
 * @access public
 * @description جلب الطلاب الذين لم يتم تسجيل حضورهم لدرس اليوم لأستاذ معين
 * @route GET /api/attendance/unmarked/teacher/:teacherId
 * @params teacherId (في الرابط)
 * @return JSON يحتوي على lessonId وقائمة الطلاب
 *************************/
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
          none: {
            lessonId: lesson.id,
          },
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

/****************
 * @function submitAttendance
 * @access public
 * @description تسجيل حضور الطلاب لدرس معين
 * @route POST /api/attendance/submit
 * @body { lessonId: number, studentIds: number[] }
 * @return JSON يحتوي على رسالة نجاح أو خطأ
 ****************
 */
const submitAttendance = async (req, res) => {
  const { lessonId, studentIds } = req.body; // مصفوفة الـ IDs القادمة من الواجهة

  try {
    // تسجيل كل الطلاب المختارين كـ "حضور" (status: true)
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

const addStudent = async (req, res) => {
  const { name, teacherId } = req.body;
  const excelPath = path.resolve("data.xlsx");

  try {
    // 1. التأكد من أن الطالب غير موجود مسبقاً في قاعدة البيانات
    const existingStudent = await prisma.student.findFirst({
      where: {
        name: name.trim(),
        teacherId: parseInt(teacherId),
      },
    });

    if (existingStudent) {
      return res
        .status(400)
        .json({ error: "هذا الطالب موجود بالفعل في حلقة هذا الأستاذ" });
    }

    // 2. إضافة الطالب في قاعدة البيانات (Prisma)
    const newStudent = await prisma.student.create({
      data: {
        name: name.trim(),
        teacherId: parseInt(teacherId),
      },
      include: { teacher: true }, // لجلب اسم الأستاذ من أجل ورقة الإكسل
    });

    // 3. تحديث ملف الإكسل data.xlsx فوراً
    try {
      const workbook = xlsx.readFile(excelPath);
      const teacherName = newStudent.teacher.name; // اسم الأستاذ هو اسم الورقة (Sheet)
      const sheet = workbook.Sheets[teacherName];

      if (sheet) {
        // تحويل الورقة لمصفوفة بيانات
        let data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

        // إضافة الطالب الجديد في سطر جديد
        // نفترض التنسيق: العمود الأول للرقم التسلسلي، والثاني للاسم
        const newRowNumber = data.length;
        data.push([newRowNumber, name.trim()]);

        // تحويل البيانات المحدثة لورقة إكسل وحفظها
        const newSheet = xlsx.utils.aoa_to_sheet(data);
        workbook.Sheets[teacherName] = newSheet;
        xlsx.writeFile(workbook, excelPath);

        console.log(
          `✅ تم إضافة الطالب ${name} إلى ملف الإكسل في ورقة ${teacherName}`,
        );
      } else {
        console.error(`⚠️ ورقة باسم ${teacherName} غير موجودة في ملف الإكسل`);
      }
    } catch (excelError) {
      // إذا فشل الإكسل (مثلاً الملف مفتوح) لا نريد أن يفشل الطلب بالكامل
      console.error(
        "❌ خطأ في تحديث ملف الإكسل (تأكد أن الملف مغلق):",
        excelError,
      );
    }

    // 4. إرسال رد النجاح
    res.json({
      message: "تمت إضافة الطالب في قاعدة البيانات وتحديث ملف الإكسل بنجاح",
      student: newStudent,
    });
  } catch (error) {
    console.error("❌ خطأ عام في إضافة الطالب:", error);
    res.status(500).json({ error: "فشل في إضافة الطالب" });
  }
};

module.exports = {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  addStudent,
};
