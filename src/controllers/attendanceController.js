const prisma = require("../lib/prisma.js");
const path = require("path");
const fs = require("fs");
const xlsx = require("xlsx");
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
/******************
 * @access public
 * @description إضافة طالب جديد وربطه بأستاذ معين، ثم تحديث ملف الإكسل data.xlsx فوراً
 * @route POST /api/attendance/add-student
 * @body { name: string, teacherId: number }
 *@author Motaz
 @method addStudent
 */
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
      include: { teacher: true },
    });

    // 3. تحديث ملف الإكسل data.xlsx مع البحث المرن عن اسم الورقة
    try {
      const workbook = xlsx.readFile(excelPath);
      const teacherName = newStudent.teacher.name.trim(); // اسم الأستاذ من القاعدة

      // البحث عن اسم الورقة في الإكسل بتجاهل المسافات (Trim)
      const sheetNames = workbook.SheetNames;
      const actualSheetName = sheetNames.find(
        (sName) => sName.trim() === teacherName,
      );

      if (!actualSheetName) {
        console.error(
          `❌ لم أجد ورقة تطابق [${teacherName}]. الأوراق المتاحة هي: ${sheetNames.join(", ")}`,
        );
        // ملاحظة: الطالب أضيف للقاعدة لكنه لم يضف للإكسل بسبب عدم تطابق الأسماء
      } else {
        const sheet = workbook.Sheets[actualSheetName];

        // تحويل الورقة لمصفوفة بيانات لتعديلها
        let data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

        // إضافة الطالب الجديد في سطر جديد
        const newRowNumber = data.length;
        data.push([newRowNumber, name.trim()]);

        // تحويل البيانات المحدثة لورقة إكسل وحفظها
        const newSheet = xlsx.utils.aoa_to_sheet(data);
        workbook.Sheets[actualSheetName] = newSheet;

        xlsx.writeFile(workbook, excelPath);
        console.log(
          `✅ تمت الإضافة لملف الإكسل بنجاح في ورقة: ${actualSheetName}`,
        );
      }
    } catch (excelError) {
      if (excelError.code === "EBUSY") {
        console.error(
          "❌ خطأ: الملف مفتوح في برنامج آخر! أغلق الإكسل وحاول مجدداً.",
        );
      } else {
        console.error("❌ خطأ غير متوقع أثناء الكتابة في الإكسل:", excelError);
      }
    }

    // 4. إرسال رد النجاح للمتصفح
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
