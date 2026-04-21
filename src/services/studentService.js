const prisma = require("../lib/prisma");
const redisClient = require("../lib/redis");
const xlsx = require("xlsx");
const path = require("path");

const excelPath = path.resolve("data.xlsx");

class StudentService {
  // 1. مسح الكاش
  async clearCache(teacherId) {
    await redisClient.del(`students:teacher:${teacherId}`);
  }

  // 2. تحديث الإكسل
  async updateExcel(teacherName, action, studentData, oldName = null) {
    try {
      const workbook = xlsx.readFile(excelPath);
      const sheet = workbook.Sheets[teacherName.trim()];
      if (!sheet) return;

      let data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

      if (action === "ADD") {
        data.push([
          data.length,
          studentData.name,
          studentData.fatherName,
          studentData.memorized,
        ]);
      } else if (action === "UPDATE") {
        data = data.map((row) =>
          row[1] && row[1].toString().trim() === oldName
            ? [
                row[0],
                studentData.name,
                studentData.fatherName,
                studentData.memorized,
              ]
            : row,
        );
      } else if (action === "DELETE") {
        data = data.filter(
          (row) => !(row[1] && row[1].toString().trim() === studentData.name),
        );
      }

      workbook.Sheets[teacherName.trim()] = xlsx.utils.aoa_to_sheet(data);
      xlsx.writeFile(workbook, excelPath);
    } catch (e) {
      console.error("Excel Sync Error:", e.message);
    }
  }

  // 3. الدوال الرئيسية
  async createStudent(data) {
    const student = await prisma.student.create({
      data: {
        name: data.name.trim(),
        fatherName: data.fatherName?.trim() || "",
        memorized: data.memorized?.trim() || "",
        teacherId: parseInt(data.teacherId),
      },
      include: { teacher: true },
    });
    await this.clearCache(data.teacherId);
    await this.updateExcel(student.teacher.name, "ADD", student);
    return student;
  }

  async updateStudent(id, data) {
    const oldStudent = await prisma.student.findUnique({
      where: { id: parseInt(id) },
      include: { teacher: true },
    });
    if (!oldStudent) throw new Error("الطالب غير موجود");

    const updated = await prisma.student.update({
      where: { id: parseInt(id) },
      data: {
        name: data.name.trim(),
        fatherName: data.fatherName?.trim() || "",
        memorized: data.memorized?.trim() || "",
      },
    });
    await this.clearCache(oldStudent.teacherId);
    await this.updateExcel(
      oldStudent.teacher.name,
      "UPDATE",
      updated,
      oldStudent.name,
    );
    return updated;
  }

  async deleteStudent(id) {
    const student = await prisma.student.findUnique({
      where: { id: parseInt(id) },
      include: { teacher: true },
    });
    if (!student) throw new Error("الطالب غير موجود");

    await prisma.student.delete({ where: { id: parseInt(id) } });
    await this.clearCache(student.teacherId);
    await this.updateExcel(student.teacher.name, "DELETE", student);
  }
}

module.exports = new StudentService();
