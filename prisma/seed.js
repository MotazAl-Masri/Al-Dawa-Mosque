const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const xlsx = require("xlsx");
const path = require("path");

async function main() {
  console.log("🚀 جاري بدء عملية استيراد البيانات...");

  const filePath = path.resolve("data.xlsx");
  const workbook = xlsx.readFile(filePath);

  const sheetNames = workbook.SheetNames.filter((name) => name !== "الأساتذة");

  for (const sheetName of sheetNames) {
    const trimmedSheetName = sheetName.trim();
    console.log(`📦 جاري معالجة: ${trimmedSheetName}`);

    const teacher = await prisma.teacher.upsert({
      where: { name: trimmedSheetName },
      update: {},
      create: { name: trimmedSheetName },
    });

    const sheet = workbook.Sheets[sheetName];
    // تحويل لـ JSON مع رأس مخصص أو تجاهل العناوين
    const studentsData = xlsx.utils.sheet_to_json(sheet);

    const studentsToCreate = [];
    for (const row of studentsData) {
      const studentName = row["__EMPTY"]?.toString().trim();
      const fatherName = row["__EMPTY_1"]?.toString().trim();
      const memorized = row["__EMPTY_2"]?.toString().trim();

      const blackList = ["الاسم", "الرقم", "اسم الاب", "اسم الأب", "المحفوظات"];

      if (studentName && !blackList.includes(studentName)) {
        studentsToCreate.push({
          name: studentName,
          fatherName: fatherName || "",
          memorized: memorized || "",
          teacherId: teacher.id,
        });
      }
    }

    if (studentsToCreate.length > 0) {
      await prisma.student.createMany({
        data: studentsToCreate,
      });
      console.log(
        `✅ تم استيراد ${studentsToCreate.length} طالب حقيقي لحلقة [${trimmedSheetName}]`,
      );
    }
  }

  console.log("✨ تمت عملية الـ Seed بنجاح!");
}

main()
  .catch((e) => {
    console.error("❌ حدث خطأ أثناء الـ Seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
