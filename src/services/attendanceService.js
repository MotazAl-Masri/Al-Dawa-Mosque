const prisma = require("../lib/prisma");
const puppeteer = require("puppeteer-core");

class AttendanceService {
  // جلب أو إنشاء درس لليوم وجلب الطلاب غير المحضرين
  async getUnmarkedStudents(teacherId) {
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
        attendance: { none: { lessonId: lesson.id } },
      },
    });

    return { lessonId: lesson.id, students };
  }

  // تسجيل الحضور
  async submitAttendance(lessonId, studentIds) {
    const attendanceData = studentIds.map((id) => ({
      studentId: parseInt(id),
      lessonId: parseInt(lessonId),
      status: true,
    }));

    return await prisma.attendance.createMany({
      data: attendanceData,
    });
  }

  // حساب تقرير الأسبوع
  async getWeeklyStats() {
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
      where: { attendance: { none: { lessonId: { in: lessonIds } } } },
      select: { name: true },
    });

    const actualAttendanceCount = await prisma.attendance.count({
      where: { lessonId: { in: lessonIds }, status: true },
    });

    const idealAttendanceCount = totalStudentsCount * lessonIds.length;
    const rate =
      idealAttendanceCount > 0
        ? (actualAttendanceCount / idealAttendanceCount) * 100
        : 0;

    return {
      weekStartingFrom: lastSaturday.toDateString(),
      totalStudents: totalStudentsCount,
      absentStudentsCount: absentStudents.length,
      absentStudentsNames: absentStudents.map((s) => s.name),
      attendanceRate: rate.toFixed(2) + "%",
    };
  }

  // دالة مساعدة لتوليد PDF باستخدام Puppeteer
  async generatePDF(htmlContent) {
    const chromePath =
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    const page = await browser.newPage();
    await page.setContent(htmlContent, { waitUntil: "networkidle0" });
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "20mm", right: "10mm", bottom: "20mm", left: "10mm" },
    });

    await browser.close();
    return pdfBuffer;
  }
}

module.exports = new AttendanceService();
